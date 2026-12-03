import { describe, expect, it } from "vitest";
import type { ScoredCandidate } from "../features/compare";
import {
  assessCompetitorConnectorCoverage,
  buildWyrestormIoSnapshot,
  buildWyrestormSummary,
  compareNetworkClassLabel,
} from "./compare/compareComparisonFacts";

function candidate(sku: string, role: string, transport: string): ScoredCandidate {
  return {
    product: { sku, name: sku, role, transport, productClass: role, family: "", tags: [], caveat: "" },
    score: 70,
    verdict: "VERIFY",
    matched: [],
    checks: [],
    gaps: [],
    partialMatches: [],
    mismatches: [],
    unknowns: [],
    blockers: [],
    dependencies: [],
    outcomeLabel: "",
  };
}

describe("WyreStorm port evidence", () => {
  it.each([
    {
      sku: "MX-1007-HYB",
      role: "Matrix",
      inputs: ["7x HDMI inputs", "1x USB-C input", "1x HDBaseT input", "1x NetworkHD input"],
      outputs: ["4x HDMI outputs", "2x HDBaseT outputs", "1x NetworkHD output"],
      inputFamilies: ["USB-C", "HDMI", "HDBaseT/TPS", "Network/LAN"],
      outputFamilies: ["HDMI", "HDBaseT/TPS", "Network/LAN"],
    },
    {
      sku: "MX-0403-H3-MST",
      role: "Presentation switcher",
      inputs: ["2x HDMI inputs", "2x USB-C inputs"],
      outputs: ["2x HDMI outputs", "1x HDBaseT output"],
      inputFamilies: ["HDMI", "USB-C"],
      outputFamilies: ["HDMI", "HDBaseT/TPS"],
    },
    {
      sku: "EX3-100-EARC",
      role: "Point-to-point extension",
      inputs: ["1x HDMI input", "1x HDBaseT input (receiver link)"],
      outputs: ["1x HDBaseT output (transmitter link)", "1x HDMI loop output (non-routed)", "1x HDMI output (receiver)"],
      inputFamilies: ["HDMI", "HDBaseT/TPS"],
      outputFamilies: ["HDBaseT/TPS", "HDMI"],
    },
  ])("uses directional governed ports for $sku", ({ sku, role, inputs, outputs, inputFamilies, outputFamilies }) => {
    const match = candidate(sku, role, "HDBaseT / HDMI");
    const facts = new Map(buildWyrestormSummary(match).comparisonFacts.map(({ label, value }) => [label, value]));
    expect(facts.get("Inputs")?.split(", ").sort()).toEqual([...inputs].sort());
    expect(facts.get("Outputs")?.split(", ").sort()).toEqual([...outputs].sort());
    expect(buildWyrestormIoSnapshot(match.product)).toMatchObject({ inputFamilies, outputFamilies });
    if (sku === "EX3-100-EARC") expect(facts.get("Other video I/O")).toBeUndefined();
  });

  it.each(["CAM-420-PTZ", "CAM-210-NDI-PTZ"])("uses the real HDMI output direction on %s", (sku) => {
    const match = candidate(sku, "PTZ camera", "HDMI / IP");
    const facts = new Map(buildWyrestormSummary(match).comparisonFacts.map(({ label, value }) => [label, value]));
    expect(facts.get("Inputs")).toBe("No video input");
    expect(facts.get("Outputs")).toBe("1x HDMI output");
    expect(buildWyrestormIoSnapshot(match.product).inputFamilies).toEqual([]);
    if (sku === "CAM-420-PTZ") expect(facts.get("USB")).toBe("1x USB-C, 1x USB-A");
  });

  it("keeps an integrated streaming codec out of the AV-over-IP network class row", () => {
    expect(compareNetworkClassLabel(
      { avoipCodec: "H.264", networkSpeed: "1GbE", networkSpeedConfidence: "inferred" },
      "HDBaseT presentation switcher",
      false,
    )).toBe("");
  });
});

describe("competitor connector coverage", () => {
  it("keeps balanced HDMI plus DVI/VGA I/O viable while disclosing the gaps", () => {
    const result = assessCompetitorConnectorCoverage({
      inputFamilies: ["HDMI", "DVI", "VGA"],
      outputFamilies: ["HDMI"],
      additionalVideoFamilies: ["DVI", "VGA"],
      waivedAdditionalVideoFamilies: [],
    });

    expect(result.unsupportedFamilies).toEqual(["DVI", "VGA"]);
    expect(result.predominantlyUnsupported).toBe(false);
  });

  it("keeps additional SDI as a disclosed gap when supported families predominate", () => {
    const result = assessCompetitorConnectorCoverage({
      inputFamilies: ["HDMI", "USB-C", "SDI"],
      outputFamilies: ["HDMI", "HDBaseT/TPS"],
      additionalVideoFamilies: ["SDI"],
      waivedAdditionalVideoFamilies: [],
    });

    expect(result.supportedFamilies).toEqual(["HDMI", "USB-C", "HDBaseT/TPS"]);
    expect(result.predominantlyUnsupported).toBe(false);
  });

  it("rejects a product whose video I/O has no native WyreStorm family", () => {
    const result = assessCompetitorConnectorCoverage({
      inputFamilies: ["DVI", "VGA"],
      outputFamilies: ["SDI"],
      additionalVideoFamilies: ["DVI", "VGA", "SDI"],
      waivedAdditionalVideoFamilies: [],
    });

    expect(result.supportedFamilies).toEqual([]);
    expect(result.predominantlyUnsupported).toBe(true);
  });
});
