import { useEffect, useLayoutEffect, useRef } from "react";
import { evaluateDiscoveryDecisionIntegrity } from "../../lib/discoveryDecisionIntegrity";
import { derivedDiscoveryDisplayFeeds, discoveryDisplayFeedLabel, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import { getDiscoveryQuestionLabel, getFullDiscoveryOptions } from "./discoveryQuestions";
import { wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";

export type ReviewDiscoveryAnswer = (
  id: string,
  update: (previous: DiscoveryAnswers) => DiscoveryAnswers,
  afterApply?: () => void,
) => void;

const exactAnswers: Record<string, { label: string; questionId: string }> = {
  "source-count-exact": { label: "Exact source count", questionId: "sources" },
  "display-count-exact": { label: "Exact display count", questionId: "displays" },
  "camera-count-exact": { label: "Exact camera count", questionId: "uc-camera-count" },
  "microphone-feed-count-exact": { label: "Exact microphone feed count", questionId: "uc-microphone-count" },
};

export function discoveryAnswerChanges(
  previous: DiscoveryAnswers,
  next: DiscoveryAnswers,
  questions: DiscoveryQuestion[],
  changedId: string,
): { questionIds: string[]; advice: string[] } {
  const displayFeeds = derivedDiscoveryDisplayFeeds(next);
  const displayAdvice = displayFeeds && Number(previous["display-count-exact"]) > displayFeeds.max
    ? ` The selected screens account for ${discoveryDisplayFeedLabel(displayFeeds)} video feeds.`
    : ` The selected screens need at least ${minimumDiscoveryDisplayFeeds(next)} feeds.`;
  const affected = [...questions.map(question => question.id), ...Object.keys(exactAnswers)]
    .filter(id => id !== changedId && !(exactAnswers[id]?.questionId === changedId && next[id])
      && (changedId !== "source-device-workflows" || !["sources", "source-count-exact", "source-connection"].includes(id)))
    .flatMap(id => {
      const remaining = wmDiscoveryNormaliseAnswerList(next[id]);
      const removed = wmDiscoveryNormaliseAnswerList(previous[id]).filter(value => !remaining.includes(value));
      if (!removed.length) return [];
      const question = questions.find(item => item.id === id);
      const label = exactAnswers[id]?.label ?? question?.shortLabel ?? getDiscoveryQuestionLabel(id);
      const options = question?.options ?? getFullDiscoveryOptions(id);
      const names = removed.map(value => options.find(option => option.value === value)?.label ?? value);
      const advice = id === "displays" || id === "display-count-exact" ? displayAdvice : "";
      return [{ id: exactAnswers[id]?.questionId ?? id, advice: `${label} will need review. Previously selected ${names.join(", ")}.${advice}` }];
    });
  const previousConflicts = new Set(evaluateDiscoveryDecisionIntegrity([], previous).contradictions.map(issue => issue.title));
  const newConflicts = evaluateDiscoveryDecisionIntegrity([], next).contradictions.filter(issue =>
    !previousConflicts.has(issue.title) && issue.questionIds.includes(changedId));
  return {
    questionIds: [...new Set([...affected.map(item => item.id), ...newConflicts.flatMap(issue => issue.questionIds)])],
    advice: [...affected.map(item => item.advice), ...newConflicts.map(issue => `${issue.detail} ${issue.followUpQuestion}`)],
  };
}

export function DiscoveryAnswerReview({ advice, onKeep, onApply }: {
  advice: string[];
  onKeep: () => void;
  onApply: () => void;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);
  const reviewRef = useRef<HTMLElement>(null);
  // A replacement review reuses this panel instead of remounting it, so
  // autoFocus alone would leave the new advice unannounced to the keyboard.
  useLayoutEffect(() => {
    keepRef.current?.focus({ preventScroll: true });
  }, [advice]);
  useEffect(() => {
    const node = reviewRef.current;
    if (!node) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onKeep(); };
    node.addEventListener("keydown", onKeyDown);
    return () => node.removeEventListener("keydown", onKeyDown);
  }, [onKeep]);
  return (
    <section ref={reviewRef} role="alert" aria-labelledby="discovery-answer-review-title"
      className="wm-discovery-answer-review wm-ui-card">
      <h2 id="discovery-answer-review-title">This change affects earlier answers</h2>
      <ul>{advice.map(message => <li key={message}>{message}</li>)}</ul>
      <div className="wm-discovery-answer-review-actions">
        <button ref={keepRef} type="button" className="wm-ui-button wm-ui-button-secondary" onClick={onKeep}>Keep current answers</button>
        <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={onApply}>Apply change</button>
      </div>
    </section>
  );
}
