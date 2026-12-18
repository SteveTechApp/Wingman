import type { ProjectCommandContext, ProjectLifecycleCommands } from "../../projects";
import { compileDesignProject, toStoredDesignProposalRevision } from "../compileDesignProject";
import { buildDesignProjectJourneyEvent, trackOperationalJourneyEvent } from "../analytics/journeyEvents";
import { trackJourneyEvent } from "../../../lib/featureAnalytics";

export function createDesignProjectCommands(context: ProjectCommandContext, lifecycle: ProjectLifecycleCommands) {
  return {
    refreshDesignProject(projectId: string, compiledAt = context.now()) {
      const project = context.read().projects.find((item) => item.id === projectId);
      if (!project) return null;
      const graph = compileDesignProject(project, compiledAt);
      const previousProposal = project.proposal;
      const approvalStillMatches = previousProposal?.approvedRevisionHash === graph.decision.contentHash;
      const submissionStillMatches = previousProposal?.submittedRevisionHash === graph.decision.contentHash;
      const lifecycleEvent = project.designProject ? "refreshed" : "started";
      lifecycle.upsertStoredProject({
        ...project,
        updated: "Just now",
        updatedAt: compiledAt,
        designProject: graph,
        proposal: previousProposal ? {
          ...previousProposal,
          designRevision: toStoredDesignProposalRevision(graph),
          ...(previousProposal.readinessRevision ? { readinessRevision: graph.decision.sourceRevision ?? previousProposal.readinessRevision } : {}),
          ...(previousProposal.readinessRevision ? { stale: false, staleKinds: undefined, staleReasons: undefined } : {}),
          ...(previousProposal.approvalStatus === "approved" && !approvalStillMatches ? {
            approvalStatus: "draft" as const,
            approvedBy: undefined,
            approvedAt: undefined,
            approvedRevisionHash: undefined,
            approvalRevision: undefined,
            approvalComments: "Approval cleared because the design (or its brief / product data) changed.",
          } : previousProposal.approvalStatus === "pending" && !submissionStillMatches ? {
            approvalStatus: "draft" as const,
            submittedBy: undefined,
            submittedAt: undefined,
            submittedRevisionHash: undefined,
            approvalRevision: undefined,
            stale: false,
            staleKinds: undefined,
            staleReasons: undefined,
            approvalComments: "Submission recalled because the design (or its brief / product data) changed.",
          } : {}),
        } : previousProposal,
        auditTrail: [{ id: context.createAuditId?.() ?? context.createId("audit"), action: "design-project-refresh", detail: `Design Project ${graph.contentHash} compiled`, scope: "design-project", severity: "info" as const, actorName: "Wingman user", createdAt: compiledAt }, ...(project.auditTrail ?? [])].slice(0, 50),
      });
      const event = buildDesignProjectJourneyEvent(graph, lifecycleEvent);
      trackJourneyEvent(event.name, { projectId: event.projectId, graphHash: event.graphHash, stage: event.stage, outcome: event.outcome, blockerCount: event.blockerCount });
      if (lifecycleEvent === "started") trackOperationalJourneyEvent({ name: "journey_started", journeyId: "design-project", stage: "evidence" });
      trackOperationalJourneyEvent(graph.publication.canIssue
        ? { name: "stage_completed", journeyId: "design-project", stage: "validation" }
        : { name: "publication_blocked", journeyId: "design-project", stage: "publication", reason: "validation" });
      return graph;
    },
  };
}
