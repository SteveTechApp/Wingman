import type { LeadRankingExplanation } from "../lib/leadRankingExplanation";
import { affirmativeRequirementLabels } from "../lib/solutionKeywordMatching";

export function WhyThisLeadCallout({
  explanation,
  testId,
  variant,
}: {
  explanation: LeadRankingExplanation;
  testId: string;
  variant: "finder" | "recommendation";
}) {
  const compact = variant === "recommendation";
  const answersLabel = compact ? "Room answers" : "Your answers";
  const answers = affirmativeRequirementLabels(explanation.answers ?? []);
  const matchedAnswers = affirmativeRequirementLabels(explanation.matchedAnswers ?? [])
    .filter((answer) => answers.some((entry) => entry.toLowerCase() === answer.toLowerCase()));
  const claimCombination = Boolean(
    explanation.raisedByCombination
    && explanation.answersMatchCombination
    && explanation.combinationTitle
    && matchedAnswers.length,
  );
  const shownAnswers = claimCombination ? matchedAnswers : answers;
  const answersPrefix = shownAnswers.length
    ? `${answersLabel} (${shownAnswers.join("; ")}) `
    : "";

  return (
    <aside
      className={compact
        ? "mt-3 grid gap-1 rounded-xl border border-cyan-400/25 bg-cyan-400/5 p-3 text-xs leading-5"
        : "grid gap-1 rounded-2xl border border-cyan-400/25 bg-cyan-400/5 p-4 text-sm"}
      aria-label={`Why this lead: ${explanation.sku}`}
      data-testid={testId}
    >
      <strong className={compact ? "text-sm" : undefined}>Why this lead</strong>
      <p className="wm-ui-copy m-0">
        {claimCombination && explanation.combinationTitle ? (
          <>{answersPrefix}match the documented combination <strong className="font-bold">{explanation.combinationTitle}</strong>.</>
        ) : shownAnswers.length ? (
          <>{answersPrefix}match this product’s evidence best.</>
        ) : explanation.evidence ? (
          <>This product has the closest matching product evidence.</>
        ) : (
          <>This product is the closest eligible match.</>
        )}
      </p>
      {explanation.evidence ? (
        <p className="wm-ui-copy m-0">
          <strong className="font-bold">Product evidence:</strong> {explanation.evidence}
        </p>
      ) : null}
      {explanation.next ? (
        <p className="wm-ui-copy m-0">
          <strong className="font-bold">Trade-off with {explanation.next.sku}:</strong> {explanation.next.tradeOff}
        </p>
      ) : null}
    </aside>
  );
}
