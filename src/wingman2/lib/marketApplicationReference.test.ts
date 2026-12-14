import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { discoveryBriefToFinderNeed } from "../data/workflowHandoff";
import { compileDiscoveryBrief } from "../pages/discovery/discoveryBriefBuilder";
import { getVisibleDiscoveryQuestions } from "../pages/discovery/discoveryQuestions";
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
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "presentation-core")?.candidates[0]?.sku).toBe("SW-220-TX-W");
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

  it("selects the wireless core when a dual-display meeting room needs casting", async () => {
    const brief = compile({
      ...classroom, market: "corporate", environment: "meeting", opportunity: "meeting",
      "byod-connection-points": ["byod-usbc-input", "byod-wireless-receiver"],
      "uc-purpose": ["no-uc"], "uc-platform": [], "uc-camera": [],
    });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "matrix")?.candidates[0]?.sku).toBe("SW-640L-TX-W");
    expect(result.design.slots.some(slot => slot.kind === "presentation-core")).toBe(false);
  });

  it("pairs the three-output core with its receiver only for a documented HDBaseT run", async () => {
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
      devices: [{ id: "core", name: "Switcher", role: "processing" }, { id: "remote", name: "Remote display", role: "destination" }],
      connections: [route],
    });
    const result = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(result.systemSlots.find(entry => entry.slot.kind === "matrix")?.candidates.map(row => row.sku)).toEqual(["MX-0403-H3-MST"]);
    expect(result.systemSlots.find(entry => entry.slot.kind === "extension")?.candidates.map(row => row.sku)).toEqual(["RX3-100"]);
    brief.topology.connections[0].lengthMetres = 101;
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
