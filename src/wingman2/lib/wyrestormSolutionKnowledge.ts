/**
 * WyreStorm solution knowledge: matching, guidance and completeness checks for
 * documented product combinations. The combination registry lives in
 * wyrestormSolutionCombinations.ts and is re-exported here.
 *
 * This is the single source for:
 * - "how does this product combine with others?" guidance in Product Finder and Guru;
 * - complementary-product suggestions and missing-accessory checks on Recommendations.
 */
import type { SystemSlotKind } from "./discoverySystemDesign";
import { networkHdFamily } from "./productChainValidation";
import { avoipSwitchRecommendationReason, planAvoipSwitches } from "./avoipSwitchSizing";
import { affirmativeRequirementText, keywordMatches } from "./solutionKeywordMatching";
import { solutionProductName } from "./wyrestormSolutionProductNames";
import {
  alternativeHintWinner,
  findCombinationSlot,
  hasNegatedDanteRequirement,
  isDanteAudioTerm,
  missingSlotMessage,
} from "./wyrestormSolutionHints";
import {
  WYRESTORM_SOLUTION_COMBINATIONS,
  type CombinationRequirement,
  type SolutionCombination,
  type SolutionProductSlot,
} from "./wyrestormSolutionCombinations";

export { solutionProductName } from "./wyrestormSolutionProductNames";
export { alternativeHintScoresForCombination } from "./wyrestormSolutionHints";
export {
  WYRESTORM_SOLUTION_COMBINATIONS,
  type CombinationRequirement,
  type SolutionCombination,
  type SolutionProductSlot,
} from "./wyrestormSolutionCombinations";


function normalise(value: unknown): string {
  return String(value ?? "").toUpperCase().trim();
}

function lowerText(value: string | undefined): string {
  return String(value ?? "").toLowerCase();
}

/** Distance in metres from free text, or null when it is not stated. */
export function parseDistanceMetres(text: string | undefined): number | null {
  const match = lowerText(text).match(/\b(\d{1,3})\s*(?:m|metres?|meters?)\b/);
  if (!match) return null;
  const distance = Number.parseInt(match[1], 10);
  return Number.isFinite(distance) && distance > 0 ? distance : null;
}

export type Sw130ReceiverChoice = {
  sku: string;
  reason: string;
};

/** Distance-led receiver choice for the SW-130-TX-Ux HDBaseT 2.0 link. */
export function sw130ReceiverChoice(distanceMetres: number | null, transmitterSku = "SW-130-TX-UK"): Sw130ReceiverChoice {
  const preferred = registeredSkuForCombination("synergy-sw130-hdbaset", "receiver");
  const shortRun = registeredSkuForCombination("synergy-sw130-hdbaset", "receiver", { requirementText: "short run 35 m" });
  if (distanceMetres !== null && distanceMetres <= 35) {
    return {
      sku: shortRun,
      reason: `The stated ${distanceMetres} m run fits ${shortRun} (35 m at 4K, 70 m at 1080p). ${preferred} is the 100 m option; the chart also lists SW-515-RX, RX-70-4K and the legacy TX-H2X-HDBT card.`,
    };
  }
  return {
    sku: preferred,
    reason: distanceMetres !== null
      ? `The stated ${distanceMetres} m run needs the 100 m-capable ${preferred}; ${shortRun} is limited to 35 m at 4K (70 m at 1080p).`
      : preferred === shortRun
        ? `${shortRun} is the shorter-run receiver preference for ${transmitterSku}, where its 35 m 4K / 70 m 1080p limits fit; RX-700 covers up to 100 m and the chart also lists SW-515-RX, RX-70-4K and the legacy TX-H2X-HDBT card.`
        : `${preferred} is the 100 m receiver documented with ${transmitterSku}. ${shortRun} is the shorter-run option where its 35 m 4K / 70 m 1080p limits fit; the chart also lists SW-515-RX, RX-70-4K and the legacy TX-H2X-HDBT card.`,
  };
}

function slotMatches(slot: SolutionProductSlot, sku: string): boolean {
  const target = normalise(sku);
  return normalise(slot.sku) === target
    || (slot.alternatives ?? []).some((alternative) => normalise(alternative) === target)
    || (slot.chartListedOptions ?? []).some((option) => normalise(option) === target);
}

function combinationTextScore(combo: SolutionCombination, text: string): number {
  const lower = lowerText(affirmativeRequirementText([text]));
  if (!lower.trim()) return 0;
  const compactText = lower.replace(/[^a-z0-9]/g, "");
  let score = 0;
  for (const keyword of combo.keywords) {
    const term = keyword.toLowerCase();
    const match = keywordMatches(term, lower, compactText);
    if (match === "full") score += 2 + Math.min(4, Math.floor(term.length / 10));
    else if (match === "tokens") score += 1;
  }
  for (const slot of combo.products) {
    for (const sku of [slot.sku, ...(slot.alternatives ?? [])]) {
      const compactSku = sku.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (compactSku.length >= 5 && compactText.includes(compactSku)) score += 9;
    }
  }
  return score;
}

type AlternativeHintEvidence = {
  score: number;
  matchedHints: string[];
};

function alternativeHintEvidence(
  combo: SolutionCombination,
  lower: string,
  compactText: string,
  negatedDante: boolean,
): AlternativeHintEvidence {
  let score = 0;
  const matchedHints: string[] = [];
  for (const slot of combo.products) {
    const winner = alternativeHintWinner(slot, lower, compactText, { negatedDante });
    if (!winner || winner.matchedHints.length === 0) continue;
    score += winner.score;
    for (const hint of winner.matchedHints) {
      if (!matchedHints.includes(hint)) matchedHints.push(hint);
    }
  }
  return { score, matchedHints };
}

function hintTokens(value: string): string[] {
  return value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

function alternativeHintCoversText(lower: string, evidence: AlternativeHintEvidence): boolean {
  const textTokens = hintTokens(lower);
  if (textTokens.length === 0) return false;
  const matchedTokens = new Set(evidence.matchedHints.flatMap((hint) => hintTokens(hint)));
  return textTokens.every((token) => matchedTokens.has(token));
}

function rankedSolutionCombinations(text: string, limit: number, minScore: number): SolutionCombination[] {
  if (!text.trim() || limit <= 0) return [];
  return WYRESTORM_SOLUTION_COMBINATIONS
    .map((combination, index) => ({ combination, index, score: combinationTextScore(combination, text) }))
    .filter((entry) => entry.score >= minScore)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, limit)
    .map((entry) => entry.combination);
}

/** Rank documented combinations for a free-text requirement. */
export function findSolutionCombinations(text: string, limit = 3): SolutionCombination[] {
  return rankedSolutionCombinations(text, limit, 1);
}

export type SolutionPartner = {
  sku: string;
  alternatives: string[];
  role: string;
  requirement: CombinationRequirement;
  quantity?: string;
  reason: string;
};

export type SolutionGuidance = {
  combinationId: string;
  title: string;
  capability: string;
  summary: string;
  anchorSku: string;
  anchorRole: string;
  anchorReason: string;
  partners: SolutionPartner[];
  checks: string[];
};

const TX_70_4K_CHART_RECEIVER_OPTIONS = ["RX-70-4K", "TX-H2X-HDBT"] as const;

const LEGACY_CHART_GUIDANCE: Readonly<Record<string, SolutionGuidance>> = {
  "TX-70-4K": {
    combinationId: "chart-tx70-hdbaset",
    title: "70 m HDBaseT link: TX-70-4K with RX-70-4K or TX-H2X-HDBT",
    capability: "wired-presentation-hdbaset",
    summary: "TX-70-4K is a 70 m 4K HDBaseT transmitter. The compatibility chart lists RX-70-4K as the recommended receiver and the legacy TX-H2X-HDBT card as option 2.",
    anchorSku: "TX-70-4K",
    anchorRole: "HDBaseT transmitter",
    anchorReason: "TX-70-4K sends HDMI over HDBaseT up to 70 m at 4K; the compatibility chart lists RX-70-4K and TX-H2X-HDBT as receiver options.",
    partners: [
      {
        sku: "RX-70-4K",
        alternatives: ["TX-H2X-HDBT"],
        role: "Display-end HDBaseT receiver",
        requirement: "required",
        reason: "RX-70-4K is the recommended chart receiver for TX-70-4K with PoH, IR and RS-232 pass-through; TX-H2X-HDBT is the chart-listed legacy card option.",
      },
    ],
    checks: [
      "TX-70-4K is discontinued and do-not-spec; use it only for existing installs or matching legacy designs.",
      "TX-70-4K and its chart receivers support 4K up to 70 m; confirm PoH, IR and RS-232 pass-through direction.",
      "TX-70-4K is not in the active solution registry; confirm a current replacement transmitter before quoting new work.",
    ],
  },
};

/**
 * Guidance for a selected SKU: the best documented combination that contains
 * it, the other roles it needs, and the checks to confirm before quoting.
 */
export function guidanceForSku(
  sku: string,
  context: { requirementText?: string } = {},
): SolutionGuidance | undefined {
  const target = normalise(sku);
  if (!target) return undefined;
  const legacyGuidance = LEGACY_CHART_GUIDANCE[target];
  if (legacyGuidance) return { ...legacyGuidance, anchorSku: target };
  const text = context.requirementText ?? "";
  const candidates = WYRESTORM_SOLUTION_COMBINATIONS.flatMap((combination, index) => {
    const anchorIndex = combination.products.findIndex((slot) => slotMatches(slot, target));
    if (anchorIndex < 0) return [];
    const anchorSlot = combination.products[anchorIndex];
    const preferred = normalise(anchorSlot.sku) === target;
    const anchorRank = preferred && anchorSlot.requirement === "required" ? 3 : preferred ? 1 : 0;
    return [{
      combination,
      anchorIndex,
      anchorSlot,
      index,
      score: combinationTextScore(combination, text) + anchorRank,
    }];
  }).sort((left, right) => right.score - left.score || left.index - right.index);

  const best = candidates[0];
  if (!best) return undefined;
  const { combination, anchorIndex, anchorSlot } = best;
  const partners: SolutionPartner[] = [];
  combination.products.forEach((slot, index) => {
    if (index === anchorIndex) return;
    let partnerSku = slot.sku;
    if (normalise(partnerSku) === target) {
      partnerSku = (slot.alternatives ?? []).find((alternative) => normalise(alternative) !== target) ?? "";
      if (!partnerSku) return;
    }
    const alternatives = (slot.alternatives ?? []).filter((alternative) => normalise(alternative) !== normalise(partnerSku) && normalise(alternative) !== target);
    partners.push({
      sku: partnerSku,
      alternatives,
      role: slot.role,
      requirement: slot.requirement,
      quantity: slot.quantity,
      reason: slot.reason,
    });
  });

  return {
    combinationId: combination.id,
    title: combination.title,
    capability: combination.capability,
    summary: combination.summary,
    anchorSku: target,
    anchorRole: anchorSlot.role,
    anchorReason: anchorSlot.reason,
    partners,
    checks: [...combination.checks],
  };
}

/** Guidance for a multi-product system: primary guidance plus companion checks. */
export function guidanceForSystem(
  skus: readonly string[],
  context: { requirementText?: string } = {},
): SolutionGuidance | undefined {
  const guides = skus
    .map((sku) => guidanceForSku(sku, context))
    .filter((guide): guide is SolutionGuidance => Boolean(guide));
  const primary = guides[0];
  if (!primary) return undefined;
  const checks = [...primary.checks];
  for (const guide of guides.slice(1)) {
    for (const check of guide.checks) {
      if (!checks.includes(check)) checks.push(check);
    }
  }
  return { ...primary, checks };
}

export type SolutionRankingInfluence = {
  boost: number;
  combinationId: string;
  combinationTitle: string;
  role: string;
  /** Documented combination keywords matched by the requirement text. */
  matchedTerms: string[];
  /** Alternative hints that matched when this SKU is a declared alternative. */
  matchedHints: string[];
};

export type SolutionRankingSurface = "productFinder" | "presentation" | "recommendations";

export type SolutionRankingPolicy = {
  /** Raw influence by matched combination rank: first, second, third. */
  combinationRankWeights: readonly [number, number, number];
  /** Extra raw influence when an alternative's documented hints match. */
  matchedAlternativeBonus: number;
  /** Points per raw influence point on each ranking surface. */
  registryBoostWeights: Record<SolutionRankingSurface, number>;
  /** Default number of keyword-matched combinations used for ranking influence. */
  defaultInfluenceLimit: number;
  /** Maximum matched combinations for Recommendations slot text. */
  recommendationSlotInfluenceLimit: number;
  /** Role wording that fits a registry role into each discovery slot kind. */
  slotRolePatterns: Record<SystemSlotKind, RegExp>;
};

/**
 * Single owner for combination-registry ranking weights and role resolution.
 * Product Finder, Presentation and Recommendations apply these values only
 * after their own eligibility and evidence gates.
 */
export const SOLUTION_RANKING_POLICY: SolutionRankingPolicy = {
  combinationRankWeights: [4, 2, 1],
  matchedAlternativeBonus: 2,
  registryBoostWeights: {
    productFinder: 4,
    presentation: 3,
    recommendations: 4,
  },
  defaultInfluenceLimit: 3,
  recommendationSlotInfluenceLimit: 2,
  slotRolePatterns: {
    "avoip-encoder": /\bencoder\b|transceiver/,
    "avoip-decoder": /\bdecoder\b|transceiver/,
    "avoip-control": /\bcontroller\b/,
    "wall-processor": /video wall|wall processor|multiview/,
    "multiview": /multiview/,
    "matrix": /\bmatrix\b|\bswitcher\b/,
    "presentation-core": /\bpresentation\b|\bswitcher\b|\bmatrix\b|video bar|wireless receiver|compatible presentation host/,
    "splitter": /\bsplitter\b|distribution/,
    "extension": /extender|extension|receiver|transmitter/,
    "camera": /\bcamera\b/,
    "microphone": /microphone|\bmic\b/,
    "room-audio": /amplifier|audio/,
    "control": /control|keypad|touch/,
    "wireless": /wireless|dongle|presentation/,
  },
};

/** Keep a registry boost on slots that match the role it was registered for. */
export function registryRoleFitsSlot(role: string, kind: SystemSlotKind): boolean {
  return SOLUTION_RANKING_POLICY.slotRolePatterns[kind].test(role);
}

/** Registry boost in points for one ranking surface, after the caller's gates. */
export function weightedSolutionRankingBoost(
  influence: ReadonlyMap<string, SolutionRankingInfluence> | undefined,
  sku: string,
  surface: SolutionRankingSurface,
): number {
  const rawBoost = influence?.get(normalise(sku))?.boost ?? 0;
  return rawBoost * SOLUTION_RANKING_POLICY.registryBoostWeights[surface];
}

/**
 * Registry ranking signal for a requirement. Only augment ordering after the
 * caller's eligibility and evidence gates; never use a boost to bypass them.
 * Matched combinations get the policy's rank weights, split between the
 * preferred SKU, alternatives and optional roles. An alternative whose
 * documented requirement terms match outranks the generic preferred SKU.
 * An answer that contains only an alternative hint establishes its documented
 * combination for the hinted alternative only; hint wording inside a longer
 * answer does not, and the hint never boosts a different SKU in that
 * combination. Structured callers can pass `hintTexts` so each answer label is
 * checked separately.
 */
export function solutionRankingInfluence(
  text: string,
  limit = SOLUTION_RANKING_POLICY.defaultInfluenceLimit,
  options: { hintText?: string; hintTexts?: readonly string[] } = {},
): Map<string, SolutionRankingInfluence> {
  const influence = new Map<string, SolutionRankingInfluence>();
  if (limit <= 0 || !text.trim()) return influence;
  const rawLower = lowerText(text);
  const rawHintText = options.hintText !== undefined
    ? options.hintText
    : options.hintTexts !== undefined ? options.hintTexts.join(", ") : undefined;
  const rawHintLower = rawHintText === undefined ? rawLower : lowerText(rawHintText);
  const negatedDante = hasNegatedDanteRequirement(rawLower) || hasNegatedDanteRequirement(rawHintLower);
  const lower = lowerText(affirmativeRequirementText([text]));
  if (!lower.trim()) return influence;
  const compactText = lower.replace(/[^a-z0-9]/g, "");
  const affirmativeHint = options.hintText === undefined
    ? lower
    : lowerText(affirmativeRequirementText([options.hintText]));
  const affirmativeHintLabels = options.hintTexts === undefined
    ? [affirmativeHint]
    : options.hintTexts.map((label) => lowerText(affirmativeRequirementText([label]))).filter(Boolean);
  // Pass raw hint wording to the shared resolver: keywordMatches ignores
  // negated hits itself, and negatedDante handles the conflict override.
  const hintLower = rawHintLower;
  const hintCompactText = hintLower.replace(/[^a-z0-9]/g, "");
  // Weak single-token matches ("over" for "AV over IP") do not establish a
  // documented combination; require at least two points of keyword evidence.
  const keywordCombos = rankedSolutionCombinations(lower, limit, 2);
  // An answer that is only alternative-hint wording is documented evidence
  // for its combination. Append every hint-matched combination so shared
  // hints (for example "in-wall") cannot push a documented combination past
  // the keyword limit. Incidental hint words in longer answers are ignored.
  const hintEntries = hintLower.trim()
    ? WYRESTORM_SOLUTION_COMBINATIONS
      .map((combination, index) => ({
        combination,
        index,
        evidence: alternativeHintEvidence(combination, hintLower, hintCompactText, negatedDante),
      }))
      .filter((entry) => entry.evidence.score > 0)
      .sort((left, right) => right.evidence.score - left.evidence.score || left.index - right.index)
    : [];
  const hintEvidenceById = new Map(hintEntries.map((entry) => [entry.combination.id, entry.evidence]));
  const hintCombos = hintEntries.map((entry) => entry.combination);
  const onlyAlternativeHint = affirmativeHintLabels.some((hint) =>
    hintEntries.some((entry) => alternativeHintCoversText(hint, entry.evidence)),
  );
  const combos = [...keywordCombos];
  const hintOnlyCombos = new Set<SolutionCombination>();
  if (onlyAlternativeHint) {
    for (const combination of hintCombos) {
      if (combos.includes(combination)) continue;
      combos.push(combination);
      hintOnlyCombos.add(combination);
    }
  }
  combos.forEach((combo, index) => {
    // Keyword-ranked combinations keep their rank weights. Hint-only
    // combinations share one weight so a shared hint cannot make another
    // combination's preferred SKU outrank this combination's matched winner.
    const keywordRanked = !hintOnlyCombos.has(combo);
    const base = keywordRanked
      ? SOLUTION_RANKING_POLICY.combinationRankWeights[index] ?? 1
      : 2;
    const rawMatchedTerms = combo.keywords.filter((keyword) =>
      keywordMatches(keyword.toLowerCase(), lower, compactText) !== "none",
    );
    // Do not report Dante/AES67 as positive evidence during a conflict.
    const matchedTerms = negatedDante
      ? rawMatchedTerms.filter((term) => !isDanteAudioTerm(term))
      : rawMatchedTerms;
    // A generic picture-format term alone (for example "4K60") must not
    // claim a specific documented combination. Short but meaningful terms
    // such as "BYOD", "MST" and "Dante" stay valid.
    const hasConcreteMatch = rawMatchedTerms.some((term) =>
      !/^(?:4k|4k30|4k60|8k|1080p|720p|hdr|sdr)$/i.test(term.trim()),
    );
    const hasHintMatch = (hintEvidenceById.get(combo.id)?.score ?? 0) > 0;
    if (!hasConcreteMatch && !hasHintMatch) return;
    for (const slot of combo.products) {
      const add = (sku: string, boost: number, matchedHints: string[] = []) => {
        if (boost <= 0) return;
        const key = normalise(sku);
        const existing = influence.get(key);
        if (!existing || boost > existing.boost) {
          influence.set(key, {
            boost,
            combinationId: combo.id,
            combinationTitle: combo.title,
            role: slot.role,
            matchedTerms,
            matchedHints,
          });
          return;
        }
        if (boost === existing.boost && matchedHints.length > 0 && existing.matchedHints.length === 0) {
          // Keep the stronger keyword attribution and add the equal-boost hint evidence.
          existing.matchedHints = matchedHints;
        }
      };
      const preferred = slot.requirement === "required" ? base : Math.ceil(base / 2);
      const alternative = slot.requirement === "required" ? Math.ceil(base / 2) : Math.floor(base / 4);
      const hintWinner = alternativeHintWinner(slot, hintLower, hintCompactText, { negatedDante });
      const hintBoost = preferred + SOLUTION_RANKING_POLICY.matchedAlternativeBonus;
      if (!keywordRanked) {
        // A hint-only answer establishes only the role alternative its hint
        // names, not every product in the documented combination. Otherwise
        // an ineligible winner would pass its boost to the fallback SKU.
        if (hintWinner) add(hintWinner.alternative, hintBoost, hintWinner.matchedHints);
        continue;
      }
      add(slot.sku, preferred);
      for (const sku of slot.alternatives ?? []) {
        const alternativeFits = hintWinner?.alternative === sku;
        add(
          sku,
          alternativeFits ? hintBoost : alternative,
          alternativeFits ? hintWinner.matchedHints : [],
        );
      }
    }
  });
  return influence;
}

function slotSkuForRequirement(
  slot: SolutionProductSlot,
  options: { requirementText?: string; pairedSku?: string } = {},
): string {
  if (options.pairedSku) {
    const selected = normalise(options.pairedSku);
    for (const [pairedWith, alternative] of Object.entries(slot.pairedAlternatives ?? {})) {
      if (normalise(pairedWith) === selected && (slot.alternatives ?? []).some((sku) => normalise(sku) === normalise(alternative))) {
        return alternative;
      }
    }
  }
  if (options.requirementText) {
    const lower = lowerText(options.requirementText);
    const compactText = lower.replace(/[^a-z0-9]/g, "");
    const hintWinner = alternativeHintWinner(slot, lower, compactText, {
      negatedDante: hasNegatedDanteRequirement(lower),
    });
    if (hintWinner) return hintWinner.alternative;
  }
  return slot.sku;
}

/** Preferred SKU for a combination or for one documented role in it. */
export function preferredSkuForCombination(
  combinationId: string,
  role?: string | RegExp,
): string | undefined {
  return findCombinationSlot(combinationId, role)?.sku;
}

/** Required registry lookup for a combination role; fails loudly if the registry entry is missing. */
export function registeredSkuForCombination(
  combinationId: string,
  role?: string | RegExp,
  options: { requirementText?: string; pairedSku?: string } = {},
): string {
  const slot = findCombinationSlot(combinationId, role);
  if (!slot) throw new Error(missingSlotMessage(combinationId, role));
  return slotSkuForRequirement(slot, options);
}

/** Required role lookup: preferred SKU, active alternatives, then legacy chart-listed options for a combination role. */
export function skusForCombinationRole(
  combinationId: string,
  role?: string | RegExp,
): string[] {
  const slot = findCombinationSlot(combinationId, role);
  if (!slot) throw new Error(missingSlotMessage(combinationId, role));
  return [slot.sku, ...(slot.alternatives ?? []), ...(slot.chartListedOptions ?? [])];
}

export type CombinationAuditCategory =
  | "signal-path"
  | "uc-completeness"
  | "audio"
  | "control"
  | "compatibility"
  | "network";

export type CombinationAuditIssue = {
  id: string;
  severity: "blocker" | "warning";
  category: CombinationAuditCategory;
  message: string;
  skus: string[];
  /** Addable active SKU that closes the gap, when one exists. */
  suggestion?: {
    sku: string;
    name: string;
    reason: string;
    pairedWith?: string;
    quantity?: number;
  };
};

type Selection = { sku: string; quantity: number };

function normaliseSelections(input: ReadonlyArray<{ sku?: string; quantity?: number } | string>): Selection[] {
  const totals = new Map<string, number>();
  for (const item of input) {
    const sku = normalise(typeof item === "string" ? item : item?.sku);
    if (!sku) continue;
    const quantity = typeof item === "string" ? 1 : Math.max(1, Number(item?.quantity) || 1);
    totals.set(sku, (totals.get(sku) ?? 0) + quantity);
  }
  return [...totals.entries()].map(([sku, quantity]) => ({ sku, quantity }));
}

function suggestion(
  sku: string,
  reason: string,
  pairedWith?: string,
  quantity = 1,
): NonNullable<CombinationAuditIssue["suggestion"]> {
  const resolvedQuantity = Math.max(1, Math.floor(quantity));
  return {
    sku,
    name: solutionProductName(sku),
    reason,
    ...(resolvedQuantity > 1 ? { quantity: resolvedQuantity } : {}),
    ...(pairedWith ? { pairedWith } : {}),
  };
}

function is100Encoder(sku: string): boolean {
  return sku === "NHD-128-NDI-TRX" || /^NHD-(?:120(?:-IW)?|124)-TX$/.test(sku);
}

function is100Decoder(sku: string): boolean {
  return /^NHD-(?:120|150)-RX$/.test(sku);
}

function is500Encoder(sku: string): boolean {
  return /^NHD-(?:500(?:-E|-IW|-DNT)?|510)-TX(?:-V2)?$/.test(sku);
}

function is500Decoder(sku: string): boolean {
  return /^NHD-500(?:-E)?-RX(?:-V2)?$/.test(sku);
}

function is600Encoder(sku: string): boolean {
  return /^NHD-(?:610-TX(?:-V2)?|600-E-TX)$/.test(sku);
}

function is600Decoder(sku: string): boolean {
  return /^NHD-(?:610-RX|600-E-RX)$/.test(sku);
}

function is600Transceiver(sku: string): boolean {
  return /^NHD-600-TRXF?$/.test(sku);
}

/**
 * Audit a BOM for documented pairing gaps. Returns actionable suggestions with
 * active SKUs, plus non-actionable compatibility checks that are surfaced in
 * combination guidance.
 */
export function auditSolutionCombination(
  input: ReadonlyArray<{ sku?: string; quantity?: number } | string>,
  context: {
    requirementText?: string;
    existingNetworkHdController?: boolean;
    sourceCount?: number | null;
    displayCount?: number | null;
  } = {},
): CombinationAuditIssue[] {
  const selections = normaliseSelections(input);
  const bySku = new Map(selections.map((selection) => [selection.sku, selection]));
  const has = (sku: string) => bySku.has(sku);
  const first = (skus: string[]) => skus[0];
  const lower = lowerText(context.requirementText);
  const existingSystem = context.existingNetworkHdController === true
    || /add-on to an existing (?:networkhd|system)|existing (?:networkhd )?controller|existing networkhd system|already have (?:a )?controller/.test(lower);
  const needsCamera = /\b(?:camera|ptz|webcam|teams|zoom|video call|video conferenc\w*|videoconferenc\w*|byom)\b/.test(lower);
  const needsMultiview = /\b(?:multiview|multi-view|multiple sources|several sources|side by side|composed view|combine sources|video wall)\b/.test(lower);
  const needsRemoteDisplay = /\b(?:hdbaset|hdbt|remote display|distant display|long run|long hdmi)\b/.test(lower);
  const needsUsbExtension = /\b(?:usb extension|usb extender|extension|extend\w*|long cable|ceiling|distance)\b/.test(lower);
  const distance = parseDistanceMetres(context.requirementText);
  const issues: CombinationAuditIssue[] = [];

  // ── NetworkHD series coherence ─────────────────────────────────────────────
  const networkFamilies = new Set<string>();
  for (const selection of selections) {
    const family = networkHdFamily(selection.sku);
    if (family) networkFamilies.add(family);
  }
  const networkEndpoints = selections.filter((selection) => networkHdFamily(selection.sku));
  if (networkFamilies.size > 1) {
    issues.push({
      id: "networkhd-series-mix",
      severity: "blocker",
      category: "network",
      message: "Do not mix NetworkHD 100, 500 and 600 video endpoints in one system. Select one series for the video path; use an HDMI decoder-to-encoder handoff only where the design documents it.",
      skus: networkEndpoints.map((selection) => selection.sku),
    });
  }
  if (has("NHD-0401-MV") && (networkFamilies.has("100") || networkFamilies.has("600"))) {
    issues.push({
      id: "nhd-0401-mv-series",
      severity: "blocker",
      category: "compatibility",
      message: "NHD-0401-MV can run standalone or join a NetworkHD 500 system with NHD-CTL-PRO-V2. It is not a NetworkHD 100 or 600 endpoint; confirm the multiview path.",
      skus: ["NHD-0401-MV", ...networkEndpoints.map((selection) => selection.sku)],
    });
  }

  // ── NetworkHD endpoint pairing ────────────────────────────────────────────
  const encoders100 = selections.filter((selection) => is100Encoder(selection.sku));
  const decoders100 = selections.filter((selection) => is100Decoder(selection.sku));
  if (decoders100.length && !encoders100.length) {
    const encoderSku = registeredSkuForCombination("nhd-100-distribution", "encoder");
    issues.push({
      id: "networkhd-100-encoder-missing",
      severity: "blocker",
      category: "signal-path",
      message: "NetworkHD 100 decoder selected without a 100-series encoder. Add an encoder so the display has a source.",
      skus: decoders100.map((selection) => selection.sku),
      suggestion: suggestion(encoderSku, `The selected NetworkHD 100 decoder needs a 100-series encoder. Add ${encoderSku} (or another 100-series encoder such as NHD-124-TX or NHD-128-NDI-TRX) at the source.`, first(decoders100.map((selection) => selection.sku))),
    });
  } else if (encoders100.length && !decoders100.length) {
    const decoderSku = needsMultiview
      ? registeredSkuForCombination("nhd-100-multiview", "multiview")
      : registeredSkuForCombination("nhd-100-distribution", "decoder");
    issues.push({
      id: "networkhd-100-decoder-missing",
      severity: "blocker",
      category: "signal-path",
      message: `NetworkHD 100 encoder selected without a 100-series decoder. Add ${decoderSku}${needsMultiview ? " to combine streams on one display" : " at the display"}.`,
      skus: encoders100.map((selection) => selection.sku),
      suggestion: suggestion(decoderSku, needsMultiview
        ? `${first(encoders100.map((selection) => selection.sku))} needs a NetworkHD 100 multiview display decoder. Add NHD-150-RX and NHD-CTL-PRO-V2.`
        : `${first(encoders100.map((selection) => selection.sku))} is a NetworkHD 100 encoder with no decoder in the BOM. Add NHD-120-RX at the display (or NHD-150-RX for multiview).`, first(encoders100.map((selection) => selection.sku))),
    });
  }

  const encoders500 = selections.filter((selection) => is500Encoder(selection.sku));
  const decoders500 = selections.filter((selection) => is500Decoder(selection.sku));
  if (decoders500.length && !encoders500.length) {
    const encoderSku = registeredSkuForCombination("nhd-500-distribution", "encoder");
    issues.push({
      id: "networkhd-500-encoder-missing",
      severity: "blocker",
      category: "signal-path",
      message: "NetworkHD 500 decoder selected without a 500-series encoder.",
      skus: decoders500.map((selection) => selection.sku),
      suggestion: suggestion(encoderSku, `${first(decoders500.map((selection) => selection.sku))} needs a NetworkHD 500 encoder. Add ${encoderSku} (or another 500-series encoder) at the source.`, first(decoders500.map((selection) => selection.sku))),
    });
  } else if (encoders500.length && !decoders500.length) {
    const decoderSku = registeredSkuForCombination("nhd-500-distribution", "decoder");
    issues.push({
      id: "networkhd-500-decoder-missing",
      severity: "blocker",
      category: "signal-path",
      message: "NetworkHD 500 encoder selected without a 500-series decoder.",
      skus: encoders500.map((selection) => selection.sku),
      suggestion: suggestion(decoderSku, `${first(encoders500.map((selection) => selection.sku))} is a NetworkHD 500 encoder with no decoder in the BOM. Add ${decoderSku} at the display.`, first(encoders500.map((selection) => selection.sku))),
    });
  }

  const encoders600 = selections.filter((selection) => is600Encoder(selection.sku));
  const decoders600 = selections.filter((selection) => is600Decoder(selection.sku));
  const transceivers600 = selections.filter((selection) => is600Transceiver(selection.sku));
  const transceiverUnits600 = transceivers600.reduce((total, selection) => total + selection.quantity, 0);
  if (!encoders600.length && !decoders600.length && transceiverUnits600 === 1) {
    const pairedWith = first(transceivers600.map((selection) => selection.sku));
    const preferredDecoder600 = registeredSkuForCombination("nhd-600-sdvoe", "decoder");
    issues.push({
      id: "networkhd-600-endpoint-pair-missing",
      severity: "blocker",
      category: "signal-path",
      message: "A single NetworkHD 600 transceiver needs a second 10G endpoint to make a source-to-display path.",
      skus: [pairedWith],
      suggestion: suggestion(preferredDecoder600, `${pairedWith} needs a second NetworkHD 600 endpoint. Add ${preferredDecoder600} at the display (or quote two NHD-600-TRX/TRXF transceivers).`, pairedWith),
    });
  } else if (decoders600.length && !encoders600.length && !transceiverUnits600) {
    const decoder = first(decoders600.map((selection) => selection.sku));
    const encoderSku = registeredSkuForCombination("nhd-600-sdvoe", "encoder", { pairedSku: decoder });
    issues.push({
      id: "networkhd-600-encoder-missing",
      severity: "blocker",
      category: "signal-path",
      message: "NetworkHD 600 decoder selected without a 10G encoder or transceiver. Add a 600-series source endpoint.",
      skus: decoders600.map((selection) => selection.sku),
      suggestion: suggestion(encoderSku, `${decoder} needs a NetworkHD 600 encoder. Add ${encoderSku} at the source; confirm the managed 10GbE network and NHD-CTL-PRO-V2.`, decoder),
    });
  } else if (encoders600.length && !decoders600.length && !transceiverUnits600) {
    const encoder = first(encoders600.map((selection) => selection.sku));
    const decoderSku = registeredSkuForCombination("nhd-600-sdvoe", "decoder", { pairedSku: encoder });
    issues.push({
      id: "networkhd-600-decoder-missing",
      severity: "blocker",
      category: "signal-path",
      message: "NetworkHD 600 encoder selected without a 10G decoder or transceiver. Add a 600-series display endpoint.",
      skus: encoders600.map((selection) => selection.sku),
      suggestion: suggestion(decoderSku, `${encoder} is a NetworkHD 600 encoder with no display endpoint in the BOM. Add ${decoderSku} at the display; confirm the managed 10GbE network.`, encoder),
    });
  }

  const needsNetworkController = networkFamilies.size > 0 || (has("NHD-0401-MV") && encoders500.length + decoders500.length > 0);
  if (needsNetworkController && !existingSystem) {
    const controllerSku = registeredSkuForCombination("nhd-100-distribution", "controller");
    if (!has(controllerSku)) {
      const pairedWith = first(networkEndpoints.map((selection) => selection.sku)) ?? registeredSkuForCombination("nhd-0401-mv-multiview", "multiview");
      issues.push({
        id: "networkhd-controller-missing",
        severity: "blocker",
        category: "control",
        message: "NetworkHD endpoints require one NHD-CTL-PRO-V2 controller per system.",
        skus: [...networkFamilies].map((family) => `NetworkHD ${family}`),
        suggestion: suggestion(controllerSku, `NetworkHD ${[...networkFamilies].join("/")} routing, presets and system management need one ${controllerSku} per system. Skip only when this is an add-on to an existing system that already has a controller.`, pairedWith),
      });
    }
  }

  // ── AV-over-IP PoE and switch plan ───────────────────────────────────────
  // Add up the endpoint ports and PoE draw from the governed profiles and
  // recommend the switch (or stack with core/fibre uplinks) that covers it.
  const switchPlan = planAvoipSwitches({
    products: selections,
    sourceCount: context.sourceCount,
    displayCount: context.displayCount,
  });
  if (switchPlan && switchPlan.recommendations.length) {
    const endpointSkus = networkEndpoints.map((selection) => selection.sku);
    for (const recommendation of switchPlan.recommendations) {
      const reason = [
        avoipSwitchRecommendationReason(recommendation, switchPlan.family),
        switchPlan.summary,
        switchPlan.uplinkGuidance,
        ...switchPlan.assumptions,
      ].filter(Boolean).join(" ");
      issues.push({
        id: `network-switch-plan-${recommendation.sku.toLowerCase()}`,
        severity: "blocker",
        category: "network",
        message: `AV-over-IP switch plan: ${switchPlan.summary} ${switchPlan.uplinkGuidance}`,
        skus: endpointSkus.length ? endpointSkus : [recommendation.sku],
        suggestion: suggestion(
          recommendation.sku,
          reason,
          endpointSkus[0],
          recommendation.quantity,
        ),
      });
    }
  }

  const usbTransceiver = bySku.get("NHD-USB-TRX");
  if (usbTransceiver && usbTransceiver.quantity < 2) {
    issues.push({
      id: "networkhd-usb-trx-pair",
      severity: "warning",
      category: "signal-path",
      message: "NHD-USB-TRX is a host-to-device USB 2.0 over IP link and is quoted in pairs.",
      skus: ["NHD-USB-TRX"],
    });
  }

  // ── In-wall and Synergy HDBaseT transmitters ──────────────────────────────
  const inWallVariants = [
    { sku: "TX-35-IW", combinationId: "inwall-tx35-kit", receivers: ["RX-35-POH", "SW-515-RX"], note: "RX-35-POH is the chart-recommended receiver for TX-35-IW; SW-515-RX is also chart-listed." },
    { sku: "TX-35-IW-KVM", combinationId: "inwall-tx35-kvm", receivers: ["RX-500", "RX-35-POH"], note: "The compatibility chart lists RX-500 for TX-35-IW-KVM, while the product story names RX-35-POH. Confirm the receiver before quoting." },
    { sku: "TX-35-IWC-KVM", combinationId: "inwall-tx35-kit", receivers: ["RX-35-POH"], note: "RX-35-POH is the display-end receiver for the USB-C KVM transmitter." },
  ] as const;
  for (const variant of inWallVariants) {
    if (!has(variant.sku) || variant.receivers.some((receiver) => has(receiver))) continue;
    const preferredReceiver = registeredSkuForCombination(variant.combinationId, "receiver");
    issues.push({
      id: "tx-35-receiver-missing",
      severity: "blocker",
      category: "signal-path",
      message: `${variant.sku} is an in-wall transmitter with no documented receiver in the BOM. Add ${preferredReceiver} at the display.`,
      skus: [variant.sku],
      suggestion: suggestion(preferredReceiver, `${variant.sku} needs a display-end receiver. ${variant.note} Quote it with the in-wall transmitter for up to 35 m at 4K.`, variant.sku),
    });
  }

  const sw120Selected = ["SW-120-TX3", "SW-120-TX3-UK"].filter((sku) => has(sku));
  if (sw120Selected.length > 0) {
    const sw120ReceiverOptions = skusForCombinationRole("synergy-sw120-hdbaset", "receiver");
    if (!sw120ReceiverOptions.some((sku) => has(sku))) {
      const pairedWith = sw120Selected[0];
      const receiverSku = registeredSkuForCombination("synergy-sw120-hdbaset", "receiver");
      issues.push({
        id: "sw-120-receiver-missing",
        severity: "blocker",
        category: "signal-path",
        message: `${pairedWith} sends HDBaseT 3.0 and has no documented receiver in the BOM. Add ${receiverSku} (or terminate at a compatible matrix input such as MX-1007-HYB).`,
        skus: sw120Selected,
        suggestion: suggestion(receiverSku, `${pairedWith} sends HDBaseT 3.0. Add ${receiverSku} at the display for 4K60 4:4:4 and USB up to 100 m on Cat6A; product guidance names MX-1007-HYB as a matrix input. Confirm the chosen endpoint.`, pairedWith),
      });
    }
  }

  const sw130Selected = ["SW-130-TX-UK", "SW-130-TX-US"].filter((sku) => has(sku));
  if (sw130Selected.length > 0) {
    const pairedWith = sw130Selected[0];
    const receiverOptions = skusForCombinationRole("synergy-sw130-hdbaset", "receiver");
    const preferredReceiverSku = registeredSkuForCombination("synergy-sw130-hdbaset", "receiver");
    const hasReceiver = receiverOptions.some((sku) => has(sku));
    const has100mReceiver = has("RX-700") || has("SW-515-RX");
    const has70mReceiver = has("RX-70-4K") || has("TX-H2X-HDBT");
    const selected70mSku = has("RX-70-4K") ? "RX-70-4K" : has("TX-H2X-HDBT") ? "TX-H2X-HDBT" : undefined;
    if (!hasReceiver) {
      const choice = sw130ReceiverChoice(distance, pairedWith);
      issues.push({
        id: "sw-130-receiver-missing",
        severity: "blocker",
        category: "signal-path",
        message: `${pairedWith} is an HDBaseT switching transmitter with no receiver in the BOM.`,
        skus: [pairedWith],
        suggestion: suggestion(choice.sku, `${pairedWith} needs a display-end receiver. ${choice.reason}`, pairedWith),
      });
    } else if (has("RX-500") && !has100mReceiver && distance !== null && distance > 35 && !(has70mReceiver && distance <= 70)) {
      issues.push({
        id: "sw-130-rx500-distance",
        severity: "warning",
        category: "signal-path",
        message: `RX-500 is limited to 35 m at 4K (70 m at 1080p); the stated run is ${distance} m.`,
        skus: [pairedWith, "RX-500"],
        suggestion: suggestion(preferredReceiverSku, `RX-500 is limited to 35 m at 4K. The stated ${distance} m run needs the 100 m-capable ${preferredReceiverSku} with ${pairedWith}.`, pairedWith),
      });
    } else if (selected70mSku && !has("RX-500") && !has100mReceiver && distance !== null && distance > 70) {
      issues.push({
        id: "sw-130-rx70-distance",
        severity: "warning",
        category: "signal-path",
        message: `${selected70mSku} supports 4K up to 70 m; the stated run is ${distance} m.`,
        skus: [pairedWith, selected70mSku],
        suggestion: suggestion(preferredReceiverSku, `${selected70mSku} is limited to 70 m at 4K. Use the 100 m-capable ${preferredReceiverSku} for the stated ${distance} m run.`, pairedWith),
      });
    }
  }

  if (has("SW-510-TX")) {
    const receiverOptions = skusForCombinationRole("synergy-sw510-hdbaset", "receiver");
    const hasReceiver = receiverOptions.some((sku) => has(sku));
    const has100mReceiver = has("RX-700") || has("SW-515-RX");
    const has70mReceiver = has("TX-H2X-HDBT");
    if (!hasReceiver) {
      const receiverSku = registeredSkuForCombination("synergy-sw510-hdbaset", "receiver");
      issues.push({
        id: "sw-510-receiver-missing",
        severity: "blocker",
        category: "signal-path",
        message: `SW-510-TX is an HDBaseT switcher with no receiver in the BOM. Add ${receiverSku} at the display.`,
        skus: ["SW-510-TX"],
        suggestion: suggestion(receiverSku, `SW-510-TX needs a display-end receiver. ${receiverSku} is the chart-listed switching receiver; RX-700 is the 100 m option, TX-H2X-HDBT is the legacy 70 m chart option and RX-500 is documented for shorter 35 m 4K runs. Confirm the receiver for the display-end switching needs.`, "SW-510-TX"),
      });
    } else if (has("RX-500") && !has100mReceiver && distance !== null && distance > 35 && !(has70mReceiver && distance <= 70)) {
      issues.push({
        id: "sw-510-distance-check",
        severity: "warning",
        category: "compatibility",
        message: `RX-500 is limited to 35 m at 4K (70 m at 1080p); the stated run is ${distance} m.`,
        skus: ["SW-510-TX", "RX-500"],
        suggestion: suggestion(registeredSkuForCombination("synergy-sw510-hdbaset", "receiver", { requirementText: "100 m long run" }), `RX-500 is limited to 35 m at 4K. The stated ${distance} m run needs a 100 m receiver such as RX-700 or SW-515-RX with SW-510-TX.`, "SW-510-TX"),
      });
    } else if (has70mReceiver && !has100mReceiver && distance !== null && distance > 70) {
      issues.push({
        id: "sw-510-distance-check",
        severity: "warning",
        category: "compatibility",
        message: `TX-H2X-HDBT supports 4K up to 70 m; the stated run is ${distance} m.`,
        skus: ["SW-510-TX", "TX-H2X-HDBT"],
        suggestion: suggestion(registeredSkuForCombination("synergy-sw510-hdbaset", "receiver", { requirementText: "100 m long run" }), `TX-H2X-HDBT is limited to 70 m at 4K. The stated ${distance} m run needs a 100 m receiver such as RX-700 or SW-515-RX with SW-510-TX.`, "SW-510-TX"),
      });
    }
  }

  if (has("TX-70-4K")) {
    const selectedReceiver = TX_70_4K_CHART_RECEIVER_OPTIONS.find((sku) => has(sku));
    if (!selectedReceiver) {
      issues.push({
        id: "tx-70-receiver-missing",
        severity: "blocker",
        category: "signal-path",
        message: "TX-70-4K is a 70 m HDBaseT transmitter with no documented receiver in the BOM. Add RX-70-4K at the display, or the chart-listed TX-H2X-HDBT card.",
        skus: ["TX-70-4K"],
        suggestion: suggestion("RX-70-4K", "TX-70-4K needs a display-end receiver. RX-70-4K is the recommended chart receiver for 70 m 4K; TX-H2X-HDBT is the chart-listed card alternative. Confirm PoH, IR and RS-232 pass-through direction.", "TX-70-4K"),
      });
    } else if (distance !== null && distance > 70) {
      issues.push({
        id: "tx-70-distance-check",
        severity: "warning",
        category: "signal-path",
        message: `TX-70-4K and ${selectedReceiver} support 4K up to 70 m; the stated run is ${distance} m.`,
        skus: ["TX-70-4K", selectedReceiver],
      });
    }
  }

  if (has("MX-0403-H3-MST") && needsRemoteDisplay) {
    const mx0403ReceiverOptions = skusForCombinationRole("mx-0403-h3-mst", "receiver");
    const matrixCoreOptions = skusForCombinationRole("mx-1007-hyb-matrix", "matrix");
    if (!mx0403ReceiverOptions.some((sku) => has(sku)) && !matrixCoreOptions.some((sku) => has(sku))) {
      const receiverSku = registeredSkuForCombination("mx-0403-h3-mst", "receiver");
      issues.push({
        id: "mx-0403-receiver-missing",
        severity: /hdbaset|hdbt/.test(lower) ? "blocker" : "warning",
        category: "signal-path",
        message: "MX-0403-H3-MST has a built-in HDBaseT 3.0 output for a remote display, but no receiver is in the BOM.",
        skus: ["MX-0403-H3-MST"],
        suggestion: suggestion(receiverSku, `MX-0403-H3-MST has a built-in HDBaseT 3.0 output for a remote display. Add ${receiverSku} at the far end and confirm cable grade, distance up to 100 m and USB needs.`, "MX-0403-H3-MST"),
      });
    }
  }

  if (has("APO-210-UC") && needsRemoteDisplay && !has("RX-500") && !has("RX-700") && !has("RX3-100")) {
    const receiverSku = registeredSkuForCombination("uc-apo-210", "receiver");
    issues.push({
      id: "apo-210-receiver-missing",
      severity: /hdbaset|hdbt/.test(lower) ? "blocker" : "warning",
      category: "signal-path",
      message: "APO-210-UC has an HDBaseT output for a distant display, but no HDBaseT receiver is in the BOM.",
      skus: ["APO-210-UC"],
      suggestion: suggestion(receiverSku, `APO-210-UC has an HDBaseT output. Add a compatible receiver such as ${receiverSku} at the distant display (35 m at 4K / 70 m at 1080p) and confirm compatibility and run length.`, "APO-210-UC"),
    });
  }

  // ── Apollo UC completeness ────────────────────────────────────────────────
  if (has("APO-210-UC") && needsCamera && !selections.some((selection) => /^CAM-/.test(selection.sku))) {
    const cameraSku = registeredSkuForCombination("uc-apo-210", "camera", {
      requirementText: /\b4k\b/.test(lower) ? "4k" : "",
    });
    issues.push({
      id: "apo-210-camera-missing",
      severity: "blocker",
      category: "uc-completeness",
      message: "APO-210-UC does not include a camera. Add a PTZ camera for the video-call requirement.",
      skus: ["APO-210-UC"],
      suggestion: suggestion(cameraSku, `APO-210-UC includes the speaker and microphones but no camera. Add ${cameraSku} for the room camera path and confirm the camera port, cable and mount.`, "APO-210-UC"),
    });
  }

  if (has("APO-210-UC") && has("APO-DG2")) {
    issues.push({
      id: "apo-210-dg2-check",
      severity: "warning",
      category: "compatibility",
      message: "Dongle compatibility varies across Apollo models. APO-210-UC catalogue copy lists a different Apollo dongle; APO-DG2 is documented for SW-640L-TX-W and APO-VX20-UC-V2. Confirm APO-DG2 support before quoting.",
      skus: ["APO-210-UC", "APO-DG2"],
    });
  }
  if (has("APO-VX20-UC") && has("APO-DG2")) {
    issues.push({
      id: "apo-vx20-nonv2-dg2-check",
      severity: "warning",
      category: "compatibility",
      message: "APO-VX20-UC (non-V2) is not the documented APO-DG2 host; APO-DG2 is documented for APO-VX20-UC-V2 and SW-640L-TX-W.",
      skus: ["APO-VX20-UC", "APO-DG2"],
    });
  }

  const skyMic = bySku.get("APO-SKY-MIC");
  if (skyMic && !has("COM-MIC-HUB")) {
    const micExtenderSku = registeredSkuForCombination("apollo-vx20-mics", "extender");
    if (!has(micExtenderSku)) {
      issues.push({
        id: "apollo-sky-mic-extender",
        severity: "warning",
        category: "audio",
        message: `APO-SKY-MIC is a ceiling companion mic that cascades through ${micExtenderSku}. Confirm extender quantity and Cat6 reach.`,
        skus: ["APO-SKY-MIC"],
        suggestion: suggestion(micExtenderSku, `APO-SKY-MIC ceiling mics cascade through ${micExtenderSku}. Add the Cat6 extender and confirm quantity and reach (up to five APO-SKY-MIC and 26 m total with APO-VX20-UC-V2).`, "APO-SKY-MIC"),
      });
    }
  }
  if (has("APO-COM-MIC") && !has("COM-MIC-HUB") && needsUsbExtension) {
    const micExtenderSku = registeredSkuForCombination("apollo-vx20-mics", "extender");
    if (!has(micExtenderSku)) {
      issues.push({
        id: "apollo-com-mic-extender",
        severity: "warning",
        category: "audio",
        message: `APO-COM-MIC can be extended over Cat6 with ${micExtenderSku} where the microphone is far from the host.`,
        skus: ["APO-COM-MIC"],
        suggestion: suggestion(micExtenderSku, `The requirement mentions extension or distance. ${micExtenderSku} connects the APO-COM-MIC companion microphone over Cat6; confirm extender quantity and reach.`, "APO-COM-MIC"),
      });
    }
  }

  // ── Control platform pairing ──────────────────────────────────────────────
  if (has("SYN-TP10-B")) {
    const synFlowController = registeredSkuForCombination("synergy-flow-control", "controller");
    if (!has(synFlowController)) {
      issues.push({
        id: "syn-flow-controller-missing",
        severity: "blocker",
        category: "control",
        message: `SYN-TP10-B is the Synergy Flow touchpad and requires ${synFlowController}.`,
        skus: ["SYN-TP10-B"],
        suggestion: suggestion(synFlowController, `SYN-TP10-B is the 10.1-inch touchpad for Synergy Control Flow. Add ${synFlowController}, the central controller it requires.`, "SYN-TP10-B"),
      });
    }
  }
  if (has("SYN-TP10-B") && has("SYN-TOUCH10-V3")) {
    issues.push({
      id: "syn-control-platform-check",
      severity: "warning",
      category: "compatibility",
      message: "SYN-TP10-B is a Synergy Flow touchpad (with SYN-CTL-FL10), while SYN-TOUCH10-V3 is a standalone touchpad IP controller. Confirm which control platform the room uses.",
      skus: ["SYN-TP10-B", "SYN-TOUCH10-V3"],
    });
  }

  return issues;
}
