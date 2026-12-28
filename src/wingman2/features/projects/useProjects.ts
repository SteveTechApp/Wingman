import { useCallback, useEffect, useState } from "react";
import type { ProjectStoreSnapshot } from "./model/projectTypes";
import { projectRepository } from "./persistence/projectRepository";
import { projectSyncService } from "./persistence/projectSyncService";
import { readProjectStore, writeProjectStore } from "./persistence/projectRuntime";
import { createProjectLifecycleCommands, projectHasWorkflowData } from "./commands/projectLifecycle";
import { createDiscoveryCommands } from "./commands/discoveryCommands";
import { createRecommendationCommands } from "./commands/recommendationCommands";
import { createCompareCommands } from "./commands/compareCommands";
import { createProposalCommands } from "./commands/proposalCommands";
export { projectHasWorkflowData, readProjectStore, writeProjectStore };
export function projectWorkspaceIsRemote() { return projectSyncService.storageMode().kind === "remote"; }
export function projectBackendSyncEnabled() { return projectSyncService.enabled(); }
export async function hydrateProjectStoreFromBackend() { return projectSyncService.hydrate(); }
export function resetProjectBackendSyncSessionState() { projectSyncService.resetSession(); }
export const projectCommandContext = { read: readProjectStore, write: writeProjectStore, now: () => new Date().toISOString(), createId: (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createAuditId: () => `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` };
export const projectLifecycle = createProjectLifecycleCommands(projectCommandContext);
type DiscoveryCommands = ReturnType<typeof createDiscoveryCommands>;
type RecommendationCommands = ReturnType<typeof createRecommendationCommands>;
type CompareCommands = ReturnType<typeof createCompareCommands>;
type ProposalCommands = ReturnType<typeof createProposalCommands>;
type ProjectCommands = { discovery: DiscoveryCommands; recommendations: RecommendationCommands; compare: CompareCommands; proposals: ProposalCommands };
let projectCommands: ProjectCommands | null = null;
function getProjectCommands(): ProjectCommands {
  projectCommands ??= {
    discovery: createDiscoveryCommands(projectCommandContext, projectLifecycle),
    recommendations: createRecommendationCommands(projectCommandContext, projectLifecycle),
    compare: createCompareCommands(projectCommandContext, projectLifecycle),
    proposals: createProposalCommands(projectCommandContext, projectLifecycle),
  };
  return projectCommands;
}
export const { resetProjectStore, copyStoredProject, deleteStoredProject, copyStoredProposalDraft, deleteStoredProposalDraft, getActiveProject, getCurrentWorkflowProject, setActiveProjectId, upsertStoredProject, replaceStoredProject, updateStoredProject } = projectLifecycle;
export function clearActiveProject() { setActiveProjectId(null); }
export function saveDiscoveryBriefToProject(...args: Parameters<DiscoveryCommands["saveDiscoveryBriefToProject"]>) { return getProjectCommands().discovery.saveDiscoveryBriefToProject(...args); }
export function productSelectionsFromVideowallSummary(...args: Parameters<DiscoveryCommands["productSelectionsFromVideowallSummary"]>) { return getProjectCommands().discovery.productSelectionsFromVideowallSummary(...args); }
export function saveVideowallToProject(...args: Parameters<DiscoveryCommands["saveVideowallToProject"]>) { return getProjectCommands().discovery.saveVideowallToProject(...args); }
export function recordWallInstallDetail(...args: Parameters<DiscoveryCommands["recordWallInstallDetail"]>) { return getProjectCommands().discovery.recordWallInstallDetail(...args); }
export function reconfirmWallSurveyReview(...args: Parameters<DiscoveryCommands["reconfirmWallSurveyReview"]>) { return getProjectCommands().discovery.reconfirmWallSurveyReview(...args); }
export function saveIngestAnalysisToProject(...args: Parameters<DiscoveryCommands["saveIngestAnalysisToProject"]>) { return getProjectCommands().discovery.saveIngestAnalysisToProject(...args); }
export function saveRecommendationFeedback(...args: Parameters<RecommendationCommands["saveRecommendationFeedback"]>) { return getProjectCommands().recommendations.saveRecommendationFeedback(...args); }
export function saveProductSelectionToProject(...args: Parameters<RecommendationCommands["saveProductSelectionToProject"]>) { return getProjectCommands().recommendations.saveProductSelectionToProject(...args); }
export function saveProductSelectionToCurrentProject(...args: Parameters<RecommendationCommands["saveProductSelectionToCurrentProject"]>) { return getProjectCommands().recommendations.saveProductSelectionToCurrentProject(...args); }
export function removeProductSelectionFromProject(...args: Parameters<RecommendationCommands["removeProductSelectionFromProject"]>) { return getProjectCommands().recommendations.removeProductSelectionFromProject(...args); }
export function removeProductSelectionFromCurrentProject(...args: Parameters<RecommendationCommands["removeProductSelectionFromCurrentProject"]>) { return getProjectCommands().recommendations.removeProductSelectionFromCurrentProject(...args); }
export function createProjectForProductSelection(...args: Parameters<RecommendationCommands["createProjectForProductSelection"]>) { return getProjectCommands().recommendations.createProjectForProductSelection(...args); }
export function saveRecommendationEvidenceToProject(...args: Parameters<RecommendationCommands["saveRecommendationEvidenceToProject"]>) { return getProjectCommands().recommendations.saveRecommendationEvidenceToProject(...args); }
export function deleteCompareRunFromProject(...args: Parameters<CompareCommands["deleteCompareRunFromProject"]>) { return getProjectCommands().compare.deleteCompareRunFromProject(...args); }
export function saveCompareRunToProject(...args: Parameters<CompareCommands["saveCompareRunToProject"]>) { return getProjectCommands().compare.saveCompareRunToProject(...args); }
export function saveProjectProposalToProject(...args: Parameters<ProposalCommands["saveProjectProposalToProject"]>) { return getProjectCommands().proposals.saveProjectProposalToProject(...args); }
export function restoreProposalVersion(...args: Parameters<ProposalCommands["restoreProposalVersion"]>) { return getProjectCommands().proposals.restoreProposalVersion(...args); }
export function saveProposalVisualAsset(...args: Parameters<ProposalCommands["saveProposalVisualAsset"]>) { return getProjectCommands().proposals.saveProposalVisualAsset(...args); }
export function saveDealOutcome(...args: Parameters<ProposalCommands["saveDealOutcome"]>) { return getProjectCommands().proposals.saveDealOutcome(...args); }
export function saveProjectRequirementsToProject(...args: Parameters<ProposalCommands["saveProjectRequirementsToProject"]>) { return getProjectCommands().proposals.saveProjectRequirementsToProject(...args); }
export function getProjectSyncStatus(snapshot: ProjectStoreSnapshot = readProjectStore()) { return projectSyncService.status(snapshot); }
export function useProjectStore() { const [snapshot, setSnapshot] = useState<ProjectStoreSnapshot>(() => readProjectStore()); useEffect(() => { const refresh = () => setSnapshot(readProjectStore()); hydrateProjectStoreFromBackend().catch((error) => console.error("[wingman] projectStore: hydrateProjectStoreFromBackend failed", error)); return projectRepository.subscribe(refresh); }, []); const copyProject = useCallback((id: string) => copyStoredProject(id), []); const deleteProject = useCallback((id: string) => deleteStoredProject(id), []); const copyProposalDraft = useCallback((id: string) => copyStoredProposalDraft(id), []); const deleteProposalDraft = useCallback((id: string) => deleteStoredProposalDraft(id), []); const resetStore = useCallback(() => resetProjectStore(), []); return { projects: snapshot.projects, proposalDrafts: snapshot.proposalDrafts, activeProjectId: snapshot.activeProjectId ?? null, activeProject: getActiveProject(snapshot), syncStatus: getProjectSyncStatus(snapshot), copyProject, deleteProject, copyProposalDraft, deleteProposalDraft, resetStore }; }
