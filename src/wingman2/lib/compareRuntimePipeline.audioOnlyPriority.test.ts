import { describe, expect, it } from "vitest";
import rawProductIndex from "../../../public/product-intelligence-summary.json";
import { runGovernedCompareSync } from "../features/compare";
import {
  buildRealWyrestormCandidates,
  mergeRealWyrestormCatalog,
} from "../pages/compare/compareProductTaxonomy";
import { scoreProduct } from "../pages/compare/compareCandidateScoring";
import { buildWyrestormIoSnapshot } from "../pages/compare/compareComparisonFacts";
import { rigorousMatchToCandidate } from "../pages/compare/compareMatchNormalisation";
import {
  buildCompetitorProfile,
  isSelectableWyrestormRecommendation,
  setActiveWyrestormProducts,
} from "../pages/compare/compareProfileCuration";
import { WYRESTORM_PRODUCTS } from "../pages/compare/compareCuratedCatalog";
import { resolveCompareVerdictCandidates } from "./compareVerdictPipeline";
import { recoverFalseNoMatchCandidates } from "./compareFalseNoMatchRecovery";

type AnyRecord = Record<string, any>;

const pageProducts = mergeRealWyrestormCatalog(
  WYRESTORM_PRODUCTS,
  buildRealWyrestormCandidates(rawProductIndex),
);
setActiveWyrestormProducts(pageProducts);

function sku(value: AnyRecord | undefined): string {
  return String(value?.sku ?? value?.product?.sku ?? "").toUpperCase();
}

function runLiveCompare(brand: string, model: string) {
  const profile = buildCompetitorProfile(brand, model, "");
  const rigorousResult = runGovernedCompareSync({
    inputText: [brand, model].filter(Boolean).join(" "),
    products: pageProducts,
    brand,
    limit: 8,
  }) as AnyRecord;
  const verdictResult = resolveCompareVerdictCandidates({
    engineMatches: rigorousResult.matches,
    products: pageProducts,
    governedDecision: null,
    profile,
    toCandidate: rigorousMatchToCandidate,
    scoreProduct,
    isSelectable: isSelectableWyrestormRecommendation,
    routedCapacity: buildWyrestormIoSnapshot,
  });
  return { profile, rigorousResult, verdictResult };
}

it("keeps unrelated audio and conferencing accessories out of HDBaseT transmitter matches", () => {
  const { rigorousResult, verdictResult } = runLiveCompare("Crestron", "HD-TX-4KZ-211-2G");
  const runtime = (rigorousResult.matches as AnyRecord[]).map(sku);
  const viable = verdictResult.viable.map(candidate => candidate.product.sku);
  for (const matches of [runtime, viable]) {
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.filter(value => /^(?:APO-|AMP-)/.test(value))).toEqual([]);
  }
});

describe("live Compare audio-only priority", () => {
  it("leads XTNDA300 with the audio-only EXA-100-EARC in the runtime and verdict pipelines", () => {
    const { rigorousResult, verdictResult } = runLiveCompare("HDANYWHERE", "XTNDA300");
    const runtimeSkus = (rigorousResult.matches as AnyRecord[]).map(sku);
    const verdictSkus = verdictResult.viable.map((candidate) => candidate.product.sku);
    const videoOnlySkus = new Set(["EX-100-KVM-H2", "EX3-100-EARC", "EXF-300-H2"]);

    expect(runtimeSkus[0]).toBe("EXA-100-EARC");
    expect(verdictSkus[0]).toBe("EXA-100-EARC");
    expect(rigorousResult.competitor.audioOnly).toBe(true);
    expect(runtimeSkus.slice(1).some((value) => videoOnlySkus.has(value))).toBe(true);
    expect(verdictSkus.slice(1).some((value) => videoOnlySkus.has(value))).toBe(true);
  });

  it("keeps audio-only candidates first in false-no-match recovery for XTNDA300", () => {
    const profile = buildCompetitorProfile("HDANYWHERE", "XTNDA300", "");
    const competitor = {
      ...(profile.resolvedSpec as AnyRecord),
      sku: "XTNDA300",
      title: "HDANYWHERE XTND Audio (300)",
    };
    const recovered = recoverFalseNoMatchCandidates(
      {
        competitor,
        matches: [
          { sku: "EX-100-KVM-H2", decision: { outcome: "NO MATCH" } },
          { sku: "EXA-100-EARC", decision: { outcome: "NO MATCH" } },
        ],
        rejected: [],
      },
      pageProducts,
      "HDANYWHERE XTNDA300",
      8,
    ) as AnyRecord;
    const recoveredSkus = (recovered.matches as AnyRecord[]).map(sku);
    expect(recoveredSkus.length).toBeGreaterThan(0);
    expect(recoveredSkus[0]).toBe("EXA-100-EARC");
  });

  it("handles structured-only audio-only candidates for XTNDA100EARC", () => {
    const { rigorousResult, verdictResult } = runLiveCompare("HDANYWHERE", "XTNDA100EARC");
    const runtimeSkus = (rigorousResult.matches as AnyRecord[]).map(sku);
    const verdictSkus = verdictResult.viable.map((candidate) => candidate.product.sku);

    expect(runtimeSkus[0]).toBe("EXA-100-EARC");
    expect(verdictSkus[0]).toBe("EXA-100-EARC");
    expect(rigorousResult.competitor.audioOnly).toBe(true);
  });
});
