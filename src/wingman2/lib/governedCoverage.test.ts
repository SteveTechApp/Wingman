import { describe, expect, it } from "vitest";
import { governedCoverageSummary } from "./governedCoverage";

describe("governed coverage summary", () => {
  it("reports full governed coverage with human-verified separated from machine-transcribed", () => {
    const summary = governedCoverageSummary();
    // Keep full confirmation mandatory as new profiles enter the catalogue.
    expect(summary.total).toBeGreaterThanOrEqual(206);
    expect(summary.verified).toBe(summary.total);
    expect(summary.verifiedWithWarning).toBe(0);
    expect(summary.reviewRequired).toBe(0);
    expect(summary.verifiedPct).toBe(100);
  });

  it("reports the compare-ready subset consistently with the decision engine rule", () => {
    const summary = governedCoverageSummary();
    // Profiles with a mandatory host dependency (e.g. APO-DG2) or no video
    // resolution are not compare-ready even when verified - the summary
    // delegates to the decision engine's exactProfileData rule. Pass 3
    // verified the remaining 90, but verification alone does not make a
    // passive accessory compare-ready.
    expect(summary.compareReady).toBeGreaterThanOrEqual(120);
    expect(summary.compareReady).toBeLessThanOrEqual(summary.total);
  });
});
