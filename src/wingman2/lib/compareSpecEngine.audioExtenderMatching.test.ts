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

  it("treats proprietary Extron DTP as a similar technology to HDBaseT", async () => {
    const competitor = normalizeCompetitor(findCompetitorCatalogEntry("Extron", "DTP2 R 211")!);
    expect(competitor.transport).toBe("dtp");
    expect(competitor.transportLabel).toBe("Extron DTP (proprietary)");

    const compatible = normalizeCompetitor(findCompetitorCatalogEntry("Extron", "DTP3 T 202")!);
    expect(compatible.transport).toBe("hdbaset");

    const hyphenatedCompatible = normalizeCompetitor(findCompetitorCatalogEntry("Extron", "DTP3-T-203")!);
    expect(hyphenatedCompatible.transport).toBe("hdbaset");

    const compatibleMatrix = normalizeCompetitor(findCompetitorCatalogEntry("Extron", "DTP CROSSPOINT 84")!);
    expect(compatibleMatrix.transport).toBe("hdbaset");

    const compatibleMatrix4K = normalizeCompetitor(findCompetitorCatalogEntry("Extron", "DTP CROSSPOINT 84 4K")!);
    expect(compatibleMatrix4K.transport).toBe("hdbaset");

    const proprietaryTransmitter = normalizeCompetitor(findCompetitorCatalogEntry("Extron", "DTP2 T 211")!);
    expect(proprietaryTransmitter.transport).toBe("dtp");

    const proprietaryMatrix = normalizeCompetitor(findCompetitorCatalogEntry("Extron", "DTP3 CROSSPOINT 42")!);
    expect(proprietaryMatrix.transport).toBe("dtp");
    expect(proprietaryMatrix.transportLabel).toBe("Extron DTP (proprietary)");

    const result = await runSpecShowdown("Extron", "DTP2 R 211");
    expectFound(result);
    expect(result.matches[0].sheet.sku).toBe("RX3-100");
    expect(result.matches.every((match) => match.sheet.sku !== "EX-100-KVM-H2")).toBe(true);
    expect(result.matches.every((match) => match.decision === "closest-technical-match")).toBe(true);
    expect(result.matches.every((match) => /^RX/i.test(match.sheet.sku))).toBe(true);
    const endpointTransport = result.matches[0].verdicts.find((verdict) => verdict.field === "transport");
    expect(endpointTransport).toMatchObject({
      competitorValue: "Extron DTP (proprietary)",
      verdict: "similar",
    });
    expect(endpointTransport?.note).toMatch(/Similar technology: Extron DTP/);
    expect(result.matches[0].cautions.join(" ")).toMatch(/Similar technology: Extron DTP/);

    const matrixResult = await runSpecShowdown("Extron", "DTP3 CROSSPOINT 42");
    expectFound(matrixResult);
    expect(matrixResult.matches[0].sheet.summary).not.toMatch(/empty.*chassis/i);
    expect(matrixResult.matches[0].sheet.sku).toBe("MXV-0808-H2A-70-V3");
    expect(matrixResult.matches[0].decision).toBe("closest-technical-match");
    const matrixTransport = matrixResult.matches[0].verdicts.find((verdict) => verdict.field === "transport");
    expect(matrixTransport).toMatchObject({
      competitorValue: "Extron DTP (proprietary)",
      verdict: "similar",
    });
    expect(matrixTransport?.note).toMatch(/Similar technology: Extron DTP/);
    expect(matrixResult.matches[0].cautions.join(" ")).toMatch(/Similar technology: Extron DTP/);
  });

  it("parses decimal bandwidth values from WyreStorm profiles", async () => {
    const entries = await loadWyrestormIndex();
    const ex3 = normalizeWyrestorm(entries.find((entry) => entry.sku === "EX3-100-EARC")!);
    expect(ex3.bandwidthGbps).toBe(10.2);

    const extron = findCompetitorCatalogEntry("Extron", "DA2 HD 8K L");
    expect(extron).toBeTruthy();
    expect(normalizeCompetitor(extron!).bandwidthGbps).toBe(40.1);

    const result = await runSpecShowdown("HDANYWHERE", "XTND4K100EARCUSB");
    expectFound(result);
    expect(result.matches[0].sheet.sku).toBe("EX3-100-EARC");
    expect(result.matches[0].verdicts.find((verdict) => verdict.field === "bandwidth")).toMatchObject({
      wyrestormValue: "10.2 Gbps",
    });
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

  it("normalizes complete extender sets as extender-kit instead of receiver-only endpoints", async () => {
    const entries = await loadWyrestormIndex();
    const sheetFor = (sku: string) => normalizeWyrestorm(entries.find((entry) => entry.sku === sku)!);
    expect(sheetFor("EX-40-H2-ARC").role).toBe("extender-kit");
    expect(sheetFor("EX-100-G2").role).toBe("extender-kit");
    expect(sheetFor("EX-35-H2").role).toBe("extender-kit");
    expect(sheetFor("EX3-100-EARC").role).toBe("extender-kit");
    expect(sheetFor("EXA-100-EARC").role).toBe("extender-kit");
    expect(sheetFor("EX-100-KVM-H2").role).toBe("extender-kit");
    expect(sheetFor("EX-100-KVM-8K").role).toBe("extender-kit");
    expect(sheetFor("RX-700").role).toBe("receiver");
    expect(sheetFor("TX-35-IW").role).toBe("transmitter");
    expect(sheetFor("CAB-IR-LINK").role).not.toBe("extender-kit");

    const receiverWithPairedPartnerMention = normalizeWyrestorm({
      sku: "RX-TEST",
      name: "HDBaseT Receiver with Extension Loop",
      summary: "HDBaseT receiver; pairs with a transmitter over one Cat6 cable.",
      productRole: "endpoint-hardware",
      classificationPath: ["Extension", "HDBaseT extender", "Receiver", "Signal extension endpoint"],
      hardwareType: "Extender / HDBaseT",
    });
    expect(receiverWithPairedPartnerMention.role).toBe("receiver");
  });

  it("does not reject complete extender sets as receiver-only in non-ARC comparisons", async () => {
    const result = await runSpecShowdown("HDANYWHERE", "XTND4K40TPC");
    expectFound(result);
    expect(result.matches.every((match) => match.sheet.role === "extender-kit")).toBe(true);
    const roleRejects = result.rejected.filter(
      (entry) =>
        ["EX-40-H2-ARC", "EX-100-G2"].includes(entry.sku) &&
        entry.blockers.some((blocker) => blocker.startsWith("Role mismatch")),
    );
    expect(roleRejects).toEqual([]);
  });

  it.each([
    ["XTND2K150", "EX-100-KVM-H2", "architecture-alternative"],
    ["XTND2K30", "EX-100-KVM-H2", "architecture-alternative"],
    ["XTND4K100TPC2", "EX-100-KVM-H2", "closest-technical-match"],
    ["XTND4K40TPC", "EX-100-KVM-H2", "architecture-alternative"],
    ["XTNDA300", "EXA-100-EARC", "closest-technical-match"],
  ])("rechecks the HDANYWHERE extender match for %s after the role fix", async (sku, expectedSku, expectedDecision) => {
    const result = await runSpecShowdown("HDANYWHERE", sku);
    expectFound(result);
    expect(result.competitor.role).toBe("extender-kit");
    expect(result.matches[0].decision).toBe(expectedDecision);
    expect(result.matches[0].sheet.role).toBe("extender-kit");
    expect(result.matches[0].sheet.sku).toBe(expectedSku);
  });

  it("offers EX-100-G2 as a valid kit candidate for the 100m HDBaseT extender kits", async () => {
    const result = await runSpecShowdown("Atlona", "AT-AVA-EX100CE-BP-KIT");
    expectFound(result);
    const skus = result.matches.map((match) => match.sheet.sku);
    expect(skus).toContain("EX-100-G2");
    expect(result.matches.find((match) => match.sheet.sku === "EX-100-G2")?.sheet.role).toBe("extender-kit");
  });

  it("moves an approved ARC extender to the direct eARC candidate for re-review", async () => {
    const result = await runSpecShowdown("Blustream", "HEX150CS-KIT");
    expectFound(result);
    expect(result.matches[0].sheet.sku).toBe("EX3-100-EARC");
    expect(result.matches[0].sheet.role).toBe("extender-kit");
  });
});
