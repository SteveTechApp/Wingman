import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { discoveryBriefToFinderNeed } from "../data/workflowHandoff";
import { compileDiscoveryBrief } from "../pages/discovery/discoveryBriefBuilder";
import { getVisibleDiscoveryQuestions } from "../pages/discovery/discoveryQuestions";
import { DISCOVERY_MARKETS } from "../pages/discovery/discoveryMarketContext";
import type { DiscoveryAnswers } from "../pages/discovery/discoveryTypes";
import { buildSystemDesign } from "./discoverySystemDesign";
import { discoveryVideoWallHandoff } from "./videowallHandoff";
import { marketApplicationReference } from "./marketApplicationReference";
import { clearProductIntelligenceIndexCache } from "./productIntelligenceIndexCache";
import { normaliseProjectTopology } from "./projectTopology";
import { loadRecommendationsDecisionBoundary } from "./recommendationsDecisionBoundary";

function compile(answers: DiscoveryAnswers, topology = normaliseProjectTopology({})) {
  const application = String(answers.opportunity);
  const questions = getVisibleDiscoveryQuestions(application, answers);
  return compileDiscoveryBrief({
    answers, topology, notes: {}, discoveryQuestions: questions, modeQuestions: questions,
    basicQuestionIds: new Set(), progressiveMode: "expert", selectedApplication: application,
    capturedSummary: [], opportunityDescription: "", clientName: "", contactName: "", siteName: "",
    budgetLevel: "", timeline: "", completionPercent: 80, confirmedSteps: {}, confidenceByStep: {},
    confidenceScoresByStep: {}, decisionIntegrity: { canProceedToRecommendation: true, issues: [] },
  });
}

function referenceFor(brief: ReturnType<typeof compile>) {
  return marketApplicationReference(brief, buildSystemDesign(brief).architecture);
}

const classroom: DiscoveryAnswers = {
  market: "education", environment: "classroom", opportunity: "classroom",
  scale: "single-room", "network-path": "no-network-distribution",
  sources: "two-four-sources", "source-count-exact": "4",
  "byod-connection-points": ["byod-usbc-input"],
  displays: "two-displays", "display-count-exact": "2",
  "display-behaviour": ["independent-routing-per-display"],
  "signal-standard": ["1080p-standard-hdmi"],
  "uc-purpose": ["video-conferencing"], "uc-platform": ["microsoft-teams-room"],
  "mtr-av-integration": "mtr-feed-to-av-only", "uc-camera": ["fixed-usb-camera"],
  "uc-camera-count": "one-camera",
};

const sportsVenue: DiscoveryAnswers = {
  market: "hospitality", environment: "sports", opportunity: "hospitality",
  "network-path": "dedicated-av-lan", "avoip-profile": "multiview-avoip",
  sources: "two-four-sources", "source-count-exact": "4",
  displays: "one-display", "display-count-exact": "1",
  "display-behaviour": ["multiview-on-one-output"], "multiview-destination": ["multiview-single-display"],
  "multiview-operation": ["two-four-simultaneous"],
  "signal-standard": ["1080p-standard-hdmi"],
};

beforeAll(() => {
  vi.stubGlobal("fetch", vi.fn(async (request: string | URL | Request) => {
    const path = String(request);
    if (path.startsWith("/product-intelligence-")) {
      return new Response(readFileSync(join(process.cwd(), "public", path), "utf8"));
    }
    return Response.json({ records: [] });
  }));
  clearProductIntelligenceIndexCache();
});

describe("brochure schematics applied to captured Discovery", () => {
  it("uses the compact casting switcher for a two-input, single-screen huddle room", async () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "huddle", opportunity: "meeting",
      "source-count-exact": "2", displays: "one-display", "display-count-exact": "1",
      "display-behaviour": ["same-content-all-displays"],
      "byod-connection-points": ["byod-hdmi-input", "byod-wireless-receiver"],
      usb: ["no-usb"],
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "presentation-core")?.candidates[0]?.sku).toBe("SW-220-TX-W");
  });
  it("selects the wireless host core when a huddle room asks for a dongle workflow", async () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "huddle", opportunity: "meeting",
      "source-count-exact": "2", displays: "one-display", "display-count-exact": "1",
      "display-behaviour": ["same-content-all-displays"],
      "byod-connection-points": ["byod-hdmi-input", "byod-wireless-receiver"],
      "wireless-presentation-operation": ["button-dongle-workflow"],
      usb: ["no-usb"],
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const reference = referenceFor(brief);
    expect(reference?.preferred["presentation-core"]).toBe("SW-640L-TX-W");
    expect(reference?.signalPath).toMatch(/APO-DG2 dongles only for the confirmed button workflow/i);
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "presentation-core")?.candidates[0]?.sku).toBe("SW-640L-TX-W");
  });
  it("selects an integrated wired meeting-room switcher for independently routed screens", async () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "matrix")?.candidates[0]?.sku).toBe("MX-0402-MST-V2");
    expect(result.design.slots.some(slot => slot.kind === "presentation-core")).toBe(false);
    expect(referenceFor(compile({ ...brief.discoveryAnswers, "display-behaviour": ["same-content-all-displays"] }))).toBeUndefined();
  });

  it("selects the presentation-switcher core for a wired single-screen meeting room needing MST and room USB devices", async () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      displays: "one-display", "display-count-exact": "1",
      "display-behaviour": ["same-content-all-displays"],
      "byod-connection-points": ["byod-hdmi-input", "byod-usbc-input", "byod-usbc-mst"],
      usb: ["byod-byom"],
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const reference = referenceFor(brief);
    expect(reference?.preferred["presentation-core"]).toBe("MX-0402-MST-V2");
    expect(reference?.signalPath).toMatch(/USB-C MST/i);
    expect(reference?.checks.join(" ")).toMatch(/APO-DG2 is a dongle accessory/i);
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "presentation-core")?.candidates[0]?.sku).toBe("MX-0402-MST-V2");
  });

  it("selects the wireless host core for a single-screen meeting room needing wireless UC", async () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      displays: "one-display", "display-count-exact": "1",
      "display-behaviour": ["same-content-all-displays"],
      "byod-connection-points": ["byod-hdmi-input", "byod-usbc-input", "byod-wireless-receiver"],
      usb: ["byod-byom"],
    });
    const reference = referenceFor(brief);
    expect(reference?.preferred["presentation-core"]).toBe("SW-640L-TX-W");
    expect(reference?.title).toMatch(/wireless UC/i);
    expect(reference?.signalPath).toMatch(/wireless host core/i);
    expect(reference?.checks.join(" ")).toMatch(/APO-DG2 is a dongle accessory, not a standalone receiver/i);
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "presentation-core")?.candidates[0]?.sku).toBe("SW-640L-TX-W");
  });

  it("records fixed room devices, MST and BYOD USB ownership as design evidence", () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      "byod-connection-points": ["byod-usbc-input", "byod-usbc-mst"],
      usb: ["byod-byom"],
      "source-device-workflows": ["room-pc-uc-source", "user-laptops"],
      "physical-source-inputs": JSON.stringify([
        { id: "fixed-pc", name: "Finance room PC", type: "room-pc-uc-source", position: "room-rack", connector: "hdmi" },
        { id: "visitor", name: "Visitor laptop", type: "user-laptops", position: "table", connector: "usb-c" },
      ]),
    });
    expect(brief.roomModel?.fixedRoomDevices).toEqual(["Finance room PC"]);
    expect(brief.roomModel?.visitorByodDevices).toEqual(["Visitor laptop"]);
    expect(brief.roomModel?.usbGuestHostShared).toBe(true);
    expect(brief.roomModel?.usbOwnershipKnown).toBe(true);
    const design = buildSystemDesign(brief);
    expect(design.openQuestions.join(" ")).toMatch(/MST/i);
    expect(design.openQuestions.join(" ")).toMatch(/USB-C MST is display routing, not USB device switching/i);
    const switching = design.slots.find(slot => slot.kind === "matrix") ?? design.slots.find(slot => slot.kind === "presentation-core");
    expect(switching?.derivedFrom.join(" ")).toMatch(/fixed room devices/i);
    expect(switching?.derivedFrom.join(" ")).toMatch(/visitor BYOD devices/i);
  });

  it("keeps wireless presentation versus wireless UC unconfirmed when USB needs are unknown", () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      displays: "one-display", "display-count-exact": "1",
      "display-behaviour": ["same-content-all-displays"],
      "byod-connection-points": ["byod-hdmi-input", "byod-usbc-input", "byod-wireless-receiver"],
      usb: ["unknown-usb"],
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    expect(brief.roomModel?.usbOwnershipKnown).toBe(false);
    const reference = referenceFor(brief);
    expect(reference?.preferred["presentation-core"]).toBe("SW-640L-TX-W");
    expect(reference?.title).toMatch(/confirm UC\/BYOM/i);
    expect(reference?.signalPath).toMatch(/Confirm whether wireless sharing is presentation-only or wireless UC\/BYOM/i);
    const design = buildSystemDesign(brief);
    expect(design.openQuestions.join(" ")).toMatch(/Confirm whether wireless sharing is presentation-only or wireless UC\/BYOM/i);
    const switching = design.slots.find(slot => slot.kind === "presentation-core");
    expect(switching?.derivedFrom.join(" ")).toMatch(/not yet confirmed/i);
  });

  it("keeps wireless presentation versus wireless UC unconfirmed for transport-only USB answers", () => {
    for (const usbAnswer of ["room-host-usb2", "usb3-high-bandwidth-path", "usb-extension-required"]) {
      const brief = compile({
        ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
        displays: "one-display", "display-count-exact": "1",
        "display-behaviour": ["same-content-all-displays"],
        "byod-connection-points": ["byod-hdmi-input", "byod-usbc-input", "byod-wireless-receiver"],
        usb: [usbAnswer],
        "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
      });
      expect(brief.roomModel?.usbOwnershipKnown, usbAnswer).toBe(false);
      expect(brief.roomModel?.usbGuestHostShared, usbAnswer).toBe(false);
      const reference = referenceFor(brief);
      expect(reference?.preferred["presentation-core"], usbAnswer).toBe("SW-640L-TX-W");
      expect(reference?.title, usbAnswer).toMatch(/confirm UC\/BYOM/i);
      expect(reference?.signalPath, usbAnswer).toMatch(/Confirm whether wireless sharing is presentation-only or wireless UC\/BYOM/i);
      const design = buildSystemDesign(brief);
      expect(design.openQuestions.join(" "), usbAnswer).toMatch(/Confirm whether wireless sharing is presentation-only or wireless UC\/BYOM/i);
      expect(design.slots.find(slot => slot.kind === "presentation-core")?.derivedFrom.join(" "), usbAnswer).toMatch(/not yet confirmed/i);
    }
  });

  it("keeps incoming room feeds out of fixed-device ownership and treats the wireless receiver as fixed infrastructure", () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      "source-device-workflows": ["wireless-casting-source", "streaming-feed-in", "user-laptops"],
      "physical-source-inputs": JSON.stringify([
        { id: "rx", name: "Room wireless receiver", type: "wireless-casting-source", position: "room-rack", connector: "hdmi" },
        { id: "stream", name: "Remote stream feed", type: "streaming-feed-in", position: "network", connector: "shared-ip-network" },
      ]),
    });
    expect(brief.roomModel?.fixedRoomDevices).toEqual(["Room wireless receiver"]);
    expect(brief.roomModel?.fixedRoomDevices).not.toContain("Remote stream feed");
    expect(brief.roomModel?.visitorByodDevices).toEqual(["Local laptop connection (BYOD)"]);
  });

  it("selects the wireless core when a dual-display meeting room needs casting", async () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      "byod-connection-points": ["byod-usbc-input", "byod-wireless-receiver"],
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "matrix")?.candidates[0]?.sku).toBe("SW-640L-TX-W");
    expect(result.design.slots.some(slot => slot.kind === "presentation-core")).toBe(false);
    const mirroredBrief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      "byod-connection-points": ["byod-usbc-input", "byod-wireless-receiver"],
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
      "display-behaviour": ["same-content-all-displays"],
    });
    const mirroredReference = referenceFor(mirroredBrief);
    expect(mirroredReference?.coversMirroredOutputs).toBe(true);
    expect(mirroredReference?.preferred["presentation-core"]).toBe("SW-640L-TX-W");
    const mirroredResult = await loadRecommendationsDecisionBoundary(mirroredBrief, discoveryBriefToFinderNeed(mirroredBrief) ?? {});
    expect(mirroredResult.systemSlots.find(entry => entry.slot.kind === "presentation-core")?.candidates[0]?.sku).toBe("SW-640L-TX-W");
    expect(mirroredResult.systemSlots.some(entry => entry.slot.kind === "splitter")).toBe(false);
  });

  it("selects the wireless core for a classroom with wired and wireless sharing", async () => {
    const answers: DiscoveryAnswers = {
      ...classroom,
      "byod-connection-points": ["byod-hdmi-input", "byod-usbc-input", "byod-wireless-receiver"],
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [], "uc-camera-count": "", "mtr-av-integration": "",
    };
    const brief = compile(answers);
    const reference = referenceFor(brief);
    expect(reference?.title).toMatch(/wired and wireless/i);
    expect(reference?.source).toContain("Education Solutions, PDF page 9");
    expect(reference?.preferred.matrix).toBe("SW-640L-TX-W");
    expect(reference?.signalPath).toMatch(/four-source multiview/i);
    expect(reference?.checks.join(" ")).toMatch(/APO-DG2 is a dongle accessory/i);
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "matrix")?.candidates[0]?.sku).toBe("SW-640L-TX-W");
    const singleDisplay = referenceFor(compile({
      ...answers,
      displays: "one-display", "display-count-exact": "1",
      "display-behaviour": ["same-content-all-displays"],
    }));
    expect(singleDisplay?.preferred["presentation-core"]).toBe("SW-640L-TX-W");
    expect(singleDisplay?.source).toContain("Education Solutions, PDF page 9");
    const mirrored = compile({ ...answers, "display-behaviour": ["same-content-all-displays"] });
    const mirroredReference = referenceFor(mirrored);
    expect(mirroredReference?.coversMirroredOutputs).toBe(true);
    expect(mirroredReference?.preferred["presentation-core"]).toBe("SW-640L-TX-W");
    const mirroredResult = await loadRecommendationsDecisionBoundary(mirrored, discoveryBriefToFinderNeed(mirrored) ?? {});
    expect(mirroredResult.systemSlots.find(entry => entry.slot.kind === "presentation-core")?.candidates[0]?.sku).toBe("SW-640L-TX-W");
    expect(mirroredResult.systemSlots.some(entry => entry.slot.kind === "splitter")).toBe(false);
  });

  it("pairs the three-output core with its receiver only for a documented HDBaseT run", async () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      displays: "three-eight-displays", "display-count-exact": "3",
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const route = {
      id: "remote-display", fromDeviceId: "core", toDeviceId: "remote",
      services: ["video", "embedded-audio"], transport: "hdbaset-3", cableCategory: "Cat6", videoTiming: "1080p60",
      lengthMode: "confirmed", lengthMetres: 40, status: "confirmed",
    } as const;
    brief.topology = normaliseProjectTopology({
      devices: [
        { id: "core", name: "Switcher", category: "switching-core", signalRole: "processor" },
        { id: "remote", name: "Remote display", category: "display", signalRole: "destination" },
      ],
      connections: [route],
    });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "matrix")?.candidates.map(row => row.sku)).toEqual(["MX-0403-H3-MST"]);
    expect(result.systemSlots.find(entry => entry.slot.kind === "extension")?.candidates.map(row => row.sku)).toEqual(["RX3-100"]);
    brief.topology.connections[0].lengthMetres = 101;
    expect(referenceFor(brief)).toBeUndefined();
  });

  it("accepts a normal generated display route with embedded audio once confirmed", () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      displays: "three-eight-displays", "display-count-exact": "3",
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const topology = brief.topology;
    if (!topology) throw new Error("Expected generated topology");
    const longVideoRoutes = topology.connections.filter(route =>
      route.transport === "hdbaset-3" && route.services.includes("video"));
    expect(longVideoRoutes).toHaveLength(3);
    const [remoteRun, ...localRuns] = longVideoRoutes;
    expect(localRuns).toHaveLength(2);
    expect(remoteRun.services).toEqual(["video", "embedded-audio"]);
    expect(topology.devices.find(device => device.id === remoteRun.fromDeviceId)?.category).toBe("hdbaset-transmitter");
    expect(topology.devices.find(device => device.id === remoteRun.toDeviceId)?.category).toBe("hdbaset-receiver");
    // Model the other two screens as local HDMI routes, keeping the generated
    // transmitter, receiver and embedded-audio trunk shape for the remote run.
    localRuns.forEach((route) => {
      route.transport = "hdmi";
      route.status = "confirmed";
      route.lengthMode = "confirmed";
      route.lengthMetres = 2;
      route.cableCategory = undefined;
    });
    remoteRun.status = "confirmed";
    remoteRun.lengthMode = "confirmed";
    remoteRun.lengthMetres = 40;
    remoteRun.videoTiming = "1080p60";
    remoteRun.cableCategory = "Cat6";
    expect(referenceFor(brief)?.title).toBe("Meeting room with two local displays and one extended display");
    expect(referenceFor(brief)?.preferred).toMatchObject({ matrix: "MX-0403-H3-MST", extension: "RX3-100" });
  });

  it("rejects a matching-length route that is not a confirmed display run", () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      displays: "three-eight-displays", "display-count-exact": "3",
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const route = {
      id: "remote-display", fromDeviceId: "core", toDeviceId: "remote",
      services: ["video"], transport: "hdbaset-3", cableCategory: "Cat6", videoTiming: "1080p60",
      lengthMode: "confirmed", lengthMetres: 40, status: "confirmed",
    } as const;
    brief.topology = normaliseProjectTopology({
      devices: [
        { id: "core", name: "Switcher", category: "switching-core", signalRole: "processor" },
        { id: "camera", name: "Camera", category: "camera", signalRole: "source" },
        { id: "remote", name: "Remote display", category: "display", signalRole: "destination" },
      ],
      connections: [route],
    });
    expect(referenceFor(brief)).toBeDefined();
    brief.topology.connections[0].status = "assumed";
    expect(referenceFor(brief)).toBeUndefined();
    brief.topology.connections[0].status = "confirmed";
    brief.topology.connections[0].services = ["video", "usb-3"];
    expect(referenceFor(brief)).toBeUndefined();
    brief.topology.connections[0].services = ["video"];
    brief.topology.connections[0].fromDeviceId = "camera";
    expect(referenceFor(brief)).toBeUndefined();
  });
  it("uses the current dual-display classroom matrix and leaves an unapproved bar out of the selection", async () => {
    const brief = compile(classroom);
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.marketReference?.title).toBe("Dual-display Teams classroom");
    const leads = Object.fromEntries(result.systemSlots.map(entry => [entry.slot.kind, entry.candidates[0]?.sku]));
    expect(leads).toMatchObject({ matrix: "MX-0402-MST-V2" });
    expect(result.systemSlots.flatMap(entry => entry.candidates.map(decision => decision.sku))).not.toContain("HALO-VX10-V2");
    expect(result.design.slots.some(slot => slot.kind === "presentation-core")).toBe(false);
    expect(result.systemSlots.find(entry => entry.slot.kind === "microphone")?.ucCovered).toBe(true);
    expect(brief.roomModel?.cameraRouting).toEqual(["Send to the call"]);
    expect(brief.discoveryAnswers?.["uc-camera-routing"]).toBeUndefined();
  });

  it("keeps standalone Teams and unknown display count out of the classroom combination", () => {
    expect(referenceFor(compile({ ...classroom, "mtr-av-integration": "standalone-mtr" }))).toBeUndefined();
    expect(referenceFor(compile({ ...classroom, "display-count-exact": "", displays: "three-eight-displays" }))).toBeUndefined();
  });

  it("recognises the local classroom from its AV workflow without a separate network answer", () => {
    expect(referenceFor(compile({ ...classroom, "network-path": "", "source-count-exact": "" }))?.title).toBe("Dual-display Teams classroom");
    expect(referenceFor(compile({ ...classroom, "network-path": "dedicated-av-lan" }))).toBeUndefined();
  });

  it("uses a coherent NetworkHD 100 combination for a single confirmed multiview destination", async () => {
    const brief = compile(sportsVenue);
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.marketReference?.source).toContain("PDF page 7");
    expect(result.systemSlots.map(entry => [entry.slot.kind, entry.candidates[0]?.sku, entry.slot.quantity])).toEqual([
      ["avoip-encoder", "NHD-120-TX", 4],
      ["multiview", "NHD-150-RX", 1],
      ["avoip-control", "NHD-CTL-PRO-V2", 1],
    ]);
  });

  it("carries a mixed venue display plan through the brief, topology and wall handoff", () => {
    const answers = {
      ...sportsVenue,
      "display-roles": ["zoned-tvs", "menu-signage", "main-projector", "led-wall"],
      "display-role-count-zoned-tvs": "6",
      "display-role-count-menu-signage": "2",
      "display-role-count-led-wall": "2",
      "primary-display": "single-projector",
      "display-behaviour": ["independent-routing-per-display", "video-wall-or-processor-feed"],
      "network-path": "no-network-distribution",
    };
    const brief = compile(answers);
    expect(brief.roomModel).toMatchObject({
      displayCount: "11",
      primaryDisplayArrangement: "Main projector",
      videoWallRequirement: "LED video wall",
      displayRoleSummary: ["Zoned TVs for matches and channels — 6", "Menu boards and digital signage — 2",
        "Main projector", "LED video wall — 2 upstream feeds"],
    });
    const topology = normaliseProjectTopology(brief.roomModel?.topology);
    expect(topology.devices.filter(device => device.category === "display")).toHaveLength(10);
    expect(topology.connections.filter(connection => connection.toDeviceId === "device-led-wall")
      .map(connection => connection.toPort)).toEqual(["video-in-1", "video-in-2"]);
    expect(buildSystemDesign(brief).architecture).toBe("matrix");
    expect(discoveryVideoWallHandoff(answers)?.requirements).toMatchObject({ application: "led", layout: "single" });

    const pending = compile({ ...answers, "display-role-count-menu-signage": "" });
    expect(pending.roomModel?.displayCount).toBe("");
    expect(pending.missingInformation).toContain("Confirm the number of menu boards or signage displays.");
    expect(normaliseProjectTopology(pending.roomModel?.topology).devices.some(device => device.id.startsWith("device-menu-signage"))).toBe(false);
  });

  it("does not size multiple composed outputs from the sports venue example", () => {
    expect(referenceFor(compile({ ...sportsVenue, "network-path": "no-network-distribution" }))).toBeUndefined();
    const mixed = compile({ ...sportsVenue, displays: "two-displays", "display-count-exact": "2" });
    expect(referenceFor(mixed)?.preferred).toEqual({});
  });

  it("matches a divided room only when the open and closed partition modes are captured", () => {
    const answers = { market: "corporate", environment: "divisible", opportunity: "meeting-room",
      "network-path": "dedicated-av-lan", "avoip-profile": "networkhd-500" };
    expect(referenceFor(compile(answers))).toBeUndefined();
    const topology = normaliseProjectTopology({ operatingModes: [
      { id: "separate", name: "Separate", partitionState: "closed" },
      { id: "combined", name: "Combined", partitionState: "open" },
    ] });
    expect(referenceFor(compile(answers, topology))?.networkSeries).toBe("500");
  });

  it("applies the divisible-room NetworkHD 500 reference to teaching and hotel spaces", () => {
    const topology = normaliseProjectTopology({ operatingModes: [
      { id: "separate", name: "Separate", partitionState: "closed" },
      { id: "combined", name: "Combined", partitionState: "open" },
    ] });
    const educationBrief = compile({
      market: "education", environment: "classroom", opportunity: "classroom",
      "network-path": "dedicated-av-lan", "avoip-profile": "networkhd-500",
      control: ["presets-schedules"],
    }, topology);
    const education = referenceFor(educationBrief);
    expect(education?.title).toBe("Divisible teaching room");
    expect(education?.source).toContain("Education Solutions, PDF page 12");
    expect(education?.signalPath).toMatch(/NHD-500-TX-V2/);
    expect(education?.signalPath).toMatch(/NHD-USB-TRX/);
    expect(education?.preferred).toMatchObject({ "avoip-encoder": "NHD-510-TX", "avoip-decoder": "NHD-500-RX-V2" });
    const educationDesign = buildSystemDesign(educationBrief);
    expect(educationDesign.openQuestions.join(" ")).toMatch(/Divisible room modes are recorded/i);
    expect(educationDesign.slots.find(slot => slot.kind === "control")?.derivedFrom.join(" "))
      .toMatch(/Divisible room: one control preset/i);

    const hospitality = referenceFor(compile({
      market: "hospitality", environment: "hotel", opportunity: "hospitality",
      "network-path": "dedicated-av-lan", "avoip-profile": "networkhd-500",
    }, topology));
    expect(hospitality?.title).toBe("Divisible conferencing room");
    expect(hospitality?.source).toContain("Hospitality & Retail Solutions, PDF page 13");
    expect(hospitality?.signalPath).toMatch(/NHD-500-IW-TX-V2/);
    expect(hospitality?.signalPath).toMatch(/NetworkHD Touch App/);
  });

  it("keeps the Corporate divisible-room reference out of other markets", () => {
    const topology = normaliseProjectTopology({ operatingModes: [
      { id: "separate", name: "Separate", partitionState: "closed" },
      { id: "combined", name: "Combined", partitionState: "open" },
    ] });
    const outsideMarkets = DISCOVERY_MARKETS
      .map(({ id }) => id)
      .filter(id => !["corporate", "education", "hospitality"].includes(id));
    expect(outsideMarkets.length).toBeGreaterThan(0);
    for (const market of outsideMarkets) {
      const brief = compile({
        market, environment: "divisible", opportunity: "meeting-room",
        "network-path": "dedicated-av-lan", "avoip-profile": "networkhd-500",
      }, topology);
      expect(buildSystemDesign(brief).architecture, market).toBe("avoip");
      expect(referenceFor(brief), market).toBeUndefined();
    }
  });

  it("maps three-way divisible-room modes and requires a control preset per mode", () => {
    const answers = { market: "corporate", environment: "divisible", opportunity: "meeting-room",
      "network-path": "dedicated-av-lan", "avoip-profile": "networkhd-500" };
    expect(buildSystemDesign(compile(answers)).openQuestions.join(" ")).toMatch(/Record every operating mode/i);
    const topology = normaliseProjectTopology({ operatingModes: [
      { id: "left", name: "Left room", partitionState: "closed" },
      { id: "right", name: "Right room", partitionState: "closed" },
      { id: "third", name: "Third room", partitionState: "closed" },
      { id: "combined", name: "Combined", partitionState: "open" },
    ] });
    const brief = compile(answers, topology);
    const reference = referenceFor(brief);
    expect(reference?.networkSeries).toBe("500");
    expect(reference?.title).toMatch(/3-way divisible/i);
    expect(reference?.checks.join(" ")).toMatch(/each partition individually/i);
    expect(reference?.checks.join(" ")).toMatch(/Synergy Flow SYN-CTL-FL10/i);
    expect(buildSystemDesign(brief).openQuestions.join(" ")).toMatch(/Multi-way divisible room/i);
    const design = buildSystemDesign(brief);
    expect(design.slots.some(slot => slot.kind === "presentation-core")).toBe(false);
    expect(design.slots.some(slot => slot.kind === "matrix")).toBe(false);
  });

  it("resolves the manufacturer’s matched NetworkHD 500 roles for a distributed lecture theatre", async () => {
    const brief = compile({ market: "education", environment: "lecture", opportunity: "classroom",
      "network-path": "dedicated-av-lan", "avoip-profile": "networkhd-500",
      sources: "two-four-sources", "source-count-exact": "2", displays: "three-eight-displays", "display-count-exact": "5",
      "display-behaviour": ["independent-routing-per-display"], "signal-standard": ["1080p-standard-hdmi"] });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.marketReference?.title).toBe("Distributed lecture theatre");
    expect(result.systemSlots.map(entry => [entry.slot.kind, entry.candidates[0]?.sku, entry.slot.quantity])).toEqual([
      ["avoip-encoder", "NHD-500-E-TX", 2],
      ["avoip-decoder", "NHD-500-E-RX", 5],
      ["avoip-control", "NHD-CTL-PRO-V2", 1],
    ]);
  });

  it("defaults an untemplated HDMI-only NetworkHD 500 room to Lite endpoints", async () => {
    const brief = compile({
      "network-path": "dedicated-av-lan", "avoip-profile": "networkhd-500", usb: ["no-usb"],
      "source-count-exact": "2", "display-count-exact": "5",
      "display-behaviour": ["independent-routing-per-display"], "signal-standard": ["1080p-standard-hdmi"],
    });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(Object.fromEntries(result.systemSlots.map(entry => [entry.slot.kind, entry.candidates[0]?.sku])))
      .toMatchObject({ "avoip-encoder": "NHD-500-E-TX", "avoip-decoder": "NHD-500-E-RX" });
  });

  it("keeps HDMI-only endpoints out of NetworkHD 500 KVM recommendations", async () => {
    const brief = compile({
      market: "education", environment: "lecture", opportunity: "classroom",
      "network-path": "dedicated-av-lan", "avoip-profile": "networkhd-500",
      usb: ["remote-kvm", "room-host-usb2"],
      "source-count-exact": "2", "display-count-exact": "5",
      "display-behaviour": ["independent-routing-per-display"], "signal-standard": ["1080p-standard-hdmi"],
    });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    const endpointSkus = (kind: string) => result.systemSlots.find(entry => entry.slot.kind === kind)
      ?.candidates.map(candidate => candidate.sku);
    expect(endpointSkus("avoip-encoder")).toEqual(["NHD-500-TX-V2"]);
    expect(endpointSkus("avoip-decoder")).toEqual(["NHD-500-RX-V2"]);
  });

  it("uses the matrix and USB PTZ as a pair for local hybrid training", async () => {
    const brief = compile({ ...classroom, market: "corporate", environment: "training", opportunity: "meeting-room",
      "uc-platform": ["room-pc-conferencing"], "mtr-av-integration": "", "uc-camera": ["usb-ptz-camera"] });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.marketReference?.title).toBe("Local hybrid training room");
    expect(Object.fromEntries(result.systemSlots.map(entry => [entry.slot.kind, entry.candidates[0]?.sku])))
      .toMatchObject({ matrix: "MX-0804-EDC", camera: "CAM-210-PTZ" });
  });

  it("shows the local retail example for a tiled LCD canvas and leaves direct-view LED to its own processor", () => {
    const answers = { market: "retail", environment: "experience", opportunity: "video-wall",
      "network-path": "no-network-distribution", "video-wall-purpose": "single-canvas" };
    expect(referenceFor(compile({ ...answers, "video-wall-technology": "lcd-array" }))?.title).toContain("LCD");
    const led = compile({ ...answers, "video-wall-technology": "direct-view-led" });
    expect(referenceFor(led)).toBeUndefined();
    expect(buildSystemDesign(led).slots.find(slot => slot.kind === "wall-processor")?.supply).toBe("external");
  });
});
