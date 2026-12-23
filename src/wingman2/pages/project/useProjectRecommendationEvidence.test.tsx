import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { StoredProject } from "../../features/projects";
import { readProjectStore, resetProjectStore, writeProjectStore } from "../../data/projectStore";
import { currentResultRevision, governedProductDataVersion } from "../../lib/resultRevisionLock";
import { useProjectRecommendationEvidence } from "./useProjectRecommendationEvidence";

function projectWithStaleEvidence(): StoredProject {
  const oldLock = { briefRevision: "br1-old", productDataVersion: governedProductDataVersion() };
  const evidence = {
    updatedAt: "2026-12-01T10:00:00.000Z",
    source: "Discovery",
    customerRequirement: "Route two sources to two displays",
    productDirection: "Matrix",
    systemShape: "One source to one display",
    whyThisFits: ["Old explanation"],
    evidenceUsed: ["Old evidence"],
    quoteChecks: [],
    missingInformation: [],
    requiredDependencies: [],
    optionalUpgrades: [],
    alternatives: [],
    customerSafeWording: [],
    internalGuidance: [],
    quoteSafetyStatus: "validate-before-quote" as const,
    quoteSafetyMessage: "Validate before quote",
    confidence: "medium" as const,
    inputRevision: oldLock,
    stale: true,
    staleKinds: ["brief" as const],
    staleReasons: ["Discovery brief changed since this result was saved."],
  };
  return {
    id: "project-evidence",
    name: "Evidence room",
    owner: "Sales",
    stage: "Recommendations",
    status: "recommended",
    updated: "Today",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    resumeTo: "/wingman/recommendations",
    discoveryBrief: {
      savedAt: "2026-12-01T10:00:00.000Z",
      roomModel: { sources: "2", displayCount: "2" },
      recommendationEvidence: evidence,
    },
    recommendationEvidence: evidence,
  } as StoredProject;
}

describe("useProjectRecommendationEvidence", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetProjectStore();
    writeProjectStore(
      { projects: [projectWithStaleEvidence()], proposalDrafts: [], activeProjectId: "project-evidence" },
      { syncBackend: false },
    );
  });

  it("recomputes and saves stale evidence from the current brief and product data", async () => {
    const stored = readProjectStore().projects.find((project) => project.id === "project-evidence")!;
    expect(stored.recommendationEvidence?.stale).toBe(true);

    const { result } = renderHook(() => useProjectRecommendationEvidence(stored));

    await waitFor(() => {
      const refreshed = readProjectStore().projects.find((project) => project.id === "project-evidence")!;
      expect(refreshed.recommendationEvidence?.inputRevision).toEqual(
        currentResultRevision(refreshed.discoveryBrief, refreshed),
      );
      expect(refreshed.recommendationEvidence?.stale).not.toBe(true);
      expect(refreshed.recommendationEvidence?.whyThisFits).not.toContain("Old explanation");
      expect(refreshed.discoveryBrief?.recommendationEvidence?.inputRevision).toEqual(
        currentResultRevision(refreshed.discoveryBrief, refreshed),
      );
    });
    expect(result.current?.stale).not.toBe(true);
  });
});
