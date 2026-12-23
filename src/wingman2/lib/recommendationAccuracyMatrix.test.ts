import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { StoredDiscoveryBrief } from "../data/projectStore";
import { lifecycleCannotBeQuoted } from "./selectedProductLifecycle";
import { getGovernedTechnicalProfile } from "./governedProductTechnicalData";
import { networkHdFamily } from "./productChainValidation";
import { fullProductIndexRecords } from "./testHelpers/fullProductIndexRecords";
import { parseCount } from "./discoverySystemDesign";
import { selectWingmanProducts, type ProductSelectorDecision } from "./productSelectorEngine";
import {
  recommendationSlotRequest,
  resolveRecommendationSystemSlots,
} from "./recommendationsDecisionBoundary";
import { keywordMatches } from "./solutionKeywordMatching";
import { auditSolutionCombination, solutionRankingInfluence } from "./wyrestormSolutionKnowledge";
import { resolveProductLifecycle } from "./wyrestormProductLifecycle";

type Input = {
  application: string;
  sourceCount?: number | string;
  displayCount?: number | string;
  displayBehaviour?: string;
  resolution?: string;
  audioNeed?: string;
  controlNeed?: string;
  networkNeed?: string;
  networkPath?: string;
};

type CanonicalProduct = {
  sku?: string;
  description?: string;
  features?: string[];
  featureTags?: string[];
  technicalProfile?: {
    power?: { poe?: boolean; powerDelivery?: boolean };
    network?: { powerOverNetwork?: string[] };
  };
};

function toBrief(input: Input): StoredDiscoveryBrief {
  return {
    savedAt: new Date(0).toISOString(),
    roomModel: {
      application: input.application,
      applicationType: input.application,
      outcome: [input.application, input.displayBehaviour].filter(Boolean).join("; "),
      customerWording: input.application,
      sourceCount: input.sourceCount,
      displayCount: input.displayCount,
      displayBehaviour: input.displayBehaviour,
      signalStandard: input.resolution,
      resolutionRequirement: input.resolution,
      audioPath: input.audioNeed,
      audioNeeds: input.audioNeed,
      controlNeeds: input.controlNeed,
      networkAvailability: input.networkNeed,
      network: input.networkNeed,
      networkPathSelection: input.networkPath,
    },
    inference: {},
  } as StoredDiscoveryBrief;
}

let slotPool: ProductSelectorDecision[] = [];

function resolveRoom(input: Input) {
  return resolveRecommendationSystemSlots(toBrief(input), slotPool);
}

function slotByKind(result: ReturnType<typeof resolveRoom>, kind: string) {
  return result.systemSlots.find((entry) => entry.slot.kind === kind);
}

beforeAll(() => {
  slotPool = selectWingmanProducts(fullProductIndexRecords, recommendationSlotRequest());
});

describe("adversarial recommendation accuracy matrix", () => {
  it("distinguishes mirrored displays from independent multi-display routing", () => {
    const mirrored = resolveRoom({
      application: "One source shown on two displays in mirror",
      sourceCount: 1,
      displayCount: 2,
      displayBehaviour: "same source mirrored to both displays",
      resolution: "4K60",
      audioNeed: "display audio",
      controlNeed: "none",
    });
    const mirroredSplitter = slotByKind(mirrored, "splitter");
    expect(mirroredSplitter?.candidates[0]?.sku).toBe("EXP-SP-0102-H2");
    expect(mirrored.systemSlots.some((entry) => entry.slot.kind === "matrix")).toBe(false);

    const independent = resolveRoom({
      application: "contained hospitality room with fixed HDMI routing",
      sourceCount: 4,
      displayCount: 4,
      displayBehaviour: "independent routing",
      resolution: "4K60",
      audioNeed: "display audio",
      controlNeed: "room control",
    });
    const independentMatrix = slotByKind(independent, "matrix");
    expect(independentMatrix?.candidates[0]?.sku).toBe("MX-0404-HDMI");
    expect(independent.systemSlots.some((entry) => entry.slot.kind === "splitter")).toBe(false);
  });

  it("parses range bands at their floor and leaves missing quantities unknown", () => {
    expect(parseCount("5-8 sources")).toBe(5);
    expect(parseCount("3-4 displays")).toBe(3);
    expect(parseCount("9+")).toBe(9);
    expect(parseCount("unknown")).toBeNull();
    expect(parseCount("")).toBeNull();
    expect(parseCount(undefined)).toBeNull();
    expect(parseCount("0")).toBeNull();

    const missing = resolveRoom({ application: "customer wants AV for a new room" });
    expect(missing.design.architecture).toBe("undetermined");
    expect(missing.design.openQuestions).toEqual(expect.arrayContaining([
      "How many sources need to reach the screens?",
      "How many displays does the room have?",
    ]));
    expect(missing.systemSlots.flatMap((entry) => entry.candidates)).toEqual([]);
  });

  it("does not undersize a ranged room to a matrix below the band floor", () => {
    const ranged = resolveRoom({
      application: "contained hospitality venue with fixed matrix routing",
      sourceCount: "5-8 sources",
      displayCount: "5-8 displays",
      displayBehaviour: "independent routing",
      resolution: "4K60",
      audioNeed: "display audio",
      controlNeed: "room control",
    });
    const matrix = slotByKind(ranged, "matrix");
    expect(matrix, ranged.design.slots.map((slot) => slot.kind).join(", ")).toBeDefined();
    const skus = matrix?.candidates.map((candidate) => candidate.sku) ?? [];
    expect(skus).not.toContain("MX-0404-HDMI");
    expect(skus.length).toBeGreaterThan(0);
    for (const candidate of matrix?.candidates ?? []) {
      expect(candidate.profile.outputCount ?? 0, candidate.sku).toBeGreaterThanOrEqual(5);
      expect(candidate.profile.inputCount ?? 0, candidate.sku).toBeGreaterThanOrEqual(5);
    }
  });

  it("treats non-PoE, no-Dante and suffix-negated wording as exclusions", () => {
    expect(keywordMatches("poe", "non-PoE switch", "nonpoeswitch")).toBe("none");
    expect(keywordMatches("dante", "audio: no dante", "audionodante")).toBe("none");
    expect(keywordMatches("dante", "dante: no", "danteno")).toBe("none");
    expect(keywordMatches("poe", "poe: no", "poeno")).toBe("none");

    const positive = solutionRankingInfluence("room audio amplification with Dante speakers");
    expect((positive.get("AMP-260-DNT")?.boost ?? 0)).toBeGreaterThan(positive.get("AMP-2120")?.boost ?? 0);
    expect(positive.get("AMP-260-DNT")?.matchedHints.some((hint) => /dante/i.test(hint))).toBe(true);

    const negative = solutionRankingInfluence("room audio amplification with speakers, no Dante or AES67");
    expect((negative.get("AMP-2120")?.boost ?? 0)).toBeGreaterThan(negative.get("AMP-260-DNT")?.boost ?? 0);
    expect(negative.get("AMP-260-DNT")?.matchedHints.some((hint) => /dante|aes67/i.test(hint))).toBe(false);
  });

  it("keeps the non-Dante amplifier lead when the room excludes Dante", () => {
    const negativeRoom = resolveRoom({
      application: "lecture room with amplified room audio",
      sourceCount: 1,
      displayCount: 1,
      displayBehaviour: "single programme feed",
      resolution: "1080p",
      audioNeed: "room speakers with amplifier and passive loudspeakers; no Dante or AES67 audio",
    });
    const audioSlot = slotByKind(negativeRoom, "room-audio");
    expect(audioSlot?.candidates[0]?.sku).toBe("AMP-2120");
    const dntRanking = audioSlot?.ranking?.find((entry) => entry.sku === "AMP-260-DNT");
    expect(dntRanking?.matchedHints.some((hint) => /dante|aes67/i.test(hint)) ?? false).toBe(false);
  });

  it("keeps negative and out-of-scope answers out of combination hints and claims", () => {
    expect(solutionRankingInfluence("NetworkHD 500 is out of scope; video wall by others").size).toBe(0);

    const outOfScopeDante = solutionRankingInfluence("room audio amplification with speakers; Dante by others; AES67 out of scope");
    const preferred = outOfScopeDante.get("AMP-2120");
    expect(preferred?.boost ?? 0).toBeGreaterThan(0);
    expect(preferred?.matchedTerms.some((term) => /dante|aes67/i.test(term)) ?? false).toBe(false);
    expect(outOfScopeDante.get("AMP-260-DNT")?.matchedHints ?? []).toEqual([]);

    const outOfScopeRoom = resolveRoom({
      application: "lecture room with room audio amplification and speakers",
      sourceCount: 1,
      displayCount: 1,
      displayBehaviour: "single display",
      resolution: "1080p",
      audioNeed: "passive loudspeakers with amplifier",
      networkNeed: "Dante by others; AES67 out of scope; NetworkHD 500 is out of scope",
    });
    for (const entry of outOfScopeRoom.systemSlots) {
      for (const row of entry.ranking ?? []) {
        expect(row.matchedTerms.some((term) => /networkhd 500|dante|aes67/i.test(term)), `${entry.slot.kind} ${row.sku}`).toBe(false);
      }
    }
    const audioSlot = slotByKind(outOfScopeRoom, "room-audio");
    expect(audioSlot).toBeDefined();
    expect(audioSlot?.candidates[0]?.sku).toBe("AMP-2120");
    const dnt = audioSlot?.ranking?.find((entry) => entry.sku === "AMP-260-DNT");
    expect(dnt?.matchedHints.some((hint) => /dante|aes67/i.test(hint)) ?? false).toBe(false);
    expect(audioSlot?.leadExplanation?.matchedTerms.some((term) => /dante|aes67/i.test(term)) ?? false).toBe(false);
    expect(audioSlot?.leadExplanation?.answers.some((answer) => /Dante by others|out of scope/i.test(answer)) ?? false).toBe(false);
    expect(audioSlot?.leadExplanation?.evidence).toBeTruthy();
  });

  it("blocks mixed NetworkHD series and keeps AV-over-IP leads inside one family", () => {
    const audit = auditSolutionCombination(["NHD-500-TX-V2", "NHD-610-RX", "NHD-CTL-PRO-V2"]);
    const mix = audit.find((issue) => issue.id === "networkhd-series-mix");
    expect(mix?.severity).toBe("blocker");
    expect(mix?.skus).toEqual(expect.arrayContaining(["NHD-500-TX-V2", "NHD-610-RX"]));

    const six = resolveRoom({
      application: "10GbE SDVoE zero latency 4K60 AV over IP distribution",
      sourceCount: 2,
      displayCount: 2,
      displayBehaviour: "any source to any display",
      resolution: "4K60",
      networkNeed: "managed 10GbE SDVoE AV network",
    });
    for (const kind of ["avoip-encoder", "avoip-decoder"] as const) {
      const slot = slotByKind(six, kind);
      expect(slot?.candidates[0]?.sku).toBe(kind === "avoip-encoder" ? "NHD-610-TX-V2" : "NHD-610-RX");
      expect(slot?.leadExplanation?.sku).toBe(slot?.candidates[0]?.sku);
      expect(slot?.leadExplanation?.raisedByCombination).toBe(true);
      expect(slot?.leadExplanation?.combinationTitle).toContain("NetworkHD 600");
      if (slot?.leadExplanation?.answersMatchCombination) {
        expect(slot.leadExplanation.answers.length).toBeGreaterThan(0);
      }
      const families = [...new Set((slot?.candidates ?? []).map((candidate) => networkHdFamily(candidate.sku)).filter(Boolean))];
      expect(families, `${kind} candidates: ${(slot?.candidates ?? []).map((candidate) => candidate.sku).join(", ")}`).toEqual(["600"]);
    }

    const five = resolveRoom({
      application: "distributed campus 4K60 AV over IP over 1GbE, visually lossless",
      sourceCount: 4,
      displayCount: 6,
      displayBehaviour: "any source to any display",
      resolution: "4K60",
      networkNeed: "managed 1GbE AV network approved for multicast and AV VLANs",
      networkPath: "dedicated-av-lan",
    });
    for (const kind of ["avoip-encoder", "avoip-decoder"] as const) {
      const slot = slotByKind(five, kind);
      expect(slot?.candidates[0]?.sku).toBe(kind === "avoip-encoder" ? "NHD-500-TX-V2" : "NHD-500-RX-V2");
      for (const candidate of slot?.candidates ?? []) {
        expect(networkHdFamily(candidate.sku), `${kind} ${candidate.sku}`).toBe("500");
      }
    }
  });

  it("honours a negative wireless answer in real presentation recommendations", () => {
    const wireless = resolveRoom({
      application: "wireless BYOD presentation in a contained huddle room",
      sourceCount: 2,
      displayCount: 1,
      displayBehaviour: "single display",
      resolution: "4K60",
      audioNeed: "display audio",
      controlNeed: "none",
    });
    expect(slotByKind(wireless, "presentation-core")?.candidates[0]?.sku).toBe("SW-640L-TX-W");

    const wiredOnly = resolveRoom({
      application: "wired BYOD presentation in a contained huddle room",
      sourceCount: 2,
      displayCount: 1,
      displayBehaviour: "single display",
      resolution: "4K60",
      audioNeed: "display audio",
      controlNeed: "none",
      networkNeed: "no wireless presentation, local HDMI only",
    });
    const presentation = slotByKind(wiredOnly, "presentation-core");
    expect(presentation?.candidates[0]?.sku).toBe("MX-0402-MST-V2");
    expect(presentation?.leadExplanation?.sku).toBe("MX-0402-MST-V2");
    expect(presentation?.candidates.length ?? 0).toBeGreaterThan(0);
  });

  it("sizes real matrix recommendations from range floors without undersizing", () => {
    expect(parseCount("5–8 sources")).toBe(5);
    expect(parseCount("3–4 displays")).toBe(3);

    const ranged = resolveRoom({
      application: "contained hospitality venue with fixed matrix routing",
      sourceCount: "5–8 sources",
      displayCount: "5–8 displays",
      displayBehaviour: "independent routing",
      resolution: "4K60",
      audioNeed: "display audio",
      controlNeed: "room control",
    });
    const matrix = slotByKind(ranged, "matrix");
    expect(matrix, ranged.design.slots.map((slot) => slot.kind).join(", ")).toBeDefined();
    const rangedSkus = matrix?.candidates.map((candidate) => candidate.sku) ?? [];
    expect(rangedSkus).not.toContain("MX-0404-HDMI");
    expect(rangedSkus.length).toBeGreaterThan(0);
    for (const candidate of matrix?.candidates ?? []) {
      expect(candidate.profile.inputCount ?? 0, candidate.sku).toBeGreaterThanOrEqual(5);
      expect(candidate.profile.outputCount ?? 0, candidate.sku).toBeGreaterThanOrEqual(5);
    }

    const smallRange = resolveRoom({
      application: "contained hospitality room with fixed matrix routing",
      sourceCount: 2,
      displayCount: "3–4 displays",
      displayBehaviour: "independent routing",
      resolution: "4K60",
      audioNeed: "display audio",
      controlNeed: "room control",
    });
    const smallMatrix = slotByKind(smallRange, "matrix");
    expect(smallMatrix?.candidates.length ?? 0).toBeGreaterThan(0);
    for (const candidate of smallMatrix?.candidates ?? []) {
      expect(candidate.profile.inputCount ?? 0, candidate.sku).toBeGreaterThanOrEqual(2);
      expect(candidate.profile.outputCount ?? 0, candidate.sku).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps a missing display quantity open in real recommendations", () => {
    const partial = resolveRoom({
      application: "contained meeting room for four HDMI sources",
      sourceCount: 4,
      displayBehaviour: "independent routing",
      resolution: "4K60",
      audioNeed: "display audio",
      controlNeed: "room control",
    });
    expect(partial.design.openQuestions).toContain("How many displays does the room have?");
    expect(partial.design.openQuestions).not.toContain("How many sources need to reach the screens?");
    expect(partial.systemSlots.some((entry) => entry.slot.kind === "matrix" || entry.slot.kind === "splitter")).toBe(false);
    expect(partial.systemSlots.flatMap((entry) => entry.candidates).length).toBeGreaterThan(0);
  });

  it("keeps conflicting mixed-series wording inside one NetworkHD family", () => {
    const conflicting = resolveRoom({
      application: "distributed campus AV over IP distribution",
      sourceCount: 2,
      displayCount: 2,
      displayBehaviour: "any source to any display",
      resolution: "4K60",
      networkNeed: "NetworkHD 500 and 10GbE SDVoE AV network",
    });
    for (const kind of ["avoip-encoder", "avoip-decoder"] as const) {
      const slot = slotByKind(conflicting, kind);
      const families = [...new Set((slot?.candidates ?? []).map((candidate) => networkHdFamily(candidate.sku)).filter(Boolean))];
      expect(families, `${kind} candidates: ${(slot?.candidates ?? []).map((candidate) => candidate.sku).join(", ")}`).toEqual(["500"]);
      expect(slot?.leadExplanation?.sku).toBe(kind === "avoip-encoder" ? "NHD-500-TX-V2" : "NHD-500-RX-V2");
    }

    const hundred = resolveRoom({
      application: "distributed campus AV over IP distribution",
      sourceCount: 2,
      displayCount: 2,
      displayBehaviour: "any source to any display",
      resolution: "1080p",
      networkNeed: "managed 1GbE AV network H.264/H.265 NetworkHD 100",
      networkPath: "dedicated-av-lan",
    });
    for (const kind of ["avoip-encoder", "avoip-decoder"] as const) {
      const slot = slotByKind(hundred, kind);
      const families = [...new Set((slot?.candidates ?? []).map((candidate) => networkHdFamily(candidate.sku)).filter(Boolean))];
      expect(families, `${kind} candidates: ${(slot?.candidates ?? []).map((candidate) => candidate.sku).join(", ")}`).toEqual(["100"]);
    }
    expect(slotByKind(hundred, "avoip-encoder")?.leadExplanation?.sku).toBe("NHD-120-TX");
    expect(slotByKind(hundred, "avoip-decoder")?.leadExplanation?.sku).toBe("NHD-120-RX");

    const audit = auditSolutionCombination(["NHD-120-TX", "NHD-610-RX", "NHD-CTL-PRO-V2"]);
    const mix = audit.find((issue) => issue.id === "networkhd-series-mix");
    expect(mix?.severity).toBe("blocker");
    expect(mix?.skus).toEqual(expect.arrayContaining(["NHD-120-TX", "NHD-610-RX"]));
  });

  it("keeps superseded and do-not-spec SKUs out of eligible recommendation decisions", () => {
    const superseded = resolveProductLifecycle("SYN-TOUCH10");
    expect(superseded.recommendable).toBe(false);
    expect(superseded.supersededBy).toBe("SYN-TOUCH10-V3");
    expect(lifecycleCannotBeQuoted(superseded)).toBe(true);
    expect(resolveProductLifecycle("SYN-TOUCH10-V3").recommendable).toBe(true);

    const blockedSku = resolveProductLifecycle("NHD-500");
    expect(blockedSku.recommendable).toBe(false);
    expect(blockedSku.status).toBe("do-not-spec");
    expect(lifecycleCannotBeQuoted(blockedSku)).toBe(true);

    const supersededDecision = slotPool.find((decision) => decision.sku === "SYN-TOUCH10");
    const doNotSpecDecision = slotPool.find((decision) => decision.sku === "NHD-500");
    expect(supersededDecision?.eligible).toBe(false);
    expect(supersededDecision?.rejectionReasons.join(" ")).toMatch(/superseded/i);
    expect(doNotSpecDecision?.eligible).toBe(false);
    expect(doNotSpecDecision?.rejectionReasons.join(" ")).toMatch(/do-not-spec|not a current lead/i);
  });

  it("keeps the corrected M4300 non-PoE record free of PoE claims across surfaces", () => {
    const canonical = JSON.parse(readFileSync("data/wingman-canonical-product-store.json", "utf8")) as CanonicalProduct[] | { products?: CanonicalProduct[] };
    const canonicalProducts = Array.isArray(canonical) ? canonical : canonical.products ?? [];
    const summary = JSON.parse(readFileSync("public/product-intelligence-summary.json", "utf8")) as { products?: Array<CanonicalProduct & { technicalEvidence?: unknown }> };

    const nonPoe = canonicalProducts.find((product) => product.sku === "M4300-XSM4324CS-24X");
    const nonPoeSummary = summary.products?.find((product) => product.sku === "M4300-XSM4324CS-24X");
    const poeModel = canonicalProducts.find((product) => product.sku === "M4300-XSM4316PA-16X");
    const poeSummary = summary.products?.find((product) => product.sku === "M4300-XSM4316PA-16X");

    expect(nonPoe?.description).toMatch(/24x10g non poe/i);
    expect(nonPoe?.features ?? []).not.toContain("PoE / PoH / PoC");
    expect((nonPoe?.features ?? []).some((feature) => /^poe\b/i.test(feature))).toBe(false);
    expect((nonPoe?.featureTags ?? []).some((feature) => /^poe\b/i.test(feature))).toBe(false);
    expect(nonPoe?.technicalProfile?.power?.poe).toBe(false);
    expect(nonPoe?.technicalProfile?.network?.powerOverNetwork ?? []).toEqual([]);
    expect(nonPoeSummary?.description).toMatch(/24x10g non poe/i);
    expect(nonPoeSummary?.features ?? []).not.toContain("PoE / PoH / PoC");
    expect(JSON.stringify(nonPoeSummary?.technicalEvidence ?? {})).not.toMatch(/poe/i);
    const profile = getGovernedTechnicalProfile("M4300-XSM4324CS-24X");
    expect(profile).toBeDefined();
    expect(profile?.features?.poe).not.toBe(true);
    expect((profile?.power ?? []).some((line) => /poe|poh/i.test(line))).toBe(false);

    // Positive control: the PoE+ sibling keeps its PoE tag and budget so the
    // negation guard cannot hide a real PoE capability.
    expect(poeModel?.features ?? []).toContain("PoE / PoH / PoC");
    expect(poeModel?.description).toMatch(/199W PoE budget/i);
    expect(poeSummary?.features ?? []).toContain("PoE / PoH / PoC");
  });
});
