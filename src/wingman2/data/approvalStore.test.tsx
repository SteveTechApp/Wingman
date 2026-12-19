import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredProject } from "../features/projects";
import { readProjectStore, resetProjectStore, writeProjectStore } from "./projectStore";
import { useApproveProposal, useRejectProposal, useSubmitForApproval } from "./approvalStore";

const postWingmanJson = vi.fn();

vi.mock("../api/wingmanApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/wingmanApi")>()),
  postWingmanJson: (...args: unknown[]) => postWingmanJson(...args),
}));

function staleProject(): StoredProject {
  return {
    id: "project-stale",
    name: "Stale room",
    owner: "Sales",
    stage: "Proposal Builder",
    status: "alternative",
    updated: "Today",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    resumeTo: "/wingman/proposal",
    discoveryBrief: {
      savedAt: "2026-12-01T10:00:00.000Z",
      roomModel: { sources: "2" },
    },
    proposal: {
      title: "Stale room proposal",
      summary: "Route two sources",
      sections: [],
      products: [],
      assumptions: [],
      updatedAt: "2026-12-01T10:00:00.000Z",
      approvalStatus: "draft",
      readinessScore: 94,
      readinessRevision: { briefRevision: "br1-old", productDataVersion: "pd1-old" },
      designRevision: {
        schemaVersion: 1,
        revisionId: "hash-1",
        contentHash: "hash-1",
        projectId: "project-stale",
        projectName: "Stale room",
        compiledAt: "2026-12-01T10:00:00.000Z",
        customerRequirement: "Route two sources",
        interpretedRequirement: "Route two sources",
        architecture: "Matrix",
        requirements: [],
        roleCoverage: [],
        productOverviews: [],
        assumptions: [],
        blockers: [],
        warnings: [],
        canIssue: true,
        sourceRevision: { briefRevision: "br1-old", productDataVersion: "pd1-old" },
      },
    },
  };
}

describe("approval store revision guards", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetProjectStore();
    postWingmanJson.mockReset();
    writeProjectStore(
      { projects: [staleProject()], proposalDrafts: [], activeProjectId: "project-stale" },
      { syncBackend: false },
    );
  });

  it("refuses to submit a stale design revision", () => {
    const { result } = renderHook(() => useSubmitForApproval());

    act(() => {
      expect(result.current("project-stale", "Rep")).toBe(false);
    });

    const proposal = readProjectStore().projects.find((project) => project.id === "project-stale")?.proposal;
    expect(proposal?.approvalStatus).toBe("draft");
    expect(proposal?.submittedRevisionHash).toBeUndefined();
    expect(proposal?.stale).toBe(true);
  });

  it("refuses to send approval or rejection decisions for a stale proposal", async () => {
    const approve = renderHook(() => useApproveProposal()).result;
    const reject = renderHook(() => useRejectProposal()).result;

    await act(async () => {
      expect(await approve.current("project-stale", "Manager", "Looks good")).toBe(false);
      expect(await reject.current("project-stale", "Manager", "Needs changes")).toBe(false);
    });

    expect(postWingmanJson).not.toHaveBeenCalled();
    const proposal = readProjectStore().projects.find((project) => project.id === "project-stale")?.proposal;
    expect(proposal?.approvalStatus).toBe("draft");
    expect(proposal?.stale).toBe(true);
  });
});
