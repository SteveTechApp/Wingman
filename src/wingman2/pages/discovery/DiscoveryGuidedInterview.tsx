import { useGuidedInterviewWalk, type DiscoveryGuidedInterviewProps } from "./useGuidedInterviewWalk";
export type { DiscoveryGuidedInterviewProps, DiscoveryAnswersUpdater, DiscoveryNotesUpdater } from "./useGuidedInterviewWalk";
import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { DiscoveryGuidedNavigation } from "./DiscoveryGuidedNavigation";
import { DiscoveryGuidedTrail } from "./DiscoveryGuidedTrail";
import { SummaryPanel } from "./DiscoveryGuidedInterviewSummary";
export { DiscoveryGuidedInterviewEntry } from "./DiscoveryGuidedInterviewEntry";
import { applyDiscoverySourceRows, DiscoveryInputQuestion, hasGuidedAnswer } from "./DiscoveryInputQuestion";

import { discoverySourceQuantity, listedDiscoverySourceTypes } from "../../lib/discoverySourceCount";
import { DISCOVERY_SOURCE_INPUT_MAX, readDiscoverySourceInputs, roomAvOutputTypes } from "../../lib/discoverySourceInputs";
import { minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";

import { CARRIED_ROOM_FACT_MISSING, CarriedRoomFacts, carriedRoomFactLabels } from "../../components/CarriedRoomFacts";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { buildDiscoveryReviewModel, countDiscoveryReviewItems } from "./discoveryReviewModel";
import { buildDiscoveryRoomProfile } from "./discoveryQuestionResolver";
import { presentDiscoveryOptions } from "./discoveryOptionPresentation";
import { DiscoveryOptionList } from "./DiscoveryOptionList";
import { DiscoveryReviewValidation } from "./DiscoveryReviewValidation";
import { DiscoveryRoomGuidePanel } from "./DiscoveryRoomGuidePanel";

import { answerReviewFallbackProps } from "./useAnswerReviewFocus";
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
import type { DiscoveryAnswers } from "./discoveryTypes";
import { getOptionLabel, wmDiscoveryAnswerToText, wmDiscoveryIsMultiSelectStep, wmDiscoveryNormaliseAnswerList, wmDiscoveryToggleMultiSelectAnswer } from "./discoveryAnswerUtils";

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
import { plainDiscoveryOption, plainDiscoveryQuestion, plainSectionTitle } from "./discoveryPlainLanguage";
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
import { RoomDimensionsFields } from "./RoomDimensionsFields";
import { hasDiscoverySiteDetails, reconcileDiscoverySiteSurveyStatus, updateDiscoveryRoomSize, updateDiscoverySiteDetails } from "./discoverySiteSurveyRules";
import {
  DISCOVERY_SECTIONS,
  discoverySectionFor,
  discoverySectionTitle,
  type DiscoverySectionId,
} from "./discoverySections";

const exactCountField: Record<string, string> = {
  sources: "source-count-exact",
  displays: "display-count-exact",
  "uc-camera-count": "camera-count-exact",
  "uc-microphone-count": "microphone-feed-count-exact",
};

function mergeNote(existing: string | undefined, next: string): string {
  const cleanNext = next.trim();
  if (!cleanNext) return existing?.trim() ?? "";
  return [existing?.trim(), cleanNext].filter(Boolean).join(" ");
}

export function DiscoveryGuidedInterview({
  roomLayout,
  roomGuide,
  roomProfile,
  questions,
  answers,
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
  reviewModel: providedReviewModel,
}: DiscoveryGuidedInterviewProps) {
  const {
    reviewMode, setReviewMode, reviewOpenOnly, setReviewOpenOnly, captureQuestions, openQuestions,
    focusedReview, walkQuestions, sectionStops, setCursor, nextFrom, setNextFrom, index, setIndex,
    startedResumed, showSummary, setShowSummary, safeIndex, currentQuestion,
  } = useGuidedInterviewWalk({ questions, answers, confirmed, initialReviewOpen, reviewPosition });
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [heard, setHeard] = useState("");
  const [match, setMatch] = useState<GuidedAnswerMatch | null>(null);
  // The rep starts voice input and spoken prompts explicitly.
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [trailOpen, setTrailOpen] = useState(false);
  const [sourceRowsOpen, setSourceRowsOpen] = useState(false);
  const [micError, setMicError] = useState("");
  const [micSupported] = useState(() => Boolean(getDiscoverySpeechRecognition()));
  const [ttsSupported] = useState(() => isSpeechSynthesisSupported());
  const recogniserRef = useRef<DiscoverySpeechRecognitionLike | null>(null);
  const activeQuestionIdRef = useRef(walkQuestions[0]?.id ?? "");
  const questionSectionRef = useRef<HTMLElement>(null);
  const carriedFactsPanelRef = useRef<HTMLDivElement>(null);
  const reviewChecksPanelRef = useRef<HTMLDivElement>(null);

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

  const currentView = useMemo(
    () => plainDiscoveryQuestion(currentQuestion, roomGuide),
    [currentQuestion, roomGuide],
  );
  const activeRoomProfile = useMemo(
    () => roomProfile ?? buildDiscoveryRoomProfile(answers, { application: wmDiscoveryAnswerToText(answers.opportunity) }),
    [answers, roomProfile],
  );
  const optionPresentation = useMemo(
    () => currentQuestion ? presentDiscoveryOptions(currentQuestion, activeRoomProfile, answers, roomGuide) : undefined,
    [activeRoomProfile, answers, currentQuestion, roomGuide],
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
    () => captureQuestions.filter((question) => hasGuidedAnswer(answers, question.id)).length,
    [captureQuestions, answers],
  );
  const total = Math.max(captureQuestions.length, 1);
  const percent = Math.round((answeredCount / total) * 100);
  // One reading of the room for the whole walk: the capture names the room it is
  // capturing, and the review shows the facts the decision was read from.
  const roomDecision = useMemo(
    () => providedReviewModel?.roomDecision ?? deriveDiscoveryRoomDecision(answers),
    [providedReviewModel?.roomDecision, answers],
  );
  const roomReading = useMemo(
    () => (roomDecision ? carriedRoomFactLabels(answers, roomDecision) : []),
    [answers, roomDecision],
  );
  const reviewModel = useMemo(
    () => providedReviewModel ?? buildDiscoveryReviewModel({ questions, answers, notes, roomDecision }),
    [providedReviewModel, questions, answers, notes, roomDecision],
  );
  const reviewIssueCount = countDiscoveryReviewItems(reviewModel);

  const showReviewPanel = useCallback((panel: "facts" | "review") => {
    const target = panel === "facts"
      ? carriedFactsPanelRef.current?.querySelector<HTMLElement>(".wm-carried-room-facts")
      : reviewChecksPanelRef.current?.querySelector<HTMLElement>('[data-testid="discovery-review-validation"]');
    if (!target) return;
    target.scrollIntoView?.({ block: "start", behavior: "auto" });
    target.focus({ preventScroll: true });
  }, []);

  const showCurrentQuestion = useCallback(() => {
    const questionSection = questionSectionRef.current;
    if (!questionSection) return;
    questionSection.scrollIntoView?.({ block: "start", behavior: "auto" });
    questionSection.querySelector<HTMLElement>("#guided-question-title")?.focus({ preventScroll: true });
  }, []);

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
      matchSpokenAnswer(question, clean, activeInterviewLang),
    );
  }, [questions, activeInterviewLang, stopListening]);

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
  }, [setNextFrom, currentQuestion?.id, safeIndex]);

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
  }, [setNextFrom, setShowSummary, nextFrom, walkQuestions, setIndex]);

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
  }, [setCursor, setReviewMode, setReviewOpenOnly, setShowSummary]);

  const startReviewOpen = useCallback(() => {
    setReviewMode(true);
    setReviewOpenOnly(true);
    setShowSummary(false);
    setHeard("");
    setMatch(null);
    setInterim("");
    setCursor({ id: undefined, index: 0 });
  }, [setCursor, setReviewMode, setReviewOpenOnly, setShowSummary]);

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
        const withSelection = (base: DiscoveryAnswers) => {
          const updated = { ...base };
          if (selected.length > 0) {
            updated[questionId] =
              wmDiscoveryIsMultiSelectStep(question) ? selected : selected[0];
          } else {
            delete updated[questionId];
          }
          return updated;
        };
        if (question.id === "scale") {
          return updateDiscoveryRoomSize(
            previous,
            current => reconcileOperationalAnswer(current, withSelection(current), question.id, true),
          );
        }
        return reconcileDiscoverySiteSurveyStatus(
          reconcileOperationalAnswer(previous, withSelection(previous), question.id, true),
        );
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

  const applySiteUpdate = useCallback((update: (previous: DiscoveryAnswers) => DiscoveryAnswers) => {
    const questionId = "site-survey";
    const afterApply = () => onConfirmedChange?.(previous => previous[questionId] ? { ...previous, [questionId]: false } : previous);
    if (onReviewAnswer) onReviewAnswer(questionId, update, afterApply);
    else {
      onAnswersChange(update);
      afterApply();
    }
  }, [onAnswersChange, onConfirmedChange, onReviewAnswer]);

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
    (questionId: string, questionIds: string[] = [questionId]) => {
      const candidates = [questionId, ...questionIds.filter((id) => id !== questionId)];
      for (const candidate of candidates) {
        const walkIndex = walkQuestions.findIndex((question) => question.id === candidate);
        if (walkIndex >= 0) {
          setHeard("");
          setMatch(null);
          setInterim("");
          setIndex(walkIndex);
          setShowSummary(false);
          return;
        }
        const fullIndex = questions.findIndex((question) => question.id === candidate);
        if (fullIndex >= 0) {
          setHeard("");
          setMatch(null);
          setInterim("");
          setReviewOpenOnly(false);
          setCursor({ id: candidate, index: fullIndex });
          setShowSummary(false);
          return;
        }
      }
      onOpenStrandedStep?.(questionId);
    },
    [setCursor, setReviewOpenOnly, setShowSummary, onOpenStrandedStep, questions, setIndex, walkQuestions],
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
            hasGuidedAnswer(answers, question.id) &&
            localConfidenceByStep[question.id] === "low",
        )
        .map((question) =>
          getOptionLabel(plainDiscoveryQuestion(question, roomGuide), answers[question.id]),
        ),
    [questions, answers, localConfidenceByStep, roomGuide],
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
  const storedAnswer = answers[currentQuestion.id];
  const selectedAnswerValues = wmDiscoveryNormaliseAnswerList(storedAnswer);
  const recordedSourceRows = isSourceQuestion
    ? readDiscoverySourceInputs(answers["physical-source-inputs"]).filter(row => row.type || row.name.trim())
    : [];
  const showSourceRows = isSourceQuestion && (sourceRowsOpen || recordedSourceRows.length > 0);
  const sourceTypes = isSourceQuestion ? listedDiscoverySourceTypes(answers) : [];
  const outgoingSourceValues = isSourceQuestion
    ? currentView.options.filter(option => roomAvOutputTypes.has(option.value) && selectedAnswerValues.includes(option.value)).map(option => option.value)
    : [];
  const rowsToRecord = isSourceQuestion && !showSourceRows
    ? [...sourceTypes, ...outgoingSourceValues].map(type => ({
        type,
        label: plainDiscoveryOption(currentQuestion, currentView.options.find(option => option.value === type) ?? { value: type, label: type }, roomGuide).label,
        count: roomAvOutputTypes.has(type) ? 1 : discoverySourceQuantity(answers, type),
      }))
    : [];
  const canRecordRows = rowsToRecord.reduce((sum, item) => sum + item.count, 0) <= DISCOVERY_SOURCE_INPUT_MAX;
  const showSharedOptions = !isKvmQuestion && currentQuestion.id !== "usb" && !showSourceRows
    && Boolean(optionPresentation && (optionPresentation.primary.length > 0 || optionPresentation.disclosures.length > 0));
  const answeredThisQuestion = hasGuidedAnswer(answers, currentQuestion.id);

  function openSourceRows() {
    if (!canRecordRows) return;
    setSourceRowsOpen(true);
    if (!rowsToRecord.length) return;
    const rows = rowsToRecord.flatMap(({ type, label, count }) => Array.from({ length: count }, (_, index) => ({
      id: crypto.randomUUID(), type, name: count === 1 ? label : `${label} ${index + 1}`,
      position: "unknown", connector: "unknown",
    })));
    const questionId = "source-device-workflows";
    const update = (previous: DiscoveryAnswers) => applyDiscoverySourceRows(previous, rows);
    const afterApply = () => onConfirmedChange?.(previous => previous[questionId] ? { ...previous, [questionId]: false } : previous);
    if (onReviewAnswer) onReviewAnswer(questionId, update, afterApply);
    else {
      onAnswersChange(update);
      afterApply();
    }
  }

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
        hasGuidedAnswer(answers, question.id),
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
    reviewMode && hasGuidedAnswer(answers, currentQuestion.id)
      ? getOptionLabel(plainDiscoveryQuestion(currentQuestion, roomGuide), answers[currentQuestion.id])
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
              // The compact line names the room once and leaves out facts the
              // brief does not hold; the full carried reading, with its explicit
              // "Not in this brief" values, is on the review.
              .filter((fact) => fact.label !== "Room type" && fact.label !== "Carried room" && fact.value !== CARRIED_ROOM_FACT_MISSING)
              .map((fact) => ` · ${fact.value}`)
              .join("")}
          </p>
        )}
      </section>

      {showSummary ? (
        <SummaryPanel
          questions={captureQuestions}
          answers={answers}
          notes={notes}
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
          reviewModel={reviewModel}
          onOpenReviewQuestion={openStrandedQuestion}
        />
      ) : (
        <>
          {reviewMode && roomDecision && (
            <div ref={carriedFactsPanelRef} className="wm-guided-review-panel">
              <CarriedRoomFacts answers={answers} decision={roomDecision} tabIndex={-1} />
            </div>
          )}
          {reviewMode && (
            <div ref={reviewChecksPanelRef} className="wm-guided-review-panel">
              <DiscoveryReviewValidation model={reviewModel} onOpenQuestion={openStrandedQuestion} tabIndex={-1} />
            </div>
          )}
          {reviewMode && (
            <div className="wm-guided-tools">
              <button type="button" className="wm-guided-chip" onClick={showCurrentQuestion}>
                Back to current question
              </button>
            </div>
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
            ref={questionSectionRef}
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

            <h2 id="guided-question-title" {...answerReviewFallbackProps} tabIndex={-1}>{currentView.question}</h2>
            <p className="wm-guided-prompt">{currentView.prompt}</p>
            {roomGuide?.questions[currentQuestion.id] && <p className="wm-ui-copy">{roomGuide.questions[currentQuestion.id]?.typical}</p>}
            {reviewMode && (
              <div className="wm-guided-jumps wm-guided-review-shortcuts" role="group"
                aria-label="Review panel shortcuts" data-guided-review-shortcuts="true">
                <p className="wm-guided-review-summary">
                  {roomDecision && <><span>Carried room: <strong>{roomDecision.roomType}</strong>.</span>{" "}</>}
                  <span>Review checks: <strong>{reviewIssueCount === 0 ? "none open" : `${reviewIssueCount} open item${reviewIssueCount === 1 ? "" : "s"}`}</strong>.</span>
                </p>
                <div className="wm-guided-tools">
                  {roomDecision && (
                    <button type="button" className="wm-guided-chip" onClick={() => showReviewPanel("facts")}>
                      Carried room facts
                    </button>
                  )}
                  <button type="button" className="wm-guided-chip" onClick={() => showReviewPanel("review")}>
                    Review checks
                  </button>
                </div>
              </div>
            )}
            {currentQuestion.id === "site-survey" && (
              <>
                <RoomDimensionsFields
                  idPrefix="focused-site"
                  answers={answers}
                  onChange={applySiteUpdate}
                />
                <label htmlFor="focused-site-room-occupancy">
                  Expected seating capacity
                  <input id="focused-site-room-occupancy" type="number" min="1" value={String(answers["room-occupancy"] || "")}
                    onChange={event => applySiteUpdate(previous => updateDiscoverySiteDetails(previous, current => ({ ...current, "room-occupancy": event.target.value })))} />
                </label>
              <DiscoverySiteConditions
                compact
                singleField
                answers={answers}
                onChange={applySiteUpdate}
                roomProfile={roomProfile}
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
              {(isKvmQuestion || (isSourceQuestion && showSourceRows)) && (
                <DiscoveryInputQuestion question={currentView} answers={answers} onAnswersChange={onAnswersChange} onReviewAnswer={onReviewAnswer}
                  onEdit={id => onConfirmedChange?.(previous => ({ ...previous, [id]: false }))}
                  onKvmSwitch={isKvmQuestion ? value => applyAnswer([value], "", "high", 10) : undefined} />
              )}
              {currentQuestion.id === "usb"
                ? <DiscoveryUsbOptions options={currentView.options} answer={answers.usb} onSelect={selectOption}
                  typical={optionPresentation?.typicalValues} typicalUses={roomGuide?.questions.usb?.options} />
                : null}
              {showSharedOptions && optionPresentation && <><p className="wm-guided-label">
                Choose what fits the room
                {wmDiscoveryIsMultiSelectStep(currentQuestion) ? " (pick all that apply)" : ""}
              </p>
              <DiscoveryOptionList
                idPrefix="guided"
                questionId={currentQuestion.id}
                presentation={optionPresentation}
                selected={selectedAnswerValues}
                onSelect={selectOption}
                labelledBy="guided-question-title"
                guidedAnswerValue
                formatOption={option => plainDiscoveryOption(currentQuestion, option, roomGuide)}
                isOptionDisabled={option => currentQuestion.id === "site-survey"
                  && option.value === "site-details-recorded"
                  && !hasDiscoverySiteDetails(answers, activeRoomProfile)}
              />
              </>}
              {isSourceQuestion && !showSourceRows && canRecordRows && (
                <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={openSourceRows}>
                  List each device and where it sits
                </button>
              )}
              {isSourceQuestion && !showSourceRows && !canRecordRows && (
                <p className="wm-ui-copy">
                  The individual device list can hold up to {DISCOVERY_SOURCE_INPUT_MAX} devices and feeds. Adjust the quantities to record them individually.
                </p>
              )}
              {isSourceQuestion && showSourceRows && !recordedSourceRows.length && (
                <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setSourceRowsOpen(false)}>
                  Go back to simple choices
                </button>
              )}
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
            questions={captureQuestions}
            answers={answers}
            notes={notes}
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
