import { useCallback, useMemo } from "react";
import {
  useProjectStore,
  replaceStoredProject,
  upsertStoredProject,
  type ProposalApprovalStatus,
  type StoredProjectProposal,
} from "./projectStore";
import { compileDesignProposal, withRefreshedDesignRevision } from "../lib/designProposal";
import { withSubmittedDesignRevision } from "../lib/projectWorkflow";
import { markProjectResultStaleness, savedRevisionIsCurrent } from "../lib/resultRevisionLock";
import { postWingmanJson } from "../api/wingmanApi";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export type PendingProposal = {
  projectId: string;
  projectName: string;
  proposal: StoredProjectProposal;
  submittedBy: string;
  submittedAt: string;
};

type ProposalDecisionResponse = {
  ok: boolean;
  project: ReturnType<typeof useProjectStore>["projects"][number];
};

/* ------------------------------------------------------------------ */
/*  Approval actions                                                   */
/* ------------------------------------------------------------------ */

/**
 * Submit a proposal for approval. Sets status to "pending".
 */
function proposalInputLockCurrent(project: ReturnType<typeof useProjectStore>["projects"][number]): boolean {
  if (!project.proposal) return false;
  const saved = project.proposal.designRevision?.sourceRevision ?? project.proposal.readinessRevision;
  return savedRevisionIsCurrent(saved, project.discoveryBrief, project);
}

export function useSubmitForApproval() {
  const { projects } = useProjectStore();

  return useCallback(
    (projectId: string, submittedBy: string) => {
      const project = projects.find((p) => p.id === projectId);
      if (!project?.proposal) return false;

      const next = withSubmittedDesignRevision(project, submittedBy);
      upsertStoredProject(next);
      return next.proposal?.approvalStatus === "pending" && !next.proposal.stale;
    },
    [projects],
  );
}

/**
 * Approve a proposal. Sets status to "approved".
 */
export function useApproveProposal() {
  const { projects } = useProjectStore();

  return useCallback(
    async (projectId: string, _approvedBy?: string, comments?: string) => {
      const project = projects.find((p) => p.id === projectId);
      const expectedRevisionHash = project?.proposal?.designRevision?.contentHash;
      if (!project?.proposal || !expectedRevisionHash) return false;
      if (!proposalInputLockCurrent(project) || project.proposal.stale) {
        upsertStoredProject(markProjectResultStaleness(project));
        return false;
      }
      const current = compileDesignProposal(project);
      if (project.proposal.approvalStatus !== "pending" ||
          current.contentHash !== expectedRevisionHash || current.contentHash !== project.proposal.submittedRevisionHash) {
        upsertStoredProject(withRefreshedDesignRevision(project));
        return false;
      }
      const response = await postWingmanJson<ProposalDecisionResponse>(`/api/wingman/projects/${encodeURIComponent(projectId)}/proposal-decision`, {
        expectedRevisionHash,
        decision: "approve",
        comment: comments,
      });
      // The queue decides the proposal, not which project is open: replacing the
      // row in place keeps the gallery and the active project as the rep left them.
      replaceStoredProject(response.project, { syncBackend: false });
      return true;
    },
    [projects],
  );
}

/**
 * Reject a proposal. Sets status to "rejected" with comments.
 */
export function useRejectProposal() {
  const { projects } = useProjectStore();

  return useCallback(
    async (projectId: string, _rejectedBy: string | undefined, comments: string) => {
      const project = projects.find((p) => p.id === projectId);
      const expectedRevisionHash = project?.proposal?.designRevision?.contentHash;
      if (!project?.proposal || !expectedRevisionHash) return false;
      if (!proposalInputLockCurrent(project) || project.proposal.stale) {
        upsertStoredProject(markProjectResultStaleness(project));
        return false;
      }
      const response = await postWingmanJson<ProposalDecisionResponse>(`/api/wingman/projects/${encodeURIComponent(projectId)}/proposal-decision`, {
        expectedRevisionHash,
        decision: "reject",
        comment: comments,
      });
      replaceStoredProject(response.project, { syncBackend: false });
      return true;
    },
    [projects],
  );
}

/**
 * Recall a proposal from review (back to draft).
 */
export function useRecallProposal() {
  const { projects } = useProjectStore();

  return useCallback(
    (projectId: string) => {
      const project = projects.find((p) => p.id === projectId);
      if (!project?.proposal) return false;

      const proposal: StoredProjectProposal = {
        ...project.proposal,
        approvalStatus: "draft" as ProposalApprovalStatus,
        submittedBy: undefined,
        submittedAt: undefined,
        approvedBy: undefined,
        approvedAt: undefined,
        approvalComments: undefined,
        submittedRevisionHash: undefined,
        approvalRevision: undefined,
      };

      upsertStoredProject({
        ...project,
        proposal,
        updatedAt: new Date().toISOString(),
      });
      return true;
    },
    [projects],
  );
}

/* ------------------------------------------------------------------ */
/*  Derived state hooks                                                */
/* ------------------------------------------------------------------ */

/**
 * Get all proposals pending approval.
 */
export function usePendingApprovals(): PendingProposal[] {
  const { projects } = useProjectStore();

  return useMemo(() => {
    return projects
      .filter(
        (p) =>
          p.proposal?.approvalStatus === "pending" && p.proposal.submittedBy,
      )
      .map((p) => ({
        projectId: p.id,
        projectName: p.name,
        proposal: p.proposal!,
        submittedBy: p.proposal!.submittedBy!,
        submittedAt: p.proposal!.submittedAt || "",
      }))
      .sort(
        (a, b) =>
          new Date(b.submittedAt).getTime() -
          new Date(a.submittedAt).getTime(),
      );
  }, [projects]);
}
