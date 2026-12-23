import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import rawProductIndex from "../../../public/product-intelligence-summary.json";
import { decideComparison, runGovernedCompareSync } from "../features/compare";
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
import type { CompetitorMatchDecision } from "./competitorMatchDecisionLedger";
import type { RigorousCompareResult } from "./rigorousCompare";

type AnyRecord = Record<string, any>;

const pageProducts = mergeRealWyrestormCatalog(
  WYRESTORM_PRODUCTS,
  buildRealWyrestormCandidates(rawProductIndex as AnyRecord),
);
setActiveWyrestormProducts(pageProducts);

const ledger = JSON.parse(
  fs.readFileSync(
    path.resolve(process.cwd(), "data/governance/competitor-match-decisions.json"),
    "utf8",
  ),
) as { decisions: CompetitorMatchDecision[] };

function approvedDecision(manufacturer: string, sku: string): CompetitorMatchDecision {
  const decision = ledger.decisions.find(
    (entry) =>
      entry.reviewStatus === "approved" &&
      entry.competitorManufacturer.toLowerCase() === manufacturer.toLowerCase() &&
      entry.competitorSku.toUpperCase() === sku.toUpperCase(),
  );
  if (!decision) {
    throw new Error(`Missing approved ledger decision for ${manufacturer} ${sku}.`);
  }
  return decision;
}

function liveVerdict(
  brand: string,
  sku: string,
  decision: CompetitorMatchDecision | null,
) {
  const profile = buildCompetitorProfile(brand, sku, "");
  const rigorousResult = runGovernedCompareSync({
    inputText: `${brand} ${sku}`,
    products: pageProducts,
    brand,
    limit: 8,
  }) as RigorousCompareResult;

  return decideComparison({
    engineMatches: rigorousResult.matches,
    products: pageProducts,
    governedDecision: decision,
    profile,
    toCandidate: rigorousMatchToCandidate,
    scoreProduct,
    isSelectable: isSelectableWyrestormRecommendation,
    routedCapacity: buildWyrestormIoSnapshot,
  });
}

describe("approved ledger decision governance in live Compare", () => {
  it("promotes every approved target to the live lead", () => {
    const targets = ledger.decisions.filter(
      (entry) =>
        entry.reviewStatus === "approved" &&
        entry.decisionType !== "no-suitable-match" &&
        Boolean(entry.wyrestormSku),
    );
    expect(targets.length).toBeGreaterThan(100);

    const failures: string[] = [];
    for (const decision of targets) {
      const result = liveVerdict(
        decision.competitorManufacturer,
        decision.competitorSku,
        decision,
      );
      const lead = result.viable[0]?.product.sku ?? "(none)";
      if (lead.toUpperCase() !== String(decision.wyrestormSku).toUpperCase()) {
        failures.push(
          `${decision.competitorManufacturer} ${decision.competitorSku}: expected ${decision.wyrestormSku}, got ${lead}`,
        );
      }
    }

    expect(failures).toEqual([]);
  }, 120000);

  it("suppresses automated candidates for an approved no-suitable-match", () => {
    const decision = approvedDecision("HDANYWHERE", "ZP1");
    expect(decision.decisionType).toBe("no-suitable-match");

    const ungoverned = liveVerdict("HDANYWHERE", "ZP1", null);
    expect(ungoverned.viable.length + ungoverned.nearMatches.length).toBeGreaterThan(0);

    const governed = liveVerdict("HDANYWHERE", "ZP1", decision);
    expect(governed.viable).toEqual([]);
    expect(governed.nearMatches).toEqual([]);
  }, 30000);
});
