import { describe, expect, it } from "vitest";
import type { StoredDiscoveryBrief } from "../wingman2/data/projectStore";
import { recommendationSlotRequest, resolveRecommendationSystemSlots } from "../wingman2/lib/recommendationsDecisionBoundary";
import { selectWingmanProducts } from "../wingman2/lib/productSelectorEngine";
import { fullProductIndexRecords } from "../wingman2/lib/testHelpers/fullProductIndexRecords";
import { functions } from "../wingman2/pages/productFinder/ProductFinderChrome";
import { readFinderFeatureFacts } from "../wingman2/pages/productFinder/productFinderFeatures";
import { buildFinderLeadGuidance } from "../wingman2/pages/productFinder/productFinderLeadGuidance";
import { recommendPresentationSystem } from "../wingman2/pages/productFinder/productFinderPresentation";
import { solutionRankingInfluence, weightedSolutionRankingBoost } from "../wingman2/lib/wyrestormSolutionKnowledge";
import { rankProductFinderPool, type FinderNeed, type RankedFinderProduct } from "../wingman2/pages/productFinder/productFinderRanking";
import { getFinderWorkflowQuestions } from "../wingman2/pages/productFinder/productFinderWorkflows";

const finderDecisions = selectWingmanProducts(fullProductIndexRecords, {
  mode: "finder",
  includeAccessories: false,
  includeCables: false,
  includeDependencies: false,
  includeDiscontinued: false,
  includeBrowseOnly: false,
});

const soundAnswers = {
  "audio-function": "audio-amplify",
  "audio-transport": "audio-dante",
};

const needLabels = Object.fromEntries(functions.map(({ id, label }) => [id, label])) as Record<FinderNeed, string>;

function selectedWorkflowSummary(need: FinderNeed, answers: Record<string, string>) {
  return getFinderWorkflowQuestions(need, answers).flatMap((question) => {
    const selected = answers[question.id];
    return question.options.filter((option) => option.id === selected).map((option) => option.label);
  });
}

function featureRequirementLabels(
  need: FinderNeed,
  answers: Record<string, string[]>,
  product: RankedFinderProduct["product"],
) {
  const facts = readFinderFeatureFacts(need, product);
  return Object.entries(answers).flatMap(([id, values]) => values.map((value) =>
    facts.find((fact) => fact.id === id)?.options.find((option) => option.value === value)?.label ?? value));
}

function finderLeadExplanation(
  ranked: RankedFinderProduct[],
  answers: Record<string, string>,
  options: { need?: FinderNeed; featureAnswers?: Record<string, string[]> } = {},
) {
  const need = options.need ?? "sound";
  const questions = getFinderWorkflowQuestions(need, answers);
  const groupRequirements = options.featureAnswers
    ? featureRequirementLabels(need, options.featureAnswers, ranked[0]!.product)
    : [];
  return buildFinderLeadGuidance({
    lead: ranked[0],
    next: ranked[1],
    system: undefined,
    needLabel: needLabels[need],
    workflowQuestions: questions,
    workflowAnswers: answers,
    workflowSummary: selectedWorkflowSummary(need, answers),
    splitterRequirements: [],
    groupRequirements,
    connectionLabels: [],
  });
}

function presentationGuidance(
  system: NonNullable<ReturnType<typeof recommendPresentationSystem>>,
  answers: Record<string, string>,
) {
  return buildFinderLeadGuidance({
    lead: undefined,
    next: undefined,
    system,
    needLabel: needLabels.present,
    workflowQuestions: getFinderWorkflowQuestions("present", answers),
    workflowAnswers: answers,
    workflowSummary: selectedWorkflowSummary("present", answers),
    splitterRequirements: [],
    groupRequirements: [],
    connectionLabels: [],
  }).systemGuidance;
}

function gateOut<T extends { sku: string; eligible: boolean }>(decisions: T[], sku: string): T[] {
  return decisions.map((decision) => decision.sku === sku ? { ...decision, eligible: false } : decision);
}

function findDecisionsEligible(sku: string): boolean {
  return finderDecisions.find((decision) => decision.sku === sku)?.eligible ?? false;
}

describe("ranking hints across product surfaces", () => {
  it("Product Finder applies a hint boost only to an eligible lead and explains that lead", () => {
    expect(finderDecisions.find(({ sku }) => sku === "AMP-2120")?.eligible).toBe(true);
    expect(finderDecisions.find(({ sku }) => sku === "AMP-260-DNT")?.eligible).toBe(true);

    const baseline = rankProductFinderPool(finderDecisions, "sound", [], { "audio-function": "audio-amplify" });
    expect(baseline[0]?.sku).toBe("AMP-2120");

    const ranked = rankProductFinderPool(finderDecisions, "sound", [], soundAnswers);
    const lead = ranked[0]!;
    const next = ranked[1]!;
    expect(lead.sku).toBe("AMP-260-DNT");
    expect(lead.solutionInfluence?.matchedHints.some((hint) => /dante/i.test(hint))).toBe(true);
    expect(lead.finderReasons).toContain(`Matches documented combination: ${lead.solutionInfluence?.combinationTitle}.`);
    expect(lead.finderScore).toBeGreaterThan(next.finderScore);

    const explanation = finderLeadExplanation(ranked, soundAnswers).leadExplanation!;
    expect(explanation.sku).toBe(lead.sku);
    expect(explanation.raisedByCombination).toBe(true);
    expect(explanation.combinationTitle).toBe(lead.solutionInfluence?.combinationTitle);
    expect(explanation.matchedTerms.some((term) => /dante/i.test(term))).toBe(true);
    expect(explanation.next?.sku).toBe(next.sku);
    expect(explanation.next?.tradeOff).toBeTruthy();

    const gatedRanking = rankProductFinderPool(gateOut(finderDecisions, "AMP-260-DNT"), "sound", [], soundAnswers);
    expect(gatedRanking.map(({ sku }) => sku)).not.toContain("AMP-260-DNT");
    const gatedLead = gatedRanking[0]!;
    const gatedNext = gatedRanking[1]!;
    expect(gatedLead.sku).toBe("AMP-2120");
    expect(gatedNext.sku).toBeTruthy();
    expect(gatedLead.solutionInfluence?.matchedHints ?? []).toEqual([]);
    expect(gatedLead.finderReasons).toContain(`Matches documented combination: ${gatedLead.solutionInfluence?.combinationTitle}.`);

    const gatedExplanation = finderLeadExplanation(gatedRanking, soundAnswers).leadExplanation!;
    expect(gatedExplanation.sku).toBe(gatedLead.sku);
    expect(gatedExplanation.raisedByCombination).toBe(true);
    expect(gatedExplanation.combinationTitle).toBe(gatedLead.solutionInfluence?.combinationTitle);
    expect(gatedExplanation.combinationTitle).toBeTruthy();
    expect(gatedExplanation.next?.sku).toBe(gatedNext.sku);
    expect(gatedExplanation.next?.tradeOff).toBeTruthy();
  });

  it("Product Finder ranks an answer that contains only a fibre SFP hint with its documented combination", () => {
    const fibreLabel = "Fibre SFP / SFP+";
    const fibreAnswers = { "network-media": [fibreLabel] };
    expect(finderDecisions.find(({ sku }) => sku === "NHD-600-TRXF")?.eligible).toBe(true);
    const baseline = rankProductFinderPool(finderDecisions, "network", [], {}, {}, {});
    const ranked = rankProductFinderPool(finderDecisions, "network", [], {}, {}, fibreAnswers);
    const lead = ranked[0]!;
    const next = ranked[1]!;
    expect(lead.sku).toBe("NHD-600-TRXF");
    expect(lead.sku).not.toBe(baseline[0]?.sku);
    expect(lead.solutionInfluence?.combinationId).toBe("nhd-600-sdvoe");
    expect(lead.solutionInfluence?.matchedHints.some((hint) => /fibre|fiber|sfp/i.test(hint))).toBe(true);
    expect(lead.finderReasons).toContain(`Matches documented combination: ${lead.solutionInfluence?.combinationTitle}.`);
    expect(lead.finderScore).toBeGreaterThan(next.finderScore);

    expect(featureRequirementLabels("network", fibreAnswers, lead.product)).toEqual([fibreLabel]);
    const explanation = finderLeadExplanation(ranked, {}, {
      need: "network",
      featureAnswers: fibreAnswers,
    }).leadExplanation!;
    expect(explanation.sku).toBe(lead.sku);
    expect(explanation.raisedByCombination).toBe(true);
    expect(explanation.combinationTitle).toBe(lead.solutionInfluence?.combinationTitle);
    expect(explanation.matchedTerms.some((term) => /fibre|fiber|sfp/i.test(term))).toBe(true);
    expect(explanation.next?.sku).toBe(next.sku);
    expect(explanation.next?.tradeOff).toBeTruthy();

    const gatedRanking = rankProductFinderPool(gateOut(finderDecisions, "NHD-600-TRXF"), "network", [], {}, {}, fibreAnswers);
    expect(gatedRanking.map(({ sku }) => sku)).not.toContain("NHD-600-TRXF");
    const gatedLead = gatedRanking[0]!;
    const gatedNext = gatedRanking[1]!;
    expect(findDecisionsEligible(gatedLead.sku)).toBe(true);
    expect(gatedLead.solutionInfluence?.matchedHints ?? []).toEqual([]);
    expect(gatedLead.finderReasons.join(" ")).not.toContain("Matches documented combination");
    expect(featureRequirementLabels("network", fibreAnswers, gatedLead.product)).toEqual([fibreLabel]);
    const gatedExplanation = finderLeadExplanation(gatedRanking, {}, {
      need: "network",
      featureAnswers: fibreAnswers,
    }).leadExplanation!;
    expect(gatedExplanation.sku).toBe(gatedLead.sku);
    expect(gatedExplanation.next?.sku).toBe(gatedNext.sku);
    expect(gatedExplanation.raisedByCombination).toBe(false);
    expect(gatedExplanation.combinationTitle).toBeUndefined();
  });

  it("Presentation applies a documented combination boost only to an eligible system lead", () => {
    const answers = {
      "presentation-connection": "presentation-both",
      "presentation-meeting": "share-only",
      "presentation-sharing": "presentation-mirror",
    };
    const eligibleSkus = new Set(finderDecisions.filter(({ eligible }) => eligible).map(({ sku }) => sku));
    expect(eligibleSkus.has("SW-220-TX-W")).toBe(true);

    const boosted = recommendPresentationSystem(eligibleSkus, answers);
    expect(boosted?.sku).toBe("SW-220-TX-W");
    expect(boosted?.weightedRegistryBoost).toBe(12);
    for (const companion of boosted!.companions) {
      expect(eligibleSkus.has(companion.sku), companion.sku).toBe(true);
      expect(findDecisionsEligible(companion.sku), companion.sku).toBe(true);
    }
    const boostedGuidance = presentationGuidance(boosted!, answers)!;
    expect(boostedGuidance.anchorSku).toBe(boosted!.sku);
    expect(boostedGuidance.combinationId).toBe("sw-220-wireless-presentation");
    expect(boostedGuidance.title).toContain("SW-220-TX-W");
    expect(boostedGuidance.checks.some((check) => check.includes(boosted!.sku))).toBe(true);
    expect(boostedGuidance.checks.some((check) => check.includes("EXP-SP-0102-H2"))).toBe(true);

    const withoutUsbCAnswer = recommendPresentationSystem(eligibleSkus, {
      ...answers,
      "presentation-connection": "presentation-hdmi",
    });
    expect(withoutUsbCAnswer?.sku).toBe("SW-220-TX-W");
    expect(withoutUsbCAnswer?.weightedRegistryBoost).toBe(0);

    const gatedSkus = new Set([...eligibleSkus].filter((sku) => sku !== "SW-220-TX-W"));
    const gated = recommendPresentationSystem(gatedSkus, answers)!;
    expect(gated.sku).toBe("SW-510-TX");
    expect(gatedSkus.has(gated.sku)).toBe(true);
    expect(findDecisionsEligible(gated.sku)).toBe(true);
    expect(gated.weightedRegistryBoost).toBe(0);
    expect(gated.companions).toMatchObject([{ sku: "EXP-SP-0102-H2" }]);
    for (const companion of gated.companions) {
      expect(gatedSkus.has(companion.sku), companion.sku).toBe(true);
      expect(findDecisionsEligible(companion.sku), companion.sku).toBe(true);
    }
    const gatedGuidance = presentationGuidance(gated, answers)!;
    expect(gatedGuidance.anchorSku).toBe(gated.sku);
    expect(gatedGuidance.combinationId).toBe("synergy-sw510-hdbaset");
    expect(gatedGuidance.title).toContain("SW-510-TX");
    expect(gatedGuidance.checks.some((check) => check.includes(gated.sku))).toBe(true);
    expect(gatedGuidance.checks.some((check) => check.includes("EXP-SP-0102-H2"))).toBe(true);
  });

  it("Presentation keeps documented keyword boosts and uses the presentation weight for alternative hints", () => {
    const answers = {
      "presentation-connection": "presentation-both",
      "presentation-meeting": "share-only",
      "presentation-sharing": "presentation-one-at-time",
      "presentation-wired-sources": "2",
      "presentation-usbc-sources": "0",
      "presentation-display-link": "remote-hdbaset",
    };
    const eligibleSkus = new Set(finderDecisions.filter(({ eligible }) => eligible).map(({ sku }) => sku));
    expect(eligibleSkus.has("SW-120-TX3")).toBe(true);
    expect(eligibleSkus.has("EXP-SW-0401-H2")).toBe(true);
    expect(eligibleSkus.has("RX3-100")).toBe(true);
    expect(eligibleSkus.has("EX3-100-EARC")).toBe(true);

    // The extender companion is gated out, so systems that need it drop out.
    const scopedSkus = new Set([...eligibleSkus].filter((sku) => sku !== "EX3-100-EARC"));
    const ranked = recommendPresentationSystem(scopedSkus, answers);
    expect(ranked?.sku).toBe("SW-510-TX");
    expect(ranked?.weightedRegistryBoost).toBe(3);
    expect(ranked?.companions).toMatchObject([{ sku: "EXP-SW-0401-H2" }]);
    for (const companion of ranked!.companions) {
      expect(scopedSkus.has(companion.sku), companion.sku).toBe(true);
      expect(findDecisionsEligible(companion.sku), companion.sku).toBe(true);
    }
    const rankedGuidance = presentationGuidance(ranked!, answers)!;
    expect(rankedGuidance.anchorSku).toBe(ranked!.sku);
    expect(rankedGuidance.combinationId).toBe("synergy-sw510-hdbaset");
    expect(rankedGuidance.title).toContain("SW-510-TX");
    expect(rankedGuidance.checks.some((check) => check.includes(ranked!.sku))).toBe(true);
    expect(rankedGuidance.checks.some((check) => check.includes("EXP-SW-0401-H2"))).toBe(true);

    const gatedSkus = new Set([...scopedSkus].filter((sku) => sku !== "SW-510-TX"));
    const gated = recommendPresentationSystem(gatedSkus, answers)!;
    expect(gated.sku).toBe("SW-120-TX3");
    expect(gatedSkus.has(gated.sku)).toBe(true);
    expect(findDecisionsEligible(gated.sku)).toBe(true);
    expect(gated.weightedRegistryBoost).toBe(0);
    const gatedGuidance = presentationGuidance(gated, answers)!;
    expect(gatedGuidance.anchorSku).toBe(gated.sku);
    expect(gatedGuidance.combinationId).toBe("synergy-sw120-hdbaset");

    const hintInfluence = solutionRankingInfluence("usb-c");
    expect(hintInfluence.get("SW-120-TX3")).toMatchObject({
      combinationId: "synergy-sw515-receiver",
      matchedHints: ["usb-c"],
      matchedTerms: [],
      boost: 3,
    });
    expect(weightedSolutionRankingBoost(hintInfluence, "SW-120-TX3", "presentation")).toBe(9);
    expect(weightedSolutionRankingBoost(hintInfluence, "SW-510-TX", "presentation")).toBe(0);
  });

  it("Recommendations applies hint boosts only to eligible candidates and explains the ranked lead", () => {
    const brief = {
      savedAt: new Date(0).toISOString(),
      roomModel: {
        application: "lecture room with amplified room audio",
        applicationType: "lecture room with amplified room audio",
        outcome: "room audio amplification with Dante speakers",
        sourceCount: 1,
        displayCount: 1,
        displayBehaviour: "single programme feed",
        signalStandard: "1080p",
        resolutionRequirement: "1080p",
        audioPath: "room audio amplification with Dante speakers",
        audioNeeds: "room audio amplification with Dante speakers",
        controlNeeds: "none",
      },
      inference: {},
    } as unknown as StoredDiscoveryBrief;
    const baselineBrief = {
      ...brief,
      roomModel: {
        ...brief.roomModel,
        outcome: "room audio amplification with passive loudspeakers",
        audioPath: "room audio amplification with passive loudspeakers",
        audioNeeds: "room audio amplification with passive loudspeakers",
      },
    } as unknown as StoredDiscoveryBrief;
    const slotPool = selectWingmanProducts(fullProductIndexRecords, recommendationSlotRequest());
    expect(slotPool.find(({ sku }) => sku === "AMP-2120")?.eligible).toBe(true);
    expect(slotPool.find(({ sku }) => sku === "AMP-260-DNT")?.eligible).toBe(true);

    const roomAudioSlot = (pool: typeof slotPool, sourceBrief: StoredDiscoveryBrief) =>
      resolveRecommendationSystemSlots(sourceBrief, pool).systemSlots.find(({ slot }) => slot.kind === "room-audio");
    const baselineSlot = roomAudioSlot(slotPool, baselineBrief);
    expect(baselineSlot?.ranking?.[0]?.sku).toBe("AMP-2120");

    const boostedSlot = roomAudioSlot(slotPool, brief);
    const ranking = boostedSlot?.ranking ?? [];
    expect(ranking.length).toBeGreaterThanOrEqual(2);
    const rankingLead = ranking[0]!;
    const rankingNext = ranking[1]!;
    expect(rankingLead.sku).toBe("AMP-260-DNT");
    expect(rankingLead.matchedHints.some((hint) => /dante/i.test(hint))).toBe(true);
    expect(rankingNext.matchedHints).toEqual([]);
    expect(ranking.filter(({ matchedHints }) => matchedHints.length > 0).map(({ sku }) => sku)).toEqual([rankingLead.sku]);
    expect(rankingLead.registryBoost).toBeGreaterThan(rankingNext.registryBoost);
    expect(rankingLead.totalScore).toBe(rankingLead.selectorScore + rankingLead.registryBoost);
    expect(rankingNext.totalScore).toBe(rankingNext.selectorScore + rankingNext.registryBoost);
    expect(rankingLead.totalScore).toBeGreaterThan(rankingNext.totalScore);
    expect(boostedSlot?.candidates.map(({ sku }) => sku)).toEqual(ranking.map(({ sku }) => sku));

    const boostedExplanation = boostedSlot!.leadExplanation!;
    expect(boostedExplanation.sku).toBe(rankingLead.sku);
    expect(boostedExplanation.raisedByCombination).toBe(true);
    expect(boostedExplanation.combinationTitle).toBe(rankingLead.combinationTitle);
    expect(boostedExplanation.combinationTitle).toBeTruthy();
    expect(boostedExplanation.matchedAnswers.some((answer) => /dante/i.test(answer))).toBe(true);
    expect(boostedExplanation.matchedTerms.some((term) => /dante/i.test(term))).toBe(true);
    expect(boostedExplanation.next?.sku).toBe(rankingNext.sku);
    expect(boostedExplanation.next?.tradeOff).toBeTruthy();

    const gatedSlot = roomAudioSlot(gateOut(slotPool, "AMP-260-DNT"), brief);
    expect(gatedSlot?.candidates.map(({ sku }) => sku)).not.toContain("AMP-260-DNT");
    expect(gatedSlot?.ranking?.map(({ sku }) => sku)).not.toContain("AMP-260-DNT");
    const gatedRanking = gatedSlot?.ranking ?? [];
    expect(gatedRanking.length).toBeGreaterThanOrEqual(2);
    const gatedLead = gatedRanking[0]!;
    const gatedNext = gatedRanking[1]!;
    expect(gatedLead.sku).toBe("AMP-2120");
    expect(gatedSlot?.candidates[0]?.sku).toBe(gatedLead.sku);
    expect(gatedSlot?.candidates.map(({ sku }) => sku)).toEqual(gatedRanking.map(({ sku }) => sku));
    expect(gatedLead.totalScore).toBe(gatedLead.selectorScore + gatedLead.registryBoost);
    expect(gatedLead.totalScore).toBeGreaterThanOrEqual(gatedNext.totalScore);
    expect(gatedRanking.every(({ matchedHints }) => matchedHints.length === 0)).toBe(true);
    for (const entry of gatedRanking) {
      const decision = slotPool.find(({ sku }) => sku === entry.sku);
      expect(decision?.eligible, entry.sku).toBe(true);
    }

    const gatedExplanation = gatedSlot!.leadExplanation!;
    expect(gatedExplanation.sku).toBe(gatedLead.sku);
    expect(gatedExplanation.raisedByCombination).toBe(true);
    expect(gatedExplanation.combinationTitle).toBe(gatedLead.combinationTitle);
    expect(gatedExplanation.combinationTitle).toBeTruthy();
    expect(gatedExplanation.answersMatchCombination).toBe(true);
    expect(gatedExplanation.matchedAnswers.some((answer) => /room audio/i.test(answer))).toBe(true);
    expect(gatedExplanation.matchedTerms).toContain("room audio");
    expect(gatedExplanation.matchedTerms.every((term) => !/aes67|dante amplifier|network amplifier/i.test(term))).toBe(true);
    expect(gatedExplanation.next?.sku).toBe(gatedNext.sku);
    expect(gatedExplanation.next?.tradeOff).toBeTruthy();
  });

  it("Recommendations ranks an answer that contains only an in-wall hint with its documented combination", () => {
    const brief = {
      savedAt: new Date(0).toISOString(),
      roomModel: {
        outcome: "in-wall",
        avoipSeriesHint: "in-wall",
      },
      inference: {},
    } as unknown as StoredDiscoveryBrief;
    const baselineBrief = {
      savedAt: new Date(0).toISOString(),
      roomModel: { outcome: "networkhd 500", avoipSeriesHint: "networkhd 500" },
      inference: {},
    } as unknown as StoredDiscoveryBrief;
    const slotPool = selectWingmanProducts(fullProductIndexRecords, recommendationSlotRequest());
    expect(slotPool.find(({ sku }) => sku === "NHD-500-IW-TX-V2")?.eligible).toBe(true);

    const encoderSlot = (sourceBrief: StoredDiscoveryBrief, pool: typeof slotPool) =>
      resolveRecommendationSystemSlots(sourceBrief, pool).systemSlots.find(({ slot }) => slot.kind === "avoip-encoder");
    const baselineSlot = encoderSlot(baselineBrief, slotPool);
    expect(baselineSlot?.ranking?.[0]?.sku).toBe("NHD-500-TX-V2");
    expect(baselineSlot?.ranking?.[0]?.matchedHints).toEqual([]);

    const boosted = encoderSlot(brief, slotPool);
    const ranking = boosted?.ranking ?? [];
    expect(ranking.length).toBeGreaterThanOrEqual(2);
    const lead = ranking[0]!;
    const next = ranking[1]!;
    expect(lead.sku).toBe("NHD-500-IW-TX-V2");
    expect(lead.combinationTitle).toContain("NetworkHD 500");
    expect(lead.matchedHints.some((hint) => /in-wall/i.test(hint))).toBe(true);
    expect(next.matchedHints).toEqual([]);
    expect(lead.registryBoost).toBeGreaterThan(next.registryBoost);
    expect(lead.totalScore).toBe(lead.selectorScore + lead.registryBoost);
    expect(lead.totalScore).toBeGreaterThan(next.totalScore);

    const explanation = boosted!.leadExplanation!;
    expect(explanation.sku).toBe(lead.sku);
    expect(explanation.raisedByCombination).toBe(true);
    expect(explanation.combinationTitle).toBe(lead.combinationTitle);
    expect(explanation.matchedAnswers).toEqual(["in-wall"]);
    expect(explanation.matchedTerms.some((term) => /in-wall/i.test(term))).toBe(true);
    expect(explanation.next?.sku).toBe(next.sku);
    expect(explanation.next?.tradeOff).toBeTruthy();

    const gated = encoderSlot(brief, gateOut(slotPool, "NHD-500-IW-TX-V2"));
    expect(gated?.candidates.map(({ sku }) => sku)).not.toContain("NHD-500-IW-TX-V2");
    const gatedLead = gated?.ranking?.[0];
    expect(gatedLead).toBeDefined();
    expect(gatedLead?.sku).not.toBe("NHD-500-IW-TX-V2");
    expect(slotPool.find(({ sku }) => sku === gatedLead?.sku)?.eligible).toBe(true);
    expect(gated?.ranking?.every(({ matchedHints }) => matchedHints.length === 0)).toBe(true);
    expect(gatedLead?.matchedTerms).toEqual([]);
    expect(gatedLead?.registryBoost).toBe(0);
    expect(gatedLead?.totalScore).toBe(gatedLead?.selectorScore);
    expect(gatedLead?.combinationId).toBeUndefined();
    expect(gatedLead?.combinationTitle).toBeUndefined();
    const gatedExplanation = gated?.leadExplanation;
    expect(gatedExplanation).toBeDefined();
    expect(gatedExplanation?.sku).toBe(gatedLead?.sku);
    expect(gatedExplanation?.raisedByCombination).toBe(false);
    expect(gatedExplanation?.combinationTitle).toBeUndefined();
  });
});
