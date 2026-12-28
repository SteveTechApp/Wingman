import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { DiscoveryGuidedNavigation } from "./DiscoveryGuidedNavigation";
import { DiscoveryGuidedTrail } from "./DiscoveryGuidedTrail";
import { SummaryPanel } from "./DiscoveryGuidedInterviewSummary";
export { DiscoveryGuidedInterviewEntry } from "./DiscoveryGuidedInterviewEntry";
import { discoveryScaleIsInferred } from "./discoveryMarketContext";
import { DiscoveryInputQuestion, hasFocusedAnswer } from "./DiscoveryInputQuestion";
import { minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import { CarriedRoomFacts, carriedRoomFactLabels } from "../../components/CarriedRoomFacts";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { DiscoveryRoomGuidePanel } from "./DiscoveryRoomGuidePanel";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";
import { answerReviewFallbackProps, focusAnswerReviewFallback } from "./useAnswerReviewFocus";
// DiscoveryGuidedInterview — the hands-free voice Q&A mode for Discovery.
//
// Instead of working through option buttons, the rep (or the customer, on a
// shared screen) is walked through the relevant questions one at a time:
//  1. Wingman reads the question aloud (SpeechSynthesis, optional).
//  2. The spoken answer is captured through the open microphone (SpeechRecognition).
//  3. The free-text transcript is interpreted back onto the governed option
//     values while the raw wording is kept as the note for the question.
//  4. The interview auto-advances, and at the end offers product selection.
//
// The interpretation logic lives in discoveryGuidedInterview.ts (unit-tested);
// this component only orchestrates the browser speech APIs and the UI.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Loader2, RotateCcw } from "lucide-react";
import type {
  DiscoveryAnswers,
  DiscoveryNotes,
  DiscoveryQuestion,
} from "./discoveryTypes";
import {
  getOptionLabel,
  getQuestionView,
  wmDiscoveryAnswerToText,
  wmDiscoveryIsMultiSelectStep,
  wmDiscoveryToggleMultiSelectAnswer,
  type StrandedQuickStartDefault,
} from "./discoveryAnswerUtils";
import type { DiscoveryApplicationDrift } from "./DiscoveryStrandedDefaultsNotice";
import {
  getDiscoverySpeechRecognition,
  type DiscoverySpeechRecognitionEventLike,
  type DiscoverySpeechRecognitionLike,
} from "./discoverySpeechRecognition";
import {
  isSpeechSynthesisSupported,
  matchSpokenAnswer,
  speakGuidedText,
  stopGuidedSpeech,
  type GuidedAnswerMatch,
} from "./discoveryGuidedInterviewLogic";
import { DISPLAY_ROLES_QUESTION } from "../../lib/discoveryDisplayRoles";
import { DiscoveryDisplayRoleQuantities } from "./DiscoveryDisplayRoleQuantities";
import { reconcileOperationalAnswer } from "./operationalDiscovery";
import { plainDiscoveryQuestion, plainSectionTitle } from "./discoveryPlainLanguage";
import {
  guidedVoicePreview,
  isInterviewLanguageLoaded,
  loadInterviewLanguage,
  normalizeInterviewLang,
  translateInterviewQuestion,
} from "./discoveryGuidedInterviewI18n";
import { getStoredWingmanCaptureLanguage } from "../../data/wingmanLanguage";
import { DiscoveryDefaultsConflictAlert } from "./DiscoveryDefaultsConflictAlert";
import { DiscoverySiteConditions } from "./DiscoverySiteConditions";
import { RoomDimensionsFields, roomDimensionsSummary } from "./RoomDimensionsFields";
import {
  DISCOVERY_SECTIONS,
  discoverySectionFor,
  discoverySectionTitle,
  type DiscoverySectionId,
} from "./discoverySections";

export type DiscoveryAnswersUpdater =
  | DiscoveryAnswers
  | ((previous: DiscoveryAnswers) => DiscoveryAnswers);
export type DiscoveryNotesUpdater =
  | DiscoveryNotes
  | ((previous: DiscoveryNotes) => DiscoveryNotes);

const exactCountField: Record<string, string> = {
  sources: "source-count-exact",
  displays: "display-count-exact",
  "uc-camera-count": "camera-count-exact",
  "uc-microphone-count": "microphone-feed-count-exact",
};

export type DiscoveryGuidedInterviewProps = {
  roomLayout?: React.ReactNode;
  roomGuide?: DiscoveryRoomGuide;
  questions: DiscoveryQuestion[];
  answers: DiscoveryAnswers;
  /**
   * The room decision saved with the brief. Its contradictions are kept beside
   * the ones the current answers derive, so an older capture's dropped answer
   * is not silently repaired by opening the guided summary.
   */
  savedRoomDecision?: RoomDecision;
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
};

function mergeNote(existing: string | undefined, next: string): string {
  const cleanNext = next.trim();
  if (!cleanNext) return existing?.trim() ?? "";
  return [existing?.trim(), cleanNext].filter(Boolean).join(" ");
}

export function DiscoveryGuidedInterview({
  roomLayout,
  roomGuide,
  questions,
  answers,
  savedRoomDecision,
  notes,
  onAnswersChange,
  onReviewAnswer,
  onNotesChange,
  confirmed = {},
  onConfirmedChange,
  onConfidenceChange,
  onExit,
  onComplete,
  onReviewDrawings,
  reviewPosition,
  onReviewPositionChange,
  initialReviewOpen = false,
  strandedQuickStart,
  applicationDrift,
  onOpenStrandedStep,
  onRemoveStranded,
  onRemoveDrift,
}: DiscoveryGuidedInterviewProps) {
  const [reviewMode, setReviewMode] = useState(() => {
    const firstOpen = questions.findIndex(
      (question) => !hasFocusedAnswer(answers, question.id),
    );
    // A fully-captured discovery opens in review mode so the rep re-walks
    // every question with answers pre-selected, instead of finishing instantly.
    return firstOpen === -1 && questions.length > 0;
  });
  // Focused review: re-walk only the questions still marked "to be confirmed",
  // so re-verification homes in on the open rows before sign-off.
  const [reviewOpenOnly, setReviewOpenOnly] = useState(() => Boolean(initialReviewOpen));
  // Questions still marked "to be confirmed" — the focused review walk target.
  const openQuestions = useMemo(
    () => questions.filter((question) => confirmed[question.id] !== true),
    [questions, confirmed],
  );
  // The walkable list: the whole conversation in review mode, or just the open
  // questions in focused re-verify mode. Falls back to the full list when
  // everything is already confirmed, so the walk never empties out.
  const focusedReview =
    reviewMode && reviewOpenOnly && openQuestions.length > 0;
  const skipScale = !reviewMode && discoveryScaleIsInferred(answers);
  const captureQuestions = useMemo(
    () => skipScale ? questions.filter(question => question.id !== "scale") : questions,
    [questions, skipScale],
  );
  const walkQuestions = focusedReview ? openQuestions : captureQuestions;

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
      (question) => !hasFocusedAnswer(answers, question.id),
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
    () => walkQuestions.findIndex((q) => !hasFocusedAnswer(answers, q.id)) > 0,
  );
  const [showSummary, setShowSummary] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [heard, setHeard] = useState("");
  const [match, setMatch] = useState<GuidedAnswerMatch | null>(null);
  // The rep starts voice input and spoken prompts explicitly.
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [trailOpen, setTrailOpen] = useState(false);
  const [micError, setMicError] = useState("");
  const [micSupported] = useState(() => Boolean(getDiscoverySpeechRecognition()));
  const [ttsSupported] = useState(() => isSpeechSynthesisSupported());
  const recogniserRef = useRef<DiscoverySpeechRecognitionLike | null>(null);
  const activeQuestionIdRef = useRef(walkQuestions[0]?.id ?? "");

  const speechLang = useMemo(
    () => getStoredWingmanCaptureLanguage().speechLang,
    [],
  );
  const interviewLang = useMemo(() => normalizeInterviewLang(speechLang), [speechLang]);
  // Per-session spoken-language override: the rep can switch the language the
  // question is read in (and answers interpreted) mid-call without changing the
  // stored profile capture language. null keeps the profile language.
  const [spokenLangOverride, setSpokenLangOverride] = useState<string | null>(null);
  const activeSpeechLang = spokenLangOverride ?? speechLang;
  const activeInterviewLang = normalizeInterviewLang(activeSpeechLang);
  // Non-English phrase/stem tables are lazy-loaded (see loadInterviewLanguage),
  // so the Discovery chunk only ships English by default. tablesVersion bumps
  // when the active language's tables land, re-rendering the localized stems.
  const [tablesVersion, setTablesVersion] = useState(0);
  // Local mirror of the capture confidence reported up via onConfidenceChange,
  // so the completion summary (which lives here) can list which captured
  // answers were low-confidence and drive a focused re-verify of exactly those.
  const [localConfidenceByStep, setLocalConfidenceByStep] = useState<
    Record<string, "high" | "matched" | "low">
  >({});

  useEffect(() => {
    // No work when English (always loaded) or when the language is already in
    // the registry — the sync lookups already return its tables, so re-renders
    // would be pointless (and, in tests, an unwrapped act() warning).
    if (
      activeInterviewLang === "en" ||
      isInterviewLanguageLoaded(activeInterviewLang)
    ) {
      return undefined;
    }
    let cancelled = false;
    loadInterviewLanguage(activeInterviewLang).then(() => {
      if (!cancelled) setTablesVersion((version) => version + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [activeInterviewLang]);

  const safeIndex = Math.min(Math.max(index, 0), Math.max(walkQuestions.length - 1, 0));
  const currentQuestion = walkQuestions[safeIndex];
  // Starting undefined makes the first question a transition into the walk,
  // so keyboard and screen-reader users begin at the reading rather than the
  // document body; later question changes use the same path.
  const previousQuestionId = useRef<string | undefined>(undefined);
  const previousShowSummary = useRef(showSummary);
  useEffect(() => {
    if (showSummary) {
      if (!previousShowSummary.current) focusAnswerReviewFallback();
    } else if (previousShowSummary.current || previousQuestionId.current !== currentQuestion?.id) {
      focusAnswerReviewFallback();
    }
    previousShowSummary.current = showSummary;
    previousQuestionId.current = currentQuestion?.id;
  }, [currentQuestion?.id, showSummary]);
  const application = wmDiscoveryAnswerToText(answers.opportunity);
  const currentView = useMemo(
    () => getQuestionView(plainDiscoveryQuestion(currentQuestion, roomGuide), application),
    [currentQuestion, application, roomGuide],
  );
  // The stem Wingman reads aloud: localised for the active spoken language
  // (profile capture language unless the rep overrides it mid-call), falling
  // back to the governed English text.
  const spokenText = useMemo(
    () => {
      // tablesVersion: re-derive the stem once the active language's tables load
      // so the read-aloud text flips from the English fallback to the capture
      // language (English is always loaded, so the memo is stable there).
      void tablesVersion;
      return translateInterviewQuestion(currentView, activeInterviewLang);
    },
    [currentView, activeInterviewLang, tablesVersion],
  );
  // True while a non-English capture language's tables are still being fetched
  // — the stem below is the English fallback until they land, so show a small
  // inline indicator rather than letting it read as final translated copy.
  const languageTablesPending =
    activeInterviewLang !== "en" &&
    !isInterviewLanguageLoaded(activeInterviewLang);

  const answeredCount = useMemo(
    () => captureQuestions.filter((question) => hasFocusedAnswer(answers, question.id)).length,
    [captureQuestions, answers],
  );
  const total = Math.max(captureQuestions.length, 1);
  const percent = Math.round((answeredCount / total) * 100);
  // One reading of the room for the whole walk: the capture names the room it is
  // capturing, and the review shows the facts the decision was read from.
  const derivedRoomDecision = useMemo(
    () => deriveDiscoveryRoomDecision(answers),
    [answers],
  );
  // A saved brief can carry a contradiction the current answers no longer
  // derive — an answer that was dropped before a later edit, for example. Read
  // the room from the current answers, but keep both audits: Recommendations
  // already prints the union, and the guided summary is the same sign-off view.
  // If the current answers derive no room, show no room reading at all: the
  // saved identity belongs to the saved answers, while the facts beside it are
  // read from the live ones.
  const roomDecision = useMemo(() => {
    if (!derivedRoomDecision) return undefined;
    if (!savedRoomDecision) return derivedRoomDecision;
    return mergeRoomDecisionContradictions(derivedRoomDecision, savedRoomDecision);
  }, [derivedRoomDecision, savedRoomDecision]);
  const roomReading = useMemo(
    () => (roomDecision ? carriedRoomFactLabels(answers, roomDecision) : []),
    [answers, roomDecision],
  );

  // Persist the review position whenever the walk moves, so leaving mid-review
  // and re-entering lands back on the same question instead of question one.
  // The focused re-verify walk is excluded: confirming a row removes it from
  // the open set, so the "first open question" start is already resumable.
  useEffect(() => {
    if (!reviewMode || reviewOpenOnly || !onReviewPositionChange) return;
    onReviewPositionChange(index);
  }, [index, reviewMode, reviewOpenOnly, onReviewPositionChange]);

  useEffect(() => {
    activeQuestionIdRef.current = currentQuestion?.id ?? "";
  }, [currentQuestion]);

  useEffect(() => {
    return () => {
      recogniserRef.current?.stop();
      stopGuidedSpeech();
    };
  }, []);

  const stopListening = useCallback(() => {
    recogniserRef.current?.stop();
    recogniserRef.current = null;
    setListening(false);
  }, []);

  const finalizeAnswer = useCallback((transcript: string) => {
    const clean = transcript.trim();
    if (!clean) return;
    const question = questions.find(
      (candidate) => candidate.id === activeQuestionIdRef.current,
    );
    if (!question) return;
    stopListening();
    setInterim("");
    setHeard(clean);
    setMatch(
      matchSpokenAnswer(getQuestionView(question, application), clean, activeInterviewLang),
    );
  }, [questions, application, activeInterviewLang, stopListening]);

  const beginListening = useCallback(() => {
    setMicError("");
    stopGuidedSpeech();
    if (recogniserRef.current) {
      stopListening();
      return;
    }
    const Recognition = getDiscoverySpeechRecognition();
    if (!Recognition) {
      setMicError("Voice capture is not supported in this browser. Type the answer or choose an option below.");
      return;
    }
    const recogniser = new Recognition();
    recogniser.continuous = true;
    recogniser.interimResults = true;
    recogniser.lang = activeSpeechLang;

    recogniser.onresult = (event: DiscoverySpeechRecognitionEventLike) => {
      let interimText = "";
      let finalText = "";
      for (let resultIndex = 0; resultIndex < event.results.length; resultIndex += 1) {
        const result = event.results[resultIndex];
        if (result.isFinal) {
          finalText += result[0].transcript;
        } else {
          interimText += result[0].transcript;
        }
      }
      setInterim(interimText.trim());
      if (finalText.trim()) {
        finalizeAnswer(finalText);
      }
    };

    recogniser.onerror = () => {
      setMicError("Microphone capture stopped. Check the browser microphone permission and try again.");
      setListening(false);
    };

    recogniser.onend = () => {
      setListening(false);
    };

    recogniserRef.current = recogniser;
    recogniser.start();
    setListening(true);
  }, [finalizeAnswer, activeSpeechLang, stopListening]);

  const speakCurrent = useCallback(() => {
    if (!currentView) return;
    stopGuidedSpeech();
    speakGuidedText(`${spokenText.question} ${spokenText.prompt}`, activeSpeechLang);
  }, [currentView, spokenText, activeSpeechLang]);

  // Voice preview — lets the rep hear the selected language's voice
  // before the interview reads the next question in it.
  const previewVoice = useCallback(() => {
    stopGuidedSpeech();
    speakGuidedText(guidedVoicePreview(activeInterviewLang), activeSpeechLang);
  }, [activeInterviewLang, activeSpeechLang]);

  useEffect(() => {
    // Wait for the active language's tables before reading aloud, so the rep
    // never hears the English fallback when the capture language is French,
    // Spanish or German. The 400ms delay also lets the lazy import land.
    if (autoSpeak && ttsSupported && !showSummary && isInterviewLanguageLoaded(activeInterviewLang)) {
      const timeout = window.setTimeout(() => {
        speakCurrent();
      }, 400);
      return () => window.clearTimeout(timeout);
    }
    return undefined;
  }, [autoSpeak, ttsSupported, showSummary, index, currentQuestion?.id, speakCurrent, activeInterviewLang, tablesVersion]);

  const advance = useCallback(() => {
    setHeard("");
    setMatch(null);
    setInterim("");
    setNextFrom({ id: currentQuestion?.id, index: safeIndex });
  }, [currentQuestion?.id, safeIndex]);

  useEffect(() => {
    if (!nextFrom) return;
    const anchor = walkQuestions.findIndex(question => question.id === nextFrom.id);
    const next = anchor >= 0 ? anchor + 1 : nextFrom.index;
    setNextFrom(undefined);
    if (next >= walkQuestions.length) {
      setShowSummary(true);
      stopGuidedSpeech();
    } else {
      setIndex(next);
    }
  }, [nextFrom, walkQuestions, setIndex]);

  const goBack = useCallback(() => {
    setHeard("");
    setMatch(null);
    setInterim("");
    setIndex(Math.max(0, safeIndex - 1));
  }, [safeIndex, setIndex]);

  const startReview = useCallback(() => {
    setReviewMode(true);
    setReviewOpenOnly(false);
    setShowSummary(false);
    setHeard("");
    setMatch(null);
    setInterim("");
    setCursor({ id: undefined, index: 0 });
  }, []);

  const startReviewOpen = useCallback(() => {
    setReviewMode(true);
    setReviewOpenOnly(true);
    setShowSummary(false);
    setHeard("");
    setMatch(null);
    setInterim("");
    setCursor({ id: undefined, index: 0 });
  }, []);

  const applyAnswer = useCallback(
    (
      values: string[],
      note: string,
      confidence?: "high" | "matched" | "low",
      score?: number,
      advanceAfter = false,
    ) => {
      const questionId = activeQuestionIdRef.current;
      const question = questions.find((candidate) => candidate.id === questionId);
      if (!question) return;

      const chosen = values.filter(value => question.options.some(option => option.value === value));
      const exclusive = chosen.find(value => question.exclusiveValues?.includes(value));
      const selected = exclusive ? [exclusive] : chosen;
      const update = (previous: DiscoveryAnswers) => {
        const updated = { ...previous };
        if (selected.length > 0) {
          updated[questionId] =
            wmDiscoveryIsMultiSelectStep(question) ? selected : selected[0];
        } else {
          delete updated[questionId];
        }
        return reconcileOperationalAnswer(previous, updated, question.id, true);
      };
      const afterApply = () => {
        if (note.trim()) onNotesChange(previous => ({ ...previous, [questionId]: mergeNote(previous[questionId], note) }));
        onConfirmedChange?.(previous => previous[questionId] ? { ...previous, [questionId]: false } : previous);
        if (confidence && values.length > 0) {
          onConfidenceChange?.(questionId, confidence, score);
          setLocalConfidenceByStep(previous => ({ ...previous, [questionId]: confidence }));
        }
        if (advanceAfter) advance();
      };

      if (onReviewAnswer) onReviewAnswer(questionId, update, afterApply);
      else {
        onAnswersChange(update);
        afterApply();
      }
    },
    [advance, onAnswersChange, onConfirmedChange, onConfidenceChange, onNotesChange, onReviewAnswer, questions],
  );

  const toggleConfirmed = useCallback((questionId: string) => {
    if (!onConfirmedChange) return;
    onConfirmedChange((previous) => ({
      ...previous,
      [questionId]: previous[questionId] !== true,
    }));
  }, [onConfirmedChange]);

  // Mirrors the capture chip's tier logic exactly (score >= 5 high, matched,
  // partial/none low) so the trail records the same confidence the rep saw.
  const confidenceForMatch = useCallback(
    (m: GuidedAnswerMatch): "high" | "matched" | "low" =>
      m.score >= 5 ? "high" : m.confidence === "matched" ? "matched" : "low",
    [],
  );

  const confirmHeardAnswer = useCallback(() => {
    if (!match) return;
    applyAnswer(match.values, heard, confidenceForMatch(match), match.score, true);
  }, [applyAnswer, confidenceForMatch, match, heard]);

  const selectOption = useCallback((value: string) => {
    const questionId = activeQuestionIdRef.current;
    const question = questions.find((candidate) => candidate.id === questionId);
    if (!question) return;
    const multi = wmDiscoveryIsMultiSelectStep(question);
    if (multi) {
      const next = wmDiscoveryToggleMultiSelectAnswer(question, answers[questionId], value);
      // A deliberately picked option is a high-confidence capture by definition
      // (score 10 — above the curated-phrase ceiling, clearly high).
      applyAnswer(next, "", "high", 10);
    } else {
      applyAnswer([value], "", "high", 10, true);
    }
  }, [answers, applyAnswer, questions]);

  const skipQuestion = useCallback(() => {
    setHeard("");
    setMatch(null);
    advance();
  }, [advance]);

  const exitInterview = useCallback(() => {
    stopListening();
    stopGuidedSpeech();
    onExit();
  }, [onExit, stopListening]);

  const finishInterview = useCallback(() => {
    stopListening();
    stopGuidedSpeech();
    onComplete();
  }, [onComplete, stopListening]);

  // "Open step" from the stranded-defaults notice inside the review trail:
  // jump the guided walk to the owning question when it is part of the current
  // walk (full or focused re-verify), so the rep lands directly on the hidden
  // default to re-choose. Questions outside the walk delegate to the page's
  // step opener (which handles mode escalation for Basic-only questions).
  const openStrandedQuestion = useCallback(
    (questionId: string) => {
      const walkIndex = walkQuestions.findIndex((question) => question.id === questionId);
      if (walkIndex >= 0) {
        setHeard("");
        setMatch(null);
        setInterim("");
        setIndex(walkIndex);
        setShowSummary(false);
        return;
      }
      onOpenStrandedStep?.(questionId);
    },
    [onOpenStrandedStep, setIndex, walkQuestions],
  );

  // Low-confidence captured answers — listed in the completion summary so the
  // rep can re-verify the guesses before generating recommendations. Only rows
  // with an actual governed answer count (a scuffed keyword-only hit is what
  // made them low in the first place).
  const lowConfidenceAnswers = useMemo(
    () =>
      questions
        .filter(
          (question) =>
            hasFocusedAnswer(answers, question.id) &&
            localConfidenceByStep[question.id] === "low",
        )
        .map((question) =>
          getOptionLabel(plainDiscoveryQuestion(question, roomGuide), answers[question.id], application),
        ),
    [questions, answers, localConfidenceByStep, application, roomGuide],
  );

  if (!currentQuestion) {
    return (
      <div className="wm-guided-empty">
        <p className="wm-guided-copy">No questions are open in this walk.</p>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={onExit}>
          Back to Discovery
        </button>
      </div>
    );
  }

  const isSourceQuestion = currentQuestion.id === "source-device-workflows";
  const isKvmQuestion = currentQuestion.id === "usb-kvm-operation";
  const manualOptions = isSourceQuestion || isKvmQuestion ? [] : currentView.options;
  const answeredThisQuestion = hasFocusedAnswer(answers, currentQuestion.id);

  // The walk is a room rather than a list. The section is the unit a rep
  // captures, so the card names the section it is in, how much of it is left,
  // and lets the rep move to the next section directly instead of stepping
  // through questions this room has no answer for — the sections are the same
  // list the expert view files its questions under.
  const activeSectionId = discoverySectionFor(currentQuestion);
  const seenSections = new Set<DiscoverySectionId>();
  const sectionsInWalk = walkQuestions.flatMap((question) => {
    const id = discoverySectionFor(question);
    if (seenSections.has(id)) return [];
    seenSections.add(id);
    const section = DISCOVERY_SECTIONS.find((section) => section.id === id);
    return section ? [section] : [];
  });
  const sectionQuestions = walkQuestions.filter(
    (question) => discoverySectionFor(question) === activeSectionId,
  );
  const sectionPosition =
    sectionQuestions.findIndex((question) => question.id === currentQuestion.id) + 1;
  const capturedInSection = (sectionId: DiscoverySectionId) =>
    walkQuestions.filter(
      (question) =>
        discoverySectionFor(question) === sectionId &&
        hasFocusedAnswer(answers, question.id),
    ).length;
  const questionsInSection = (sectionId: DiscoverySectionId) =>
    walkQuestions.filter((question) => discoverySectionFor(question) === sectionId).length;
  const jumpToSection = (sectionId: DiscoverySectionId) => {
    const target = walkQuestions.findIndex(
      (question) => discoverySectionFor(question) === sectionId,
    );
    if (target < 0) return;
    setHeard("");
    setMatch(null);
    setInterim("");
    setShowSummary(false);
    setIndex(target);
  };

  // In review mode the question card opens with a "currently captured" summary
  // so the rep sees what was already recorded for this question (governed
  // answer, customer wording, confirmed status) without hunting through the
  // options. The controls below stay live, so re-walking never resets anything
  // — it just shows and lets the rep change what was captured.
  const capturedLabel =
    reviewMode && hasFocusedAnswer(answers, currentQuestion.id)
      ? getOptionLabel(plainDiscoveryQuestion(currentQuestion, roomGuide), answers[currentQuestion.id], application)
      : "";
  const capturedNote = reviewMode ? (notes[currentQuestion.id]?.trim() ?? "") : "";
  const capturedConfirmed = confirmed[currentQuestion.id] === true;

  // The interpretation chip mirrors the capture chip's 3-tier confidence
  // exactly (same tiers, labels, colours and bar count), so the trust signal
  // the rep sees when an answer is interpreted is the same one that gets
  // recorded in the trail and shown in the conversation review.
  const matchTierStyle =
    match && match.values.length > 0
      ? confidenceForMatch(match) === "high"
        ? { label: "High confidence", tone: "high", bars: 3 }
        : confidenceForMatch(match) === "matched"
          ? { label: "Matched", tone: "matched", bars: 2 }
          : { label: "Low confidence — verify", tone: "low", bars: 1 }
      : null;

  return (
    <div className="wm-guided-interview" data-wingman-guided-interview="true">
      {roomGuide && <DiscoveryRoomGuidePanel guide={roomGuide} />}
      <section className="wm-guided-progress" aria-label="Interview progress">
        <div className="wm-guided-meter">
          <div className="wm-guided-meter-line">
            <span>{answeredCount} of {captureQuestions.length} questions answered</span>
            <b>{percent}%</b>
          </div>
          <div className="wm-guided-meter-track" aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
          </div>
        </div>

        {focusedReview ? (
          <p className="wm-guided-note is-warning">
            Checking {openQuestions.length} question{openQuestions.length === 1 ? "" : "s"} that still need{openQuestions.length === 1 ? "s" : ""} an answer — confirm with the customer before you finish.
          </p>
        ) : reviewMode ? (
          <p className="wm-guided-note">
            Reviewing your answers — every question is answered. Answers stay saved. Change anything before you finish.
          </p>
        ) : startedResumed ? (
          <p className="wm-guided-note">
            Resumed — continuing at the first open question. Earlier answers are saved.
          </p>
        ) : null}

        {/* The walk decides a room as it goes, and the rep should see which one
            they are capturing and what was read to decide it — a room carried
            from the quick method included. It is a reading of the answers, not
            a question: nothing here is an answer the survey owns, and the
            review and summary repeat it beside the facts it was read from. On
            the capture step the facts stay on one line so they cannot compete
            with the answer being captured; review gets the full panel. */}
        {roomDecision && !reviewMode && !showSummary && (
          <p className="wm-guided-note">
            The room from your answers: <strong>{roomDecision.roomType}</strong>
            {roomReading
              // The compact line names the room once; the full carried reading,
              // where both rooms are named, is on the review.
              .filter((fact) => fact.label !== "Room type" && fact.label !== "Carried room")
              .map((fact) => ` · ${fact.value}`)
              .join("")}
          </p>
        )}
      </section>

      {showSummary ? (
        <SummaryPanel
          questions={questions}
          answers={answers}
          notes={notes}
          application={application}
          unansweredCount={total - answeredCount}
          confirmed={confirmed}
          onConfirmedChange={onConfirmedChange}
          onFinish={finishInterview}
          onReviewDrawings={onReviewDrawings && (() => { stopListening(); onReviewDrawings(); })}
          onBack={() => {
            setShowSummary(false);
            setIndex(Math.max(walkQuestions.length - 1, 0));
          }}
          onReview={startReview}
          onReviewOpen={startReviewOpen}
          openCount={openQuestions.length}
          lowConfidenceAnswers={lowConfidenceAnswers}
          strandedQuickStart={strandedQuickStart}
          applicationDrift={applicationDrift}
          onOpenStrandedStep={openStrandedQuestion}
          onRemoveStranded={onRemoveStranded}
          onRemoveDrift={onRemoveDrift}
          onExit={onExit}
          interviewLang={activeInterviewLang}
          speechLang={activeSpeechLang}
          roomDecision={roomDecision}
          roomGuide={roomGuide}
        />
      ) : (
        <>
          {reviewMode && roomDecision && (
            <CarriedRoomFacts answers={answers} decision={roomDecision} />
          )}
          {reviewMode && sectionStops.length > 1 && (
            <section className="wm-guided-jumps" aria-label="Jump to section">
              <span className="wm-guided-jumps-label">Jump to section:</span>
                {sectionStops.map((stop) => {
                  const active = currentQuestion && discoverySectionFor(currentQuestion) === stop.id;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => {
                        setHeard("");
                        setMatch(null);
                        setInterim("");
                        setIndex(stop.firstIndex);
                      }}
                      className="wm-guided-jump"
                      aria-pressed={active}
                    >
                      {stop.label}
                    </button>
                  );
                })}
            </section>
          )}

          {sectionsInWalk.length > 1 && (
            <nav className="wm-guided-tools" aria-label="Room sections">
                {sectionsInWalk.map((section) => {
                  const isActive = section.id === activeSectionId;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      className={isActive ? "wm-guided-chip is-active" : "wm-guided-chip"}
                      aria-pressed={isActive}
                      data-guided-section={section.id}
                      onClick={() => jumpToSection(section.id)}
                    >
                      {plainSectionTitle(section.id, section.title)}
                      <span>{capturedInSection(section.id)}/{questionsInSection(section.id)}</span>
                    </button>
                  );
                })}
            </nav>
          )}
          {/* Current question */}
          <section
            className="wm-guided-question"
            data-guided-question-id={currentQuestion.id}
            data-guided-multiple={wmDiscoveryIsMultiSelectStep(currentQuestion)}
            data-guided-question={currentQuestion.id}
          >
            <div className="wm-guided-question-meta">
              <span className="wm-guided-section">
                {plainSectionTitle(activeSectionId, discoverySectionTitle(activeSectionId))} · {sectionPosition} of {sectionQuestions.length} in this section
              </span>
              <span className="wm-guided-step">
                {focusedReview
                  ? `Open question ${safeIndex + 1} of ${walkQuestions.length}`
                  : `Question ${safeIndex + 1} of ${walkQuestions.length}`}
              </span>
            </div>

            <h2 {...answerReviewFallbackProps} tabIndex={-1}>{currentView.question}</h2>
            <p className="wm-guided-prompt">{currentView.prompt}</p>
            {roomGuide?.questions[currentQuestion.id] && <p className="wm-ui-copy">{roomGuide.questions[currentQuestion.id]?.typical}</p>}
            {currentQuestion.id === "site-survey" && (
              <>
                <RoomDimensionsFields
                  idPrefix="focused-site"
                  answers={answers}
                  onChange={(updateRoomAnswers) => onAnswersChange((previous) => {
                    const next = updateRoomAnswers(previous);
                    const hasSiteDetails = Boolean(roomDimensionsSummary(next)) || Object.entries(next).some(([id, value]) => id.startsWith("site-") && id !== "site-survey" && Boolean(String(value).trim()));
                    return hasSiteDetails ? { ...next, "site-survey": "site-details-recorded" } : next;
                  })}
                />
                <label htmlFor="focused-site-room-occupancy">
                  Expected seating capacity
                  <input id="focused-site-room-occupancy" type="number" min="1" value={String(answers["room-occupancy"] || "")}
                    onChange={event => onAnswersChange(previous => ({ ...previous, "room-occupancy": event.target.value, "site-survey": "site-details-recorded" }))} />
                </label>
              <DiscoverySiteConditions
                compact
                singleField
                answers={answers}
                onChange={(updateSiteAnswers) => onAnswersChange((previous) => {
                  const next = updateSiteAnswers(previous);
                  const hasSiteDetails = Boolean(roomDimensionsSummary(next)) || Object.entries(next).some(([id, value]) => id.startsWith("site-") && id !== "site-survey" && Boolean(String(value).trim()));
                  if (hasSiteDetails) return { ...next, "site-survey": "site-details-recorded" };
                  if (previous["site-survey"] === "site-details-recorded") {
                    const cleaned = { ...next };
                    delete cleaned["site-survey"];
                    return cleaned;
                  }
                  return next;
                })}
              />
              </>
            )}
            {activeInterviewLang !== "en" && (
              <p lang={activeSpeechLang} className="wm-guided-stem">
                {spokenText.question}
                {languageTablesPending && (
                  <span className="wm-guided-stem-status" role="status" aria-label="Loading language tables">
                    <Loader2 aria-hidden="true" className="animate-spin" />
                    loading language tables…
                  </span>
                )}
              </p>
            )}

            {/* Currently captured — review mode summary for this question */}
            {capturedLabel && (
              <div className="wm-guided-state is-captured" data-guided-captured="true">
                <div className="wm-guided-state-head">
                  <p className="wm-guided-state-label">Your current answer</p>
                  <span className={capturedConfirmed ? "wm-guided-tag is-captured" : "wm-guided-tag is-open"}>
                    {capturedConfirmed
                      ? "Customer confirmed"
                      : "Needs confirmation"}
                  </span>
                </div>
                <p className="wm-guided-state-text">{capturedLabel}</p>
                {capturedNote && (
                  <p className="wm-guided-state-quote">“{capturedNote}”</p>
                )}
                <p className="wm-guided-state-hint">
                  You answered this earlier. Change it below if needed. No other
                  answers change.
                </p>
              </div>
            )}

            {micError && <p className="wm-guided-warning" role="status">{micError}</p>}

            {/* Live transcript while listening */}
            {listening && (
              <div className="wm-guided-live" aria-live="polite">
                <p className="wm-guided-live-label">
                  <span className="wm-guided-live-dot" aria-hidden="true" />
                  Listening… speak your answer
                </p>
                <p className="wm-guided-live-text">{interim || "…"}</p>
              </div>
            )}

            {/* Heard answer + interpretation */}
            {!listening && heard && (
              <div className="wm-guided-state" data-guided-heard="true">
                <p className="wm-guided-state-label">You said</p>
                <p className="wm-guided-state-text">“{heard}”</p>

                {match && match.values.length > 0 && matchTierStyle ? (
                  <>
                    <div className="wm-guided-state-head">
                      <span className={`wm-guided-match is-${matchTierStyle.tone}`}>
                        {matchTierStyle.label}
                      </span>
                      <span
                        className="wm-guided-bars"
                        role="img"
                        title={`Confidence ${matchTierStyle.bars} of 3`}
                        aria-label={`Confidence ${matchTierStyle.bars} of 3`}
                      >
                        {[1, 2, 3].map((bar) => (
                          <span
                            key={bar}
                            className={`wm-guided-bar${bar <= matchTierStyle.bars ? " is-on" : ""}${matchTierStyle.tone === "low" ? " is-low" : ""}`}
                          />
                        ))}
                      </span>
                    </div>
                    <ul className="wm-guided-heard-list">
                      <li>
                        <Check aria-hidden="true" />
                        {match.labels.join(", ")}
                      </li>
                    </ul>
                    <div className="wm-guided-tools">
                      <button
                        type="button"
                        onClick={confirmHeardAnswer}
                        className="wm-ui-button wm-ui-button-primary"
                      >
                        That's right
                        <ArrowRight />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHeard("");
                          setMatch(null);
                          window.setTimeout(beginListening, 120);
                        }}
                        className="wm-guided-chip"
                      >
                        <RotateCcw />
                        Try again
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="wm-guided-state-hint">
                      I didn't quite catch that. Try again, or choose from the options below.
                    </p>
                    <div className="wm-guided-tools">
                      <button
                        type="button"
                        onClick={() => applyAnswer([], heard, undefined, undefined, true)}
                        className="wm-guided-chip"
                      >
                        Keep as note only
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHeard("");
                          setMatch(null);
                          window.setTimeout(beginListening, 120);
                        }}
                        className="wm-guided-chip"
                      >
                        <RotateCcw />
                        Try again
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Quick-start defaults that the interview filters can strand an
                answer; surface them here instead of letting them silently
                contradict the captured answers. */}
            <DiscoveryDefaultsConflictAlert
              questionId={currentQuestion.id}
              visibleOptionValues={currentView.options.map((option) => option.value)}
              answer={answers[currentQuestion.id]}
            />

            {/* Manual options — always available as the fallback */}
            <div className="wm-guided-answer">
              {(isSourceQuestion || isKvmQuestion) && (
                <DiscoveryInputQuestion question={currentView} answers={answers} onAnswersChange={onAnswersChange} onReviewAnswer={onReviewAnswer}
                  onEdit={id => onConfirmedChange?.(previous => ({ ...previous, [id]: false }))}
                  onKvmSwitch={value => applyAnswer([value], "", "high", 10)} />
              )}
              {currentQuestion.id === "usb"
                ? <DiscoveryUsbOptions options={currentView.options} answer={answers.usb} onSelect={selectOption} />
                : !isKvmQuestion && manualOptions.length > 0 && <><p className="wm-guided-label">
                Choose what fits the room
                {wmDiscoveryIsMultiSelectStep(currentQuestion) ? " (pick all that apply)" : ""}
              </p>
              <div className="wm-room-wizard-options">
                {manualOptions.map((option) => {
                  const selected = Array.isArray(answers[currentQuestion.id])
                    ? (answers[currentQuestion.id] as string[]).includes(option.value)
                    : answers[currentQuestion.id] === option.value;
                  return (
                    <button
                      key={option.value}
                      data-guided-answer-value={option.value}
                      type="button"
                      onClick={() => selectOption(option.value)}
                      aria-pressed={selected}
                      className="wm-room-wizard-option"
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              </>}
              {currentQuestion.id === DISPLAY_ROLES_QUESTION && <DiscoveryDisplayRoleQuantities answers={answers}
                onChange={update => {
          const afterApply = () => onConfirmedChange?.(previous => ({ ...previous, [DISPLAY_ROLES_QUESTION]: false }));
          if (onReviewAnswer) onReviewAnswer(DISPLAY_ROLES_QUESTION, update, afterApply);
          else {
            onAnswersChange(update);
            afterApply();
          }
        }} />}
              {["sources", "displays", "uc-camera-count", "uc-microphone-count"].includes(currentQuestion.id) && (
                <label>
                  {currentQuestion.id === "uc-microphone-count" ? "Exact number of microphone feeds" : "Exact count if known"}
                  <input type="number" min={currentQuestion.id === "displays" ? minimumDiscoveryDisplayFeeds(answers) : 1} max="256"
                    value={String(answers[exactCountField[currentQuestion.id]] ?? "")}
                    onChange={event => {
                      const count = event.target.value;
                      onConfirmedChange?.(previous => previous[currentQuestion.id]
                        ? { ...previous, [currentQuestion.id]: false } : previous);
                      onAnswersChange(previous => ({ ...previous, [exactCountField[currentQuestion.id]]: count }));
                    }} />
                </label>
              )}
              {!isKvmQuestion && !isSourceQuestion && currentQuestion.capturePlaceholder && (
                <label>
                  Anything else to remember (optional)
                  <textarea value={notes[currentQuestion.id] ?? ""} placeholder={currentQuestion.capturePlaceholder}
                    onChange={event => {
                      const note = event.target.value;
                      onNotesChange(previous => ({ ...previous, [currentQuestion.id]: note }));
                    }} />
                </label>
              )}
              {currentQuestion.id === "locations-connections" && roomLayout}
              {/* Always a way out of a question. A question the rep cannot answer
                  at the table used to offer only "answer it", so the walk stalled
                  where a customer had no answer — the finish action was there and
                  unreachable. Skipping records nothing, which is what an open
                  question is, and the summary already counts what was left open. */}
              {!answeredThisQuestion && (
                <p className="wm-guided-state-hint">
                  No answer yet. Skip it and Wingman will mark it for you to confirm.
                </p>
              )}
              {safeIndex >= walkQuestions.length - 1 && (
                <p className="wm-guided-state-hint">
                  Last question. Next, check your answers.
                </p>
              )}
            </div>
          </section>

          <DiscoveryGuidedNavigation
            safeIndex={safeIndex}
            answeredThisQuestion={answeredThisQuestion}
            onBack={goBack}
            onSkip={skipQuestion}
            onExit={exitInterview}
            onAdvance={advance}
            ttsSupported={ttsSupported}
            onSpeak={speakCurrent}
            listening={listening}
            onToggleListening={beginListening}
            autoSpeak={autoSpeak}
            setAutoSpeak={setAutoSpeak}
            onPreviewVoice={previewVoice}
            activeSpeechLang={activeSpeechLang}
            activeInterviewLang={activeInterviewLang}
            interviewLang={interviewLang}
            setSpokenLangOverride={setSpokenLangOverride}
            micSupported={micSupported}
          />

          <DiscoveryGuidedTrail
            questions={questions}
            answers={answers}
            notes={notes}
            application={application}
            answeredCount={answeredCount}
            trailOpen={trailOpen}
            setTrailOpen={setTrailOpen}
            activeInterviewLang={activeInterviewLang}
            activeSpeechLang={activeSpeechLang}
            confirmed={confirmed}
            onConfirmedChange={onConfirmedChange}
            toggleConfirmed={toggleConfirmed}
            roomGuide={roomGuide}
          />
        </>
      )}
    </div>
  );
}

export default DiscoveryGuidedInterview;
