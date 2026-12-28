import { useId } from "react";
import type { DiscoveryReviewItem, DiscoveryReviewItemKind, DiscoveryReviewModel } from "./discoveryReviewModel";

export type OpenReviewQuestion = (questionId: string, questionIds?: string[]) => void;

function OpenQuestionButton({ item, onOpenQuestion }: {
  item: Pick<DiscoveryReviewItem, "title" | "questionIds" | "ownerQuestionId" | "ownerLabel">;
  onOpenQuestion?: OpenReviewQuestion;
}) {
  if (!item.ownerQuestionId || !onOpenQuestion) return null;
  const label = (item.ownerLabel ?? item.ownerQuestionId).toLowerCase();
  return (
    <button type="button" className="wm-guided-chip"
      aria-label={`Open ${label} for ${item.title}`}
      onClick={() => onOpenQuestion(item.ownerQuestionId!, item.questionIds)}>
      Open {label}
    </button>
  );
}

function ReviewList({ items, empty, onOpenQuestion }: {
  items: DiscoveryReviewItem[];
  empty: string;
  onOpenQuestion?: OpenReviewQuestion;
}) {
  if (!items.length) return <p className="wm-ui-copy">{empty}</p>;
  return (
    <ul className="wm-guided-summary-list">
      {items.map((item) => (
        <li key={item.id} className="wm-guided-summary-row" data-review-item-kind={item.kind} data-review-owner={item.ownerQuestionId}>
          <strong>{item.title}</strong>
          <p className="wm-ui-copy">{item.detail}</p>
          <OpenQuestionButton item={item} onOpenQuestion={onOpenQuestion} />
        </li>
      ))}
    </ul>
  );
}

type NextOwnerLink = {
  ownerQuestionId?: string;
  ownerLabel?: string;
  questionIds: string[];
  reasons: string[];
  sources: DiscoveryReviewItemKind[];
};

/**
 * Shared review and validation panel. Simplified, Guided and Expert render this
 * component from the same model so the four groups and their owning-question
 * links cannot differ between views. Next questions keeps one compact owner
 * link per question instead of repeating each open item as a second row.
 */
export function DiscoveryReviewValidation({ model, onOpenQuestion, tabIndex }: {
  model: DiscoveryReviewModel;
  onOpenQuestion?: OpenReviewQuestion;
  tabIndex?: number;
}) {
  const prefix = useId();
  const groups: Array<{ id: "missing-answers" | "contradictions" | "site-checks"; title: string; items: DiscoveryReviewItem[]; empty: string }> = [
    { id: "missing-answers", title: "Missing answers", items: model.missingAnswers, empty: "No missing answers." },
    { id: "contradictions", title: "Contradictions", items: model.contradictions, empty: "No contradictions." },
    { id: "site-checks", title: "Site checks", items: model.siteChecks, empty: "No site checks recorded." },
  ];
  const nextQuestionOwners: NextOwnerLink[] = [];
  const nextOwnerByKey = new Map<string, NextOwnerLink>();
  for (const next of model.nextQuestions) {
    const key = next.ownerQuestionId ?? `item:${next.id}`;
    let owner = nextOwnerByKey.get(key);
    if (!owner) {
      owner = { ownerQuestionId: next.ownerQuestionId, ownerLabel: next.ownerLabel, questionIds: [], reasons: [], sources: [] };
      nextOwnerByKey.set(key, owner);
      nextQuestionOwners.push(owner);
    }
    for (const questionId of next.questionIds ?? []) {
      if (!owner.questionIds.includes(questionId)) owner.questionIds.push(questionId);
    }
    if (next.ownerQuestionId && !owner.questionIds.includes(next.ownerQuestionId)) owner.questionIds.unshift(next.ownerQuestionId);
    if (!owner.reasons.includes(next.reason)) owner.reasons.push(next.reason);
    if (!owner.sources.includes(next.source)) owner.sources.push(next.source);
  }
  const nextOwnerLinks = nextQuestionOwners.filter((owner) => owner.ownerQuestionId && onOpenQuestion);
  return (
    <section className="wm-section-card" aria-label="Review and validation" data-testid="discovery-review-validation" tabIndex={tabIndex}>
      <h3 className="wm-discovery-card-title">Review and validation</h3>
      <p className="wm-ui-copy">The same open items appear in Simplified, Guided and Expert. Open one to edit the question that owns it.</p>
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={`${prefix}-${group.id}`} data-review-group={group.id}>
          <h4 id={`${prefix}-${group.id}`}>{group.title} ({group.items.length})</h4>
          <ReviewList items={group.items} empty={group.empty} onOpenQuestion={onOpenQuestion} />
        </section>
      ))}
      <section aria-labelledby={`${prefix}-next-questions`} data-review-group="next-questions">
        <h4 id={`${prefix}-next-questions`}>Next questions ({nextOwnerLinks.length || nextQuestionOwners.length})</h4>
        {nextOwnerLinks.length ? (
          <div className="wm-guided-tools">
            {nextOwnerLinks.map((owner) => {
              const label = (owner.ownerLabel ?? owner.ownerQuestionId ?? "").toLowerCase();
              const reason = owner.reasons.length === 1 ? owner.reasons[0] : `${owner.reasons.length} open items`;
              return (
                <button key={owner.ownerQuestionId} type="button" className="wm-guided-chip"
                  data-review-next-source={owner.sources.join(" ")} data-review-owner={owner.ownerQuestionId}
                  aria-label={`Answer ${label} for ${reason}`}
                  onClick={() => onOpenQuestion?.(owner.ownerQuestionId!, owner.questionIds)}>
                  Answer {label}
                </button>
              );
            })}
          </div>
        ) : nextQuestionOwners.length ? (
          <p className="wm-ui-copy">No linked questions to open.</p>
        ) : <p className="wm-ui-copy">No next questions.</p>}
      </section>
    </section>
  );
}
