import { ArrowRight, CheckCheck, ListChecks, Sparkles } from "lucide-react";
import { CarriedRoomFacts } from "../../components/CarriedRoomFacts";
import { DiscoveryStrandedDefaultsNotice, type DiscoveryApplicationDrift } from "./DiscoveryStrandedDefaultsNotice";
import { hasGuidedAnswer } from "./DiscoveryInputQuestion";
import { getOptionLabel, type StrandedQuickStartDefault } from "./discoveryAnswerUtils";
import { translateInterviewQuestion, type InterviewLangId } from "./discoveryGuidedInterviewI18n";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";
import type { RoomDecision } from "../../lib/roomBrief";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";
import { answerReviewFallbackProps } from "./useAnswerReviewFocus";
import { plainDiscoveryQuestion, plainQuestionShortLabel } from "./discoveryPlainLanguage";
import { buildDiscoveryReviewModel, type DiscoveryReviewModel } from "./discoveryReviewModel";
import { DiscoveryReviewValidation, type OpenReviewQuestion } from "./DiscoveryReviewValidation";

type ConfirmedUpdater = (value: Record<string, boolean> | ((previous: Record<string, boolean>) => Record<string, boolean>)) => void;

export function SummaryPanel({
  questions,
  answers,
  notes,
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
  roomGuide,
  reviewModel,
  onOpenReviewQuestion,
}: {
  /** The room the captured answers decide, read back so the review shows it. */
  roomDecision?: RoomDecision;
  roomGuide?: DiscoveryRoomGuide;
  /** Shared review model built once by the page for every Discovery view. */
  reviewModel?: DiscoveryReviewModel;
  /** Guided-internal jump to the owning question of a review item. */
  onOpenReviewQuestion?: OpenReviewQuestion;
  questions: DiscoveryQuestion[];
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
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
    .filter((question) => hasGuidedAnswer(answers, question.id))
    .map((question) => question.id);
  const unconfirmedCapturedCount = capturedIds.filter(
    (id) => confirmed[id] !== true,
  ).length;
  const sharedReview = reviewModel ?? buildDiscoveryReviewModel({ questions, answers, notes, roomDecision });

  return (
    <section className="wm-guided-panel wm-guided-summary">
      <div className="wm-guided-summary-head">
        <span className="wm-guided-summary-icon" aria-hidden="true">
          <Sparkles />
        </span>
        <div>
          <h2 {...answerReviewFallbackProps} tabIndex={-1}>Check your answers</h2>
          <p>Here is what Wingman has so far. You can edit any answer.</p>
        </div>
      </div>

      {roomDecision && (
        <CarriedRoomFacts answers={answers} decision={roomDecision} />
      )}

      {unansweredCount > 0 && (
        <p className="wm-guided-warning">
          {unansweredCount} question{unansweredCount === 1 ? " still needs" : "s still need"} an answer.
          Wingman marked {unansweredCount === 1 ? "it" : "them"} for you to confirm.
        </p>
      )}
      {lowConfidenceAnswers && lowConfidenceAnswers.length > 0 && (
        <p className="wm-guided-warning">
          <CheckCheck aria-hidden="true" />{" "}
          Wingman was not sure about {lowConfidenceAnswers.length} answer
          {lowConfidenceAnswers.length === 1 ? "" : "s"}. Check
          {lowConfidenceAnswers.length === 1 ? " it" : " them"} before you choose products:{" "}
          {lowConfidenceAnswers.join("; ")}.
        </p>
      )}

      <DiscoveryReviewValidation model={sharedReview} onOpenQuestion={onOpenReviewQuestion} />

      <ul className="wm-guided-summary-list">
        {questions.map((question) => {
          const hasAnswer = hasGuidedAnswer(answers, question.id);
          const note = notes[question.id]?.trim() ?? "";
          const plainQuestion = plainDiscoveryQuestion(question, roomGuide);
          const localized = translateInterviewQuestion(plainQuestion, interviewLang);
          const localizedDiffers = localized.question !== plainQuestion.question;
          return (
            <li key={question.id} className="wm-guided-summary-row">
              <div className="wm-guided-summary-row-head">
                <div>
                  <strong>{plainQuestionShortLabel(question)}</strong>
                  <small>{plainQuestion.question}</small>
                  {localizedDiffers && (
                    <p lang={speechLang} className="wm-guided-stem">
                      {localized.question}
                    </p>
                  )}
                </div>
                <span className="wm-guided-tags">
                  <span className={hasAnswer ? "wm-guided-tag is-captured" : "wm-guided-tag is-open"}>
                    {hasAnswer ? "Answered" : "Needs an answer"}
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
                        ? "Customer confirmed"
                        : "Mark as confirmed"}
                    </button>
                  )}
                </span>
              </div>
              {hasAnswer && (
                <p className="wm-guided-summary-row-answer">
                  {getOptionLabel(plainQuestion, answers[question.id])}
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
          See recommended products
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
            Confirm all answered ({unconfirmedCapturedCount})
          </button>
        )}
        {openCount > 0 && onReviewOpen && (
          <button type="button" onClick={onReviewOpen} className="wm-ui-button wm-ui-button-secondary">
            <ListChecks />
            Check {openCount} open question{openCount === 1 ? "" : "s"}
          </button>
        )}
        <button type="button" onClick={onReview} className="wm-ui-button wm-ui-button-secondary">
          <ListChecks />
          Check all questions
        </button>
        <button type="button" onClick={onBack} className="wm-guided-chip">
          Back to last question
        </button>
        <button type="button" onClick={onExit} className="wm-guided-chip">
          Back to room questions
        </button>
      </div>
    </section>
  );
}
