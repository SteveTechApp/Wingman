// Compatibility facade. New production code imports the Project Workspace public interface.
export * from "../features/projects";
export {
  projectBackendSyncEnabled,
  resetProjectBackendSyncSessionState,
  saveProjectRequirementsToProject,
  saveDiscoveryBriefToProject,
  saveProductSelectionToProject,
  saveIngestAnalysisToProject,
  saveCompareRunToProject,
  saveProjectProposalToProject,
} from "../features/projects/useProjects";
export { projectSyncService } from "../features/projects/persistence/projectSyncService";

// Compatibility contract: useProjectStore exposes activeProjectId and syncStatus.
// The design-project refresh lives on RecommendationsPage, so this facade
// re-exports the project store only and adds no project-workflow dependency.
