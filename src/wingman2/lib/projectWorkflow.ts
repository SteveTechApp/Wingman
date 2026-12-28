import type { StoredProject } from "../data/projectStore";
import "../data/projectStore";
import { compileDesignProposal, withRefreshedDesignRevision } from "./designProposal";
import { currentResultRevision, markProjectResultStaleness, savedRevisionIsCurrent } from "./resultRevisionLock";

function nowIso() { return new Date().toISOString(); }

function proposalInputLockCurrent(project: StoredProject): boolean {
  if (!project.proposal) return false;
  const saved = project.proposal.designRevision?.sourceRevision ?? project.proposal.readinessRevision;
  return savedRevisionIsCurrent(saved, project.discoveryBrief, project);
}

export function withSubmittedDesignRevision(project: StoredProject, submittedBy: string, submittedAt = nowIso()): StoredProject {
  if (!project.proposal?.designRevision) return project;
  if (!proposalInputLockCurrent(project) || project.proposal.stale) {
    const marked = markProjectResultStaleness(project);
    return marked.proposal
      ? { ...marked, proposal: { ...marked.proposal, approvalStatus: "draft", submittedBy: undefined, submittedAt: undefined, submittedRevisionHash: undefined } }
      : marked;
  }
  const current = compileDesignProposal(project);
  if (current.contentHash !== project.proposal.designRevision.contentHash) return withRefreshedDesignRevision(project);
  return { ...project, proposal: { ...project.proposal, approvalStatus: "pending", submittedBy, submittedAt, submittedRevisionHash: project.proposal.designRevision.contentHash, approvedBy: undefined, approvedAt: undefined, approvedRevisionHash: undefined, approvalRevision: undefined, stale: false, staleKinds: undefined, staleReasons: undefined } };
}

export function withApprovedDesignRevision(project: StoredProject, approvedBy: string, comments = "", approvedAt = nowIso()): StoredProject {
  if (project.proposal?.approvalStatus !== "pending" || !project.proposal.designRevision || project.proposal.submittedRevisionHash !== project.proposal.designRevision.contentHash) return project;
  if (!proposalInputLockCurrent(project) || project.proposal.stale) {
    return markProjectResultStaleness(project);
  }
  const current = compileDesignProposal(project);
  if (current.contentHash !== project.proposal.submittedRevisionHash) return withRefreshedDesignRevision(project);
  return { ...project, proposal: { ...project.proposal, approvalStatus: "approved", approvedBy, approvedAt, approvalComments: comments || project.proposal.approvalComments, approvedRevisionHash: project.proposal.designRevision.contentHash, approvalRevision: project.proposal.designRevision.sourceRevision ?? currentResultRevision(project.discoveryBrief, project), stale: false, staleKinds: undefined, staleReasons: undefined } };
}
