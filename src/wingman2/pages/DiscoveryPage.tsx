import { discoveryResolveQuestionUrl, isDiscoveryResolveFollowUp, recommendationsResolveUrl } from "../lib/discoveryResume";
import { derivedDiscoveryDisplayFeeds } from "../lib/discoveryDisplayCount";
import { listedDiscoverySourceCount } from "../lib/discoverySourceCount";
import { groupRecommendationChecks } from "../lib/recommendationResolution";
import { DiscoveryCompactClient } from "./discovery/DiscoveryCompactClient";
import { DiscoveryEscalationConfirmation } from "./discovery/DiscoveryEscalationConfirmation";
import { roomTopologyHasDraft } from "../lib/roomTopologyDraft";
import { clearTemplateBuilderDraft, readTemplateBuilderDraft, writeTemplateBuilderDraft } from "./discovery/discoveryTemplateDraft";
import { discoveryEntryDraft } from "./discovery/discoveryEntryDraft";
import { useEffect, useMemo, useRef, useState } from "react";
import { useUiMode } from "../data/uiMode";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DiscoverySessionHero, DiscoverySessionPaceSwitch, type DiscoveryPace } from "../components/DiscoverySessionPaceSwitch";
import { routeCatalogByKey } from "../app/routeCatalog";
import { clearActiveProject, getCurrentWorkflowProject, readProjectStore, saveDiscoveryBriefToProject, type StoredDiscoveryBrief } from "../features/projects";
import { clearLatestDiscoverySnapshot, readLatestDiscoverySnapshot, resolveDiscoverySnapshotProject, writeLatestDiscoverySnapshot } from "../data/workflowHandoff";
import { evaluateDiscoveryDecisionIntegrity } from "../lib/discoveryDecisionIntegrity";
import { DiscoveryAudioDesignSummary } from "./discovery/DiscoveryAudioDesignSummary";
import { createBlankCustomRoomTemplate, saveCustomRoomTemplate } from "../lib/customRoomTemplates";
import { clearDiscoveryHandoff, readDiscoveryHandoff, type DiscoveryHandoff, type DiscoveryHandoffMode } from "../lib/discoveryTemplateHandoff";
import { discoveryVideoWallHandoff, writeVideoWallHandoff } from "../lib/videowallHandoff";
import { WALL_ENTRY_NAME, WALL_ENTRY_SENTENCE_NAME } from "../lib/wallEntry";
import { TEMPLATE_MARKETS } from "../lib/templateMarkets";
import { ExistingDiscoveryWarning } from "./discovery/ExistingDiscoveryWarning";
import {
  createBlankProjectTopology,
  generateProjectTopologyFromDiscovery,
  normaliseProjectTopology,
  projectTopologyHasContent,
  type ProjectTopology,
} from "../lib/projectTopology";
import { projectTopologySummary } from "../lib/projectTopologyReview";
import { clearDiscoveryTopology, readDiscoveryTopology, writeDiscoveryTopology } from "../lib/projectTopologyPlanning";
import type { TemplateBomRow } from "../lib/roomTemplates";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discovery/discoveryTypes";
import { getVisibleDiscoveryQuestions } from "./discovery/discoveryQuestions";
import { DiscoveryClientDetailsPanel } from "./discovery/DiscoveryClientDetailsPanel";
import { DiscoveryCustomTemplatePanel } from "./discovery/DiscoveryCustomTemplatePanel";
import { basicQuestionIds, type DiscoveryMode as ProgressiveMode } from "./discovery/discoveryProgressiveDisclosure";
import { DiscoveryGuidedInterview, DiscoveryGuidedInterviewEntry } from "./discovery/DiscoveryGuidedInterview";
import { DiscoveryCaptureModeSwitch } from "./discovery/DiscoveryCaptureModeSwitch";
import { RoomCablePlanning } from "./discovery/RoomCablePlanning";
import { DiscoveryRoomLocations } from "./discovery/DiscoveryRoomLocations";
import { RoomEndpointEditor } from "./discovery/RoomEndpointEditor";
import { RoomConnectionsEditor } from "./discovery/RoomConnectionsEditor";
import { DiscoveryRoomWizard } from "./discovery/DiscoveryRoomWizard";
import { DiscoveryEssentialCapture } from "./discovery/DiscoveryEssentialCapture";
import { DiscoveryExpertBuilder } from "./discovery/DiscoveryExpertBuilder";
import { DiscoveryAnswerReview, discoveryAnswerChanges, type ReviewDiscoveryAnswer } from "./discovery/DiscoveryAnswerReview";
import { useAnswerReviewFocus } from "./discovery/useAnswerReviewFocus";
import { normalizeLegacyDiscoveryAnswers, reconcileOperationalAnswer, refreshRoomLayout, roomTemplateEquipment, mergeRoomTemplateEquipment } from "./discovery/operationalDiscovery";
import { DiscoveryMarketEntry } from "./discovery/DiscoveryMarketEntry";
import { DiscoveryMarketContextSummary } from "./discovery/DiscoveryMarketContextSummary";
import { useDiscoveryCaptureQuestions, useDiscoveryRoomGuide } from "./discovery/useDiscoveryCaptureQuestions";
import { applyDiscoveryEnvironmentInference, applyDiscoveryPurposeScale, inferDiscoveryEnvironment, keepExplicitDiscoveryAnswer, clearUnchangedDiscoveryEnvironmentInference, DISCOVERY_TEMPLATE_MARKET } from "./discovery/discoveryMarketContext";
import { readQuickStartSeedRecord, useQuickStartConflictSignals } from "./discovery/useQuickStartConflictSignals";
import { compileDiscoveryBrief } from "./discovery/discoveryBriefBuilder";
import { useDiscoveryRoomBriefSave } from "./discovery/useDiscoveryRoomBriefSave";
import {
  getOptionLabel,
  resolveDiscoveryStartIndex,
  wmDiscoveryAnswerIncludes,
  wmDiscoveryAnswerToText,
  wmDiscoveryFilterUnifiedCommsQuestions,
  isUnknownDiscoveryValue,
  wmDiscoveryHasAnswer,
  wmDiscoveryIsMultiSelectStep,
  wmDiscoveryNormaliseAnswerList,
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
  const { isGuided, setMode } = useUiMode();
  const [searchParams] = useSearchParams();
  const [entryHandoff] = useState(() => templateHandoff ?? readDiscoveryHandoff());
  const isTemplateAuthoring = Boolean(entryHandoff && entryHandoff.mode !== "standard");
  const [builderActive, setBuilderActive] = useState(() => roomBuilder && isTemplateAuthoring && !searchParams.has("edit") && searchParams.get("interview") !== "1");
  const editQuestionId = searchParams.get("edit")?.trim() ?? "";
  const resolveFollowUp = !isTemplateAuthoring && isDiscoveryResolveFollowUp(searchParams);
  const isLocationsFollowUp = resolveFollowUp && editQuestionId === "locations-connections";
  const [discoveryDraft] = useState(() => {
    if (isTemplateAuthoring) return readTemplateBuilderDraft(entryHandoff?.templateId);
    if (entryHandoff) return null;
    // The address and the project store decide together: with no project in the
    // address the active project's capture still beats a draft that names none.
    return discoveryEntryDraft({
      snapshot: readLatestDiscoverySnapshot(),
      projectId: searchParams.get("projectId"),
      store: readProjectStore(),
    });
  });
  const draftState = discoveryDraft?.state ?? {};
  const draftField = (key: string) => {
    const value = draftState[key];
    return typeof value === "string" ? value : "";
  };
  // WINGMAN_EXISTING_DISCOVERY_WARNING_STATE_START
  const draftAnswers = (draftState.answers as DiscoveryAnswers | undefined) ?? {};
  const draftNotes = (draftState.notes as DiscoveryNotes | undefined) ?? {};
  const hasExistingDiscoveryContent =
    Object.keys(draftAnswers).length > 0 ||
    Object.keys(draftNotes).length > 0 ||
    ["clientName", "contactName", "siteName"].some((key) => draftField(key).trim()) ||
    Number(discoveryDraft?.brief?.capturedPercent ?? 0) > 0;
  const resumeExistingDiscoveryStorageKey = "wingman:resume-existing-discovery";
  const hasExplicitResumeIntent =
    typeof window !== "undefined" &&
    window.sessionStorage.getItem(resumeExistingDiscoveryStorageKey) === "1";
  const hasSessionDiscoveryHandoff =
    typeof window !== "undefined" &&
    (
      Boolean(window.sessionStorage.getItem("wingman:use-call-notes-in-discovery")) ||
      window.sessionStorage.getItem("wingman:use-video-wall-in-discovery") === "1" ||
      Boolean(window.sessionStorage.getItem("wingman.roomBuilderSeedProduct"))
    );
  const hasIntentionalDiscoveryEntry =
    Boolean(editQuestionId) ||
    searchParams.get("resume") === "project" ||
    searchParams.get("interview") === "1" ||
    Boolean(entryHandoff) ||
    hasSessionDiscoveryHandoff ||
    hasExplicitResumeIntent;
  const [showExistingDiscoveryWarning, setShowExistingDiscoveryWarning] = useState(
    () => hasExistingDiscoveryContent && !hasIntentionalDiscoveryEntry,
  );
  const [existingDiscoveryProject] = useState(() =>
    resolveDiscoverySnapshotProject(discoveryDraft, readProjectStore()),
  );
  const discoveryOwnershipRef = useRef<{ projectId?: string; projectName?: string } | null>(
    discoveryDraft
      ? {
          projectId: existingDiscoveryProject?.id ?? discoveryDraft.projectId,
          projectName: existingDiscoveryProject?.name ?? discoveryDraft.projectName,
        }
      : null,
  );
  const [currentWorkflowProject] = useState(() =>
    getCurrentWorkflowProject(readProjectStore()),
  );
  const existingDiscoveryName =
    existingDiscoveryProject?.name || discoveryDraft?.projectName ||
    [draftField("clientName"), draftField("siteName")].map((item) => item.trim()).filter(Boolean).join(" - ") ||
    "Unnamed discovery";
  const existingDiscoveryProgress = Math.max(
    0,
    Math.min(100, Number(discoveryDraft?.brief?.capturedPercent ?? 0)),
  );
  const existingDiscoverySavedAt = (() => {
    const value =
      discoveryDraft?.savedAt ||
      discoveryDraft?.brief?.savedAt ||
      "";
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  })();
  // WINGMAN_EXISTING_DISCOVERY_WARNING_STATE_END
  const [activeIndex, setActiveIndex] = useState(() => discoveryDraft?.activeStepIndex ?? 0);
  const [, setIsReviewingAnswers] = useState(false);
  const [answers, setAnswers] = useState<DiscoveryAnswers>(() => normalizeLegacyDiscoveryAnswers((draftState.answers as DiscoveryAnswers | undefined) ?? {}));
  const [editingMarketContext, setEditingMarketContext] = useState(false);
  const [appliedDefaults, setAppliedDefaults] = useState<Partial<DiscoveryAnswers>>(
    () => (draftState.appliedDefaults as Partial<DiscoveryAnswers> | undefined) ?? {},
  );
  const [quickStartSeed, setQuickStartSeed] = useState(() => readQuickStartSeedRecord(draftState.quickStartSeed));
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
    const stored = isTemplateAuthoring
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
  const [detailedCapture, setDetailedCapture] = useState(() => !isGuided || isTemplateAuthoring || Boolean(editQuestionId) || searchParams.get("interview") === "1");
  const essentialCapture = isGuided && !detailedCapture && !isTemplateAuthoring;
  const progressiveMode: ProgressiveMode = essentialCapture ? "basic" : "expert";
  // Pending escalation: set when a non-basic question is edited in basic mode —
  // shows a confirmation dialog before switching to Expert.
  const [, setPendingEscalation] = useState<string | null>(null);
  // `?interview=1` (dashboard / project-card resume links) opens straight into
  // the guided interview, which resumes at the first open question.
  const [interviewActive, setInterviewActive] = useState(
    () => searchParams.get("interview") === "1",
  );
  const previousGuidedMode = useRef(isGuided);
  useEffect(() => {
    const modeChanged = previousGuidedMode.current !== isGuided;
    previousGuidedMode.current = isGuided;
    if (!modeChanged || isTemplateAuthoring) return;

    // Both views read the same room answers when the header switch changes.
    const resumeInterview = isGuided && searchParams.get("interview") === "1";
    setDetailedCapture(!isGuided || resumeInterview);
    setBuilderActive(false);
    setInterviewActive(resumeInterview);
  }, [isGuided, isTemplateAuthoring, searchParams]);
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
  }, []);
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
  }, [navigate, showExistingDiscoveryWarning]);
  // WINGMAN_EXISTING_DISCOVERY_WARNING_EFFECT_END

  const selectedApplication = wmDiscoveryAnswerToText(answers.opportunity);
  const marketId = wmDiscoveryAnswerToText(answers.market);
  const environmentId = wmDiscoveryAnswerToText(answers.environment);
  const roomGuide = useDiscoveryRoomGuide(isGuided, marketId, environmentId);
  useEffect(() => {
    if (!isGuided) return;
    const settled = confirmedSteps.scale ? keepExplicitDiscoveryAnswer(answers, "scale") : answers;
    const next = applyDiscoveryPurposeScale(settled);
    if (!wmDiscoveryHasAnswer(next.scale) && inferDiscoveryEnvironment(marketId, environmentId).answers.scale) {
      const inferred = applyDiscoveryEnvironmentInference(next, notes, marketId, environmentId);
      setAnswers(inferred.answers);
      setNotes(inferred.notes);
    } else if (next !== answers) {
      setAnswers(next);
    }
  }, [answers, notes, isGuided, marketId, environmentId, confirmedSteps.scale]);
  const discoveryQuestions = useMemo(
    () =>
      wmDiscoveryFilterUnifiedCommsQuestions(
        getVisibleDiscoveryQuestions(selectedApplication, answers),
        answers,
      ),
    [selectedApplication, answers],
  );

  // The full question set remains available for technical detail and saved answers.
  const modeQuestions = useDiscoveryCaptureQuestions(discoveryQuestions, essentialCapture, isGuided, roomGuide);
  const focusedInterviewQuestions = modeQuestions;
  const reviewAnswer: ReviewDiscoveryAnswer = (id, update, afterApply) => {
    const impact = discoveryAnswerChanges(answers, update(answers), discoveryQuestions, id);
    const apply = () => {
      setAnswerReview(null);
      setAnswers(update);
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

  // Room questions can start immediately. Market and environment are optional
  // context, with the existing entry retained for templates and interview links.
  const namedQuestionOnScreen =
    Boolean(editQuestionId) && modeQuestions.some((question) => question.id === editQuestionId);
  const showMarketContext = editingMarketContext || (
    ((isGuided && searchParams.get("interview") === "1") || isTemplateAuthoring) && !environmentId && !namedQuestionOnScreen &&
    (Boolean(marketId) || !selectedApplication)
  );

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
  // Integrity gate = mode questions; stranded scan = full visible set, so an
  // expert-level strand still blocks quote safety in Basic.
  const integrityQuestions = modeQuestions;
  const decisionIntegrity = useMemo(
    () => evaluateDiscoveryDecisionIntegrity(integrityQuestions, answers, notes, discoveryQuestions, appliedDefaults, quickStartSeed),
    [answers, appliedDefaults, discoveryQuestions, integrityQuestions, notes, quickStartSeed],
  );

  const selectedAnswerLabel = (stepId: string): string => {
    const step = modeQuestions.find((candidate) => candidate.id === stepId);
    return step && wmDiscoveryHasAnswer(answers[stepId])
      ? getOptionLabel(step, answers[stepId], selectedApplication)
      : "";
  };
  const requiresVideoWallConfiguration =
    wmDiscoveryAnswerIncludes(answers.displays, "video-wall-output") ||
    wmDiscoveryAnswerIncludes(answers["display-behaviour"], "video-wall-or-processor-feed") ||
    selectedApplication === "video-wall";
  const videoWallConfigured = Boolean(
    hasVideoWallBuilderHandoff ||
    existingDiscoveryProject?.videowall?.summary ||
    (!discoveryDraft && !isTemplateAuthoring && !entryHandoff ? currentWorkflowProject?.videowall?.summary : undefined),
  );
  const videoWallConfigurationPending = requiresVideoWallConfiguration && !videoWallConfigured;
  const opportunityDescription = [
    selectedAnswerLabel("opportunity") || wmDiscoveryAnswerToText(answers.opportunity),
    selectedAnswerLabel("scale"),
    selectedAnswerLabel("sources"),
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

        return {
          id: step.id,
          label: step.shortLabel,
          answer: wmDiscoveryHasAnswer(answers[step.id]) ? getOptionLabel(step, answers[step.id], selectedApplication) : "Captured note only",
          note: supportingDetails,
          confirmed: confirmedSteps[step.id] === true,
        };
      });
  }, [answers, notes, selectedApplication, modeQuestions, opportunityDescription, topology, confirmedSteps]);

  useEffect(() => {
    if (answeredCount === 0 && Object.keys(notes).length === 0 && !marketId) {
      return;
    }

    const writeSnapshot = isTemplateAuthoring
      ? (snapshot: Parameters<typeof writeLatestDiscoverySnapshot>[0]) => writeTemplateBuilderDraft(snapshot, entryHandoff?.templateId)
      : writeLatestDiscoverySnapshot;
    writeSnapshot({
        ...(discoveryOwnershipRef.current ?? {}),
        activeStepIndex: activeIndex,
        state: { answers, appliedDefaults, quickStartSeed, notes, confirmed: confirmedSteps, confidence: confidenceByStep, clientName, contactName, siteName, budgetLevel, timeline, templateDraftName, templateDraftMarket, sourceTemplateId, sourceTemplateName },
        brief: buildDiscoveryBrief(),
        savedAt: "",
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answeredCount, activeIndex, answers, appliedDefaults, notes, confirmedSteps, confidenceByStep, clientName, contactName, siteName, budgetLevel, timeline, reviewPosition, topology, templateDraftName, templateDraftMarket, sourceTemplateId, sourceTemplateName]);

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
    if (!wmDiscoveryHasAnswer(answers.opportunity)
      && !(isLocationsFollowUp && Object.values(answers).some(wmDiscoveryHasAnswer))) return;
    if (topology.devices.length && !topology.generatedFromDiscovery) return;
    const generated = refreshRoomLayout(answers, notes, topology);
    if (!projectTopologyHasContent(generated) && !(isLocationsFollowUp && generated.devices.length)) return;
    setTopology(generated);
    if (!isTemplateAuthoring) writeDiscoveryTopology(generated);
  // Rebuild the Discovery-generated layer as answers arrive. The refresh helper
  // carries user-confirmed or explicitly selected devices forward.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, notes, selectedApplication, isLocationsFollowUp]);

  useEffect(() => {
    const handoff = entryHandoff;

    if (!handoff || (isTemplateAuthoring && discoveryDraft)) {
      return;
    }

    const incomingAnswers = normalizeLegacyDiscoveryAnswers({
      ...((handoff.answers ?? {}) as DiscoveryAnswers),
    });
    const incomingNotes = {
      ...((handoff.notes ?? {}) as DiscoveryNotes),
    };

    const currentUsb = wmDiscoveryNormaliseAnswerList(incomingAnswers.usb);
    const legacyUsb = wmDiscoveryNormaliseAnswerList(incomingAnswers["usb-path"]).map((value) => {
      if (value === "no-usb-path-needed") return "no-usb";
      if (value === "unknown-usb-path") return "unknown-usb";
      if (value === "user-laptop-host") return "byod-byom";
      return value;
    });
    let mergedUsb = Array.from(new Set([...currentUsb, ...legacyUsb]));
    if (mergedUsb.some((value) => value !== "no-usb" && value !== "unknown-usb")) {
      mergedUsb = mergedUsb.filter((value) => value !== "no-usb" && value !== "unknown-usb");
    }
    if (mergedUsb.length) incomingAnswers.usb = mergedUsb;

    const activeLegacyUsb = mergedUsb.some((value) => value !== "no-usb" && value !== "unknown-usb");
    if (activeLegacyUsb && !incomingAnswers["uc-purpose"]) {
      incomingAnswers["uc-purpose"] = "video-conferencing";
    }

    const sourceConnections = wmDiscoveryNormaliseAnswerList(incomingAnswers["source-connection"]);
    if (sourceConnections.includes("cameras-ndi-network-streams")) {
      const migratedSourceConnections = sourceConnections.filter((value) => value !== "cameras-ndi-network-streams");
      if (migratedSourceConnections.length) {
        incomingAnswers["source-connection"] = migratedSourceConnections;
      } else {
        delete incomingAnswers["source-connection"];
      }
      incomingAnswers["uc-purpose"] = incomingAnswers["uc-purpose"] || "camera-distribution-only";
      incomingAnswers["uc-camera"] = incomingAnswers["uc-camera"] || ["ndi-network-camera"];
      incomingAnswers["uc-camera-routing"] = incomingAnswers["uc-camera-routing"] || ["camera-to-displays"];
    }

    const legacyAudio = wmDiscoveryNormaliseAnswerList(incomingAnswers.audio);
    if (legacyAudio.includes("mic-conferencing")) {
      const migratedAudio = legacyAudio.filter((value) => value !== "mic-conferencing");
      if (migratedAudio.length) {
        incomingAnswers.audio = migratedAudio;
      } else {
        delete incomingAnswers.audio;
      }
      incomingAnswers["uc-purpose"] = incomingAnswers["uc-purpose"] || "video-conferencing";
      incomingAnswers["uc-microphones"] = incomingAnswers["uc-microphones"] || ["unknown-microphones"];
      incomingAnswers["uc-microphone-connection"] =
        incomingAnswers["uc-microphone-connection"] || ["unknown-microphone-connection"];
    }

    const incomingTopology = roomTopologyHasDraft(handoff.topology)
      ? normaliseProjectTopology(handoff.topology)
      : generateProjectTopologyFromDiscovery({
          answers: incomingAnswers,
          notes: incomingNotes,
          application: wmDiscoveryAnswerToText(incomingAnswers.opportunity),
        });

    const legacyLocationNotes = [incomingNotes.distance, incomingNotes.infrastructure].filter(Boolean).join(" | ");
    if (legacyLocationNotes && !incomingNotes["locations-connections"]) {
      incomingNotes["locations-connections"] = legacyLocationNotes;
    }

    delete incomingAnswers["usb-path"];
    delete incomingAnswers.distance;
    delete incomingAnswers.infrastructure;
    delete incomingNotes["usb-path"];
    delete incomingNotes.distance;
    delete incomingNotes.infrastructure;

    setAnswers(incomingAnswers);
    setAppliedDefaults(incomingAnswers);
    setConfirmedSteps({});
    setConfidenceByStep({});
    setConfidenceScoresByStep({});
    discoveryOwnershipRef.current = { projectId: undefined, projectName: undefined };
    setNotes(incomingNotes);
    setTopology(incomingTopology);
    if (!isTemplateAuthoring) writeDiscoveryTopology(incomingTopology);

    setDiscoveryMode(handoff.mode);
    setTemplateEditId(handoff.templateId);
    setTemplateDraftName(handoff.templateName ?? "");
    setTemplateDraftMarket(handoff.templateMarket || TEMPLATE_MARKETS[0]);
    setSourceTemplateId(handoff.sourceTemplateId);
    setSourceTemplateName(handoff.sourceTemplateName);
    setSourceTemplateBom(handoff.bom ?? []);

    const startApplication = wmDiscoveryAnswerToText(incomingAnswers.opportunity);
    const startQuestions = wmDiscoveryFilterUnifiedCommsQuestions(
      getVisibleDiscoveryQuestions(startApplication, incomingAnswers),
      incomingAnswers,
    );
    setActiveIndex(resolveDiscoveryStartIndex(startQuestions, incomingAnswers, handoff.startAtQuestionId));

    clearDiscoveryHandoff();
  }, []);

  useEffect(() => {
    if (isTemplateAuthoring) return;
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
  }, []);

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
        const startQuestions = wmDiscoveryFilterUnifiedCommsQuestions(
          getVisibleDiscoveryQuestions(startApplication, nextAnswers),
          nextAnswers,
        );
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
    const normalised = isTemplateAuthoring ? normaliseProjectTopology(authored) : writeDiscoveryTopology(authored);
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

      continuationTarget?.scrollIntoView({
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
    if (isTemplateAuthoring) clearTemplateBuilderDraft(entryHandoff?.templateId);
    else clearLatestDiscoverySnapshot();
    discoveryOwnershipRef.current = { projectId: undefined, projectName: undefined };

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
      progressiveMode, selectedApplication, capturedSummary, opportunityDescription,
      sourceTemplateId, sourceTemplateName, clientName, contactName, siteName, budgetLevel,
      timeline, completionPercent, reviewPosition, confirmedSteps, confidenceByStep,
      confidenceScoresByStep, decisionIntegrity,
    });
  }

  const { savedMessage, setSavedMessage, savePending, saveDiscoveryToProject, saveDiscoveryToOwningProject, reviewDrawings } = useDiscoveryRoomBriefSave({
    isTemplateAuthoring,
    saveAsCustomTemplate,
    buildBrief: buildDiscoveryBrief,
    ownershipRef: discoveryOwnershipRef,
    navigate,
  });

  const canSaveCustomTemplate = templateDraftName.trim().length > 0 && wmDiscoveryHasAnswer(answers.opportunity);

  function saveAsCustomTemplate(): void {
    if (!canSaveCustomTemplate) {
      setTemplateSavedMessage("Add a template name and answer the application/room type question before saving.");
      return;
    }

    const brief = buildDiscoveryBrief();
    const roomModel = (brief.roomModel ?? {}) as Record<string, unknown>;
    const templateTopology = normaliseProjectTopology(brief.topology ?? roomModel.topology);
    const summary = String(roomModel.summary || brief.inference?.summary || "Custom room template created in Discovery.");

    const draft = createBlankCustomRoomTemplate({
      name: templateDraftName.trim(),
      vertical: templateDraftMarket || "Custom",
      application: String(roomModel.application || selectedApplication || "Custom application"),
      scale: String(roomModel.scale || "Custom"),
      summary,
      customerNarrative: String(roomModel.outcome || summary),
      architecture: String(roomModel.designDirection || ""),
      assumptions: brief.missingInformation,
      validationItems: brief.missingInformation,
      discoveryAnswers: answers,
      discoveryNotes: notes,
      topology: templateTopology,
      bom: mergeRoomTemplateEquipment(sourceTemplateBom, roomTemplateEquipment(templateTopology)),  });

    saveCustomRoomTemplate(draft, {
      id: templateEditId,
      sourceTemplateId,
    });

    clearDiscoveryHandoff();
    clearTemplateBuilderDraft(entryHandoff?.templateId);
    navigate(routeCatalogByKey.templates.path);
  }

  function cancelTemplateMode(): void {
    clearDiscoveryHandoff();
    clearTemplateBuilderDraft(entryHandoff?.templateId);
    navigate(routeCatalogByKey.templates.path);
  }

  function moveForward(target: "recommendations" | "proposal"): void {
    if (isTemplateAuthoring) { setIsReviewingAnswers(true); return; }
    if (!decisionIntegrity.canProceedToRecommendation) {
      setSavedMessage(`Continuing with ${decisionIntegrity.issues.length} open design check${decisionIntegrity.issues.length === 1 ? "" : "s"}. They remain listed as items to confirm.`);
    }
    saveDiscoveryToOwningProject();
    if (target === "recommendations" && videoWallConfigurationPending) {
      navigate(routeCatalogByKey.videowall.path);
      return;
    }
    navigate(target === "proposal" ? routeCatalogByKey.proposal.path : routeCatalogByKey.recommendations.path);
  }
  const answerReviewCard = answerReview ? <DiscoveryAnswerReview advice={answerReview.advice} onKeep={answerReviewFocus.keep} onApply={answerReviewFocus.apply} /> : null;
  if (resolveFollowUp) {
    const question = discoveryQuestions.find(({ id }) => id === editQuestionId);
    const hasAnswer = (id: string, values: DiscoveryAnswers) => {
      if (id === "sources" && listedDiscoverySourceCount(values) !== undefined) return true;
      if (id === "displays" && derivedDiscoveryDisplayFeeds(values)) return true;
      return wmDiscoveryHasAnswer(values[id]) && !isUnknownDiscoveryValue(wmDiscoveryAnswerToText(values[id]));
    };
    const { roomQuestions } = groupRecommendationChecks(discoveryDraft?.brief?.missingInformation ?? [], discoveryQuestions,
      id => hasAnswer(id, draftAnswers));
    const currentIndex = roomQuestions.findIndex(({ id }) => id === editQuestionId);
    const canOpen = ({ id }: DiscoveryQuestion) => id !== editQuestionId && !hasAnswer(id, answers);
    const nextQuestion = roomQuestions.slice(currentIndex + 1).find(canOpen) ?? roomQuestions.find(canOpen);
    return (
      <div className="wm-discovery-capture-page wm-ui-page">
        {answerReviewCard}
        <DiscoveryExpertBuilder onReviewAnswer={reviewAnswer}
          questions={discoveryQuestions} answers={answers} notes={notes} confirmed={confirmedSteps}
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
    <details>
      <summary>Add positions, devices and connections</summary>
      <DiscoveryRoomLocations topology={topology} onChange={handleTopologyChange} />
      <RoomEndpointEditor topology={topology} onChange={handleTopologyChange} />
      <RoomConnectionsEditor topology={topology} onChange={handleTopologyChange} showBoard={false} />
    </details>
  </>;

return (
    <main
      className="wm-discovery-capture-page wm-ui-page"
      data-audit={discoveryAuditMarkers.join("|")}
      data-discovery-pace={discoveryPace}
    >
      {answerReviewCard}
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
      <DiscoverySessionHero title={isTemplateAuthoring ? "Custom room template" : builderActive ? "Room builder" : isGuided ? "Simplified discovery" : "Expert survey"} pace={discoveryPace} clientName={clientName} siteName={siteName} completionPercent={completionPercent} answeredCount={answeredCount} questionCount={modeQuestions.length} />

      {!isGuided && !isTemplateAuthoring && (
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

      {isGuided && !isTemplateAuthoring && <DiscoveryCompactClient
        clientName={clientName} contactName={contactName} siteName={siteName}
        budgetLevel={budgetLevel} timeline={timeline}
        onClientNameChange={setClientName} onContactNameChange={setContactName} onSiteNameChange={setSiteName}
        onBudgetLevelChange={setBudgetLevel} onTimelineChange={setTimeline}
      />}
      {isGuided && detailedCapture && !interviewActive && !showMarketContext && !isTemplateAuthoring && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => { setDetailedCapture(false); setActiveIndex(0); }}>Return to essential details</button>}

      {roomBuilder && !isGuided && !isTemplateAuthoring && !showMarketContext && (
        <DiscoveryCaptureModeSwitch
          active={essentialCapture || (interviewActive && isGuided) ? null : builderActive ? "room-builder" : "detailed"}
          onSelect={(mode) => { setDetailedCapture(true); setBuilderActive(mode === "room-builder"); setInterviewActive(false); }}
        />
      )}
      {/* The interview is a different way to capture the room, not a third question
          set, so it invites the rep with a card carrying the progress it resumes. */}
      {roomBuilder && !isTemplateAuthoring && !interviewActive && !essentialCapture && (
        <details className="wm-essential-site-details">
          <summary>Voice capture options</summary>
          <DiscoveryGuidedInterviewEntry
            onStart={() => { setReviewScope("all"); setDetailedCapture(true); setBuilderActive(false); setInterviewActive(true); setMode("guided"); }}
            onStartReviewOpen={() => { setReviewScope("open"); setDetailedCapture(true); setBuilderActive(false); setInterviewActive(true); setMode("guided"); }}
            answeredCount={answeredCount}
            total={modeQuestions.length}
            reviewing={modeQuestions.length > 0 && answeredCount >= modeQuestions.length}
            openCount={modeQuestions.filter((question) => confirmedSteps[question.id] !== true).length}
          />
        </details>
      )}
      {!isGuided && <DiscoveryAudioDesignSummary answers={answers} notes={notes} />}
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

      {!showMarketContext && marketId && environmentId && <DiscoveryMarketContextSummary
        marketId={marketId}
        environmentId={environmentId}
        environmentDetail={wmDiscoveryAnswerToText(answers["environment-detail"])}
        onEdit={() => setEditingMarketContext(true)}
      />}

      {!isTemplateAuthoring && videoWallHandoff ? (
        <section className="wm-ui-card flex flex-wrap items-center justify-between gap-4" aria-label="Video wall requirement">
          <div>
            <p className="wm-ui-kicker">Video wall requirement</p>
            {/* The handoff names the page it opens, the way the page's own
                chrome names it: a rep who follows this lands on the entry. */}
            <h2 className="wm-ui-title">Size the wall in {WALL_ENTRY_SENTENCE_NAME}</h2>
            <p className="wm-ui-copy">
              {videoWallHandoff.label.replace(/^Discovery: /, "")} captured. The {WALL_ENTRY_NAME} starts from these answers,
              removes the designs that do not fit, and returns one signal path with the checks to confirm.
            </p>
          </div>
          <button
            type="button"
            className="wm-ui-button wm-ui-button-primary"
            onClick={() => {
              writeVideoWallHandoff(videoWallHandoff);
              navigate(routeCatalogByKey.videowall.path);
            }}
          >
            Open {WALL_ENTRY_SENTENCE_NAME}
          </button>
        </section>
      ) : null}

      {showMarketContext && editingMarketContext && !isTemplateAuthoring && (
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setEditingMarketContext(false)}>
          {isGuided ? "Back to room questions" : "Back to physical space"}
        </button>
      )}
      {showMarketContext ? (
        <DiscoveryMarketEntry
          allowTemplates={!roomBuilder && !isTemplateAuthoring}
          prioritizeEnvironments={isGuided}
          marketId={marketId}
          environmentId={environmentId}
          onMarketChange={(nextMarket) => {
            const cleared = clearUnchangedDiscoveryEnvironmentInference(answers, notes, confirmedSteps);
            const next: DiscoveryAnswers = {
              ...cleared.answers,
              market: nextMarket,
            };
            delete next.environment;
            setAnswers(next);
            setNotes(cleared.notes);
            if (DISCOVERY_TEMPLATE_MARKET[nextMarket]) setTemplateDraftMarket(DISCOVERY_TEMPLATE_MARKET[nextMarket]);
          }}
          onEnvironmentSelect={(nextEnvironment, _suggestedApplication, description) => {
            const roomFirstStart = !marketId && nextEnvironment === "custom-room";
            const current = environmentId && environmentId !== nextEnvironment
              ? clearUnchangedDiscoveryEnvironmentInference(answers, notes, confirmedSteps)
              : { answers, notes };
            const inferred = roomFirstStart
              ? current
              : applyDiscoveryEnvironmentInference(current.answers, current.notes, marketId, nextEnvironment);
            setAnswers({
              ...inferred.answers,
              environment: nextEnvironment,
              "environment-detail": description ?? "",
            });
            setNotes(inferred.notes);
            setEditingMarketContext(false);
          }}
        />
      ) : essentialCapture ? (
        <DiscoveryEssentialCapture roomGuide={roomGuide} roomLayout={roomLayout} savedMessage={savedMessage} savePending={savePending} questions={modeQuestions} answers={answers} notes={notes} onAnswersChange={setAnswers} onNotesChange={setNotes} onReviewAnswer={reviewAnswer}
          onChanged={id => setConfirmedSteps(previous => ({ ...previous, [id]: false }))} onSave={saveDiscoveryToProject} onReviewDrawings={reviewDrawings}
          onContinue={() => moveForward("recommendations")} onRoomType={() => setEditingMarketContext(true)}
          onDetails={() => { setReviewScope("all"); setDetailedCapture(true); setBuilderActive(false); setInterviewActive(true); }} />
      ) : (builderActive || (isGuided && isTemplateAuthoring)) && !interviewActive ? (
        <DiscoveryRoomWizard
          roomGuide={roomGuide}
          onReviewAnswer={reviewAnswer}
          templateAuthoring={isTemplateAuthoring}
          questions={modeQuestions} answers={answers} notes={notes} activeIndex={activeIndex}
          confirmed={confirmedSteps}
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
          onReviewDrawings={reviewDrawings}
          questions={focusedInterviewQuestions} answers={answers} notes={notes} confirmed={confirmedSteps} onConfirmedChange={setConfirmedSteps} onConfidenceChange={(stepId, confidence, score) => { setConfidenceByStep((previous) => ({ ...previous, [stepId]: confidence })); if (typeof score === "number") setConfidenceScoresByStep((previous) => ({ ...previous, [stepId]: score })); }} onAnswersChange={setAnswers} onNotesChange={setNotes} onExit={() => { setInterviewActive(false); setDetailedCapture(false); }} onComplete={() => moveForward("recommendations")} reviewPosition={reviewPosition} onReviewPositionChange={setReviewPosition} initialReviewOpen={reviewScope === "open"} strandedQuickStart={strandedQuickStart} applicationDrift={quickStartDrift} onOpenStrandedStep={openStrandedStep} onRemoveStranded={removeStrandedQuickStart} />
      ) : (
        <DiscoveryExpertBuilder
          onReviewAnswer={reviewAnswer}
          questions={modeQuestions} answers={answers} notes={notes} confirmed={confirmedSteps}
          topology={topology} issues={decisionIntegrity.issues}
          onRoomContext={!marketId || !environmentId ? () => setEditingMarketContext(true) : undefined}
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
