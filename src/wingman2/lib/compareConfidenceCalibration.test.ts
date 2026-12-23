import { describe, expect, it } from "vitest";
import {
  classifyCompetitorCompareDecision,
  COMPARE_VERDICT_THRESHOLDS,
  type CompareDecisionInput,
  type CompareDecisionProfile,
} from "./competitorCompareDecision";
import { resolveCompetitorSpecProfile } from "./competitorSpecRegistry";
import { buildWyrestormCompareProfile } from "./wyrestormCompareProfile";
import { fullProductIndexRecords } from "./testHelpers/fullProductIndexRecords";

const verifiedPair: { competitor: CompareDecisionProfile; wyrestorm: CompareDecisionProfile } = {
  competitor: {
    sku: "COMP-MATRIX-4X4",
    title: "Competitor 4x4 HDMI matrix",
    domain: "MATRIX",
    role: "Matrix",
    transport: "HDMI matrix",
    inputCount: 4,
    outputCount: 4,
    maxResolution: "4K60",
    specs: { internalPsu: true },
    specTier: "verified-profile",
  },
  wyrestorm: {
    sku: "MX-TEST-4X4",
    title: "WyreStorm 4x4 HDMI matrix",
    domain: "MATRIX",
    role: "Matrix",
    transport: "HDMI matrix",
    inputCount: 4,
    outputCount: 4,
    maxResolution: "4K60",
    specs: { internalPsu: true },
    sourceTier: "verified-profile",
    readiness: "compare-ready",
  },
};

function decision(input: Partial<CompareDecisionInput> & Pick<CompareDecisionInput, "competitor" | "wyrestorm">) {
  return classifyCompetitorCompareDecision({
    score: 72,
    ...input,
  });
}

describe("Compare confidence calibration", () => {
  it("does not let a low legacy keyword score drag a fully evidenced verified pair below the verdict threshold", () => {
    const result = decision({
      competitor: verifiedPair.competitor,
      wyrestorm: verifiedPair.wyrestorm,
      score: 12,
    });

    expect(result.evidenceCompleteness).toBe(100);
    expect(result.necessaryCoverage).toMatchObject({ confirmed: 6, total: 6, unknown: 0, failed: 0 });
    expect(result.gaps).toEqual([]);
    expect(result.confidence).toBeGreaterThanOrEqual(COMPARE_VERDICT_THRESHOLDS.goodMatch);
    expect(result.outcome).toBe("GOOD MATCH");
    expect(result.raiseVerdict).toEqual([]);
  });

  it("does not let a high legacy keyword score hide a missing necessary power method", () => {
    const result = decision({
      score: 99,
      competitor: {
        ...verifiedPair.competitor,
        specs: { internalPsu: true },
        readiness: "compare-ready",
      },
      wyrestorm: {
        ...verifiedPair.wyrestorm,
        specs: {},
      },
    });

    expect(result.outcome).toBe("VERIFY");
    expect(result.requirements.find((item) => item.key === "power")?.status).toBe("unknown");
    expect(result.raiseVerdict.join(" ")).toMatch(/power/i);
  });

  it("keeps a complete family-rule competitor at PARTIAL and never GOOD MATCH", () => {
    const result = decision({
      score: 98,
      competitor: {
        sku: "NMX-ENC-N2412A",
        title: "AMX NMX-ENC-N2412A SVSI encoder AVoIP 1G",
        domain: "AVOIP",
        role: "Encoder",
        transport: "AV over IP 1G",
        maxResolution: "4K60",
        specs: { internalPsu: true },
        specTier: "family-rule",
      },
      wyrestorm: {
        sku: "NHD-500-TX",
        domain: "AVOIP",
        role: "Encoder",
        transport: "AV over IP 1G",
        maxResolution: "4K60",
        specs: { poe: true },
        sourceTier: "verified-profile",
      },
    });

    expect(result.outcome).toBe("PARTIAL MATCH");
    expect(result.outcome).not.toBe("GOOD MATCH");
    expect(result.raiseVerdict.join(" ")).toMatch(/datasheet-verified competitor profile/i);
  });

  it("keeps a hard technology-class and role mismatch as NO MATCH regardless of score", () => {
    const result = decision({
      score: 99,
      competitor: {
        sku: "CONTROL-PROCESSOR",
        domain: "CONTROL",
        role: "Controller",
        transport: "Control / LAN",
        specTier: "verified-profile",
      },
      wyrestorm: {
        sku: "NHD-600-TRX",
        domain: "AVOIP",
        role: "Transceiver",
        transport: "AV over IP 10G",
        maxResolution: "4K60",
        sourceTier: "verified-profile",
      },
    });

    expect(result.outcome).toBe("NO MATCH");
    expect(result.raiseVerdict[0]).toMatch(/blocking difference/i);
    expect(result.raiseVerdict.join(" ")).toMatch(/technology class mismatch/i);
  });

  it("keeps a real reviewed pair with complete power evidence out of GOOD while secondary gaps remain", () => {
    const competitor = resolveCompetitorSpecProfile("CLICKSHARE-CX-30", "Barco");
    const product = fullProductIndexRecords.find((item) => String(item.sku ?? "").toUpperCase() === "SW-620-TX-W");
    expect(product).toBeTruthy();
    const wyrestorm = buildWyrestormCompareProfile(product as never);

    const result = decision({
      score: 88,
      competitor: {
        sku: competitor.sku,
        domain: competitor.domain,
        role: competitor.role,
        transport: competitor.transport,
        inputCount: competitor.inputCount,
        outputCount: competitor.outputCount,
        maxResolution: competitor.maxResolution,
        chroma: competitor.chroma,
        features: competitor.features,
        specs: competitor.specs,
        specTier: competitor.specTier,
      },
      wyrestorm,
    });

    expect(result.requirements.find((item) => item.key === "power")?.status).toBe("meets");
    expect(result.outcome).not.toBe("GOOD MATCH");
    expect(result.outcome === "NO MATCH").toBe(false);
    expect(result.raiseVerdict.length).toBeGreaterThan(0);
  });
});
