import { describe, expect, it } from "vitest";
import {
  affirmativeRequirementLabels,
  affirmativeRequirementText,
  isNegativeRequirementText,
  keywordMatches,
} from "./solutionKeywordMatching";

describe("solution keyword matching", () => {
  it("treats prefix and suffix negatives as absent", () => {
    expect(keywordMatches("dante", "no dante", "nodante")).toBe("none");
    expect(keywordMatches("dante", "without any dante", "withoutanydante")).toBe("none");
    expect(keywordMatches("poe", "non-poe ports", "nonpoeports")).toBe("none");
    expect(keywordMatches("poe", "poe: no", "poeno")).toBe("none");
    expect(keywordMatches("dante", "dante: none", "dantenone")).toBe("none");
    expect(keywordMatches("usb", "usb not required", "usbnotrequired")).toBe("none");
    expect(keywordMatches("poe", "poe support: unsupported", "poesupportunsupported")).toBe("none");
    expect(keywordMatches("poe", "poe support: yes", "poesupportyes")).toBe("full");
    expect(keywordMatches("4k60", "4k60 over hdbaset", "4k60overhdbaset")).toBe("full");
  });

  it("recognises negative or out-of-scope answer labels", () => {
    for (const label of [
      "No Dante",
      "Without USB",
      "Non-PoE",
      "USB not required",
      "Charging is optional",
      "Not confirmed yet",
      "Out of scope: video wall",
      "Dante: none",
    ]) {
      expect(isNegativeRequirementText(label), label).toBe(true);
    }
    expect(isNegativeRequirementText("Dante / AES67 network audio")).toBe(false);
    expect(isNegativeRequirementText("4K60 over HDBaseT")).toBe(false);
  });

  it("keeps only affirmative answer labels", () => {
    expect(affirmativeRequirementLabels([
      "No Dante",
      "Dante / AES67 network audio",
      "Non-PoE",
      "2 displays",
      "2 displays",
      "USB not required",
    ])).toEqual(["Dante / AES67 network audio", "2 displays"]);
  });

  it("drops negative clauses from structured requirement text without losing other facts", () => {
    expect(affirmativeRequirementText(["No Dante, 4K60 over HDBaseT"])).toBe("4K60 over HDBaseT");
    expect(affirmativeRequirementText(["Meeting room", "No video wall", "PoE: No", "Dante: none"]))
      .toBe("Meeting room");
    expect(affirmativeRequirementText([["4K60", "without USB"], 2])).toBe("4K60 2");
    expect(affirmativeRequirementText(["USB 2.0 KVM extender for camera and touch devices"]))
      .toBe("USB 2.0 KVM extender for camera and touch devices");
  });
});
