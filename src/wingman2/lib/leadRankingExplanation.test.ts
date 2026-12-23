import { describe, expect, it } from "vitest";
import { explainLeadRanking } from "./leadRankingExplanation";
import { solutionRankingInfluence } from "./wyrestormSolutionKnowledge";

describe("lead ranking explanation", () => {
  it("explains the lead with matching answers, combination and next trade-off", () => {
    const dongle = solutionRankingInfluence("A WyreStorm USB-C dongle", 1).get("SW-640L-TX-W");
    const explanation = explainLeadRanking({
      lead: {
        sku: "SW-640L-TX-W",
        warningReasons: [],
        evidence: "Accepts 2 HDMI and 2 USB-C video inputs. 2 local HDMI display outputs.",
        combination: dongle,
      },
      next: {
        sku: "SW-660-TX-W",
        warningReasons: [],
        evidence: "Accepts 4 HDMI and 2 USB-C video inputs. 2 local HDMI display outputs. Verify the conflicting 4K60 input and dynamic charging claims before specifying higher limits. Use a compatible dongle.",
      },
      answerLabels: [
        "A WyreStorm USB-C dongle",
        "HDMI, USB-C and wireless sharing",
        "4 wired sources",
        "2 USB-C sources",
      ],
    });

    expect(explanation).toMatchObject({
      sku: "SW-640L-TX-W",
      answers: ["A WyreStorm USB-C dongle", "HDMI, USB-C and wireless sharing"],
      raisedByCombination: true,
      answersMatchCombination: true,
      combinationTitle: "APO-DG2 wireless casting dongle kit",
      next: {
        sku: "SW-660-TX-W",
        tradeOff: "It offers 4 HDMI inputs instead of 2, but its record asks you to verify the conflicting 4K60 input and dynamic charging claims before specifying higher limits.",
      },
    });

    const networkHd = solutionRankingInfluence("NetworkHD 500 1GbE AV over IP", 1).get("NHD-500-TX-V2");
    const networkHdExplanation = explainLeadRanking({
      lead: {
        sku: "NHD-500-TX-V2",
        profile: { inputCount: 1, outputCount: 1 },
        warningReasons: [],
        combination: networkHd,
      },
      next: {
        sku: "NHD-120-TX",
        profile: { inputCount: 1, outputCount: 1 },
        warningReasons: [],
      },
      answerLabels: [
        "NetworkHD 500 1GbE AV over IP for 4 sources and 6 displays.",
        "4 sources",
        "6 displays",
      ],
    });
    expect(networkHdExplanation).toMatchObject({
      answers: ["NetworkHD 500 1GbE AV over IP for 4 sources and 6 displays.", "4 sources"],
      raisedByCombination: true,
      answersMatchCombination: true,
      combinationTitle: "NetworkHD 500 4K60 AV-over-IP over 1GbE",
      next: {
        sku: "NHD-120-TX",
        tradeOff: "It is a NetworkHD 100 product, so do not mix it with the NetworkHD 500 system.",
      },
    });

    const fallback = explainLeadRanking({
      lead: {
        sku: "SW-620-TX-W",
        warningReasons: [],
        evidence: "Accepts 1 HDMI and 1 USB-C video inputs.",
      },
      next: {
        sku: "SW-640L-TX-W",
        warningReasons: [],
        evidence: "Accepts 2 HDMI and 2 USB-C video inputs.",
      },
      answerLabels: ["Meeting room", "Screen sharing"],
    });
    expect(fallback).toMatchObject({
      sku: "SW-620-TX-W",
      answers: ["Meeting room", "Screen sharing"],
      matchedAnswers: [],
      matchedTerms: [],
      raisedByCombination: false,
      answersMatchCombination: false,
      evidence: "Accepts 1 HDMI and 1 USB-C video inputs.",
    });
    expect(fallback.combinationTitle).toBeUndefined();
    expect(fallback.next?.tradeOff).toContain("offers 2 HDMI inputs and 2 USB-C inputs instead of 1 HDMI and 1 USB-C");

    const hd600 = solutionRankingInfluence("NetworkHD 600 Zero latency / lossless / 10Gb / SDVoE", 1).get("NHD-610-TX-V2");
    const hd600Explanation = explainLeadRanking({
      lead: { sku: "NHD-610-TX-V2", warningReasons: [], combination: hd600 },
      next: { sku: "NHD-600-E-TX", warningReasons: [] },
      answerLabels: [
        "Critical 10G campus routing with multiple independent displays.",
        "NetworkHD 500",
        "NetworkHD 600",
        "Zero latency / lossless / 10Gb / SDVoE",
        "Distributed AV / AV-over-IP",
      ],
    });
    expect(hd600Explanation).toMatchObject({
      answers: ["NetworkHD 600", "Zero latency / lossless / 10Gb / SDVoE"],
      raisedByCombination: true,
      answersMatchCombination: true,
      combinationTitle: "NetworkHD 600 10GbE SDVoE, multiview and video wall",
    });

    const matrix = explainLeadRanking({
      lead: {
        sku: "EXP-MX-0402-H2",
        profile: { productClass: "matrix-switch", inputCount: 2, outputCount: 2, features: { audioDeEmbed: true } },
        warningReasons: [],
      },
      next: {
        sku: "MX-0404-HDMI",
        profile: { productClass: "matrix-switch", inputCount: 2, outputCount: 4, features: { multiview: true, videoWall: true } },
        warningReasons: [],
      },
      answerLabels: ["Matrix routing", "4 displays"],
    });
    expect(matrix.next?.tradeOff).toBe("It offers 4 outputs instead of 2 and adds multiview and video wall, but the lead adds audio de-embed.");

    const roleMismatch = explainLeadRanking({
      lead: {
        sku: "NHD-500-RX-V2",
        profile: { productClass: "avoip-decoder", inputCount: 1, outputCount: 1, features: { kvm: true, dante: true } },
        warningReasons: [],
      },
      next: {
        sku: "NHD-500-TX-V2",
        profile: { productClass: "avoip-encoder", inputCount: 1, outputCount: 1, features: { usb2: true } },
        warningReasons: [],
      },
      answerLabels: ["Distributed AV"],
    });
    expect(roleMismatch.next?.tradeOff).toBe("The next alternative is a different product role (AV-over-IP encoder); the lead is the AV-over-IP decoder.");
  });

  it("names only the matched answers and excludes negative or out-of-scope answers", () => {
    const dongle = solutionRankingInfluence("A WyreStorm USB-C dongle", 1).get("SW-640L-TX-W");
    const explanation = explainLeadRanking({
      lead: { sku: "SW-640L-TX-W", warningReasons: [], combination: dongle },
      answerLabels: [
        "No Dante",
        "Room has no wireless",
        "Dante by others",
        "Video wall out of scope",
        "A WyreStorm USB-C dongle",
        "HDMI, USB-C and wireless sharing",
      ],
    });

    expect(explanation.answers).not.toContain("No Dante");
    expect(explanation.answers).not.toContain("Room has no wireless");
    expect(explanation.answers).not.toContain("Dante by others");
    expect(explanation.answers).not.toContain("Video wall out of scope");
    expect(explanation.matchedAnswers).toEqual(["A WyreStorm USB-C dongle"]);
    expect(explanation.matchedTerms).toEqual(expect.arrayContaining(["dongle"]));
    expect(explanation.answersMatchCombination).toBe(true);
  });

  it("suppresses a combination claim and shows product evidence when no captured answer matches", () => {
    const combination = solutionRankingInfluence("NetworkHD 500 1GbE AV over IP", 1).get("NHD-500-TX-V2");
    const explanation = explainLeadRanking({
      lead: {
        sku: "NHD-500-TX-V2",
        warningReasons: [],
        evidence: "1 in / 1 out. Supports audio de-embed.",
        combination,
      },
      answerLabels: ["Route sources across a room", "2 displays"],
    });

    expect(explanation.raisedByCombination).toBe(false);
    expect(explanation.answersMatchCombination).toBe(false);
    expect(explanation.matchedAnswers).toEqual([]);
    expect(explanation.matchedTerms).toEqual([]);
    expect(explanation.combinationTitle).toBeUndefined();
    expect(explanation.evidence).toBe("1 in / 1 out.");
    expect(explanation.answers).toEqual(["Route sources across a room", "2 displays"]);
  });

  it("suppresses a combination claim when the only matching labels are negative or out of scope", () => {
    const combination = solutionRankingInfluence("NetworkHD 500 1GbE AV over IP", 1).get("NHD-500-TX-V2");
    const explanation = explainLeadRanking({
      lead: {
        sku: "NHD-500-TX-V2",
        warningReasons: [],
        evidence: "1 in / 1 out.",
        combination,
      },
      answerLabels: [
        "NetworkHD 500: No",
        "NetworkHD 500 is out of scope",
        "Dante by others",
        "PoE: No",
        "Dante: none",
      ],
    });

    expect(explanation.answers).toEqual([]);
    expect(explanation.matchedAnswers).toEqual([]);
    expect(explanation.matchedTerms).toEqual([]);
    expect(explanation.raisedByCombination).toBe(false);
    expect(explanation.answersMatchCombination).toBe(false);
    expect(explanation.combinationTitle).toBeUndefined();
    expect(explanation.evidence).toBe("1 in / 1 out.");
  });

  it("names only the combination terms that match the shown answers", () => {
    const combination = solutionRankingInfluence("NetworkHD 500 1GbE AV over IP", 1).get("NHD-500-TX-V2");
    const explanation = explainLeadRanking({
      lead: {
        sku: "NHD-500-TX-V2",
        warningReasons: [],
        evidence: "1 in / 1 out.",
        combination: {
          ...combination!,
          matchedTerms: ["networkhd 500", "dante"],
        },
      },
      answerLabels: [
        "NetworkHD 500 is out of scope",
        "Dante by others",
        "NetworkHD 500 1GbE AV over IP",
      ],
    });

    expect(explanation.raisedByCombination).toBe(true);
    expect(explanation.answersMatchCombination).toBe(true);
    expect(explanation.answers).toEqual(["NetworkHD 500 1GbE AV over IP"]);
    expect(explanation.matchedAnswers).toEqual(["NetworkHD 500 1GbE AV over IP"]);
    expect(explanation.matchedTerms).toEqual(["networkhd 500"]);
    expect(explanation.evidence).toBe("1 in / 1 out.");
  });

  it("handles cautions and alternatives without a shared combination", () => {
    const sharedCaution = "Confirm the rear port clearance before installation.";
    const cautionOnly = explainLeadRanking({
      lead: {
        sku: "SW-640L-TX-W",
        profile: { productClass: "presentation-switcher", inputCount: 2, outputCount: 2 },
        warningReasons: [],
      },
      next: {
        sku: "SW-660-TX-W",
        profile: { productClass: "presentation-switcher", inputCount: 2, outputCount: 2 },
        warningReasons: [],
        evidence: sharedCaution,
      },
      answerLabels: ["Meeting room"],
    });
    expect(cautionOnly.next?.tradeOff).toBe("Its record asks you to confirm the rear port clearance before installation.");

    const nextWithCaution = explainLeadRanking({
      lead: {
        sku: "SW-640L-TX-W",
        profile: { productClass: "presentation-switcher", inputCount: 2, outputCount: 2 },
        warningReasons: [sharedCaution],
      },
      next: {
        sku: "SW-660-TX-W",
        profile: { productClass: "presentation-switcher", inputCount: 2, outputCount: 4 },
        warningReasons: [sharedCaution],
      },
      answerLabels: ["Meeting room"],
    });
    expect(nextWithCaution.next?.tradeOff).toBe(
      "It offers 4 outputs instead of 2, but its record asks you to confirm the rear port clearance before installation.",
    );

    const dongle = solutionRankingInfluence("A WyreStorm USB-C dongle", 1).get("SW-640L-TX-W");
    const otherCombination = solutionRankingInfluence("NetworkHD 500 1GbE AV over IP", 1).get("NHD-500-TX-V2");
    for (const combination of [undefined, otherCombination]) {
      const explanation = explainLeadRanking({
        lead: {
          sku: "SW-640L-TX-W",
          profile: { productClass: "presentation-switcher", inputCount: 2, outputCount: 2 },
          warningReasons: [],
          combination: dongle,
        },
        next: {
          sku: "SW-660-TX-W",
          profile: { productClass: "presentation-switcher", inputCount: 2, outputCount: 4 },
          warningReasons: [],
          ...(combination ? { combination } : {}),
        },
        answerLabels: ["A WyreStorm USB-C dongle"],
      });
      expect(explanation.next?.tradeOff).toBe("It offers 4 outputs instead of 2, but it ranks lower for your answers.");
    }
  });
});
