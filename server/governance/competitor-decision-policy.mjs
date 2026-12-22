/**
 * Shared approval-state rules for competitor match decisions.
 *
 * Only `approved` rows with a supported decision type are valid approvals. A
 * row that is both `approved` and `review-required` is invalid and must never
 * govern runtime matching, be served as approved, or survive a ledger merge or
 * write. Normalizing demotes it to pending review so an admin must review it.
 */

export function isApprovedDecision(decision) {
  return Boolean(
    decision &&
      decision.reviewStatus === "approved" &&
      decision.decisionType !== "review-required",
  );
}

export function isInvalidApprovedReviewRequired(decision) {
  return Boolean(
    decision &&
      decision.reviewStatus === "approved" &&
      decision.decisionType === "review-required",
  );
}

export function normalizeDecisionApproval(decision) {
  if (!isInvalidApprovedReviewRequired(decision)) return decision;
  return {
    ...decision,
    reviewStatus: "pending-review",
    reviewedAt: null,
  };
}

export function normalizeLedgerApprovals(ledger) {
  if (!ledger || !Array.isArray(ledger.decisions)) return ledger;
  let changed = false;
  const decisions = ledger.decisions.map((decision) => {
    const normalized = normalizeDecisionApproval(decision);
    if (normalized !== decision) changed = true;
    return normalized;
  });
  if (!changed) return ledger;
  return { ...ledger, decisions };
}
