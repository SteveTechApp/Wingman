import { describe, expect, it } from "vitest";
import { matchesPositiveTerm, matchesTerm } from "./product-fact-terms.mjs";

const POE_TERMS = ["poe", "poh", "poc", "power over ethernet", "power over hdbaset"];

function claimsPoe(text) {
  return POE_TERMS.some((term) => matchesPositiveTerm(text, term, { relatedTerms: POE_TERMS }));
}

describe("product-fact term matching", () => {
  it("matches whole words without matching inside longer words", () => {
    expect(matchesTerm("24x10G PoE ports", "poe")).toBe(true);
    expect(matchesTerm("poem", "poe")).toBe(false);
    expect(matchesTerm("NDI camera", "ndi")).toBe(true);
    expect(matchesTerm("individuals", "ndi")).toBe(false);
  });

  it.each([
    "24x10G PoE ports",
    "PoE+ 802.3at",
    "Powered via PoE+",
    "PoH supported on the link",
    "PoE and PoH supported",
    "24x10G non-PoE ports and PoE on the uplinks",
    "No external PSU, PoE supported",
    "Not only PoE but PoH too",
  ])("keeps positive PoE claims positive: %s", (text) => {
    expect(claimsPoe(text)).toBe(true);
  });

  it.each([
    "24x10G non PoE, 4xSFP+(shared) ports",
    "non-PoE copper ports",
    "No PoE",
    "No PoE or PoH",
    "No PoE, PoH or PoC",
    "without PoE",
    "PoE: No",
    "PoE support: No",
    "PoE / PoH: No",
    "PoE/PoH: No",
    "PoE is not supported",
    "PoE not supported",
    "does not support PoE",
    "not compatible with PoE",
    "PoH is unavailable",
    "the endpoints use their own power instead of PoE from the switch",
    "local power rather than PoE",
  ])("treats negated PoE claims as absent: %s", (text) => {
    expect(claimsPoe(text)).toBe(false);
  });
});
