import { describe, expect, it } from "vitest";
import type { StoredProject } from "../data/projectStore";
import { compileDesignProposal } from "./designProposal";
import {
  briefRevision,
  currentResultRevision,
  evaluateSavedRevision,
  governedProductDataVersion,
  governedProductDataVersionParts,
  markProjectResultStaleness,
  normalizeResultRevisionLock,
} from "./resultRevisionLock";

function project(overrides: Partial<StoredProject> = {}): StoredProject {
  const now = "2026-12-01T10:00:00.000Z";
  return {
    id: "project-lock",
    name: "Lock test",
    owner: "Sales",
    stage: "Recommendations",
    status: "recommended",
    updated: now,
    createdAt: now,
    updatedAt: now,
    resumeTo: "/wingman/recommendations",
    requirements: [],
    productSelections: [{ sku: "MX-0402-MST-V2", title: "4x2 matrix", quantity: 1 }],
    ...overrides,
  } as StoredProject;
}

describe("result revision locks", () => {
  it("changes the brief revision when structured brief inputs change", () => {
    const base = project({ discoveryBrief: { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } } });
    const same = project({ discoveryBrief: { savedAt: "2026-12-02T10:00:00.000Z", roomModel: { sources: "2" } } });
    const changed = project({ discoveryBrief: { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "3" } } });
    expect(briefRevision(base.discoveryBrief)).toBe(briefRevision(same.discoveryBrief));
    expect(briefRevision(base.discoveryBrief)).not.toBe(briefRevision(changed.discoveryBrief));
  });

  it("exposes a governed product-data version that covers the manifest and profiles", () => {
    expect(governedProductDataVersion()).toMatch(/^pd1-[a-f0-9]{12}-[a-f0-9]{12}$/);
    expect(governedProductDataVersionParts().profileCount).toBeGreaterThan(0);
    expect(governedProductDataVersion()).toBe(governedProductDataVersion());
  });

  it("reports brief and product-data drift separately", () => {
    const current = currentResultRevision(project().discoveryBrief);
    const saved = { briefRevision: "br1-old", productDataVersion: "pd1-old" };
    const evaluation = evaluateSavedRevision(saved, current);
    expect(evaluation.stale).toBe(true);
    expect(evaluation.kinds).toEqual(["brief", "product-data"]);
    expect(evaluation.reasons).toHaveLength(2);
    expect(evaluateSavedRevision(current, current).stale).toBe(false);
    expect(normalizeResultRevisionLock({ briefRevision: "br1-x" })).toBeUndefined();
  });

  it("marks saved recommendation evidence stale when the brief moved", () => {
    const brief = { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } };
    const saved = currentResultRevision(brief);
    const unchanged = project({
      discoveryBrief: brief,
      recommendationEvidence: {
        inputRevision: saved,
        stale: false,
        source: "Test",
        customerRequirement: "",
        productDirection: "Matrix",
        systemShape: "",
        whyThisFits: [],
        evidenceUsed: [],
        quoteChecks: [],
        missingInformation: [],
        requiredDependencies: [],
        optionalUpgrades: [],
        alternatives: [],
        customerSafeWording: [],
        internalGuidance: [],
        quoteSafetyStatus: "validate-before-quote",
        quoteSafetyMessage: "",
        confidence: "medium",
        updatedAt: "2026-12-01T10:00:00.000Z",
      },
    });
    expect(markProjectResultStaleness(unchanged).recommendationEvidence?.stale).toBe(false);

    const changed = {
      ...unchanged,
      discoveryBrief: { ...brief, roomModel: { sources: "6" } },
    };
    const marked = markProjectResultStaleness(changed);
    expect(marked.recommendationEvidence?.stale).toBe(true);
    expect(marked.recommendationEvidence?.staleKinds).toEqual(["brief"]);
    expect(marked.recommendationEvidence?.staleReasons?.[0]).toContain("Discovery brief changed");
  });

  it("expires an approval when the brief or product data changed", () => {
    const brief = { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } };
    const oldLock = { briefRevision: "br1-old", productDataVersion: governedProductDataVersion() };
    const approved = project({
      discoveryBrief: brief,
      proposal: {
        title: "Proposal",
        approvalStatus: "approved",
        approvedBy: "Manager",
        approvedAt: "2026-12-01T11:00:00.000Z",
        approvalRevision: oldLock,
        readinessRevision: oldLock,
        readinessScore: 96,
      } as StoredProject["proposal"],
    });
    const marked = markProjectResultStaleness(approved);
    expect(marked.proposal?.approvalStatus).toBe("draft");
    expect(marked.proposal?.approvedBy).toBeUndefined();
    expect(marked.proposal?.approvalRevision).toBeUndefined();
    expect(marked.proposal?.stale).toBe(true);
    expect(marked.proposal?.staleKinds).toContain("brief");
    expect(marked.proposal?.approvalComments).toContain("Approval expired");
  });

  it("marks a saved readiness score stale without discarding a draft", () => {
    const brief = { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } };
    const draft = project({
      discoveryBrief: brief,
      proposal: {
        title: "Proposal",
        approvalStatus: "draft",
        readinessRevision: { briefRevision: "br1-old", productDataVersion: governedProductDataVersion() },
        readinessScore: 82,
      } as StoredProject["proposal"],
    });
    const marked = markProjectResultStaleness(draft);
    expect(marked.proposal?.approvalStatus).toBe("draft");
    expect(marked.proposal?.stale).toBe(true);
    expect(marked.proposal?.staleReasons?.[0]).toContain("Discovery brief changed");
  });

  it("stamps compiled design revisions with the current source revision and hashes brief changes", () => {
    const firstInput = project({ discoveryBrief: { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } } });
    const secondInput = project({ discoveryBrief: { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "6" } } });
    const first = compileDesignProposal(firstInput, "2026-12-01T11:00:00.000Z");
    const second = compileDesignProposal(secondInput, "2026-12-01T11:00:00.000Z");
    expect(first.sourceRevision).toEqual(currentResultRevision(firstInput.discoveryBrief, firstInput));
    expect(second.sourceRevision?.briefRevision).not.toBe(first.sourceRevision?.briefRevision);
    expect(second.contentHash).not.toBe(first.contentHash);
  });

  it("expires saved results when project requirements or product selections change", () => {
    const brief = { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } };
    const original = project({
      discoveryBrief: brief,
      requirements: [{ id: "displays", label: "Displays", value: "Two displays", category: "display", source: "Customer", status: "confirmed", whyItMatters: "Two screens", updatedAt: "2026-12-01T10:00:00.000Z" }],
    });
    const saved = currentResultRevision(brief, original);
    expect(saved.projectInputsRevision).toMatch(/^pi1-/);
    expect(markProjectResultStaleness({ ...original, recommendationEvidence: { inputRevision: saved, stale: false } as StoredProject["recommendationEvidence"] }).recommendationEvidence?.stale).toBe(false);

    const changedRequirements = {
      ...original,
      requirements: [{ ...original.requirements![0], value: "Four displays" }],
      recommendationEvidence: { inputRevision: saved, stale: false } as StoredProject["recommendationEvidence"],
    };
    const markedRequirements = markProjectResultStaleness(changedRequirements);
    expect(markedRequirements.recommendationEvidence?.stale).toBe(true);
    expect(markedRequirements.recommendationEvidence?.staleKinds).toEqual(["project-inputs"]);

    const changedSelections = {
      ...original,
      productSelections: [{ sku: "SW-0401-H2", title: "Switch", quantity: 2 }],
      recommendationEvidence: { inputRevision: saved, stale: false } as StoredProject["recommendationEvidence"],
    };
    const markedSelections = markProjectResultStaleness(changedSelections);
    expect(markedSelections.recommendationEvidence?.stale).toBe(true);
    expect(markedSelections.recommendationEvidence?.staleKinds).toEqual(["project-inputs"]);
  });

  it("marks recommendation evidence stale when the governed product-data version changes", () => {
    const brief = { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } };
    const saved = currentResultRevision(brief);
    const evidence = {
      inputRevision: { ...saved, productDataVersion: "pd1-old" },
      stale: false,
      source: "Test",
      customerRequirement: "",
      productDirection: "Matrix",
      systemShape: "",
      whyThisFits: ["Why the matrix fits"],
      evidenceUsed: [],
      quoteChecks: [],
      missingInformation: [],
      requiredDependencies: [],
      optionalUpgrades: [],
      alternatives: [],
      customerSafeWording: [],
      internalGuidance: [],
      quoteSafetyStatus: "validate-before-quote",
      quoteSafetyMessage: "",
      confidence: "medium",
      updatedAt: "2026-12-01T10:00:00.000Z",
    } as StoredProject["recommendationEvidence"];
    const marked = markProjectResultStaleness(project({ discoveryBrief: brief, recommendationEvidence: evidence }));
    expect(marked.recommendationEvidence?.stale).toBe(true);
    expect(marked.recommendationEvidence?.staleKinds).toEqual(["product-data"]);
    expect(marked.recommendationEvidence?.staleReasons?.[0]).toContain("Governed product data changed");
    expect(marked.recommendationEvidence?.whyThisFits).toEqual(["Why the matrix fits"]);
  });

  it("expires a pending submission when the brief or product data changed", () => {
    const brief = { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } };
    const pending = project({
      discoveryBrief: brief,
      proposal: {
        title: "Proposal",
        approvalStatus: "pending",
        submittedBy: "Rep",
        submittedAt: "2026-12-01T11:00:00.000Z",
        submittedRevisionHash: "hash-1",
        designRevision: {
          schemaVersion: 1,
          revisionId: "hash-1",
          contentHash: "hash-1",
          sourceRevision: { briefRevision: "br1-old", productDataVersion: governedProductDataVersion() },
        },
        readinessRevision: { briefRevision: "br1-old", productDataVersion: governedProductDataVersion() },
      } as StoredProject["proposal"],
    });
    const marked = markProjectResultStaleness(pending);
    expect(marked.proposal?.approvalStatus).toBe("draft");
    expect(marked.proposal?.submittedRevisionHash).toBeUndefined();
    expect(marked.proposal?.stale).toBe(true);
    expect(marked.proposal?.staleKinds).toEqual(["brief"]);
  });

  it("marks a draft design revision stale even before a readiness score is locked", () => {
    const brief = { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } };
    const draft = project({
      discoveryBrief: brief,
      proposal: {
        title: "Proposal",
        approvalStatus: "draft",
        designRevision: {
          schemaVersion: 1,
          revisionId: "hash-1",
          contentHash: "hash-1",
          sourceRevision: { briefRevision: "br1-old", productDataVersion: governedProductDataVersion() },
        },
      } as StoredProject["proposal"],
    });
    const marked = markProjectResultStaleness(draft);
    expect(marked.proposal?.stale).toBe(true);
    expect(marked.proposal?.staleKinds).toEqual(["brief"]);
    expect(marked.proposal?.staleReasons?.[0]).toContain("Discovery brief changed");
  });

  it("marks brief-level recommendation evidence stale on load", () => {
    const brief = { savedAt: "2026-12-01T10:00:00.000Z", roomModel: { sources: "2" } };
    const base = project();
    const saved = currentResultRevision(brief, base);
    const withBriefEvidence = project({
      discoveryBrief: {
        ...brief,
        recommendationEvidence: {
          ...(project().recommendationEvidence ?? {}),
          inputRevision: saved,
          stale: false,
          source: "Discovery",
          customerRequirement: "",
          productDirection: "Matrix",
          systemShape: "",
          whyThisFits: [],
          evidenceUsed: [],
          quoteChecks: [],
          missingInformation: [],
          requiredDependencies: [],
          optionalUpgrades: [],
          alternatives: [],
          customerSafeWording: [],
          internalGuidance: [],
          quoteSafetyStatus: "validate-before-quote",
          quoteSafetyMessage: "",
          confidence: "medium",
          updatedAt: "2026-12-01T10:00:00.000Z",
        },
      },
    });
    const marked = markProjectResultStaleness({
      ...withBriefEvidence,
      productSelections: [{ sku: "SW-0401-H2", title: "Switch", quantity: 1 }],
    });
    expect(marked.discoveryBrief?.recommendationEvidence?.stale).toBe(true);
    expect(marked.discoveryBrief?.recommendationEvidence?.staleKinds).toEqual(["project-inputs"]);
  });
});
