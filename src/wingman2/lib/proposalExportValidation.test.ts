import { describe, expect, it } from "vitest";
import {
  assertWallTransportExportable,
  validateProposalExport,
  wallSurveyCompletenessWarnings,
  wallTransportBlockers,
} from "./proposalExportValidation";
import { defaultWallRequirements, type WallRequirements } from "./videowallOptions";
import type { DiscoveryConversationItem } from "../data/projectStore";
import { createBlankProjectTopology, type ProjectDevice, type ProjectConnection } from "./projectTopology";
import { projectTopologyTechnicalChecks } from "./projectTopologyReview";

describe("required room routes at proposal export", () => {
  const partitionReview = { answers: { market: "corporate", environment: "divisible" } };
  const port = (id: string, direction: "input" | "output") =>
    ({ id, name: id, direction, connector: "HDMI", services: ["video" as const], status: "confirmed" as const });
  const device = (id: string, signalRole: ProjectDevice["signalRole"], quantity: number, ports: ProjectDevice["ports"]): ProjectDevice =>
    ({ id, name: id, category: signalRole ?? "other", signalRole, quantity, ports, locationId: "room", ownership: "third-party", thirdParty: true, status: "confirmed" });
  const cable: Pick<ProjectConnection, "services" | "transport" | "lengthMode" | "lengthMetres" | "status"> =
    { services: ["video"], transport: "hdmi", lengthMode: "confirmed", lengthMetres: 2, status: "confirmed" };
  const check = (topology: ReturnType<typeof createBlankProjectTopology>, routeReview: { answers: Record<string, unknown> } = partitionReview) =>
    validateProposalExport({ products: [], bomRows: [], topology, routeReview });
  function recordEvidence(topology: ReturnType<typeof createBlankProjectTopology>) {
    topology.technicalCheckRecords = projectTopologyTechnicalChecks(topology).map(item => ({
      checkId: item.id, evidenceFingerprint: item.evidenceFingerprint, evidence: "Test fixture AV review record", reviewedAt: "2026-12-15",
    }));
  }
  function boardroom() {
    const topology = createBlankProjectTopology();
    topology.locations = [{ id: "room", name: "Boardroom", type: "central-rack" }];
    topology.devices = [
      device("laptop", "source", 2, [port("out", "output")]),
      device("matrix", "processor", 1, [port("in1", "input"), port("in2", "input"), port("out1", "output"), port("out2", "output")]),
      device("display", "destination", 2, [port("in", "input")]),
    ];
    topology.operatingModes = [
      { id: "combined", name: "Combined room", partitionState: "open" },
      { id: "independent", name: "Independent halves", partitionState: "closed" },
    ];
    topology.connections = [1, 2].flatMap(unit => [
      { ...cable, id: `input${unit}`, fromDeviceId: "laptop", fromUnit: unit, fromPort: "out", toDeviceId: "matrix", toPort: `in${unit}` },
      { ...cable, id: `combined${unit}`, fromDeviceId: "matrix", fromPort: `out${unit}`, fromInputPortIds: ["in1"], toDeviceId: "display", toPort: "in", toUnit: unit, operatingModeIds: ["combined"] },
      { ...cable, id: `independent${unit}`, fromDeviceId: "matrix", fromPort: `out${unit}`, fromInputPortIds: [`in${unit}`], toDeviceId: "display", toPort: "in", toUnit: unit, operatingModeIds: ["independent"] },
    ]);
    topology.signalRequirements = [1, 2].flatMap(unit => [
      { id: `share${unit}`, fromDeviceId: "laptop", fromUnit: 1, toDeviceId: "display", toUnit: unit, services: ["video"], operatingModeIds: ["combined"] },
      { id: `local${unit}`, fromDeviceId: "laptop", fromUnit: unit, toDeviceId: "display", toUnit: unit, services: ["video"], operatingModeIds: ["independent"] },
    ]);
    topology.signalExclusions = [1, 2].map(unit => ({
      id: `isolate${unit}`, fromDeviceId: "laptop", fromUnit: unit, toDeviceId: "display", toUnit: 3 - unit,
      services: ["video"], operatingModeIds: ["independent"],
    }));
    return topology;
  }

  it("requires distinct evidence for both boardroom states and reopens checks after route edits", () => {
    const topology = boardroom();
    expect(check(topology).blockers.map(item => item.message).join(" ")).toMatch(/partition open.*partition closed/);
    recordEvidence(topology);
    expect(check(topology).blockers).toEqual([]);
    topology.connections = topology.connections.map(route => route.id === "independent2" ? { ...route, fromInputPortIds: ["in1", "in2"] } : route);
    expect(check(topology).blockers.map(item => item.message).join(" ")).toMatch(/partition closed/);
    recordEvidence(topology);
    expect(check(topology).blockers.map(item => item.message).join(" ")).toMatch(/isolat|prohibited/i);
  });

  it("blocks when the partition mode or combined-room route is missing", () => {
    const topology = boardroom();
    topology.connections = topology.connections.filter(route => route.id !== "combined2");
    recordEvidence(topology);
    expect(check(topology).blockers.map(item => item.message).join(" ")).toContain("Combined room");
    topology.operatingModes = topology.operatingModes?.filter(mode => mode.id !== "independent");
    expect(check(topology).blockers.map(item => item.message).join(" ")).toContain("partition closed");
  });

  it("blocks a small meeting room until its video path is verified", () => {
    const topology = createBlankProjectTopology();
    topology.locations = [{ id: "room", name: "Meeting room", type: "table" }];
    topology.devices = [device("laptop", "source", 1, [port("out", "output")]), device("display", "destination", 1, [port("in", "input")])];
    topology.connections = [{ ...cable, id: "video", fromDeviceId: "laptop", fromPort: "out", toDeviceId: "display", toPort: "in" }];
    topology.signalRequirements = [{ id: "share", fromDeviceId: "laptop", fromUnit: 1, toDeviceId: "display", toUnit: 1, services: ["video"] }];
    const review = { answers: { market: "corporate", environment: "huddle" } };
    expect(check(topology, review).blockers.map(item => item.message).join(" ")).toContain("Verify interface compatibility");
    recordEvidence(topology);
    expect(check(topology, review).blockers).toEqual([]);
    const callReview = { answers: { ...review.answers, "uc-purpose": "video-conferencing" } };
    expect(check(topology, callReview).blockers.map(item => item.message).join(" ")).toContain("required USB path");
    topology.devices[0].ports?.push({ ...port("host", "input"), connector: "USB-C", services: ["usb-2"] });
    topology.devices.push(device("videobar", "other", 1, [
      { ...port("camera-and-mic", "output"), connector: "USB-C", services: ["usb-2"] },
    ]));
    topology.connections.push({
      ...cable, id: "peripherals", fromDeviceId: "videobar", fromPort: "camera-and-mic", toDeviceId: "laptop", toPort: "host",
      transport: "usb-data", services: ["usb-2"],
    });
    topology.signalRequirements?.push({
      id: "call", fromDeviceId: "videobar", fromUnit: 1, toDeviceId: "laptop", toUnit: 1, services: ["usb-2"],
    });
    recordEvidence(topology);
    expect(check(topology, callReview).blockers).toEqual([]);
  });
});

function topologyFor(
  devices: Array<Partial<ProjectDevice> & Pick<ProjectDevice, "id" | "name">>,
  connections: Array<Partial<ProjectConnection> & Pick<ProjectConnection, "fromDeviceId" | "toDeviceId">>,
): ReturnType<typeof createBlankProjectTopology> {
  const topology = createBlankProjectTopology();
  topology.locations = [{ id: "room", name: "Room", type: "room-rack" }];
  topology.devices = devices.map((device) => ({
    category: "other",
    locationId: "room",
    quantity: 1,
    thirdParty: false,
    status: "confirmed",
    ...device,
  })) as ProjectDevice[];
  topology.connections = connections.map((connection, index) => ({
    id: `link-${index + 1}`,
    services: ["video"],
    transport: "hdmi",
    lengthMode: "unknown",
    status: "confirmed",
    ...connection,
  })) as ProjectConnection[];
  return topology;
}

it("verifies NetworkHD stream families and explicit HDMI handoffs before issue", () => {
  const skus = ["NHD-120-TX", "NHD-120-RX", "NHD-500-TX", "NHD-500-RX"];
  const products = skus.map(sku => ({ sku, quantity: 1 }));
  const topology = createBlankProjectTopology();
  topology.locations = [{ id: "rack", name: "Rack", type: "central-rack" }];
  topology.devices = skus.map((sku): ProjectDevice => ({
    id: sku, sku, name: sku, category: "processor", quantity: 1, locationId: "rack", thirdParty: false, status: "confirmed",
  }));
  const connect = (fromDeviceId: string, toDeviceId: string, transport: "hdmi" | "ip-av-vlan"): ProjectConnection => ({
    id: `${fromDeviceId}-${toDeviceId}`, fromDeviceId, toDeviceId, transport,
    services: transport === "hdmi" ? ["video"] : ["video", "av-over-ip"], lengthMode: "unknown", status: "confirmed",
  });
  topology.connections = [connect(skus[0], skus[3], "ip-av-vlan")];
  const blocked = validateProposalExport({ products, bomRows: [], topology });
  expect(blocked.blockers.some(item => item.id.startsWith("chain-networkhd-route-"))).toBe(true);

  topology.connections = [
    connect(skus[0], skus[1], "ip-av-vlan"), connect(skus[1], skus[2], "hdmi"), connect(skus[2], skus[3], "ip-av-vlan"),
  ];
  expect(validateProposalExport({ products, bomRows: [], topology }).blockers.filter(item => item.domain === "chain")).toEqual([]);
});

it("checks the assigned roles of NetworkHD transceivers", () => {
  const products = [{ sku: "NHD-600-TRX", quantity: 1, systemRole: "avoip-encoder" }];
  expect(validateProposalExport({ products, bomRows: [] }).blockers.some(item => item.id === "chain-networkhd-endpoint-roles-600")).toBe(true);
  const pair = [...products, { sku: "NHD-600-TRX", quantity: 1, systemRole: "avoip-decoder" }];
  expect(validateProposalExport({ products: pair, bomRows: [] }).blockers.filter(item => item.domain === "chain")).toEqual([]);
  const wallRequirements = { ...defaultWallRequirements, application: "led", network: "10g", sources: 4 } as const;
  const wall = validateProposalExport({ products: [{ sku: "NHD-600-TRX", quantity: 5 }], bomRows: [], wallRequirements });
  expect(wall.blockers.some(item => item.id === "chain-networkhd-endpoint-roles-600")).toBe(false);
});

function run(discoveryConversation: DiscoveryConversationItem[]) {
  return validateProposalExport({
    products: [],
    bomRows: [],
    discoveryConversation,
  });
}

const NOTE_ONLY = "Captured note only";

describe("validateProposalExport discovery-conversation gate", () => {
  it("keeps third-party confirmation visible for required complete-system rows", () => {
    const result = validateProposalExport({ products: [], bomRows: [{ item: 1, sku: "BY-OTHERS-AUDIO-SPEAKERS-1", description: "Dining speakers", role: "Audio", qty: 4, type: "Required", status: "included", evidence: "Concept", notes: "Confirm supplier." }] });
    expect(result.warnings.some((warning) => warning.id === "chain-by-others-scope")).toBe(true);
  });
  it("keeps unstructured customer notes advisory without requiring an answer choice", () => {
    const result = run([
      {
        stepId: "scale",
        question: "What is the approximate room or system scale?",
        answer: NOTE_ONLY,
        note: "It's the big exec room at the end of the corridor.",
      },
    ]);

    expect(result.allowed).toBe(true);
    expect(result.blockers).toHaveLength(0);
    const blocker = result.warnings[0];
    expect(blocker.domain).toBe("discovery");
    expect(blocker.id).toBe("discovery-note-only-scale");
    expect(blocker.message).toContain("captured as a note only");
    expect(blocker.message).toContain("scale");
  });

  it("keeps note-only wording advisory even when marked confirmed", () => {
    const result = run([
      {
        stepId: "audio",
        question: "What audio is required?",
        answer: NOTE_ONLY,
        note: "They want it loud enough for the back row.",
        confirmed: true,
      },
    ]);

    expect(result.allowed).toBe(true);
    // Confirming the note does not create a governed answer to quote against.
    expect(result.warnings.some((b) => b.id === "discovery-note-only-audio")).toBe(true);
  });

  it("warns (but does not block) on open rows that do have a governed answer", () => {
    const result = run([
      {
        stepId: "opportunity",
        question: "What type of opportunity is this?",
        answer: "Meeting room / boardroom",
        note: "The exec boardroom on the top floor.",
      },
    ]);

    expect(result.allowed).toBe(true);
    expect(result.blockers).toHaveLength(0);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].id).toBe("discovery-open-rows");
    expect(result.warnings[0].message).toContain("1 discovery conversation row");
  });

  it("passes cleanly when every captured row has a governed answer and is confirmed", () => {
    const result = run([
      {
        stepId: "opportunity",
        question: "What type of opportunity is this?",
        answer: "Meeting room / boardroom",
        note: "The exec boardroom on the top floor.",
        confirmed: true,
      },
      {
        stepId: "scale",
        question: "What is the approximate room or system scale?",
        answer: "Single large room",
        note: "",
        confirmed: true,
      },
    ]);

    expect(result.allowed).toBe(true);
    expect(result.blockers).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });

  it("reports a combined count across open rows", () => {
    const result = run([
      { stepId: "a", question: "Q1", answer: "Answer A", note: "" },
      { stepId: "b", question: "Q2", answer: "Answer B", note: "" },
    ]);

    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].message).toContain("2 discovery conversation rows");
  });

  it("flags low-confidence captures to re-verify before quote, even when confirmed", () => {
    const result = run([
      {
        stepId: "scale",
        question: "What is the approximate room or system scale?",
        answer: "Single large room",
        note: "A big room.",
        confirmed: true,
        confidence: "low",
      },
    ]);

    // Known: confirmed answers pass the open-rows gate, but the low tier still
    // warrants a "verify before quote" warning so no guess reaches the quote.
    expect(result.allowed).toBe(true);
    expect(result.blockers).toHaveLength(0);
    const low = result.warnings.find((warning) => warning.id === "discovery-low-confidence");
    expect(low).toBeDefined();
    expect(low?.domain).toBe("discovery");
    expect(low?.severity).toBe("warning");
    expect(low?.message).toContain("1 discovery answer");
    expect(low?.message).toContain("verify before quote");
  });

  it("does not flag high or matched confidence rows as low-confidence", () => {
    const result = run([
      { stepId: "a", question: "Q1", answer: "Answer A", note: "", confirmed: true, confidence: "high" },
      { stepId: "b", question: "Q2", answer: "Answer B", note: "", confirmed: true, confidence: "matched" },
    ]);
    expect(result.allowed).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });

  it("adds no discovery blockers when there is no conversation", () => {
    const result = validateProposalExport({ products: [], bomRows: [] });
    expect(result.allowed).toBe(true);
    expect(result.blockers).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });
});

describe("validateProposalExport wall transport gate", () => {
  const wall = (overrides: Partial<WallRequirements> = {}): WallRequirements => ({
    ...defaultWallRequirements,
    application: "lcd-direct",
    layout: "independent",
    columns: 2,
    rows: 1,
    sources: 2,
    windows: 2,
    ...overrides,
  });

  it("blocks export when a measured run exceeds its transport, naming the link and the fix", () => {
    const result = validateProposalExport({
      products: [],
      bomRows: [],
      wallRequirements: wall({ measuredRuns: { "display-2": 40 } }),
    });

    expect(result.allowed).toBe(false);
    expect(result.blockers).toHaveLength(1);
    const blocker = result.blockers[0];
    expect(blocker.domain).toBe("transport");
    expect(blocker.id).toBe("transport-display-2");
    // The breach names the link, the run the survey measured and the limit it broke.
    expect(blocker.message).toContain("Panel 2");
    expect(blocker.message).toContain("measured 40 m run");
    expect(blocker.message).toContain("5 m limit");
    expect(blocker.fix).toContain("active or fibre HDMI cable");
    expect(blocker.fix).toContain("5 m");
  });

  it("keeps the panel that fits clear of the one that does not", () => {
    const result = validateProposalExport({
      products: [],
      bomRows: [],
      wallRequirements: wall({ measuredRuns: { "display-2": 40 } }),
    });

    expect(result.blockers.map((blocker) => blocker.id)).toEqual(["transport-display-2"]);
    // The unmeasured panel sits exactly on its 5 m allowance, so it warns rather
    // than blocking — the run still fits, it just leaves no headroom.
    const warning = result.warnings.find((entry) => entry.id === "transport-watch-display-1");
    expect(warning?.severity).toBe("warning");
    expect(warning?.message).toContain("at the 5 m limit");
  });

  it("lets a measured run inside the limit through", () => {
    const result = validateProposalExport({
      products: [],
      bomRows: [],
      wallRequirements: wall({ measuredRuns: { "display-1": 3, "display-2": 3 } }),
    });

    expect(result.allowed).toBe(true);
    expect(result.blockers).toHaveLength(0);
    expect(result.warnings.filter((entry) => entry.domain === "transport")).toHaveLength(0);
  });

  it("reports an unverified 1GbE timing as an endpoint warning", () => {
    const issues = wallTransportBlockers(wall({
      sourceLocation: "distributed",
      network: "1g",
      sourceCustom: true,
      sourceWidth: 5120,
      sourceHeight: 1440,
      measuredRuns: { "source-1": 20 },
    }));

    expect(issues.find((issue) => issue.id === "transport-watch-source-1")).toMatchObject({
      severity: "warning",
      message: "Source 1 needs an endpoint check for 5120 × 1440 @ 60 Hz over 1GbE.",
      fix: expect.stringContaining("endpoints support"),
    });
  });

  it("fixes an over-limit loop hop on the hop, not the whole chain", () => {
    const blockers = wallTransportBlockers(wall({
      application: "lcd-loop",
      layout: "quad",
      columns: 2,
      rows: 2,
      windows: 4,
      sources: 4,
      measuredRuns: { "display-2": 8 },
    }));
    const hop = blockers.find((blocker) => blocker.id === "transport-display-2");

    expect(hop?.message).toContain("HDMI loop-through (panel to panel)");
    expect(hop?.fix).toContain("panel-to-panel hop");
    expect(hop?.fix).toContain("fibre extender");
  });

  it("fixes an over-limit copper drop with a fibre segment", () => {
    const blockers = wallTransportBlockers(wall({
      sourceLocation: "distributed",
      network: "1g",
      measuredRuns: { "display-1": 130 },
    }));
    const drop = blockers.find((blocker) => blocker.id === "transport-display-1");

    expect(drop?.message).toContain("130 m run");
    expect(drop?.message).toContain("100 m limit");
    expect(drop?.fix).toContain("fibre segment or an intermediate switch");
  });

  it("ignores a summary saved before the layout answers existed", () => {
    const legacy = { ...wall() } as Record<string, unknown>;
    delete legacy.sourceLocation;

    expect(wallTransportBlockers(legacy as unknown as WallRequirements)).toEqual([]);
    expect(validateProposalExport({ products: [], bomRows: [], wallRequirements: null }).allowed).toBe(true);
  });

  it("refuses the export with one message that carries the breach and its fix", () => {
    expect(() => assertWallTransportExportable(wall({ measuredRuns: { "display-2": 40 } })))
      .toThrow(/Proposal export blocked — 1 issue to resolve first\. Panel 2 cannot carry its run.*Fix: Use an active or fibre HDMI cable/);
    expect(() => assertWallTransportExportable(null)).not.toThrow();
    expect(() => assertWallTransportExportable(wall({ measuredRuns: { "display-2": 3 } }))).not.toThrow();
  });
});

describe("validateProposalExport wall survey completeness", () => {
  const wall = (overrides: Partial<WallRequirements> = {}): WallRequirements => ({
    ...defaultWallRequirements,
    application: "lcd-direct",
    layout: "independent",
    columns: 2,
    rows: 1,
    sources: 2,
    windows: 2,
    ...overrides,
  });
  const complete = {
    "display-1": { enclosure: "Ceiling tile", entry: "Ceiling void", termination: "HDMI faceplate" },
    "display-2": { enclosure: "Ceiling tile", entry: "Ceiling void", termination: "HDMI faceplate" },
  };

  it("warns that the survey is short without stopping the document", () => {
    const result = validateProposalExport({ products: [], bomRows: [], wallRequirements: wall() });
    const warning = result.warnings.find((entry) => entry.id === "survey-install-detail");

    // Completeness is a warning: the schedule can still print the links it has.
    expect(result.allowed).toBe(true);
    expect(result.blockers).toHaveLength(0);
    expect(warning?.domain).toBe("survey");
    expect(warning?.severity).toBe("warning");
    expect(warning?.message).toContain("Survey incomplete: 2 of 2 links are missing a display housing, a run entry or a termination");
    expect(warning?.message).toContain("Panel 2 (display housing, run entry and termination)");
    expect(warning?.fix).toContain("display housing, run entry and termination");
  });

  it("names only the cell a link is still missing", () => {
    const warning = wallSurveyCompletenessWarnings(wall({
      linkDetails: { ...complete, "display-1": { enclosure: "Ceiling tile" } },
    }))[0];

    expect(warning.message).toContain("Survey incomplete: 1 of 2 links is missing a display housing, a run entry or a termination");
    expect(warning.message).toContain("Panel 1 (run entry and termination)");
    expect(warning.message).not.toContain("Panel 2");
    expect(warning.message).not.toContain("Source 1");
  });

  it("is quiet once every link records enclosure, run entry and termination", () => {
    const result = validateProposalExport({
      products: [],
      bomRows: [],
      wallRequirements: wall({ linkDetails: complete }),
    });

    expect(wallSurveyCompletenessWarnings(wall({ linkDetails: complete }))).toEqual([]);
    expect(result.warnings.filter((entry) => entry.domain === "survey")).toEqual([]);
  });

  it("does not count a mount as the enclosure, run entry or termination a handoff needs", () => {
    const warning = wallSurveyCompletenessWarnings(wall({
      linkDetails: {
        "source-1": { mount: "Wall bracket" },
        "source-2": { mount: "Wall bracket" },
        "display-1": { mount: "Pole" },
        "display-2": { mount: "Pole" },
      },
    }))[0];

    expect(warning.message).toContain("2 of 2 links");
  });

  it("ignores a summary saved before the layout answers existed", () => {
    const legacy = { ...wall(), sourceLocation: undefined } as unknown as WallRequirements;

    expect(wallSurveyCompletenessWarnings(legacy)).toEqual([]);
    expect(wallSurveyCompletenessWarnings(null)).toEqual([]);
  });
});

describe("validateProposalExport checks that carry their own domain", () => {
  // One test per domain the guard asks for: each names the domain on the entry
  // the check produced, so `check:export-validation-domains` can see the check
  // run rather than take the registry's word for it.
  it("reports a mode-dependent connection reach warning without a product-wide false warning", () => {
    const topology = topologyFor(
      [
        {
          id: "tx", sku: "TX-35-IW", name: "In-wall transmitter", category: "transmitter", quantity: 2,
          ports: [{ id: "out", direction: "output", name: "HDBaseT OUT", connector: "HDBaseT", services: ["video"], status: "confirmed" }],
        },
        {
          id: "rx", sku: "RX-35-POH", name: "Display receiver", category: "receiver",
          ports: [{ id: "in", direction: "input", name: "HDBaseT IN", connector: "HDBaseT", services: ["video"], status: "confirmed" }],
        },
      ],
      [{
        id: "long-display-run", fromDeviceId: "tx", fromUnit: 2, fromPort: "out",
        toDeviceId: "rx", toPort: "in",
        transport: "hdbaset-2", lengthMode: "confirmed", lengthMetres: 50,
      }],
    );
    const result = validateProposalExport({
      products: [
        { sku: "TX-35-IW", quantity: 2 },
        { sku: "RX-35-POH", quantity: 1 },
        // An unrelated product on the BOM must not be blamed for this run.
        { sku: "MX-0402-MST-V2", quantity: 1 },
      ],
      bomRows: [],
      topology,
    });
    const warning = result.warnings.find((entry) => entry.id.startsWith("connection-long-display-run-reach-"));

    expect(result.allowed).toBe(true);
    expect(result.blockers).toEqual([]);
    expect(result.engineeringReady).toBe(false);
    expect(result.openChecks).toEqual(result.warnings);
    expect(warning?.domain).toBe("reach");
    expect(warning?.severity).toBe("warning");
    expect(warning?.message).toContain("In-wall transmitter unit 2");
    expect(warning?.message).toContain("HDBaseT OUT");
    expect(warning?.message).toContain("HDBaseT 2.0");
    expect(warning?.message).toContain("50 m confirmed");
    expect(result.warnings.some((entry) => entry.id.startsWith("reach-"))).toBe(false);
    expect(result.warnings.some((entry) => entry.id.includes("MX-0402-MST-V2"))).toBe(false);
  });

  it("reports link power failure through the connection validator, tied to its unit and BOM product", () => {
    const topology = topologyFor(
      [
        {
          id: "tx", sku: "NHD-120-TX", name: "Encoder", category: "transmitter", quantity: 2,
          ports: [{ id: "out", direction: "output", name: "HDMI OUT", connector: "HDMI", services: ["video"], status: "confirmed" }],
        },
        {
          id: "rx", sku: "NHD-120-RX", name: "Decoder", category: "receiver",
          ports: [{ id: "in", direction: "input", name: "HDMI IN", connector: "HDMI", services: ["video"], status: "confirmed" }],
        },
      ],
      [{
        id: "power-link", fromDeviceId: "tx", toDeviceId: "rx", fromPort: "out", toPort: "in",
        transport: "ip-av-vlan", services: ["video", "power"], lengthMode: "confirmed", lengthMetres: 100,
      }],
    );
    const result = validateProposalExport({
      products: [{ sku: "NHD-120-TX", quantity: 2 }, { sku: "NHD-120-RX", quantity: 1 }],
      bomRows: [],
      topology,
    });
    const blocker = result.blockers.find((entry) => entry.id.startsWith("connection-power-link-power-"));

    expect(result.allowed).toBe(false);
    expect(result.engineeringReady).toBe(false);
    expect(blocker?.domain).toBe("power");
    expect(blocker?.sku).toBe("NHD-120-TX");
    expect(blocker?.message).toContain("Encoder");
    expect(blocker?.message).toContain("IP AV-VLAN");
    expect(blocker?.message).toContain("100 m confirmed");
  });

  it("reports a USB service failure on the route that requests it", () => {
    const topology = topologyFor(
      [
        {
          id: "from", sku: "MX-0402-MST-V2", name: "Switcher", category: "switcher",
          ports: [{ id: "out", direction: "output", name: "HDMI OUT", connector: "HDMI", services: ["video"], status: "confirmed" }],
        },
        {
          id: "to", sku: "NHD-500-TX-V2", name: "Encoder", category: "encoder",
          ports: [{ id: "in", direction: "input", name: "HDMI IN", connector: "HDMI", services: ["video"], status: "confirmed" }],
        },
      ],
      [{
        id: "usb-route", fromDeviceId: "from", fromPort: "out", toDeviceId: "to", toPort: "in",
        transport: "hdmi", services: ["video", "usb-2"], lengthMode: "confirmed", lengthMetres: 5,
      }],
    );
    const result = validateProposalExport({
      products: [{ sku: "MX-0402-MST-V2", quantity: 1 }, { sku: "NHD-500-TX-V2", quantity: 1 }],
      bomRows: [],
      topology,
    });
    const blocker = result.blockers.find((entry) => entry.id.startsWith("connection-usb-route-usb-"));

    expect(result.allowed).toBe(false);
    expect(blocker?.severity).toBe("blocker");
    expect(blocker?.message).toContain("Switcher");
    expect(blocker?.message).toContain("5 m confirmed");
    expect(blocker?.message).toContain("does not carry USB");
  });

  it("blocks a selected product its lifecycle record no longer allows quoting", () => {
    const result = validateProposalExport({
      products: [{ sku: "CAB-HAOC-6", quantity: 1 }],
      bomRows: [],
    });
    const blocker = result.blockers.find((entry) => entry.id === "lifecycle-CAB-HAOC-6");

    expect(result.allowed).toBe(false);
    expect(blocker?.domain).toBe("lifecycle");
    expect(blocker?.message).toContain("discontinued");
    // The quote has to move on, so the fix names the way out rather than only
    // reporting the status.
    expect(blocker?.fix).toContain("current product");

    // A current product and a cable are quotable: lifecycle only stops the
    // document for a SKU the business list has retired.
    const quotable = validateProposalExport({
      products: [{ sku: "APO-210-UC", quantity: 1 }, { sku: "CAB-HAOC-15", quantity: 2 }],
      bomRows: [],
    });
    expect(quotable.blockers.some((entry) => entry.domain === "lifecycle")).toBe(false);
  });

  it("blocks a BOM that still carries a TBC placeholder", () => {
    const result = validateProposalExport({
      products: [],
      bomRows: [{ item: 1, sku: "TBC-DISPLAY", description: "Display", role: "Display", qty: 1, type: "Required", status: "included", evidence: "Concept", notes: "Display brand TBC." }],
    });
    const blocker = result.blockers.find((entry) => entry.id === "chain-tbc-dependencies");

    expect(result.allowed).toBe(false);
    expect(blocker?.domain).toBe("chain");
    expect(blocker?.message).toContain("1 BOM row(s) are still placeholders");
  });

  it("does not treat a standalone wireless presentation switcher as an unmatched transmitter", () => {
    for (const sku of ["SW-220-TX-W", "SW-620-TX-W", "SW-620L-TX-W", "SW-640L-TX-W", "SW-660-TX-W"]) {
      const switcher = validateProposalExport({ products: [{ sku, quantity: 1 }], bomRows: [] });
      expect(switcher.blockers.some((entry) => entry.id === "chain-tx-without-rx")).toBe(false);
    }
    for (const sku of ["SW-130-TX-UK", "SW-510-TX-W", "SW-540-TX-W"]) {
      const transmitter = validateProposalExport({ products: [{ sku, quantity: 1 }], bomRows: [] });
      expect(transmitter.blockers.some((entry) => entry.id === "chain-tx-without-rx")).toBe(true);
    }
  });

  it("blocks a quoted HDBaseT display receiver when the measured run exceeds its rating", () => {
    const result = validateProposalExport({
      products: [],
      bomRows: [{ item: 1, sku: "RX-700", description: "HDBaseT display receiver", role: "Display receiver", qty: 1, type: "Required", status: "included", evidence: "Concept", notes: "" }],
      displayRunMetres: 130,
    });
    const blocker = result.blockers.find((entry) => entry.id === "display-run-over-limit");

    expect(result.allowed).toBe(false);
    expect(blocker?.domain).toBe("display-run");
    expect(blocker?.message).toContain("130 m display run");
  });
});

describe("validateProposalExport required signal paths", () => {
  const sourceAndDisplay = () => [
    { id: "source", name: "Laptop", signalRole: "source" as const, category: "source" },
    { id: "display", name: "Display", signalRole: "destination" as const, category: "display" },
  ];

  it("blocks a required source-to-destination path with no recorded route", () => {
    const topology = topologyFor(sourceAndDisplay(), []);
    topology.signalRequirements = [{
      id: "laptop-to-display", fromDeviceId: "source", fromUnit: 1,
      toDeviceId: "display", toUnit: 1, services: ["video"],
    }];
    const result = validateProposalExport({ products: [], bomRows: [], topology });
    const blocker = result.blockers.find((entry) => entry.id.startsWith("signal-path-laptop-to-display"));

    expect(result.allowed).toBe(false);
    expect(result.engineeringReady).toBe(false);
    expect(blocker?.domain).toBe("signal-path");
    expect(blocker?.severity).toBe("blocker");
    expect(blocker?.message).toContain("No recorded directed route carries video from Laptop to Display");
    expect(blocker?.fix).toContain("does not infer all-to-all routing");
  });

  it("keeps an unconfirmed route open while the export stays allowed", () => {
    const topology = topologyFor(sourceAndDisplay(), [{
      id: "laptop-link", fromDeviceId: "source", toDeviceId: "display",
      services: ["video"], transport: "hdmi", lengthMode: "confirmed", lengthMetres: 5,
      status: "assumed",
    }]);
    topology.signalRequirements = [{
      id: "laptop-to-display", fromDeviceId: "source", fromUnit: 1,
      toDeviceId: "display", toUnit: 1, services: ["video"],
    }];
    const result = validateProposalExport({ products: [], bomRows: [], topology });
    const open = result.warnings.find((entry) => entry.id.startsWith("signal-path-laptop-to-display"));

    expect(result.allowed).toBe(true);
    expect(result.engineeringReady).toBe(false);
    expect(result.blockers).toEqual([]);
    expect(open?.domain).toBe("signal-path");
    expect(open?.severity).toBe("warning");
    expect(open?.message).toContain("assumed or unknown");
    expect(result.openChecks.some((entry) => entry.id === open?.id)).toBe(true);
  });

  it("accepts a confirmed path carrying the required service and reports engineering readiness", () => {
    const topology = topologyFor(sourceAndDisplay(), [{
      id: "laptop-link", fromDeviceId: "source", toDeviceId: "display",
      services: ["video"], transport: "hdmi", lengthMode: "confirmed", lengthMetres: 5,
      status: "confirmed",
    }]);
    topology.signalRequirements = [{
      id: "laptop-to-display", fromDeviceId: "source", fromUnit: 1,
      toDeviceId: "display", toUnit: 1, services: ["video"],
    }];
    const result = validateProposalExport({ products: [], bomRows: [], topology });

    expect(result.allowed).toBe(true);
    expect(result.engineeringReady).toBe(true);
    expect(result.openChecks).toEqual([]);
    expect(result.warnings.some((entry) => entry.domain === "signal-path")).toBe(false);
  });

  it("checks the path in every recorded operating mode and names the mode that is missing it", () => {
    const topology = topologyFor(sourceAndDisplay(), [{
      id: "split-only-link", fromDeviceId: "source", toDeviceId: "display",
      services: ["video"], transport: "hdmi", lengthMode: "confirmed", lengthMetres: 5,
      status: "confirmed", operatingModeIds: ["split"],
    }]);
    topology.operatingModes = [
      { id: "split", name: "Split rooms", partitionState: "closed" },
      { id: "combined", name: "Combined room", partitionState: "open" },
    ];
    topology.signalRequirements = [{
      id: "combined-video", fromDeviceId: "source", fromUnit: 1,
      toDeviceId: "display", toUnit: 1, services: ["video"],
    }];
    const result = validateProposalExport({ products: [], bomRows: [], topology });
    const blocker = result.blockers.find((entry) => entry.id.includes("combined-video-combined-video-missing"));

    expect(result.allowed).toBe(false);
    expect(blocker?.domain).toBe("signal-path");
    expect(blocker?.message).toContain("No recorded directed route carries video from Laptop to Display in Combined room");
    expect(result.blockers.some((entry) => entry.id.includes("combined-video-split"))).toBe(false);
  });
});
