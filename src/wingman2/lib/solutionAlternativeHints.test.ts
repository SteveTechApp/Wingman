import { describe, expect, it } from "vitest";
import {
  SOLUTION_RANKING_POLICY,
  WYRESTORM_SOLUTION_COMBINATIONS,
  alternativeHintScoresForCombination,
  registeredSkuForCombination,
  solutionRankingInfluence,
} from "./wyrestormSolutionKnowledge";

function exactRole(role: string): RegExp {
  return new RegExp(`^${role.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
}

type DeclaredAlternativeHint = {
  combinationId: string;
  combinationTitle: string;
  slotSku: string;
  role: string;
  siblingAlternatives: readonly string[];
  alternative: string;
  hint: string;
};

const declaredAlternativeHints: DeclaredAlternativeHint[] = WYRESTORM_SOLUTION_COMBINATIONS.flatMap((combination) =>
  combination.products.flatMap((slot) =>
    Object.entries(slot.alternativeKeywords ?? {}).flatMap(([alternative, hints]) =>
      hints.map((hint) => ({
        combinationId: combination.id,
        combinationTitle: combination.title,
        slotSku: slot.sku,
        role: slot.role,
        siblingAlternatives: slot.alternatives ?? [],
        alternative,
        hint,
      })),
    ),
  ),
);

describe("solution alternative keyword hints", () => {
  it("scores, selects and ranks every declared alternative hint without a tie or wrong pick", () => {
    expect(declaredAlternativeHints.length).toBeGreaterThan(0);

    for (const entry of declaredAlternativeHints) {
      const { combinationId, combinationTitle, slotSku, role, siblingAlternatives, alternative, hint } = entry;
      const label = `${combinationId} | ${slotSku} -> ${alternative} | hint ${JSON.stringify(hint)}`;

      const hintScores = alternativeHintScoresForCombination(combinationId, exactRole(role), { requirementText: hint });
      const hintScore = hintScores[alternative] ?? 0;
      expect(hintScore, `${label}: bare hint must score for its alternative`).toBeGreaterThan(0);
      for (const sibling of siblingAlternatives) {
        if (sibling === alternative) continue;
        expect(hintScore, `${label}: bare hint must beat sibling ${sibling} without a tie`).toBeGreaterThan(hintScores[sibling] ?? 0);
      }

      const selected = registeredSkuForCombination(combinationId, exactRole(role), { requirementText: hint });
      expect(selected, `${label}: selection`).toBe(alternative);

      const influence = solutionRankingInfluence(
        `${combinationTitle} ${hint}`,
        SOLUTION_RANKING_POLICY.defaultInfluenceLimit,
      );
      const alternativeBoost = influence.get(alternative)?.boost ?? 0;
      const preferredBoost = influence.get(slotSku)?.boost ?? 0;
      expect(alternativeBoost, `${label}: ranking must beat the preferred SKU`).toBeGreaterThan(preferredBoost);
      for (const sibling of siblingAlternatives) {
        if (sibling === alternative) continue;
        const siblingBoost = influence.get(sibling)?.boost ?? 0;
        expect(alternativeBoost, `${label}: ranking must beat sibling ${sibling}`).toBeGreaterThan(siblingBoost);
      }
    }
  });

  it("keeps negated dante wording on the non-Dante encoder", () => {
    const encoder = exactRole("NetworkHD 500 encoder");
    expect(registeredSkuForCombination("nhd-500-distribution", encoder, { requirementText: "without any Dante" }))
      .toBe("NHD-500-TX");
  });
});
