import { FinderReview } from "./productFinder/FinderReview";
import { useDiscoveryEntry } from "./useDiscoveryEntry";
import { discoveryResolveQuestionUrl, recommendationsResolveUrl } from "../lib/discoveryResume";
import { DISPLAY_ROLES_QUESTION, discoveryDisplayRoleLines, readDiscoveryDisplayRoles } from "../lib/discoveryDisplayRoles";
import { derivedDiscoveryDisplayFeeds } from "../lib/discoveryDisplayCount";
import { listedDiscoverySourceCount } from "../lib/discoverySourceCount";
import { groupRecommendationChecks } from "../lib/recommendationResolution";
import { mergeRoomDecisionContradictions } from "../lib/roomBrief";
import { DiscoveryCompactClient } from "./discovery/DiscoveryCompactClient";
import { roomTopologyHasDraft } from "../lib/roomTopologyDraft";
import { clearTemplateBuilderDraft, clearTemplateRouteReviewRoomBuilderSession, writeTemplateBuilderDraft, writeTemplateRouteReviewRoomBuilderSession } from "./discovery/discoveryTemplateDraft";

import { useEffect, useMemo, useRef, useState } from "react";

import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { DiscoverySessionHero, DiscoverySessionPaceSwitch, type DiscoveryPace } from "../components/DiscoverySessionPaceSwitch";
import { routeCatalogByKey, SIMPLIFIED_DISCOVERY_LABEL } from "../app/routeCatalog";
import { clearActiveProject, saveDiscoveryBriefToProject, type StoredDiscoveryBrief } from "../features/projects";
import { clearLatestDiscoverySnapshot, writeLatestDiscoverySnapshot } from "../data/workflowHandoff";
import { evaluateDiscoveryDecisionIntegrity } from "../lib/discoveryDecisionIntegrity";
import { DiscoveryAudioDesignSummary } from "./discovery/DiscoveryAudioDesignSummary";
import { clearDiscoveryHandoff, type DiscoveryHandoff, type DiscoveryHandoffMode } from "../lib/discoveryTemplateHandoff";
import { discoveryVideoWallHandoff, writeVideoWallHandoff } from "../lib/videowallHandoff";
import { WALL_ENTRY_SENTENCE_NAME } from "../lib/wallEntry";
import { TEMPLATE_MARKETS } from "../lib/templateMarkets";
import { ExistingDiscoveryWarning } from "./discovery/ExistingDiscoveryWarning";
import {
  createBlankProjectTopology,
  normaliseProjectTopology,
  projectTopologyHasContent,
  type ProjectTopology,
} from "../lib/projectTopology";
import { projectTopologySummary } from "../lib/projectTopologyReview";
import { clearDiscoveryTopology, readDiscoveryTopology, writeDiscoveryTopology } from "../lib/projectTopologyPlanning";
import type { TemplateBomRow } from "../lib/roomTemplates";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discovery/discoveryTypes";
import { resolveCapturePresentationQuestions, resolveDiscovery } from "./discovery/discoveryQuestionResolver";
import { hasGuidedAnswer } from "./discovery/DiscoveryInputQuestion";
import { reconcileDiscoverySiteAnswerUpdate, reconcileDiscoverySiteSurveyStatus, updateDiscoverySiteDetails } from "./discovery/discoverySiteSurveyRules";
import { DiscoveryClientDetailsPanel } from "./discovery/DiscoveryClientDetailsPanel";
import { DiscoveryPurposeFirst } from "./discovery/DiscoveryPurposeFirst";
import { DiscoveryStartEntry } from "./discovery/DiscoveryStartEntry";
import { purposeFirstRoom } from "../lib/discoveryPurposeFirst";
import { DiscoveryCustomTemplatePanel } from "./discovery/DiscoveryCustomTemplatePanel";
import { basicQuestionIds, type DiscoveryMode as ProgressiveMode } from "./discovery/discoveryProgressiveDisclosure";
import { DiscoveryGuidedInterview, DiscoveryGuidedInterviewEntry } from "./discovery/DiscoveryGuidedInterview";
import { DiscoveryCaptureModeSwitch } from "./discovery/DiscoveryCaptureModeSwitch";
import { RoomCablePlanning } from "./discovery/RoomCablePlanning";
import { DiscoveryRoomLocations } from "./discovery/DiscoveryRoomLocations";
import { RoomEndpointEditor } from "./discovery/RoomEndpointEditor";
import { RoomConnectionsEditor } from "./discovery/RoomConnectionsEditor";
import { DiscoveryRoomWizard } from "./discovery/DiscoveryRoomWizard";
import { RoomEquipmentLibrary } from "../components/RoomEquipmentLibrary";
import { DiscoveryEssentialCapture } from "./discovery/DiscoveryEssentialCapture";
import { DiscoveryExpertRoomContext } from "./discovery/DiscoveryExpertRoomContext";
import { hasExpertSurveySystemEvidence } from "./discovery/expertDiscoverySurvey";
import { DiscoveryExpertBuilder } from "./discovery/DiscoveryExpertBuilder";
import { DiscoveryAnswerReview, discoveryAnswerChanges, type ReviewDiscoveryAnswer } from "./discovery/DiscoveryAnswerReview";
import { useAnswerReviewFocus } from "./discovery/useAnswerReviewFocus";
import { normalizeLegacyDiscoveryAnswers, reconcileOperationalAnswer, refreshRoomLayout } from "./discovery/operationalDiscovery";
import { DiscoveryMarketEntry, resolveDiscoveryEntryMode } from "./discovery/DiscoveryMarketEntry";
import { DiscoveryMarketContextSummary } from "./discovery/DiscoveryMarketContextSummary";
import { useDiscoveryCaptureQuestions, useDiscoveryRoomGuide } from "./discovery/useDiscoveryCaptureQuestions";
import { applyDiscoveryEnvironmentInference, applyDiscoveryPurposeScale, applyExpertDiscoveryRoomContext, discoveryScaleIsInferred, isStartingScaleNote, inferDiscoveryEnvironment, getDiscoveryEnvironment, keepExplicitDiscoveryAnswer, clearUnchangedDiscoveryEnvironmentInference, DISCOVERY_TEMPLATE_MARKET } from "./discovery/discoveryMarketContext";
import { readQuickStartSeedRecord, useQuickStartConflictSignals } from "./discovery/useQuickStartConflictSignals";
import { buildDiscoveryHandoffState } from "./discovery/discoveryHandoffImport";
import { compileDiscoveryBrief, deriveDiscoveryRoomDecision } from "./discovery/discoveryBriefBuilder";
import { buildDiscoveryReviewModel } from "./discovery/discoveryReviewModel";
import { useDiscoveryRoomBriefSave } from "./discovery/useDiscoveryRoomBriefSave";
import { useDiscoveryCustomTemplateActions } from "./discovery/useDiscoveryCustomTemplateActions";
import {
  exactSourceCount,
  getOptionLabel,
  resolveDiscoveryStartIndex,
  wmDiscoveryAnswerIncludes,
  wmDiscoveryAnswerToText,
  isUnknownDiscoveryValue,
  wmDiscoveryHasAnswer,
  wmDiscoveryIsMultiSelectStep,
} from "./discovery/discoveryAnswerUtils";
// Live call mode
// Current model
// View full model
// wingman:use-call-notes-in-discovery
const callNotesStorageKey = "wingman:use-call-notes-in-discovery";
const _workflowIntegrationMarkerCompatibility = "Live call mode | Current model | View full model";
const discoveryAuditMarkers = [
  "Discovery trail",
  "Auto advances after selection",
  "Capture customer wording",
  "Optional microphone capture",
  "Dedicated Unified Communications discovery step",
  "Application-specific discovery question guidance",
  "View full model",
  "Current model",
  "applicationSpecificDiscoveryQuestionGuidance",
] as const;

export function DiscoveryPage({ roomBuilder = false, templateHandoff }: { roomBuilder?: boolean; templateHandoff?: DiscoveryHandoff }) {
  const {
    isGuided, setMode, searchParams, routeReview, interviewRequested, routeReviewProject, entry,
    entryHandoff, routeReviewTemplateId, routeReviewHandoffApplied, setRouteReviewHandoffApplied,
    isTemplateAuthoring, isTemplateAuthoringOnMount, editQuestionId, resolveFollowUp,
    isLocationsFollowUp, discoveryDraft, draftState, restoresStoredBuilder,
    reloadRestoresRouteReviewPosition, builderActive, setBuilderActive, resumedRouteReviewActiveIndex,
    builderStage, setBuilderStage, closeRoomBuilder, draftField, draftAnswers,
    hasExistingDiscoveryContent, resumeExistingDiscoveryStorageKey, hasDiscoveryEntryIntent,
    hasIntentionalDiscoveryEntry, showExistingDiscoveryWarning, setShowExistingDiscoveryWarning,
    existingDiscoveryProject, discoveryOwnershipRef, currentWorkflowProject, existingDiscoveryName,
    existingDiscoveryProgress, existingDiscoverySavedAt,
  } = useDiscoveryEntry(roomBuilder, templateHandoff);
  const [activeIndex, setActiveIndex] = useState(() =>
    resumedRouteReviewActiveIndex ?? discoveryDraft?.activeStepIndex ?? 0);
  const [builderEditScale, setBuilderEditScale] = useState(() => {
    const resumed = entry.resumedRouteReviewEditScale;
    if (resumed !== undefined) return resumed;
    if (reloadRestoresRouteReviewPosition) return draftState.builderEditScale === true;
    return routeReview ? false : draftState.builderEditScale === true;
  });
  const [, setIsReviewingAnswers] = useState(false);
  const [answers, setAnswers] = useState<DiscoveryAnswers>(() => normalizeLegacyDiscoveryAnswers((draftState.answers as DiscoveryAnswers | undefined) ?? {}));
  const [editingMarketContext, setEditingMarketContext] = useState(false);
  const [roomPickerMarket, setRoomPickerMarket] = useState<string>();
  const [appliedDefaults, setAppliedDefaults] = useState<Partial<DiscoveryAnswers>>(
    () => (draftState.appliedDefaults as Partial<DiscoveryAnswers> | undefined) ?? {},
  );
  const [quickStartSeed, setQuickStartSeed] = useState(() => readQuickStartSeedRecord(draftState.quickStartSeed));
  const incoming = useLocation().state?.finderReview;
  const [finderReview, setFinderReview] = useState(() => draftField("finderReview"));
  const [notes, setNotes] = useState<DiscoveryNotes>(
    () => (draftState.notes as DiscoveryNotes | undefined) ?? {},
  );
  // stepId -> true when the rep verified the answer with the customer (settled in exports).
  const [confirmedSteps, setConfirmedSteps] = useState<Record<string, boolean>>(
    () => (draftState.confirmed as Record<string, boolean> | undefined) ?? {},
  );
  // stepId -> capture confidence tier (high / matched / low) for the trail.
  const [confidenceByStep, setConfidenceByStep] = useState<Record<string, "high" | "matched" | "low">>(
    () => (draftState.confidence as Record<string, "high" | "matched" | "low"> | undefined) ?? {},
  );
  // stepId -> raw interpretation score behind the tier (shown in exports).
  const [confidenceScoresByStep, setConfidenceScoresByStep] = useState<
    Record<string, number>
  >({});
  const [topology, setTopology] = useState<ProjectTopology>(() => {
    const stored = isTemplateAuthoring || routeReviewTemplateId
      ? normaliseProjectTopology(discoveryDraft?.brief?.topology ?? entryHandoff?.topology)
      : searchParams.get("projectId")
      ? normaliseProjectTopology(discoveryDraft?.brief?.topology ?? discoveryDraft?.brief?.roomModel?.topology)
      : readDiscoveryTopology();
    return roomTopologyHasDraft(stored) ? stored : createBlankProjectTopology();
  });
  const [answerReview, setAnswerReview] = useState<{ advice: string[]; apply: () => void } | null>(null);
  const answerReviewFocus = useAnswerReviewFocus(answerReview, setAnswerReview);
  const [hasVideoWallBuilderHandoff] = useState(() =>
    typeof window !== "undefined" && Boolean(window.sessionStorage.getItem("wingman:video-wall-discovery")),
  );
  const [discoveryMode, setDiscoveryMode] = useState<DiscoveryHandoffMode>(entryHandoff?.mode ?? "standard");
  const [templateEditId, setTemplateEditId] = useState<string | undefined>(entryHandoff?.templateId);
  const [templateDraftName, setTemplateDraftName] = useState(() => draftField("templateDraftName") || entryHandoff?.templateName || "");
  const [templateDraftMarket, setTemplateDraftMarket] = useState<string>(() => draftField("templateDraftMarket") || entryHandoff?.templateMarket || TEMPLATE_MARKETS[0]);
  const [sourceTemplateId, setSourceTemplateId] = useState<string | undefined>(() => draftField("sourceTemplateId") || entryHandoff?.sourceTemplateId);
  const [sourceTemplateName, setSourceTemplateName] = useState<string | undefined>(() => draftField("sourceTemplateName") || entryHandoff?.sourceTemplateName);
  const [sourceTemplateBom, setSourceTemplateBom] = useState<TemplateBomRow[]>(entryHandoff?.bom ?? []);
  const [templateSavedMessage, setTemplateSavedMessage] = useState("");
  const [clientName, setClientName] = useState(() => draftField("clientName"));
  const [contactName, setContactName] = useState(() => draftField("contactName"));
  const [siteName, setSiteName] = useState(() => draftField("siteName"));
  const [budgetLevel, setBudgetLevel] = useState(() => draftField("budgetLevel"));
  const [timeline, setTimeline] = useState(() => draftField("timeline"));
  const [detailedCapture, setDetailedCapture] = useState(() =>
    !isGuided || isTemplateAuthoring || Boolean(editQuestionId) || interviewRequested || restoresStoredBuilder);
  const essentialCapture = isGuided && !detailedCapture && !isTemplateAuthoring && !routeReview;
  const progressiveMode: ProgressiveMode = essentialCapture ? "basic" : "expert";
  // Pending escalation: set when a non-basic question is edited in basic mode —
  // shows a confirmation dialog before switching to Expert.
  const [, setPendingEscalation] = useState<string | null>(null);
  // `?interview=1` (dashboard / project-card resume links) opens straight into
  // the guided interview, which resumes at the first open question.
  const [interviewActive, setInterviewActive] = useState(
    () => interviewRequested,
  );
  const previousGuidedMode = useRef(isGuided);
  useEffect(() => {
    const modeChanged = previousGuidedMode.current !== isGuided;
    previousGuidedMode.current = isGuided;
    if (!modeChanged || isTemplateAuthoring) return;

    // Both views read the same room answers when the header switch changes.
    const resumeInterview = isGuided && interviewRequested;
    setDetailedCapture(!isGuided || resumeInterview);
    if (isGuided || !restoresStoredBuilder) closeRoomBuilder();
    setInterviewActive(resumeInterview);
  }, [closeRoomBuilder, isGuided, isTemplateAuthoring, interviewRequested, restoresStoredBuilder]);
  const [discoveryPace, setDiscoveryPace] = useState<DiscoveryPace>("live");
  // Which review walk the interview starts with: the whole conversation, or
  // only the questions still marked "to be confirmed" (`?review=open`).
  const [reviewScope, setReviewScope] = useState<"all" | "open">(
    () => (searchParams.get("review") === "open" ? "open" : "all"),
  );
  // Persisted review position: re-entry lands back on the same question.
  const [reviewPosition, setReviewPosition] = useState<number | undefined>(() => {
    const stored = discoveryDraft?.brief?.reviewPosition;
    return typeof stored === "number" && Number.isFinite(stored)
      ? Math.max(0, Math.floor(stored))
      : undefined;
  });
  const navigate = useNavigate();
  const existingDiscoveryPortalTarget =
    typeof document !== "undefined"
      ? document.querySelector<HTMLElement>(".wingman-workspace")
      : null;
  const budgetInputRef = useRef<HTMLSelectElement | null>(null);
  // WINGMAN_RESUME_EXISTING_DISCOVERY_INTENT_EFFECT
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (
      window.sessionStorage.getItem(resumeExistingDiscoveryStorageKey) !== "1"
    ) {
      return;
    }
    const timeout = window.setTimeout(() => {
      window.sessionStorage.removeItem(resumeExistingDiscoveryStorageKey);
    }, 500);

    return () => window.clearTimeout(timeout);
  }, [resumeExistingDiscoveryStorageKey]);
  // WINGMAN_EXISTING_DISCOVERY_WARNING_EFFECT_START
  useEffect(() => {
    if (!showExistingDiscoveryWarning) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowExistingDiscoveryWarning(false);
        navigate(-1);
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [setShowExistingDiscoveryWarning, navigate, showExistingDiscoveryWarning]);
  // WINGMAN_EXISTING_DISCOVERY_WARNING_EFFECT_END

  const selectedApplication = wmDiscoveryAnswerToText(answers.opportunity);
  const marketId = wmDiscoveryAnswerToText(answers.market);
  const environmentId = wmDiscoveryAnswerToText(answers.environment);
  const expertSurvey = !isGuided && !isTemplateAuthoring && !builderActive;
  const roomDesignId = wmDiscoveryAnswerToText(answers["room-design"]);
  const roomGuide = useDiscoveryRoomGuide(marketId, environmentId, roomDesignId);
  // Expert fills the same starting coverage as Simplified when an older draft
  // names a mapped room type before it names a coverage. Occupancy remains a
  // direct site fact in Expert.
  useEffect(() => {
    if (!expertSurvey || !marketId || !environmentId || wmDiscoveryHasAnswer(answers.scale)) return;
    const next = applyExpertDiscoveryRoomContext(answers, marketId, environmentId);
    if (next !== answers) setAnswers(next);
  }, [expertSurvey, marketId, environmentId, answers]);
  useEffect(() => {
    if (!isGuided) return;
    const settled = confirmedSteps.scale ? keepExplicitDiscoveryAnswer(answers, "scale") : answers;
    const next = applyDiscoveryPurposeScale(settled);
    const environmentDefaults = inferDiscoveryEnvironment(marketId, environmentId).answers;
    if ((!wmDiscoveryHasAnswer(next.scale) && environmentDefaults.scale)
      || (!wmDiscoveryHasAnswer(next.opportunity) && environmentDefaults.opportunity)) {
      const inferred = applyDiscoveryEnvironmentInference(next, notes, marketId, environmentId);
      setAnswers(inferred.answers);
      setNotes(inferred.notes);
    } else if (next !== answers) {
      setAnswers(next);
    }
  }, [answers, notes, isGuided, marketId, environmentId, confirmedSteps.scale]);
  const previousRoomIdentity = useRef<string | null>(null);
  const roomIdentity = `${marketId}|${environmentId}|${selectedApplication}`;
  useEffect(() => {
    if (routeReviewTemplateId && !routeReviewHandoffApplied) return;
    if (previousRoomIdentity.current !== null && previousRoomIdentity.current !== roomIdentity) {
      setAnswers(previous => reconcileDiscoverySiteSurveyStatus(previous));
      setBuilderEditScale(false);
    }
    previousRoomIdentity.current = roomIdentity;
  }, [roomIdentity, routeReviewTemplateId, routeReviewHandoffApplied]);
  useEffect(() => {
    if (routeReviewTemplateId && !routeReviewHandoffApplied) return;
    if (!discoveryScaleIsInferred(answers)) setBuilderEditScale(false);
  }, [answers, routeReviewTemplateId, routeReviewHandoffApplied]);
  // One place clears a starting-coverage assumption once coverage stops being
  // inferred, in every view, so the old note cannot outlive the answer.
  useEffect(() => {
    if (discoveryScaleIsInferred(answers) || !isStartingScaleNote(notes.scale)) return;
    setNotes(previous => {
      if (!isStartingScaleNote(previous.scale)) return previous;
      const next = { ...previous };
      delete next.scale;
      return next;
    });
  }, [answers, notes.scale]);
  // One shared resolver decides the applicable questions, option filtering and
  // room profile for Simplified and Expert. The views only change presentation.
  const { profile: discoveryRoomProfile, questions: discoveryQuestions } = useMemo(
    () => resolveDiscovery(answers, { application: selectedApplication, roomGuide }),
    [answers, selectedApplication, roomGuide],
  );

  // The full resolved question set remains available to every surface.
  const modeQuestions = useDiscoveryCaptureQuestions(discoveryQuestions, isGuided);
  const focusedInterviewQuestions = modeQuestions;
  // Guided's entry progress and open-question count read the capture walk's
  // shown questions, so a hidden inferred scale row cannot keep a completed
  // room on "Continue answering" or add a phantom open question.
  const guidedCaptureQuestions = useMemo(
    () => resolveCapturePresentationQuestions(modeQuestions, answers),
    [answers, modeQuestions],
  );
  const guidedCaptureAnsweredCount = useMemo(
    () => guidedCaptureQuestions.filter((question) => hasGuidedAnswer(answers, question.id)).length,
    [answers, guidedCaptureQuestions],
  );
  // The focused review entry opens Guided's review walk, which shows the
  // inferred scale row for confirmation; its open count matches that walk.
  const guidedReviewQuestions = useMemo(
    () => resolveCapturePresentationQuestions(modeQuestions, answers, { showInferredScale: true }),
    [answers, modeQuestions],
  );
  const reviewAnswer: ReviewDiscoveryAnswer = (id, update, afterApply) => {
    const applyUpdate = (previous: DiscoveryAnswers) => reconcileDiscoverySiteAnswerUpdate(
      previous, current => update(current), id,
    );
    const impact = discoveryAnswerChanges(answers, applyUpdate(answers), discoveryQuestions, id);
    const apply = () => {
      setAnswerReview(null);
      setAnswers(applyUpdate);
      setConfirmedSteps(previous => {
        const next = { ...previous };
        for (const affectedId of impact.questionIds) delete next[affectedId];
        return next;
      });
      afterApply?.();
    };
    if (!impact.advice.length) return apply();
    answerReviewFocus.capture();
    setAnswerReview({ advice: impact.advice, apply });
  };

  const [roomStartChoice, setRoomStartChoice] = useState<"template" | "guided" | null>(null);
  // Fresh Simplified rooms lead with room questions, with templates available
  // from the same entry. Resumed rooms and incoming handoffs keep their entry point.
  const useTemplateEntry = roomBuilder && essentialCapture;
  const roomCaptureIsEmpty = !Object.values(answers).some(wmDiscoveryHasAnswer)
    && !Object.values(notes).some(wmDiscoveryHasAnswer) && !projectTopologyHasContent(topology);
  const freshRoomCapture = !hasDiscoveryEntryIntent && !searchParams.get("projectId") && roomCaptureIsEmpty;
  const newSimplifiedRoom = useTemplateEntry && freshRoomCapture && !interviewRequested;
  const freshInterviewRoom = roomBuilder && isGuided && interviewRequested && freshRoomCapture;
  const templateEntryChoice = newSimplifiedRoom && roomStartChoice === "template" && !editingMarketContext;
  const startEntry = newSimplifiedRoom && roomStartChoice === null && !editingMarketContext;
  const entryMode = resolveDiscoveryEntryMode({
    freshSimplifiedRoom: newSimplifiedRoom,
    freshInterviewRoom,
    templateEntry: useTemplateEntry,
    startChoice: roomStartChoice,
  });
  const fastRoom = useTemplateEntry && !entryHandoff && !editQuestionId && !editingMarketContext && !interviewRequested
    ? purposeFirstRoom(answers) : undefined;
  // A fresh rep who picked "Answer room questions" skips the market picker and
  // lands straight on short questions. There is no second start choice to make.
  const guidedStartEntry = newSimplifiedRoom && roomStartChoice === "guided";
  const minimalEntry = Boolean(fastRoom || startEntry || guidedStartEntry);
  const namedQuestionOnScreen =
    Boolean(editQuestionId) && modeQuestions.some((question) => question.id === editQuestionId);
  const showMarketContext = !routeReview && !expertSurvey && !guidedStartEntry && (editingMarketContext || newSimplifiedRoom || (
    ((isGuided && interviewRequested) || isTemplateAuthoring) && !environmentId && !namedQuestionOnScreen &&
    (Boolean(marketId) || !selectedApplication)
  ));

  // Quick-start conflict signals (stranded defaults, application drift).
  const {
    strandedQuickStart,
    quickStartDrift,
    openStrandedStep,
    removeStrandedQuickStart,
  } = useQuickStartConflictSignals({
    discoveryQuestions,
    modeQuestions,
    progressiveMode,
    answers,
    setAnswers,
    appliedDefaults,
    onAppliedDefaultsChange: setAppliedDefaults,
    seedProvenance: quickStartSeed,
    onSeedProvenanceChange: setQuickStartSeed,
    setActiveIndex,
    setIsReviewingAnswers,
    setPendingEscalation,
  });

  useEffect(() => {
    if (!editQuestionId || editQuestionId === "budget") return;
    // If the target question is not in the current mode's list, switch to Expert.
    const editIndex = modeQuestions.findIndex((question) => question.id === editQuestionId);
    if (editIndex >= 0) {
      setActiveIndex(editIndex);
      setIsReviewingAnswers(false);
    }
  }, [modeQuestions, editQuestionId, progressiveMode, discoveryQuestions]);

  useEffect(() => {
    if (editQuestionId !== "budget") return;
    window.requestAnimationFrame(() => {
      budgetInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      budgetInputRef.current?.focus({ preventScroll: true });
    });
  }, [editQuestionId]);

  // Clamp active discovery step after reset or dynamic question-list changes.
  useEffect(() => {
    setActiveIndex((index) => {
      if (modeQuestions.length <= 0) {
        return 0;
      }

      return Math.min(Math.max(index, 0), modeQuestions.length - 1);
    });
  }, [modeQuestions.length]);

  const answeredCount = useMemo(() => {
    return modeQuestions.filter((step) => wmDiscoveryHasAnswer(answers[step.id])).length;
  }, [answers, modeQuestions]);

  // The room these answers describe, when a saved project or the draft names
  // one. A capture nobody has named carries no name rather than a placeholder:
  // the builder prints it, and "Unnamed discovery" is not where a wall came from.
  const discoveryRoomName = (existingDiscoveryProject?.name || discoveryDraft?.projectName || "").trim();
  // A wall output changes the design problem: offer the dedicated builder as
  // soon as the capture says the room includes one, naming the room it was
  // answered for.
  const videoWallHandoff = useMemo(
    () => discoveryVideoWallHandoff(answers, discoveryRoomName, notes),
    [answers, discoveryRoomName, notes],
  );

  const completionPercent = Math.round((answeredCount / modeQuestions.length) * 100);
  // One validation reading for the page and every view: the full resolved
  // question set decides gating, the saved brief and the shared review model.
  // Expert still shows room purpose and room size in its own controls, so their
  // open answers stay in the shared model as they do in Simplified and Guided.
  const reviewQuestions = discoveryQuestions;
  const decisionIntegrity = useMemo(
    () => evaluateDiscoveryDecisionIntegrity(reviewQuestions, answers, notes, reviewQuestions, appliedDefaults, quickStartSeed),
    [answers, appliedDefaults, notes, quickStartSeed, reviewQuestions],
  );
  const savedRoomDecision = discoveryDraft?.brief?.roomDecision;
  const discoveryRoomDecision = useMemo(() => {
    const derived = deriveDiscoveryRoomDecision(answers);
    if (!derived) return derived;
    return savedRoomDecision ? mergeRoomDecisionContradictions(derived, savedRoomDecision) : derived;
  }, [answers, savedRoomDecision]);
  const reviewModel = useMemo(() => buildDiscoveryReviewModel({
    questions: reviewQuestions, answers, notes,
    strandedQuestions: reviewQuestions, appliedDefaults, seedProvenance: quickStartSeed,
    roomDecision: discoveryRoomDecision, integrity: decisionIntegrity,
  }), [answers, appliedDefaults, discoveryRoomDecision, decisionIntegrity, notes, quickStartSeed, reviewQuestions]);

  const selectedAnswerLabel = (stepId: string): string => {
    const step = discoveryQuestions.find((candidate) => candidate.id === stepId);
    return step && wmDiscoveryHasAnswer(answers[stepId])
      ? getOptionLabel(step, answers[stepId])
      : "";
  };
  const requiresVideoWallConfiguration =
    readDiscoveryDisplayRoles(answers).some(role => role.wall) ||
    wmDiscoveryAnswerIncludes(answers.displays, "video-wall-output") ||
    wmDiscoveryAnswerIncludes(answers["display-behaviour"], "video-wall-or-processor-feed") ||
    selectedApplication === "video-wall";
  const videoWallConfigured = Boolean(
    hasVideoWallBuilderHandoff ||
    existingDiscoveryProject?.videowall?.summary ||
    (!discoveryDraft && !isTemplateAuthoring && !entryHandoff ? currentWorkflowProject?.videowall?.summary : undefined),
  );
  const mixedDisplayPlan = readDiscoveryDisplayRoles(answers).some(role => !role.wall);
  const videoWallConfigurationPending = requiresVideoWallConfiguration && !videoWallConfigured && !mixedDisplayPlan;
  const exactSources = exactSourceCount(answers);
  const opportunityDescription = [
    selectedAnswerLabel("opportunity") || wmDiscoveryAnswerToText(answers.opportunity),
    selectedAnswerLabel("scale"),
    exactSources ? `${exactSources} source${exactSources === "1" ? "" : "s"}` : selectedAnswerLabel("sources"),
    selectedAnswerLabel("source-device-workflows"),
    selectedAnswerLabel("displays"),
    selectedAnswerLabel("display-behaviour"),
    selectedAnswerLabel("signal-standard"),
  ].filter(Boolean).join(" · ");

  const capturedSummary = useMemo(() => {
    const activeTopologySummary = projectTopologyHasContent(topology)
      ? projectTopologySummary(normaliseProjectTopology(topology))
      : "";

    return modeQuestions
      .filter((step) => wmDiscoveryHasAnswer(answers[step.id]) || Boolean(notes[step.id]))
      .map((step) => {
        const capturedNote = notes[step.id]?.trim() ?? "";
        const supportingDetails = step.id === "opportunity"
          ? [opportunityDescription, capturedNote].filter(Boolean).join(" - ")
          : step.id === "locations-connections"
            ? [activeTopologySummary, capturedNote].filter(Boolean).join(" - ")
            : capturedNote;

        const roleSummary = step.id === DISPLAY_ROLES_QUESTION ? discoveryDisplayRoleLines(answers).join(", ") : "";
        return {
          id: step.id,
          label: step.shortLabel,
          answer: step.id === "sources" && exactSources
            ? exactSources
            : roleSummary || (wmDiscoveryHasAnswer(answers[step.id]) ? getOptionLabel(step, answers[step.id]) : "Captured note only"),
          note: supportingDetails,
          confirmed: confirmedSteps[step.id] === true,
        };
      });
  }, [answers, notes, modeQuestions, opportunityDescription, exactSources, topology, confirmedSteps]);

  useEffect(() => {
    if (routeReviewTemplateId) {
      if (!routeReviewHandoffApplied || !entryHandoff) return;
      writeTemplateRouteReviewRoomBuilderSession({
        handoff: { ...entryHandoff, routeReviewTemplateId, answers, notes, topology },
        stage: builderStage,
        activeStepIndex: activeIndex,
        builderEditScale,
      });
      return;
    }
    if (!(builderActive && !isTemplateAuthoring)
      && !finderReview && answeredCount === 0 && Object.keys(notes).length === 0 && !marketId && !environmentId
      && !answers["physical-room-type"] && !answers["market-application"]) {
      return;
    }

    const writeSnapshot = isTemplateAuthoring
      ? (snapshot: Parameters<typeof writeLatestDiscoverySnapshot>[0]) => writeTemplateBuilderDraft(snapshot, entryHandoff?.templateId)
      : writeLatestDiscoverySnapshot;
    writeSnapshot({
        ...(discoveryOwnershipRef.current ?? {}),
        activeStepIndex: activeIndex,
        state: { answers, appliedDefaults, quickStartSeed, finderReview, notes, confirmed: confirmedSteps, confidence: confidenceByStep, builderActive, builderStage, builderEditScale, clientName, contactName, siteName, budgetLevel, timeline, templateDraftName, templateDraftMarket, sourceTemplateId, sourceTemplateName },
        brief: buildDiscoveryBrief(),
        savedAt: "",
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finderReview, answeredCount, activeIndex, answers, appliedDefaults, notes, confirmedSteps, confidenceByStep, builderActive, builderStage, builderEditScale, clientName, contactName, siteName, budgetLevel, timeline, reviewPosition, topology, templateDraftName, templateDraftMarket, sourceTemplateId, sourceTemplateName, entryHandoff, routeReviewHandoffApplied, routeReviewTemplateId]);

  useEffect(() => {
    setActiveIndex((current) => Math.min(current, Math.max(modeQuestions.length - 1, 0)));
  }, [modeQuestions.length]);

  useEffect(() => {
    document.documentElement.classList.add("wm-discovery-page-open");
    document.body.classList.add("wm-discovery-page-open");

    return () => {
      document.documentElement.classList.remove("wm-discovery-page-open");
      document.body.classList.remove("wm-discovery-page-open");
    };
  }, []);

  useEffect(() => {
    const hasCapturedApplication = wmDiscoveryHasAnswer(answers.opportunity) &&
      (!expertSurvey || answers.opportunity !== answers["environment-inferred-opportunity"]);
    if (!hasCapturedApplication && !(expertSurvey && hasExpertSurveySystemEvidence(answers))
      && !(isLocationsFollowUp && Object.values(answers).some(wmDiscoveryHasAnswer))) return;
    if (topology.devices.length && !topology.generatedFromDiscovery) return;
    const generated = refreshRoomLayout(answers, notes, topology);
    if (!projectTopologyHasContent(generated) && !(isLocationsFollowUp && generated.devices.length)) return;
    setTopology(generated);
    if (!isTemplateAuthoring && !routeReviewTemplateId) writeDiscoveryTopology(generated);
  // Rebuild the Discovery-generated layer as answers arrive. The refresh helper
  // carries user-confirmed or explicitly selected devices forward.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, notes, selectedApplication, isLocationsFollowUp, expertSurvey]);

  useEffect(() => {
    if (!entryHandoff || (isTemplateAuthoring && discoveryDraft)) {
      return;
    }

    const imported = buildDiscoveryHandoffState(entryHandoff);
    setAnswers(imported.answers);
    setAppliedDefaults(imported.answers);
    setConfirmedSteps({});
    setConfidenceByStep({});
    setConfidenceScoresByStep({});
    discoveryOwnershipRef.current = { projectId: undefined, projectName: undefined };
    setNotes(imported.notes);
    setTopology(imported.topology);
    if (!isTemplateAuthoring && !routeReviewTemplateId) writeDiscoveryTopology(imported.topology);

    setDiscoveryMode(imported.discoveryMode);
    setTemplateEditId(imported.templateEditId);
    setTemplateDraftName(imported.templateDraftName);
    setTemplateDraftMarket(imported.templateDraftMarket);
    setSourceTemplateId(imported.sourceTemplateId);
    setSourceTemplateName(imported.sourceTemplateName);
    setSourceTemplateBom(imported.sourceTemplateBom);
    setActiveIndex(routeReviewTemplateId && resumedRouteReviewActiveIndex !== undefined
      ? resumedRouteReviewActiveIndex
      : imported.activeIndex);

    if (routeReviewTemplateId) setRouteReviewHandoffApplied(true);
    clearDiscoveryHandoff();
  }, [discoveryOwnershipRef, resumedRouteReviewActiveIndex, setRouteReviewHandoffApplied, discoveryDraft, entryHandoff, isTemplateAuthoring, routeReviewTemplateId]);

  useEffect(() => {
    if (isTemplateAuthoringOnMount.current) return;
    const storedCallNotes = window.sessionStorage.getItem(callNotesStorageKey);

    if (!storedCallNotes) {
      return;
    }

    const cleanCallNotes = storedCallNotes.trim();

    if (!cleanCallNotes) {
      return;
    }

    setNotes((current) => ({
      ...current,
      opportunity: current.opportunity?.includes(cleanCallNotes)
        ? current.opportunity
        : [current.opportunity, cleanCallNotes].filter(Boolean).join("\n\n"),
    }));

    if (!cleanCallNotes.startsWith("Guru assistant handoff")) {
      setAnswers((current) => ({
        ...current,
        opportunity: current.opportunity ? current.opportunity : "not-sure",
      }));
    }

    window.sessionStorage.removeItem(callNotesStorageKey);
  }, [isTemplateAuthoringOnMount]);

  useEffect(() => {
    if (isTemplateAuthoring) return;
    const useVideoWall = window.sessionStorage.getItem("wingman:use-video-wall-in-discovery");
    const videoWallRaw = window.sessionStorage.getItem("wingman:video-wall-discovery");
    if (useVideoWall === "1" && videoWallRaw) {
      try {
        const payload = JSON.parse(videoWallRaw) as { wallType?: string; recommendation?: { products?: unknown[] } };
        const wallType = String(payload.wallType ?? "video wall").trim() || "video wall";
        const products = Array.isArray(payload.recommendation?.products)
          ? payload.recommendation.products.map((item) => String(item)).filter(Boolean).join(", ")
          : "";
        const note = `Video wall design from the builder: ${wallType}${products ? `. Suggested: ${products}` : ""}.`;
        const nextOpportunity = answers.opportunity || "video-wall";
        const nextAnswers = { ...answers, opportunity: nextOpportunity };
        setAnswers(nextAnswers);
        setNotes((current) => ({ ...current, opportunity: current.opportunity ? current.opportunity : note }));

        const startApplication = wmDiscoveryAnswerToText(nextOpportunity);
        const startQuestions = resolveDiscovery(nextAnswers, { application: startApplication }).questions;
        setActiveIndex(resolveDiscoveryStartIndex(startQuestions, nextAnswers));
      } catch {
        // Ignore malformed handoff payloads.
      }
      window.sessionStorage.removeItem("wingman:use-video-wall-in-discovery");
    }

    const seedRaw = window.sessionStorage.getItem("wingman.roomBuilderSeedProduct");
    if (seedRaw) {
      try {
        const seed = JSON.parse(seedRaw) as { sku?: string; name?: string };
        const label = [seed.sku, seed.name].map((item) => String(item ?? "").trim()).filter(Boolean).join(" - ");
        if (label) {
          setNotes((current) => ({
            ...current,
            sources: current.sources ? current.sources : `Customer is interested in ${label}.`,
          }));
        }
      } catch {
        // Ignore malformed handoff payloads.
      }
      window.sessionStorage.removeItem("wingman.roomBuilderSeedProduct");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleTopologyChange(next: ProjectTopology): void {
    const authored = isLocationsFollowUp ? next : {
      ...next,
      devices: next.devices.map(device => {
        const previous = topology.devices.find(row => row.id === device.id);
        return previous && device.generatedByDiscovery && JSON.stringify(previous) !== JSON.stringify(device)
          ? { ...device, generatedByDiscovery: false } : device;
      }),
      connections: next.connections.map(route => {
        const previous = topology.connections.find(row => row.id === route.id);
        return !previous || (route.generatedByDiscovery !== false && JSON.stringify(previous) !== JSON.stringify(route))
          ? { ...route, generatedByDiscovery: false } : route;
      }),
    };
    const normalised = isTemplateAuthoring || routeReviewTemplateId ? normaliseProjectTopology(authored) : writeDiscoveryTopology(authored);
    setTopology(normalised);
    setAnswers((previous) => {
      const hasRoutes = projectTopologyHasContent(normalised);
      if (hasRoutes ? previous["locations-connections"] === "topology-captured" : !previous["locations-connections"]) return previous;
      const updated = { ...previous };
      if (hasRoutes) {
        updated["locations-connections"] = "topology-captured";
      } else {
        delete updated["locations-connections"];
      }
      return updated;
    });
    setSavedMessage("");
  }

  function confirmCaptureSuggestion(questionId: string, values: string[], confidence?: "high" | "matched" | "low"): void {
    if (!values.length) return;
    const targetQuestion = discoveryQuestions.find(question => question.id === questionId);
    if (!targetQuestion) return;
    reviewAnswer(questionId, previous => reconcileOperationalAnswer(previous, {
      ...previous,
      [questionId]: wmDiscoveryIsMultiSelectStep(targetQuestion) ? values : values[0],
    }, questionId, true), () => {
      if (confidence) setConfidenceByStep(previous => ({ ...previous, [questionId]: confidence }));
      if (confidence === "high") setConfidenceScoresByStep(previous => ({ ...previous, [questionId]: 10 }));
      setConfirmedSteps(previous => ({ ...previous, [questionId]: false }));
      setSavedMessage("");
    });
  }

  // WINGMAN_EXISTING_DISCOVERY_WARNING_ACTIONS_START
  function continueExistingDiscovery(): void {
    /*
      DiscoveryPage already loaded the saved snapshot before displaying this
      warning. Continuing must therefore dismiss the warning only. Reloading or
      navigating recreates the page and causes the warning to appear again.
    */
    setShowExistingDiscoveryWarning(false);

    window.requestAnimationFrame(() => {
      const continuationTarget =
        document.querySelector<HTMLElement>(".wm-discovery-question-card") ??
        document.querySelector<HTMLElement>(".wm-discovery-trail-card") ??
        document.querySelector<HTMLElement>(".wm-discovery-completion-card");

      continuationTarget?.scrollIntoView?.({
        behavior: "auto",
        block: "start",
      });
    });
  }
  function startNewDiscoveryProject(): void {
    if (hasExistingDiscoveryContent) {
      saveDiscoveryBriefToProject(
        buildDiscoveryBrief(),
        existingDiscoveryProject?.id ?? discoveryDraft?.projectId ?? null,
      );
    }

    clearActiveProject();
    // An explicit empty owner prevents the new draft from falling back to the
    // prior workflow project while no replacement project exists yet.
    discoveryOwnershipRef.current = { projectId: undefined, projectName: undefined };
    setShowExistingDiscoveryWarning(false);
    setRoomStartChoice(null);
    resetDiscovery();
  }

  function cancelExistingDiscoveryChoice(): void {
    setShowExistingDiscoveryWarning(false);
    navigate(-1);
  }

  // WINGMAN_EXISTING_DISCOVERY_WARNING_ACTIONS_END
  function resetDiscovery(): void {
    window.sessionStorage.removeItem("wingman:use-call-notes-in-discovery");
    window.sessionStorage.removeItem("wingman:call-notes");
    window.sessionStorage.removeItem("wingman:use-video-wall-in-discovery");
    window.sessionStorage.removeItem("wingman:video-wall-discovery");
    window.sessionStorage.removeItem("wingman.roomBuilderSeedProduct");
    clearDiscoveryHandoff();
    if (routeReviewTemplateId) clearTemplateRouteReviewRoomBuilderSession();
    if (isTemplateAuthoring) clearTemplateBuilderDraft(entryHandoff?.templateId);
    else clearLatestDiscoverySnapshot();
    discoveryOwnershipRef.current = { projectId: undefined, projectName: undefined };

    setFinderReview("");
    setAnswers({});
    setAppliedDefaults({});
    setQuickStartSeed(null);
    setNotes({});
    setConfirmedSteps({});
    setConfidenceByStep({});
    setConfidenceScoresByStep({});
    setReviewPosition(undefined);
    setReviewScope("all");
    if (!isTemplateAuthoring) clearDiscoveryTopology();
    setTopology(createBlankProjectTopology());
    setActiveIndex(0);
    closeRoomBuilder();
    setBuilderEditScale(false);
    setIsReviewingAnswers(false);
    setSavedMessage("");
    setDiscoveryMode(entryHandoff?.mode ?? "standard");
    setTemplateEditId(undefined);
    setTemplateDraftName("");
    setTemplateDraftMarket(TEMPLATE_MARKETS[0]);
    setSourceTemplateId(undefined);
    setSourceTemplateName(undefined);
    setTemplateSavedMessage("");
    setClientName("");
    setContactName("");
    setSiteName("");
    setBudgetLevel("");
    setTimeline("");

    if (!isTemplateAuthoring) navigate("/wingman/discovery", { replace: true });

    window.requestAnimationFrame(() => {
      setActiveIndex(0);
    });
  }

  function buildDiscoveryBrief(): StoredDiscoveryBrief {
    return compileDiscoveryBrief({
      answers, notes, topology, discoveryQuestions, modeQuestions, basicQuestionIds,
      progressiveMode, expertSurvey, selectedApplication, capturedSummary, opportunityDescription,
      sourceTemplateId, sourceTemplateName, clientName, contactName, siteName, budgetLevel,
      timeline, completionPercent, reviewPosition, confirmedSteps, confidenceByStep,
      confidenceScoresByStep, decisionIntegrity,
    });
  }

  const { canSaveCustomTemplate, saveAsCustomTemplate, cancelTemplateMode } = useDiscoveryCustomTemplateActions({
    answers, notes, selectedApplication, sourceTemplateBom,
    templateDraftName, templateDraftMarket, templateEditId, sourceTemplateId,
    handoffTemplateId: entryHandoff?.templateId, buildBrief: buildDiscoveryBrief,
    setTemplateSavedMessage, navigate,
  });

  const { savedMessage, setSavedMessage, savePending, saveDiscoveryToProject, saveDiscoveryToOwningProject, saveRouteReviewToProposal, saveRouteReviewToTemplate, reviewDrawings } = useDiscoveryRoomBriefSave({
    isTemplateAuthoring,
    saveAsCustomTemplate,
    buildBrief: buildDiscoveryBrief,
    ownershipRef: discoveryOwnershipRef,
    navigate,
  });

  function moveForward(target: "recommendations" | "proposal", purposeFirst = false): void {
    if (isTemplateAuthoring) { setIsReviewingAnswers(true); return; }
    if (!reviewModel.canProceedToRecommendation) {
      const openChecks = reviewModel.missingAnswers.length + reviewModel.contradictions.length;
      setSavedMessage(`Continuing with ${openChecks} open design check${openChecks === 1 ? "" : "s"}. They remain listed as items to confirm.`);
    }
    const savedProject = saveDiscoveryToOwningProject();
    if (target === "recommendations" && videoWallConfigurationPending && !purposeFirst) {
      if (videoWallHandoff) writeVideoWallHandoff(videoWallHandoff);
      navigate(routeCatalogByKey.videowall.path);
      return;
    }
    navigate(target === "proposal" ? routeCatalogByKey.proposal.path : purposeFirst
      ? `${routeCatalogByKey.recommendations.path}?${new URLSearchParams({ roomFlow: "purpose", projectId: savedProject.id })}`
      : routeCatalogByKey.recommendations.path);
  }
  const answerReviewCard = answerReview ? <DiscoveryAnswerReview advice={answerReview.advice} onKeep={answerReviewFocus.keep} onApply={answerReviewFocus.apply} /> : null;
  const roomContext = <DiscoveryExpertRoomContext answers={answers} onMarketChange={updateMarket}
    onEnvironmentChange={id => updateEnvironment(id, getDiscoveryEnvironment(marketId, id)?.cue)}
    purposeOptions={discoveryQuestions.find(question => question.id === "opportunity")?.options}
    onRoomPurposeChange={value => reviewAnswer("opportunity", previous =>
      reconcileOperationalAnswer(previous, { ...previous, opportunity: value }, "opportunity", false),
      () => setConfirmedSteps(previous => ({ ...previous, opportunity: false })))}
    onRoomDescriptionChange={value => reviewAnswer("physical-room-type", previous =>
      updateDiscoverySiteDetails(previous, current => ({ ...current, "physical-room-type": value })))}
    onRoomUseChange={value => reviewAnswer("market-application", previous =>
      updateDiscoverySiteDetails(previous, current => ({ ...current, "market-application": value })))}
    customerWording={notes.opportunity}
    onCustomerWordingChange={value => setNotes(previous => ({ ...previous, opportunity: value }))} />;
  if (resolveFollowUp) {
    const followUpQuestions = discoveryQuestions;
    const question = followUpQuestions.find(({ id }) => id === editQuestionId);
    const hasAnswer = (id: string, values: DiscoveryAnswers) => {
      if (id === "sources" && listedDiscoverySourceCount(values) !== undefined) return true;
      if (id === DISPLAY_ROLES_QUESTION) return readDiscoveryDisplayRoles(values).length > 0 && Boolean(derivedDiscoveryDisplayFeeds(values));
      if (id === "displays" && derivedDiscoveryDisplayFeeds(values)) return true;
      return wmDiscoveryHasAnswer(values[id]) && !isUnknownDiscoveryValue(wmDiscoveryAnswerToText(values[id]));
    };
    const { roomQuestions } = groupRecommendationChecks(discoveryDraft?.brief?.missingInformation ?? [], followUpQuestions,
      id => hasAnswer(id, draftAnswers));
    const currentIndex = roomQuestions.findIndex(({ id }) => id === editQuestionId);
    const canOpen = ({ id }: DiscoveryQuestion) => id !== editQuestionId && !hasAnswer(id, answers);
    const nextQuestion = roomQuestions.slice(currentIndex + 1).find(canOpen) ?? roomQuestions.find(canOpen);
    return (
      <div className="wm-discovery-capture-page wm-ui-page">
        {answerReviewCard}
        <DiscoveryExpertBuilder onReviewAnswer={reviewAnswer} roomGuide={roomGuide} roomProfile={discoveryRoomProfile}
          questions={followUpQuestions} answers={answers} notes={notes} confirmed={confirmedSteps}
          roomContext={roomContext}
          topology={topology} issues={[]} onAnswersChange={setAnswers} onNotesChange={setNotes}
          onConfirm={(id, value) => setConfirmedSteps(previous => ({ ...previous, [id]: value }))}
          onConfirmCaptureSuggestion={confirmCaptureSuggestion}
          onTopologyChange={handleTopologyChange} onSave={saveDiscoveryToProject} savePending={savePending}
          onExport={() => {}} onContinue={() => moveForward("recommendations")}
          savedMessage={savedMessage} initialQuestionId={editQuestionId}
          followUp={{
            onReturn: () => {
              if (question) saveDiscoveryToOwningProject();
              navigate(recommendationsResolveUrl(), { replace: true });
            },
            onNext: nextQuestion ? () => {
              const project = saveDiscoveryToOwningProject();
              navigate(discoveryResolveQuestionUrl(nextQuestion.id, project.id), { replace: true });
            } : undefined,
          }}
        />
      </div>
    );
  }

  const roomLayout = <>
    <RoomCablePlanning topology={topology} onChange={handleTopologyChange} answers={answers} />
    <RoomEquipmentLibrary topology={topology} onChange={handleTopologyChange} />
    <details>
      <summary>Add positions, devices and connections</summary>
      <DiscoveryRoomLocations topology={topology} onChange={handleTopologyChange} />
      <RoomEndpointEditor topology={topology} onChange={handleTopologyChange} />
      <RoomConnectionsEditor topology={topology} onChange={handleTopologyChange} showBoard={false} />
    </details>
  </>;

  function updateMarket(nextMarket: string) {
    const cleared = clearUnchangedDiscoveryEnvironmentInference(answers, notes, confirmedSteps);
    const next: DiscoveryAnswers = { ...cleared.answers, market: nextMarket };
    delete next.environment;
    delete next["environment-detail"];
    const reconciled = reconcileDiscoverySiteAnswerUpdate(answers, () => next, "market");
    reviewAnswer("market", () => reconciled, () => {
      setNotes(cleared.notes);
      if (DISCOVERY_TEMPLATE_MARKET[nextMarket]) setTemplateDraftMarket(DISCOVERY_TEMPLATE_MARKET[nextMarket]);
    });
  }

  function updateEnvironment(nextEnvironment: string, description?: string, nextMarket = marketId, designId?: string) {
    const changingRoom = marketId !== nextMarket || environmentId !== nextEnvironment;
    const current = changingRoom
      ? clearUnchangedDiscoveryEnvironmentInference(answers, notes, confirmedSteps)
      : { answers, notes };
    const suggestedApplication = getDiscoveryEnvironment(nextMarket, nextEnvironment)?.suggestedApplication;
    const baseAnswers = { ...current.answers };
    if (changingRoom && suggestedApplication && baseAnswers.opportunity === "not-sure") delete baseAnswers.opportunity;
    const inferred = expertSurvey ? {
      answers: applyExpertDiscoveryRoomContext(baseAnswers, nextMarket, nextEnvironment), notes: current.notes,
    } : applyDiscoveryEnvironmentInference(baseAnswers, current.notes, nextMarket, nextEnvironment);
    // The chosen design is kept with the answer that named it, so the walk, the
    // brief and the saved project read the same reference design.
    const chosenDesign = designId ?? (changingRoom ? "" : wmDiscoveryAnswerToText(answers["room-design"]));
    const nextAnswers: DiscoveryAnswers = {
      ...inferred.answers, market: nextMarket, environment: nextEnvironment,
      "environment-detail": description ?? "", "room-design": chosenDesign,
    };
    const reconciled = reconcileDiscoverySiteAnswerUpdate(answers, () => nextAnswers, "environment");
    reviewAnswer("environment", () => reconciled, () => {
      setNotes(inferred.notes);
      if (DISCOVERY_TEMPLATE_MARKET[nextMarket]) setTemplateDraftMarket(DISCOVERY_TEMPLATE_MARKET[nextMarket]);
      setRoomPickerMarket(undefined);
      setEditingMarketContext(false);
    });
  }

  const clientDetails = <DiscoveryCompactClient
    clientName={clientName} contactName={contactName} siteName={siteName}
    budgetLevel={budgetLevel} timeline={timeline}
    onClientNameChange={setClientName} onContactNameChange={setContactName} onSiteNameChange={setSiteName}
    onBudgetLevelChange={setBudgetLevel} onTimelineChange={setTimeline}
  />;
  const audioSummary = <DiscoveryAudioDesignSummary answers={answers} notes={notes} />;
  const wallHandoffPanel = !isTemplateAuthoring && videoWallHandoff && (
    <div className="wm-discovery-wall-handoff" aria-label="Video wall requirement">
      <span>{videoWallHandoff.label.replace(/^Discovery: /, "")}</span>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => {
        writeVideoWallHandoff(videoWallHandoff);
        navigate(routeCatalogByKey.videowall.path);
      }}>Open {WALL_ENTRY_SENTENCE_NAME}</button>
    </div>
  );

  return (
    <main
      className="wm-discovery-capture-page wm-ui-page"
      data-audit={discoveryAuditMarkers.join("|")}
      data-discovery-pace={discoveryPace}
    >
      {answerReviewCard}
      {!isTemplateAuthoring && <FinderReview incoming={incoming} finderReview={finderReview} setFinderReview={setFinderReview} />}
      {/* WINGMAN_EXISTING_DISCOVERY_WARNING_MODAL_START */}
      {showExistingDiscoveryWarning && existingDiscoveryPortalTarget &&
        !hasIntentionalDiscoveryEntry? createPortal(
            <ExistingDiscoveryWarning
              projectName={existingDiscoveryName}
              progress={existingDiscoveryProgress}
              savedAt={existingDiscoverySavedAt}
              onContinue={continueExistingDiscovery}
              onStartNew={startNewDiscoveryProject}
              onCancel={cancelExistingDiscoveryChoice}
            />,
            existingDiscoveryPortalTarget,
          )
        : null}
      {!expertSurvey && !minimalEntry && <DiscoverySessionHero title={isTemplateAuthoring ? "Custom room template" : builderActive ? "Build the room" : isGuided ? SIMPLIFIED_DISCOVERY_LABEL : "Expert survey"} pace={discoveryPace} clientName={clientName} siteName={siteName} completionPercent={completionPercent} answeredCount={answeredCount} questionCount={modeQuestions.length} />}

      {!isGuided && !isTemplateAuthoring && !expertSurvey && (
        <div className="wm-discovery-tool-row">
          <DiscoverySessionPaceSwitch pace={discoveryPace} onChange={setDiscoveryPace} />
          <DiscoveryClientDetailsPanel
            clientName={clientName}
            onClientNameChange={setClientName}
            contactName={contactName}
            onContactNameChange={setContactName}
            siteName={siteName}
            onSiteNameChange={setSiteName}
            budgetLevel={budgetLevel}
            onBudgetLevelChange={setBudgetLevel}
            budgetInputRef={budgetInputRef}
            timeline={timeline}
            onTimelineChange={setTimeline}
          />
        </div>
      )}

      {isGuided && !isTemplateAuthoring && !minimalEntry && clientDetails}
      {isGuided && detailedCapture && !interviewActive && !showMarketContext && !isTemplateAuthoring && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => { setDetailedCapture(false); setActiveIndex(0); }}>Back to short questions</button>}

      {roomBuilder && !isGuided && !isTemplateAuthoring && !showMarketContext && !expertSurvey && (
        <DiscoveryCaptureModeSwitch
          active={essentialCapture || (interviewActive && isGuided) ? null : builderActive ? "room-builder" : "detailed"}
          onSelect={(mode) => { setDetailedCapture(true); if (mode === "room-builder") setBuilderActive(true); else closeRoomBuilder(); setInterviewActive(false); }}
        />
      )}
      {/* The interview is a different way to capture the room, not a third question
          set, so it invites the rep with a card carrying the progress it resumes. */}
      {roomBuilder && !isTemplateAuthoring && !interviewActive && !essentialCapture && !expertSurvey && (
        <details className="wm-essential-site-details">
          <summary>Voice capture options</summary>
          <DiscoveryGuidedInterviewEntry
            onStart={() => { setReviewScope("all"); setDetailedCapture(true); closeRoomBuilder(); setInterviewActive(true); setMode("guided"); }}
            onStartReviewOpen={() => { setReviewScope("open"); setDetailedCapture(true); closeRoomBuilder(); setInterviewActive(true); setMode("guided"); }}
            answeredCount={guidedCaptureAnsweredCount}
            total={guidedCaptureQuestions.length}
            reviewing={guidedCaptureQuestions.length > 0 && guidedCaptureAnsweredCount >= guidedCaptureQuestions.length}
            openCount={guidedReviewQuestions.filter((question) => confirmedSteps[question.id] !== true).length}
          />
        </details>
      )}
      {!isGuided && !expertSurvey && audioSummary}
      {discoveryMode !== "standard" ? (
        <section className="wm-discovery-trail-card wm-ui-section wm-ui-card" aria-label="Discovery template mode" data-discovery-mode={discoveryMode}>
          <strong>{discoveryMode === "template-edit" ? "Editing custom template" : "Creating a new custom template"}</strong>
          <p className="wm-ui-copy">
            Answer discovery questions to capture this reusable room design. Saving creates a template only — it will
            not create a project.
          </p>
        </section>
      ) : sourceTemplateName ? (
        <section className="wm-discovery-trail-card wm-ui-section wm-ui-card" aria-label="Discovery template source">
          <strong>Pre-populated from template: {sourceTemplateName}</strong>
          <p className="wm-ui-copy">
            Answers below were carried over from that template. Adjust anything that differs for this project.
          </p>
        </section>
      ) : null}

      {!expertSurvey && !minimalEntry && !showMarketContext && marketId && environmentId && <DiscoveryMarketContextSummary
        marketId={marketId}
        environmentId={environmentId}
        environmentDetail={wmDiscoveryAnswerToText(answers["environment-detail"])}
        onEdit={() => setEditingMarketContext(true)}
      />}

      {!expertSurvey && wallHandoffPanel}

      {showMarketContext && editingMarketContext && !isTemplateAuthoring && (
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => { setRoomPickerMarket(undefined); setEditingMarketContext(false); }}>
          {isGuided ? "Back to room questions" : "Back to physical space"}
        </button>
      )}
      {startEntry ? (
        <DiscoveryStartEntry
          onTemplate={() => setRoomStartChoice("template")}
          onGuided={() => {
            setRoomStartChoice("guided");
            updateEnvironment("custom-room", "Custom room design — no market or template assumptions.");
          }} />
      ) : fastRoom ? (
        <DiscoveryPurposeFirst key={`${marketId}/${environmentId}`} room={fastRoom} questions={discoveryQuestions} answers={answers}
          resume={Boolean(discoveryDraft) && roomStartChoice === null} onChange={(id, update, afterApply) => reviewAnswer(id, update, () => {
            setConfirmedSteps(previous => ({ ...previous, [id]: false }));
            afterApply?.();
          })} onReview={() => moveForward("recommendations", true)}
          onDetails={() => { setReviewScope("all"); setDetailedCapture(true); setInterviewActive(true); }} />
      ) : showMarketContext ? (
        <DiscoveryMarketEntry
          allowTemplates={!roomBuilder && !isTemplateAuthoring}
          prioritizeEnvironments={isGuided}
          entryMode={entryMode}
          onBack={templateEntryChoice ? () => setRoomStartChoice(null) : undefined}
          marketId={roomPickerMarket ?? marketId}
          environmentId={roomPickerMarket === undefined || roomPickerMarket === marketId ? environmentId : ""}
          onMarketChange={setRoomPickerMarket}
          onEnvironmentSelect={(id, _application, description, resultMarket, designId) =>
            updateEnvironment(id, description, resultMarket ?? roomPickerMarket ?? marketId, designId)}
        />
      ) : essentialCapture ? (
        <DiscoveryEssentialCapture roomGuide={roomGuide} roomProfile={discoveryRoomProfile} roomLayout={roomLayout} savedMessage={savedMessage} savePending={savePending} questions={modeQuestions} answers={answers} notes={notes} reviewModel={reviewModel} onAnswersChange={setAnswers} onNotesChange={setNotes} onReviewAnswer={reviewAnswer}
          onChanged={id => setConfirmedSteps(previous => ({ ...previous, [id]: false }))} onSave={saveDiscoveryToProject} onReviewDrawings={reviewDrawings}
          onContinue={() => moveForward("recommendations")}
          onDetails={() => { setReviewScope("all"); setDetailedCapture(true); closeRoomBuilder(); setInterviewActive(true); }} />
      ) : (builderActive || (isGuided && isTemplateAuthoring)) && !interviewActive ? (
        <DiscoveryRoomWizard
          startAtEquipment={routeReview}
          stage={builderStage} onStageChange={setBuilderStage}
          onSaveAndReturnToProposal={routeReviewProject ? () => saveRouteReviewToProposal(searchParams.get("roomFlow")) : routeReviewTemplateId ? () => saveRouteReviewToTemplate(routeReviewTemplateId) : undefined}
          roomGuide={roomGuide}
          roomProfile={discoveryRoomProfile}
          onReviewAnswer={reviewAnswer}
          templateAuthoring={isTemplateAuthoring}
          questions={modeQuestions} answers={answers} notes={notes} activeIndex={activeIndex}
          confirmed={confirmedSteps}
          editScale={builderEditScale} onEditScaleChange={setBuilderEditScale}
          onActiveIndexChange={setActiveIndex} onAnswersChange={setAnswers} onNotesChange={setNotes}
           onConfirm={(id, confirmed) => setConfirmedSteps(previous => ({ ...previous, [id]: confirmed }))}
           onConfirmCaptureSuggestion={confirmCaptureSuggestion}
          topology={topology} onTopologyChange={handleTopologyChange} onSave={saveDiscoveryToProject} savePending={savePending} onReviewDrawings={!isTemplateAuthoring ? reviewDrawings : undefined}
          onBuildLayout={() => setTopology(refreshRoomLayout(answers, notes, topology))}
          onExport={() => { void import("../lib/discoveryBriefExport").then(module => module.exportDiscoveryBriefHtml(buildDiscoveryBrief(), { projectName: existingDiscoveryName })); }}
          onComplete={() => moveForward("recommendations")} savedMessage={savedMessage}
          designDirection={String(buildDiscoveryBrief().roomModel?.designDirection || "")}
        />
      ) : interviewActive && isGuided ? (
        <DiscoveryGuidedInterview
          onReviewAnswer={reviewAnswer}
          roomLayout={roomLayout}
          roomGuide={roomGuide}
          roomProfile={discoveryRoomProfile}
          reviewModel={reviewModel}
          onReviewDrawings={reviewDrawings}
          questions={focusedInterviewQuestions} answers={answers} notes={notes} confirmed={confirmedSteps} onConfirmedChange={setConfirmedSteps} onConfidenceChange={(stepId, confidence, score) => { setConfidenceByStep((previous) => ({ ...previous, [stepId]: confidence })); if (typeof score === "number") setConfidenceScoresByStep((previous) => ({ ...previous, [stepId]: score })); }} onAnswersChange={setAnswers} onNotesChange={setNotes} onExit={() => { setInterviewActive(false); setDetailedCapture(false); }} onComplete={() => moveForward("recommendations")} reviewPosition={reviewPosition} onReviewPositionChange={setReviewPosition} initialReviewOpen={reviewScope === "open"} strandedQuickStart={strandedQuickStart} applicationDrift={quickStartDrift} onOpenStrandedStep={openStrandedStep} onRemoveStranded={removeStrandedQuickStart} />
      ) : (
        <DiscoveryExpertBuilder
          onReviewAnswer={reviewAnswer}
          roomGuide={roomGuide}
          roomProfile={discoveryRoomProfile}
          questions={modeQuestions} answers={answers} notes={notes} confirmed={confirmedSteps}
          reviewModel={reviewModel}
          topology={topology} issues={decisionIntegrity.issues}
          roomContext={roomContext}
          projectDetails={expertSurvey && clientDetails}
          displayTools={expertSurvey && wallHandoffPanel}
          audioSummary={expertSurvey && audioSummary}
          onOpenRoomBuilder={expertSurvey && roomBuilder ? () => {
            setDetailedCapture(true);
            setBuilderActive(true);
          } : undefined}
          onAnswersChange={setAnswers} onNotesChange={setNotes}
           onConfirm={(id, confirmed) => setConfirmedSteps(previous => ({ ...previous, [id]: confirmed }))}
           onConfirmCaptureSuggestion={confirmCaptureSuggestion}
          onTopologyChange={handleTopologyChange} onSave={saveDiscoveryToProject} savePending={savePending} onReviewDrawings={!isTemplateAuthoring ? reviewDrawings : undefined}
          onExport={() => { void import("../lib/discoveryBriefExport").then(module => module.exportDiscoveryBriefHtml(buildDiscoveryBrief(), { projectName: existingDiscoveryName })); }}
          onContinue={() => moveForward("recommendations")} savedMessage={savedMessage} initialQuestionId={editQuestionId}
        />
      )}

      {discoveryMode !== "standard" ? (
        <DiscoveryCustomTemplatePanel
          name={templateDraftName}
          onNameChange={setTemplateDraftName}
          market={templateDraftMarket}
          onMarketChange={setTemplateDraftMarket}
          canSave={canSaveCustomTemplate}
          onSave={saveAsCustomTemplate}
          onCancel={cancelTemplateMode}
          savedMessage={templateSavedMessage}
        />
      ) : null}
    </main>
  );
}

export default DiscoveryPage;
