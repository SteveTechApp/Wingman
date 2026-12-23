/**
 * Rigorous Compare orchestration
 *
 * Converges the live Compare page onto the deterministic classifier
 * (classifyCompetitorCompareDecision). The legacy heuristic engine is used only
 * to GENERATE and gate candidates; the rigorous classifier then compares the
 * resolved competitor spec profile against each WyreStorm candidate's structured
 * profile and decides GOOD MATCH / PARTIAL MATCH / NO MATCH / VERIFY.
 */

import {
  classifyCompetitorCompareDecision,
  type CompareDecisionOutcome,
  type CompareDecisionProfile,
  type CompareDecisionResult,
} from "./competitorCompareDecision";
import { legacyHeuristicBaseConfidence } from "./compareVerdictGuidance";
import {
  analyzeCompetitor,
  compareCompetitor,
  type CompetitorProfile,
  type WyrestormProduct,
} from "./competitorMatchEngine";
import {
  resolveCompetitorSpecProfile,
  type ResolvedCompetitorProfile,
} from "./competitorSpecRegistry";
import { buildWyrestormCompareProfile } from "./wyrestormCompareProfile";
import { buildAvProductSemanticProfile, semanticCompareBackfill } from "./avProductSemanticProfiler";
import { mergeSemanticRecallWithHeuristicMatches, recallSemanticCandidates } from "./semanticProductRecall";
import { isBannedNetworkHdSku } from "./networkHdAvoipEquivalence";
import { audioOnlySortRank, isAudioOnlyCompetitorRecord, isAudioOnlyProductRecord } from "./compareAudioOnly";
import { isAudioOnlyExtender } from "./compareSpecShared";

export type RigorousMatch = {
  sku: string;
  name: string;
  family: string;
  heuristicScore: number;
  decision: CompareDecisionResult;
  wyrestorm: CompareDecisionProfile;
};

export type RigorousCompareResult = {
  competitor: ResolvedCompetitorProfile;
  analysis: CompetitorProfile;
  isRelevant: boolean;
  relevanceReason: string;
  topOutcome: CompareDecisionOutcome | "NONE";
  matches: RigorousMatch[];
  rejected: RigorousMatch[];
  recommendation: string;
  nextSteps: string[];
};

const OUTCOME_RANK: Record<CompareDecisionOutcome, number> = {
  "GOOD MATCH": 3,
  "PARTIAL MATCH": 2,
  VERIFY: 1,
  "NO MATCH": 0,
};

const SOURCE_RANK: Record<string, number> = {
  "verified-profile": 3,
  "official-structured": 2,
  "text-inferred": 1,
  missing: 0,
};

function dedupe(values: string[], limit = 6): string[] {
  return Array.from(new Set(values.filter(Boolean))).slice(0, limit);
}

// Free-text competitor queries (no SKU in the competitor catalogue, no
// datasheet pasted) often carry an unmistakable product-class signal that
// `resolveCompetitorSpecProfile` never surfaces - it only classifies from
// curated fingerprints / source products, not from the words in the request.
// The classifier's contract explicitly expects callers to backfill
// domain/role/transport from any free-text classifier they have, so when the
// resolved profile comes back unclassified but `analyzeCompetitor` detected a
// technology class, merge that signal in. specTier stays "sku-only" so the
// outcome can never exceed VERIFY - this only rescues inputs that would
// otherwise dead-end on the "competitor could not be classified at all"
// blocker (e.g. "training room wireless casting with 4 sources" -> NO MATCH
// everywhere instead of a real wireless-presentation comparison).
const FREE_TEXT_CLASSIFICATION: Record<string, { domain: string; role: string; transport: string }> = {
  WIRELESS_PRESENTATION: { domain: "WIRELESS_PRESENTATION", role: "wireless presentation", transport: "Wireless" },
  PRESENTATION: { domain: "PRESENTATION", role: "presentation switcher", transport: "HDMI" },
  MATRIX: { domain: "MATRIX", role: "matrix", transport: "HDMI" },
  DISTRIBUTION: { domain: "DISTRIBUTION", role: "distribution amplifier", transport: "HDMI" },
  VIDEO_WALL: { domain: "VIDEO_WALL", role: "video wall processor", transport: "HDMI" },
  AVOIP: { domain: "AVOIP", role: "transceiver", transport: "AV over IP" },
  HDBASET: { domain: "HDBASET", role: "transceiver", transport: "HDBaseT" },
  EXTENDER: { domain: "HDBASET", role: "transceiver", transport: "HDBaseT" },
  USB_CONFERENCE: { domain: "UC", role: "uc room endpoint", transport: "USB" },
  AUDIO: { domain: "AUDIO", role: "processor", transport: "Audio" },
  CONTROL: { domain: "CONTROL", role: "controller", transport: "Control" },
};

// Precise endpoint roles detected from free text that the shared compare role
// classification table already understands; anything else falls back to the
// technology-class default role.
const FREE_TEXT_ENDPOINT_ROLES = new Set(["encoder", "decoder", "transceiver", "transmitter", "receiver", "matrix", "processor", "controller"]);

// Before falling back to the coarse technology class, check the request text
// for the same precise signals the eligibility intent classifier uses. The
// generic tech class alone would mislabel a "4 source multiview processor" as
// VIDEO_WALL, or a "4K NDI PTZ conference camera" as AVOIP (the word "NDI"),
// hijacking the more accurate text-based intent.
const FREE_TEXT_PRECISE_CLASSIFICATION: Array<{ test: RegExp; domain: string; role: string; transport: string }> = [
  // UC / all-in-one video bars must be checked before the generic technology
  // class: their descriptions routinely mention "camera", "microphone" and
  // "speaker", which the coarse AUDIO class pattern would otherwise grab and
  // route the comparison into network-audio instead of the UC room direction.
  { test: /\b(video\s*bar|conference\s*bar|conferencing\s*bar|soundbar|uc\s*room(?:\s*(?:product|endpoint))?|all-in-one[^.]*(?:camera|conferencing)|integrated\s+camera|camera[,\s]+microphone[,\s]+speaker|speakerphone|unified\s*communications?)\b/i, domain: "UC", role: "uc room endpoint", transport: "USB" },
  // Explicit point-to-point extender/KVM intent must win over incidental
  // AVoIP or USB terms such as "KVM extender with USB host keyboard and mouse".
  { test: /\b(kvm\s+extender|(?:hdmi|hdbaset|usb)\s+extender|extender\s+kit|hdbaset\s+extender)\b/i, domain: "HDBASET", role: "transceiver", transport: "HDBaseT" },
  { test: /\b(multiview|multi-view|single output canvas|quad view|picture by picture|\bpip\b|\bpbp\b|windowing processor)\b/i, domain: "MULTIVIEW", role: "multiview processor", transport: "HDMI" },
  { test: /\b(video wall processor|wall processor|lcd video wall|dedicated video wall)\b/i, domain: "VIDEO_WALL", role: "video wall processor", transport: "HDMI" },
  { test: /\b(ndi[\s-]?(camera|cam|ptz)|birddog|ndi source|ndi encoder camera)\b/i, domain: "NDI_CAMERA", role: "ndi camera", transport: "NDI" },
  { test: /\b(ptz|pan[-\s]?tilt[-\s]?zoom|visca|pelco[\s-]?d)\b/i, domain: "PTZ_CAMERA", role: "ptz camera", transport: "NDI" },
  { test: /\b(wireless (casting|presentation|sharing|collaboration)|clickshare|solstice|mersive|airtame|miracast|airplay|chromecast|wifidisplay)\b/i, domain: "WIRELESS_PRESENTATION", role: "wireless presentation", transport: "Wireless" },
];

function isBlank(value: unknown): boolean {
  const text = String(value ?? "").trim().toLowerCase();
  return !text || text === "unknown" || text === "n/a";
}

function backfillFreeTextClassification(
  competitor: ResolvedCompetitorProfile,
  analysis: CompetitorProfile,
  inputText: string,
  providedBrand?: string,
): Partial<ResolvedCompetitorProfile> {
  const precise = FREE_TEXT_PRECISE_CLASSIFICATION.find((entry) => entry.test.test(inputText));
  const hasExplicitTextBrand = Boolean(
    providedBrand ||
    (analysis.brand && inputText.toLowerCase().includes(String(analysis.brand).toLowerCase())),
  );
  const canCorrectInferredTypedTextProfile =
    Boolean(precise) && competitor.source === "typed-text" && !hasExplicitTextBrand;

  if (!isBlank(competitor.domain) && !canCorrectInferredTypedTextProfile) {
    return {};
  }

  const backfill = precise ?? FREE_TEXT_CLASSIFICATION[analysis.technologyClass];
  if (!backfill) {
    return {};
  }

  const override: Partial<ResolvedCompetitorProfile> = {
    domain: backfill.domain,
    transport: canCorrectInferredTypedTextProfile || isBlank(competitor.transport) ? backfill.transport : competitor.transport,
  };

  if (canCorrectInferredTypedTextProfile || isBlank(competitor.role)) {
    const detectedRole = String(analysis.role ?? "").toLowerCase();
    override.role = canCorrectInferredTypedTextProfile
      ? backfill.role
      : FREE_TEXT_ENDPOINT_ROLES.has(detectedRole)
        ? detectedRole
        : backfill.role;
  }

  return override;
}

export function rigorousCompare(
  input: string,
  products: WyrestormProduct[],
  providedBrand?: string,
  maxCandidates = 8,
  sourceUrl?: string,
): RigorousCompareResult {
  const analysis = analyzeCompetitor(input, providedBrand);
  const base = compareCompetitor(input, products, providedBrand, maxCandidates);
  const resolvedCompetitor = resolveCompetitorSpecProfile(input, providedBrand || analysis.brand, sourceUrl);
  const semanticCompetitor = buildAvProductSemanticProfile({
    ...resolvedCompetitor,
    manufacturer: providedBrand || analysis.brand,
    rawText: input,
  });
  const semanticBackfill = semanticCompareBackfill(semanticCompetitor);
  const legacyBackfill = backfillFreeTextClassification(resolvedCompetitor, analysis, input, providedBrand);
  const competitor: ResolvedCompetitorProfile = {
    ...resolvedCompetitor,
    ...legacyBackfill,
    domain:
      legacyBackfill.domain ??
      (resolvedCompetitor.domain && resolvedCompetitor.domain !== "UNKNOWN"
        ? resolvedCompetitor.domain
        : semanticBackfill.domain ?? resolvedCompetitor.domain),
    role:
      legacyBackfill.role ??
      (resolvedCompetitor.role && resolvedCompetitor.role !== "unknown"
        ? resolvedCompetitor.role
        : semanticBackfill.role ?? resolvedCompetitor.role),
    inputCount: resolvedCompetitor.inputCount ?? semanticBackfill.inputCount,
    outputCount: resolvedCompetitor.outputCount ?? semanticBackfill.outputCount,
  };
  const competitorAudioOnly =
    isAudioOnlyCompetitorRecord(competitor) ||
    isAudioOnlyExtender([input, providedBrand]);
  if (competitorAudioOnly) {
    competitor.audioOnly = true;
    if (!competitor.domain || competitor.domain === "UNKNOWN") competitor.domain = "AUDIO_EXTENSION";
    if (!competitor.role || competitor.role.toLowerCase() === "unknown") competitor.role = "extender kit";
    competitor.maxResolution = "audio-only";
    if (!competitor.transport || competitor.transport.toLowerCase() === "unknown") {
      competitor.transport = "Audio over cable";
    }
  }
  const unresolvedCompetitor =
    competitor.specTier === "sku-only" &&
    (!competitor.domain || competitor.domain === "UNKNOWN") &&
    analysis.confidence === "low";

  if (unresolvedCompetitor) {
    const label = competitor.sku || analysis.sku || "that competitor SKU";

    return {
      competitor,
      analysis,
      isRelevant: true,
      relevanceReason: "Wingman has not identified the competitor product class, role or transport yet.",
      topOutcome: "NONE",
      matches: [],
      rejected: [],
      recommendation: `No reliable WyreStorm equivalent can be recommended for ${label} until the product role and datasheet basics are known.`,
      nextSteps: [
        "Add the manufacturer and product URL or paste the key datasheet lines.",
        "Confirm what the product does in the system: encoder, decoder, matrix, switcher, extender, audio, control or UC.",
        "Capture the required input/output count, transport, resolution and must-have features before quoting.",
      ],
    };
  }

  const bySku = new Map<string, WyrestormProduct>(
    products.map((product) => [String(product.sku), product]),
  );

  const semanticRecall = recallSemanticCandidates({
    competitor: {
      ...competitor,
      manufacturer: providedBrand || analysis.brand,
      rawText: input,
    },
    products: products as any,
    limit: Math.max(24, maxCandidates * 4),
  });
  const candidateSeeds = mergeSemanticRecallWithHeuristicMatches(
    base.matches as any,
    semanticRecall,
    Math.max(32, maxCandidates * 5),
  );
  if (competitorAudioOnly) {
    for (const product of products) {
      if (!isAudioOnlyProductRecord(product)) continue;
      const skuKey = String(product.sku ?? "").toUpperCase();
      if (!skuKey || candidateSeeds.some((match: any) => String(match.sku ?? "").toUpperCase() === skuKey)) continue;
      candidateSeeds.push({
        sku: product.sku,
        name: product.name,
        family: product.family,
        score: 80,
        cautions: [],
      } as any);
    }
  }

  const evaluated: RigorousMatch[] = candidateSeeds.map((match: any) => {
    const product = bySku.get(match.sku);
    const wyrestorm: CompareDecisionProfile = product
      ? buildWyrestormCompareProfile(product)
      : { sku: match.sku, title: match.name };

    const decision = classifyCompetitorCompareDecision({
      competitor,
      wyrestorm,
      score: legacyHeuristicBaseConfidence(match.score),
      warnings: match.cautions,
    });

    return {
      sku: match.sku,
      name: match.name,
      family: match.family,
      heuristicScore: match.score,
      decision,
      wyrestorm,
    };
  });

  evaluated.sort(
    (a, b) =>
      audioOnlySortRank(competitorAudioOnly, isAudioOnlyProductRecord(a.wyrestorm)) -
        audioOnlySortRank(competitorAudioOnly, isAudioOnlyProductRecord(b.wyrestorm)) ||
      OUTCOME_RANK[b.decision.outcome] - OUTCOME_RANK[a.decision.outcome] ||
      (SOURCE_RANK[b.wyrestorm.sourceTier ?? "missing"] ?? 0) - (SOURCE_RANK[a.wyrestorm.sourceTier ?? "missing"] ?? 0) ||
      b.decision.confidence - a.decision.confidence ||
      b.heuristicScore - a.heuristicScore,
  );

  // Retired NetworkHD platforms (NHD-100/110/220/300/400) must never be ranked or
  // named as a recommendation, even before the eligibility layer runs.
  const eligible = evaluated.filter((item) => !isBannedNetworkHdSku(item.sku));
  const matches = eligible.filter((item) => item.decision.outcome !== "NO MATCH");
  const rejected = eligible.filter((item) => item.decision.outcome === "NO MATCH");
  const top = matches[0];
  const topOutcome: CompareDecisionOutcome | "NONE" = top ? top.decision.outcome : "NONE";

  const competitorLabel = competitor.sku || analysis.sku || "the competitor product";
  const specPrompt = `Add ${competitorLabel}'s datasheet detail (role, transport, I/O count, resolution) to lift this above a verify-only result`;

  let recommendation: string;
  const nextSteps: string[] = [];

  if (!base.isRelevant) {
    recommendation = base.relevanceReason;
    nextSteps.push(
      "Consider what the competitor product actually does in the system",
      "Look for a WyreStorm product that serves the same application, not the same SKU",
    );
  } else if (!top) {
    recommendation = `No WyreStorm product compares cleanly to ${competitorLabel}. Treat as no direct equivalent or verify the requirement.`;
    nextSteps.push(
      competitor.specTier === "verified-profile" ? "Review the rejected candidates and their blockers" : specPrompt,
      "Contact WyreStorm pre-sales for a system-level alternative",
    );
  } else if (topOutcome === "GOOD MATCH") {
    recommendation = `${top.sku} is a credible like-for-like alternative to ${competitorLabel}. ${top.decision.nextAction}`;
    nextSteps.push(...dedupe([...top.decision.verify, "Confirm lifecycle, regional availability and accessory dependencies"]));
  } else if (topOutcome === "PARTIAL MATCH") {
    recommendation = `${top.sku} is the closest WyreStorm option to ${competitorLabel}, but it is not a drop-in — make the differences clear before quoting.`;
    nextSteps.push(...dedupe([...top.decision.gaps, ...top.decision.verify]));
  } else {
    recommendation = `More evidence is needed before recommending an equivalent to ${competitorLabel}. ${top.decision.summary}`;
    nextSteps.push(...dedupe([
      competitor.specTier === "verified-profile" ? "Confirm the verify items on the top candidate" : specPrompt,
      ...top.decision.verify,
    ]));
  }

  if (competitor.specTier !== "verified-profile" && base.isRelevant && nextSteps.length < 4) {
    nextSteps.push(specPrompt);
  }

  return {
    competitor,
    analysis,
    isRelevant: base.isRelevant,
    relevanceReason: base.relevanceReason,
    topOutcome,
    matches,
    rejected,
    recommendation,
    nextSteps: dedupe(nextSteps, 6),
  };
}
