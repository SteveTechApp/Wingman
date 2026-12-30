import { getWyrestormCapabilityProfile } from "../wingman2/lib/wyrestormCapabilityProfiles";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { PRODUCT_STORIES } from "../wingman2/data/productStories";
import { matchesPositiveTerm } from "../../tools/lib/product-fact-terms.mjs";
import {
  RETIRED_LIFECYCLE_STATUSES,
  loadLifecycleRows,
  resolveSkuStatus,
} from "../../tools/lib/sku-lifecycle.mjs";
import {
  extractNetworkPortClaims,
  extractNetworkSpeedClaims,
  extractNonPoePortCounts,
  extractPoeBudgetClaims,
  extractPoePortCounts,
  extractPoeStandards,
  extractPsuWatts,
  extractSfpPlusPortCounts,
  governedFactsFromProfile,
  hasZeroSfpPlusClaim,
  isSwitchProfile,
  poeClaimState,
  speedSwitchLabelClaim,
} from "../../tools/lib/governed-product-facts.mjs";
import { resolutionFamily } from "../../tools/review-governed-profile-drift.mjs";

/**
 * Product fact consistency gate.
 *
 * The governed technical profile is the source of truth for spec-critical
 * facts. The canonical store, source enrichment, public summary/detail records
 * and sales stories are copies of those facts for different surfaces. This
 * gate fails when a surface contradicts an explicit governed fact (or another
 * surface) so a rep cannot read "non-PoE" in one place and "PoE" in another.
 *
 * Only facts a surface explicitly states are compared. Missing profile data is
 * not a contradiction - it is a coverage gap owned by the technical-data gate.
 */

type JsonRecord = Record<string, any>;

const repoRoot = process.cwd();
const lifecycleRowsBySku = loadLifecycleRows(repoRoot);

function readJson(relativePath: string): JsonRecord {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, relativePath), "utf8")) as JsonRecord;
}

const governedProfiles = (readJson("data/governance/wyrestorm-technical-profiles.json").profiles ?? []) as JsonRecord[];
const canonicalProducts = (readJson("data/wingman-canonical-product-store.json").products ?? []) as JsonRecord[];
const canonicalEnrichment = readJson("data-sources/wyrestorm/enrichment.json") as unknown as JsonRecord[];
const summaryProducts = (readJson("public/product-intelligence-summary.json").products ?? []) as JsonRecord[];
const detailManifest = (readJson("public/product-intelligence-details.json").products ?? {}) as Record<string, JsonRecord>;

const upper = (value: unknown) => String(value ?? "").trim().toUpperCase();
const text = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const record = (value: unknown): JsonRecord =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(text).filter(Boolean) : text(value) ? [text(value)] : [];

function uniqueTexts(values: string[]): string[] {
  return Array.from(new Set(values.map(text).filter(Boolean)));
}

function indexBySku(items: JsonRecord[]): Map<string, JsonRecord> {
  return new Map(items.map((item) => [upper(item.sku), item]));
}

function normaliseDescription(value: unknown): string {
  return text(value)
    .replace(/&#x2122;|&#8482;|&trade;/gi, "tm")
    .replace(/&amp;/gi, "&")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
}

function normalisedList(value: unknown): string[] {
  return list(value).map((item) => item.toLowerCase());
}

function sameList(left: unknown, right: unknown): boolean {
  return JSON.stringify(normalisedList(left)) === JSON.stringify(normalisedList(right));
}

const POE_TERMS = ["poe", "poh", "poc", "power over ethernet", "power over hdbaset"] as const;
const POE_MENTION = /\b(?:poe\+?|poh\+?|poc)\b|power over (?:ethernet|hdbaset)/i;

function claimsPoe(value: unknown): boolean {
  const valueText = text(value);
  if (!valueText) return false;
  return POE_TERMS.some((term) => matchesPositiveTerm(valueText, term, { relatedTerms: POE_TERMS }));
}

type ProfilePoeState = "positive" | "negative" | "unknown" | "ambiguous" | "ambiguous-unflagged";

type ProfilePoeResult = {
  state: ProfilePoeState;
  evidence: string[];
};

function profilePoeState(profile: JsonRecord): ProfilePoeResult {
  const specs = record(profile.specs);
  const features = record(profile.features);
  const booleans = ["poe", "poh", "poc"].flatMap((key) =>
    [specs[key], features[key]].filter((value): value is boolean => typeof value === "boolean"),
  );
  const hasTrue = booleans.includes(true);
  const hasFalse = booleans.includes(false);
  const textLines = uniqueTexts([
    ...list(profile.power),
    ...list(profile.network),
    ...(Array.isArray(profile.ports)
      ? profile.ports.flatMap((port: JsonRecord) => [port?.connector, port?.detail, port?.evidence, port?.category])
      : []),
  ].map((value) => text(value)));
  const textPositive = textLines.some(claimsPoe);
  const textMentions = textLines.some((line) => POE_MENTION.test(line));
  const evidence = [
    ...booleans.map((value) => `profile boolean poe=${value}`),
    ...textLines.filter((line) => POE_MENTION.test(line)).map((line) => `profile text: ${line}`),
  ];

  if (hasTrue) return { state: "positive", evidence };
  if (hasFalse) {
    if (!textPositive) return { state: "negative", evidence };
    const reviewNotes = [...list(profile.checks), ...list(profile.warnings)].join(" ");
    return {
      state: POE_MENTION.test(reviewNotes) ? "ambiguous" : "ambiguous-unflagged",
      evidence,
    };
  }
  if (textPositive) return { state: "positive", evidence };
  if (textMentions) return { state: "negative", evidence };
  return { state: "unknown", evidence: [] };
}

type SurfacePoeSignals = {
  positive: boolean;
  technical: string[];
  tags: string[];
  descriptions: string[];
};

function poeSignalsFromTechnicalProfile(technicalProfileValue: unknown): string[] {
  const technicalProfile = record(technicalProfileValue);
  const signals: string[] = [];
  const power = record(technicalProfile.power);
  for (const key of ["poe", "poh", "poc"]) {
    if (power[key] === true) signals.push(`technicalProfile.power.${key}=true`);
  }
  for (const value of list(power.evidence)) {
    if (claimsPoe(value)) signals.push(`technicalProfile.power.evidence: ${value}`);
  }
  for (const value of list(record(technicalProfile.network).powerOverNetwork)) {
    if (claimsPoe(value)) signals.push(`technicalProfile.network.powerOverNetwork: ${value}`);
  }
  for (const feature of Array.isArray(technicalProfile.features) ? technicalProfile.features : []) {
    const label = text(typeof feature === "string" ? feature : feature?.label ?? feature?.name);
    if (claimsPoe(label)) signals.push(`technicalProfile.features: ${label}`);
  }
  for (const value of list(record(technicalProfile.featureGroups).Power)) {
    if (claimsPoe(value)) signals.push(`technicalProfile.featureGroups.Power: ${value}`);
  }
  for (const value of list(record(technicalProfile.evidence).technicalLines)) {
    if (claimsPoe(value)) signals.push(`technicalProfile.evidence.technicalLines: ${value}`);
  }
  for (const port of Array.isArray(technicalProfile.io?.ports) ? technicalProfile.io.ports : []) {
    for (const field of ["connector", "detail", "evidence"]) {
      const value = text(record(port)?.[field]);
      if (value && claimsPoe(value)) signals.push(`technicalProfile.port.${field}: ${value}`);
    }
  }
  return uniqueTexts(signals);
}

function surfacePoeSignals(entry: JsonRecord, includeTechnicalProfile = true): SurfacePoeSignals {
  const technical = includeTechnicalProfile
    ? poeSignalsFromTechnicalProfile(entry.technicalProfile)
    : [];
  const tags = uniqueTexts([
    ...list(entry.features),
    ...list(entry.featureTags),
    ...list(entry.tags),
    ...list(entry.capabilities),
    ...list(entry.searchTerms),
  ].filter((value) => claimsPoe(value)));
  const descriptions = uniqueTexts([
    entry.name || entry.title ? text(`${entry.name ?? ""} ${entry.title ?? ""}`) : "",
    text(entry.description),
    text(entry.summary),
  ].filter((value, index, values) => value && values.indexOf(value) === index && claimsPoe(value)));
  return {
    positive: technical.length > 0 || tags.length > 0 || descriptions.length > 0,
    technical,
    tags,
    descriptions,
  };
}

function isRangeFamilySummary(entry: JsonRecord | undefined): boolean {
  return list(entry?.tags).some((tag) => tag.toLowerCase() === "range-family-page");
}

function isFalseNegationValue(value: string): boolean {
  if (!value || poeClaimState(value) !== "negative") return false;
  if (/\bnon[-\s]?PoE\s+ports?\b/i.test(value)) return false;
  if (/^\s*(?:non[-\s]?poe|no\s+poe|without\s+poe|not\s+poe|poe[-\s]?free|poe\s*(?:support)?\s*[:=]\s*no)\b/i.test(value)) return true;
  if (/\b(?:does\s+not\s+(?:support|provide|deliver)|has\s+no|without)\s+poe\b/i.test(value)) return true;
  if (/\b(?:switch|product|unit|device|model|sku)\b[^.;]{0,40}\b(?:does\s+not\s+(?:support|provide|deliver)|has\s+no|is\s+not)\b[^.;]{0,30}\bpoe\b/i.test(value)) return true;
  if (/\bpoe(?:\s+support)?\s*(?:is\s+)?(?:no|not\s+supported|unavailable|absent)\b/i.test(value)) return true;
  return false;
}

function classificationValues(entry: JsonRecord): string[] {
  const classification = record(entry.productClassification);
  return [
    ...list(entry.classificationPath),
    ...list(entry.subClassifications),
    ...list(entry.productSubType),
    ...list(classification.classificationPath),
    ...list(classification.subClassifications),
    ...list(classification.productSubType),
  ];
}

function surfaceFalseNegationSignals(entry: JsonRecord): string[] {
  const tagValues = [
    ...list(entry.features),
    ...list(entry.featureTags),
    ...list(entry.tags),
    ...list(entry.capabilities),
    ...list(entry.searchTerms),
    ...classificationValues(entry),
  ];
  const technical = record(entry.technicalProfile);
  const technicalTags = [
    ...(Array.isArray(technical.features)
      ? technical.features.map((feature: JsonRecord) => text(typeof feature === "string" ? feature : feature?.label ?? feature?.name))
      : []),
    ...Object.values(record(technical.featureGroups)).flatMap((value) => list(value)),
    ...list(record(technical.power).evidence),
    ...list(record(technical.network).powerOverNetwork),
    ...list(record(technical.evidence).technicalLines),
  ];
  const descriptions = [entry.name, entry.title, entry.description, entry.summary].map(text);
  return uniqueTexts([...tagValues, ...technicalTags, ...descriptions].filter((value) => isFalseNegationValue(value)));
}

type Violation = {
  sku: string;
  surface: string;
  expected: string;
  actual: string;
};

function formatViolations(violations: Violation[]): string {
  return violations
    .map((violation) => `${violation.sku} [${violation.surface}] expected ${violation.expected}; found ${violation.actual}`)
    .join("\n");
}

const canonicalBySku = indexBySku(canonicalProducts);
const enrichmentBySku = indexBySku(canonicalEnrichment);
const summaryBySku = indexBySku(summaryProducts);

function poeViolationsFor(
  profiles: JsonRecord[],
  canonical: Map<string, JsonRecord>,
  enrichment: Map<string, JsonRecord>,
  summary: Map<string, JsonRecord>,
): Violation[] {
  const violations: Violation[] = [];
  for (const profile of profiles) {
    const sku = upper(profile.sku);
    if (!sku) continue;
    const state = profilePoeState(profile);
    if (state.state === "unknown" || state.state === "ambiguous") continue;
    if (state.state === "ambiguous-unflagged") {
      violations.push({
        sku,
        surface: "governed profile",
        expected: "PoE boolean and profile text agree, or the profile records a PoE review check",
        actual: `profile says no PoE in its booleans but claims PoE in ${state.evidence.join("; ")}`,
      });
      continue;
    }
    const expected = state.state;
    const canonicalEntry = canonical.get(sku);
    const enrichmentEntry = enrichment.get(sku);
    const summaryEntry = summary.get(sku);
    const summaryIsRange = isRangeFamilySummary(summaryEntry);

    const surfaces: Array<{ name: string; entry?: JsonRecord; includeTechnical: boolean }> = [
      { name: "canonical store", entry: canonicalEntry, includeTechnical: true },
      { name: "source enrichment", entry: enrichmentEntry, includeTechnical: true },
      ...(summaryIsRange ? [] : [{ name: "public summary", entry: summaryEntry, includeTechnical: false }]),
    ];
    for (const surface of surfaces) {
      if (!surface.entry) continue;
      const signals = surfacePoeSignals(surface.entry, surface.includeTechnical);
      if (expected === "positive" && !signals.positive) {
        violations.push({
          sku,
          surface: surface.name,
          expected: "a positive PoE/PoH/PoC claim",
          actual: "no positive PoE signal",
        });
      }
      if (expected === "positive") {
        const negated = surfaceFalseNegationSignals(surface.entry);
        if (negated.length > 0) {
          violations.push({
            sku,
            surface: surface.name,
            expected: "no false negation tag or claim on a PoE product",
            actual: negated.slice(0, 4).join("; "),
          });
        }
      }
      if (expected === "negative" && signals.positive) {
        violations.push({
          sku,
          surface: surface.name,
          expected: "no positive PoE/PoH/PoC claim",
          actual: [
            ...signals.technical,
            ...signals.tags,
            ...signals.descriptions,
          ].slice(0, 4).join("; ") || "positive PoE signal",
        });
      }
    }

    // A profile state must survive the public summary as well, except on a
    // range/family page where spec claims are deliberately stripped.
    if (!summaryIsRange && canonicalEntry && summaryEntry) {
      const canonicalSignals = surfacePoeSignals(canonicalEntry);
      const summarySignals = surfacePoeSignals(summaryEntry, false);
      if (canonicalSignals.positive !== summarySignals.positive) {
        violations.push({
          sku,
          surface: "public summary",
          expected: `same PoE state as canonical store (${canonicalSignals.positive ? "positive" : "not positive"})`,
          actual: summarySignals.positive
            ? [...summarySignals.tags, ...summarySignals.descriptions].slice(0, 3).join("; ")
            : "no positive PoE signal",
        });
      }
    }
  }

  // Canonical technical profile vs canonical top-level feature/description
  // claims. This catches an internal contradiction even where the governed
  // profile has no PoE statement of its own.
  for (const entry of canonical.values()) {
    const sku = upper(entry.sku);
    if (!sku) continue;
    if (isRangeFamilySummary(summary.get(sku))) continue;
    const technical = poeSignalsFromTechnicalProfile(entry.technicalProfile);
    const topLevel = surfacePoeSignals({ ...entry, technicalProfile: undefined }, false);
    if (topLevel.positive !== (technical.length > 0)) {
      violations.push({
        sku,
        surface: "canonical store",
        expected: technical.length > 0
          ? "top-level tags/description agree with technicalProfile PoE facts"
          : "no top-level PoE tag when technicalProfile has no PoE evidence",
        actual: topLevel.positive
          ? [...topLevel.tags, ...topLevel.descriptions].slice(0, 3).join("; ")
          : "top-level feature/description PoE claim missing",
      });
    }
  }
  return violations;
}

type ProfileUsbState = "positive" | "negative" | "unknown";

function profileUsbState(profile: JsonRecord): ProfileUsbState {
  const ports = (Array.isArray(profile.ports) ? profile.ports : []).filter((port: JsonRecord) => {
    const connector = `${port?.connector ?? ""} ${port?.detail ?? ""}`;
    return text(port?.category).toLowerCase() === "usb" || /\busb\b|usb[\s-]?[abc]\b/i.test(connector);
  });
  const specs = record(profile.specs);
  const features = record(profile.features);
  const usbCounts = ["usbHostPorts", "usbDevicePorts", "usbTotalPorts"]
    .map((key) => Number(specs[key]))
    .filter((value) => Number.isFinite(value));
  if (ports.length > 0 || list(profile.usb).length > 0 || usbCounts.some((value) => value > 0) || features.usb === true) {
    return "positive";
  }
  if (features.usb === false || (usbCounts.length > 0 && usbCounts.every((value) => value === 0))) {
    return "negative";
  }
  return "unknown";
}

function pickTechnicalFacts(technicalProfileValue: unknown) {
  const technicalProfile = record(technicalProfileValue);
  const power = record(technicalProfile.power);
  const network = record(technicalProfile.network);
  const usb = record(technicalProfile.usb);
  const video = record(technicalProfile.video);
  return {
    poe: power.poe,
    poh: power.poh,
    poc: power.poc,
    powerDelivery: power.powerDelivery,
    powerOverNetwork: list(network.powerOverNetwork),
    usbPresent: usb.present,
    usbVersions: list(usb.versions),
    videoMaximum: video.maximum ?? null,
    maxResolutions: list(video.maxResolutions),
    distance: list(video.distance),
    ioPorts: Array.isArray(technicalProfile.io?.ports) ? technicalProfile.io.ports : [],
  };
}

function technicalFactDifferences(left: unknown, right: unknown): string[] {
  const leftFacts = pickTechnicalFacts(left);
  const rightFacts = pickTechnicalFacts(right);
  return (Object.keys(leftFacts) as Array<keyof typeof leftFacts>)
    .filter((key) => JSON.stringify(leftFacts[key]) !== JSON.stringify(rightFacts[key]));
}

function metricDistances(values: unknown): number[] {
  const distances = new Set<number>();
  for (const value of list(values)) {
    const pattern = /(\d+(?:\.\d+)?)\s*m\b/gi;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(value))) {
      const metres = Number(match[1]);
      if (Number.isFinite(metres) && metres > 0) distances.add(metres);
    }
  }
  return Array.from(distances).sort((left, right) => left - right);
}

const detailBySku = new Map<string, JsonRecord>();
const detailManifestEntries = Object.entries(detailManifest).map(([key, entry]) => ({
  key: upper(key),
  sku: upper(entry.sku),
  entry,
}));
for (const product of canonicalProducts) {
  const sku = upper(product.sku);
  const manifestEntry = detailManifestEntries.find((item) => item.sku === sku || (!item.sku && item.key === sku.replace(/[^A-Z0-9]/g, "")));
  if (!manifestEntry) continue;
  const relativePath = `public/${text(manifestEntry.entry.path).replace(/^\/+/, "")}`;
  detailBySku.set(sku, readJson(relativePath));
}

const rangeFamilySkus = new Set(
  summaryProducts.filter((entry) => isRangeFamilySummary(entry)).map((entry) => upper(entry.sku)),
);

function usbAndResolvedIoViolations(): Violation[] {
  const violations: Violation[] = [];
  const allowedPortDirections = new Set(["input", "output", "bidirectional", "service", "unspecified"]);

  for (const profile of governedProfiles) {
    const sku = upper(profile.sku);
    if (!sku) continue;

    for (const port of Array.isArray(profile.ports) ? profile.ports : []) {
      const direction = text(port?.direction);
      const count = port?.count === undefined ? 1 : Number(port.count);
      if (!allowedPortDirections.has(direction)) {
        violations.push({ sku, surface: "governed profile ports", expected: "input|output|bidirectional|service|unspecified direction", actual: `direction=${direction || "missing"}` });
      }
      if (!Number.isInteger(count) || count <= 0) {
        violations.push({ sku, surface: "governed profile ports", expected: "positive integer port count", actual: `count=${String(port?.count)}` });
      }
      if (!text(port?.category)) {
        violations.push({ sku, surface: "governed profile ports", expected: "port category", actual: "missing" });
      }
      if (!text(port?.connector)) {
        violations.push({ sku, surface: "governed profile ports", expected: "port connector", actual: "missing" });
      }
    }

    const usbState = profileUsbState(profile);
    if (usbState !== "unknown") {
      const expected = usbState === "positive";
      const surfaces: Array<{ name: string; entry?: JsonRecord }> = [
        { name: "canonical store", entry: canonicalBySku.get(sku) },
        { name: "source enrichment", entry: enrichmentBySku.get(sku) },
        ...(rangeFamilySkus.has(sku) ? [] : [{ name: "public detail", entry: detailBySku.get(sku) }]),
      ];
      for (const surface of surfaces) {
        if (!surface.entry) continue;
        const technicalProfile = record(surface.entry.technicalProfile);
        const actual = Boolean(record(technicalProfile.usb).present);
        if (actual !== expected) {
          violations.push({
            sku,
            surface: surface.name,
            expected: `technicalProfile.usb.present=${expected}`,
            actual: String(actual),
          });
        }
      }
    }

    const canonicalEntryForTopology = canonicalBySku.get(sku);
    const mirroredTopology = text(profile.productClass) === "DISTRIBUTION"
      || text(canonicalEntryForTopology?.outputBehaviour) === "mirrored"
      || text(canonicalEntryForTopology?.topologyType) === "one-to-many-mirrored";

    for (const key of ["inputCount", "outputCount"] as const) {
      const governedCount = Number(profile[key]);
      const routedKey = key === "inputCount" ? "routedInputCount" : "routedOutputCount";
      const specCount = Number(record(profile.specs)[routedKey]);
      if (!mirroredTopology && Number.isFinite(specCount) && governedCount > 0 && specCount !== governedCount) {
        violations.push({
          sku,
          surface: "governed profile",
          expected: `${key}=${governedCount}`,
          actual: `specs.${routedKey}=${specCount}`,
        });
      }
      if (mirroredTopology) {
        // Splitters report physical input/output counts on the profile while
        // the catalogue stores zero independently routed outputs by design
        // (the outputs are mirrored). The ignored-fan-out semantics are owned
        // by the matrix/splitter gates, not this fact comparison.
        continue;
      }
      for (const [surfaceName, entry] of [
        ["canonical store", canonicalBySku.get(sku)],
        ["public summary", summaryBySku.get(sku)],
      ] as const) {
        if (!entry) continue;
        const value = entry[routedKey];
        if (typeof value === "number" && Number.isFinite(value) && value !== governedCount && governedCount > 0) {
          violations.push({
            sku,
            surface: surfaceName,
            expected: `${routedKey}=${governedCount} from governed profile`,
            actual: String(value),
          });
        }
      }
    }

    if (Number(profile.inputCount) > 0 || Number(profile.outputCount) > 0) {
      const canonicalEntry = canonicalBySku.get(sku);
      const summaryEntry = summaryBySku.get(sku);
      for (const routedKey of ["routedInputCount", "routedOutputCount"] as const) {
        const canonicalValue = canonicalEntry?.[routedKey];
        const summaryValue = summaryEntry?.[routedKey];
        if (canonicalValue !== summaryValue) {
          violations.push({
            sku,
            surface: "public summary",
            expected: `${routedKey}=${String(canonicalValue)} from canonical store`,
            actual: String(summaryValue),
          });
        }
      }
    }

    const canonicalEntryForReach = canonicalBySku.get(sku);
    const profileDistances = metricDistances(profile.video);
    const storeDistances = metricDistances(list(record(record(canonicalEntryForReach?.technicalProfile).video).distance));
    if (profileDistances.length > 0 && storeDistances.length > 0) {
      const shared = profileDistances.filter((value) => storeDistances.includes(value));
      if (shared.length === 0) {
        violations.push({
          sku,
          surface: "canonical store reach",
          expected: `at least one governed reach value (${profileDistances.join("m, ")}m)`,
          actual: `technicalProfile.video.distance = ${storeDistances.join("m, ")}m`,
        });
      }
    }

    const governedResolution = text(profile.maxResolution);
    if (
      governedResolution &&
      !/not yet confirmed|must be confirmed|verify datasheet|to be confirmed|confirm source count|requires verification|not available/i.test(governedResolution)
    ) {
      const governedFamily = resolutionFamily(governedResolution);
      const canonicalEntry = canonicalBySku.get(sku);
      const video = record(record(canonicalEntry?.technicalProfile).video);
      const snippets = [video.maximum, ...list(video.maxResolutions)].map(text).filter(Boolean);
      if (governedFamily && snippets.length > 0) {
        const storeFamilies = Array.from(
          new Set(snippets.map((snippet) => resolutionFamily(snippet)).filter(Boolean) as string[]),
        );
        if (storeFamilies.length > 0 && !storeFamilies.includes(governedFamily)) {
          const overlap =
            (/^4K60/.test(governedFamily) && storeFamilies.some((family) => /^4K60|^5K/.test(family))) ||
            (/^5K/.test(governedFamily) && storeFamilies.some((family) => /^4K60|^5K/.test(family))) ||
            // A generic 4K / 1080p governed claim is satisfied by any more
            // specific store evidence at that resolution (4K60, 1080p60).
            (governedFamily === "4K" && storeFamilies.some((family) => /^4K/.test(family))) ||
            (governedFamily === "1080p" && storeFamilies.some((family) => /^1080p/.test(family)));
          if (!overlap) {
            violations.push({
              sku,
              surface: "canonical store",
              expected: `resolution family ${governedFamily} from governed profile`,
              actual: `store evidence ${storeFamilies.join("/")}`,
            });
          }
        }
      }
    }
  }
  return violations;
}

function surfaceSyncViolations(): Violation[] {
  const violations: Violation[] = [];
  const canonicalSkus = new Set(canonicalProducts.map((entry) => upper(entry.sku)));
  const summarySkus = new Set(summaryProducts.map((entry) => upper(entry.sku)));
  const enrichmentSkus = new Set(canonicalEnrichment.map((entry) => upper(entry.sku)));
  const detailSkus = new Set(detailBySku.keys());

  for (const sku of canonicalSkus) {
    if (!summarySkus.has(sku)) violations.push({ sku, surface: "public summary", expected: "entry present", actual: "missing" });
    if (!enrichmentSkus.has(sku)) violations.push({ sku, surface: "source enrichment", expected: "entry present", actual: "missing" });
    if (!detailSkus.has(sku)) violations.push({ sku, surface: "public detail", expected: "entry present", actual: "missing" });
  }
  for (const sku of summarySkus) {
    if (!canonicalSkus.has(sku)) violations.push({ sku, surface: "canonical store", expected: "entry present", actual: "missing for public summary SKU" });
  }
  for (const sku of enrichmentSkus) {
    if (!canonicalSkus.has(sku)) violations.push({ sku, surface: "canonical store", expected: "entry present", actual: "missing for enrichment SKU" });
  }

  for (const canonicalEntry of canonicalProducts) {
    const sku = upper(canonicalEntry.sku);
    if (!sku) continue;
    const summaryEntry = summaryBySku.get(sku);
    const enrichmentEntry = enrichmentBySku.get(sku);
    const detailEntry = detailBySku.get(sku);
    if (summaryEntry) {
      if (text(canonicalEntry.name) !== text(summaryEntry.name)) {
        violations.push({ sku, surface: "public summary", expected: `name "${text(canonicalEntry.name)}"`, actual: `"${text(summaryEntry.name)}"` });
      }
      if (normaliseDescription(canonicalEntry.description) !== normaliseDescription(summaryEntry.description)) {
        violations.push({ sku, surface: "public summary", expected: "description matches canonical store", actual: "description differs" });
      }
      if (text(canonicalEntry.lifecycleStatus) !== text(summaryEntry.lifecycleStatus)) {
        violations.push({ sku, surface: "public summary", expected: `lifecycleStatus=${text(canonicalEntry.lifecycleStatus)}`, actual: `lifecycleStatus=${text(summaryEntry.lifecycleStatus)}` });
      }
      if (Boolean(canonicalEntry.doNotSpec) !== Boolean(summaryEntry.doNotSpec)) {
        violations.push({ sku, surface: "public summary", expected: `doNotSpec=${Boolean(canonicalEntry.doNotSpec)}`, actual: `doNotSpec=${Boolean(summaryEntry.doNotSpec)}` });
      }
      if (!isRangeFamilySummary(summaryEntry) && !sameList(canonicalEntry.features, summaryEntry.features)) {
        violations.push({ sku, surface: "public summary", expected: "features match canonical store", actual: `summary features: ${list(summaryEntry.features).slice(0, 5).join(", ") || "empty"}` });
      }
      if (!isRangeFamilySummary(summaryEntry)) {
        const canonicalPoe = surfacePoeSignals(canonicalEntry);
        const summaryPoe = surfacePoeSignals(summaryEntry, false);
        if (canonicalPoe.positive !== summaryPoe.positive) {
          violations.push({
            sku,
            surface: "public summary",
            expected: `PoE state matches canonical (${canonicalPoe.positive ? "positive" : "not positive"})`,
            actual: summaryPoe.positive ? "positive PoE claim" : "no positive PoE claim",
          });
        }
      }
      const summaryUsbPresent = Boolean(record(summaryEntry.technicalEvidence).usb && record(record(summaryEntry.technicalEvidence).usb).present);
      if (summaryUsbPresent && !Boolean(record(record(canonicalEntry.technicalProfile).usb).present)) {
        violations.push({ sku, surface: "public summary", expected: "technicalEvidence.usb.present=false when canonical has no USB", actual: "true" });
      }
      for (const key of ["routedInputCount", "routedOutputCount", "matrixInputs", "matrixOutputs"] as const) {
        if (canonicalEntry[key] !== summaryEntry[key]) {
          violations.push({ sku, surface: "public summary", expected: `${key}=${String(canonicalEntry[key])}`, actual: String(summaryEntry[key]) });
        }
      }
    }
    if (enrichmentEntry) {
      if (normaliseDescription(canonicalEntry.description) !== normaliseDescription(enrichmentEntry.description)) {
        violations.push({ sku, surface: "source enrichment", expected: "description matches canonical store", actual: "description differs" });
      }
      if (!sameList(canonicalEntry.features, enrichmentEntry.features)) {
        violations.push({ sku, surface: "source enrichment", expected: "features match canonical store", actual: "features differ" });
      }
      const enrichmentDifferences = technicalFactDifferences(canonicalEntry.technicalProfile, enrichmentEntry.technicalProfile);
      if (enrichmentDifferences.length > 0) {
        violations.push({ sku, surface: "source enrichment", expected: "technicalProfile key facts match canonical store", actual: `differ: ${enrichmentDifferences.join(", ")}` });
      }
    }
    if (detailEntry && !rangeFamilySkus.has(sku)) {
      const detailDifferences = technicalFactDifferences(canonicalEntry.technicalProfile, detailEntry.technicalProfile);
      if (detailDifferences.length > 0) {
        violations.push({ sku, surface: "public detail", expected: "technicalProfile key facts match canonical store", actual: `differ: ${detailDifferences.join(", ")}` });
      }
    }
  }
  return violations;
}

const STORY_AUTHORITATIVE_FIELDS = [
  "plainEnglishName",
  "productType",
  "category",
  "oneLinePosition",
  "whatItIs",
  "whatItDoes",
  "customerProblem",
  "salesTalkTrack",
  "familyContext",
  "idealApplications",
  "whenToUse",
  "quoteChecks",
  "customerSafeWording",
  "keyFeatures",
  "diagramSource",
  "diagramOutput",
] as const;

const storyBySku = new Map(PRODUCT_STORIES.map((story) => [upper(story.sku), story as unknown as JsonRecord]));

function storyFieldText(story: JsonRecord, field: string): string {
  const value = story[field];
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(" \n ");
  return text(value);
}

function storyAuthoritativeText(story: JsonRecord): string {
  return STORY_AUTHORITATIVE_FIELDS.map((field) => storyFieldText(story, field)).filter(Boolean).join(" \n ");
}

function storyFactViolations(): Violation[] {
  const violations: Violation[] = [];

  // Every explicit negative PoE profile that is still sellable must have a
  // story that never claims positive PoE in a customer-facing field. Retired
  // SKUs must not carry a governed story, so they are skipped here.
  for (const profile of governedProfiles) {
    const sku = upper(profile.sku);
    if (!sku) continue;
    if (profilePoeState(profile).state !== "negative") continue;
    if (RETIRED_LIFECYCLE_STATUSES.has(resolveSkuStatus(sku, lifecycleRowsBySku))) continue;
    const story = storyBySku.get(sku);
    if (!story) {
      violations.push({ sku, surface: "product story", expected: "story exists for an explicit no-PoE profile", actual: "missing" });
      continue;
    }
    for (const field of STORY_AUTHORITATIVE_FIELDS) {
      const fieldText = storyFieldText(story, field);
      if (claimsPoe(fieldText)) {
        violations.push({
          sku,
          surface: `product story.${field}`,
          expected: "no positive PoE/PoH/PoC claim for a no-PoE product",
          actual: fieldText.slice(0, 180),
        });
      }
    }
  }

  return violations;
}

type GovernedSurfaceBundle = {
  canonical?: JsonRecord;
  enrichment?: JsonRecord;
  summary?: JsonRecord;
  detail?: JsonRecord;
  story?: JsonRecord;
};

function portSignature(port: JsonRecord): string {
  return [
    port?.count === undefined ? 1 : Number(port.count),
    text(port?.connector).toLowerCase(),
    text(port?.direction).toLowerCase(),
    text(port?.category).toLowerCase(),
    text(port?.detail).toLowerCase(),
  ].join("|");
}

function tagSpeedClaim(value: string): string | null {
  const exact = /^(1|10)\s*G(?:bE)?$/i.exec(text(value));
  if (exact) return `${exact[1]}GbE`;
  const direct = speedSwitchLabelClaim(value);
  if (direct) return direct;
  const extracted = extractNetworkSpeedClaims(value);
  if (extracted.includes("1GbE") && extracted.includes("10GbE")) return null;
  return extracted[0] ?? null;
}

function surfaceTags(entry: JsonRecord): string[] {
  const technical = record(entry.technicalProfile);
  return uniqueTexts([
    ...list(entry.features),
    ...list(entry.featureTags),
    ...list(entry.tags),
    ...list(entry.capabilities),
    ...list(entry.searchTerms),
    ...list(entry.keyFeatures),
    ...classificationValues(entry),
    ...(Array.isArray(technical.features)
      ? technical.features.map((feature: JsonRecord) => text(typeof feature === "string" ? feature : feature?.label ?? feature?.name))
      : []),
    ...Object.values(record(technical.featureGroups)).flatMap((value) => list(value)),
  ]);
}

function specsMismatches(specsValue: unknown, facts: ReturnType<typeof governedFactsFromProfile>): string[] {
  const specs = record(specsValue);
  const issues: string[] = [];
  const checks: Array<[string, unknown]> = [];
  if (facts.poe !== null) checks.push(["poe", facts.poe]);
  for (const key of ["poeBudgetWatts", "poePortCount", "nonPoePortCount", "sfpPlusPortCount", "networkPorts", "psuWatts"] as const) {
    if (facts[key] !== null) checks.push([key, facts[key]]);
  }
  if (facts.networkSpeed) checks.push(["networkSpeed", facts.networkSpeed]);
  for (const [key, expected] of checks) {
    if (specs[key] !== expected) {
      issues.push(`specs.${key}=${JSON.stringify(specs[key])} (expected ${JSON.stringify(expected)})`);
    }
  }
  if (facts.poeStandard.length > 0) {
    const actualStandards = list(specs.poeStandard).map((value) => value.toLowerCase());
    if (!actualStandards.length || actualStandards.some((value) => !facts.poeStandard.includes(value))) {
      issues.push(`specs.poeStandard=${JSON.stringify(specs.poeStandard)} (expected ${JSON.stringify(facts.poeStandard)})`);
    }
  }
  return issues;
}

function governedProfileFactViolations(
  profiles: JsonRecord[],
  bundles: Map<string, GovernedSurfaceBundle>,
): Violation[] {
  const violations: Violation[] = [];
  for (const profile of profiles) {
    const sku = upper(profile.sku);
    if (!sku) continue;
    const facts = governedFactsFromProfile(profile);
    if (!isSwitchProfile(profile, facts)) continue;
    const bundle = bundles.get(sku) ?? {};

    if (Array.isArray(profile.ports) && profile.ports.length > 0) {
      const expectedPorts = profile.ports.map((port: JsonRecord) => portSignature(port));
      for (const [surfaceName, entry] of [
        ["canonical store", bundle.canonical],
        ["source enrichment", bundle.enrichment],
        ["public detail", bundle.detail],
      ] as const) {
        if (!entry) continue;
        const actualPorts = Array.isArray(record(entry.technicalProfile).io?.ports)
          ? (record(entry.technicalProfile).io.ports as JsonRecord[])
          : [];
        const actualSignatures = actualPorts.map((port) => portSignature(port));
        if (JSON.stringify(actualSignatures) !== JSON.stringify(expectedPorts)) {
          violations.push({
            sku,
            surface: `${surfaceName} technicalProfile.io.ports`,
            expected: `ports from governed profile (${profile.ports.length} row(s))`,
            actual: `${actualPorts.length} row(s)`,
          });
        }
      }
    }

    const surfaceDefs: Array<{
      name: string;
      kind: "catalogue" | "detail" | "story";
      entry?: JsonRecord;
      checkText: boolean;
      checkTags: boolean;
      checkSpecs: boolean;
      requireFacts: boolean;
      requireSpeedText: boolean;
      requireSpeedTag: boolean;
    }> = [
      { name: "canonical store", kind: "catalogue", entry: bundle.canonical, checkText: true, checkTags: true, checkSpecs: true, requireFacts: true, requireSpeedText: true, requireSpeedTag: true },
      { name: "source enrichment", kind: "catalogue", entry: bundle.enrichment, checkText: true, checkTags: true, checkSpecs: true, requireFacts: true, requireSpeedText: true, requireSpeedTag: true },
      { name: "public summary", kind: "catalogue", entry: isRangeFamilySummary(bundle.summary) ? undefined : bundle.summary, checkText: true, checkTags: true, checkSpecs: false, requireFacts: true, requireSpeedText: true, requireSpeedTag: true },
      { name: "public detail", kind: "detail", entry: bundle.detail, checkText: false, checkTags: true, checkSpecs: true, requireFacts: false, requireSpeedText: false, requireSpeedTag: false },
      { name: "product story", kind: "story", entry: bundle.story, checkText: true, checkTags: true, checkSpecs: false, requireFacts: true, requireSpeedText: true, requireSpeedTag: false },
    ];

    for (const surface of surfaceDefs) {
      const entry = surface.entry;
      if (!entry) continue;
      const isStory = surface.kind === "story";
      const fieldText = isStory ? storyAuthoritativeText(entry) : "";
      const surfaceText = isStory
        ? fieldText
        : [entry.name, entry.title, entry.description, entry.summary].map(text).filter(Boolean).join(" \n ");
      const tags = surfaceTags(entry);

      if (surface.checkText) {
        const budgetClaims = extractPoeBudgetClaims(surfaceText);
        if (facts.poeBudgetWatts !== null) {
          if (facts.poeBudgetWatts > 0) {
            if (budgetClaims.some((value) => value !== facts.poeBudgetWatts)) {
              violations.push({ sku, surface: surface.name, expected: `${facts.poeBudgetWatts}W PoE budget from governed profile`, actual: `budget claim(s) ${budgetClaims.join("W, ")}W` });
            } else if (surface.requireFacts && budgetClaims.length === 0) {
              violations.push({ sku, surface: surface.name, expected: `${facts.poeBudgetWatts}W PoE budget from governed profile`, actual: "budget claim missing" });
            }
          } else if (budgetClaims.length > 0) {
            violations.push({ sku, surface: surface.name, expected: "no PoE budget claim (governed poeBudgetWatts=0)", actual: `budget claim(s) ${budgetClaims.join("W, ")}W` });
          }
        } else if (budgetClaims.length > 0) {
          violations.push({ sku, surface: surface.name, expected: "governed profile poeBudgetWatts to support the PoE budget claim", actual: `budget claim(s) ${budgetClaims.join("W, ")}W` });
        }

        const poePortClaims = extractPoePortCounts(surfaceText);
        if (facts.poePortCount !== null) {
          if (facts.poePortCount > 0) {
            if (poePortClaims.some((value) => value !== facts.poePortCount)) {
              violations.push({ sku, surface: surface.name, expected: `${facts.poePortCount} PoE+ port(s) from governed profile`, actual: `PoE+ port claim(s) ${poePortClaims.join(", ")}` });
            } else if (surface.requireFacts && !poePortClaims.includes(facts.poePortCount)) {
              violations.push({ sku, surface: surface.name, expected: `${facts.poePortCount} PoE+ port(s) from governed profile`, actual: "PoE+ port count claim missing" });
            }
          } else if (poePortClaims.length > 0) {
            violations.push({ sku, surface: surface.name, expected: "no positive PoE+ port count claim on a non-PoE profile", actual: `PoE+ port claim(s) ${poePortClaims.join(", ")}` });
          }
        } else if (poePortClaims.length > 0) {
          violations.push({ sku, surface: surface.name, expected: "governed profile poePortCount to support the PoE+ port claim", actual: `PoE+ port claim(s) ${poePortClaims.join(", ")}` });
        }

        const nonPoeClaims = extractNonPoePortCounts(surfaceText);
        if (facts.nonPoePortCount !== null) {
          if (nonPoeClaims.some((value) => value !== facts.nonPoePortCount)) {
            violations.push({ sku, surface: surface.name, expected: `${facts.nonPoePortCount} non-PoE port(s) from governed profile`, actual: `non-PoE port claim(s) ${nonPoeClaims.join(", ")}` });
          }
        } else if (nonPoeClaims.length > 0) {
          violations.push({ sku, surface: surface.name, expected: "governed profile nonPoePortCount to support the non-PoE port claim", actual: `non-PoE port claim(s) ${nonPoeClaims.join(", ")}` });
        }

        const sfpClaims = extractSfpPlusPortCounts(surfaceText);
        const zeroSfpClaim = hasZeroSfpPlusClaim(surfaceText);
        if (facts.sfpPlusPortCount !== null) {
          if (facts.sfpPlusPortCount > 0) {
            if (sfpClaims.some((value) => value !== facts.sfpPlusPortCount)) {
              violations.push({ sku, surface: surface.name, expected: `${facts.sfpPlusPortCount} SFP+ port(s) from governed profile`, actual: `SFP+ port claim(s) ${sfpClaims.join(", ")}` });
            } else if (surface.requireFacts && !sfpClaims.includes(facts.sfpPlusPortCount)) {
              violations.push({ sku, surface: surface.name, expected: `${facts.sfpPlusPortCount} SFP+ port(s) from governed profile`, actual: "SFP+ port count claim missing" });
            }
            if (zeroSfpClaim) {
              violations.push({ sku, surface: surface.name, expected: `a positive SFP+ count (${facts.sfpPlusPortCount}) consistent with governed profile`, actual: "false zero-SFP+ denial" });
            }
          } else if (sfpClaims.length > 0 || (!zeroSfpClaim && /\bSFP\s*\+/i.test(surfaceText))) {
            violations.push({ sku, surface: surface.name, expected: "no SFP+ port claim on a profile with 0 SFP+ ports", actual: `SFP+ text found (claims: ${sfpClaims.join(", ") || "none"})` });
          }
        } else if (sfpClaims.length > 0) {
          violations.push({ sku, surface: surface.name, expected: "governed profile sfpPlusPortCount to support the SFP+ claim", actual: `SFP+ port claim(s) ${sfpClaims.join(", ")}` });
        }

        const networkPortClaims = extractNetworkPortClaims(surfaceText);
        if (facts.networkPorts !== null) {
          if (networkPortClaims.some((value) => value !== facts.networkPorts)) {
            violations.push({ sku, surface: surface.name, expected: `${facts.networkPorts}-port layout from governed profile`, actual: `port count claim(s) ${networkPortClaims.join(", ")}` });
          } else if (surface.requireFacts && !networkPortClaims.includes(facts.networkPorts)) {
            violations.push({ sku, surface: surface.name, expected: `${facts.networkPorts}-port layout from governed profile`, actual: "network port count claim missing" });
          }
        } else if (networkPortClaims.length > 0) {
          violations.push({ sku, surface: surface.name, expected: "governed profile networkPorts to support the port count claim", actual: `port count claim(s) ${networkPortClaims.join(", ")}` });
        }

        const psuClaims = extractPsuWatts(surfaceText);
        if (facts.psuWatts !== null) {
          if (psuClaims.some((value) => value !== facts.psuWatts)) {
            violations.push({ sku, surface: surface.name, expected: `${facts.psuWatts}W PSU from governed profile`, actual: `PSU claim(s) ${psuClaims.join("W, ")}W` });
          }
        } else if (psuClaims.length > 0) {
          violations.push({ sku, surface: surface.name, expected: "governed profile psuWatts to support the PSU claim", actual: `PSU claim(s) ${psuClaims.join("W, ")}W` });
        }

        const standards = extractPoeStandards(surfaceText);
        if (standards.length > 0) {
          if (!facts.poeStandard.length) {
            violations.push({ sku, surface: surface.name, expected: "governed profile poeStandard to support the PoE standard claim", actual: standards.join(", ") });
          } else if (standards.some((value) => !facts.poeStandard.includes(value))) {
            violations.push({ sku, surface: surface.name, expected: `PoE standard from governed profile (${facts.poeStandard.join(", ")})`, actual: standards.join(", ") });
          }
        }

        if (facts.networkSpeed) {
          const speedClaims = extractNetworkSpeedClaims(surfaceText);
          if (speedClaims.some((value) => value !== facts.networkSpeed)) {
            violations.push({ sku, surface: surface.name, expected: `network speed claim ${facts.networkSpeed} from governed profile`, actual: `speed claim(s) ${speedClaims.join(", ")}` });
          } else if (surface.requireSpeedText && !speedClaims.includes(facts.networkSpeed)) {
            violations.push({ sku, surface: surface.name, expected: `network speed claim ${facts.networkSpeed} from governed profile`, actual: "network speed claim missing" });
          }
        }
      }

      if (surface.checkTags && facts.networkSpeed) {
        const speedTagClaims = uniqueTexts(tags.map((value) => tagSpeedClaim(value)).filter((value): value is string => Boolean(value)));
        const wrongSpeedTags = speedTagClaims.filter((value) => value !== facts.networkSpeed);
        if (wrongSpeedTags.length > 0) {
          violations.push({ sku, surface: surface.name, expected: `feature/speed tags match governed networkSpeed ${facts.networkSpeed}`, actual: `tags claim ${wrongSpeedTags.join(", ")}` });
        } else if (surface.requireSpeedTag && !speedTagClaims.includes(facts.networkSpeed)) {
          violations.push({ sku, surface: surface.name, expected: `a ${facts.networkSpeed} switch feature label`, actual: "no matching speed feature label" });
        }
      }

      if (surface.checkTags && facts.sfpPlusPortCount !== null) {
        const sfpTags = tags.filter((value) => /\b(?:SFP\s*\+?|fibre|fiber)\b/i.test(value));
        const isNegatedSfp = (value: string) =>
          /\b(?:no|without|not)\b[^.;]{0,40}\bSFP\s*\+?/i.test(value) ||
          /\bSFP\s*\+[^.;]{0,30}\b(?:not present|none|unavailable|absent)\b/i.test(value);
        if (facts.sfpPlusPortCount === 0) {
          const staleSfpTags = sfpTags.filter((value) => !isNegatedSfp(value));
          if (staleSfpTags.length > 0) {
            violations.push({ sku, surface: surface.name, expected: "no SFP/fibre feature tag on a profile with 0 SFP+ ports", actual: staleSfpTags.slice(0, 4).join("; ") });
          }
        } else {
          const zeroDenials = sfpTags.filter((value) => /\b(?:no|without)\b[^.;]{0,40}\bSFP\s*\+?/i.test(value));
          if (zeroDenials.length > 0) {
            violations.push({ sku, surface: surface.name, expected: `no false zero-SFP+ feature tag (profile has ${facts.sfpPlusPortCount} SFP+ ports)`, actual: zeroDenials.slice(0, 4).join("; ") });
          }
        }
      }

      if (surface.checkText && facts.networkSpeed && entry.technicalEvidence && typeof entry.technicalEvidence === "object") {
        const ethernetSpeeds = list(record(entry.technicalEvidence).ethernetSpeeds);
        const allowedSpeeds = uniqueTexts([facts.networkSpeed, facts.uplinkSpeed].filter((value): value is string => Boolean(value)));
        const wrongSpeeds = ethernetSpeeds.filter((value) => !allowedSpeeds.includes(value));
        if (wrongSpeeds.length > 0) {
          violations.push({ sku, surface: surface.name, expected: `technicalEvidence.ethernetSpeeds from governed profile (${allowedSpeeds.join(", ")})`, actual: ethernetSpeeds.join(", ") });
        } else if (!ethernetSpeeds.includes(facts.networkSpeed)) {
          violations.push({ sku, surface: surface.name, expected: `technicalEvidence.ethernetSpeeds to include ${facts.networkSpeed}`, actual: ethernetSpeeds.join(", ") || "empty" });
        }
      }

      if (facts.poeState === "positive") {
        const negatedTags = tags.filter((value) => isFalseNegationValue(value));
        if (negatedTags.length > 0) {
          violations.push({ sku, surface: surface.name, expected: "no false negation PoE tag on a PoE product", actual: negatedTags.slice(0, 4).join("; ") });
        }
        if (isStory) {
          for (const field of STORY_AUTHORITATIVE_FIELDS) {
            const fieldValue = storyFieldText(entry, field);
            if (isFalseNegationValue(fieldValue)) {
              violations.push({
                sku,
                surface: `product story.${field}`,
                expected: "no false negation PoE claim on a PoE product",
                actual: fieldValue.slice(0, 180),
              });
            }
          }
        }
      }

      if (surface.checkSpecs) {
        if (entry.technicalProfile) {
          for (const issue of specsMismatches(record(entry.technicalProfile).specs, facts)) {
            violations.push({ sku, surface: `${surface.name} technicalProfile.specs`, expected: "specs match governed profile", actual: issue });
          }
        }
        if (surface.kind !== "detail" && entry.specs && typeof entry.specs === "object") {
          for (const issue of specsMismatches(entry.specs, facts)) {
            violations.push({ sku, surface: `${surface.name} specs`, expected: "top-level specs match governed profile", actual: issue });
          }
        }
      }
    }
  }
  return violations;
}

function governedSurfaceBundles(): Map<string, GovernedSurfaceBundle> {
  const bundles = new Map<string, GovernedSurfaceBundle>();
  for (const profile of governedProfiles) {
    const sku = upper(profile.sku);
    if (sku) bundles.set(sku, {});
  }
  for (const [sku, bundle] of bundles) {
    bundle.canonical = canonicalBySku.get(sku);
    bundle.enrichment = enrichmentBySku.get(sku);
    bundle.summary = summaryBySku.get(sku);
    bundle.detail = detailBySku.get(sku);
    bundle.story = storyBySku.get(sku);
  }
  return bundles;
}

describe("product fact consistency", () => {
  it("keeps service, audio and control connections out of video claims", () => {
    const profile = (sku: string) => governedProfiles.find(row => row.sku === sku)!;
    for (const sku of ["EXA-100-EARC", "SYN-TOUCH10-V3", "NHD-TOUCH", "HALO-80", "EX-100-IW-USBC"]) {
      expect(profile(sku).video, sku).toEqual([]);
    }
    for (const sku of ["HALO-80", "EX-100-IW-USBC"]) {
      expect(profile(sku).maxResolution).toBeFalsy();
      expect(profile(sku).transport).not.toContain("USB-C video input");
      expect(canonicalProducts.find(row => row.sku === sku)?.technicalProfile.video.present).toBe(false);
    }
    expect(profile("EXP-SW-0201-8K").video.join(" ")).toContain("7680x4320p @60Hz 4:2:0");
    const sw = profile("SW-620L-TX-W");
    expect(getWyrestormCapabilityProfile("SW-620L-TX-W")?.capabilities).not.toContain("mst");
    expect(sw.dependencies.join(" ")).toContain("APO-DG2 or APO-DG2-PRO");
    expect(sw.ports.find((port: JsonRecord) => port.connector === "USB-C").direction).toBe("service");
    expect(sw.video.join(" ")).toMatch(/OUT2: 1920x1080 @60Hz/);
    for (const source of [canonicalBySku, enrichmentBySku, summaryBySku, detailBySku]) {
      const extender = source.get("EX-100-USB3");
      expect(extender).toBeDefined();
      expect(JSON.stringify([extender?.sourceCatalog, extender?.summary, extender?.productClassification]))
        .not.toMatch(/HDMI|4K|long-distance video/i);
    }
    const cable = profile("CAB-USBC-15");
    expect(cable.video.join(" ")).toContain("4K30");
    expect(cable.usb.join(" ")).toContain("5Gbps");
    expect(cable.power.join(" ")).toContain("60W");
    for (const source of [canonicalBySku, enrichmentBySku, summaryBySku, detailBySku]) {
      const entry = source.get("CAB-USBC-15");
      expect(entry).toBeDefined();
      expect(JSON.stringify([entry?.summary, entry?.tags, entry?.technologies, entry?.sourceCatalog, cable.evidence]))
        .not.toMatch(/[45]K60/i);
    }
    expect(profile("NHD-300-TX").warnings.join(" ")).toMatch(/HDCP encryption is unsupported/);
    expect(profile("NHD-300-TX").ports.filter((port: JsonRecord) => port.category === "network")).toHaveLength(1);
  });

  it("keeps PoE claims aligned across governed profiles, catalogue and public surfaces", () => {
    const violations = poeViolationsFor(governedProfiles, canonicalBySku, enrichmentBySku, summaryBySku);
    expect(violations, `PoE conflicts:\n${formatViolations(violations)}`).toEqual([]);
  });

  it("reads PoE wording from technicalLines and the captured switch descriptions in enrichment.json", () => {
    const profileFor = (sku: string, poe: boolean): JsonRecord => ({
      sku,
      specs: poe ? { poe: true } : { poe: false, poh: false, poc: false },
      features: {},
      power: [poe ? "PoE+ switch" : "24V DC"],
      network: [],
      ports: [],
      checks: [],
      warnings: [],
    });
    const technicalLineEntry = (sku: string, technicalLines: string[]): JsonRecord => ({
      sku,
      technicalProfile: { evidence: { technicalLines } },
    });
    const messagesFor = (profile: JsonRecord, entry: JsonRecord): string =>
      formatViolations(poeViolationsFor(
        [profile],
        new Map(),
        new Map([[upper(profile.sku), entry]]),
        new Map(),
      ));

    const positiveProfile = profileFor("FIXTURE-TECH-LINES", true);
    expect(messagesFor(positiveProfile, technicalLineEntry("FIXTURE-TECH-LINES", ["8x 1G PoE+ ports with a 240W budget"]))).toBe("");
    const negativeProfile = profileFor("FIXTURE-TECH-LINES-NO-POE", false);
    expect(messagesFor(negativeProfile, technicalLineEntry("FIXTURE-TECH-LINES-NO-POE", ["24x10G non-PoE ports"]))).toBe("");

    const negativeTechnicalLineMessages = messagesFor(
      negativeProfile,
      technicalLineEntry("FIXTURE-TECH-LINES-NO-POE", ["Port 1 provides 802.3at PoE+ output"]),
    );
    expect(negativeTechnicalLineMessages).toContain("FIXTURE-TECH-LINES-NO-POE [source enrichment]");
    expect(negativeTechnicalLineMessages).toContain("no positive PoE/PoH/PoC claim");
    expect(negativeTechnicalLineMessages).toContain("technicalProfile.evidence.technicalLines");

    const falseNegationMessages = messagesFor(
      positiveProfile,
      technicalLineEntry("FIXTURE-TECH-LINES", ["No PoE support on this model"]),
    );
    expect(falseNegationMessages).toContain("false negation");
    expect(falseNegationMessages).toContain("No PoE support on this model");

    const capturedSwitchSkus = [
      "M4250-GSM4212PX-10P",
      "M4250-GSM4230PX-26P",
      "M4250-GSM4248PX-40P",
      "M4300-XSM4316PA-16X",
      "M4300-XSM4324CS-24X",
    ];
    for (const sku of capturedSwitchSkus) {
      const profile = governedProfiles.find((item) => upper(item.sku) === sku);
      const entry = enrichmentBySku.get(sku);
      expect(profile && entry, `${sku} missing governed profile or enrichment record`).toBeTruthy();
      if (!profile || !entry) continue;
      const description = text(entry.description);
      expect(POE_MENTION.test(description), `${sku} captured switch description should mention PoE: ${description}`).toBe(true);
      const state = profilePoeState(profile).state;
      const descriptionSignals = surfacePoeSignals({ ...entry, technicalProfile: undefined }, false);
      if (state === "positive") {
        expect(descriptionSignals.descriptions, `${sku} captured switch description should read as positive PoE`).toContain(description);
      } else if (state === "negative") {
        expect(descriptionSignals.positive, `${sku} captured switch description should not read as positive PoE`).toBe(false);
      }
    }

    const positiveSwitch = enrichmentBySku.get("M4300-XSM4316PA-16X");
    expect(positiveSwitch, "M4300-XSM4316PA-16X enrichment record").toBeDefined();
    if (positiveSwitch) {
      const capturedPositiveMessages = messagesFor(profileFor("M4300-XSM4316PA-16X", false), {
        sku: "M4300-XSM4316PA-16X",
        description: text(positiveSwitch.description),
      });
      expect(capturedPositiveMessages).toContain("M4300-XSM4316PA-16X [source enrichment]");
      expect(capturedPositiveMessages).toContain("16x 10G PoE+ ports with a 199W PoE budget");
    }

    const negativeSwitch = enrichmentBySku.get("M4300-XSM4324CS-24X");
    expect(negativeSwitch, "M4300-XSM4324CS-24X enrichment record").toBeDefined();
    if (negativeSwitch) {
      const capturedNegativeMessages = messagesFor(profileFor("M4300-XSM4324CS-24X", true), {
        sku: "M4300-XSM4324CS-24X",
        description: text(negativeSwitch.description),
      });
      expect(capturedNegativeMessages).toContain("M4300-XSM4324CS-24X [source enrichment]");
      expect(capturedNegativeMessages).toContain("a positive PoE/PoH/PoC claim");
    }
  });

  it("keeps ports, reach, USB, routed I/O and max-resolution facts aligned with governed profiles", () => {
    const violations = usbAndResolvedIoViolations();
    expect(violations, `Profile fact conflicts:\n${formatViolations(violations)}`).toEqual([]);
  });

  it("keeps canonical, source enrichment, public summary and public detail records in sync", () => {
    const violations = surfaceSyncViolations();
    expect(violations, `Surface sync conflicts:\n${formatViolations(violations)}`).toEqual([]);
  });

  it("keeps product stories free of stale or unsupported claims", () => {
    const violations = storyFactViolations();
    expect(violations, `Story fact conflicts:\n${formatViolations(violations)}`).toEqual([]);
  });

  it("keeps numeric and feature claims aligned with governed profiles across all surfaces", () => {
    const violations = governedProfileFactViolations(governedProfiles, governedSurfaceBundles());
    expect(violations, `Governed profile fact conflicts:\n${formatViolations(violations)}`).toEqual([]);
  });

  it("catches governed switch budget, PoE support, port count and false negation mismatches in fixtures", () => {
    const baseSpecs = {
      poe: true,
      poePortCount: 16,
      nonPoePortCount: 0,
      sfpPlusPortCount: 0,
      poeBudgetWatts: 199,
      networkPorts: 16,
      networkSpeed: "10GbE",
      poeStandard: "802.3at",
      psuWatts: 299,
    };
    const baseProfile = {
      sku: "FIXTURE-M4300-16X",
      status: "review-required",
      productClass: "NETWORKHD_AV_OVER_IP",
      role: "Network infrastructure for AV over IP",
      productType: "Pre-configured network switch",
      transport: ["Ethernet", "10GbE"],
      ports: [],
      network: ["NetworkHD", "10GbE", "PoE"],
      power: ["PoE+ 199 W total budget from included 299 W PSU"],
      specs: baseSpecs,
      features: {},
      checks: [],
      warnings: [],
      evidence: [],
    };
    const baseCanonical = {
      sku: "FIXTURE-M4300-16X",
      name: "10GbE 16-port PoE+ switch",
      description: "10GbE 16-port switch with 16x 10GBASE-T PoE+ ports, a 199W PoE budget and no dedicated SFP+ uplinks.",
      features: ["10G switch", "PoE / PoH / PoC"],
      technicalProfile: {
        specs: { ...baseSpecs },
        power: { poe: true },
        network: { powerOverNetwork: ["PoE"] },
        features: [{ id: "poe", label: "PoE / PoH / PoC" }],
        io: { ports: [] },
      },
    };
    const baseStory = {
      sku: "FIXTURE-M4300-16X",
      plainEnglishName: "10GbE 16-port PoE+ switch",
      oneLinePosition: "Fixture 10GbE switch with 16x PoE+ ports and a 199W budget.",
      whatItIs: "A 16-port 10GbE switch with 16x 10GBASE-T PoE+ ports, a 199W PoE budget, an included 299W PSU and 802.3at support.",
      keyFeatures: ["10G switch", "16x 10GBASE-T PoE+ ports", "199W PoE budget"],
    };

    expect(
      formatViolations(
        governedProfileFactViolations([baseProfile], new Map([["FIXTURE-M4300-16X", { canonical: baseCanonical, story: baseStory }]])),
      ),
    ).toBe("");

    const budgetBundles = new Map([
      [
        "FIXTURE-M4300-16X",
        {
          canonical: { ...baseCanonical, description: baseCanonical.description.replace("199W", "600W") },
          story: { ...baseStory, whatItIs: baseStory.whatItIs.replace("199W", "600W") },
        },
      ],
    ]);
    const budgetMessages = formatViolations(governedProfileFactViolations([baseProfile], budgetBundles));
    expect(budgetMessages).toContain("FIXTURE-M4300-16X [canonical store]");
    expect(budgetMessages).toContain("199W PoE budget from governed profile");
    expect(budgetMessages).toContain("600W");
    expect(budgetMessages).toContain("FIXTURE-M4300-16X [product story]");

    const falseNegationBundles = new Map([
      [
        "FIXTURE-M4300-16X",
        {
          canonical: { ...baseCanonical, features: ["10G switch", "Non-PoE", "PoE / PoH / PoC"] },
          story: { ...baseStory, whatItIs: "A 16-port 10GbE switch that does not support PoE." },
        },
      ],
    ]);
    const negationMessages = formatViolations(governedProfileFactViolations([baseProfile], falseNegationBundles));
    expect(negationMessages).toContain("false negation");
    expect(negationMessages).toContain("Non-PoE");

    const wrongTagMessages = formatViolations(
      governedProfileFactViolations(
        [baseProfile],
        new Map([[ "FIXTURE-M4300-16X", { canonical: { ...baseCanonical, features: ["1GbE switch", "PoE / PoH / PoC"] }, story: baseStory }]]),
      ),
    );
    expect(wrongTagMessages).toContain("feature/speed tags match governed networkSpeed 10GbE");
    expect(wrongTagMessages).toContain("tags claim 1GbE");

    const topSpecMessages = formatViolations(
      governedProfileFactViolations(
        [baseProfile],
        new Map([
          [
            "FIXTURE-M4300-16X",
            { canonical: { ...baseCanonical, specs: { ...baseSpecs, poeBudgetWatts: 600 } }, story: baseStory },
          ],
        ]),
      ),
    );
    expect(topSpecMessages).toContain("top-level specs match governed profile");
    expect(topSpecMessages).toContain("specs.poeBudgetWatts=600");

    const staleSfpMessages = formatViolations(
      governedProfileFactViolations(
        [baseProfile],
        new Map([
          [
            "FIXTURE-M4300-16X",
            { canonical: { ...baseCanonical, features: ["10G switch", "SFP / fibre", "PoE / PoH / PoC"] }, story: baseStory },
          ],
        ]),
      ),
    );
    expect(staleSfpMessages).toContain("no SFP/fibre feature tag on a profile with 0 SFP+ ports");

    const classificationNegationMessages = formatViolations(
      governedProfileFactViolations(
        [baseProfile],
        new Map([
          [
            "FIXTURE-M4300-16X",
            {
              canonical: {
                ...baseCanonical,
                productClassification: {
                  productSubType: "Non-PoE",
                  classificationPath: ["Network switch", "Non-PoE"],
                  transportClass: ["Ethernet", "10GbE"],
                  signalDomains: ["Network", "Power"],
                },
              },
              story: baseStory,
            },
          ],
        ]),
      ),
    );
    expect(classificationNegationMessages).toContain("false negation");

    const wrongSummaryMessages = formatViolations(
      governedProfileFactViolations(
        [baseProfile],
        new Map([
          [
            "FIXTURE-M4300-16X",
            {
              canonical: baseCanonical,
              story: baseStory,
              summary: {
                sku: "FIXTURE-M4300-16X",
                name: "10GbE 16-port switch",
                description: baseCanonical.description,
                features: ["10G switch", "PoE / PoH / PoC"],
                technicalEvidence: { ethernetSpeeds: ["1GbE"] },
              },
            },
          ],
        ]),
      ),
    );
    expect(wrongSummaryMessages).toContain("technicalEvidence.ethernetSpeeds");

    const wrongPortProfile = {
      ...baseProfile,
      sku: "FIXTURE-M4300-PORTS",
      specs: { ...baseSpecs, poePortCount: 8, nonPoePortCount: 8, networkPorts: 16 },
    };
    const wrongPortMessages = formatViolations(
      governedProfileFactViolations(
        [wrongPortProfile],
        new Map([
          [
            "FIXTURE-M4300-PORTS",
            {
              canonical: {
                ...baseCanonical,
                sku: "FIXTURE-M4300-PORTS",
                description: baseCanonical.description.replace("16x 10GBASE-T PoE+", "12x 10GBASE-T PoE+").replace("no dedicated SFP+ uplinks", "8x 10GBASE-T non-PoE ports"),
                technicalProfile: { ...baseCanonical.technicalProfile, specs: { ...wrongPortProfile.specs } },
              },
              story: { ...baseStory, sku: "FIXTURE-M4300-PORTS" },
            },
          ],
        ]),
      ),
    );
    expect(wrongPortMessages).toContain("8 PoE+ port(s) from governed profile");
    expect(wrongPortMessages).toContain("12");

    const noPoeSpecs = {
      poe: false,
      poePortCount: 0,
      nonPoePortCount: 24,
      sfpPlusPortCount: 4,
      poeBudgetWatts: 0,
      networkPorts: 24,
      networkSpeed: "10GbE",
    };
    const noPoeProfile = {
      ...baseProfile,
      sku: "FIXTURE-NON-POE",
      specs: noPoeSpecs,
      network: ["NetworkHD", "10GbE"],
      power: ["No PoE"],
    };
    const noPoeCanonical = {
      sku: "FIXTURE-NON-POE",
      name: "10GbE 24-port non-PoE switch",
      description: "10GbE 24-port switch with 24x PoE+ ports and 4x SFP+ ports.",
      features: ["10G switch", "PoE / PoH / PoC"],
      technicalProfile: {
        specs: { ...noPoeSpecs },
        power: { poe: true },
        network: { powerOverNetwork: ["PoE"] },
        features: [{ id: "poe", label: "PoE / PoH / PoC" }],
        io: { ports: [] },
      },
    };
    const noPoeMessages = formatViolations([
      ...poeViolationsFor(
        [noPoeProfile],
        new Map([["FIXTURE-NON-POE", noPoeCanonical]]),
        new Map(),
        new Map(),
      ),
      ...governedProfileFactViolations([noPoeProfile], new Map([["FIXTURE-NON-POE", { canonical: noPoeCanonical }]])),
    ]);
    expect(noPoeMessages).toContain("FIXTURE-NON-POE [canonical store]");
    expect(noPoeMessages).toContain("no positive PoE/PoH/PoC claim");
    expect(noPoeMessages).toContain("no positive PoE+ port count claim on a non-PoE profile");
  });

  it("catches a PoE contradiction and an unflagged profile ambiguity in fixtures", () => {
    const negativeProfile = {
      sku: "FIXTURE-NO-POE",
      specs: { poe: false, poh: false },
      features: {},
      power: ["24V DC power"],
      network: [],
      ports: [],
      checks: [],
      warnings: [],
    };
    const entryWithFalsePoeTag = {
      sku: "FIXTURE-NO-POE",
      description: "A switch with PoE / PoH / PoC support.",
      features: ["PoE / PoH / PoC"],
      tags: [],
      technicalProfile: {
        power: { poe: true, poh: false, poc: false },
        network: { powerOverNetwork: ["PoE"] },
        features: [{ label: "PoE / PoH / PoC" }],
        io: { ports: [] },
      },
    };
    const violations = poeViolationsFor(
      [negativeProfile],
      new Map([["FIXTURE-NO-POE", entryWithFalsePoeTag]]),
      new Map([["FIXTURE-NO-POE", entryWithFalsePoeTag]]),
      new Map([["FIXTURE-NO-POE", entryWithFalsePoeTag]]),
    );
    const messages = formatViolations(violations);
    expect(messages).toContain("FIXTURE-NO-POE [canonical store]");
    expect(messages).toContain("no positive PoE/PoH/PoC claim");

    const unflaggedProfile = {
      sku: "FIXTURE-AMBIGUOUS",
      specs: { poe: false },
      features: {},
      power: ["24V DC supply"],
      network: [],
      ports: [{ connector: "RJ45", category: "network", detail: "PoE+ 802.3at" }],
      checks: [],
      warnings: [],
    };
    const ambiguousViolations = poeViolationsFor(
      [unflaggedProfile],
      new Map(),
      new Map(),
      new Map(),
    );
    expect(formatViolations(ambiguousViolations)).toContain("FIXTURE-AMBIGUOUS [governed profile]");
    expect(formatViolations(ambiguousViolations)).toContain("review check");

    const flaggedProfile = {
      ...unflaggedProfile,
      sku: "FIXTURE-AMBIGUOUS-FLAGGED",
      checks: ["Confirm whether the RJ45 port provides PoE power or is powered by PoE."],
    };
    const flaggedViolations = poeViolationsFor([flaggedProfile], new Map(), new Map(), new Map());
    expect(formatViolations(flaggedViolations)).not.toContain("FIXTURE-AMBIGUOUS-FLAGGED");

    const factDrift = technicalFactDifferences(
      { video: { distance: ["35m"], maxResolutions: ["3840x2160p @60Hz"] }, io: { ports: [] }, usb: { present: true, versions: ["USB 2.0"] } },
      { video: { distance: ["70m"], maxResolutions: ["3840x2160p @60Hz"] }, io: { ports: [] }, usb: { present: false, versions: [] } },
    );
    expect(factDrift).toEqual(expect.arrayContaining(["distance", "usbPresent", "usbVersions"]));
  });
});
