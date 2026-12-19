import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { StoredRecommendationEvidence } from "../../features/projects";
import { RecommendationEvidencePanel } from "./RecommendationEvidencePanel";

function evidence(overrides: Partial<StoredRecommendationEvidence> = {}): StoredRecommendationEvidence {
  return {
    updatedAt: "2026-12-01T10:00:00.000Z",
    source: "Test",
    customerRequirement: "Route video",
    productDirection: "Matrix",
    systemShape: "One source to one display",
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
    quoteSafetyMessage: "Validate before quote",
    confidence: "medium",
    ...overrides,
  };
}

describe("RecommendationEvidencePanel", () => {
  it("warns when saved recommendation evidence no longer matches its inputs", () => {
    render(
      <RecommendationEvidencePanel
        evidence={evidence({
          stale: true,
          staleKinds: ["brief", "product-data"],
          staleReasons: [
            "Discovery brief changed since this result was saved.",
            "Governed product data changed since this result was saved.",
          ],
        })}
        productFamilyScores={[]}
        selectedProducts={[]}
      />,
    );

    const notice = screen.getByRole("status");
    expect(notice.getAttribute("data-recommendation-evidence-stale")).toBe("true");
    expect(notice.textContent).toContain("Recommendation is stale.");
    expect(notice.textContent).toContain("Discovery brief changed since this result was saved.");
    expect(notice.textContent).toContain("Governed product data changed since this result was saved.");
  });

  it("does not show a stale warning for current evidence", () => {
    render(
      <RecommendationEvidencePanel
        evidence={evidence()}
        productFamilyScores={[]}
        selectedProducts={[]}
      />,
    );

    expect(screen.queryByRole("status")).toBeNull();
  });
});
