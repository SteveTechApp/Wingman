import { describe, expect, it } from "vitest";
import type { StoredProject } from "../data/projectStore";
import { PROJECT_STALE_DAYS, projectDaysSinceUpdate } from "./projectFreshness";
import {
  projectDesignBlockers,
  projectNextBestAction,
  projectProposalReadiness,
} from "./projectNextBestAction";

const NOW = new Date("2026-12-17T12:00:00.000Z");
const RECENT = "2026-12-16T12:00:00.000Z";
const OLD = "2026-11-01T12:00:00.000Z";

function project(overrides: Partial<StoredProject> = {}): StoredProject {
  return {
    id: "project-1",
    name: "Boardroom",
    owner: "Sales",
    stage: "Recommendations",
    status: "recommended",
    updated: "Yesterday",
    resumeTo: "/wingman/recommendations",
    createdAt: RECENT,
    updatedAt: RECENT,
    ...overrides,
  };
}

function graphWithBlockers(blockers: string[]): NonNullable<StoredProject["designProject"]> {
  return {
    schemaVersion: 1,
    projectId: "project-1",
    projectName: "Boardroom",
    compiledAt: RECENT,
    contentHash: "dpg1-12345678",
    stages: [],
    decision: {
      schemaVersion: 1,
      revisionId: "dp1-12345678",
      contentHash: "dp1-12345678",
      projectId: "project-1",
      projectName: "Boardroom",
      compiledAt: RECENT,
      customerRequirement: "",
      interpretedRequirement: "",
      architecture: "",
      requirements: [],
      roleCoverage: [],
      productOverviews: [],
      assumptions: [],
      blockers,
      warnings: [],
      canIssue: blockers.length === 0,
    },
    publication: { canIssue: blockers.length === 0, blockers, warnings: [] },
  };
}

describe("projectNextBestAction", () => {
  it("puts a design blocker ahead of proposal readiness and staleness", () => {
    const value = project({
      designProject: graphWithBlockers(["Complete the switching design role.", "Resolve cable route."]),
      proposal: { title: "Draft", summary: "", sections: [], products: [], assumptions: [], updatedAt: RECENT, readinessScore: 35 },
      updatedAt: OLD,
    });

    const action = projectNextBestAction(value, NOW);
    expect(action).toMatchObject({
      kind: "design-blockers",
      label: "Resolve 2 design blockers",
      detail: "Complete the switching design role.",
    });
    expect(action?.to).toBe("/wingman/recommendations");
  });

  it("lets an unfinished Discovery interview outrank compiled design blockers", () => {
    const value = project({
      designProject: graphWithBlockers(["Complete the switching design role."]),
      discoveryBrief: {
        capturedPercent: 42,
        nextBestQuestion: "Confirm the USB host requirement",
        discoveryConversation: [
          { stepId: "opportunity", question: "Room type?", answer: "Boardroom", note: "" },
        ],
      },
    });

    const action = projectNextBestAction(value, NOW);
    expect(action?.kind).toBe("discovery-resume");
    expect(action?.detail).toContain("Confirm the USB host requirement");
  });

  it("routes a requirement design blocker to Discovery", () => {
    const value = project({
      designProject: graphWithBlockers(["Customer requirements have not been captured."]),
    });
    const action = projectNextBestAction(value, NOW);
    expect(action?.kind).toBe("design-blockers");
    expect(action?.to).toBe("/wingman/discovery?resume=project&interview=1&projectId=project-1");
  });

  it("falls back to the proposal design revision blockers when no graph exists", () => {
    const blockers = ["Customer requirements have not been captured."];
    const value = project({
      proposal: {
        title: "Draft",
        summary: "",
        sections: [],
        products: [],
        assumptions: [],
        updatedAt: RECENT,
        designRevision: {
          ...graphWithBlockers(blockers).decision,
        },
      },
    });
    expect(projectDesignBlockers(value)).toEqual(blockers);
  });

  it("resumes an unfinished Discovery interview with its next question", () => {
    const value = project({
      discoveryBrief: {
        capturedPercent: 42,
        nextBestQuestion: "Confirm the USB host requirement",
        discoveryConversation: [
          { stepId: "opportunity", question: "Room type?", answer: "Boardroom", note: "" },
          { stepId: "scale", question: "Room size?", answer: "Large", note: "" },
        ],
      },
    });

    const action = projectNextBestAction(value, NOW);
    expect(action?.kind).toBe("discovery-resume");
    expect(action?.label).toBe("Resume interview");
    expect(action?.detail).toContain("Confirm the USB host requirement");
    expect(action?.detail).toContain("2 answered");
    expect(action?.detail).toContain("42% captured");
    expect(action?.to).toBe("/wingman/discovery?resume=project&interview=1&projectId=project-1");
  });

  it("points a low-readiness proposal draft at the proposal wizard", () => {
    const value = project({
      stage: "Proposal Builder",
      resumeTo: "/wingman/proposal",
      proposal: { title: "Draft", summary: "", sections: [], products: [], assumptions: [], updatedAt: RECENT, readinessScore: 62 },
    });

    const action = projectNextBestAction(value, NOW);
    expect(action).toMatchObject({ kind: "proposal-readiness", label: "Finish the proposal" });
    expect(action?.detail).toContain("62%");
    expect(action?.to).toBe("/wingman/proposal?projectId=project-1");
    expect(projectProposalReadiness(value)).toBe(62);
  });

  it("asks the rep to revisit a stale project when nothing more urgent is open", () => {
    const value = project({ updatedAt: OLD, stage: "Proposal Builder", resumeTo: "/wingman/proposal" });
    expect(projectDaysSinceUpdate(value, NOW)).toBe(46);

    const action = projectNextBestAction(value, NOW);
    expect(action).toMatchObject({ kind: "stale", label: "Revisit stale project" });
    expect(action?.detail).toContain("46 days");
    expect(action?.to).toBe("/wingman/projects/project-1");
    expect(PROJECT_STALE_DAYS).toBe(14);
  });

  it("falls back to the current stage and workflow route for a healthy project", () => {
    const value = project({
      stage: "Recommendations",
      resumeTo: "/wingman/recommendations",
      proposal: { title: "Ready", summary: "", sections: [], products: [], assumptions: [], updatedAt: RECENT, readinessScore: 100 },
    });

    const action = projectNextBestAction(value, NOW);
    expect(action).toMatchObject({ kind: "stage", label: "Review matched products" });
    expect(action?.to).toBe("/wingman/recommendations");
  });

  it("returns no next action for a closed project", () => {
    const value = project({ dealOutcome: "won" });
    expect(projectNextBestAction(value, NOW)).toBeNull();
  });
});
