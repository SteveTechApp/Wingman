import {
  findApprovedCompetitorMatchDecision,
  isApprovedCompetitorDecision,
  type CompareDecisionType,
  type CompetitorMatchDecision,
  type CompetitorMatchDecisionLedger,
} from "./competitorMatchDecisionLedger";

export function resolveApprovedGovernedDecision(
  ledger: CompetitorMatchDecisionLedger,
  manufacturer: string,
  competitorSku: string,
): CompetitorMatchDecision | null {
  return findApprovedCompetitorMatchDecision(
    ledger,
    manufacturer,
    competitorSku,
  );
}

export function governedDecisionSuppressesCandidates(
  decision: CompetitorMatchDecision | null,
): boolean {
  return (
    isApprovedCompetitorDecision(decision) &&
    decision?.decisionType === "no-suitable-match"
  );
}

export function applyGovernedCandidateOrder<T>(
  candidates: readonly T[],
  decision: CompetitorMatchDecision | null,
  getSku: (candidate: T) => string,
): T[] {
  if (!decision || !isApprovedCompetitorDecision(decision)) return [...candidates];
  if (governedDecisionSuppressesCandidates(decision)) return [];

  const targetSku = String(decision.wyrestormSku ?? "")
    .trim()
    .toUpperCase();

  if (!targetSku) return [...candidates];

  const target = candidates.find(
    (candidate) => getSku(candidate).trim().toUpperCase() === targetSku,
  );

  if (!target) return [...candidates];

  return [
    target,
    ...candidates.filter(
      (candidate) => getSku(candidate).trim().toUpperCase() !== targetSku,
    ),
  ];
}

export function governedDecisionTypeBaseLabel(
  decisionType: CompareDecisionType,
): string {
  switch (decisionType) {
    case "confirmed-equivalent":
      return "Confirmed equivalent";
    case "closest-technical-match":
      return "Closest technical match";
    case "architecture-alternative":
      return "Architecture alternative";
    case "review-required":
      return "Technical review required";
    case "no-suitable-match":
      return "No suitable match";
  }
}

export function governedDecisionTypeLabel(
  decisionType: CompareDecisionType,
): string {
  switch (decisionType) {
    case "confirmed-equivalent":
      return "Confirmed equivalent";
    case "closest-technical-match":
      return "Approved closest technical match";
    case "architecture-alternative":
      return "Approved architecture alternative";
    case "review-required":
      return "Technical review required";
    case "no-suitable-match":
      return "Approved no suitable match";
  }
}

export function governedDecisionLabel(
  decision: CompetitorMatchDecision,
): string {
  if (isApprovedCompetitorDecision(decision)) {
    return governedDecisionTypeLabel(decision.decisionType);
  }
  const base = governedDecisionTypeBaseLabel(decision.decisionType);
  if (decision.decisionType === "confirmed-equivalent") {
    return "Equivalent pending admin confirmation";
  }
  if (decision.reviewStatus === "pending-review") {
    return decision.decisionType === "review-required"
      ? base
      : `${base} - pending review`;
  }
  if (decision.reviewStatus === "draft") return `${base} - draft`;
  if (decision.reviewStatus === "rejected") return `${base} - rejected`;
  return `${base} - not approved`;
}
