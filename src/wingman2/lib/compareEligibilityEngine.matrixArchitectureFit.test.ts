import { describe, expect, it } from "vitest";
import competitorCatalogRaw from "../../../data/catalog/competitor-products.generated.json";
import { classifyCompareIntent, evaluateProductEligibility } from "./compareEligibilityEngine";
import { promotedMatrixMultiviewerFit } from "./compareEligibilityFit";

const catalogRows = competitorCatalogRaw as Array<Record<string, unknown>>;
const catalogRow = (sku: string) => catalogRows.find((row) => row.sku === sku);

function matrixFit(competitorText: string, sku: string, productText: string) {
  return evaluateProductEligibility({
    intent: "matrix",
    competitorText,
    match: { sku, name: productText },
  });
}

describe("matrix architecture fit", () => {
  it("prefers a local HDMI matrix over an equal-size HDBaseT receiver kit", () => {
    const requirement = "4K HDR 4x4 matrix switcher for HDMI signals with 4 HDMI inputs and 4 HDMI outputs";
    const hdmi = matrixFit(requirement, "MX-0404-HDMI", "4x4 HDMI matrix with four routed HDMI outputs");
    const hdbtKit = matrixFit(requirement, "MX-0404-KIT", "4x4 HDBaseT / HDMI matrix kit with receivers");
    const scaling = matrixFit(requirement, "MX-0404-SCL", "4x4 seamless scaling HDMI matrix");

    expect(hdmi.eligibility).toBe("direct");
    expect(hdmi.fitPenalty).toBeLessThan(hdbtKit.fitPenalty);
    expect(hdmi.fitPenalty).toBeLessThan(scaling.fitPenalty);
  });

  it("prefers a matrix with explicit multiview layout evidence for a matrix multiviewer request", () => {
    const requirement = "4x4 seamless HDMI matrix and multiviewer with 4 inputs and 4 outputs";
    const multiview = evaluateProductEligibility({
      intent: "matrix",
      competitorText: requirement,
      match: {
        sku: "MX-0404-SCL",
        name: "4x4 seamless scaling HDMI matrix",
        features: ["Multiview", "Quad view", "PIP", "Scaling"],
      },
    });
    const plain = evaluateProductEligibility({
      intent: "matrix",
      competitorText: requirement,
      match: {
        sku: "MX-0404-HDMI",
        name: "4x4 seamless HDMI matrix",
        features: ["Video Wall / Multiview"],
      },
    });

    expect(multiview.eligibility).toBe("direct");
    expect(plain.eligibility).toBe("direct");
    expect(multiview.fitPenalty).toBeLessThan(plain.fitPenalty);
  });

  it("keeps plain and scaling matrices level when only scaling, not multiview, is required", () => {
    const requirement = "4K 4x4 HDMI matrix with scaling outputs";
    const scaling = evaluateProductEligibility({
      intent: "matrix",
      competitorText: requirement,
      match: { sku: "MX-0404-SCL", name: "4x4 seamless scaling HDMI matrix", features: ["Scaling"] },
    });
    const plain = evaluateProductEligibility({
      intent: "matrix",
      competitorText: requirement,
      match: { sku: "MX-0404-HDMI", name: "4x4 HDMI matrix", features: ["Scaling"] },
    });

    expect(scaling.fitPenalty).toBe(plain.fitPenalty);
  });

  it("keeps a single-output quad-view multiviewer in the multiview lane", () => {
    expect(classifyCompareIntent({
      domain: "MULTIVIEW",
      role: "quad view multiview processor and matrix switcher",
      title: "2x2 quad view multiviewer",
      inputCount: 2,
      outputCount: 1,
    }, "2x2 quad view multiviewer")).toBe("multiview");
    expect(classifyCompareIntent({
      domain: "MULTIVIEW",
      role: "4x4 seamless matrix multiviewer",
      inputCount: 4,
      outputCount: 4,
    }, "4x4 seamless matrix multiviewer")).toBe("matrix");
  });

  it("scopes promoted matrix multiviewer fit to reclassified products with video-wall processing", () => {
    expect(promotedMatrixMultiviewerFit(catalogRow("EL-44M-VW"))).toBeTypeOf("function");
    expect(promotedMatrixMultiviewerFit(catalogRow("EL-42M-PIP"))).toBeNull();
    expect(promotedMatrixMultiviewerFit(catalogRow("MX44VW"))).toBeNull();
    expect(promotedMatrixMultiviewerFit(null)).toBeNull();
  });

  it("prefers HDBaseT architecture when remote receiver transport is required", () => {
    const requirement = "4x4 HDBaseT matrix kit for CAT6 distribution with receivers";
    const hdmi = matrixFit(requirement, "MX-0404-HDMI", "4x4 local HDMI matrix with HDMI outputs");
    const hdbtKit = matrixFit(requirement, "MX-0404-KIT", "4x4 HDBaseT matrix kit with receivers");

    expect(hdbtKit.eligibility).toBe("direct");
    expect(hdbtKit.fitPenalty).toBeLessThan(hdmi.fitPenalty);
  });

  it("ranks the pure HDMI MX-0808-H2A-MK2 above the HDBaseT MXV-0808-H2A-70-V3 for a local HDMI matrix competitor", () => {
    // Lightware MMX8X8-HDMI-4K-A is an 8x8 pure-HDMI matrix. The MX-0808-H2A-MK2
    // is WyreStorm's equivalent pure-HDMI matrix; MXV-0808-H2A-70-V3 is HDBaseT.
    // The H2A in the SKU must NOT falsely flag MX-0808-H2A-MK2 as HDBaseT.
    const requirement = "Lightware MMX8X8-HDMI-4K-A 8x8 HDMI matrix switcher 8x HDMI inputs 8x HDMI outputs 4K60";
    const pureHdmi = matrixFit(
      requirement,
      "MX-0808-H2A-MK2",
      "8x8 HDMI matrix switcher with audio de-embedding",
    );
    const hdbaseT = matrixFit(
      requirement,
      "MXV-0808-H2A-70-V3",
      "8x8 HDBaseT matrix with 70m reach",
    );

    expect(pureHdmi.eligibility).toBe("direct");
    expect(hdbaseT.eligibility).toBe("direct");
    // Pure HDMI candidate must rank above HDBaseT for a local-HDMI competitor.
    expect(pureHdmi.fitPenalty).toBeLessThan(hdbaseT.fitPenalty);
  });
});
