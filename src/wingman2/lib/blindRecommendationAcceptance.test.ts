import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { StoredDiscoveryBrief } from "../data/projectStore";
import { discoveryBriefToFinderNeed } from "../data/workflowHandoff";
import { buildDiscoveryRecommendationEvidence } from "./recommendationEvidence";
import { clearProductIntelligenceIndexCache } from "./productIntelligenceIndexCache";
import { loadRecommendationsDecisionBoundary, type RecommendationRankingEntry, type RecommendationSystemSlotResult } from "./recommendationsDecisionBoundary";

type CustomerInput = {
  application: string; sourceCount?: number; displayCount?: number; displayBehaviour?: string;
  distancesByScope?: { endpointRouteMetres?: number; infrastructureMetres?: number };
  resolution?: string; usbNeed?: string; ucNeed?: string; audioNeed?: string; audioRoute?: string;
  controlNeed?: string; networkNeed?: string; networkPath?: string; wirelessNeed?: string;
  laptopConnectionMethods?: string[]; microphoneNeed?: string; microphoneCount?: string | number;
  cameraNeed?: string; cameraCount?: number; wallType?: string; primaryDisplayArrangement?: string;
  sourceLocation?: string; avoipProfile?: string;
};
type RankingExpectation = {
  sku: string;
  baseScore: number;
  registryBoost: number;
  totalScore: number;
  combinationId?: string;
  hint?: string;
  matchedHints?: string[];
  matchedTerms?: string[];
  answersMatchCombination?: boolean;
  answers?: string[];
};
type Scenario = {
  id: string;
  input: CustomerInput;
  expected: {
    architecture: string;
    bom: Array<{ sku: string; quantity: number }>;
    requiredDependencies: string[];
    forbidden: string[];
    missingInformation: string[];
    quoteSafety: "quote-ready" | "validate-before-quote" | "do-not-quote-yet";
    leads: Record<string, RankingExpectation>;
    companions: Record<string, RankingExpectation[]>;
    openChecks: string[];
  };
};

const scenarioData = JSON.parse(readFileSync("data/wingman-blind-recommendation-scenarios.json", "utf8")) as {
  version: number;
  scenarios: Scenario[];
};
const scenarios = scenarioData.scenarios;
import { fullProductIndexRecords } from "./testHelpers/fullProductIndexRecords";
const catalog = { products: fullProductIndexRecords };

function toBrief(input: CustomerInput): StoredDiscoveryBrief {
  const endpoint = input.distancesByScope?.endpointRouteMetres;
  const infrastructure = input.distancesByScope?.infrastructureMetres;
  return {
    savedAt: new Date(0).toISOString(),
    roomModel: {
      application: input.application,
      applicationType: input.application,
      outcome: [input.application, input.displayBehaviour, input.wirelessNeed].filter(Boolean).join("; "),
      customerWording: input.application,
      sourceCount: input.sourceCount,
      displayCount: input.displayCount,
      displayBehaviour: input.displayBehaviour,
      signalStandard: input.resolution,
      resolutionRequirement: input.resolution,
      cableRun: endpoint ? `${endpoint}m endpoint route` : undefined,
      longestRun: endpoint ? `${endpoint}m endpoint route` : undefined,
      distanceInfrastructureNotes: infrastructure ? `${infrastructure}m infrastructure route` : undefined,
      usbTransport: input.usbNeed,
      usbOwnership: input.usbNeed,
      audioPath: input.audioNeed,
      audioNeeds: input.audioNeed,
      audioRoute: input.audioRoute,
      controlNeeds: input.controlNeed,
      networkAvailability: input.networkNeed,
      network: input.networkNeed,
      networkPathSelection: input.networkPath,
      devices: input.wirelessNeed ? [input.wirelessNeed] : undefined,
      unifiedCommunicationsRequirement: input.ucNeed ?? input.usbNeed,
      processingNeeds: input.displayBehaviour,
      laptopConnectionMethods: input.laptopConnectionMethods,
      microphoneNeeds: input.microphoneNeed,
      microphoneCount: input.microphoneCount,
      cameraNeeds: input.cameraNeed,
      cameraCount: input.cameraCount,
      wallType: input.wallType,
      primaryDisplayArrangement: input.primaryDisplayArrangement,
      sourceLocation: input.sourceLocation,
      avoipProfile: input.avoipProfile,
    },
    inference: {},
  } as StoredDiscoveryBrief;
}

function bomDiagnostic(expected: Scenario["expected"]["bom"], actual: Array<{ sku: string; quantity: number }>) {
  const expectedBySku = new Map(expected.map((row) => [row.sku, row.quantity]));
  const actualBySku = new Map(actual.map((row) => [row.sku, row.quantity]));
  const missing = expected.filter((row) => !actualBySku.has(row.sku)).map((row) => row.sku);
  const unexpected = actual.filter((row) => !expectedBySku.has(row.sku)).map((row) => row.sku);
  const quantities = expected.filter((row) => actualBySku.has(row.sku) && actualBySku.get(row.sku) !== row.quantity).map((row) => `${row.sku}: expected ${row.quantity}, received ${actualBySku.get(row.sku)}`);
  return `missing=[${missing.join(", ")}]; unexpected=[${unexpected.join(", ")}]; quantity-mismatched=[${quantities.join(", ")}]`;
}

function rankingSummary(entry: RecommendationSystemSlotResult) {
  const ranking = entry.ranking ?? [];
  return ranking.map((row) => [
    row.sku,
    `${row.selectorScore}+${row.registryBoost}=${row.totalScore}`,
    `combinationId=${JSON.stringify(row.combinationId)}`,
    row.combinationTitle ? `hint=${JSON.stringify(row.combinationTitle)}` : "hint=[]",
    row.matchedHints.length ? `matchedHints=${JSON.stringify(row.matchedHints)}` : "matchedHints=[]",
    row.matchedTerms.length ? `matchedTerms=${JSON.stringify(row.matchedTerms)}` : "matchedTerms=[]",
  ].join(" ")).join(" | ");
}

function slotDiagnostic(systemSlots: RecommendationSystemSlotResult[]) {
  return systemSlots.map((entry) =>
    `[${entry.slot.kind}] ${entry.ucCovered ? "ucCovered" : `candidates=[${entry.candidates.map((candidate) => candidate.sku).join(", ")}]`}`
    + (entry.ranking?.length ? ` ranking={${rankingSummary(entry)}}` : "")
    + (entry.leadExplanation ? ` explanation=${JSON.stringify({ raised: entry.leadExplanation.raisedByCombination, answersMatch: entry.leadExplanation.answersMatchCombination, hint: entry.leadExplanation.combinationTitle, next: entry.leadExplanation.next?.sku, answers: entry.leadExplanation.answers })}` : ""),
  ).join(" ; ");
}

function expectedEntrySummary(entry: RankingExpectation) {
  return [
    entry.sku,
    `${entry.baseScore}+${entry.registryBoost}=${entry.totalScore}`,
    `combinationId=${JSON.stringify(entry.combinationId)}`,
    `hint=${JSON.stringify(entry.hint)}`,
    `matchedHints=${JSON.stringify(entry.matchedHints ?? [])}`,
    `matchedTerms=${JSON.stringify(entry.matchedTerms ?? [])}`,
    ...(entry.answersMatchCombination !== undefined ? [`answersMatchCombination=${entry.answersMatchCombination}`] : []),
    ...(entry.answers ? [`answers=${JSON.stringify(entry.answers)}`] : []),
  ].join(" ");
}

function actualEntrySummary(entry: RecommendationRankingEntry | undefined) {
  if (!entry) return "missing";
  return [
    entry.sku,
    `${entry.selectorScore}+${entry.registryBoost}=${entry.totalScore}`,
    `combinationId=${JSON.stringify(entry.combinationId)}`,
    `hint=${JSON.stringify(entry.combinationTitle)}`,
    `matchedHints=${JSON.stringify(entry.matchedHints)}`,
    `matchedTerms=${JSON.stringify(entry.matchedTerms)}`,
  ].join(" ");
}

function expectRankingEntry(actual: RecommendationRankingEntry | undefined, expected: RankingExpectation, context: string) {
  const message = `${context} expected {${expectedEntrySummary(expected)}}; actual {${actualEntrySummary(actual)}}`;
  if (!actual) {
    expect(actual, message).toBeDefined();
    return;
  }
  expect(actual.sku, `${message} [sku]`).toBe(expected.sku);
  expect(actual.selectorScore, `${message} [baseScore]`).toBe(expected.baseScore);
  expect(actual.registryBoost, `${message} [registryBoost]`).toBe(expected.registryBoost);
  expect(actual.totalScore, `${message} [totalScore]`).toBe(expected.totalScore);
  expect(actual.totalScore, `${message} [totalScore equals baseScore plus registryBoost]`).toBe(actual.selectorScore + actual.registryBoost);
  expect(actual.combinationId, `${message} [combinationId]`).toBe(expected.combinationId);
  expect(actual.combinationTitle, `${message} [hint]`).toBe(expected.hint);
  expect(actual.matchedHints, `${message} [matchedHints]`).toEqual(expected.matchedHints ?? []);
  expect(actual.matchedTerms, `${message} [matchedTerms]`).toEqual(expected.matchedTerms ?? []);
}

function openChecksDiagnostic(items: string[]) {
  return items.map((item) => `  - ${item}`).join("\n");
}

beforeAll(() => {
  vi.stubGlobal("fetch", vi.fn(async (request: string | URL | Request) => String(request).includes("/api/product-intelligence") ? new Response(JSON.stringify({ records: [] }), { status: 200 }) : String(request).includes("/product-intelligence-summary.json") ? new Response(JSON.stringify(catalog), { status: 200 }) : new Response("not found", { status: 404 })));
  clearProductIntelligenceIndexCache();
});

describe("blind Recommendations acceptance", () => {
  it("uses the expanded ranking scenario contract", () => {
    expect(scenarioData.version).toBe(3);
    expect(scenarios.length).toBeGreaterThanOrEqual(24);
    for (const scenario of scenarios) {
      expect(scenario.expected.leads, `${scenario.id}: expected leads`).toBeTypeOf("object");
      expect(scenario.expected.companions, `${scenario.id}: expected companions`).toBeTypeOf("object");
      expect(scenario.expected.openChecks.length, `${scenario.id}: expected open checks`).toBeGreaterThan(0);
    }
  });

  it.each(scenarios)("resolves $id through the production boundary", async (scenario) => {
    const brief = toBrief(scenario.input);
    const need = discoveryBriefToFinderNeed(brief) ?? {};
    const actual = await loadRecommendationsDecisionBoundary(brief, need);
    const bom = actual.systemSlots.flatMap(({ slot, candidates }) => candidates[0] ? [{ sku: candidates[0].sku, quantity: slot.quantity }] : []);
    const dependencies = actual.systemSlots.filter(({ slot }) => slot.required).map(({ slot }) => slot.kind);
    const evidence = buildDiscoveryRecommendationEvidence(brief);

    expect(actual.design.architecture, scenario.id).toBe(scenario.expected.architecture);
    expect(bom, `${scenario.id}: ${bomDiagnostic(scenario.expected.bom, bom)}`).toEqual(scenario.expected.bom);
    expect(dependencies, `${scenario.id}: exact required system roles`).toEqual(scenario.expected.requiredDependencies);
    for (const forbidden of scenario.expected.forbidden) expect(forbidden === "*" ? bom.length === 0 : !bom.some(({ sku }) => sku.includes(forbidden)), `${scenario.id}: forbidden ${forbidden}`).toBe(true);

    const openItems = [
      ...actual.design.openQuestions,
      ...evidence.missingInformation,
      ...evidence.quoteChecks,
      ...(actual.marketReference?.checks ?? []),
    ];
    const openItemText = openItems.map((item) => item.toLowerCase());
    const hasOpenCheck = (check: string) => openItemText.some((item) => item.includes(check.toLowerCase()));
    for (const missing of scenario.expected.missingInformation) expect(hasOpenCheck(missing), `${scenario.id}: missing ${missing}\n${openChecksDiagnostic(openItems)}`).toBe(true);
    for (const check of scenario.expected.openChecks) expect(hasOpenCheck(check), `${scenario.id}: open check ${check}\n${openChecksDiagnostic(openItems)}`).toBe(true);
    expect(evidence.quoteSafetyStatus, scenario.id).toBe(scenario.expected.quoteSafety);

    const resolved = actual.systemSlots.filter(({ candidates }) => candidates.length > 0);
    const expectedKinds = Object.keys(scenario.expected.leads).sort();
    expect(resolved.map(({ slot }) => slot.kind).sort(), `${scenario.id}: resolved candidate slots; ${slotDiagnostic(actual.systemSlots)}`).toEqual(expectedKinds);
    expect(Object.keys(scenario.expected.companions).sort(), `${scenario.id}: companion slot coverage`).toEqual(expectedKinds);
    for (const [kind, expectedLead] of Object.entries(scenario.expected.leads)) {
      const entry = resolved.find(({ slot }) => slot.kind === kind);
      if (!entry) continue;
      const ranking = entry.ranking ?? [];
      const expectedCompanions = scenario.expected.companions[kind] ?? [];
      const slotMessage = `${scenario.id} [${kind}] expected lead ${expectedEntrySummary(expectedLead)} and ${expectedCompanions.length} companions; actual ${slotDiagnostic([entry])}`;
      expect(ranking.length, `${slotMessage} ranking length`).toBe(1 + expectedCompanions.length);
      expect(ranking.map((row) => row.sku), `${slotMessage} ranking SKU order`).toEqual(entry.candidates.map((candidate) => candidate.sku));
      for (let index = 1; index < ranking.length; index += 1) expect(ranking[index - 1].totalScore, `${slotMessage} total score order`).toBeGreaterThanOrEqual(ranking[index].totalScore);
      expectRankingEntry(ranking[0], expectedLead, `${scenario.id} [${kind}] lead`);
      expectedCompanions.forEach((expectedCompanion, index) => {
        expectRankingEntry(ranking[index + 1], expectedCompanion, `${scenario.id} [${kind}] companion ${index + 1}`);
      });
      const explanation = entry.leadExplanation;
      const explanationMessage = `${scenario.id} [${kind}] lead explanation expected sku=${expectedLead.sku} hint=${JSON.stringify(expectedLead.hint)} answers=${JSON.stringify(expectedLead.answers ?? [])} next=${JSON.stringify(expectedCompanions[0]?.sku)}; actual ${JSON.stringify(explanation)}`;
      expect(explanation?.sku, explanationMessage).toBe(expectedLead.sku);
      const combinationClaimed = Boolean(expectedLead.hint) && expectedLead.answersMatchCombination !== false;
      expect(explanation?.raisedByCombination ?? false, `${explanationMessage} [raisedByCombination]`).toBe(combinationClaimed);
      expect(explanation?.combinationTitle, `${explanationMessage} [hint]`).toBe(combinationClaimed ? expectedLead.hint : undefined);
      expect(explanation?.answersMatchCombination ?? false, `${explanationMessage} [answersMatchCombination]`).toBe(
        Boolean(expectedLead.answersMatchCombination) && combinationClaimed,
      );
      expect(explanation?.answers ?? [], `${explanationMessage} [answers]`).toEqual(expectedLead.answers ?? []);
      expect(explanation?.next?.sku, `${explanationMessage} [next]`).toBe(expectedCompanions[0]?.sku);
    }
  });
});
