import { describe, expect, it } from "vitest";
import { buildDesignAssuranceLedger } from "./productAssurance";
import { validateProposalExport } from "./proposalExportValidation";
import { createBlankProjectTopology, normaliseProjectTopology, type ProjectConnection, type ProjectDevice } from "./projectTopology";
import { compileDiscoveryBrief } from "../pages/discovery/discoveryBriefBuilder";
import { resolveDiscovery } from "../pages/discovery/discoveryQuestionResolver";
import type { DiscoveryAnswers } from "../pages/discovery/discoveryTypes";
import { buildSystemDesign } from "./discoverySystemDesign";
import { marketApplicationReference } from "./marketApplicationReference";
import {
  buildConnectionAssuranceItems,
  validateRecommendedConnection,
  validateTopologyConnections,
  type ConnectionValidationResult,
} from "./recommendedConnectionValidation";
import type { StoredDiscoveryBrief } from "../features/projects/model/projectTypes";
import { fullProductIndexRecords } from "./testHelpers/fullProductIndexRecords";
import { selectWingmanProducts } from "./productSelectorEngine";
import { recommendationSlotRequest, resolveRecommendationSystemSlots } from "./recommendationsDecisionBoundary";

function checkFor(result: ConnectionValidationResult, dimension: string) {
  return result.checks.find((entry) => entry.dimension === dimension)!;
}

function brief(roomModel: Record<string, unknown>, topology?: unknown): StoredDiscoveryBrief {
  return {
    savedAt: "2026-12-18T00:00:00.000Z",
    capturedPercent: 100,
    inference: {},
    roomModel,
    ...(topology ? { topology } : {}),
  } as StoredDiscoveryBrief;
}

function product(sku: string) {
  const found = fullProductIndexRecords.find((entry) => String(entry.sku) === sku);
  expect(found, `${sku} is a real catalogue row`).toBeTruthy();
  return found as Record<string, unknown>;
}

function compileBrief(answers: DiscoveryAnswers, topology = normaliseProjectTopology({})): StoredDiscoveryBrief {
  const application = String(answers.opportunity);
  const questions = resolveDiscovery(answers, { application }).questions;
  return compileDiscoveryBrief({
    answers, topology, notes: {}, discoveryQuestions: questions, modeQuestions: questions,
    basicQuestionIds: new Set(), progressiveMode: "expert", selectedApplication: application,
    capturedSummary: [], opportunityDescription: "", clientName: "", contactName: "", siteName: "",
    budgetLevel: "", timeline: "", completionPercent: 80, confirmedSteps: {}, confidenceByStep: {},
    confidenceScoresByStep: {}, decisionIntegrity: { canProceedToRecommendation: true, issues: [] },
  }) as StoredDiscoveryBrief;
}

function topologyWithConnection(
  fromSku: string,
  toSku: string,
  transport: string,
  services: string[],
  lengthMetres?: number,
): ReturnType<typeof createBlankProjectTopology> {
  const topology = createBlankProjectTopology();
  topology.locations = [{ id: "rack", name: "Rack", type: "central-rack" }];
  topology.devices = [
    { id: "from", sku: fromSku, name: fromSku, category: "processor", quantity: 1, locationId: "rack", thirdParty: false, status: "confirmed" },
    { id: "to", sku: toSku, name: toSku, category: "processor", quantity: 1, locationId: "rack", thirdParty: false, status: "confirmed" },
  ] as ProjectDevice[];
  topology.connections = [{
    id: "conn-1",
    fromDeviceId: "from",
    toDeviceId: "to",
    services: services as ProjectConnection["services"],
    transport: transport as ProjectConnection["transport"],
    lengthMode: lengthMetres === undefined ? "unknown" : "confirmed",
    ...(lengthMetres !== undefined ? { lengthMetres } : {}),
    status: "confirmed",
  }] as ProjectConnection[];
  return topology;
}

describe("governed recommended connection validation", () => {
  it("passes a valid HDMI connection from governed ports and directions", () => {
    const result = validateRecommendedConnection({
      fromSku: "MX-0402-MST-V2",
      toSku: "NHD-500-TX-V2",
      services: ["video"],
      transport: "hdmi",
      lengthMetres: 5,
    });

    expect(result.allowed).toBe(true);
    expect(checkFor(result, "connector").status).toBe("pass");
    expect(checkFor(result, "direction").status).toBe("pass");
    expect(checkFor(result, "transport").status).toBe("pass");
    expect(result.checks.map((entry) => entry.dimension)).toEqual(["connector", "direction", "transport", "reach", "power", "usb"]);
  });

  it("blocks a connector type mismatch and a reversed port direction", () => {
    const connector = validateRecommendedConnection({
      fromSku: "MX-0402-MST-V2",
      toSku: "EX-100-USB3",
      services: ["video"],
      transport: "hdmi",
      lengthMetres: 5,
    });
    expect(connector.allowed).toBe(false);
    expect(checkFor(connector, "connector").status).toBe("blocker");

    const direction = validateRecommendedConnection({
      fromSku: "NHD-120-TX", // HDMI input only. The 500 V2 has a local loop output.
      toSku: "MX-0402-MST-V2",
      services: ["video"],
      transport: "hdmi",
    });
    expect(direction.allowed).toBe(false);
    expect(checkFor(direction, "connector").message).not.toContain("Phoenix");
    expect(checkFor(direction, "connector").status).toBe("pass");
    expect(checkFor(direction, "direction").status).toBe("blocker");
    expect(checkFor(direction, "direction").message).toContain("not an output");
  });

  it("blocks transport generation mismatch and uses governed reach", () => {
    const generation = validateRecommendedConnection({
      fromSku: "SW-120-TX3",
      toSku: "RX-500",
      services: ["video"],
      transport: "hdbaset-3",
      lengthMetres: 20,
    });
    expect(generation.allowed).toBe(false);
    expect(checkFor(generation, "transport").status).toBe("blocker");
    expect(checkFor(generation, "transport").message).toContain("HDBaseT 3.0");

    const over = validateRecommendedConnection({
      fromSku: "TX-35-IW",
      toSku: "RX-35-POH",
      services: ["video"],
      transport: "hdbaset-2",
      lengthMetres: 80,
    });
    expect(over.allowed).toBe(false);
    expect(checkFor(over, "reach").status).toBe("blocker");
    expect(checkFor(over, "reach").message).toContain("80m route exceeds");

    const modeDependent = validateRecommendedConnection({
      fromSku: "TX-35-IW",
      toSku: "RX-35-POH",
      services: ["video"],
      transport: "hdbaset-2",
      lengthMetres: 50,
    });
    expect(modeDependent.allowed).toBe(true);
    expect(checkFor(modeDependent, "reach").status).toBe("warning");
    expect(checkFor(modeDependent, "reach").message).toContain("higher-resolution mode");
  });

  it("blocks a power request without governed power-source evidence", () => {
    const result = validateRecommendedConnection({
      fromSku: "NHD-120-TX",
      toSku: "NHD-120-RX",
      services: ["video", "power"],
      transport: "ip-av-vlan",
      powerRequired: true,
    });

    expect(result.allowed).toBe(false);
    expect(checkFor(result, "power").status).toBe("blocker");
    expect(checkFor(result, "power").message).toContain("PoE");
  });

  it("validates kit reach and USB paths through governed ports", () => {
    const kit = validateRecommendedConnection({
      mode: "kit",
      fromSku: "EX-100-KVM",
      services: ["video", "usb-2"],
      transport: "hdbaset-2",
      lengthMetres: 50,
      powerRequired: true,
    });
    expect(kit.allowed).toBe(true);
    expect(checkFor(kit, "connector").status).toBe("pass");
    expect(checkFor(kit, "direction").status).toBe("pass");
    expect(checkFor(kit, "reach").status).toBe("pass");
    expect(checkFor(kit, "power").status).toBe("pass");
    expect(checkFor(kit, "usb").status).toBe("pass");

    const tooLong = validateRecommendedConnection({
      mode: "kit",
      fromSku: "EX-100-KVM",
      services: ["video"],
      transport: "hdbaset-2",
      lengthMetres: 130,
    });
    expect(tooLong.allowed).toBe(false);
    expect(checkFor(tooLong, "reach").status).toBe("blocker");
  });

  it("proves the USB path from governed ports and blocks mismatched paths", () => {
    const usb2 = validateRecommendedConnection({
      fromSku: "SW-120-TX3",
      toSku: "RX3-100",
      services: ["video", "usb-2"],
      transport: "hdbaset-3",
      lengthMetres: 20,
    });
    expect(usb2.allowed).toBe(true);
    expect(checkFor(usb2, "usb").status).toBe("pass");

    const usb3 = validateRecommendedConnection({
      fromSku: "SW-120-TX3",
      toSku: "RX3-100",
      services: ["video", "usb-3"],
      transport: "hdbaset-3",
      lengthMetres: 20,
    });
    expect(usb3.allowed).toBe(false);
    expect(checkFor(usb3, "usb").status).toBe("blocker");
    expect(checkFor(usb3, "usb").message).toContain("USB 3.x");

    const hdmiUsb = validateRecommendedConnection({
      fromSku: "MX-0402-MST-V2",
      toSku: "NHD-500-TX-V2",
      services: ["video", "usb-2"],
      transport: "hdmi",
      lengthMetres: 5,
    });
    expect(hdmiUsb.allowed).toBe(false);
    expect(checkFor(hdmiUsb, "usb").status).toBe("blocker");
    expect(checkFor(hdmiUsb, "usb").message).toContain("does not carry USB");
  });

  it("keeps reach unconfirmed when a route length is marked unknown", () => {
    const topology = topologyWithConnection("TX-35-IW", "RX-35-POH", "hdbaset-2", ["video"], 50);
    topology.connections[0].lengthMode = "unknown";
    const result = validateTopologyConnections(topology)[0].result;

    expect(checkFor(result, "reach").status).toBe("warning");
    expect(checkFor(result, "reach").code).toBe("reach-unconfirmed");
  });

  it("blocks USB 3.x on a route whose endpoint only proves USB 2.0", () => {
    const result = validateTopologyConnections(
      topologyWithConnection("EX-100-USB3", "EX-60-USB2", "hdbaset-2", ["video", "usb-3"], 2),
    )[0].result;

    expect(result.allowed).toBe(false);
    expect(checkFor(result, "usb").status).toBe("blocker");
    expect(checkFor(result, "usb").message).toContain("USB 3.x");
  });

  it("blocks link power when the governed power direction is reversed", () => {
    const result = validateRecommendedConnection({
      fromSku: "TX-35-IW",
      toSku: "RX-500",
      services: ["video", "power"],
      transport: "hdbaset-2",
      powerRequired: true,
    });

    expect(result.allowed).toBe(false);
    expect(checkFor(result, "power").status).toBe("blocker");
    expect(checkFor(result, "power").message).toContain("reversed");
  });

  it("ignores incidental length strings and validates each endpoint reach separately", () => {
    const mxToEncoder = validateRecommendedConnection({
      fromSku: "MX-0402-MST-V2",
      toSku: "NHD-500-TX-V2",
      services: ["video"],
      transport: "hdmi",
      lengthMetres: 6,
    });
    expect(mxToEncoder.allowed).toBe(true);
    expect(checkFor(mxToEncoder, "reach").status).not.toBe("blocker");

    const switcherToMx = validateRecommendedConnection({
      fromSku: "SW-640L-TX-W",
      toSku: "MX-0402-MST-V2",
      services: ["video"],
      transport: "hdmi",
      lengthMetres: 2.5,
    });
    expect(switcherToMx.allowed).toBe(true);

    const hdbt3 = validateRecommendedConnection({
      fromSku: "MX-0403-H3-MST",
      toSku: "RX3-100",
      services: ["video"],
      transport: "hdbaset-3",
      lengthMetres: 40,
    });
    expect(hdbt3.allowed).toBe(true);
    expect(checkFor(hdbt3, "reach").status).toBe("pass");

    const arcKit = validateRecommendedConnection({
      mode: "kit",
      fromSku: "EX-40-H2-ARC",
      services: ["video"],
      transport: "hdbaset-2",
      lengthMetres: 40,
    });
    expect(arcKit.allowed).toBe(true);
    expect(checkFor(arcKit, "reach").status).not.toBe("blocker");
    expect(checkFor(arcKit, "reach").message).not.toContain("4.9m");
  });

  it("checks fibre subtype and AV-over-IP family", () => {
    const mm = validateRecommendedConnection({
      mode: "kit",
      fromSku: "EXF-300-H2",
      services: ["video"],
      transport: "fibre-mm",
      lengthMetres: 55,
    });
    expect(mm.allowed).toBe(true);

    const sm = validateRecommendedConnection({
      mode: "kit",
      fromSku: "EXF-300-H2",
      services: ["video"],
      transport: "fibre-sm",
      lengthMetres: 55,
    });
    expect(sm.allowed).toBe(false);
    expect(checkFor(sm, "transport").status).toBe("blocker");
    expect(checkFor(sm, "transport").message).toContain("single-mode");

    const family = validateRecommendedConnection({
      fromSku: "NHD-120-TX",
      toSku: "NHD-500-RX",
      services: ["video", "av-over-ip"],
      transport: "ip-av-vlan",
      lengthMetres: 20,
    });
    expect(family.allowed).toBe(false);
    expect(checkFor(family, "transport").status).toBe("blocker");
    expect(checkFor(family, "transport").message).toContain("NetworkHD");
  });

  it("allows a documented kit with an incomplete port row as a review warning", () => {
    const result = validateRecommendedConnection({
      mode: "kit",
      fromSku: "EX-40-G3",
      services: ["video"],
      transport: "hdbaset-2",
      lengthMetres: 40,
    });

    expect(result.allowed).toBe(true);
    expect(checkFor(result, "connector").status).toBe("warning");
    expect(checkFor(result, "direction").status).toBe("warning");
    expect(checkFor(result, "reach").status).toBe("pass");
  });
});

describe("governed ports in recommendation eligibility", () => {
  it("drops a NetworkHD candidate pair that cannot prove the room USB path", () => {
    const room = brief({
      roomType: "Distributed AV / AV-over-IP",
      application: "Distributed AV",
      outcome: "Route sources across a NetworkHD 500 system.",
      sourceCount: "2",
      displayCount: "2 displays",
      network: "Dedicated managed AV network",
      avoipProfile: "NetworkHD 500",
      usbNeeds: ["USB camera and USB microphone must connect to the room PC."],
    });
    const pool = selectWingmanProducts(
      ["NHD-120-TX", "NHD-500-TX", "NHD-120-RX", "NHD-500-RX"].map(product) as never,
      recommendationSlotRequest(),
    );
    const result = resolveRecommendationSystemSlots(room, pool as never);
    const encoder = result.systemSlots.find(({ slot }) => slot.kind === "avoip-encoder");
    const decoder = result.systemSlots.find(({ slot }) => slot.kind === "avoip-decoder");

    expect(encoder?.candidates.map(({ sku }) => sku)).toContain("NHD-500-TX");
    expect(encoder?.candidates.map(({ sku }) => sku)).not.toContain("NHD-120-TX");
    expect(decoder?.candidates.map(({ sku }) => sku)).toContain("NHD-500-RX");
    expect(decoder?.candidates.map(({ sku }) => sku)).not.toContain("NHD-120-RX");
    const stream = result.connections.find((connection) => connection.id === "recommended-connection-avoip-stream");
    expect(stream?.allowed).toBe(true);
    expect(stream?.checks.find((entry) => entry.dimension === "usb")?.status).toBe("pass");
  });

  it("drops a legacy extension kit that cannot carry the room USB path", () => {
    const room = brief({
      application: "single HDMI source to one remote display",
      applicationType: "single HDMI source to one remote display",
      customerWording: "Extend one 4K laptop to a display 55 metres away",
      sourceCount: 1,
      displayCount: 1,
      displayBehaviour: "same source",
      resolutionRequirement: "4K60",
      longestRun: "55m endpoint route",
      cableRun: "55m endpoint route",
      audioPath: "display audio",
      controlNeeds: "none",
      usbNeeds: ["USB camera and USB microphone must connect to the room PC."],
    });
    const pool = selectWingmanProducts(
      ["EX-100-G2", "EX-70-H2", "EX-100-KVM"].map(product) as never,
      recommendationSlotRequest(),
    );
    const result = resolveRecommendationSystemSlots(room, pool as never);
    const extension = result.systemSlots.find(({ slot }) => slot.kind === "extension");
    const skus = extension?.candidates.map(({ sku }) => sku) ?? [];

    expect(skus).toContain("EX-100-KVM");
    expect(skus).not.toContain("EX-100-G2");
    expect(skus).not.toContain("EX-70-H2");
    const kit = result.connections.find((connection) => connection.id === "recommended-connection-extension-kit");
    expect(kit?.allowed).toBe(true);
  });

  it("detects compiled USB extension wording in recommendation eligibility", () => {
    const room = brief({
      roomType: "Distributed AV / AV-over-IP",
      application: "Distributed AV",
      outcome: "Route sources across a NetworkHD 500 system.",
      sourceCount: "2",
      displayCount: "2 displays",
      network: "Dedicated managed AV network",
      avoipProfile: "NetworkHD 500",
      usbNeeds: ["A USB cable run needs extension"],
    });
    const pool = selectWingmanProducts(
      ["NHD-120-TX", "NHD-500-TX", "NHD-120-RX", "NHD-500-RX"].map(product) as never,
      recommendationSlotRequest(),
    );
    const result = resolveRecommendationSystemSlots(room, pool as never);
    const encoder = result.systemSlots.find(({ slot }) => slot.kind === "avoip-encoder");
    expect(encoder?.candidates.map(({ sku }) => sku)).toContain("NHD-500-TX");
    expect(encoder?.candidates.map(({ sku }) => sku)).not.toContain("NHD-120-TX");
  });

  it("keeps the paired HDBaseT-3 classroom matrix with USB answers", () => {
    const classroom: DiscoveryAnswers = {
      market: "corporate", environment: "meeting", opportunity: "meeting",
      scale: "single-room", "network-path": "no-network-distribution",
      sources: "two-four-sources", "source-count-exact": "4",
      "byod-connection-points": ["byod-usbc-input"],
      displays: "three-eight-displays", "display-count-exact": "3",
      "display-behaviour": ["independent-routing-per-display"],
      "signal-standard": ["1080p-standard-hdmi"],
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    };
    const remoteTopology = normaliseProjectTopology({
      devices: [
        { id: "core", name: "Switcher", category: "switching-core", signalRole: "processor" },
        { id: "remote", name: "Remote display", category: "display", signalRole: "destination" },
      ],
      connections: [{
        id: "remote-display", fromDeviceId: "core", toDeviceId: "remote",
        services: ["video", "embedded-audio"], transport: "hdbaset-3", cableCategory: "Cat6",
        videoTiming: "1080p60", lengthMode: "confirmed", lengthMetres: 40, status: "confirmed",
      }],
    });
    for (const usb of [["byod-byom"], ["usb3-high-bandwidth-path"]]) {
      const brief = compileBrief({ ...classroom, usb });
      brief.topology = remoteTopology;
      const reference = marketApplicationReference(brief, buildSystemDesign(brief).architecture);
      const specificSkus = new Set(Object.values(reference?.preferred ?? {}));
      expect(specificSkus.has("MX-0403-H3-MST")).toBe(true);
      // Match the product boundary: when a market reference exists, its
      // preferred SKUs are loaded as the slot pool.
      const pool = selectWingmanProducts(
        fullProductIndexRecords.filter((row) => specificSkus.has(String(row.sku))) as never,
        recommendationSlotRequest(),
      );
      const result = resolveRecommendationSystemSlots(brief, pool as never);
      const matrix = result.systemSlots.find(({ slot }) => slot.kind === "matrix");
      expect(matrix?.candidates.map(({ sku }) => sku)).toContain("MX-0403-H3-MST");
      if (usb[0] === "byod-byom") {
        const extension = result.systemSlots.find(({ slot }) => slot.kind === "extension");
        expect(extension?.candidates.map(({ sku }) => sku)).toContain("RX3-100");
      }
    }
  });
});

describe("governed ports in quote and export checks", () => {
  it("surfaces connection port blockers through the design assurance ledger and export gate", () => {
    const topology = topologyWithConnection("MX-0402-MST-V2", "EX-100-USB3", "hdmi", ["video"], 5);
    const products = [{ sku: "MX-0402-MST-V2", quantity: 1 }, { sku: "EX-100-USB3", quantity: 1 }];

    const ledger = buildDesignAssuranceLedger({ products, discoveryPercent: 100, topology });
    expect(ledger.blockers.some((item) => item.id.startsWith("connection-conn-1-connector-"))).toBe(true);

    const validation = validateProposalExport({ products, bomRows: [], topology });
    const blocker = validation.blockers.find((item) => item.id.startsWith("connection-conn-1-connector-"));
    expect(blocker).toBeTruthy();
    expect(blocker?.domain).toBe("chain");
    expect(validation.allowed).toBe(false);
  });

  it("uses the connection validation result for reach, power and USB quote checks", () => {
    const reach = validateTopologyConnections(
      topologyWithConnection("TX-35-IW", "RX-35-POH", "hdbaset-2", ["video"], 80),
    )[0].result;
    expect(reach.blockers.some((item) => item.dimension === "reach")).toBe(true);

    const power = validateTopologyConnections(
      topologyWithConnection("NHD-120-TX", "NHD-120-RX", "ip-av-vlan", ["video", "power"], 100),
    )[0].result;
    expect(power.blockers.some((item) => item.dimension === "power")).toBe(true);

    const usbTopology = topologyWithConnection("SW-120-TX3", "RX3-100", "hdbaset-3", ["video", "usb-3"], 20);
    const usbItems = buildConnectionAssuranceItems(usbTopology);
    expect(usbItems.some((item) => item.id.startsWith("connection-conn-1-usb-") && item.severity === "blocker")).toBe(true);
    const exportCheck = validateProposalExport({
      products: [{ sku: "SW-120-TX3", quantity: 1 }, { sku: "RX3-100", quantity: 1 }],
      bomRows: [],
      topology: usbTopology,
    });
    expect(exportCheck.blockers.some((item) => item.id.startsWith("connection-conn-1-usb-"))).toBe(true);
    const powerExport = validateProposalExport({
      products: [{ sku: "NHD-120-TX", quantity: 1 }, { sku: "NHD-120-RX", quantity: 1 }],
      bomRows: [],
      topology: topologyWithConnection("NHD-120-TX", "NHD-120-RX", "ip-av-vlan", ["video", "power"], 100),
    });
    expect(powerExport.blockers.some((item) => item.id.startsWith("connection-conn-1-power-") && item.domain === "power")).toBe(true);
    const reachExport = validateProposalExport({
      products: [{ sku: "TX-35-IW", quantity: 1 }, { sku: "RX-35-POH", quantity: 1 }],
      bomRows: [],
      topology: topologyWithConnection("TX-35-IW", "RX-35-POH", "hdbaset-2", ["video"], 80),
    });
    expect(reachExport.blockers.some((item) => item.id.startsWith("connection-conn-1-reach-") && item.domain === "reach")).toBe(true);
  });

  it("validates a single extender kit topology connection in kit mode", () => {
    const topology = topologyWithConnection("EX-100-KVM", "THIRD-PARTY-DISPLAY", "hdbaset-2", ["video", "usb-2"], 130);
    const items = buildConnectionAssuranceItems(topology);
    expect(items.some((item) => item.id.startsWith("connection-conn-1-reach-") && item.severity === "blocker")).toBe(true);
    const exportCheck = validateProposalExport({
      products: [{ sku: "EX-100-KVM", quantity: 1 }],
      bomRows: [],
      topology,
    });
    expect(exportCheck.blockers.some((item) => item.id.startsWith("connection-conn-1-reach-") && item.domain === "reach")).toBe(true);
  });

  it("honors explicit fromPort and toPort choices on a single extender kit topology connection", () => {
    const topology = topologyWithConnection("EX-100-KVM", "THIRD-PARTY-DISPLAY", "hdbaset-2", ["video", "usb-2"], 50);
    topology.devices[0].ports = [
      { id: "kit-hdmi-in", direction: "input", name: "HDMI IN", connector: "HDMI", services: ["video"], status: "confirmed" },
      { id: "kit-hdmi-out", direction: "output", name: "HDMI OUT", connector: "HDMI", services: ["video"], status: "confirmed" },
      { id: "kit-usbc-out", direction: "output", name: "USB-C OUT", connector: "USB-C", services: ["video"], status: "confirmed" },
    ];
    topology.devices[1].ports = [
      { id: "display-in", direction: "input", name: "HDMI IN", connector: "HDMI", services: ["video"], status: "confirmed" },
      { id: "display-out", direction: "output", name: "HDMI OUT", connector: "HDMI", services: ["video"], status: "confirmed" },
    ];
    topology.connections[0].fromPort = "kit-hdmi-out";
    topology.connections[0].toPort = "display-in";
    const valid = validateTopologyConnections(topology)[0].result;
    expect(valid.allowed).toBe(true);
    expect(checkFor(valid, "connector").status).toBe("pass");
    expect(checkFor(valid, "direction").status).toBe("pass");
    expect(checkFor(valid, "connector").evidence.some((line) => line.includes("HDMI OUT"))).toBe(true);

    topology.connections[0].fromPort = "kit-hdmi-in";
    const wrongFrom = validateTopologyConnections(topology)[0].result;
    expect(wrongFrom.allowed).toBe(false);
    expect(checkFor(wrongFrom, "direction").status).toBe("blocker");
    expect(checkFor(wrongFrom, "direction").code).toBe("direction-source-input");

    topology.connections[0].fromPort = "kit-hdmi-out";
    topology.connections[0].toPort = "display-out";
    const wrongTo = validateTopologyConnections(topology)[0].result;
    expect(wrongTo.allowed).toBe(false);
    expect(checkFor(wrongTo, "direction").status).toBe("blocker");
    expect(checkFor(wrongTo, "direction").code).toBe("direction-destination-output");

    topology.connections[0].fromPort = "kit-usbc-out";
    topology.connections[0].toPort = "display-in";
    const wrongConnector = validateTopologyConnections(topology)[0].result;
    expect(wrongConnector.allowed).toBe(false);
    expect(checkFor(wrongConnector, "connector").status).toBe("blocker");
    expect(checkFor(wrongConnector, "connector").message).toContain("USB-C");
    expect(checkFor(wrongConnector, "connector").message).toContain("HDMI");

    topology.connections[0].fromPort = "missing-port";
    const missingPort = validateTopologyConnections(topology)[0].result;
    expect(missingPort.allowed).toBe(false);
    expect(checkFor(missingPort, "connector").status).toBe("blocker");
    expect(checkFor(missingPort, "connector").message).toContain("missing-port");
  });

  it("honors explicit port choices when the kit is the receiving topology endpoint", () => {
    const topology = topologyWithConnection("THIRD-PARTY-LAPTOP", "EX-100-KVM", "hdbaset-2", ["video", "usb-2"], 50);
    topology.devices[0].ports = [
      { id: "laptop-out", direction: "output", name: "HDMI OUT", connector: "HDMI", services: ["video"], status: "confirmed" },
    ];
    topology.devices[1].ports = [
      { id: "kit-in", direction: "input", name: "HDMI IN", connector: "HDMI", services: ["video"], status: "confirmed" },
      { id: "kit-out", direction: "output", name: "HDMI OUT", connector: "HDMI", services: ["video"], status: "confirmed" },
    ];
    topology.connections[0].fromPort = "laptop-out";
    topology.connections[0].toPort = "kit-in";
    const valid = validateTopologyConnections(topology)[0].result;
    expect(valid.allowed).toBe(true);
    expect(checkFor(valid, "connector").status).toBe("pass");
    expect(checkFor(valid, "direction").status).toBe("pass");

    topology.connections[0].toPort = "kit-out";
    const wrongTo = validateTopologyConnections(topology)[0].result;
    expect(wrongTo.allowed).toBe(false);
    expect(checkFor(wrongTo, "direction").status).toBe("blocker");
    expect(checkFor(wrongTo, "direction").code).toBe("direction-destination-output");
  });

  it("rejects a weak USB family match for an explicit kit port connector", () => {
    const result = validateRecommendedConnection({
      mode: "kit",
      fromSku: "EX-100-USB3",
      fromPort: { id: "usb-c", name: "USB-C OUT", connector: "USB-C", direction: "output" },
      services: ["usb-2"],
      transport: "usb-extender",
      lengthMetres: 5,
    });
    expect(result.allowed).toBe(false);
    expect(checkFor(result, "connector").status).toBe("blocker");
    expect(checkFor(result, "connector").message).toContain("USB-C");
  });

  it("blocks wrong explicit topology port choices instead of selecting a matching governed port", () => {
    const wrongFrom = topologyWithConnection("MX-0402-MST-V2", "NHD-500-TX-V2", "hdmi", ["video"], 5);
    wrongFrom.devices[0].ports = [
      { id: "hdmi-out", direction: "output", name: "HDMI OUT 1", connector: "HDMI", services: ["video"], status: "confirmed" },
      { id: "usbc-out", direction: "output", name: "USB-C OUT", connector: "USB-C", services: ["video"], status: "confirmed" },
    ];
    wrongFrom.connections[0].fromPort = "usbc-out";
    const fromResult = validateTopologyConnections(wrongFrom)[0].result;
    expect(fromResult.allowed).toBe(false);
    expect(checkFor(fromResult, "connector").status).toBe("blocker");
    expect(checkFor(fromResult, "connector").message).toContain("USB-C");
    expect(checkFor(fromResult, "connector").message).toContain("HDMI");

    const wrongTo = topologyWithConnection("MX-0402-MST-V2", "NHD-500-TX-V2", "hdmi", ["video"], 5);
    wrongTo.devices[1].ports = [
      { id: "hdmi-in", direction: "input", name: "HDMI IN", connector: "HDMI", services: ["video"], status: "confirmed" },
      { id: "usbc-in", direction: "input", name: "USB-C IN", connector: "USB-C", services: ["video"], status: "confirmed" },
    ];
    wrongTo.connections[0].toPort = "usbc-in";
    const toResult = validateTopologyConnections(wrongTo)[0].result;
    expect(toResult.allowed).toBe(false);
    expect(checkFor(toResult, "connector").status).toBe("blocker");
    expect(checkFor(toResult, "connector").message).toContain("HDMI");
    expect(checkFor(toResult, "connector").message).toContain("USB-C");
  });

  it("does not create connection blockers for a valid governed topology connection", () => {
    const topology = topologyWithConnection("MX-0402-MST-V2", "NHD-500-TX-V2", "hdmi", ["video"], 5);
    const items = buildConnectionAssuranceItems(topology);
    expect(items.filter((item) => item.severity === "blocker")).toEqual([]);
    const result = validateProposalExport({
      products: [{ sku: "MX-0402-MST-V2", quantity: 1 }, { sku: "NHD-500-TX-V2", quantity: 1 }],
      bomRows: [],
      topology,
    });
    expect(result.blockers.some((item) => item.id.startsWith("connection-"))).toBe(false);
  });

  it("carries real unit, port, transport, length and BOM SKU context in a connection finding", () => {
    const topology = createBlankProjectTopology();
    topology.locations = [{ id: "room", name: "Room", type: "room-rack" }];
    topology.devices = [
      {
        id: "from", sku: "MX-0402-MST-V2", name: "Room matrix", category: "matrix", quantity: 2,
        locationId: "room", thirdParty: false, status: "confirmed",
        ports: [{ id: "out-1", direction: "output", name: "HDMI OUT 1", connector: "HDMI", services: ["video"], status: "confirmed" }],
      },
      {
        id: "to", sku: "EX-100-USB3", name: "USB extender", category: "extender", quantity: 1,
        locationId: "room", thirdParty: false, status: "confirmed",
        ports: [{ id: "in-1", direction: "input", name: "USB-C IN", connector: "USB-C", services: ["video"], status: "confirmed" }],
      },
    ] as ProjectDevice[];
    topology.connections = [{
      id: "bad-unit-link", fromDeviceId: "from", fromUnit: 2, fromPort: "out-1",
      toDeviceId: "to", toUnit: 1, toPort: "in-1",
      services: ["video"], transport: "hdmi", lengthMode: "estimated", lengthMetres: 7, status: "confirmed",
    }] as ProjectConnection[];

    const items = buildConnectionAssuranceItems(topology);
    const blocker = items.find((item) => item.id.startsWith("connection-bad-unit-link-connector-"));

    expect(blocker?.severity).toBe("blocker");
    expect(blocker?.message).toContain("Room matrix unit 2");
    expect(blocker?.message).toContain("HDMI OUT 1");
    expect(blocker?.message).toContain("USB-C IN");
    expect(blocker?.message).toContain("HDMI");
    expect(blocker?.message).toContain("7 m estimated");
    expect(blocker?.fromSku).toBe("MX-0402-MST-V2");
    expect(blocker?.toSku).toBe("EX-100-USB3");
    expect(blocker?.fromUnit).toBe(2);
    expect(blocker?.fromPort).toBe("out-1");
    expect(blocker?.toPort).toBe("in-1");
    expect(blocker?.transport).toBe("hdmi");
    expect(blocker?.lengthMetres).toBe(7);
    expect(blocker?.lengthMode).toBe("estimated");
    expect(blocker?.services).toEqual(["video"]);
    expect(blocker?.sku).toBeTruthy();
  });
});
