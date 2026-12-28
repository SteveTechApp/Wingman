import { isDiscoveryResolveFollowUp } from "../lib/discoveryResume";
import { readTemplateBuilderDraft, readTemplateRouteReviewRoomBuilderSession } from "./discovery/discoveryTemplateDraft";
import { discoveryEntryDraft } from "./discovery/discoveryEntryDraft";
import { useCallback, useRef, useState } from "react";
import { useUiMode } from "../data/uiMode";
import { useSearchParams } from "react-router-dom";
import { getCurrentWorkflowProject, readProjectStore } from "../features/projects";
import { readLatestDiscoverySnapshot, resolveDiscoverySnapshotProject } from "../data/workflowHandoff";
import { readDiscoveryHandoff, type DiscoveryHandoff } from "../lib/discoveryTemplateHandoff";
import type { DiscoveryAnswers, DiscoveryNotes } from "./discovery/discoveryTypes";
import { type RoomWizardStage } from "./discovery/DiscoveryRoomWizard";

function readRoomWizardStage(value: unknown): RoomWizardStage | undefined {
  return value === "questions" || value === "equipment" || value === "review" ? value : undefined;
}

/** True only for the load that came from the browser's reload action. */
function isReloadNavigation(): boolean {
  if (typeof performance === "undefined") return false;
  const entry = typeof performance.getEntriesByType === "function"
    ? performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined
    : undefined;
  if (entry) return entry.type === "reload";
  const legacy = (performance as Performance & { navigation?: { type?: number } }).navigation;
  return legacy?.type === 1;
}

export function useDiscoveryEntry(roomBuilder: boolean, templateHandoff?: DiscoveryHandoff) {
  const { isGuided, setMode } = useUiMode();
  const [searchParams] = useSearchParams();
  const routeReview = searchParams.get("routeReview") === "1";
  const interviewRequested = searchParams.get("interview") === "1";
  const routeReviewProject = routeReview && searchParams.has("projectId");
  const reloadNavigation = isReloadNavigation();
  const [entry] = useState<{
    handoff?: DiscoveryHandoff;
    resumedRouteReviewStage?: RoomWizardStage;
    resumedRouteReviewActiveIndex?: number;
    resumedRouteReviewEditScale?: boolean;
  }>(() => {
    if (templateHandoff) return { handoff: templateHandoff };
    if (routeReviewProject) return {};
    const fresh = readDiscoveryHandoff();
    if (fresh) return { handoff: fresh };
    const session = routeReview ? readTemplateRouteReviewRoomBuilderSession() : null;
    return session ? {
      handoff: session.handoff,
      resumedRouteReviewStage: session.stage,
      ...(session.activeStepIndex !== undefined ? { resumedRouteReviewActiveIndex: session.activeStepIndex } : {}),
      ...(session.builderEditScale !== undefined ? { resumedRouteReviewEditScale: session.builderEditScale } : {}),
    } : {};
  });
  const entryHandoff = entry.handoff;
  const routeReviewTemplateId = routeReview && !routeReviewProject ? entryHandoff?.routeReviewTemplateId : undefined;
  const [routeReviewHandoffApplied, setRouteReviewHandoffApplied] = useState(!routeReviewTemplateId);
  const isTemplateAuthoring = Boolean(entryHandoff && entryHandoff.mode !== "standard");
  const isTemplateAuthoringOnMount = useRef(isTemplateAuthoring);
  const editQuestionId = searchParams.get("edit")?.trim() ?? "";
  const resolveFollowUp = !isTemplateAuthoring && isDiscoveryResolveFollowUp(searchParams);
  const isLocationsFollowUp = resolveFollowUp && editQuestionId === "locations-connections";
  const [discoveryDraft] = useState(() => {
    if (isTemplateAuthoring) return readTemplateBuilderDraft(entryHandoff?.templateId);
    if (entryHandoff) return null;
    const snapshot = readLatestDiscoverySnapshot();
    const projectId = searchParams.get("projectId");
    // A reload returns to the open room builder draft even when a different
    // project with its own saved brief is still in the store. The draft names
    // no project when the rep started a new room; it is still the work the
    // reloaded page was showing.
    if (!projectId && !interviewRequested && !editQuestionId && reloadNavigation
      && snapshot?.state.builderActive === true) return snapshot;
    // The address and the project store decide together: with no project in the
    // address the active project's capture still beats a draft that names none.
    return discoveryEntryDraft({
      snapshot,
      projectId,
      store: readProjectStore(),
    });
  });
  const draftState = discoveryDraft?.state ?? {};
  const expertRequested = searchParams.get("expert") === "1";
  const storedBuilderStage = readRoomWizardStage(draftState.builderStage);
  // Resume, project and edit links ask OpportunitiesPage to switch to Expert
  // after its first render. The saved builder still restores when that switch
  // is pending, and a reload restores it even if the stored UI mode was Guided.
  const resumeEntryForcesUnguided = !interviewRequested && searchParams.get("roomFlow") !== "purpose"
    && ["projectId", "edit", "resume"].some(key => searchParams.has(key));
  // A draft saved with the room builder open resumes at that stage and row.
  // Only a reload skips the existing-Discovery warning; another entry still
  // offers the warning and its Start new project choice.
  const restoresStoredBuilder = roomBuilder && !entryHandoff && !interviewRequested && !editQuestionId
    && draftState.builderActive === true
    && (expertRequested || !isGuided || resumeEntryForcesUnguided || reloadNavigation);
  const reloadRestoresStoredBuilder = restoresStoredBuilder && reloadNavigation;
  // A project route-review link opens at equipment. Its own reload resumes the
  // stage and row saved by that open builder, just as the shared draft does.
  const reloadRestoresRouteReviewPosition = routeReviewProject && draftState.builderActive === true && reloadNavigation;
  const [builderActive, setBuilderActive] = useState(() =>
    routeReview
    || (roomBuilder && isTemplateAuthoring && !searchParams.has("edit") && !interviewRequested)
    || restoresStoredBuilder
  );
  const resumedRouteReviewStage = readRoomWizardStage(entry.resumedRouteReviewStage);
  const resumedRouteReviewActiveIndex = entry.resumedRouteReviewActiveIndex;
  const [builderStage, setBuilderStage] = useState<RoomWizardStage>(() => routeReview
    ? resumedRouteReviewStage ?? (reloadRestoresRouteReviewPosition ? storedBuilderStage : undefined) ?? "equipment"
    : storedBuilderStage ?? "questions");
  const closeRoomBuilder = useCallback(() => { setBuilderActive(false); setBuilderStage("questions"); }, []);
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
  const hasDiscoveryEntryIntent =
    routeReviewProject ||
    Boolean(editQuestionId) ||
    searchParams.get("resume") === "project" ||
    Boolean(entryHandoff) ||
    reloadRestoresStoredBuilder ||
    hasSessionDiscoveryHandoff ||
    hasExplicitResumeIntent;
  const hasIntentionalDiscoveryEntry = interviewRequested || hasDiscoveryEntryIntent;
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
  return {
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
  };
}
