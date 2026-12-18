import type { LeadRankingExplanation } from "../lib/leadRankingExplanation";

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
  const matchedAnswers = explanation.matchedAnswers ?? (explanation.answersMatchCombination ? explanation.answers : []);
  const shownAnswers = explanation.raisedByCombination ? matchedAnswers : explanation.answers;
  const matchedTerms = explanation.matchedTerms ?? [];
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
        {explanation.raisedByCombination && explanation.combinationTitle ? (
          explanation.answersMatchCombination && shownAnswers.length ? (
            <>{answersPrefix}match the documented combination <strong className="font-bold">{explanation.combinationTitle}</strong>.</>
          ) : matchedTerms.length ? (
            <>The documented combination <strong className="font-bold">{explanation.combinationTitle}</strong> matched these requirement terms: {matchedTerms.join(", ")}.</>
          ) : (
            <>The documented combination <strong className="font-bold">{explanation.combinationTitle}</strong> raised this product.</>
          )
        ) : (
          <>{answersPrefix}{shownAnswers.length ? "match" : "The answers provided match"} this product’s evidence best.</>
        )}
      </p>
      {!explanation.raisedByCombination && explanation.evidence ? (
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
