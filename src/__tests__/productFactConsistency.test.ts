import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { PRODUCT_STORIES } from "../wingman2/data/productStories";
import { matchesPositiveTerm } from "../../tools/lib/product-fact-terms.mjs";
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

  // Every explicit negative PoE profile must have a story that never claims
  // positive PoE in a customer-facing field.
  for (const profile of governedProfiles) {
    const sku = upper(profile.sku);
    if (!sku) continue;
    if (profilePoeState(profile).state !== "negative") continue;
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

  const switches: Array<{
    sku: string;
    budget?: string;
    nonPoe?: boolean;
    portEvidence: RegExp;
  }> = [
    { sku: "M4250-GSM4212PX-10P", budget: "240W", portEvidence: /8x\s*1G\s*PoE\+/i },
    { sku: "M4250-GSM4230PX-26P", budget: "480W", portEvidence: /24x\s*1G\s*PoE\+/i },
    { sku: "M4250-GSM4248PX-40P", budget: "960W", portEvidence: /40x\s*1G\s*PoE\+/i },
    { sku: "M4300-XSM4316PA-16X", budget: "199W", portEvidence: /16x\s*10G(?:BASE-T)?\s*PoE\+/i },
    { sku: "M4300-XSM4324CS-24X", nonPoe: true, portEvidence: /24x\s*10G(?:BASE-T)?\s*(?:non[- ]?PoE|copper)/i },
  ];

  for (const entry of switches) {
    const sku = entry.sku;
    const profile = governedProfiles.find((item) => upper(item.sku) === sku);
    const canonicalEntry = canonicalBySku.get(sku);
    const summaryEntry = summaryBySku.get(sku);
    const enrichmentEntry = enrichmentBySku.get(sku);
    const story = storyBySku.get(sku);
    if (!profile) violations.push({ sku, surface: "governed profile", expected: "profile present", actual: "missing" });
    if (!canonicalEntry) violations.push({ sku, surface: "canonical store", expected: "record present", actual: "missing" });
    if (!summaryEntry) violations.push({ sku, surface: "public summary", expected: "record present", actual: "missing" });
    if (!enrichmentEntry) violations.push({ sku, surface: "source enrichment", expected: "record present", actual: "missing" });
    if (!story) {
      violations.push({ sku, surface: "product story", expected: "governed story present", actual: "missing" });
      continue;
    }
    const storyText = storyAuthoritativeText(story);
    const canonicalText = `${text(canonicalEntry?.description)} ${text(summaryEntry?.description)}`;

    if (entry.budget) {
      const budgetPattern = new RegExp(`\\b${entry.budget.replace(/W$/, "")}\\s*W\\b`, "i");
      if (!budgetPattern.test(storyText)) {
        violations.push({ sku, surface: "product story", expected: `PoE budget ${entry.budget}`, actual: "budget not found in customer-facing story fields" });
      }
      if (!budgetPattern.test(canonicalText)) {
        violations.push({ sku, surface: "catalogue description", expected: `PoE budget ${entry.budget}`, actual: "budget not found in canonical/summary description" });
      }
      // The 600W XSM4316PA claim is the specific stale manufacturer-copy
      // error; the warning field is allowed to explain it, customer-facing
      // fields are not.
      if (/\b600\s*W\b/i.test(storyText) || /\b600\s*W\b/i.test(canonicalText)) {
        violations.push({ sku, surface: "product story/catalogue", expected: "no 600W budget claim", actual: "600W found" });
      }
    }
    if (entry.nonPoe) {
      if (!/non[-\s]?PoE/i.test(storyText)) {
        violations.push({ sku, surface: "product story", expected: "story states non-PoE", actual: "non-PoE wording missing" });
      }
      if (claimsPoe(storyText)) {
        violations.push({ sku, surface: "product story", expected: "no positive PoE claim", actual: "positive PoE wording found" });
      }
      if (!/non[-\s]?PoE/i.test(canonicalText) || claimsPoe(canonicalText)) {
        violations.push({ sku, surface: "catalogue description", expected: "non-PoE and no positive PoE claim", actual: canonicalText.slice(0, 180) });
      }
      for (const [surfaceName, surfaceEntry] of [
        ["canonical store", canonicalEntry],
        ["source enrichment", enrichmentEntry],
        ["public summary", summaryEntry],
      ] as const) {
        if (!surfaceEntry) continue;
        const topLevelPositive = list(surfaceEntry.features).concat(list(surfaceEntry.tags), list(surfaceEntry.capabilities)).filter(claimsPoe);
        if (topLevelPositive.length > 0) {
          violations.push({ sku, surface: surfaceName, expected: "no PoE feature/tag on a non-PoE switch", actual: topLevelPositive.slice(0, 3).join(", ") });
        }
      }
      if (record(record(canonicalEntry?.technicalProfile).power).poe !== false) {
        violations.push({ sku, surface: "canonical store technicalProfile.power", expected: "poe=false", actual: String(record(record(canonicalEntry?.technicalProfile).power).poe) });
      }
      if (record(record(enrichmentEntry?.technicalProfile).power).poe !== false) {
        violations.push({ sku, surface: "source enrichment technicalProfile.power", expected: "poe=false", actual: String(record(record(enrichmentEntry?.technicalProfile).power).poe) });
      }
      if (profile?.specs && [profile.specs.poe, profile.specs.poh, profile.specs.poc].some((value) => value === true)) {
        violations.push({ sku, surface: "governed profile", expected: "no PoE boolean true", actual: "PoE boolean true" });
      }
    }
    if (!entry.portEvidence.test(storyText)) {
      violations.push({ sku, surface: "product story", expected: `port wording ${entry.portEvidence}`, actual: "expected port/budget wording not found" });
    }
    if (!entry.portEvidence.test(canonicalText)) {
      violations.push({ sku, surface: "catalogue description", expected: `port wording ${entry.portEvidence}`, actual: "expected port/budget wording not found" });
    }
  }
  return violations;
}

describe("product fact consistency", () => {
  it("keeps PoE claims aligned across governed profiles, catalogue and public surfaces", () => {
    const violations = poeViolationsFor(governedProfiles, canonicalBySku, enrichmentBySku, summaryBySku);
    expect(violations, `PoE conflicts:\n${formatViolations(violations)}`).toEqual([]);
  });

  it("keeps ports, reach, USB, routed I/O and max-resolution facts aligned with governed profiles", () => {
    const violations = usbAndResolvedIoViolations();
    expect(violations, `Profile fact conflicts:\n${formatViolations(violations)}`).toEqual([]);
  });

  it("keeps canonical, source enrichment, public summary and public detail records in sync", () => {
    const violations = surfaceSyncViolations();
    expect(violations, `Surface sync conflicts:\n${formatViolations(violations)}`).toEqual([]);
  });

  it("keeps stories and the M4250/M4300 switch facts free of stale or unsupported claims", () => {
    const violations = storyFactViolations();
    expect(violations, `Story fact conflicts:\n${formatViolations(violations)}`).toEqual([]);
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
