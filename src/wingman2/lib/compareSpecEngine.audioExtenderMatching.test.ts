import { describe, expect, it, vi } from "vitest";

vi.mock("./productIntelligenceIndexCache", async () => {
  const { fullProductIndexRecords } = await import("./testHelpers/fullProductIndexRecords");
  const index = { products: fullProductIndexRecords };
  return {
    loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
    loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
  };
});

import {
  buildFieldVerdicts,
  findCompetitorCatalogEntry,
  loadWyrestormIndex,
  normalizeCompetitor,
  normalizeWyrestorm,
  runSpecShowdown,
  type ShowdownResult,
} from "./compareSpecEngine";

function expectFound(result: ShowdownResult): asserts result is Extract<ShowdownResult, { coverage: "found" }> {
  expect(result.coverage).toBe("found");
  if (result.coverage !== "found") throw new Error("Expected competitor coverage.");
  expect(result.matches.length).toBeGreaterThan(0);
}

describe("spec-engine ARC and audio extender matching", () => {
  it("normalizes audio-return and audio-only facts on competitors", () => {
    const arc = normalizeCompetitor(findCompetitorCatalogEntry("HDANYWHERE", "XTND4K40ARCTPC")!);
    expect(arc.audioReturn).toBe("ARC");
    expect(arc.audioOnly).toBe(false);

    const earc = normalizeCompetitor(findCompetitorCatalogEntry("HDANYWHERE", "XTNDA100EARC")!);
    expect(earc.audioReturn).toBe("eARC");
    expect(earc.audioOnly).toBe(true);

    const mixedAv = normalizeCompetitor(findCompetitorCatalogEntry("Airtame", "Airtame Hub")!);
    expect(mixedAv.audioOnly).toBe(false);

    const deEmbeddedAudio = normalizeCompetitor(findCompetitorCatalogEntry("Extron", "DTP3-R-201")!);
    expect(deEmbeddedAudio.audioOnly).toBe(false);
  });

  it("leads an ARC extender with the direct ARC extender kit", async () => {
    const result = await runSpecShowdown("HDANYWHERE", "XTND4K40ARCTPC");
    expectFound(result);

    const top = result.matches[0];
    expect(top.sheet.sku).toBe("EX-40-H2-ARC");
    expect(top.sheet.role).toBe("extender-kit");
    expect(top.decision).toBe("closest-technical-match");
    expect(top.verdicts.find((verdict) => verdict.field === "audioReturn")).toMatchObject({
      competitorValue: "ARC",
      wyrestormValue: "ARC",
      verdict: "match",
    });

    const skus = result.matches.map((match) => match.sheet.sku);
    expect(skus).not.toContain("EX-40-KVM-5K");
    expect(skus).not.toContain("EXA-100-EARC");
    expect(result.matches.every((match) => match.sheet.audioOnly === false)).toBe(true);
  });

  it("leads an eARC audio extender with the direct audio-only eARC extender", async () => {
    const result = await runSpecShowdown("HDANYWHERE", "XTNDA100EARC");
    expectFound(result);

    const top = result.matches[0];
    expect(top.sheet.sku).toBe("EXA-100-EARC");
    expect(top.sheet.role).toBe("extender-kit");
    expect(top.sheet.audioOnly).toBe(true);
    expect(top.decision).toBe("closest-technical-match");
    expect(top.verdicts.find((verdict) => verdict.field === "audioReturn")).toMatchObject({
      competitorValue: "eARC",
      wyrestormValue: "eARC",
      verdict: "match",
    });

    const skus = result.matches.map((match) => match.sheet.sku);
    expect(skus).toContain("EX3-100-EARC");
    expect(skus).not.toContain("EX-40-KVM-5K");
  });

  it("keeps audio-only candidates ahead of video-only candidates for a stereo audio extender", async () => {
    const result = await runSpecShowdown("HDANYWHERE", "XTNDA300");
    expectFound(result);

    const top = result.matches[0];
    expect(top.sheet.sku).toBe("EXA-100-EARC");
    expect(top.sheet.audioOnly).toBe(true);
    expect(top.decision).toBe("closest-technical-match");
    expect(top.verdicts.find((verdict) => verdict.field === "distance")).toMatchObject({
      competitorValue: "300 m",
      wyrestormValue: "100 m",
      verdict: "gap",
    });

    const audioOnlyIndexes = result.matches.flatMap((match, index) =>
      match.sheet.audioOnly ? [index] : [],
    );
    const videoOnlyIndexes = result.matches.flatMap((match, index) =>
      match.sheet.audioOnly ? [] : [index],
    );
    expect(audioOnlyIndexes.length).toBeGreaterThan(0);
    expect(videoOnlyIndexes.length).toBeGreaterThan(0);
    expect(Math.max(...audioOnlyIndexes)).toBeLessThan(Math.min(...videoOnlyIndexes));
  });

  it("leads an eARC USB extender with the direct 100m eARC extender and keeps the USB gap visible", async () => {
    const result = await runSpecShowdown("HDANYWHERE", "XTND4K100EARCUSB");
    expectFound(result);

    const top = result.matches[0];
    expect(top.sheet.sku).toBe("EX3-100-EARC");
    expect(top.sheet.role).toBe("extender-kit");
    expect(top.verdicts.find((verdict) => verdict.field === "audioReturn")).toMatchObject({
      competitorValue: "eARC",
      wyrestormValue: "eARC",
      verdict: "match",
    });
    expect(top.verdicts.find((verdict) => verdict.field === "usb")?.verdict).toBe("gap");

    const skus = result.matches.map((match) => match.sheet.sku);
    expect(skus).not.toContain("EXA-100-EARC");
    expect(skus).not.toContain("EX-40-KVM-5K");
  });

  it("marks missing or weaker audio return as a gap, and eARC as exceeding ARC", async () => {
    const competitor = normalizeCompetitor(findCompetitorCatalogEntry("HDANYWHERE", "XTND4K40ARCTPC")!);
    const entries = await loadWyrestormIndex();
    const sheetFor = (sku: string) => normalizeWyrestorm(entries.find((entry) => entry.sku === sku)!);

    const missing = buildFieldVerdicts(competitor, sheetFor("EX-40-KVM-5K"))
      .find((verdict) => verdict.field === "audioReturn");
    expect(missing).toMatchObject({ competitorValue: "ARC", wyrestormValue: "None verified", verdict: "gap" });

    const stronger = buildFieldVerdicts(competitor, sheetFor("EX3-100-EARC"))
      .find((verdict) => verdict.field === "audioReturn");
    expect(stronger).toMatchObject({ competitorValue: "ARC", wyrestormValue: "eARC", verdict: "exceeds" });
  });

  it("does not offer an audio-only extender to a video HDBASET receiver", async () => {
    const result = await runSpecShowdown("Extron", "DTP2 R 211");
    expectFound(result);

    const skus = result.matches.map((match) => match.sheet.sku);
    expect(skus).not.toContain("EXA-100-EARC");
    expect(result.matches.every((match) => match.sheet.audioOnly !== true)).toBe(true);
  });

  it("marks an audio-only candidate as a video gap when the competitor resolution is unknown", async () => {
    const entries = await loadWyrestormIndex();
    const exa = normalizeWyrestorm(entries.find((entry) => entry.sku === "EXA-100-EARC")!);
    const competitor = {
      ...normalizeCompetitor(findCompetitorCatalogEntry("Extron", "DTP2 R 211")!),
      maxResolutionLabel: "",
      resolutionRank: 0,
    };

    expect(buildFieldVerdicts(competitor, exa).find((verdict) => verdict.field === "resolution"))
      .toMatchObject({ verdict: "gap", note: "Audio-only extender does not carry video." });
  });

  it("moves an approved ARC extender to the direct eARC candidate for re-review", async () => {
    const result = await runSpecShowdown("Blustream", "HEX150CS-KIT");
    expectFound(result);
    expect(result.matches[0].sheet.sku).toBe("EX3-100-EARC");
    expect(result.matches[0].sheet.role).toBe("extender-kit");
  });
});
