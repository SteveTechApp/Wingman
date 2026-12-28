import { withSubmittedDesignRevision, withApprovedDesignRevision } from "./projectWorkflow";
import { decodeStoredProject } from "../features/projects/persistence/projectCodecs";
import { proposalIssueStatus } from "./proposalRoomBrief";
import { describe, expect, it } from "vitest";
import type { StoredProject } from "../data/projectStore";
import { Packer } from "docx";
import JSZip from "jszip";
import { buildProposalDocx } from "./proposalDocxExport";
import { createProposalWizardDefaults } from "./proposalWizard";
import { buildBomCsv, buildBomRows, buildProposalHtml } from "./proposalExport";
import { savedProposalBomRows } from "./proposalCompletionModel";
import { networkDrawings, networkRole } from "./networkProposal";
import { compileDesignProposal, designProposalHash, withRefreshedDesignRevision } from "./designProposal";
import { createBlankProjectTopology } from "./projectTopology";

function project(): StoredProject {
  const now = "2026-09-07T10:00:00.000Z";
  return { id: "project-1", name: "Boardroom", owner: "Sales", stage: "Proposal Builder", status: "recommended", updated: now, createdAt: now, updatedAt: now, resumeTo: "/wingman/proposal",
    requirements: [
      { id: "sources", label: "Sources", value: "Two HDMI laptops", category: "source", source: "Customer", status: "confirmed", whyItMatters: "Both presenters need access.", updatedAt: now },
      { id: "displays", label: "Displays", value: "Two independent displays", category: "display", source: "Customer", status: "confirmed", whyItMatters: "Each screen must switch independently.", updatedAt: now },
      { id: "distance", label: "Cable route", value: "25m", category: "distance", source: "Site survey", status: "confirmed", whyItMatters: "Local HDMI is unsuitable.", updatedAt: now },
    ],
    productSelections: [{ sku: "MX-0402-MST-V2", title: "4x2 matrix", category: "Matrix switching and transport", quantity: 1, evidence: ["Four inputs and two routed outputs"] }],
  };
}

describe("canonical design proposal", () => {
  it("carries a surveyed cable run into the revision and hashes length changes", () => {
    const input = project();
    const topology = createBlankProjectTopology();
    topology.locations = [{ id: "table", name: "Table", type: "table" }];
    topology.devices = ["Laptop", "Display"].map((name) => ({
      id: name, name, category: name, quantity: 1, thirdParty: true, locationId: "table", status: "assumed",
    }));
    topology.connections = [{
      id: "recorded", fromDeviceId: "Laptop", toDeviceId: "Display", services: ["video"],
      transport: "hdmi", status: "assumed", lengthMode: "confirmed", lengthMetres: 7.5, generatedByDiscovery: false,
    }];
    input.discoveryBrief = { topology };
    const first = compileDesignProposal(input);
    expect(first.recordedCableRoutes).toEqual([expect.stringMatching(/Laptop.*Display.*HDMI.*7\.5 m confirmed/)]);
    topology.connections[0].lengthMetres = 8;
    expect(compileDesignProposal(input).contentHash).not.toBe(first.contentHash);
  });

  it("traces customer requirements into interpretations and product roles", () => {
    const result = compileDesignProposal(project(), "2026-09-07T11:00:00.000Z");
    expect(result.requirements[0]).toMatchObject({ customerStatement: "Sources: Two HDMI laptops", state: "confirmed" });
    expect(result.productOverviews[0].designRole).toContain("Matrix");
    expect(result.productOverviews[0].requirementIds.length).toBeGreaterThan(0);
    expect(result.roleCoverage.find((item) => item.role === "processing")?.covered).toBe(true);
  });

  it("identifies exact missing system roles instead of treating a relevant SKU as complete", () => {
    const result = compileDesignProposal(project());
    expect(result.canIssue).toBe(false);
    expect(result.blockers).toContain("Complete the displays and destinations design role.");
  });

  it("does not demand a peripheral USB design for a USB-C video input", () => {
    const input = project();
    input.requirements = [{ id: "laptop-input", label: "Laptop input", value: "One USB-C connection with HDMI fallback", category: "source", source: "Customer", status: "confirmed", whyItMatters: "Provide a convenient video input.", updatedAt: input.updatedAt }];
    const result = compileDesignProposal(input);
    expect(result.roleCoverage.find((item) => item.role === "usb")?.required).toBe(false);
    expect(result.blockers).not.toContain("Complete the usb and host ownership design role.");
  });

  it("keeps the USB role required for an actual host and camera path", () => {
    const input = project();
    input.requirements = [{ id: "usb-camera", label: "USB host and camera", value: "The room PC owns a USB camera and microphone", category: "usb", source: "Customer", status: "confirmed", whyItMatters: "Define the peripheral path.", updatedAt: input.updatedAt }];
    const result = compileDesignProposal(input);
    expect(result.roleCoverage.find((item) => item.role === "usb")?.required).toBe(true);
    expect(result.blockers).toContain("Complete the usb and host ownership design role.");
  });

  it("holds a local-video proposal with an incompatible manually selected AVoIP product", () => {
    const input = project();
    input.discoveryBrief = { savedAt: input.updatedAt, roomModel: { networkPathSelection: "no-network-distribution" } };
    input.productSelections?.push(
      { sku: "NHD-600-TRX", title: "AV-over-IP transceiver", quantity: 1 },
      { sku: "NHD-0401-MV", title: "Local HDMI multiviewer", quantity: 1 },
    );
    const design = compileDesignProposal(input);
    expect(design.blockers).toContain("Review NHD-600-TRX. This product uses AV-over-IP distribution, which Discovery excludes.");
    expect(design.blockers.some(blocker => blocker.includes("NHD-0401-MV"))).toBe(false);
  });

  it("creates a deterministic hash independent of volatile revision fields", () => {
    const first = compileDesignProposal(project(), "2026-09-07T11:00:00.000Z");
    const second = compileDesignProposal(project(), "2026-09-08T11:00:00.000Z");
    expect(first.contentHash).toBe(second.contentHash);
    expect(designProposalHash(first)).toBe(first.contentHash);
  });
});

describe("live network proposal schedules", () => {
  function building() {
    const input = project();
    const topology = createBlankProjectTopology();
    topology.locations = [
      { id: "a", name: "East rack", type: "central-rack", rackUnits: 8 },
      { id: "b", name: "West rack", type: "central-rack", rackUnits: 8 },
      { id: "bar", name: "Bar rack", type: "room-rack", rackUnits: 8 },
    ];
    topology.devices = [
      { id: "tv", name: "Displays", sku: "NHD-500-E-RX", locationId: "bar", category: "AV", thirdParty: false,
        status: "confirmed", quantity: 2, unitLocationIds: { 2: "a" } },
      { id: "router", name: "Existing router", category: "network", locationId: "a", quantity: 1, thirdParty: true,
        status: "confirmed", unitRackMounts: { 1: { unit: 7, height: 2, side: "full", locationId: "a" } } },
    ];
    input.discoveryBrief = { topology };
    input.productSelections = [{ sku: "NHD-500-E-RX", quantity: 2 }, { sku: "M4300-XSM4324CS-24X", quantity: 1 }];
    input.proposal = { title: "Venue", summary: "Room", sections: [], assumptions: [], products: input.productSelections,
      updatedAt: input.updatedAt, bomRows: buildBomRows(input.productSelections) };
    return input;
  }

  it("regenerates after rack moves, preserves authored stock and removes obsolete runs and core allowances", () => {
    const input = building();
    const first = withRefreshedDesignRevision(input).proposal!;
    const snapshot = first.designRevision!.network!;
    expect(snapshot.racks).toHaveLength(4);
    const drawings = networkDrawings(snapshot);
    expect(drawings).toHaveLength(4);
    expect(decodeURIComponent(drawings[0].url)).toContain("Core B");
    expect(decodeURIComponent(drawings.find(image => image.title.includes("East rack"))!.url)).toContain("U6 · provisional");
    expect(snapshot.racks.find(row => row[2] === "Core A")?.[1]).toContain("U6");
    expect(snapshot.cables).toHaveLength(7);
    expect(snapshot.diagram).toHaveLength(2);
    const cores = (proposal: typeof first) => proposal.bomRows!.filter(row => row.sku === "M4300-XSM4324CS-24X").reduce((sum, row) => sum + row.qty, 0);
    expect(cores(first)).toBe(2);
    expect(first.bomRows!.filter(row => row.sku === "M4300-XSM4324CS-24X")).toHaveLength(1);
    input.proposal = JSON.parse(JSON.stringify(first));
    const again = withRefreshedDesignRevision(input).proposal!;
    expect(again.bomRows).toEqual(first.bomRows);
    expect(again.designRevision?.contentHash).toBe(first.designRevision?.contentHash);
    input.proposal = { ...again, approvalStatus: "approved", approvedRevisionHash: again.designRevision!.contentHash };
    input.discoveryBrief!.topology!.devices[0].unitLocationIds = {};
    const moved = withRefreshedDesignRevision(input).proposal!;
    expect(moved.approvalStatus).toBe("draft");
    expect(cores(moved)).toBe(1);
    expect(moved.designRevision!.network!.racks).toHaveLength(1);
    expect(moved.designRevision!.network!.cables).toHaveLength(2);
    expect(moved.designRevision!.network!.diagram).toHaveLength(1);
    expect(moved.bomRows!.some(row => row.sku.includes("OPTICS"))).toBe(false);
  });

  it("retains survey positions and lengths and honours a removed switch", () => {
    const input = building();
    const t = input.discoveryBrief!.topology!;
    t.devices.push({ id: "switch", name: "Bar switch", category: "network", locationId: "bar", sku: "M4250-GSM4212PX-10P",
      quantity: 1, thirdParty: true, status: "confirmed", unitRackMounts: { 1: { unit: 3, height: 1, side: "full", locationId: "bar" } } });
    t.connections.push({ id: "survey", fromDeviceId: "switch", toDeviceId: "tv", toUnit: 1, services: ["video"],
      transport: "ip-av-vlan", lengthMode: "confirmed", lengthMetres: 36, status: "confirmed" });
    input.productOmissions = [{ sku: "M4250-GSM4212PX-10P" }];
    const first = withRefreshedDesignRevision(input).proposal!;
    expect(first.designRevision!.network!.racks.some(row => row[1] === "U3 · recorded")).toBe(true);
    expect(first.designRevision!.network!.cables.filter(row => row[4] === "36 m · confirmed")).toHaveLength(1);
    expect(first.bomRows!.some(row => row.sku === "M4250-GSM4212PX-10P")).toBe(false);
    expect(first.designRevision!.network!.checks.join(" ")).toContain("omitted");
  });

  it("handles a full rack, reruns without saved lines and escapes rack names in drawings", () => {
    const input = building();
    input.proposal!.bomRows = undefined;
    const site = input.discoveryBrief!.topology!;
    site.locations[0].name = "East <rack> & floor 2";
    site.devices[1].unitRackMounts![1].unit = 1;
    site.devices[1].unitRackMounts![1].height = 8;
    const proposal = withRefreshedDesignRevision(input).proposal!;
    expect(proposal.bomRows!.some(row => row.role === networkRole)).toBe(true);
    const network = proposal.designRevision!.network!;
    expect(network.checks.join(" ")).toContain("no free rack unit");
    const svg = decodeURIComponent(networkDrawings(network)[0].url);
    expect(svg).not.toContain("<rack>");
    expect(svg).toContain("&lt;rack&gt;");
  });

  it("recomputes quantities and cable IDs for a 96 endpoint design without duplicate runs", () => {
    const input = building();
    const site = input.discoveryBrief!.topology!;
    site.devices[0].quantity = 96;
    const first = withRefreshedDesignRevision(input).proposal!;
    const network = first.designRevision!.network!;
    expect(first.bomRows!.find(row => row.sku === "NHD-500-E-RX")).toMatchObject({ qty: 96, networkBaseQty: 2 });
    expect(new Set(network.cables.map(row => row[0])).size).toBe(network.cables.length);
    expect(network.cables.filter(row => row[3] === "1GbE copper")).toHaveLength(96);
    expect(first.bomRows!.find(row => row.sku === "BY-OTHERS-NET-1GBE-COPPER")?.qty).toBe(96);
    expect(first.bomRows!.find(row => row.sku === "BY-OTHERS-NET-OPTICS")?.qty)
      .toBe(2 * network.cables.filter(row => row[3] === "duplex fibre").length);
    input.proposal = first;
    site.devices[0].quantity = 2;
    const next = withRefreshedDesignRevision(input).proposal!;
    expect(next.designRevision!.network!.cables).toHaveLength(7);
    expect(next.bomRows!.find(row => row.sku === "NHD-500-E-RX")?.qty).toBe(2);
  });

  function campus(count: number) {
    const input = building();
    input.name = "Teaching campus";
    const site = input.discoveryBrief!.topology!;
    site.locations = site.locations.slice(0, 2);
    site.locations.forEach(location => { location.buildingId = "Main"; });
    const rx = site.devices[0];
    rx.quantity = count * 4;
    rx.unitLocationIds = {};
    for (let i = 0; i < count; i++) {
      const id = `room-${i}`;
      site.locations.push({ id, name: "Teaching rack", type: "room-rack", roomId: `Lab ${i % 6 + 1}`,
        buildingId: i < 6 ? "North" : "South", rackUnits: 12 });
      for (let j = 1; j <= 4; j++) rx.unitLocationIds[i * 4 + j] = id;
    }
    site.devices.push({ ...rx, id: "tx", sku: "NHD-500-DNT-TX", name: "Shared inputs", quantity: 4, locationId: "a", unitLocationIds: {} });
    site.devices.push({ ...rx, id: "controller", sku: "NHD-CTL-PRO-V2", name: "Shared controller", quantity: 1, locationId: "b", unitLocationIds: {} });
    input.productSelections = [
      { sku: "NHD-500-DNT-TX", title: "NetworkHD encoder", category: "Source input and signal transport", quantity: 4 },
      { sku: "NHD-500-E-RX", title: "NetworkHD decoder", category: "Display output", quantity: 1 },
      { sku: "NHD-CTL-PRO-V2", title: "NetworkHD controller", category: "Routing and switching", quantity: 1 },
    ];
    input.requirements = [{ ...input.requirements![0], value: "Distribute shared teaching inputs to the lab displays" }];
    input.proposal = { ...input.proposal!, title: input.name, summary: "Teaching staff need to share four video sources across the labs while controlling each display independently.", products: input.productSelections,
      bomRows: buildBomRows(input.productSelections), surveyAcceptanceCriteria: ["Verify independent routing in each lab."] };
    return withRefreshedDesignRevision(input);
  }

  it.each([3, 12])("keeps both documents on the same approved revision across %i labs", async count => {
    const input = campus(count);
    const submit = (value: StoredProject) => withSubmittedDesignRevision(value, "Rep");
    const approve = (value: StoredProject) => withApprovedDesignRevision(value, "Manager");
    const approved = approve(submit(input));
    const first = approved.proposal!;
    expect(first.designRevision!.blockers).toEqual([]);
    expect(proposalIssueStatus(first)).toBe("Approved design");
    const reloaded = withRefreshedDesignRevision(decodeStoredProject(JSON.parse(JSON.stringify(approved)))!);
    expect({ ...reloaded.proposal!.designRevision!, compiledAt: "", contentHash: "", revisionId: "" }).toEqual({ ...first.designRevision!, compiledAt: "", contentHash: "", revisionId: "" });
    expect(reloaded.proposal!.designRevision!.contentHash).toBe(first.designRevision!.contentHash);
    expect(reloaded.proposal!.approvalStatus).toBe("approved");
    const wizard = createProposalWizardDefaults({ projectId: input.id, projectName: input.name, preparedBy: "Team", executiveSummary: first.summary, architectureNarrative: "NetworkHD" });
    async function verify(site: StoredProject, status: string, name: string) {
      const proposal = site.proposal!;
      const revision = proposal.designRevision!;
      const rows = savedProposalBomRows(proposal.bomRows);
      const network = revision.network!;
      expect(new Set(network.cables.map(row => row[0])).size).toBe(network.cables.length);
      expect(revision.areas!.flatMap(area => area.equipment).filter(line => line.includes("NHD-500-DNT-TX"))).toEqual(["4 × NHD-500-DNT-TX"]);
      for (const part of ["customer", "engineering"] as const) {
        const copy = { ...proposal, documentControl: { part, label: part, date: wizard.proposalDate, reference: wizard.proposalReference, customer: "College", revision: revision.revisionId } };
        const html = buildProposalHtml(copy, rows, proposal.products, null, null, "Technical");
        const buffer = await Packer.toBuffer(buildProposalDocx(copy, rows, wizard, {}, null, "Technical"));
        const xml = await (await JSZip.loadAsync(buffer)).file("word/document.xml")!.async("string");
        for (const output of [html, xml]) {
          for (const marker of [revision.revisionId, status, name, "Verify independent routing in each lab."]) expect(output.includes(marker), part + " " + marker).toBe(true);
          expect(output.includes("Equipment by Location")).toBe(part === "engineering");
          expect(output.includes(network.cables.at(-1)![0])).toBe(part === "engineering");
          if (part === "customer") expect(output.includes(`${count * 4 - (name.endsWith("Studio") ? 2 : 0)} decoders`)).toBe(true);
          if (count === 12) expect(output.includes("South / Lab 6")).toBe(true);
        }
      }
    }
    await verify(approved, "Approved design", "North / Lab 1");
    const changedAllowance = structuredClone(approved);
    changedAllowance.proposal!.bomRows!.push({ item: 999, sku: "BY-OTHERS-CONTROL", description: "Third-party integration", role: "Integration", qty: 1, type: "Optional", status: "proposed", notes: "Owner to confirm" });
    expect(withRefreshedDesignRevision(changedAllowance).proposal!.approvalStatus).toBe("draft");
    const moved = structuredClone(approved);
    moved.discoveryBrief!.topology!.locations[2].roomId = "Studio";
    moved.discoveryBrief!.topology!.devices[0].quantity -= 2;
    const updated = withRefreshedDesignRevision(moved);
    expect(updated.proposal!.submittedRevisionHash).toBeUndefined();
    expect(updated.proposal!.bomRows!.find(row => row.sku === "NHD-500-E-RX")?.qty).toBe(count * 4 - 2);
    await verify(updated, "Draft system proposal", "North / Studio");
    const pending = submit(updated);
    expect(pending.proposal!.approvalStatus).toBe("pending");
    pending.proposal!.summary = "Teaching staff need to share four video sources across the labs and studio while controlling each display independently.";
    expect(approve(pending).proposal!.approvalStatus).toBe("draft");
    const renewed = approve(submit(withRefreshedDesignRevision(pending)));
    expect(renewed.proposal!.approvedRevisionHash).not.toBe(first.approvedRevisionHash);
    await verify(renewed, "Approved design", "North / Studio");
  }, 30000);

  it("carries the same network into customer HTML, Word and CSV", async () => {
    const proposal = withRefreshedDesignRevision(building()).proposal!;
    const rows = savedProposalBomRows(proposal.bomRows);
    expect(rows.some(row => row.role === networkRole)).toBe(true);
    expect(buildBomCsv(rows)).toContain("BY-OTHERS-NET-OPTICS");
    const html = buildProposalHtml(proposal, rows, proposal.products);
    const wizard = createProposalWizardDefaults({ projectId: "p", projectName: "Venue", preparedBy: "Team", executiveSummary: "Venue", architectureNarrative: "NetworkHD" });
    const zip = await JSZip.loadAsync(await Packer.toBuffer(buildProposalDocx(proposal, rows, wizard)));
    const xml = await zip.file("word/document.xml")!.async("string");
    for (const text of ["Network schematic", "Network rack elevations", "Network cable schedule", "NET-007", "U6 · provisional", "Bar rack"]) {
      expect(html.includes(text), text).toBe(true);
      expect(xml.includes(text), text).toBe(true);
    }
  });
});
