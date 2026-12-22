import { essentialsLineTiebreak } from "./compareEligibilityFit";
/**
 * Compare verdict pipeline
 *
 * One pure pipeline that collapses the Compare page's four historical sources
 * of truth into a single deterministic derivation:
 *
 *   1. the spec-first engine   - rigorousResult.matches (RigorousMatch[])
 *   2. the heuristic fallback  - merged into that engine snapshot as classified
 *                                legacy matches (see ComparePageNew.advanced.tsx)
 *   3. the approved decision ledger - an approved reviewed target leads the
 *                                     result, and an approved no-suitable-match
 *                                     suppresses automated candidates
 *
 * Inputs are the current engine snapshot plus the approved governed decision
 * for this competitor (or null). Pending-review rows stay as review evidence
 * only. The output is the verdict-ranked, eligibility-filtered candidate list
 * the page renders - `viable` plus the raw engine lead used by the honest
 * no-match render path. The render gate (check:governed-coverage-render) checks
 * behaviour parity between this pipeline and the page render.
 */

import type { ResolvedCompetitorProfile } from "./competitorSpecRegistry";
import type { CompetitorMatchDecision } from "./competitorMatchDecisionLedger";
import {
  applyGovernedCandidateOrder,
  governedDecisionLabel,
  governedDecisionSuppressesCandidates,
} from "./governedCompareRuntime";
import {
  classifyCompareIntent,
  evaluateProductEligibility,
} from "./compareEligibilityEngine";
import type { RigorousMatch } from "./rigorousCompare";
import { assessMatrixVariantFit } from "./matrixVariantFit";
import { findGovernedPorts } from "./governedProductTechnicalData";
import { audioOnlySortRank, isAudioOnlyCompetitorRecord, isAudioOnlyProductRecord } from "./compareAudioOnly";

export type Verdict =
  | "GOOD MATCH"
  | "PARTIAL MATCH"
  | "VERIFY"
  | "ARCHITECTURE ALTERNATIVE"
  | "NO MATCH";

export type WyreStormProduct = {
  sku: string;
  name: string;
  family: string;
  productClass: string;
  role: string;
  transport: string;
  tags: string[];
  features?: string[];
  caveat: string;
  compareSuitability?: "general" | "specialist";
  audioOnly?: boolean;
};

// The subset of the page's CompetitorProfile the pipeline reads. Structural, so
// the page's own (wider) profile type is assignable; the generic parameter keeps
// the injected scoring callbacks typed against the caller's full profile.
export type PipelineCompetitorProfile = {
  brand: string;
  sku: string;
  rawText: string;
  productClass: string;
  role: string;
  requestedTags: string[];
  resolvedSpec: ResolvedCompetitorProfile | null;
};

export type ScoredCandidate = {
  product: WyreStormProduct;
  score: number;
  verdict: Verdict;
  matched: string[];
  checks: string[];
  gaps: string[];
  partialMatches: string[];
  mismatches: string[];
  unknowns: string[];
  blockers: string[];
  dependencies: string[];
  outcomeLabel: string;
  /** Evidence or fixes that would raise this verdict (empty for GOOD MATCH). */
  raiseVerdict?: string[];
  requirements?: RigorousMatch["decision"]["requirements"];
  necessaryCoverage?: RigorousMatch["decision"]["necessaryCoverage"];
  evidenceCompleteness?: number;
  solutionType?: RigorousMatch["decision"]["solutionType"];
  positioning?: "control-migration";
  // Governed-profile status of the WyreStorm candidate (verified-profile =
  // verified governed data; official-structured / text-inferred / missing =
  // the honest fallback tiers). Surfaced on the match card so reps can see the
  // data behind the verdict.
  governedTier?: string;
  governedLabel?: string;
  // Eligibility fit from the ranking layer (lower = better). Carried through so
  // the display sort can respect the eligibility verdict instead of letting
  // keyword/confidence overlap override it (e.g. a room hub must not lead with
  // the casting dongle just because the dongle's decision confidence is higher).
  fitPenalty?: number;
};

export const HDBASET_PAIR_REPLACEMENT = "Replace both ends of the link with the transmitter and receiver from the same WyreStorm kit. A competitor HDBaseT endpoint cannot be used with one end of the WyreStorm kit.";

export function isStandaloneHdbasetEndpoint(domain: string, role: string, identity: string): boolean {
  return /^hdbaset$/i.test(domain)
    && /\b(?:transmitter|receiver|tx|rx)\b/i.test(role)
    && !/\b(?:kit|pair|set)\b|\b(?:tx\s*[/+&]\s*rx|transmitter\s*(?:[/+&]|and)\s*receiver)\b/i.test(`${role} ${identity}`);
}

export function requiresHdbasetKit(profile: PipelineCompetitorProfile): boolean {
  const spec = profile.resolvedSpec;
  return !!spec && !spec.features?.receiverKit
    && !(spec.technology?.vendorTechnology === "Extron DTP" && spec.transport !== "HDBaseT")
    && isStandaloneHdbasetEndpoint(spec.domain ?? "", spec.role || profile.role, [profile.sku, spec.title, profile.role].join(" "));
}

export function isCompleteHdbasetKit(product: WyreStormProduct): boolean {
  const videoPorts = findGovernedPorts(product.sku, "video");
  const identity = [product.family, product.name, product.productClass, product.role, product.transport].join(" ");
  if (!/\bhdbaset\b|\bhdbt\b/i.test(identity) || /\bmatrix\b|\bswitcher\b/i.test(identity)) return false;

  return videoPorts.some((port) => port.direction === "input" && /\bHDMI\b/i.test(port.connector ?? "")
    && /\b(?:tx|transmitter)\b/i.test(port.detail ?? ""))
    && videoPorts.some((port) => port.direction === "output" && /\bHDMI\b/i.test(port.connector ?? "")
      && /\b(?:rx|receiver)\b/i.test(port.detail ?? ""));
}

export function withHdbasetKitRequirement(candidate: ScoredCandidate): ScoredCandidate {
  const replacementKit = candidate.verdict !== "NO MATCH";
  return {
    ...candidate,
    ...(replacementKit ? {
      verdict: "ARCHITECTURE ALTERNATIVE" as const,
      solutionType: "architecture-alternative" as const,
      outcomeLabel: "Complete HDBaseT link replacement",
    } : {}),
    checks: [...new Set([HDBASET_PAIR_REPLACEMENT, ...candidate.checks])],
  };
}

export type CompareVerdictResult = {
  /** Verdict-ranked, eligibility-filtered candidates (NO MATCH excluded). */
  viable: ScoredCandidate[];
  /** Same-job products with explicit shortfalls; never direct equivalents. */
  nearMatches: ScoredCandidate[];
  /** Raw engine lead before filtering - the honest no-match render fallback. */
  heuristicLead: ScoredCandidate | null;
};

// Inverse of productClassFromResolvedDomain(), used to backfill a structured
// competitor profile's domain when resolveCompetitorSpecProfile() couldn't
// classify it (no curated fingerprint/family rule) but the page's own tag
// classifier (extractTags/productClassFromTags) already did, from well-described
// free text. Values here are chosen to match what wyrestormCompareProfile.ts's
// detectDomain() actually produces for the real WyreStorm catalogue, NOT just
// the conceptually "nicest" label - e.g. every WyreStorm Apollo product (both
// UC conferencing bars and wireless-casting dongles) is detected as
// "WIRELESS_PRESENTATION" (matched on its APO- SKU prefix), so both "USB
// conferencing" and "Wireless casting" map there too. Mapping to a
// domain string the WyreStorm side can never produce (e.g. a distinct
// "WIRELESS_CASTING"/"USB_CONFERENCING") would turn a previously-benign
// "domain unknown, verify" into a false "domain mismatch" blocker instead.
// Distribution amplifiers and splitters share one strict, non-matrix domain.
export function domainFromProductClass(productClass: string): string | undefined {
  switch (productClass) {
    case "AV-over-IP":
      return "AVOIP";
    case "Network audio":
      return "AUDIO";
    case "Video wall":
      return "VIDEO_WALL";
    case "Multiview":
      return "MULTIVIEW";
    case "Matrix":
      return "MATRIX";
    case "HDBaseT extender":
      return "HDBASET";
    case "Audio extender":
      return "AUDIO_EXTENSION";
    case "Presentation switcher":
      return "PRESENTATION";
    case "Wireless casting":
      return "WIRELESS_PRESENTATION";
    case "NDI camera":
      return "NDI_CAMERA";
    case "PTZ camera":
      return "PTZ_CAMERA";
    case "Control accessory":
      return "CONTROL";
    case "USB conferencing":
      return "UC";
    case "HDMI splitter":
      return "DISTRIBUTION";
    default:
      return undefined;
  }
}

function uniqueGovernedText(values: readonly string[], limit = 12): string[] {
  return [
    ...new Set(values.map((value) => String(value ?? "").trim()).filter(Boolean)),
  ].slice(0, limit);
}

/**
 * The approved ledger decision promoted into a ScoredCandidate: the engine's
 * candidate for the reviewed WyreStorm SKU, or a fresh score when the engine
 * did not surface it. The reviewed target, verdict, matched points, gaps and
 * blockers take precedence over the automatic result.
 */
function buildGovernedCandidate<P extends PipelineCompetitorProfile>(
  decision: CompetitorMatchDecision,
  engineCandidates: readonly ScoredCandidate[],
  products: readonly WyreStormProduct[],
  profile: P,
  scoreProduct: (profile: P, product: WyreStormProduct) => ScoredCandidate,
  isSelectable: (product: WyreStormProduct) => boolean,
): ScoredCandidate | null {
  if (
    decision.reviewStatus !== "approved" ||
    decision.decisionType === "review-required" ||
    decision.decisionType === "no-suitable-match" ||
    !decision.wyrestormSku
  ) {
    return null;
  }

  const targetSku = decision.wyrestormSku.trim().toUpperCase();
  const existing = engineCandidates.find(
    (candidate) => candidate.product.sku.trim().toUpperCase() === targetSku,
  );
  const product =
    existing?.product ??
    products.find((candidate) => candidate.sku.trim().toUpperCase() === targetSku);

  if (!product) return null;
  if (!existing && !isSelectable(product)) return null;

  const base = existing ?? scoreProduct(profile, product);
  const verdict: Verdict =
    decision.decisionType === "confirmed-equivalent"
      ? "GOOD MATCH"
      : decision.decisionType === "architecture-alternative"
        ? "ARCHITECTURE ALTERNATIVE"
        : "PARTIAL MATCH";
  const scoreFloor = decision.decisionType === "confirmed-equivalent" ? 100 : 95;

  const candidate: ScoredCandidate = {
    ...base,
    score: Math.max(base.score, scoreFloor),
    verdict,
    matched: uniqueGovernedText([...decision.matchedPoints, ...base.matched]),
    gaps: uniqueGovernedText([...decision.importantDifferences, ...base.gaps]),
    partialMatches: uniqueGovernedText([
      ...decision.importantDifferences,
      ...base.partialMatches,
    ]),
    mismatches: uniqueGovernedText([
      ...decision.importantDifferences,
      ...base.mismatches,
    ]),
    blockers: uniqueGovernedText([...decision.quoteBlockers, ...base.blockers]),
    dependencies: uniqueGovernedText([
      ...decision.dependencies,
      ...base.dependencies,
    ]),
    outcomeLabel: governedDecisionLabel(decision),
  };

  // The approved target governs even when it is a standalone HDBaseT endpoint
  // that the automatic kit-replacement policy would exclude.
  return candidate;
}

/**
 * The single engineSnapshot -> approved decision -> verdict pipeline.
 *
 * `engineMatches` is the engine snapshot (already carrying the classified
 * heuristic fallback). `governedDecision` is the approved ledger decision for
 * this competitor (or null): its reviewed target is promoted to the lead, and
 * an approved no-suitable-match suppresses every automated candidate. Pending
 * decisions are ignored. The result applies semantic + eligibility ordering
 * and retains the raw lead for honest no-match render paths.
 */
export function resolveCompareVerdictCandidates<P extends PipelineCompetitorProfile>(params: {
  engineMatches: readonly RigorousMatch[];
  products: readonly WyreStormProduct[];
  governedDecision: CompetitorMatchDecision | null;
  profile: P;
  toCandidate: (match: RigorousMatch, profile: P) => ScoredCandidate;
  scoreProduct: (profile: P, product: WyreStormProduct) => ScoredCandidate;
  isSelectable: (candidate: WyreStormProduct | null | undefined) => boolean;
  routedCapacity?: (product: WyreStormProduct) => { inputCount?: number; outputCount?: number };
}): CompareVerdictResult {
  const { engineMatches, profile } = params;
  const approvedDecision =
    params.governedDecision?.reviewStatus === "approved" &&
    params.governedDecision.decisionType !== "review-required"
      ? params.governedDecision
      : null;
  const hasApprovedTarget =
    approvedDecision !== null &&
    approvedDecision.decisionType !== "no-suitable-match" &&
    Boolean(approvedDecision.wyrestormSku);
  if (profile.resolvedSpec?.domain === "CONTROL" && /^AMX$/i.test(profile.brand) && /^NX-2200$/i.test(profile.sku) && !hasApprovedTarget) {
    if (governedDecisionSuppressesCandidates(approvedDecision)) {
      return { viable: [], nearMatches: [], heuristicLead: null };
    }
    const flow = params.products.find((product) => product.sku.toUpperCase() === "SYN-CTL-FL10" && params.isSelectable(product));
    if (flow) {
      const migration = "Rebuild and test the NetLinx program and device integrations in Node-RED.";
      const portCounts = "Plan additional control I/O wherever the existing system uses more than two serial ports, two IR/serial outputs or two relays.";
      const legacyInterfaces = "Confirm how any AxLink devices or separate ICSLAN network will be migrated.";
      return {
        viable: [{
          ...params.scoreProduct(profile, flow),
          product: flow,
          verdict: "ARCHITECTURE ALTERNATIVE",
          outcomeLabel: "Room control migration",
          solutionType: "architecture-alternative",
          positioning: "control-migration",
          matched: ["Synergy Flow is a programmable room controller that can cover the same automation role in a redesigned system."],
          checks: [migration, portCounts, legacyInterfaces],
          gaps: [portCounts],
          partialMatches: [],
          mismatches: [],
          unknowns: [],
          blockers: [],
          dependencies: [migration, legacyInterfaces],
        }],
        nearMatches: [],
        heuristicLead: null,
      };
    }
  }
  const kitRequired = requiresHdbasetKit(profile);
  const isSelectable = (product: WyreStormProduct) =>
    params.isSelectable(product) && (!kitRequired || isCompleteHdbasetKit(product));
  const resolvedInputs = profile.resolvedSpec?.inputCount;
  const resolvedOutputs = profile.resolvedSpec?.outputCount;
  const multiDisplayRouting = Boolean(resolvedOutputs && resolvedOutputs > 2);
  const highInputRouting = Boolean(resolvedInputs && resolvedInputs >= 9 && resolvedOutputs && resolvedOutputs > 1);
  const routedRequirement = resolvedInputs && resolvedOutputs && resolvedOutputs > 1
    ? `${resolvedInputs}x${resolvedOutputs} routed matrix`
    : "";
  const competitorText = [
    routedRequirement,
    profile.brand,
    profile.sku,
    profile.rawText,
  ].filter(Boolean).join(" ");
  const competitorAudioOnly =
    isAudioOnlyCompetitorRecord(profile) ||
    isAudioOnlyCompetitorRecord({ ...(profile.resolvedSpec ?? {}), rawText: competitorText });

  // 1. Engine snapshot -> selectable candidates (heuristic fallback included).
  const engineCandidates = engineMatches
    .map((match) => params.toCandidate(match, profile))
    .filter((candidate) => isSelectable(candidate.product))
    .map((candidate) => kitRequired ? withHdbasetKitRequirement(candidate) : candidate)
    .sort((a, b) =>
      audioOnlySortRank(competitorAudioOnly, isAudioOnlyProductRecord(a.product)) -
      audioOnlySortRank(competitorAudioOnly, isAudioOnlyProductRecord(b.product)),
    );

  // 2. Approved decision -> suppression or promoted governed candidate.
  if (governedDecisionSuppressesCandidates(approvedDecision)) {
    return { viable: [], nearMatches: [], heuristicLead: engineCandidates[0] ?? null };
  }
  const governedCandidate = approvedDecision
    ? buildGovernedCandidate(
        approvedDecision,
        engineCandidates,
        params.products,
        profile,
        params.scoreProduct,
        params.isSelectable,
      )
    : null;
  if (hasApprovedTarget && !governedCandidate) {
    // Fail closed: an approved target that cannot be resolved must not fall
    // back to unapproved automated candidates.
    return { viable: [], nearMatches: [], heuristicLead: engineCandidates[0] ?? null };
  }
  const candidates = (governedCandidate
    ? [
        governedCandidate,
        ...engineCandidates.filter(
          (candidate) =>
            candidate.product.sku.trim().toUpperCase() !==
            governedCandidate.product.sku.trim().toUpperCase(),
        ),
      ]
    : engineCandidates
  ).map((candidate) => {
    const matrixFit = assessMatrixVariantFit({
      competitorText,
      competitorFeatures: profile.resolvedSpec?.features,
      candidate: candidate.product,
    });

    if (!matrixFit.applies) return candidate;

    return {
      ...candidate,
      score: Math.max(0, Math.min(100, candidate.score + matrixFit.scoreAdjustment)),
      matched: Array.from(new Set([...matrixFit.matched, ...candidate.matched])),
      gaps: Array.from(new Set([...matrixFit.gaps, ...candidate.gaps])),
      checks: Array.from(new Set([...matrixFit.checks, ...candidate.checks])),
    };
  });

  const intent = classifyCompareIntent(
    profile.resolvedSpec ??
      {
        domain: domainFromProductClass(profile.productClass),
        role: profile.role,
      },
    competitorText,
  );

  const requestedRoomFit = profile.requestedTags.find(
    (tag) => tag === "compact room" || tag === "medium room",
  );
  const semanticRank = (candidate: ScoredCandidate): number => {
    const candidateRoomFit = candidate.product.tags.find(
      (tag) => tag === "compact room" || tag === "medium room",
    );
    const sameProductClass =
      candidate.product.productClass === profile.productClass ? 100 : 0;
    const roomFit =
      requestedRoomFit && candidateRoomFit
        ? requestedRoomFit === candidateRoomFit
          ? 120
          : -60
        : 0;
    return candidate.score + sameProductClass + roomFit;
  };
  // Eligibility expresses architecture and capacity fit; keyword confidence
  // must not override it. This applies to every product class, not only the
  // wireless lane: for example a 1x8 splitter can have richer keyword evidence
  // than the correct 1x2 splitter while still being the worse-sized match.
  const eligibilityFor = (candidate: ScoredCandidate) =>
    evaluateProductEligibility({
      intent,
      competitorText,
      match: candidate.product,
      product: candidate.product,
    });
  const eligibilityRank: Record<string, number> = {
    direct: 0,
    "architecture-alternative": 1,
    "related-only": 2,
    blocked: 3,
  };
  const compareCandidates = (a: ScoredCandidate, b: ScoredCandidate): number => {
    const audioDelta =
      audioOnlySortRank(competitorAudioOnly, isAudioOnlyProductRecord(a.product)) -
      audioOnlySortRank(competitorAudioOnly, isAudioOnlyProductRecord(b.product));
    if (audioDelta !== 0) return audioDelta;
    const aEligibility = eligibilityFor(a);
    const bEligibility = eligibilityFor(b);
    const eligibilityDelta =
      (eligibilityRank[aEligibility.eligibility] ?? 3) -
      (eligibilityRank[bEligibility.eligibility] ?? 3);
    if (eligibilityDelta !== 0) return eligibilityDelta;
    const useRuntimeFit = intent === "distribution-amplifier";
    const aFit = useRuntimeFit && Number.isFinite(a.fitPenalty) ? (a.fitPenalty as number) : aEligibility.fitPenalty;
    const bFit = useRuntimeFit && Number.isFinite(b.fitPenalty) ? (b.fitPenalty as number) : bEligibility.fitPenalty;
    const fitDelta = aFit - bFit;
    if (fitDelta !== 0) return fitDelta;
    return semanticRank(b) - semanticRank(a);
  };
  const semanticallyOrdered = [...candidates].sort(compareCandidates);

  // A competitor described as a wireless CASTING DONGLE must lead with
  // APO-DG2 (the WyreStorm dongle itself), not with a multi-input presentation
  // switcher. The eligibility engine already encodes this (APO-DG2 gets the
  // best fit for a dongle competitor), but the keyword-score sort would let
  // the SW-* switcher win on marketing-word overlap - the exact case the
  // eligibility layer's competitorIsDongle branch exists to prevent.
  const dongleCompetitor =
    intent === "wireless-casting" &&
    /\bdongle\b/i.test(`${profile.brand} ${profile.sku} ${profile.rawText}`);
  const semanticallyOrderedAdjusted = dongleCompetitor
    ? [...semanticallyOrdered].sort((a, b) => {
        const aIsDongle = /^APO-DG/.test(a.product.sku.toUpperCase());
        const bIsDongle = /^APO-DG/.test(b.product.sku.toUpperCase());
        if (aIsDongle !== bIsDongle) {
          return aIsDongle ? -1 : 1;
        }
        return semanticRank(b) - semanticRank(a);
      })
    : semanticallyOrdered;

  const ordered = applyGovernedCandidateOrder(
    semanticallyOrderedAdjusted,
    approvedDecision,
    (candidate) => candidate.product.sku,
  );

  const runtimeEligibilityBySku = new Map<string, string>();
  const runtimeSkuKey = (value: string): string =>
    value.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "");
  for (const match of engineMatches) {
    const eligibility = (match as RigorousMatch & {
      compareEligibility?: { eligibility?: string };
    }).compareEligibility?.eligibility;
    if (eligibility) runtimeEligibilityBySku.set(runtimeSkuKey(match.sku), eligibility);
  }

  const governedTargetKey = approvedDecision?.wyrestormSku
    ? runtimeSkuKey(approvedDecision.wyrestormSku)
    : "";
  const viable = ordered.filter((candidate) => {
    if (candidate.verdict === "NO MATCH") return false;
    const candidateKey = runtimeSkuKey(candidate.product.sku);
    // A reviewed approval outranks the automatic eligibility gate.
    if (governedTargetKey && candidateKey === governedTargetKey) return true;
    const runtimeEligibility = runtimeEligibilityBySku.get(candidateKey);
    const reducedSemanticIdentity =
      candidate.product.productClass.trim().toLowerCase() === "product" &&
      candidate.product.role.trim().toLowerCase() === "product";
    if (runtimeEligibility && reducedSemanticIdentity) return runtimeEligibility !== "blocked";
    return evaluateProductEligibility({
      intent,
      competitorText,
      match: candidate.product,
      product: candidate.product,
    }).eligibility !== "blocked";
  });
  const sameComparisonJob = (product: WyreStormProduct): boolean => {
    if (competitorAudioOnly && isAudioOnlyProductRecord(product)) return true;
    if (kitRequired) return isCompleteHdbasetKit(product);
    if (product.productClass === profile.productClass) return true;

    const requestedJob = `${profile.productClass} ${profile.role} ${profile.rawText}`.toLowerCase();
    const candidateJob = `${product.productClass} ${product.role} ${product.family} ${product.name}`.toLowerCase();
    const presentationRequest = /presentation|multi[- ]?format|room core|switcher/.test(requestedJob);

    if (!presentationRequest) return false;
    if (/presentation|room core/.test(candidateJob)) return true;
    if (!/matrix/.test(candidateJob)) return false;
    if (multiDisplayRouting) return true;
    if (!highInputRouting || !resolvedInputs || !resolvedOutputs) return false;

    const capacity = params.routedCapacity?.(product);
    return Boolean(capacity?.inputCount && capacity.inputCount >= resolvedInputs - 1
      && capacity.outputCount && capacity.outputCount >= resolvedOutputs);
  };
  const failedEngineCandidates = ordered.filter((candidate) =>
    candidate.verdict === "NO MATCH" && sameComparisonJob(candidate.product),
  );
  const recalledSameJobCandidates = viable.length
    ? []
    : params.products
        .filter((product) => isSelectable(product) && sameComparisonJob(product))
        .map((product) => {
          const scored = params.scoreProduct(profile, product);
          const fallback: ScoredCandidate = {
            ...scored,
            verdict: "NO MATCH" as const,
            outcomeLabel: "Closest same-job option with known differences",
          };
          return kitRequired ? withHdbasetKitRequirement(fallback) : fallback;
        });
  const seenNearMatchSkus = new Set<string>();
  const capacityFit = (candidate: ScoredCandidate): number => {
    if ((!multiDisplayRouting && !highInputRouting) || !resolvedInputs || !resolvedOutputs || !params.routedCapacity) return 0;
    const { inputCount, outputCount } = params.routedCapacity(candidate.product);
    if (!inputCount || !outputCount) return Number.POSITIVE_INFINITY;
    return Math.max(0, resolvedInputs - inputCount) + Math.max(0, resolvedOutputs - outputCount);
  };
  const nearMatchPenalty = (candidate: ScoredCandidate): number => {
    const differences = [...candidate.mismatches, ...candidate.gaps, ...candidate.blockers].join(" ");
    const missingOutput = /does not cover.*output|missing.*output/i.test(differences) ? 240 : 0;
    const missingInput = /does not cover.*input|missing.*input/i.test(differences) ? 80 : 0;
    const wrongClass = /product class is .* but .* candidate is/i.test(differences) ? 120 : 0;
    const capacityShortfall = /too few|provides \d+ (?:inputs|outputs).*needs \d+/i.test(differences) ? 40 : 0;
    return missingOutput + missingInput + wrongClass + capacityShortfall + candidate.blockers.length * 8;
  };
  const nearMatches = [...failedEngineCandidates, ...recalledSameJobCandidates]
    .filter((candidate) => {
      const sku = candidate.product.sku.toUpperCase();
      if (seenNearMatchSkus.has(sku)) return false;
      seenNearMatchSkus.add(sku);

      // A blocked capacity or connector check is exactly the information this
      // list must expose. These products remain NO MATCH results and cannot be
      // promoted to the direct-equivalent path.
      return true;
    })
    .map((candidate) => ({ candidate, capacity: capacityFit(candidate), penalty: nearMatchPenalty(candidate) }))
    .sort((a, b) =>
      audioOnlySortRank(competitorAudioOnly, isAudioOnlyProductRecord(a.candidate.product)) -
        audioOnlySortRank(competitorAudioOnly, isAudioOnlyProductRecord(b.candidate.product)) ||
      a.capacity - b.capacity ||
      a.penalty - b.penalty ||
      semanticRank(b.candidate) - semanticRank(a.candidate) ||
      essentialsLineTiebreak(a.candidate.product.sku) - essentialsLineTiebreak(b.candidate.product.sku),
    )
    .slice(0, 8);
  return {
    viable,
    nearMatches: nearMatches.map(({ candidate }) => candidate),
    heuristicLead: engineCandidates[0] ?? null,
  };
}
