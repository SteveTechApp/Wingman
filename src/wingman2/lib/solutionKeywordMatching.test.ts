import { describe, expect, it } from "vitest";
import {
  affirmativeRequirementLabels,
  affirmativeRequirementText,
  isNegativeRequirementText,
  keywordHasNegatedMention,
  keywordMatches,
} from "./solutionKeywordMatching";

type KeywordMatch = "full" | "tokens" | "none";

type KeywordMatchRow = {
  label: string;
  term: string;
  text: string;
  expected: KeywordMatch;
};

function runKeywordMatch(row: KeywordMatchRow): KeywordMatch {
  const lower = row.text.toLowerCase();
  return keywordMatches(row.term.toLowerCase(), lower, lower.replace(/[^a-z0-9]/g, ""));
}

const negationAndPunctuationRows: KeywordMatchRow[] = [
  { label: "no", term: "dante", text: "no dante", expected: "none" },
  { label: "not", term: "dante", text: "not dante", expected: "none" },
  { label: "without", term: "dante", text: "without any dante", expected: "none" },
  { label: "non with a hyphen", term: "poe", text: "non-PoE ports", expected: "none" },
  { label: "non with a space", term: "poe", text: "non poe ports", expected: "none" },
  { label: "not after the term", term: "usb", text: "usb not required", expected: "none" },
  { label: "suffix no", term: "poe", text: "PoE: no", expected: "none" },
  { label: "suffix none", term: "dante", text: "Dante: none", expected: "none" },
  { label: "suffix not applicable", term: "dante", text: "Dante: not applicable", expected: "none" },
  { label: "has no support", term: "dante", text: "Dante has no support", expected: "none" },
  { label: "does not support", term: "dante", text: "Dante does not support this", expected: "none" },
  { label: "optional support", term: "dante", text: "Dante support: optional", expected: "none" },
  { label: "hyphen to be confirmed", term: "dante", text: "Dante - to be confirmed", expected: "none" },
  { label: "unsupported suffix", term: "poe", text: "PoE support: unsupported", expected: "none" },
  { label: "parenthesised no", term: "dante", text: "audio (no dante)", expected: "none" },
  { label: "hyphenated no", term: "dante", text: "no-dante", expected: "none" },
  { label: "colon suffix", term: "dante", text: "Dante: no.", expected: "none" },
  { label: "slash coordinated list", term: "aes67", text: "no Dante/AES67", expected: "none" },
  { label: "comma starts a new clause", term: "4k60", text: "no Dante, 4K60", expected: "full" },
  { label: "affirmative suffix", term: "poe", text: "PoE support: yes", expected: "full" },
  { label: "no extra hardware stays positive", term: "dante", text: "dante no extra hardware", expected: "full" },
  { label: "not optional stays positive", term: "dante", text: "dante is not optional", expected: "full" },
  { label: "without separate controller stays positive", term: "dante", text: "dante without separate controller", expected: "full" },
];

const phraseMatchingRows: KeywordMatchRow[] = [
  { label: "exact phrase", term: "short run", text: "a short run, 35 m", expected: "full" },
  { label: "plain phrase", term: "4k60 over hdbaset", text: "4K60 over HDBaseT", expected: "full" },
  { label: "plural word", term: "speaker", text: "passive speakers", expected: "full" },
  { label: "plural phrase word", term: "short run", text: "short runs, 35 m", expected: "full" },
  { label: "plural multi-word phrase", term: "ceiling microphone", text: "ceiling microphones", expected: "full" },
  { label: "y to ies plural", term: "category", text: "two categories", expected: "full" },
  { label: "punctuation between phrase words", term: "short run", text: "short-run cable", expected: "tokens" },
  { label: "reversed word order", term: "short run", text: "run short", expected: "tokens" },
  { label: "reversed word order with punctuation", term: "dante amplifier", text: "amplifier, dante", expected: "tokens" },
  { label: "negated token blocks reversed order", term: "dante amplifier", text: "no dante or aes67 with amplifier", expected: "none" },
  { label: "punctuated token order", term: "70 m 4k", text: "4k, 70 m", expected: "tokens" },
  { label: "punctuation inside term", term: "4:4:4", text: "4K60 4:4:4 output", expected: "full" },
  { label: "plus sign delimits whole term", term: "poe", text: "PoE+, 10G", expected: "full" },
  { label: "hyphenated whole word", term: "usb", text: "USB-C input", expected: "full" },
  { label: "partial word", term: "poe", text: "poetry switch", expected: "none" },
  { label: "partial conjunction", term: "quad", text: "quadrant", expected: "none" },
  { label: "partial word inside compound", term: "speaker", text: "loudspeakers", expected: "none" },
  { label: "partial phrase word", term: "short run", text: "short runway", expected: "none" },
  { label: "partial numeric phrase", term: "70 m", text: "170 m", expected: "none" },
  { label: "partial alphanumeric term", term: "4k60", text: "4k600", expected: "none" },
  { label: "shorter alphanumeric term", term: "4k", text: "4k60", expected: "none" },
  { label: "partial word inside hyphenated phrase", term: "run", text: "short-runway", expected: "none" },
];

describe("solution keyword matching", () => {
  it.each(negationAndPunctuationRows)("handles negation and punctuation: $label", (row) => {
    expect(runKeywordMatch(row), row.label).toBe(row.expected);
  });

  it.each(phraseMatchingRows)("matches phrase with $label", (row) => {
    expect(runKeywordMatch(row), row.label).toBe(row.expected);
  });

  it("detects negated mentions even when another mention is affirmative", () => {
    expect(keywordHasNegatedMention("dante", "dante, without any dante")).toBe(true);
    expect(keywordHasNegatedMention("dante", "dante by others, dante")).toBe(true);
    expect(keywordHasNegatedMention("dante", "dante / aes67 network audio")).toBe(false);
    expect(keywordHasNegatedMention("dante", "dante without separate controller")).toBe(false);
    expect(keywordHasNegatedMention("dante", "dante no extra hardware")).toBe(false);
    expect(keywordHasNegatedMention("dante", "dante is not optional")).toBe(false);
  });

  it("treats out-of-scope and other-party wording as absent", () => {
    for (const phrase of [
      "dante by others",
      "dante is handled by others",
      "dante: out of scope",
      "dante audio is out of scope",
      "dante not applicable",
      "dante supplied by others",
      "dante owner supplied",
    ]) {
      expect(keywordMatches("dante", phrase, phrase.replace(/[^a-z0-9]/g, "")), phrase).toBe("none");
    }
    expect(keywordMatches("dante", "out of scope: dante", "outofscopedante")).toBe("none");
    expect(keywordMatches("4k60", "dante by others, 4k60", "dantebyothers4k60")).toBe("full");
    expect(keywordMatches("4k60", "dante by others and 4k60", "dantebyothersand4k60")).toBe("full");
    expect(keywordMatches("4k60", "dante: out of scope; 4k60", "danteoutofscope4k60")).toBe("full");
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
      "Dante by others",
      "Audio handled by others",
      "NetworkHD 500 is out of scope",
      "Owner-supplied amplifier",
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
      "Dante by others",
      "Video wall out of scope",
      "4K60 over HDBaseT",
    ])).toEqual(["Dante / AES67 network audio", "2 displays", "4K60 over HDBaseT"]);
  });

  it("drops negative clauses from structured requirement text without losing other facts", () => {
    expect(affirmativeRequirementText(["No Dante, 4K60 over HDBaseT"])).toBe("4K60 over HDBaseT");
    expect(affirmativeRequirementText(["Meeting room", "No video wall", "PoE: No", "Dante: none"]))
      .toBe("Meeting room");
    expect(affirmativeRequirementText([["4K60", "without USB"], 2])).toBe("4K60 2");
    expect(affirmativeRequirementText(["USB 2.0 KVM extender for camera and touch devices"]))
      .toBe("USB 2.0 KVM extender for camera and touch devices");
    expect(affirmativeRequirementText([
      "room audio amplification with speakers",
      "Dante audio by others",
      "Video wall out of scope",
      "4K60",
    ])).toBe("room audio amplification with speakers 4K60");
    expect(affirmativeRequirementText(["Dante by others and 4K60"])).toBe("4K60");
    expect(affirmativeRequirementText(["Dante and AES67 by others"])).toBe("");
    expect(affirmativeRequirementText(["Dante by others and AES67 by others"])).toBe("");
  });
});
