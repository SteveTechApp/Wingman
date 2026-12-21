import { describe, expect, it, vi } from "vitest";

const { records } = vi.hoisted(() => ({
  records: [
    {
      id: "EXA-STRUCTURED",
      sku: "EXA-STRUCTURED",
      brand: "WyreStorm",
      name: "WyreStorm EXA-STRUCTURED eARC Link Kit over Cat6",
      summary: "Dedicated eARC extension kit with CEC over Cat6 up to 100m.",
      category: "Extension",
      productRole: "endpoint-hardware",
      lifecycleStatus: "active",
      classificationPath: ["Extension", "HDBaseT extender", "Extender kit"],
      hardwareType: "Extender / HDBaseT",
      technologyType: "AUDIO_EXTENSION",
      technicalProfile: {
        transports: ["HDBaseT"],
        io: { ports: [] },
        video: {},
        audio: {},
        control: { protocols: ["RS-232"] },
        power: {},
      },
    },
    {
      id: "EX-MIXED-VIDEO",
      sku: "EX-MIXED-VIDEO",
      brand: "WyreStorm",
      name: "WyreStorm 4K60 Video and Audio Extender with Audio-Only Output",
      summary: "4K60 HDMI video extender kit with audio-only extraction for displays over HDBaseT.",
      category: "Extension",
      productRole: "endpoint-hardware",
      lifecycleStatus: "active",
      classificationPath: ["Extension", "HDBaseT extender", "Extender kit"],
      hardwareType: "Extender / HDBaseT",
      technicalProfile: {
        transports: ["HDBaseT"],
        io: {
          ports: [
            { count: 1, connector: "HDMI", direction: "input" },
            { count: 1, connector: "HDMI", direction: "output" },
          ],
        },
        video: {
          maxResolutions: ["4K60 4:4:4"],
          standards: ["HDMI 2.0"],
          bandwidth: ["18Gbps"],
          distance: ["100m"],
        },
        audio: { formats: ["eARC", "Dolby Atmos", "full surround audio"] },
        control: { protocols: ["CEC"] },
        power: {},
      },
    },
  ],
}));

vi.mock("./productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue({ products: records }),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue({ products: records }),
}));

import { normalizeCompetitor, runSpecShowdown } from "./compareSpecEngine";

describe("spec-engine audio-only wording regression", () => {
  it("keeps mixed video/audio wording non-audio-only and ranks structured audio-only facts ahead of video-only candidates", async () => {
    const mixedCompetitor = normalizeCompetitor({
      sku: "TEST-MIXED-AV",
      brand: "Example",
      name: "Example 4K60 Video and Audio Extender with Audio-Only Output",
      summary: "HDMI video extender kit with audio-only extraction for displays.",
      category: "Extender",
      subcategory: "4K60 HDMI extender kit",
      technology: "EXTENDER",
      video: { maxResolution: "4K60 4:4:4", chroma: "4:4:4", bandwidthGbps: 18 },
    });
    expect(mixedCompetitor.audioOnly).toBe(false);

    const structuredCompetitor = normalizeCompetitor({
      sku: "TEST-AUDIO-STRUCTURED",
      brand: "Example",
      name: "Example eARC Link Kit",
      summary: "Dedicated eARC link over Cat6 up to 100m.",
      category: "Extender",
      subcategory: "eARC extender kit",
      technology: "EXTENDER",
      video: { maxResolution: "audio-only" },
    });
    expect(structuredCompetitor.audioOnly).toBe(true);

    const result = await runSpecShowdown("HDANYWHERE", "XTNDA100EARC");
    expect(result.coverage).toBe("found");
    if (result.coverage !== "found") throw new Error("Expected competitor coverage.");

    expect(result.competitor.audioOnly).toBe(true);
    expect(result.matches.map((match) => match.sheet.sku)).toEqual([
      "EXA-STRUCTURED",
      "EX-MIXED-VIDEO",
    ]);

    const audioOnly = result.matches[0];
    expect(audioOnly.sheet.audioOnly).toBe(true);
    expect(audioOnly.comparableFields).toBeGreaterThan(0);
    expect(audioOnly.comparableFields).toBeLessThan(3);
    expect(audioOnly.decision).toBe("closest-technical-match");

    const videoOnly = result.matches[1];
    expect(videoOnly.sheet.audioOnly).toBe(false);
    expect(videoOnly.rating).toBe(100);
    expect(audioOnly.rating).toBeLessThan(videoOnly.rating);
  });
});
