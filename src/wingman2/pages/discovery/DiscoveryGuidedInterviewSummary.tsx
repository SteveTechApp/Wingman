import type { Ref } from "react";
import { ArrowRight, CheckCheck, ListChecks, Sparkles } from "lucide-react";
import { CarriedRoomFacts } from "../../components/CarriedRoomFacts";
import { DiscoveryStrandedDefaultsNotice, type DiscoveryApplicationDrift } from "./DiscoveryStrandedDefaultsNotice";
import { hasFocusedAnswer } from "./DiscoveryInputQuestion";
import { getOptionLabel, type StrandedQuickStartDefault } from "./discoveryAnswerUtils";
import { translateInterviewQuestion, type InterviewLangId } from "./discoveryGuidedInterviewI18n";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";
import type { RoomDecision } from "../../lib/roomBrief";

type ConfirmedUpdater = (value: Record<string, boolean> | ((previous: Record<string, boolean>) => Record<string, boolean>)) => void;

export function SummaryPanel({
  questions,
  answers,
  notes,
  application,
  unansweredCount,
  confirmed = {},
  onConfirmedChange,
  onFinish,
  onReviewDrawings,
  onBack,
  onReview,
  onReviewOpen,
  openCount = 0,
  lowConfidenceAnswers = [],
  strandedQuickStart,
  applicationDrift,
  onOpenStrandedStep,
  onRemoveStranded,
  onRemoveDrift,
  onExit,
  interviewLang = "en",
  speechLang = "en-GB",
  roomDecision,
  headingRef,
}: {
  headingRef?: Ref<HTMLHeadingElement>;
  /** The room the captured answers decide, read back so the review shows it. */
  roomDecision?: RoomDecision;
  questions: DiscoveryQuestion[];
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  application: string;
  unansweredCount: number;
  confirmed?: Record<string, boolean>;
  onConfirmedChange?: ConfirmedUpdater;
  onFinish: () => void;
  onReviewDrawings?: () => void;
  onBack: () => void;
  onReview: () => void;
  /** Start a focused walk over the questions still marked "to be confirmed". */
  onReviewOpen?: () => void;
  openCount?: number;
  /** Captured answers the rep should re-verify — shown as a one-line summary. */
  lowConfidenceAnswers?: string[];
  /** Stranded quick-start defaults surfaced in the review trail. */
  strandedQuickStart?: ReadonlyArray<StrandedQuickStartDefault>;
  /** Post-seed application drift, shown beside the stranded defaults. */
  applicationDrift?: DiscoveryApplicationDrift | null;
  /** Guided-internal jump to the owning question of a stranded row. */
  onOpenStrandedStep?: (questionId: string) => void;
  /** Clear every untouched hidden default at once from the review trail. */
  onRemoveStranded?: () => void;
  /** Clear every untouched quick-start answer still following the old profile. */
  onRemoveDrift?: () => void;
  onExit: () => void;
  /** Capture language of the conversation — used to show the localized stem. */
  interviewLang?: InterviewLangId | string;
  speechLang?: string;
}) {
  // Bulk action: confirm every captured row in one click, then reopen any row
  // individually via its chip or the re-verify walk. Rows left unanswered stay
  // open — they are flagged for confirmation rather than assumed.
  const capturedIds = questions
    .filter((question) => hasFocusedAnswer(answers, question.id))
    .map((question) => question.id);
  const unconfirmedCapturedCount = capturedIds.filter(
    (id) => confirmed[id] !== true,
  ).length;

  return (
    <section className="wm-guided-panel wm-guided-summary">
      <div className="wm-guided-summary-head">
        <span className="wm-guided-summary-icon" aria-hidden="true">
          <Sparkles />
        </span>
        <div>
          <h2 ref={headingRef} tabIndex={-1}>Interview complete</h2>
          <p>Here is everything Wingman noted from the conversation.</p>
        </div>
      </div>

      {roomDecision && (
        <CarriedRoomFacts answers={answers} decision={roomDecision} />
      )}

      {unansweredCount > 0 && (
        <p className="wm-guided-warning">
          {unansweredCount} question{unansweredCount === 1 ? " was" : "s were"} left
          open — Wingman will flag these for confirmation rather than assume them.
        </p>
      )}
      {lowConfidenceAnswers && lowConfidenceAnswers.length > 0 && (
        <p className="wm-guided-warning">
          <CheckCheck aria-hidden="true" />{" "}
          {lowConfidenceAnswers.length} low-confidence answer
          {lowConfidenceAnswers.length === 1 ? " was" : "s were"} captured on
          partial matches — re-verify before generating recommendations:{" "}
          {lowConfidenceAnswers.join("; ")}.
        </p>
      )}

      <ul className="wm-guided-summary-list">
        {questions.map((question) => {
          const hasAnswer = hasFocusedAnswer(answers, question.id);
          const note = notes[question.id]?.trim() ?? "";
          const localized = translateInterviewQuestion(question, interviewLang);
          const localizedDiffers = localized.question !== question.question;
          return (
            <li key={question.id} className="wm-guided-summary-row">
              <div className="wm-guided-summary-row-head">
                <div>
                  <strong>{question.shortLabel}</strong>
                  <small>{question.question}</small>
                  {localizedDiffers && (
                    <p lang={speechLang} className="wm-guided-stem">
                      {localized.question}
                    </p>
                  )}
                </div>
                <span className="wm-guided-tags">
                  <span className={hasAnswer ? "wm-guided-tag is-captured" : "wm-guided-tag is-open"}>
                    {hasAnswer ? "Captured" : "Open"}
                  </span>
                  {onConfirmedChange && (
                    <button
                      type="button"
                      className="wm-guided-confirm"
                      aria-pressed={confirmed[question.id] === true}
                      onClick={() =>
                        onConfirmedChange((previous) => ({
                          ...previous,
                          [question.id]: previous[question.id] !== true,
                        }))
                      }
                    >
                      {confirmed[question.id] === true
                        ? "Confirmed with customer"
                        : "Confirm with customer"}
                    </button>
                  )}
                </span>
              </div>
              {hasAnswer && (
                <p className="wm-guided-summary-row-answer">
                  {getOptionLabel(question, answers[question.id], application)}
                </p>
              )}
              {note && <p className="wm-guided-summary-row-note">“{note}”</p>}
            </li>
          );
        })}
      </ul>

      {(strandedQuickStart && strandedQuickStart.length > 0) ||
      (applicationDrift && applicationDrift.items.length > 0) ? (
        <DiscoveryStrandedDefaultsNotice
          items={strandedQuickStart ?? []}
          applicationDrift={applicationDrift}
          onOpenStep={onOpenStrandedStep}
          onRemoveStranded={onRemoveStranded}
          onRemoveDrift={onRemoveDrift}
        />
      ) : null}

      <div className="wm-guided-summary-actions">
        {onReviewDrawings && <button type="button" onClick={onReviewDrawings} className="wm-ui-button wm-ui-button-secondary">Review drawings</button>}
        <button type="button" onClick={onFinish} className="wm-ui-button wm-ui-button-primary">
          Generate product recommendations
          <ArrowRight />
        </button>
        {onConfirmedChange && unconfirmedCapturedCount > 0 && (
          <button
            type="button"
            onClick={() =>
              onConfirmedChange((previous) => {
                const next = { ...previous };
                for (const id of capturedIds) next[id] = true;
                return next;
              })
            }
            className="wm-ui-button wm-ui-button-secondary"
          >
            <CheckCheck />
            Confirm all captured ({unconfirmedCapturedCount})
          </button>
        )}
        {openCount > 0 && onReviewOpen && (
          <button type="button" onClick={onReviewOpen} className="wm-ui-button wm-ui-button-secondary">
            <ListChecks />
            Re-verify {openCount} open question{openCount === 1 ? "" : "s"}
          </button>
        )}
        <button type="button" onClick={onReview} className="wm-ui-button wm-ui-button-secondary">
          <ListChecks />
          Review all questions
        </button>
        <button type="button" onClick={onBack} className="wm-guided-chip">
          Back to questions
        </button>
        <button type="button" onClick={onExit} className="wm-guided-chip">
          Exit to standard questions
        </button>
      </div>
    </section>
  );
}
