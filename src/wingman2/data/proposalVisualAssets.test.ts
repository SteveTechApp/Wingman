import { beforeEach, describe, expect, it } from "vitest";
import { readProjectStore, resetProjectStore, saveProjectProposalToProject, saveProposalVisualAsset, setActiveProjectId, upsertStoredProject } from "./projectStore";

describe("proposal visual assets", () => {
  beforeEach(() => resetProjectStore());

  it("carries a visual saved before the first proposal into the specified project", () => {
    const base = readProjectStore().projects[0];
    const target = upsertStoredProject({ ...base, id: "visual-target", name: "Visual target", proposal: undefined, visualAssets: [] });
    setActiveProjectId(base.id);
    const saved = saveProposalVisualAsset(target.id, {
      kind: "technical-schematic",
      title: "Room schematic",
      purpose: "proposal",
      status: "draft",
      source: { productSkus: [] },
      render: { svg: "data:image/svg+xml,test", width: 1600, height: 900 },
      caption: "Signal path",
      assumptions: [],
      warnings: [],
    });
    expect(saved).toBeTruthy();
    setActiveProjectId(base.id);
    const updated = saveProjectProposalToProject({
      title: "Proposal with a drawing", summary: "", assumptions: [], sections: [], products: [],
      updatedAt: "2026-06-01T09:00:00Z",
    }, target.id);
    expect(updated?.id).toBe(target.id);
    expect(updated?.proposal?.visualBlocks).toEqual([expect.objectContaining({ assetId: saved?.id, renderSrc: "data:image/svg+xml,test" })]);
    expect(readProjectStore().projects.find((entry) => entry.id === base.id)?.proposal?.title).not.toBe("Proposal with a drawing");
  });

  it("saves a versioned project asset and links its rendered visual into an existing proposal", () => {
    const project = readProjectStore().projects[0];
    expect(project).toBeTruthy();
    const saved = saveProposalVisualAsset(project.id, {
      kind: "technical-schematic",
      title: "Room schematic",
      purpose: "proposal",
      status: "review-required",
      source: { productSkus: ["TEST-1"] },
      render: { svg: "data:image/svg+xml,test", width: 1600, height: 900 },
      caption: "Signal path",
      assumptions: [],
      warnings: ["Review port evidence"],
    });

    expect(saved?.revision).toBe(1);
    const updated = readProjectStore().projects.find((item) => item.id === project.id);
    expect(updated?.visualAssets?.[0].render.svg).toContain("data:image/svg+xml");
    if (updated?.proposal) {
      expect(updated.proposal.visualBlocks?.[0]).toMatchObject({ assetId: saved?.id, renderSrc: "data:image/svg+xml,test" });
    }
  });
});
