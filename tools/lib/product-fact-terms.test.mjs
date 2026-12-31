import { describe, expect, it } from "vitest";
import { classifyTermClaim, classifyTermClaims, matchesPositiveTerm, matchesTerm } from "./product-fact-terms.mjs";
import { claimsPoe, poeClaimState, POE_TERMS } from "./governed-product-facts.mjs";

describe("product-fact term matching", () => {
  it("starts each catalogue field at the beginning after a positive match", () => {
    const samples = [
      "Supports PoE", "PoE", "PoE", "No PoE or PoH", "PoH supported",
      "PoH/PoC: No", "non-PoE ports and PoE uplinks", "Power  over\nEthernet",
      "Power over HDBaseT", "port_PoE", "poem", "",
    ];
    for (const sample of samples) {
      const expected = classifyTermClaims(sample, POE_TERMS);
      expect(poeClaimState(sample)).toBe(expected);
      expect(claimsPoe(sample)).toBe(POE_TERMS.some((term) =>
        matchesPositiveTerm(sample, term, { relatedTerms: POE_TERMS })));
    }
  });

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
    ["24x10G PoE ports and non-PoE access ports", "positive"],
    ["PoE+ ports with 240W budget", "positive"],
    ["No PoE or PoH", "negative"],
    ["PoE support: No", "negative"],
    ["PoE-free design", "negative"],
    ["Fiber uplinks only", "none"],
  ])("classifies PoE claim (%s) as %s", (sample, expected) => {
    expect(classifyTermClaim(sample, "poe", { relatedTerms: POE_TERMS })).toBe(expected);
  });

  it("classifies a PoE term family as one state", () => {
    expect(classifyTermClaims("PoE / PoH / PoC", POE_TERMS)).toBe("positive");
    expect(classifyTermClaims("No PoE or PoH", POE_TERMS)).toBe("negative");
    expect(classifyTermClaims("4x SFP+ uplinks", POE_TERMS)).toBe("none");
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
