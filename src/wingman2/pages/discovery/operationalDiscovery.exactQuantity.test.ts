import { describe, expect, it } from "vitest";
import type { DiscoveryQuestion } from "./discoveryTypes";
import { applyExactQuantity } from "./operationalDiscovery";

const bands: Array<[number, string]> = [
  [1, "one-display"], [2, "two-displays"], [8, "three-eight-displays"], [256, "nine-plus-displays"],
];
const field = "display-count-exact";
const question = {
  id: "displays",
  options: [
    { value: "one-display", label: "One" },
    { value: "two-displays", label: "Two" },
    { value: "three-eight-displays", label: "Three to eight" },
    { value: "nine-plus-displays", label: "Nine or more" },
  ],
} as unknown as DiscoveryQuestion;

describe("exact quantity apply", () => {
  it("sets the exact count and its governed band", () => {
    expect(applyExactQuantity({}, question, field, bands, "6"))
      .toMatchObject({ [field]: "6", displays: "three-eight-displays" });
  });

  it("clears the exact count without clearing the chosen band", () => {
    const next = applyExactQuantity({ [field]: "6", displays: "three-eight-displays" }, question, field, bands, "");
    expect(next?.[field]).toBeUndefined();
    expect(next?.displays).toBe("three-eight-displays");
  });

  it.each(["0", "1.5", "257"])("rejects an out-of-range count (%s)", value => {
    expect(applyExactQuantity({}, question, field, bands, value)).toBeUndefined();
  });

  it("rejects a count below the question's captured minimum", () => {
    expect(applyExactQuantity({}, question, field, bands, "2", 3)).toBeUndefined();
  });

  it("rejects a band the governed question does not offer", () => {
    const unsupported: Array<[number, string]> = [[5, "five-plus"]];
    expect(applyExactQuantity({}, question, field, unsupported, "5")).toBeUndefined();
  });

  it("does nothing without its governed question", () => {
    expect(applyExactQuantity({}, undefined, field, bands, "2")).toBeUndefined();
  });
});
