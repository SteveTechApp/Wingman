import ProposalCompletionWizard from "../components/ProposalCompletionWizard";
import { Link, useSearchParams } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";
import { useProjectStore } from "../features/projects";

export function ProposalPageProjectMode() {
  const [search] = useSearchParams();
  const { activeProject, projects } = useProjectStore();
  const requestedProjectId = search.get("projectId");
  const project = requestedProjectId ? projects.find((entry) => entry.id === requestedProjectId) : activeProject;
  const visualPath = project
    ? `${routeCatalogByKey.proposalVisuals.path}?${new URLSearchParams({ projectId: project.id, "visual-step": "preview" })}`
    : routeCatalogByKey.proposalVisuals.path;
  return (
    <main
      className="wm-proposal-route-page wm-ui-page wingman-page-host"
      data-wingman-proposal-page="true"
    >
      <nav className="wm-ui-card flex flex-wrap gap-2 p-3" aria-label="Response tools">
        <span className="wm-ui-button wm-ui-button-primary" aria-current="page">Build response</span>
        <Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.ingest.path}>Decode a request</Link>
        <Link className="wm-ui-button wm-ui-button-secondary" to={visualPath}>Diagrams &amp; schematics{project?.visualAssets?.length ? ` (${project.visualAssets.length} saved)` : ""}</Link>
      </nav>
      <ProposalCompletionWizard />
    </main>
  );
}

export const ProposalPage = ProposalPageProjectMode;

export default ProposalPageProjectMode;
