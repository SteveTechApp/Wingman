import { describe, expect, it, vi } from "vitest";

const { records } = vi.hoisted(() => ({
  records: [
    {
      id: "EXA-SPARSE",
      sku: "EXA-SPARSE",
      brand: "WyreStorm",
      name: "WyreStorm eARC Audio-Only Extender",
      summary: "eARC audio-only extender over HDBaseT.",
      category: "Extension",
      productRole: "endpoint-hardware",
      lifecycleStatus: "active",
      classificationPath: ["Extension", "HDBaseT extender", "Extender kit"],
      hardwareType: "Extender / HDBaseT",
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
      id: "EX-VIDEO-FULL",
      sku: "EX-VIDEO-FULL",
      brand: "WyreStorm",
      name: "WyreStorm 4K HDBaseT Extender Kit with eARC",
      summary: "4K60 HDMI extender kit over HDBaseT with eARC and surround audio.",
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

import { runSpecShowdown } from "./compareSpecEngine";

describe("spec-engine sparse audio-only matching", () => {
  it("keeps an audio-only candidate ahead of a higher-rated video candidate when it has fewer than three comparable fields", async () => {
    const result = await runSpecShowdown("HDANYWHERE", "XTNDA100EARC");
    expect(result.coverage).toBe("found");
    if (result.coverage !== "found") throw new Error("Expected competitor coverage.");

    expect(result.competitor.audioOnly).toBe(true);
    expect(result.matches.map((match) => match.sheet.sku)).toEqual(["EXA-SPARSE", "EX-VIDEO-FULL"]);

    const top = result.matches[0];
    expect(top.sheet.audioOnly).toBe(true);
    expect(top.comparableFields).toBeLessThan(3);
    expect(top.comparableFields).toBeGreaterThan(0);
    expect(top.decision).toBe("closest-technical-match");

    const videoOnly = result.matches[1];
    expect(videoOnly.sheet.audioOnly).toBe(false);
    expect(videoOnly.rating).toBe(100);
    expect(top.rating).toBeLessThan(videoOnly.rating);
    expect(videoOnly.comparableFields).toBeGreaterThanOrEqual(3);
  });
});
