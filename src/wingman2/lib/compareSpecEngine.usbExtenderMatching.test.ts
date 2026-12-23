import { describe, expect, it, vi } from "vitest";

vi.mock("./productIntelligenceIndexCache", async () => {
  const { fullProductIndexRecords } = await import("./testHelpers/fullProductIndexRecords");
  const index = { products: fullProductIndexRecords };
  return {
    loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
    loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
  };
});

import {
  buildFieldVerdicts,
  loadWyrestormIndex,
  normalizeWyrestorm,
  runSpecShowdown,
  type ShowdownResult,
} from "./compareSpecEngine";

function expectFound(result: ShowdownResult): asserts result is Extract<ShowdownResult, { coverage: "found" }> {
  expect(result.coverage).toBe("found");
  if (result.coverage !== "found") throw new Error("Expected competitor coverage.");
  expect(result.matches.length).toBeGreaterThan(0);
}

describe("spec-engine USB extender matching", () => {
  it("leads Blustream UEX3C-KIT with USB 3.2 extenders, not the fiber video extender EXF-300-H2", async () => {
    const result = await runSpecShowdown("Blustream", "UEX3C-KIT");
    expectFound(result);

    const top = result.matches[0];
    expect(top.sheet.sku).toBe("EX-100-IW-USBC");
    expect(top.decision).toBe("closest-technical-match");
    expect(top.verdicts.find((verdict) => verdict.field === "usb")).toMatchObject({
      competitorValue: "USB 3.2",
      wyrestormValue: "USB 3.2",
      verdict: "match",
    });
    expect(result.matches.map((match) => match.sheet.sku)).toContain("EX-100-USB3");
    expect(result.matches.map((match) => match.sheet.sku)).not.toContain("EXF-300-H2");

    const entries = await loadWyrestormIndex();
    const exf = normalizeWyrestorm(entries.find((entry) => entry.sku === "EXF-300-H2")!);
    expect(exf.evidenceUsbVersion).toBe("");
    expect(buildFieldVerdicts(result.competitor, exf).find((verdict) => verdict.field === "usb")).toMatchObject({
      competitorValue: "USB 3.2",
      wyrestormValue: "Unverified",
      verdict: "gap",
    });
  });
});
