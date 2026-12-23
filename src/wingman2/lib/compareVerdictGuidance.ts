import type {
  CompareDecisionInput,
  CompareDecisionOutcome,
  CompareDecisionResult,
  CompareRequirementAssessment,
} from "./competitorCompareDecision";

/** Confidence gates and tolerances used by the verdict classifier. */
export const COMPARE_VERDICT_THRESHOLDS = {
  goodMatch: 78,
  partialMatch: 55,
  goodMatchMaxVerifyItems: 3,
  partialMatchMaxGaps: 4,
} as const;

function clean(value: unknown): string {
  return String(value ?? "").trim();
}

const LEGACY_NEUTRAL_SCORE = 72;

/** Read a legacy Compare score; an absent or invalid score is neutral (72). */
export function legacyCompareScore(value: unknown): number {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) {
    return LEGACY_NEUTRAL_SCORE;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : LEGACY_NEUTRAL_SCORE;
}

/** Map the legacy heuristic score (~0-80) to the calibrated classifier's scale. */
export function legacyHeuristicBaseConfidence(score: number): number {
  const clamped = Math.max(0, Math.min(80, Number(score) || 0));
  return Math.round(55 + clamped * 0.4);
}

/**
 * Base confidence for a comparison with structured evidence on both sides.
 *
 * Necessary-requirement coverage sets the base (45 at no coverage, capped at
 * 98 at full coverage). The legacy keyword score keeps only a small capped influence:
 * marketing-word overlap must not drag a fully evidenced pair below the
 * verdict threshold or lift an unevidenced one above it. When a necessary
 * requirement fails, confidence is capped below the PARTIAL gate.
 */
export function calibratedBaseConfidence(
  input: CompareDecisionInput,
  necessaryCoverage: CompareDecisionResult["necessaryCoverage"],
  competitorTrusted: boolean,
  competitorFamilyRuleComplete: boolean,
): number {
  const competitorStructured = competitorTrusted || competitorFamilyRuleComplete;
  const wyrestormStructured = input.wyrestorm.sourceTier === "verified-profile"
    || input.wyrestorm.sourceTier === "official-structured";
  if (!competitorStructured || !wyrestormStructured || necessaryCoverage.total <= 0) {
    return legacyCompareScore(input.score);
  }

  const coverage = necessaryCoverage.confirmed / necessaryCoverage.total;
  // Full necessary coverage lands at the top of the scale; partial coverage
  // steps down proportionally so an unproven necessary point cannot be hidden
  // by a strong legacy keyword score.
  const evidenceBase = 45 + Math.round(coverage * 56);
  if (necessaryCoverage.failed > 0) return Math.min(evidenceBase, 40);
  const legacyAdjustment = Math.max(-6, Math.min(4, Math.round((legacyCompareScore(input.score) - LEGACY_NEUTRAL_SCORE) * 0.15)));
  return Math.max(5, Math.min(98, evidenceBase + legacyAdjustment));
}

export function buildRaiseVerdict(args: {
  outcome: CompareDecisionOutcome;
  blockers: string[];
  gaps: string[];
  verify: string[];
  requirements: CompareRequirementAssessment[];
  confidence: number;
  competitorTrusted: boolean;
  competitorFamilyRuleComplete: boolean;
  usableWyrestorm: boolean;
}): string[] {
  if (args.outcome === "GOOD MATCH") return [];
  const steps: string[] = [];
  const add = (value: string) => {
    const step = clean(value);
    if (step && !steps.some((existing) => existing.toLowerCase() === step.toLowerCase())) steps.push(step);
  };

  if (args.outcome === "NO MATCH") {
    args.blockers.slice(0, 3).forEach((blocker) => add(`Resolve this blocking difference: ${blocker}`));
    return steps.slice(0, 4);
  }

  if (!args.competitorTrusted) {
    add(args.competitorFamilyRuleComplete
      ? "Add a datasheet-verified competitor profile to allow a GOOD MATCH."
      : "Confirm the competitor product class, role, transport and datasheet facts.");
  }
  if (!args.usableWyrestorm) add("Complete and verify the WyreStorm technical profile for this candidate.");

  args.requirements
    .filter((item) => item.tier === "necessary" && item.status === "unknown")
    .slice(0, 2)
    .forEach((item) => add(`Confirm the ${item.label.toLowerCase()} requirement for both products.`));

  args.gaps.slice(0, 2).forEach((gap) => add(`Resolve or explain this difference: ${gap}`));

  const nonTierVerify = args.verify.filter((item) =>
    !/evidence tier|intelligence tier|intelligence readiness/i.test(item),
  );
  for (const item of nonTierVerify) {
    if (steps.length >= 4) break;
    add(/^confirm\b/i.test(item) ? item : `Confirm: ${item}`);
  }

  if (steps.length === 0) {
    add(args.confidence < COMPARE_VERDICT_THRESHOLDS.goodMatch
      ? "Close the remaining evidence checks to raise confidence to GOOD MATCH."
      : "Resolve the remaining differences before treating this as a like-for-like match.");
  }
  return steps.slice(0, 4);
}
