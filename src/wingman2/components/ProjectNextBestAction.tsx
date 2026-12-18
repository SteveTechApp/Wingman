import { Link } from "react-router-dom";
import { setActiveProjectId, type StoredProject } from "../data/projectStore";
import { projectNextBestAction } from "../lib/projectNextBestAction";

/**
 * One shared reading of a project's next action. Gallery cards make the whole
 * row a link; the dashboard and focused cards print it inside their existing
 * hit area, so the same text and attributes reach every surface.
 */
export function ProjectNextBestAction({
  project,
  variant = "gallery",
}: {
  project: StoredProject;
  variant?: "gallery" | "guided" | "dashboard";
}) {
  const action = projectNextBestAction(project);
  if (!action) return null;

  if (variant === "gallery") {
    return (
      <Link
        to={action.to}
        onClick={() => setActiveProjectId(project.id)}
        className="col-span-full grid gap-1 rounded-xl border p-3 text-xs wm-ui-card"
        data-testid="project-next-best-action"
        data-next-action-kind={action.kind}
        aria-label={`Next action for ${project.name}: ${action.label}. ${action.detail}`}
      >
        <span className="font-semibold wm-ui-copy">{action.label}</span>
        <span className="wm-ui-copy">{action.detail}</span>
      </Link>
    );
  }

  if (variant === "dashboard") {
    return (
      <div className="wm-reference-project-next">
        <span
          data-testid={action.kind === "discovery-resume" ? "dashboard-resume-position" : "project-next-best-action"}
          data-next-action-kind={action.kind}
        >
          {action.label} — {action.detail}
        </span>
      </div>
    );
  }

  return (
    <span
      className="grid gap-0.5 text-xs leading-5 text-slate-300"
      data-testid="project-next-best-action"
      data-next-action-kind={action.kind}
    >
      <span className="font-semibold text-cyan-200">{action.label}</span>
      <span>{action.detail}</span>
    </span>
  );
}
