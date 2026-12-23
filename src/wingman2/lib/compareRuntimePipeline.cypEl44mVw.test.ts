import { describe, expect, it } from "vitest";
import rawProductIndex from "../../../public/product-intelligence-summary.json";
import { runGovernedCompareSync, decideComparison } from "../features/compare";
import {
  buildRealWyrestormCandidates,
  mergeRealWyrestormCatalog,
} from "../pages/compare/compareProductTaxonomy";
import { buildWyrestormIoSnapshot } from "../pages/compare/compareComparisonFacts";
import { scoreProduct } from "../pages/compare/compareCandidateScoring";
import { rigorousMatchToCandidate } from "../pages/compare/compareMatchNormalisation";
import {
  buildCompetitorProfile,
  isSelectableWyrestormRecommendation,
  setActiveWyrestormProducts,
} from "../pages/compare/compareProfileCuration";
import { WYRESTORM_PRODUCTS } from "../pages/compare/compareCuratedCatalog";
import type { RigorousCompareResult } from "./rigorousCompare";

type AnyRecord = Record<string, any>;

const pageProducts = mergeRealWyrestormCatalog(
  WYRESTORM_PRODUCTS,
  buildRealWyrestormCandidates(rawProductIndex as AnyRecord),
);
setActiveWyrestormProducts(pageProducts);

describe("CYP EL-44M-VW multiview matrix routing", () => {
  it("resolves the 4x4 seamless matrix multiviewer as a matrix job with four routed outputs", () => {
    const profile = buildCompetitorProfile("CYP", "EL-44M-VW", "");

    expect(profile.productClass).toBe("Matrix");
    expect(profile.resolvedSpec).toMatchObject({
      domain: "MATRIX",
      role: "matrix",
      inputCount: 4,
      outputCount: 4,
      specTier: "verified-profile",
      features: { seamless: true, multiview: true },
    });
  });

  it("leads the Compare page flow with MX-0404-SCL instead of NHD-0401-MV", () => {
    const profile = buildCompetitorProfile("CYP", "EL-44M-VW", "");
    const rigorousResult = runGovernedCompareSync({
      inputText: "CYP EL-44M-VW",
      products: pageProducts,
      brand: "CYP",
      limit: 8,
    }) as RigorousCompareResult;
    const runtimeSkus = rigorousResult.matches.map((match) => match.sku);

    expect(runtimeSkus[0]).toBe("MX-0404-SCL");
    expect(runtimeSkus).not.toContain("NHD-0401-MV");

    const verdict = decideComparison({
      engineMatches: rigorousResult.matches,
      products: pageProducts,
      governedDecision: null,
      profile,
      toCandidate: rigorousMatchToCandidate,
      scoreProduct,
      isSelectable: isSelectableWyrestormRecommendation,
      routedCapacity: buildWyrestormIoSnapshot,
    });
    const viableSkus = verdict.viable.map((candidate) => candidate.product.sku);
    const nearSkus = verdict.nearMatches.map((candidate) => candidate.product.sku);

    expect(viableSkus[0]).toBe("MX-0404-SCL");
    expect(viableSkus).not.toContain("NHD-0401-MV");
    expect(nearSkus).not.toContain("NHD-0401-MV");
  });
});
