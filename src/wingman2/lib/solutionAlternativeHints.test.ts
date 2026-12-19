import { describe, expect, it } from "vitest";
import {
  SOLUTION_RANKING_POLICY,
  WYRESTORM_SOLUTION_COMBINATIONS,
  alternativeHintScoresForCombination,
  registeredSkuForCombination,
  solutionRankingInfluence,
} from "./wyrestormSolutionKnowledge";
import { hasNegatedDanteRequirement } from "./wyrestormSolutionHints";
import type { SolutionProductSlot } from "./wyrestormSolutionCombinations";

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

function combinationSlot(combinationId: string, role: string): {
  combination: (typeof WYRESTORM_SOLUTION_COMBINATIONS)[number];
  slot: SolutionProductSlot;
  rolePattern: RegExp;
} {
  const combination = WYRESTORM_SOLUTION_COMBINATIONS.find((entry) => entry.id === combinationId);
  const slot = combination?.products.find((entry) => entry.role === role);
  if (!combination || !slot) throw new Error(`Missing registry slot ${combinationId} | ${role}`);
  return { combination, slot, rolePattern: exactRole(role) };
}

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
  it("distinguishes an explicit Dante exclusion from wording that keeps Dante required", () => {
    for (const positive of [
      "dante without separate controller",
      "dante no extra hardware",
      "dante is not optional",
      "dante / aes67 network audio",
    ]) {
      expect(hasNegatedDanteRequirement(positive), positive).toBe(false);
    }
    for (const negative of [
      "dante, without any dante",
      "dante by others, dante",
      "dante: none",
      "dante not required",
      "dante or aes67 not required",
      "dante and aes67 are not supported",
    ]) {
      expect(hasNegatedDanteRequirement(negative), negative).toBe(true);
    }
  });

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

  it("ranks every declared alternative hint on its own as evidence of its documented combination", () => {
    expect(declaredAlternativeHints.length).toBeGreaterThan(0);

    for (const entry of declaredAlternativeHints) {
      const { combinationId, slotSku, siblingAlternatives, alternative, hint } = entry;
      const label = `${combinationId} | ${slotSku} -> ${alternative} | hint ${JSON.stringify(hint)}`;

      const influence = solutionRankingInfluence(hint, SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
      const documentedCombination = WYRESTORM_SOLUTION_COMBINATIONS.find((combination) => combination.id === combinationId);
      expect(documentedCombination, label).toBeDefined();
      for (const product of documentedCombination?.products ?? []) {
        expect(influence.get(product.sku)?.boost ?? 0, `${label}: documented combination must rank ${product.sku}`).toBeGreaterThan(0);
      }
      const alternativeInfluence = influence.get(alternative);
      const alternativeBoost = alternativeInfluence?.boost ?? 0;
      const preferredBoost = influence.get(slotSku)?.boost ?? 0;
      expect(preferredBoost, `${label}: bare hint must trigger the documented combination`).toBeGreaterThan(0);
      expect(alternativeBoost, `${label}: bare hint ranking must beat the preferred SKU`).toBeGreaterThan(preferredBoost);
      if (alternativeInfluence?.combinationId === combinationId) {
        const hintKey = hint.toLowerCase().replace(/[^a-z0-9]/g, "");
        expect(
          alternativeInfluence.matchedHints.some((matched) => matched.toLowerCase().replace(/[^a-z0-9]/g, "") === hintKey),
          `${label}: bare hint must record matched-hint evidence`,
        ).toBe(true);
      }
      for (const sibling of siblingAlternatives) {
        if (sibling === alternative) continue;
        const siblingBoost = influence.get(sibling)?.boost ?? 0;
        expect(alternativeBoost, `${label}: bare hint ranking must beat sibling ${sibling}`).toBeGreaterThan(siblingBoost);
      }
    }
  });

  it("does not trigger hint-only combinations from incidental hint wording in longer answers", () => {
    const dongle = solutionRankingInfluence("A WyreStorm USB-C dongle", SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
    expect(dongle.get("TX-35-IWC-KVM")).toBeUndefined();
    expect(dongle.get("NHD-510-TX")).toBeUndefined();

    const mixed = solutionRankingInfluence("short run 4k60", SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
    expect(mixed.get("RX-500")).toBeUndefined();
    expect(mixed.get("EX-100-KVM-H2")).toBeUndefined();
  });

  it("checks structured answer labels separately for hint-only coverage", () => {
    const influence = solutionRankingInfluence(
      "extend, HDMI video only, 70 m",
      SOLUTION_RANKING_POLICY.defaultInfluenceLimit,
      { hintText: "HDMI video only, 70 m", hintTexts: ["HDMI video only", "70 m"] },
    );
    expect(influence.get("EX-70-H2")).toMatchObject({
      combinationId: "long-run-hdmi-extender",
      matchedTerms: [],
      matchedHints: ["70 m"],
    });
    expect(influence.get("EX-70-H2")?.boost ?? 0)
      .toBeGreaterThan(influence.get("EX3-100-EARC")?.boost ?? 0);

    const combinedOnly = solutionRankingInfluence("HDMI video only, 70 m", SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
    expect(combinedOnly.get("EX-70-H2")).toBeUndefined();
  });

  it("does not treat a lower-bound answer as an upper-bound alternative hint", () => {
    const influence = solutionRankingInfluence(
      "extend, more than 100 m",
      SOLUTION_RANKING_POLICY.defaultInfluenceLimit,
      { hintText: "more than 100 m", hintTexts: ["more than 100 m"] },
    );
    expect(influence.get("RX-700")).toBeUndefined();
  });

  it("keeps every documented shared-hint combination when the influence limit is one", () => {
    const influence = solutionRankingInfluence("in-wall", 1);
    expect(influence.get("SW-120-TX3-UK")?.combinationId).toBe("synergy-sw120-hdbaset");
    expect(influence.get("NHD-500-IW-TX-V2")?.combinationId).toBe("nhd-500-distribution");
    expect(influence.get("SW-130-TX-UK")?.combinationId).toBe("synergy-sw515-receiver");
    expect(influence.get("EX-100-IW-USBC")?.combinationId).toBe("usb-kvm-extension");
  });

  it("keeps negated dante wording on the non-Dante encoder for selection and ranking", () => {
    const { combination, slot, rolePattern } = combinationSlot("nhd-500-distribution", "NetworkHD 500 encoder");
    const requirementText = `${combination.keywords.join(" ")}, without any Dante`;
    const selected = registeredSkuForCombination(combination.id, rolePattern, { requirementText });
    expect(selected).toBe("NHD-500-TX");

    const influence = solutionRankingInfluence(requirementText, SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
    const slotSkus = [slot.sku, ...(slot.alternatives ?? [])];
    const ranked = slotSkus
      .map((sku) => ({ sku, boost: influence.get(sku)?.boost ?? 0 }))
      .sort((left, right) => right.boost - left.boost || left.sku.localeCompare(right.sku));
    expect(ranked[0]?.sku).toBe(selected);
    expect(influence.get(selected)?.matchedHints).toEqual([]);
    for (const sku of slot.alternatives ?? []) {
      if (sku === selected) continue;
      expect(influence.get(sku)?.matchedHints ?? []).toEqual([]);
    }

    const conflicting = registeredSkuForCombination(combination.id, rolePattern, {
      requirementText: `${combination.keywords.join(" ")} dante, without any Dante`,
    });
    expect(conflicting).toBe(selected);
    const conflictingInfluence = solutionRankingInfluence(
      `${combination.keywords.join(" ")} dante, without any Dante`,
      SOLUTION_RANKING_POLICY.defaultInfluenceLimit,
    );
    expect(conflictingInfluence.get(selected)?.matchedHints).toEqual([]);
    expect(conflictingInfluence.get(selected)?.boost ?? 0)
      .toBeGreaterThan(conflictingInfluence.get(slot.sku)?.boost ?? 0);
  });

  it("keeps the preferred SKU when no alternative hint matches", () => {
    const { combination, slot, rolePattern } = combinationSlot("synergy-sw130-hdbaset", "Display-end HDBaseT receiver");
    const requirementText = "SW-130-TX-UK in-wall switcher";
    const scores = alternativeHintScoresForCombination(combination.id, rolePattern, { requirementText });
    expect(Object.values(scores).every((score) => score === 0)).toBe(true);

    const selected = registeredSkuForCombination(combination.id, rolePattern, { requirementText });
    expect(selected).toBe(slot.sku);

    const influence = solutionRankingInfluence(requirementText, SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
    const ranked = [slot.sku, ...(slot.alternatives ?? [])]
      .map((sku) => ({ sku, boost: influence.get(sku)?.boost ?? 0 }))
      .sort((left, right) => right.boost - left.boost || left.sku.localeCompare(right.sku));
    expect(ranked[0]?.sku).toBe(selected);
    for (const sku of slot.alternatives ?? []) {
      expect(influence.get(sku)?.matchedHints ?? []).toEqual([]);
    }
  });

  it("breaks a hint tie by declared alternative order for selection and ranking", () => {
    const { combination, slot, rolePattern } = combinationSlot("synergy-sw130-hdbaset", "Display-end HDBaseT receiver");
    const combinationId = combination.id;
    const role = rolePattern;
    const preferred = slot.sku;
    const alternatives = slot.alternatives ?? [];
    expect(alternatives).toEqual(["RX-500", "SW-515-RX", "RX-70-4K", "RX3-100"]);
    for (const hintText of ["short run 4:4:4", "4:4:4 short run"]) {
      const requirementText = `SW-130-TX-UK in-wall switcher ${hintText}`;
      const scores = alternativeHintScoresForCombination(combinationId, role, { requirementText });
      expect(scores["RX-500"], requirementText).toBe(2);
      expect(scores["RX3-100"], requirementText).toBe(2);

      const selected = registeredSkuForCombination(combinationId, role, { requirementText });
      expect(selected, `${requirementText}: first declared alternative wins the tie`).toBe("RX-500");

      const influence = solutionRankingInfluence(requirementText, SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
      const ranked = [preferred, ...alternatives]
        .map((sku) => ({ sku, boost: influence.get(sku)?.boost ?? 0 }))
        .sort((left, right) => right.boost - left.boost || alternatives.indexOf(left.sku) - alternatives.indexOf(right.sku));
      expect(ranked[0]?.sku, `${requirementText}: ranking chooses the same winner`).toBe(selected);
      expect(influence.get("RX-500")?.boost, requirementText).toBe(6);
      for (const sku of alternatives) {
        if (sku === selected) {
          expect(influence.get(sku)?.matchedHints, requirementText).toEqual(["short run"]);
        } else {
          expect(influence.get(sku)?.matchedHints, requirementText).toEqual([]);
          expect(influence.get(sku)?.boost, requirementText).toBe(2);
        }
      }
    }
  });

  it("breaks tied hints by declared slot order instead of SKU or wording order", () => {
    const { combination, slot, rolePattern } = combinationSlot("nhd-100-distribution", "NetworkHD 100 encoder");
    const alternatives = slot.alternatives ?? [];
    expect(alternatives.slice(0, 2)).toEqual(["NHD-124-TX", "NHD-120-IW-TX"]);

    for (const hintText of ["quad in-wall", "in-wall quad"]) {
      const requirementText = `${combination.keywords.join(" ")} ${hintText}`;
      const scores = alternativeHintScoresForCombination(combination.id, rolePattern, { requirementText });
      expect(scores["NHD-124-TX"], requirementText).toBe(2);
      expect(scores["NHD-120-IW-TX"], requirementText).toBe(2);

      const selected = registeredSkuForCombination(combination.id, rolePattern, { requirementText });
      expect(selected, `${requirementText}: first declared alternative wins the tie`).toBe("NHD-124-TX");

      const influence = solutionRankingInfluence(requirementText, SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
      const winner = influence.get(selected);
      expect(winner?.matchedHints, requirementText).toEqual(["quad"]);
      expect(influence.get("NHD-120-IW-TX")?.matchedHints ?? [], requirementText).toEqual([]);
      expect(influence.get("NHD-120-IW-TX")?.boost ?? 0, requirementText)
        .toBeLessThan(winner?.boost ?? 0);
      const ranked = [slot.sku, ...alternatives]
        .map((sku) => ({ sku, boost: influence.get(sku)?.boost ?? 0 }))
        .sort((left, right) => right.boost - left.boost || alternatives.indexOf(left.sku) - alternatives.indexOf(right.sku));
      expect(ranked[0]?.sku, `${requirementText}: ranking chooses the same winner`).toBe(selected);
    }
  });

  it("keeps the preferred amplifier when a positive Dante hint conflicts with an exclusion", () => {
    const { combination, slot, rolePattern } = combinationSlot("room-dante-amplification", "Room audio amplifier");
    expect(slot.alternatives).toEqual(["AMP-260-DNT"]);
    const keywordText = combination.keywords.join(" ");

    for (const conflict of ["dante, without any Dante", "dante by others, dante"]) {
      const requirementText = `${keywordText}, ${conflict}`;
      expect(registeredSkuForCombination(combination.id, rolePattern, { requirementText }), requirementText)
        .toBe("AMP-2120");
      expect(alternativeHintScoresForCombination(combination.id, rolePattern, { requirementText }), requirementText)
        .toEqual({ "AMP-260-DNT": 0 });

      const influence = solutionRankingInfluence(requirementText, SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
      expect(influence.get("AMP-2120")?.boost ?? 0, requirementText)
        .toBeGreaterThan(influence.get("AMP-260-DNT")?.boost ?? 0);
      expect(influence.get("AMP-2120")?.matchedHints ?? [], requirementText).toEqual([]);
      expect(influence.get("AMP-260-DNT")?.matchedHints ?? [], requirementText).toEqual([]);
      for (const sku of ["AMP-2120", "AMP-260-DNT"]) {
        expect(
          influence.get(sku)?.matchedTerms.some((term) => /dante|aes67/i.test(term)) ?? false,
          `${requirementText}: ${sku} matchedTerms`,
        ).toBe(false);
      }
    }

    const minimal = solutionRankingInfluence("dante, without any dante", SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
    expect(minimal.get("AMP-2120")?.boost ?? 0).toBeGreaterThan(minimal.get("AMP-260-DNT")?.boost ?? 0);
    expect(minimal.get("AMP-2120")?.matchedTerms ?? []).toEqual([]);
    expect(minimal.get("AMP-260-DNT")?.matchedTerms ?? []).toEqual([]);

    for (const positive of ["dante without separate controller", "dante no extra hardware", "dante is not optional"]) {
      const positiveText = `${keywordText}, ${positive}`;
      expect(registeredSkuForCombination(combination.id, rolePattern, { requirementText: positiveText }), positiveText)
        .toBe("AMP-260-DNT");
      const positiveInfluence = solutionRankingInfluence(positiveText, SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
      expect(positiveInfluence.get("AMP-260-DNT")?.boost ?? 0, positiveText)
        .toBeGreaterThan(positiveInfluence.get("AMP-2120")?.boost ?? 0);
    }
  });

  it("lets negated Dante wording override competing non-Dante hints on the baseline alternative", () => {
    const { combination, rolePattern } = combinationSlot("nhd-500-distribution", "NetworkHD 500 encoder");
    const requirementText = `${combination.keywords.join(" ")}, dante by others, dante, in-wall`;
    expect(alternativeHintScoresForCombination(combination.id, rolePattern, { requirementText }))
      .toEqual({ "NHD-500-TX": 0, "NHD-500-E-TX": 0, "NHD-510-TX": 0, "NHD-500-IW-TX-V2": 0, "NHD-500-DNT-TX": 0 });
    const selected = registeredSkuForCombination(combination.id, rolePattern, { requirementText });
    expect(selected).toBe("NHD-500-TX");

    const influence = solutionRankingInfluence(requirementText, SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
    expect(influence.get(selected)?.matchedHints).toEqual([]);
    expect(influence.get(selected)?.boost ?? 0)
      .toBeGreaterThan(influence.get("NHD-500-DNT-TX")?.boost ?? 0);
    expect(influence.get("NHD-500-DNT-TX")?.matchedHints ?? []).toEqual([]);
    expect(influence.get("NHD-500-IW-TX-V2")?.matchedHints ?? []).toEqual([]);
  });

  it("lets the stronger competing hint win for selection and ranking", () => {
    const { combination, slot, rolePattern } = combinationSlot("synergy-sw130-hdbaset", "Display-end HDBaseT receiver");
    const requirementText = `${combination.keywords.join(" ")} short run 70 m 4k`;
    const scores = alternativeHintScoresForCombination(combination.id, rolePattern, { requirementText });
    expect(scores["RX-500"]).toBe(2);
    expect(scores["RX-70-4K"]).toBe(4);

    const selected = registeredSkuForCombination(combination.id, rolePattern, { requirementText });
    expect(selected).toBe("RX-70-4K");

    const influence = solutionRankingInfluence(requirementText, SOLUTION_RANKING_POLICY.defaultInfluenceLimit);
    const ranked = [slot.sku, ...(slot.alternatives ?? [])]
      .map((sku) => ({ sku, boost: influence.get(sku)?.boost ?? 0 }))
      .sort((left, right) => right.boost - left.boost || left.sku.localeCompare(right.sku));
    expect(ranked[0]?.sku).toBe(selected);
    expect(influence.get("RX-70-4K")?.matchedHints).toEqual(["70 m", "70 m 4k"]);
    expect(influence.get("RX-500")?.matchedHints).toEqual([]);
    expect(influence.get("RX-70-4K")?.boost).toBe(6);
    expect(influence.get("RX-500")?.boost).toBe(2);
  });

  it("selects and ranks one winner for every pair of competing declared hints", () => {
    let pairs = 0;
    for (const combination of WYRESTORM_SOLUTION_COMBINATIONS) {
      for (const slot of combination.products) {
        const alternatives = slot.alternatives ?? [];
        for (let left = 0; left < alternatives.length; left++) {
          for (let right = left + 1; right < alternatives.length; right++) {
            const alternativeLeft = alternatives[left];
            const alternativeRight = alternatives[right];
            const hintsLeft = slot.alternativeKeywords?.[alternativeLeft] ?? [];
            const hintsRight = slot.alternativeKeywords?.[alternativeRight] ?? [];
            for (const hintLeft of hintsLeft) {
              for (const hintRight of hintsRight) {
                const requirementText = `${combination.keywords.join(" ")} ${hintLeft} ${hintRight}`;
                const label = `${combination.id} | ${slot.sku} | ${alternativeLeft} (${hintLeft}) vs ${alternativeRight} (${hintRight})`;
                const selected = registeredSkuForCombination(combination.id, exactRole(slot.role), { requirementText });
                expect(alternatives, label).toContain(selected);

                const influence = solutionRankingInfluence(requirementText, WYRESTORM_SOLUTION_COMBINATIONS.length);
                const boosts = [slot.sku, ...alternatives].map((sku) => ({
                  sku,
                  boost: influence.get(sku)?.boost ?? 0,
                }));
                const selectedBoost = influence.get(selected)?.boost ?? 0;
                expect(influence.get(selected)?.matchedHints.length, label).toBeGreaterThan(0);
                for (const entry of boosts) {
                  if (entry.sku === selected) continue;
                  expect(entry.boost, `${label}: ranking boost for ${entry.sku}`).toBeLessThan(selectedBoost);
                }
                expect(boosts.sort((a, b) => b.boost - a.boost)[0]?.sku, label).toBe(selected);
                pairs++;
              }
            }
          }
        }
      }
    }
    expect(pairs).toBeGreaterThan(0);
  });
});
