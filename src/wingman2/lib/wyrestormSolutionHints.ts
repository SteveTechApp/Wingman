import { keywordHasNegatedMention, keywordMatches } from "./solutionKeywordMatching";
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

/** Terms that describe a Dante/AES67 audio path. */
export function isDanteAudioTerm(term: string): boolean {
  return /\b(?:dante|aes67)\b/i.test(term);
}

const COORDINATED_DANTE_NEGATION = /\bdante\b(?:\s*(?:\/|,?\s*(?:or|and))\s*[a-z0-9-]+\b\s*){0,2}(?:is\s+|are\s+)?(?:not\s+(?:required|needed|supported|included|applicable|in\s+scope|selected|confirmed)|excluded|out\s+of\s+scope|unsupported|unavailable|absent)\b/i;

/** True when a requirement explicitly excludes Dante, including conflicting positive wording. */
export function hasNegatedDanteRequirement(lower: string): boolean {
  const text = lower.toLowerCase();
  if (!/\bdante\b/.test(text)) return false;
  return keywordHasNegatedMention("dante", text) || COORDINATED_DANTE_NEGATION.test(text);
}

type AlternativeHintWinner = {
  alternative: string;
  score: number;
  matchedHints: string[];
};

function matchAlternativeHints(
  slot: SolutionProductSlot,
  alternative: string,
  lower: string,
  compactText: string,
): { score: number; matchedHints: string[] } {
  const seenHints = new Set<string>();
  const matchedHints: string[] = [];
  let score = 0;
  for (const term of slot.alternativeKeywords?.[alternative] ?? []) {
    const match = keywordMatches(term.toLowerCase(), lower, compactText);
    if (match === "none") continue;
    score += match === "full" ? 2 : 1;
    const key = term.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!key || seenHints.has(key)) continue;
    seenHints.add(key);
    matchedHints.push(term);
  }
  return { score, matchedHints };
}

function alternativeClaimsDante(slot: SolutionProductSlot, alternative: string): boolean {
  return (slot.alternativeKeywords?.[alternative] ?? []).some(isDanteAudioTerm);
}

function nonDanteBaselineAlternative(slot: SolutionProductSlot): string | undefined {
  return (slot.alternatives ?? []).find((sku) =>
    (slot.alternativeKeywords?.[sku] ?? []).some((term) => /poe[\s-]?only/i.test(term)),
  );
}

function alternativeHintScore(
  slot: SolutionProductSlot,
  alternative: string,
  lower: string,
  compactText: string,
): number {
  return matchAlternativeHints(slot, alternative, lower, compactText).score;
}

/**
 * Deterministic winner for competing alternative hints.
 *
 * 1. A negated Dante requirement overrides positive hints. When the slot
 *    declares a non-Dante baseline alternative (a PoE-only hint), that
 *    alternative wins with no positive matched-hint evidence. Otherwise
 *    hints for Dante alternatives are ignored, so a Dante hint cannot win
 *    over an explicit exclusion.
 * 2. Otherwise the highest hint score wins: each full phrase scores 2 and each
 *    token-only match scores 1.
 * 3. When positive scores tie, the first alternative declared in
 *    `slot.alternatives` wins.
 * 4. When no hint matches, there is no winner and the preferred SKU stays
 *    selected.
 *
 * Selection and ranking both call this resolver, so only the winner receives
 * the alternative boost and matched-hint evidence.
 */
export function alternativeHintWinner(
  slot: SolutionProductSlot,
  lower: string,
  compactText: string,
  options: { negatedDante?: boolean } = {},
): AlternativeHintWinner | undefined {
  if (options.negatedDante) {
    const nonDante = nonDanteBaselineAlternative(slot);
    if (nonDante) return { alternative: nonDante, score: 0, matchedHints: [] };
  }
  let winner: AlternativeHintWinner | undefined;
  for (const alternative of slot.alternatives ?? []) {
    if (options.negatedDante && alternativeClaimsDante(slot, alternative)) continue;
    const match = matchAlternativeHints(slot, alternative, lower, compactText);
    if (match.score <= 0) continue;
    if (!winner || match.score > winner.score) {
      winner = { alternative, ...match };
    }
  }
  return winner;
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
  const negatedDante = hasNegatedDanteRequirement(lower);
  const hasBaseline = Boolean(nonDanteBaselineAlternative(slot));
  return Object.fromEntries(
    (slot.alternatives ?? []).map((alternative) => [
      alternative,
      negatedDante && (hasBaseline || alternativeClaimsDante(slot, alternative))
        ? 0
        : alternativeHintScore(slot, alternative, lower, compactText),
    ]),
  );
}
