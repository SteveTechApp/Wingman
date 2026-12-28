import { hasGuidedAnswer } from "./DiscoveryInputQuestion";
import { discoveryScaleIsInferred } from "./discoveryMarketContext";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import { type DiscoveryReviewModel } from "./discoveryReviewModel";
import { resolveCapturePresentationQuestions, type DiscoveryRoomProfile } from "./discoveryQuestionResolver";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";
import { focusAnswerReviewFallback } from "./useAnswerReviewFocus";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";
import { type StrandedQuickStartDefault } from "./discoveryAnswerUtils";
import type { DiscoveryApplicationDrift } from "./DiscoveryStrandedDefaultsNotice";
import { plainSectionTitle } from "./discoveryPlainLanguage";
import { DISCOVERY_SECTIONS, discoverySectionFor, type DiscoverySectionId } from "./discoverySections";

export type DiscoveryAnswersUpdater =
  | DiscoveryAnswers
  | ((previous: DiscoveryAnswers) => DiscoveryAnswers);
export type DiscoveryNotesUpdater =
  | DiscoveryNotes
  | ((previous: DiscoveryNotes) => DiscoveryNotes);

export type DiscoveryGuidedInterviewProps = {
  roomLayout?: React.ReactNode;
  roomGuide?: DiscoveryRoomGuide;
  roomProfile?: DiscoveryRoomProfile;
  questions: DiscoveryQuestion[];
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  onAnswersChange: (value: DiscoveryAnswersUpdater) => void;
  onReviewAnswer?: ReviewDiscoveryAnswer;
  onNotesChange: (value: DiscoveryNotesUpdater) => void;
  /** stepId -> true when the rep verified the answer with the customer. */
  confirmed?: Record<string, boolean>;
  onConfirmedChange?: (value: Record<string, boolean> | ((previous: Record<string, boolean>) => Record<string, boolean>)) => void;
  /** Records the capture confidence for a step (high / matched / low) so the
   *  conversation trail can flag low-confidence rows for re-verification. */
  onConfidenceChange?: (
    questionId: string,
    confidence: "high" | "matched" | "low",
    score?: number,
  ) => void;
  onExit: () => void;
  onComplete: () => void;
  onReviewDrawings?: () => void;
  /** Persisted zero-based position of the last review walk, so re-entering review resumes there instead of question one. */
  reviewPosition?: number;
  /** Fired whenever the review walk moves to another question so the page can persist it. */
  onReviewPositionChange?: (index: number) => void;
  /** Start in focused review: walk only the questions still marked "to be confirmed". */
  initialReviewOpen?: boolean;
  /** Stranded quick-start defaults surfaced in the review trail so the rep can
   *  clear hidden pre-fills without leaving the completion summary. */
  strandedQuickStart?: ReadonlyArray<StrandedQuickStartDefault>;
  /** Post-seed application drift, shown beside the stranded defaults. */
  applicationDrift?: DiscoveryApplicationDrift | null;
  /** Fallback jump for stranded rows outside the guided walk (page-level). */
  onOpenStrandedStep?: (questionId: string) => void;
  /** Clear every untouched hidden default at once from the review trail. */
  onRemoveStranded?: () => void;
  /** Clear every untouched quick-start answer still following the old profile. */
  onRemoveDrift?: () => void;
  /** Shared review model built once by the page for every Discovery view. */
  reviewModel?: DiscoveryReviewModel;
};

export function useGuidedInterviewWalk({ questions, answers, confirmed = {}, initialReviewOpen, reviewPosition }: Pick<DiscoveryGuidedInterviewProps, "questions" | "answers" | "confirmed" | "initialReviewOpen" | "reviewPosition">) {
  // The capture walk's shown questions. A hidden inferred scale row is not part
  // of this list, so it cannot decide whether a completed room needs review.
  const visibleCaptureQuestions = useMemo(
    () => resolveCapturePresentationQuestions(questions, answers),
    [answers, questions],
  );
  const [reviewMode, setReviewMode] = useState(() => {
    const firstOpen = visibleCaptureQuestions.findIndex(
      (question) => !hasGuidedAnswer(answers, question.id),
    );
    // A fully-captured discovery opens in review mode so the rep re-walks
    // every question with answers pre-selected, instead of finishing instantly.
    return firstOpen === -1 && visibleCaptureQuestions.length > 0;
  });
  // Focused review: re-walk only the questions still marked "to be confirmed",
  // so re-verification homes in on the open rows before sign-off.
  const [reviewOpenOnly, setReviewOpenOnly] = useState(() => Boolean(initialReviewOpen));
  const captureQuestions = useMemo(
    () => resolveCapturePresentationQuestions(questions, answers, { showInferredScale: reviewMode }),
    [answers, questions, reviewMode],
  );
  // Questions still marked "to be confirmed" — the focused review walk target.
  // Count only the questions the walk shows, and use the review-mode
  // presentation so a row shown in review can still be confirmed there.
  const openQuestions = useMemo(
    () => captureQuestions.filter((question) => confirmed[question.id] !== true),
    [captureQuestions, confirmed],
  );
  // The walkable list: the whole conversation in review mode, or just the open
  // questions in focused re-verify mode. Falls back to the full list when
  // everything is already confirmed, so the walk never empties out.
  const focusedReview =
    reviewMode && reviewOpenOnly && openQuestions.length > 0;
  const walkQuestions = focusedReview ? openQuestions : captureQuestions;
  const captureWalkComplete = visibleCaptureQuestions.length > 0
    && visibleCaptureQuestions.every((question) => hasGuidedAnswer(answers, question.id));
  // Inference can arrive after the walk mounts (for example when the page
  // fills an inferred scale row for a saved draft). Once it hides that row and
  // every shown question is answered, the completed room must move to review.
  useEffect(() => {
    if (!reviewMode && discoveryScaleIsInferred(answers) && captureWalkComplete) setReviewMode(true);
  }, [answers, captureWalkComplete, reviewMode]);

  // Section jump targets use the same section order and question filing as the
  // expert workspace. In focused re-verify mode, a fully-confirmed section
  // drops out because its first question is no longer in the walk.
  const sectionStops = useMemo(() => {
    const seen = new Set<DiscoverySectionId>();
    return walkQuestions.flatMap((question, firstIndex) => {
      const id = discoverySectionFor(question);
      if (seen.has(id)) return [];
      seen.add(id);
      const section = DISCOVERY_SECTIONS.find((item) => item.id === id);
      return section ? [{ id, label: plainSectionTitle(id, section.title), firstIndex }] : [];
    });
  }, [walkQuestions]);

  // Start at the first open question so re-entering a partial discovery
  // resumes where the rep left off instead of re-asking answered questions.
  // Review mode resumes at the persisted review position (or question one on
  // a fresh walk), so leaving mid-review returns to the same question. The
  // focused re-verify walk always starts at the first to-be-confirmed question
  // — confirming a row drops it out, so the first open question is naturally
  // where a half-finished walk continues.
  const [initialIndex] = useState(() => {
    if (reviewMode && reviewOpenOnly) return 0;
    if (reviewMode) {
      const stored = Number.isFinite(reviewPosition) ? (reviewPosition ?? 0) : 0;
      return Math.min(Math.max(Math.floor(stored), 0), Math.max(questions.length - 1, 0));
    }
    const firstOpen = walkQuestions.findIndex(
      (question) => !hasGuidedAnswer(answers, question.id),
    );
    return firstOpen === -1 ? 0 : Math.max(firstOpen, 0);
  });
  const [cursor, setCursor] = useState<{ id?: string; index: number }>(() => ({ id: walkQuestions[initialIndex]?.id, index: initialIndex }));
  const [nextFrom, setNextFrom] = useState<typeof cursor>();
  const cursorIndex = walkQuestions.findIndex(question => question.id === cursor.id);
  const index = cursorIndex >= 0 ? cursorIndex : cursor.index;
  const setIndex = useCallback((next: number) => {
    setCursor({ id: walkQuestions[next]?.id, index: next });
  }, [walkQuestions]);
  const [startedResumed] = useState(
    () => walkQuestions.findIndex((q) => !hasGuidedAnswer(answers, q.id)) > 0,
  );
  const [showSummary, setShowSummary] = useState(false);
  const safeIndex = Math.min(Math.max(index, 0), Math.max(walkQuestions.length - 1, 0));
  const currentQuestion = walkQuestions[safeIndex];
  // Starting undefined makes the first question a transition into the walk,
  // so keyboard and screen-reader users begin at the reading rather than the
  // document body; later question changes use the same path.
  const previousQuestionId = useRef<string | undefined>(undefined);
  const previousShowSummary = useRef(showSummary);
  useEffect(() => {
    const initialQuestion = previousQuestionId.current === undefined;
    if (showSummary) {
      if (!previousShowSummary.current) {
        focusAnswerReviewFallback();
        document.querySelector(".wm-guided-summary")?.scrollIntoView?.({ block: "start", behavior: "auto" });
      }
    } else if (previousShowSummary.current || previousQuestionId.current !== currentQuestion?.id) {
      focusAnswerReviewFallback();
      // A fully answered walk opens in review, with the carried room and review
      // panels above the current question. Bring the focused question into view
      // so keyboard and screen-reader users do not land below the fold.
      if (initialQuestion && reviewMode) {
        document.querySelector("[data-guided-question-id]")?.scrollIntoView?.({ block: "start", behavior: "auto" });
      }
    }
    previousShowSummary.current = showSummary;
    previousQuestionId.current = currentQuestion?.id;
  }, [currentQuestion?.id, showSummary, reviewMode]);
  return {
    reviewMode, setReviewMode, reviewOpenOnly, setReviewOpenOnly, captureQuestions, openQuestions,
    focusedReview, walkQuestions, sectionStops, setCursor, nextFrom, setNextFrom, index, setIndex,
    startedResumed, showSummary, setShowSummary, safeIndex, currentQuestion,
  };
}
