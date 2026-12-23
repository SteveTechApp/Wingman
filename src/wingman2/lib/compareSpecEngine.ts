import { essentialsLineTiebreak, promotedMatrixMultiviewerFit } from "./compareEligibilityFit";
/**
 * Compare Spec Engine (spec-first, fail-closed)
 *
 * Deterministic, field-by-field comparison between a competitor product from
 * the curated catalogue (data/catalog/competitor-products.generated.json) and
 * WyreStorm products from the real intelligence index
 * (public/product-intelligence-summary.json).
 *
 * No keyword scoring. A match can only be claimed from evidenced spec fields:
 *  - Hard blockers (wrong technology class, wrong role, insufficient routed
 *    capacity) reject a candidate outright.
 *  - Every remaining field gets a verdict: MATCH / EXCEEDS / GAP / UNVERIFIED.
 *  - The rating is "verified fields matched or exceeded / comparable fields",
 *    never an arbitrary heuristic number.
 *  - If the competitor SKU is not in the curated catalogue the engine returns
 *    coverage: "missing" and NOTHING is guessed (fail-closed).
 *
 * Every value carries a citation (competitor datasheet URL; WyreStorm official
 * page + Product Guide PDF page references) so the UI can render proof.
 */

import { loadProductIntelligenceDetailRecords } from "./productIntelligenceIndexCache";
import { extractRawProducts } from "./productRecordExtraction";
import { resolutionRank as rankResolution, chromaRank as rankChroma } from "./compareResolution";
import {
  capabilitiesFromEvidence,
  capabilitiesFromFeatureRecord,
  connectionsFromPorts,
  detectAudioReturn,
  emptyCapabilities,
  isAudioExtenderText,
  isAudioOnlyExtender,
  isAudioOnlyResolution,
  isAudioOnlyTechnology,
  key,
  num,
  parseDistanceM,
  rankUsb,
  summariseVerdicts,
  text,
  transportFrom,
  uniq,
} from "./compareSpecShared";
import {
  classesCompatible,
  classFromText,
  isPresentationRoomCoreMatrix,
  roleFromText,
  rolesCompatible,
} from "./compareRoleClassification";
import type {
  AudioReturnSupport,
  Citation,
  SpecCapabilities,
  SpecClass,
  SpecPort,
  SpecRole,
  SpecSheet,
} from "./compareSpecShared";
import {
  GOVERNED_BATTLE_PROFILES,
  normalizeGovernedBattleCard,
  reviewerEvidenceFromProfile,
} from "./compareGovernedBattleCard";
import {
  findCompetitorCatalogEntry,
  normalizeCompetitor,
} from "./compareCompetitorNormalize";
import { hdbasetSimilarityNoteForPair } from "./compareTransportSimilarity";
import {
  applyExtenderOperatingMode,
  buildExtenderOperatingModes,
  defaultExtenderOperatingMode,
  selectBestExtenderOperatingMode,
} from "./compareExtenderModes";

export { findCompetitorCatalogEntry, normalizeCompetitor };

// Re-exported for backwards compatibility: the resolution/chroma ranking now
// lives in the shared compareResolution module so competitorCompareDecision and
// compareSpecEngine rank a capability identically.
export { rankResolution, rankChroma };

// Shared spec helpers and types live in ./compareSpecShared so the engine and
// governed battle-card normaliser import them directly.
export type {
  AudioReturnSupport,
  CapabilityState,
  Citation,
  ConnectionItem,
  ReviewerEvidence,
  SpecCapabilities,
  SpecClass,
  SpecConnections,
  SpecRole,
  SpecSheet,
  SpecTransport,
} from "./compareSpecShared";

/* ------------------------------------------------------------------ types */

export type VerdictKind = "match" | "exceeds" | "gap" | "similar" | "unverified";

/**
 * Per-side data provenance for one comparison field. Weakest to strongest:
 * unverified (no value) < inferred (from text) < official (structured source,
 * not human-reviewed) < verified (human-reviewed governed data).
 */
export type FieldProvenance = "unverified" | "inferred" | "official" | "verified";

const PROVENANCE_RANK: Record<FieldProvenance, number> = {
  unverified: 0,
  inferred: 1,
  official: 2,
  verified: 3,
};

/** Weakest-link combine: the least trustworthy of the given provenances. */
export function weakestFieldProvenance(...tiers: FieldProvenance[]): FieldProvenance {
  return tiers.reduce<FieldProvenance>(
    (weakest, tier) => (PROVENANCE_RANK[tier] < PROVENANCE_RANK[weakest] ? tier : weakest),
    "verified",
  );
}

/** Provenance a value inherits from its source sheet when the value is present. */
function sheetFieldProvenance(sheet: Pick<SpecSheet, "verificationStatus">): FieldProvenance {
  switch (sheet.verificationStatus) {
    case "verified":
      return "verified";
    case "verified-with-warning":
      return "official";
    case "inferred":
      return "inferred";
    default:
      // Sheets without an explicit status (index-derived or competitor rows
      // without a curated tier) are structured official-page data at best.
      return "official";
  }
}

function fieldProvenance(
  side: Pick<SpecSheet, "verificationStatus">,
  valuePresent: boolean,
): FieldProvenance {
  return valuePresent ? sheetFieldProvenance(side) : "unverified";
}

export type FieldVerdict = {
  field: string;
  label: string;
  competitorValue: string;
  wyrestormValue: string;
  verdict: VerdictKind;
  note?: string;
  /** Provenance of the competitor side's value for this field. */
  competitorProvenance: FieldProvenance;
  /** Provenance of the WyreStorm side's value for this field. */
  wyrestormProvenance: FieldProvenance;
  /** Weakest-link summary across both sides. */
  provenance: FieldProvenance;
};

export type ShowdownDecision =
  | "confirmed-equivalent"
  | "closest-technical-match"
  | "architecture-alternative";

export type ShowdownMatch = {
  sheet: SpecSheet;
  decision: ShowdownDecision;
  verdicts: FieldVerdict[];
  comparableFields: number;
  matchedFields: number; // match + exceeds
  exceededFields: number;
  gapFields: number;
  rating: number; // 0-100 verified rating
  advantages: string[]; // where WyreStorm EXCEEDS + architecture benefits
  cautions: string[]; // gaps + notes
  /** Weakest-link provenance across every compared field (both sides). */
  provenance: FieldProvenance;
};

export type ShowdownResult =
  | { coverage: "missing"; brand: string; sku: string; reason: string }
  | {
      coverage: "found";
      competitor: SpecSheet;
      matches: ShowdownMatch[];
      rejected: Array<{ sku: string; name: string; blockers: string[] }>;
      verified: boolean; // true only when at least one fully verified equivalent exists
    };

/* Resolution / chroma ranking now lives in ./compareResolution (imported and
   re-exported above) so both Compare engines rank a capability identically. */

/* ---------------------------------------------------- WyreStorm normaliser */

type WsEntry = Record<string, unknown> & {
  sku?: string;
  technicalProfile?: Record<string, unknown>;
};

let wsIndexPromise: Promise<WsEntry[]> | null = null;

// Compare derives port-level evidence from every candidate's deferred
// technicalProfile, so it hydrates the detail records. This reuses the cache
// module's shared fetch of the summary + per-SKU detail files instead of the
// former single ~10MB eager catalogue download.
export function loadWyrestormIndex(): Promise<WsEntry[]> {
  if (!wsIndexPromise) {
    wsIndexPromise = loadProductIntelligenceDetailRecords()
      .then((data) => extractRawProducts(data) as WsEntry[])
      .catch((error) => {
        console.error("[wingman] compareSpecEngine: loadWyrestormIndex failed", error);
        wsIndexPromise = null;
        return [];
      });
  }
  return wsIndexPromise;
}

let mediaIndexPromise: Promise<Map<string, string>> | null = null;

export function resolveWyrestormMediaIndexUrl(
  path = "/product-media-index.json",
  configuredBase?: string,
): string | null {
  try {
    return new URL(path).toString();
  } catch {
    // Site-relative assets need an origin outside the browser.
  }

  const environmentBase = typeof process !== "undefined"
    ? process.env.TEST_BASE_URL || process.env.BASE_URL
    : undefined;
  const browserBase = typeof window !== "undefined" && window.location?.origin !== "null"
    ? window.location.origin
    : undefined;
  const base = configuredBase || environmentBase || browserBase;

  if (!base) return null;

  try {
    return new URL(path, base).toString();
  } catch {
    return null;
  }
}

export function loadWyrestormMediaIndex(): Promise<Map<string, string>> {
  if (!mediaIndexPromise) {
    const isUnconfiguredTestRuntime = typeof process !== "undefined"
      && process.env.NODE_ENV === "test"
      && !process.env.TEST_BASE_URL
      && !process.env.BASE_URL;
    const mediaIndexUrl = isUnconfiguredTestRuntime ? null : resolveWyrestormMediaIndexUrl();

    if (!mediaIndexUrl) {
      return Promise.resolve(new Map<string, string>());
    }

    mediaIndexPromise = fetch(mediaIndexUrl)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((data: { products?: Array<Record<string, unknown>> }) => {
        const map = new Map<string, string>();
        for (const item of data?.products ?? []) {
          const sku = text(item.sku);
          const front = item.front as Record<string, unknown> | undefined;
          const url = text(front?.url);
          if (sku && url) map.set(key(sku), url);
        }
        return map;
      })
      .catch((error) => {
        console.error("[wingman] compareSpecEngine: loadWyrestormMediaIndex failed", error);
        mediaIndexPromise = null;
        return new Map<string, string>();
      });
  }
  return mediaIndexPromise;
}

function wsIsSellable(entry: WsEntry): boolean {
  const lifecycle = text(entry.lifecycleStatus).toLowerCase();
  if (lifecycle === "discontinued" || lifecycle === "do-not-spec") return false;
  if (entry.doNotSpec === true) return false;
  const role = text(entry.productRole).toLowerCase();
  if (role === "cable" || role === "accessory" || role === "power-accessory" || role === "rack-mount") return false;
  return true;
}

function wsClass(entry: WsEntry): SpecClass {
  const path = Array.isArray(entry.classificationPath)
    ? (entry.classificationPath as unknown[]).map(text).join(" ")
    : "";
  return classFromText([path, text(entry.technologyType), text(entry.category), text(entry.primarySystemFamily), text(entry.name)].join(" "));
}

// Complete extender sets are indexed under their display-side receiver in the
// classification path, but a product sold as a set/kit contains both endpoints.
// Name and summary outrank that generic path leaf. Non-hardware roles are
// excluded so prose mentions of an extender set cannot promote an accessory.
const EXTENDER_KIT_IDENTITY = /\b(?:extender|extension)\s+(?:set|kit)\b/i;
const EXTENDER_PRODUCT_NAME = /\b(?:extender|extension)\b/i;
const SINGLE_ENDPOINT_NAME = /\b(?:receiver|transmitter|decoder|encoder|dongle)\b/i;
const EXTENDER_KIT_ENDPOINTS = /\bTX\b[\s\S]*\bRX\b|\bRX\b[\s\S]*\bTX\b|\btransmitter\b[\s\S]*\breceiver\b|\breceiver\b[\s\S]*\btransmitter\b/i;
const NON_HARDWARE_PRODUCT_ROLE = /^(?:cable|accessory|power-accessory|rack-mount|system-controller)$/;

function wsRole(entry: WsEntry): SpecRole {
  const path = Array.isArray(entry.classificationPath)
    ? (entry.classificationPath as unknown[]).map(text).join(" ")
    : "";
  const name = text(entry.name);
  const sku = text(entry.sku);
  const productRole = text(entry.productRole).toLowerCase();
  const identity = `${name} ${text(entry.summary)}`;
  // A product named simply "Extender" that documents both TX and RX endpoints
  // is a complete set. Names that already identify one endpoint stay single
  // endpoint products even when their prose mentions the paired partner.
  const pairedKit =
    EXTENDER_PRODUCT_NAME.test(name) &&
    !SINGLE_ENDPOINT_NAME.test(name) &&
    EXTENDER_KIT_ENDPOINTS.test(identity);
  if (
    !NON_HARDWARE_PRODUCT_ROLE.test(productRole) &&
    (EXTENDER_KIT_IDENTITY.test(identity) || isAudioExtenderText(identity) || pairedKit)
  ) {
    return "extender-kit";
  }
  return roleFromText([path, name, text(entry.hardwareType), sku].join(" "));
}

function wsCountPorts(ports: SpecPort[], direction: "input" | "output", match: RegExp): number | null {
  let total = 0;
  let seen = false;
  for (const port of ports) {
    if (text(port.direction).toLowerCase() !== direction) continue;
    if (!match.test(text(port.connector))) continue;
    seen = true;
    total += num(port.count) ?? 0;
  }
  return seen ? total : null;
}

export function normalizeWyrestorm(entry: WsEntry): SpecSheet {
  const governed = normalizeGovernedBattleCard(entry);
  if (governed) return governed;
  // The governed battle-card path requires an explicit approval flag that the
  // current profiles do not carry, so stamp provenance directly from the
  // governed profile's status when one exists for this SKU.
  const governedProfile = GOVERNED_BATTLE_PROFILES.find((candidate) => key(candidate.sku) === key(text(entry.sku)));
  const governedStatus = text(governedProfile?.status).toLowerCase();
  const verificationStatus: SpecSheet["verificationStatus"] =
    governedStatus === "verified"
      ? "verified"
      : governedStatus === "verified-with-warning"
        ? "verified-with-warning"
        : governedStatus === "review-required"
          ? "inferred"
          : undefined;
  const tp = (entry.technicalProfile ?? {}) as Record<string, unknown>;
  const io = (tp.io ?? {}) as { ports?: SpecPort[] };
  const ports = Array.isArray(io.ports) ? io.ports : [];
  const video = (tp.video ?? {}) as Record<string, unknown>;
  const network = (tp.network ?? {}) as Record<string, unknown>;
  const usb = (tp.usb ?? {}) as Record<string, unknown>;
  const audio = (tp.audio ?? {}) as Record<string, unknown>;
  const control = (tp.control ?? {}) as Record<string, unknown>;
  const sourceQuality = (tp.sourceQuality ?? {}) as Record<string, unknown>;
  const transports = Array.isArray(tp.transports) ? (tp.transports as unknown[]).map(text) : [];
  const linkSpeeds = Array.isArray(network.linkSpeeds) ? (network.linkSpeeds as unknown[]).map(text) : [];

  const specClass = wsClass(entry);
  const role = wsRole(entry);
  // Structured transport evidence (technicalProfile.transports / link speeds)
  // outranks the loose technologyType label: e.g. MX-0808-H2A-MK2 lists
  // transports ["HDMI"] and 8x HDMI in / 8x HDMI out ports, but carries the
  // family label "HDBaseT / HDMI matrix" - matching the label first tagged a
  // pure HDMI matrix as HDBaseT, demoting it to an architecture-alternative
  // against HDMI-matrix competitors. Fall back to the label only when no
  // structured transport is recorded.
  const structuredTransport = transportFrom(specClass, [transports.join(" "), linkSpeeds.join(" ")]);
  const { transport, label: transportLabel } =
    structuredTransport.transport !== "unknown"
      ? structuredTransport
      : transportFrom(specClass, [
          transports.join(" "),
          linkSpeeds.join(" "),
          text(entry.technologyType),
        ]);

  const standards = Array.isArray(video.standards) ? (video.standards as unknown[]).map(text) : [];
  const maxResolutions = Array.isArray(video.maxResolutions) ? (video.maxResolutions as unknown[]).map(text) : [];
  const maximumResolution = text(video.maximum);
  if (maximumResolution) maxResolutions.push(maximumResolution);
  // A dedicated max-resolution field outranks broad standards/feature text.
  // Mixing both arrays allowed unrelated power or refresh-rate numbers later in
  // a long standards fragment to promote a 4K60 product to 4K120.
  const resolutionCandidates = maxResolutions.length > 0 ? maxResolutions : standards;
  let resolutionRank = 0;
  let resolutionLabel = "";
  for (const candidate of resolutionCandidates) {
    const rank = rankResolution(candidate);
    if (rank > resolutionRank || (rank === resolutionRank && rank > 0 && candidate.length < resolutionLabel.length)) {
      resolutionRank = rank;
      resolutionLabel = candidate;
    }
  }
  // Source strings can be long spec-sheet fragments — show a clean canonical
  // label instead of truncated free text.
  if (resolutionLabel.length > 20) {
    const CANONICAL_RESOLUTION: Record<number, string> = {
      7: "8K", 6: "4K120", 5: "4K60 4:4:4", 4: "4K60", 3: "4K30", 2.5: "1080p120", 2: "1080p", 1: "720p",
    };
    resolutionLabel = CANONICAL_RESOLUTION[resolutionRank] ?? resolutionLabel.slice(0, 20).trim();
  }
  const chromaSource = resolutionCandidates.join(" ");
  const chromaRank = rankChroma(chromaSource);
  const chroma = chromaRank === 3 ? "4:4:4" : chromaRank === 2 ? "4:2:2" : chromaRank === 1 ? "4:2:0" : "";
  const hdr = /hdr|dolby vision/i.test(resolutionCandidates.join(" ")) ? true : null;

  const bandwidthText = [
    ...(Array.isArray(video.bandwidth) ? (video.bandwidth as unknown[]).map(text) : []),
    ...standards,
  ].join(" ");
  const bandwidthMatch = /(\d+(?:\.\d+)?)\s*gbps\b/i.exec(bandwidthText);
  // Only explicit evidence sets bandwidth. A transport name or an HDMI 2.0
  // label does not prove that every mode runs at 18 Gbps.
  const bandwidthGbps = bandwidthMatch ? Number(bandwidthMatch[1]) : null;

  const distanceList = Array.isArray(video.distance) ? (video.distance as unknown[]).map(text) : [];
  const distanceM = distanceList.map(parseDistanceM).find((value): value is number => value != null) ?? null;

  const usbVersions = Array.isArray(usb.versions) ? (usb.versions as unknown[]).map(text) : [];
  const usbVersion = usbVersions[0] ?? (usb.present === true ? "USB" : "");
  // A raw detail profile can inherit a USB tag from page metadata even when
  // the product has no USB path. The summary's generated technicalEvidence has
  // already reconciled those labels; keep it as the USB truth for comparisons
  // that require a specific USB generation.
  const technicalEvidence = entry.technicalEvidence && typeof entry.technicalEvidence === "object"
    ? (entry.technicalEvidence as { usb?: { present?: unknown; versions?: unknown[] } })
    : undefined;
  let evidenceUsbVersion: string | undefined;
  if (technicalEvidence?.usb && typeof technicalEvidence.usb.present === "boolean") {
    if (!technicalEvidence.usb.present) {
      evidenceUsbVersion = "";
    } else if (rankUsb(usbVersion) > 0) {
      evidenceUsbVersion = usbVersion;
    } else {
      const evidenceVersions = Array.isArray(technicalEvidence.usb.versions)
        ? technicalEvidence.usb.versions.map(text).filter(Boolean)
        : [];
      evidenceUsbVersion = evidenceVersions.length > 0 ? `USB ${evidenceVersions[0]}` : "USB";
    }
  }

  const audioOptions = uniq([
    ...(Array.isArray(audio.networkAudio) ? (audio.networkAudio as unknown[]).map(text) : []),
    ...(Array.isArray(audio.formats) ? (audio.formats as unknown[]).map(text).filter((item) => item.length <= 24) : []),
  ]).slice(0, 8);
  const summary = text(entry.summary) || text(entry.description);
  const audioReturn = detectAudioReturn([
    text(entry.name),
    summary,
    ...audioOptions,
  ]);
  const entryVideo = (entry.video ?? {}) as Record<string, unknown>;
  const audioOnly = isAudioOnlyExtender([text(entry.name), summary])
    || isAudioOnlyTechnology(entry.technologyType)
    || isAudioOnlyResolution(video.maxResolution)
    || isAudioOnlyResolution(entryVideo.maxResolution);

  const controlOptions = uniq(
    Array.isArray(control.protocols) ? (control.protocols as unknown[]).map(text) : [],
  );

  const poe = /poh|poe/i.test(JSON.stringify(tp.power ?? "")) ? "PoE/PoH" : "";
  const connections = connectionsFromPorts(ports);
  const inferredCapabilities = capabilitiesFromEvidence([
    ...(Array.isArray(tp.features) ? tp.features as unknown[] : []),
    ...standards,
    text(entry.summary),
  ]);
  const explicitCapabilities = tp.features && typeof tp.features === "object" && !Array.isArray(tp.features)
    ? capabilitiesFromFeatureRecord(tp.features as Record<string, unknown>)
    : emptyCapabilities();
  const capabilities = Object.fromEntries(
    (Object.keys(inferredCapabilities) as Array<keyof SpecCapabilities>).map((name) => [
      name, explicitCapabilities[name] ?? inferredCapabilities[name],
    ]),
  ) as SpecCapabilities;

  const officialUrl = text(sourceQuality.officialProductUrl);
  const guidePages = Array.isArray(sourceQuality.productGuidePages)
    ? (sourceQuality.productGuidePages as unknown[]).map(text).join(", ")
    : "";
  const citations: Citation[] = [];
  if (officialUrl) citations.push({ label: "WyreStorm official product page", url: officialUrl });
  if (guidePages) citations.push({ label: "WyreStorm Product Guide 2026 (PDF)", detail: `Pages ${guidePages}` });
  const reviewerEvidence = governedStatus === "verified" ? reviewerEvidenceFromProfile(governedProfile) : undefined;
  if (reviewerEvidence) {
    citations.push({
      label: "WyreStorm human-reviewed source",
      url: reviewerEvidence.url,
      detail:
        [reviewerEvidence.reviewedOn ? `Reviewed ${reviewerEvidence.reviewedOn}` : "", reviewerEvidence.reviewer].filter(Boolean).join(" · ") ||
        undefined,
    });
  }

  const baseSheet: SpecSheet = {
    sku: text(entry.sku),
    brand: "WyreStorm",
    name: text(entry.name) || text(entry.sku),
    family: text(entry.primarySystemFamily) || text(entry.category),
    summary,
    specClass,
    role,
    transport,
    transportLabel,
    maxResolutionLabel: resolutionLabel,
    resolutionRank,
    chroma,
    chromaRank,
    hdr,
    bandwidthGbps,
    hdmiIn: wsCountPorts(ports, "input", /hdmi/i),
    hdmiOut: wsCountPorts(ports, "output", /hdmi/i),
    routedIn: num(entry.routedInputCount) ?? wsCountPorts(ports, "input", /hdmi|usb-c|displayport/i),
    routedOut: num(entry.routedOutputCount) ?? wsCountPorts(ports, "output", /hdmi|hdbaset/i),
    physicalOut: num(entry.physicalOutputCount) ?? wsCountPorts(ports, "output", /hdmi|hdbaset|displayport|sdi|dvi/i),
    mirroredOut: num(entry.mirroredOutputCount),
    usbVersion,
    usbRank: rankUsb(usbVersion),
    evidenceUsbVersion,
    audioOptions,
    controlOptions,
    audioReturn,
    audioOnly,
    distanceM,
    poe,
    connections,
    capabilities,
    verificationStatus,
    citations,
    reviewerEvidence,
  };
  const operatingModes = buildExtenderOperatingModes(text(entry.sku), baseSheet);
  if (operatingModes.length === 0) return baseSheet;
  const selected = defaultExtenderOperatingMode(operatingModes) ?? operatingModes[0];
  return {
    ...applyExtenderOperatingMode(baseSheet, selected),
    operatingModes,
  };
}

/* -------------------------------------------------------------- comparison */

function fmt(value: string | number | null | undefined, suffix = ""): string {
  if (value === null || value === undefined || value === "") return "Unverified";
  return `${value}${suffix}`;
}

type UnstampedVerdict = Omit<FieldVerdict, "competitorProvenance" | "wyrestormProvenance" | "provenance">;

function compareNumbers(
  field: string,
  label: string,
  compValue: number | null,
  wsValue: number | null,
  suffix = "",
): UnstampedVerdict {
  if (compValue == null || wsValue == null) {
    return { field, label, competitorValue: fmt(compValue, suffix), wyrestormValue: fmt(wsValue, suffix), verdict: "unverified" };
  }
  const verdict: VerdictKind = wsValue > compValue ? "exceeds" : wsValue === compValue ? "match" : "gap";
  return { field, label, competitorValue: fmt(compValue, suffix), wyrestormValue: fmt(wsValue, suffix), verdict };
}

function normaliseCapability(value: string): string {
  return value
    .toLowerCase()
    .replace(/\bapi\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compareCapabilityLists(
  field: string,
  label: string,
  competitorValues: string[],
  wyrestormValues: string[],
): UnstampedVerdict {
  const competitorList = uniq(competitorValues);
  const wyrestormList = uniq(wyrestormValues);
  const competitorValue = competitorList.length ? competitorList.join(" · ") : "None verified";
  const wyrestormValue = wyrestormList.length ? wyrestormList.join(" · ") : "None verified";

  if (competitorList.length === 0 && wyrestormList.length === 0) {
    return { field, label, competitorValue, wyrestormValue, verdict: "unverified" };
  }

  if (competitorList.length > 0 && wyrestormList.length === 0) {
    return { field, label, competitorValue, wyrestormValue, verdict: "gap" };
  }

  if (competitorList.length === 0 && wyrestormList.length > 0) {
    return { field, label, competitorValue, wyrestormValue, verdict: "exceeds" };
  }

  const competitorKeys = competitorList.map(normaliseCapability).filter(Boolean);
  const wyrestormKeys = new Set(wyrestormList.map(normaliseCapability).filter(Boolean));
  const exactCoverage = competitorKeys.every((item) => wyrestormKeys.has(item));

  if (exactCoverage) {
    return {
      field,
      label,
      competitorValue,
      wyrestormValue,
      verdict: wyrestormKeys.size > competitorKeys.length ? "exceeds" : "match",
    };
  }

  return {
    field,
    label,
    competitorValue,
    wyrestormValue,
    verdict: "unverified",
    note: "Capabilities differ in wording or implementation; compare the listed functions during design review.",
  };
}

function isUnverifiedDisplayValue(value: string): boolean {
  return !value || value === "Unverified" || value === "None verified";
}

function stampVerdictProvenance(verdict: UnstampedVerdict, competitor: SpecSheet, ws: SpecSheet): FieldVerdict {
  const competitorProvenance = fieldProvenance(competitor, !isUnverifiedDisplayValue(verdict.competitorValue));
  const wyrestormProvenance = fieldProvenance(ws, !isUnverifiedDisplayValue(verdict.wyrestormValue));
  return {
    ...verdict,
    competitorProvenance,
    wyrestormProvenance,
    provenance: weakestFieldProvenance(competitorProvenance, wyrestormProvenance),
  };
}

/** Camera HDMI/SDI output interfaces differ within one product class; other transport gaps stay architectural. */
export function isCameraInterfaceDifference(
  competitor: Pick<SpecSheet, "specClass" | "transport">,
  candidate: Pick<SpecSheet, "specClass" | "transport">,
): boolean {
  if (competitor.specClass !== "CAMERA" || candidate.specClass !== "CAMERA") return false;
  const interfaces: Array<SpecSheet["transport"]> = ["hdmi", "sdi"];
  return interfaces.includes(competitor.transport) && interfaces.includes(candidate.transport) && competitor.transport !== candidate.transport;
}

function isExtensionCompetitor(competitor: SpecSheet): boolean {
  return competitor.specClass === "EXTENDER" || competitor.specClass === "HDBASET" || Boolean(competitor.audioOnly);
}

function audioOnlyVideoMismatch(competitor: SpecSheet, ws: SpecSheet): boolean {
  return Boolean(ws.audioOnly) && !competitor.audioOnly;
}

type AudioReturnNeed = Exclude<AudioReturnSupport, null>;

function audioReturnVerdict(needed: AudioReturnNeed, offered: AudioReturnSupport | undefined): VerdictKind {
  if (needed === "eARC") return offered === "eARC" ? "match" : "gap";
  if (offered === "eARC") return "exceeds";
  return offered === "ARC" ? "match" : "gap";
}

function audioReturnBlocker(
  needed: AudioReturnSupport | undefined,
  offered: AudioReturnSupport | undefined,
): string | null {
  if (!needed || audioReturnVerdict(needed, offered) !== "gap") return null;
  if (needed === "ARC") return "Required ARC audio return is not evidenced";
  return offered === "ARC"
    ? "Audio return mismatch: needs eARC, candidate supports ARC only"
    : "Required eARC audio return is not evidenced";
}

function buildFieldVerdictsForSheet(competitor: SpecSheet, ws: SpecSheet): FieldVerdict[] {
  const verdicts: UnstampedVerdict[] = [];

  // Transport (architecture) — compared, never silently equalised.
  if (competitor.transport === "unknown" || ws.transport === "unknown") {
    verdicts.push({ field: "transport", label: "Transport / architecture", competitorValue: competitor.transportLabel, wyrestormValue: ws.transportLabel, verdict: "unverified" });
  } else if (competitor.transport === ws.transport) {
    verdicts.push({ field: "transport", label: "Transport / architecture", competitorValue: competitor.transportLabel, wyrestormValue: ws.transportLabel, verdict: "match" });
  } else if (
    (competitor.transport === "avoip-1g" && ws.transport === "avoip-10g")
  ) {
    verdicts.push({ field: "transport", label: "Transport / architecture", competitorValue: competitor.transportLabel, wyrestormValue: ws.transportLabel, verdict: "exceeds", note: "10GbE uncompressed architecture" });
  } else {
    const similarTransport = hdbasetSimilarityNoteForPair(
      { transport: competitor.transport, transportLabel: competitor.transportLabel },
      { transport: ws.transport, transportLabel: ws.transportLabel },
    );
    if (similarTransport) {
      verdicts.push({
        field: "transport",
        label: "Transport / architecture",
        competitorValue: competitor.transportLabel,
        wyrestormValue: ws.transportLabel,
        verdict: "similar",
        note: similarTransport.note,
      });
    } else {
      const cameraInterfaceDifference = isCameraInterfaceDifference(competitor, ws);
      verdicts.push({
        field: "transport",
        label: "Transport / architecture",
        competitorValue: competitor.transportLabel,
        wyrestormValue: ws.transportLabel,
        verdict: "gap",
        note: cameraInterfaceDifference
          ? "Camera output interface differs — confirm the required conversion or cabling."
          : "Different signal architecture — position as alternative, not equivalent.",
      });
    }
  }

  // Resolution
  if (audioOnlyVideoMismatch(competitor, ws)) {
    verdicts.push({
      field: "resolution",
      label: "Max resolution",
      competitorValue: fmt(competitor.maxResolutionLabel),
      wyrestormValue: fmt(ws.maxResolutionLabel),
      verdict: "gap",
      note: "Audio-only extender does not carry video.",
    });
  } else if (competitor.resolutionRank === 0 || ws.resolutionRank === 0) {
    verdicts.push({ field: "resolution", label: "Max resolution", competitorValue: fmt(competitor.maxResolutionLabel), wyrestormValue: fmt(ws.maxResolutionLabel), verdict: "unverified" });
  } else {
    verdicts.push({
      field: "resolution",
      label: "Max resolution",
      competitorValue: competitor.maxResolutionLabel,
      wyrestormValue: ws.maxResolutionLabel,
      verdict: ws.resolutionRank > competitor.resolutionRank ? "exceeds" : ws.resolutionRank === competitor.resolutionRank ? "match" : "gap",
    });
  }

  // Chroma
  if (competitor.chromaRank > 0 || ws.chromaRank > 0) {
    verdicts.push({
      field: "chroma",
      label: "Chroma sampling",
      competitorValue: fmt(competitor.chroma),
      wyrestormValue: fmt(ws.chroma),
      verdict:
        competitor.chromaRank === 0 || ws.chromaRank === 0
          ? "unverified"
          : ws.chromaRank > competitor.chromaRank
            ? "exceeds"
            : ws.chromaRank === competitor.chromaRank
              ? "match"
              : "gap",
    });
  }

  // HDR
  if (competitor.hdr !== null || ws.hdr !== null) {
    const compHdr = competitor.hdr === true ? "Yes" : competitor.hdr === false ? "No" : "Unverified";
    const wsHdr = ws.hdr === true ? "Yes" : "Unverified";
    verdicts.push({
      field: "hdr",
      label: "HDR support",
      competitorValue: compHdr,
      wyrestormValue: wsHdr,
      verdict:
        competitor.hdr === null || ws.hdr === null
          ? "unverified"
          : ws.hdr === competitor.hdr
            ? "match"
            : ws.hdr
              ? "exceeds"
              : "gap",
    });
  }

  verdicts.push(compareNumbers("bandwidth", "Video bandwidth", competitor.bandwidthGbps, ws.bandwidthGbps, " Gbps"));
  verdicts.push(compareNumbers("hdmiIn", "HDMI inputs", competitor.hdmiIn, ws.hdmiIn));
  verdicts.push(compareNumbers("hdmiOut", "HDMI outputs", competitor.hdmiOut, ws.hdmiOut));

  if (competitor.routedIn != null && (competitor.specClass === "MATRIX" || competitor.specClass === "PRESENTATION")) {
    verdicts.push(compareNumbers("routedIn", "Routed inputs", competitor.routedIn, ws.routedIn));
    verdicts.push(compareNumbers("routedOut", "Routed outputs", competitor.routedOut, ws.routedOut));
  }

  // USB. When the competitor asks for a specific USB generation, use the
  // generated technicalEvidence truth for the candidate instead of a raw
  // profile tag that may have leaked from page metadata.
  const wsUsbVersion = competitor.usbRank >= 2 && ws.evidenceUsbVersion !== undefined
    ? ws.evidenceUsbVersion
    : ws.usbVersion;
  const wsUsbRank = rankUsb(wsUsbVersion);
  if (competitor.usbRank > 0 || wsUsbRank > 0) {
    verdicts.push({
      field: "usb",
      label: "USB",
      competitorValue: fmt(competitor.usbVersion),
      wyrestormValue: fmt(wsUsbVersion),
      verdict:
        competitor.usbRank === 0
          ? wsUsbRank > 0
            ? "exceeds"
            : "unverified"
          : wsUsbRank === 0
            ? "gap"
            : wsUsbRank > competitor.usbRank
              ? "exceeds"
              : wsUsbRank === competitor.usbRank
                ? "match"
                : "gap",
    });
  }

  // Compare the actual capability descriptions. Counting list entries produced
  // misleading ratings because five unrelated control methods could appear to
  // "beat" five different control methods.
  verdicts.push(compareCapabilityLists("audio", "Audio", competitor.audioOptions, ws.audioOptions));
  verdicts.push(compareCapabilityLists("control", "Control", competitor.controlOptions, ws.controlOptions));
  // Controllers are sparse on media fields; confirm the matched control role
  // as a comparable field so a valid same-class controller is not dropped for
  // having fewer than three media verdicts.
  if (
    competitor.specClass === "CONTROL" &&
    ws.specClass === "CONTROL" &&
    competitor.role === ws.role &&
    competitor.controlCategoryScope === "control-processor"
  ) {
    verdicts.push({
      field: "role",
      label: "Control role",
      competitorValue: competitor.role,
      wyrestormValue: ws.role,
      verdict: "match",
    });
  }

  // Audio return is a distinct requirement from audio formats. Treat missing
  // or weaker return-channel evidence as a gap so a product without ARC/eARC
  // cannot tie or lead an extender that explicitly requires it.
  if (competitor.audioReturn && isExtensionCompetitor(competitor)) {
    const needed = competitor.audioReturn;
    const offered = ws.audioReturn;
    verdicts.push({
      field: "audioReturn",
      label: "Audio return (ARC/eARC)",
      competitorValue: needed,
      wyrestormValue: offered ?? "None verified",
      verdict: audioReturnVerdict(needed, offered),
      ...(offered == null ? { note: "Candidate evidence does not confirm ARC or eARC." } : {}),
    });
  }

  // Distance / reach for extension technologies
  if (competitor.distanceM != null || ws.distanceM != null) {
    verdicts.push(compareNumbers("distance", "Max reach", competitor.distanceM, ws.distanceM, " m"));
  }

  // PoE
  if (competitor.poe || ws.poe) {
    verdicts.push({
      field: "poe",
      label: "PoE / PoH power",
      competitorValue: fmt(competitor.poe),
      wyrestormValue: fmt(ws.poe),
      verdict: competitor.poe && ws.poe ? "match" : !competitor.poe && ws.poe ? "exceeds" : competitor.poe && !ws.poe ? "gap" : "unverified",
    });
  }

  return verdicts.map((verdict) => stampVerdictProvenance(verdict, competitor, ws));
}

type ResolvedCandidate = { sheet: SpecSheet; verdicts: FieldVerdict[] };

function resolveCandidateForCompetitor(
  competitor: SpecSheet,
  sheet: SpecSheet,
  prefer?: (candidate: SpecSheet) => boolean,
): ResolvedCandidate {
  if (!sheet.operatingModes?.length) {
    return { sheet, verdicts: buildFieldVerdictsForSheet(competitor, sheet) };
  }
  const selected = selectBestExtenderOperatingMode(sheet, (candidate) => {
    const verdicts = buildFieldVerdictsForSheet(competitor, candidate);
    const summary = summariseVerdicts(verdicts);
    return {
      verdicts,
      comparable: summary.comparableFields,
      gaps: summary.gapFields,
      rating: summary.rating,
    };
  }, prefer);
  return selected
    ? { sheet: selected.sheet, verdicts: selected.result.verdicts }
    : { sheet, verdicts: buildFieldVerdictsForSheet(competitor, sheet) };
}

export function buildFieldVerdicts(competitor: SpecSheet, ws: SpecSheet): FieldVerdict[] {
  return resolveCandidateForCompetitor(competitor, ws).verdicts;
}

/* -------------------------------------------------------------- showdown */

function detectBlockers(competitor: SpecSheet, ws: SpecSheet): string[] {
  const blockers: string[] = [];

  const classOk = classesCompatible(competitor.specClass, ws.specClass)
    || (competitor.specClass === "PRESENTATION" && competitor.role === "matrix" && isPresentationRoomCoreMatrix(ws));
  if (!classOk) {
    blockers.push(`Technology class mismatch: ${competitor.specClass} vs ${ws.specClass}`);
  }

  if (isExtensionCompetitor(competitor)) {
    if (audioOnlyVideoMismatch(competitor, ws)) {
      blockers.push("Audio-only candidate cannot carry the required video signal");
    }
    const audioReturnIssue = audioReturnBlocker(competitor.audioReturn, ws.audioReturn);
    if (audioReturnIssue) blockers.push(audioReturnIssue);
  }

  const roleCheck = rolesCompatible(competitor.role, ws.role);
  // Wireless casting is a TX/RX pair system: the room-side unit is named "TX"
  // by some manufacturers (WyreStorm SW-* base units) and "receiver" by others
  // (ClickShare hubs), so TX/RX labels are SKU-naming conventions there, not a
  // hard direction. Relax the role gate only for the wireless pair - HDBaseT /
  // HDMI TX vs RX directions stay strict, and a laptop-side dongle never
  // replaces a room-side unit.
  const wirelessPair =
    competitor.transport === "wireless" &&
    ws.transport === "wireless" &&
    competitor.role !== "dongle" &&
    ws.role !== "dongle";
  if (!roleCheck.ok && !roleCheck.note && !wirelessPair) {
    blockers.push(`Role mismatch: ${competitor.role} vs ${ws.role}`);
  } else if (!roleCheck.ok && roleCheck.note === "Role unverified") {
    blockers.push("Role could not be verified from evidence");
  }

  if (
    (competitor.specClass === "MATRIX" || competitor.specClass === "PRESENTATION") &&
    competitor.routedIn != null
  ) {
    if (ws.routedIn == null) {
      blockers.push(`Routed input capacity unverified: needs ${competitor.routedIn}`);
    } else if (ws.routedIn < competitor.routedIn) {
      blockers.push(`Insufficient routed inputs: needs ${competitor.routedIn}, candidate has ${ws.routedIn}`);
    }
  }

  // Output capacity is as hard a requirement as input capacity: a candidate
  // with fewer routed outputs than the competitor physically cannot drive the
  // same displays (e.g. an 8x4 must never replace an 8x8). Mirrors the
  // routed-input gate above and the output blocker competitorCompareDecision
  // already enforces on the Overview path.
  if (
    (competitor.specClass === "MATRIX" || competitor.specClass === "PRESENTATION") &&
    competitor.routedOut != null
  ) {
    if (ws.routedOut == null) {
      blockers.push(`Routed output capacity unverified: needs ${competitor.routedOut}`);
    } else if (ws.routedOut < competitor.routedOut) {
      blockers.push(`Insufficient routed outputs: needs ${competitor.routedOut}, candidate has ${ws.routedOut}`);
    }
  }

  // Fixed distribution preserves physical fan-out even when the destination
  // connector changes from HDMI to HDBaseT or another video transport.
  if (competitor.specClass === "DISTRIBUTION") {
    const requiredFanout = competitor.mirroredOut ?? competitor.physicalOut ?? competitor.hdmiOut;
    const candidateFanout = ws.mirroredOut ?? ws.physicalOut ?? ws.hdmiOut;
    if (requiredFanout != null) {
      if (candidateFanout == null) {
        blockers.push(`Distribution output capacity unverified: needs ${requiredFanout}`);
      } else if (candidateFanout < requiredFanout) {
        blockers.push(`Insufficient distribution outputs: needs ${requiredFanout}, candidate has ${candidateFanout}`);
      }
    }
  }

  return blockers;
}

export async function runSpecShowdown(brand: string, sku: string): Promise<ShowdownResult> {
  const entry = findCompetitorCatalogEntry(brand, sku);
  if (!entry) {
    return {
      coverage: "missing",
      brand,
      sku,
      reason:
        "This competitor SKU is not in the verified catalogue. No match will be guessed — add datasheet evidence to enable a verified comparison.",
    };
  }

  const competitor = normalizeCompetitor(entry);
  // The broad catalogue category "Control" also covers touch panels, sensors,
  // keypads and inline EDID controllers. Only governed controller categories
  // (control processor / AVoIP controller) may compare against a system
  // controller; the rest stay in the runtime eligibility lane.
  const unscopedGenericControl =
    competitor.specClass === "CONTROL" &&
    competitor.controlCategoryScope === "generic";
  const [wsIndex, mediaIndex] = await Promise.all([loadWyrestormIndex(), loadWyrestormMediaIndex()]);

  const matches: ShowdownMatch[] = [];
  const rejected: Array<{ sku: string; name: string; blockers: string[] }> = [];
  // A promoted matrix multiviewer with video-wall processing uses the same
  // matrix-fit ranking as the Compare page, so a right-sized candidate leads.
  const matrixFit = promotedMatrixMultiviewerFit(entry);
  const matrixFitBySku = new Map<string, number>();

  for (const wsEntry of wsIndex) {
    if (!wsIsSellable(wsEntry)) continue;
    let ws = normalizeWyrestorm(wsEntry);
    if (ws.specClass === "UNKNOWN") continue;
    if (unscopedGenericControl && ws.specClass === "CONTROL") continue;

    let verdicts: FieldVerdict[] | undefined;
    if (ws.operatingModes?.length) {
      const resolved = resolveCandidateForCompetitor(
        competitor,
        ws,
        (candidate) => detectBlockers(competitor, candidate).length === 0,
      );
      ws = resolved.sheet;
      verdicts = resolved.verdicts;
    }

    const blockers = detectBlockers(competitor, ws);
    if (blockers.length > 0) {
      // Only surface rejects that were at least in the right technology class.
      if (classesCompatible(competitor.specClass, ws.specClass)) {
        rejected.push({ sku: ws.sku, name: ws.name, blockers });
      }
      continue;
    }

    ws.imageUrl = mediaIndex.get(key(ws.sku));
    if (matrixFit) matrixFitBySku.set(ws.sku, matrixFit(wsEntry, ws));

    verdicts ??= buildFieldVerdicts(competitor, ws);
    const summary = summariseVerdicts(verdicts);

    // A sparse audio-only candidate must still enter the ranking for an
    // audio-only competitor; the sort guarantee below keeps it ahead of video
    // candidates even when it has fewer than three comparable fields. A
    // zero-field candidate stays at rating 0 instead of being dropped.
    const sparseAudioOnlyCandidate = Boolean(competitor.audioOnly) && Boolean(ws.audioOnly);
    if (summary.comparable.length < 3 && !sparseAudioOnlyCandidate) continue; // not enough verified evidence to claim anything

    const transportVerdict = verdicts.find((verdict) => verdict.field === "transport");
    const roleNote = rolesCompatible(competitor.role, ws.role).note;
    const fullyVerifiedEquivalent =
      summary.gapFields === 0
      && summary.unverified.length === 0
      && transportVerdict?.verdict !== "similar"
      && ws.verificationStatus === "verified"
      && !roleNote;
    // A camera HDMI/SDI interface difference stays a closest technical match
    // with the interface recorded as a gap; other transport gaps remain
    // architecture alternatives.
    const cameraInterfaceGap = isCameraInterfaceDifference(competitor, ws);
    const decision: ShowdownDecision =
      transportVerdict?.verdict === "gap" && !cameraInterfaceGap
        ? "architecture-alternative"
        : fullyVerifiedEquivalent
          ? "confirmed-equivalent"
          : "closest-technical-match";

    const advantages = summary.exceeded.map(
      (verdict) => `${verdict.label}: ${verdict.wyrestormValue} vs ${verdict.competitorValue}${verdict.note ? ` — ${verdict.note}` : ""}`,
    );
    const cautions = [
      ...summary.gaps.map((verdict) => `${verdict.label}: ${verdict.wyrestormValue} vs competitor ${verdict.competitorValue}`),
      ...summary.similar.map((verdict) => verdict.note || `${verdict.label}: similar technology — confirm compatibility before quoting`),
      ...(roleNote ? [roleNote] : []),
      ...(summary.unverified.length > 0 ? [`${summary.unverified.length} comparison field${summary.unverified.length === 1 ? " is" : "s are"} not verified.`] : []),
      ...(ws.verificationStatus !== "verified" ? ["WyreStorm candidate profile is not yet fully verified."] : []),
    ];

    matches.push({
      sheet: ws,
      decision,
      verdicts,
      comparableFields: summary.comparableFields,
      matchedFields: summary.matchedFields,
      exceededFields: summary.exceeded.length,
      gapFields: summary.gapFields,
      rating: summary.rating,
      advantages,
      cautions,
      provenance: verdicts.reduce<FieldProvenance>(
        (weakest, verdict) => weakestFieldProvenance(weakest, verdict.provenance),
        "verified",
      ),
    });
  }

  matches.sort((a, b) => {
    // An audio-only extender carries no video, so a video-only candidate cannot
    // outrank an audio-only extension even when its rating is higher. Keep the
    // video candidates as lower alternatives, but let audio-only products lead.
    if (competitor.audioOnly) {
      const audioOnlyRank = (match: ShowdownMatch): number => (match.sheet.audioOnly ? 0 : 1);
      if (audioOnlyRank(a) !== audioOnlyRank(b)) return audioOnlyRank(a) - audioOnlyRank(b);
    }

    const decisionOrder: Record<ShowdownDecision, number> = {
      "confirmed-equivalent": 0,
      "closest-technical-match": 1,
      "architecture-alternative": 2,
    };
    if (competitor.specClass === "CAMERA") {
      const resolutionDistance = (match: ShowdownMatch): number => {
        if (competitor.resolutionRank <= 0) return 0;
        if (match.sheet.resolutionRank <= 0) return 10000;
        if (match.sheet.resolutionRank < competitor.resolutionRank) {
          return 5000 + competitor.resolutionRank - match.sheet.resolutionRank;
        }
        return match.sheet.resolutionRank - competitor.resolutionRank;
      };
      const resolutionDelta = resolutionDistance(a) - resolutionDistance(b);
      if (resolutionDelta !== 0) return resolutionDelta;
      const wantsNdi = /\bndi\b/i.test(`${competitor.name} ${competitor.summary}`);
      const isNdiSheet = (sheet: SpecSheet): boolean => /\bndi\b/i.test(`${sheet.name} ${sheet.sku} ${sheet.summary}`);
      const aNdi = isNdiSheet(a.sheet);
      const bNdi = isNdiSheet(b.sheet);
      if (aNdi !== bNdi) return wantsNdi ? (aNdi ? -1 : 1) : (aNdi ? 1 : -1);
    }
    if (competitor.specClass === "DISTRIBUTION") {
      if (a.gapFields !== b.gapFields) return a.gapFields - b.gapFields;

      const fanout = (sheet: SpecSheet): number | null =>
        sheet.mirroredOut ?? sheet.physicalOut ?? sheet.hdmiOut;
      const fanoutDistance = (match: ShowdownMatch): number => {
        const required = fanout(competitor);
        const offered = fanout(match.sheet);
        if (required == null) return 0;
        if (offered == null || offered < required) return Number.MAX_SAFE_INTEGER;
        return offered - required;
      };
      const fanoutDelta = fanoutDistance(a) - fanoutDistance(b);
      if (fanoutDelta !== 0) return fanoutDelta;

      const resolutionDistance = (match: ShowdownMatch): number => {
        if (competitor.resolutionRank <= 0) return 0;
        if (match.sheet.resolutionRank <= 0) return 10000;
        if (match.sheet.resolutionRank < competitor.resolutionRank) {
          return 5000 + competitor.resolutionRank - match.sheet.resolutionRank;
        }
        return match.sheet.resolutionRank - competitor.resolutionRank;
      };
      const resolutionDelta = resolutionDistance(a) - resolutionDistance(b);
      if (resolutionDelta !== 0) return resolutionDelta;
    }
    if (decisionOrder[a.decision] !== decisionOrder[b.decision]) {
      return decisionOrder[a.decision] - decisionOrder[b.decision];
    }
    if (b.rating !== a.rating) return b.rating - a.rating;
    if (a.gapFields !== b.gapFields) return a.gapFields - b.gapFields;
    // An exact transport match outranks a wider transport that merely exceeds
    // it; otherwise a 10GbE candidate with one more comparable field can lead
    // a 1GbE competitor ahead of the matching 1GbE candidate.
    const transportRank = (match: ShowdownMatch): number => {
      const verdict = match.verdicts.find((entry) => entry.field === "transport")?.verdict;
      return verdict === "match" ? 0 : verdict === "similar" ? 1 : verdict === "exceeds" ? 2 : 3;
    };
    if (transportRank(a) !== transportRank(b)) return transportRank(a) - transportRank(b);
    if (matrixFit) {
      const fitDelta = (matrixFitBySku.get(a.sheet.sku) ?? 0) - (matrixFitBySku.get(b.sheet.sku) ?? 0);
      if (fitDelta !== 0) return fitDelta;
    }
    if (a.comparableFields !== b.comparableFields) return b.comparableFields - a.comparableFields;
    const linePreference = essentialsLineTiebreak(a.sheet.sku) - essentialsLineTiebreak(b.sheet.sku);
    return linePreference;
  });

  return {
    coverage: "found",
    competitor,
    matches: matches.slice(0, 3),
    rejected: rejected.slice(0, 6),
    verified: matches.some((match) => match.decision === "confirmed-equivalent"),
  };
}
