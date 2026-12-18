import { keywordMatches } from "./solutionKeywordMatching";
import {
  WYRESTORM_SOLUTION_COMBINATIONS,
  type SolutionProductSlot,
} from "./wyrestormSolutionCombinations";

function lowerText(value: string | undefined): string {
  return String(value ?? "").toLowerCase();
}

/** Find a combination slot by combination id and optional role. */
export function findCombinationSlot(
  combinationId: string,
  role?: string | RegExp,
): SolutionProductSlot | undefined {
  const combo = WYRESTORM_SOLUTION_COMBINATIONS.find((entry) => entry.id === combinationId);
  if (!combo) return undefined;
  if (role !== undefined) {
    const matchesRole = (slot: SolutionProductSlot) => typeof role === "string"
      ? slot.role.toLowerCase().includes(role.toLowerCase())
      : new RegExp(role.source, role.flags.replace("g", "")).test(slot.role);
    return combo.products.find((slot) => slot.requirement === "required" && matchesRole(slot))
      ?? combo.products.find(matchesRole);
  }
  return combo.products.find((slot) => slot.requirement === "required") ?? combo.products[0];
}

export function missingSlotMessage(combinationId: string, role?: string | RegExp): string {
  return `WyreStorm solution registry has no slot for combination "${combinationId}"${role === undefined ? "" : ` and role ${String(role)}`}.`;
}

export function alternativeHintScore(
  slot: SolutionProductSlot,
  alternative: string,
  lower: string,
  compactText: string,
): number {
  const hints = slot.alternativeKeywords?.[alternative] ?? [];
  let score = 0;
  for (const term of hints) {
    const match = keywordMatches(term.toLowerCase(), lower, compactText);
    if (match === "full") score += 2;
    else if (match === "tokens") score += 1;
  }
  return score;
}

/** Hint-match score for each declared alternative in a combination slot. */
export function alternativeHintScoresForCombination(
  combinationId: string,
  role?: string | RegExp,
  options: { requirementText?: string } = {},
): Record<string, number> {
  const slot = findCombinationSlot(combinationId, role);
  if (!slot) throw new Error(missingSlotMessage(combinationId, role));
  const lower = lowerText(options.requirementText);
  const compactText = lower.replace(/[^a-z0-9]/g, "");
  return Object.fromEntries(
    (slot.alternatives ?? []).map((alternative) => [
      alternative,
      alternativeHintScore(slot, alternative, lower, compactText),
    ]),
  );
}
