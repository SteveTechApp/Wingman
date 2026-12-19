import { describe, expect, it } from "vitest";
import type { RankedFinderProduct } from "./productFinderRanking";
import { buildFinderLeadGuidance } from "./productFinderLeadGuidance";

const amp = {
  sku: "AMP-2120",
  warningReasons: [],
  splitterCapabilities: [],
  finderReasons: [],
  profile: {
    specEvidence: {
      io: "2 channels at 240 W",
      usb: null,
      reach: null,
      connectors: [],
      transport: [],
      source: "governed",
    },
  },
} as unknown as RankedFinderProduct;

describe("Product Finder lead guidance", () => {
  it("uses actionable affirmative answers and product spec evidence for the explanation", () => {
    const guidance = buildFinderLeadGuidance({
      lead: amp,
      next: undefined,
      system: undefined,
      needLabel: "Room audio amplification",
      workflowQuestions: [],
      workflowAnswers: {},
      workflowSummary: ["Dante by others", "Video wall out of scope", "Room audio amplification"],
      splitterRequirements: [],
      groupRequirements: [],
      connectionLabels: ["No Dante", "Dante by others", "HDMI"],
    });

    expect(guidance.leadExplanation?.sku).toBe("AMP-2120");
    expect(guidance.leadExplanation?.answers).toEqual(["HDMI"]);
    expect(guidance.leadExplanation?.matchedAnswers).toEqual([]);
    expect(guidance.leadExplanation?.matchedTerms).toEqual([]);
    expect(guidance.leadExplanation?.raisedByCombination).toBe(false);
    expect(guidance.leadExplanation?.answersMatchCombination).toBe(false);
    expect(guidance.leadExplanation?.evidence).toBe("2 channels at 240 W");
  });
});
