import { routeCatalogByKey } from "../app/routeCatalog";
import type { ProjectStage, StoredProject } from "../data/projectStore";
import { discoveryResumeInfo, discoveryResumeUrl } from "./discoveryResume";
import { PROJECT_STALE_DAYS, projectDaysSinceUpdate } from "./projectFreshness";

/** Below this score the proposal wizard says the draft needs validation. */
export const PROPOSAL_READINESS_TARGET = 80;

export type ProjectNextBestActionKind =
  | "design-blockers"
  | "discovery-resume"
  | "proposal-readiness"
  | "stale"
  | "stage";

export type ProjectNextBestAction = {
  kind: ProjectNextBestActionKind;
  label: string;
  detail: string;
  to: string;
};

const STAGE_NEXT_STEP: Partial<Record<ProjectStage, { label: string; detail: string }>> = {
  Discovery: { label: "Continue discovery", detail: "Capture the room requirements and open questions." },
  "Competitor Compare": { label: "Review competitor match", detail: "Check the saved comparison against current data." },
  "Proposal Builder": { label: "Finish proposal and BOM", detail: "Create or update the proposal draft." },
  Recommendations: { label: "Review matched products", detail: "Choose the products for each system role." },
  Templates: { label: "Adapt the room template", detail: "Open the saved template and finish the room." },
  Support: { label: "Continue the support review", detail: "Resolve the open support checks." },
};

function cleanText(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function uniqueTexts(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const text = cleanText(value);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
}

/**
 * The design blockers stored with the project. The compiled design graph is
 * the latest read; the proposal's design revision is the fallback for records
 * saved before or without the graph.
 */
export function projectDesignBlockers(project: StoredProject): string[] {
  const publicationBlockers = uniqueTexts(project.designProject?.publication?.blockers);
  if (publicationBlockers.length) return publicationBlockers;
  const decisionBlockers = uniqueTexts(project.designProject?.decision?.blockers);
  if (decisionBlockers.length) return decisionBlockers;
  return uniqueTexts(project.proposal?.designRevision?.blockers);
}

export function projectProposalReadiness(project: StoredProject): number | null {
  const raw = project.proposal?.readinessScore;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function proposalUrl(project: StoredProject): string {
  return `${routeCatalogByKey.proposal.path}?projectId=${encodeURIComponent(project.id)}`;
}

function projectDetailUrl(project: StoredProject): string {
  return `${routeCatalogByKey.projects.path}/${project.id}`;
}

function projectWorkflowUrl(project: StoredProject): string {
  const resumeTo = cleanText(project.resumeTo);
  if (!resumeTo || resumeTo === routeCatalogByKey.projects.path) return projectDetailUrl(project);
  if (resumeTo === routeCatalogByKey.discovery.path) return discoveryResumeUrl(project.id);
  if (resumeTo === routeCatalogByKey.proposal.path) return proposalUrl(project);
  return resumeTo;
}

/** Send a design blocker to the workflow that clears it. */
function designBlockerDestination(project: StoredProject, blocker: string): string {
  const text = blocker.toLowerCase();
  if (/(requirement|captur|discovery|resolve|confirm)/.test(text)) {
    return discoveryResumeUrl(project.id);
  }
  if (/(role|product|sku|network|distribution|select at least)/.test(text)) {
    return routeCatalogByKey.recommendations.path;
  }
  return proposalUrl(project);
}

export function stageNextStep(stage: ProjectStage): string {
  return STAGE_NEXT_STEP[stage]?.label ?? "Continue project";
}

/**
 * One next action for an open project card, chosen from the project's own
 * saved data. An unfinished Discovery interview is the earliest unfinished
 * step, then a hard design blocker, then a proposal below the readiness
 * target, then staleness, and finally the current workflow stage. Closed
 * projects have no next action.
 */
export function projectNextBestAction(
  project: StoredProject,
  now: Date = new Date(),
): ProjectNextBestAction | null {
  // Same closed-project rule as `projectIsOpen`: a deal with an outcome is done.
  if (project.dealOutcome) return null;

  const resume = discoveryResumeInfo(project.discoveryBrief);
  if (resume && resume.hasContent && !resume.complete) {
    const nextQuestion = resume.nextQuestion || `open question ${resume.answeredCount + 1}`;
    const percent = resume.percent !== null ? ` · ${resume.percent}% captured` : "";
    return {
      kind: "discovery-resume",
      label: "Resume interview",
      detail: `Next: ${nextQuestion} · ${resume.answeredCount} answered${percent}`,
      to: discoveryResumeUrl(project.id),
    };
  }

  const blockers = projectDesignBlockers(project);
  if (blockers.length) {
    return {
      kind: "design-blockers",
      label: `Resolve ${blockers.length} design blocker${blockers.length === 1 ? "" : "s"}`,
      detail: blockers[0],
      to: designBlockerDestination(project, blockers[0]),
    };
  }

  const readiness = projectProposalReadiness(project);
  if (project.proposal && (readiness === null || readiness < PROPOSAL_READINESS_TARGET)) {
    return {
      kind: "proposal-readiness",
      label: readiness === null ? "Review the proposal" : "Finish the proposal",
      detail:
        readiness === null
          ? "No readiness score has been recorded yet."
          : `Proposal readiness is ${readiness}%. Close the open checks before sending.`,
      to: proposalUrl(project),
    };
  }

  const days = projectDaysSinceUpdate(project, now);
  if (days > PROJECT_STALE_DAYS) {
    return {
      kind: "stale",
      label: "Revisit stale project",
      detail: `No activity for ${days} days. Confirm the room facts are still current.`,
      to: projectDetailUrl(project),
    };
  }

  const stageAction = STAGE_NEXT_STEP[project.stage] ?? {
    label: "Continue project",
    detail: "Open the saved project and continue the workflow.",
  };
  const proposalReady =
    project.stage === "Proposal Builder" &&
    project.proposal !== undefined &&
    readiness !== null &&
    readiness >= PROPOSAL_READINESS_TARGET;
  return {
    kind: "stage",
    label: proposalReady ? "Review and send the proposal" : stageAction.label,
    detail:
      project.stage === "Proposal Builder" && project.proposal && readiness !== null
        ? `Proposal readiness is ${readiness}%.`
        : stageAction.detail,
    to: projectWorkflowUrl(project),
  };
}
