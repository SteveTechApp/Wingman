/**
 * Competitor match decision snapshot - golden baseline for the spec engine.
 *
 * The committed ledger (`data/governance/competitor-match-decisions.json`)
 * records the engine's CURRENT outcome for every approved competitor row as a
 * `pending-review` machine baseline (never a human approval - the runtime only
 * promotes `approved` rows, so these baselines are inert at runtime). The
 * drift gate re-runs the engine and fails loudly when any outcome flips:
 * a decision-type change, a lead-candidate change, or a different option set.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import competitorCatalogRaw from "../../../data/catalog/competitor-products.generated.json";
import { runSpecShowdown } from "./compareSpecEngine";
import { normalizeCompetitor, type CompetitorEntry } from "./compareCompetitorNormalize";
import { competitorFingerprintIdentity } from "./competitorCatalogDomain";
import {
  cleanList,
  readCompetitorSourceFields,
  readCompetitorSourceNotes,
} from "./competitorMatchDecisionSnapshotSources";
import {
  compareDecisionTargetSku,
  decisionTargetId,
  reviewedOverrideErrors,
  type CompareDecisionEvidence,
  type CompareDecisionType,
  type CompareEndpointRole,
  type CompareTransportClass,
  type CompetitorMatchDecision,
  type CompetitorMatchDecisionLedger,
  type ReviewedOverrideSubject,
} from "./competitorMatchDecisionLedger";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const COMPETITOR_DECISION_LEDGER_PATH = path.resolve(
  HERE,
  "../../../data/governance/competitor-match-decisions.json",
);
export const COMPETITOR_DECISION_REVIEW_PATH = path.resolve(
  HERE,
  "../../../data/governance/competitor-match-review.json",
);
export { readCompetitorSourceNotes } from "./competitorMatchDecisionSnapshotSources";

type CompetitorRow = Record<string, unknown>;

/** Engine outcome kept in the ledger for drift comparison. */
export interface EngineOutcome {
  decisionType: CompareDecisionType;
  wyrestormSku: string | null;
  topSkus: string[];
  rating: number;
  comparableFields: number;
  gapFields: number;
  verified: boolean;
}

export const ENGINE_SNAPSHOT_EVIDENCE_PREFIX = "Engine snapshot: ";
export const ENGINE_SNAPSHOT_EVIDENCE_FALLBACK_URL = "urn:wingman:engine-snapshot";

/**
 * Legacy hand-written snapshot claims were mixed into quote blockers and review
 * notes before snapshot evidence became generated data. Refresh strips those
 * claims once so generated evidence is the only current snapshot wording.
 */
const LEGACY_ENGINE_SNAPSHOT_CLAIM = /\b(?:engine\s+(?:snapshot|recheck|lead|tie|shortlist|now|returns?|result|found|still)|current\s+engine|the\s+engine\s+found|engine's|outcome\s+refreshed|decision\s+remains\s+review-required|approval\s+returned\s+to\s+pending-review|lead\s+(?:is|changed|remains|stays|unchanged)\b|lead\s+[A-Z0-9][A-Z0-9/.-]*\b|top\s+shortlist\b)/i;

function splitTopLevelSemicolons(sentence: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < sentence.length; index += 1) {
    const char = sentence[index];
    if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth = Math.max(0, depth - 1);
    else if (char === ";" && depth === 0) {
      parts.push(sentence.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(sentence.slice(start).trim());
  return parts.filter(Boolean);
}

/** Remove legacy snapshot-claim sentences or clauses, keeping human caveats. */
export function stripLegacyEngineSnapshotClaims(value: string): string {
  const source = text(value);
  if (!source || !LEGACY_ENGINE_SNAPSHOT_CLAIM.test(source)) return source;
  const kept: string[] = [];
  for (const sentence of source.split(/(?<=[.!?])\s+/)) {
    if (!LEGACY_ENGINE_SNAPSHOT_CLAIM.test(sentence)) {
      kept.push(sentence);
      continue;
    }
    const clauses = splitTopLevelSemicolons(sentence);
    const keptClauses = clauses.filter((clause) => !LEGACY_ENGINE_SNAPSHOT_CLAIM.test(clause));
    if (keptClauses.length === 0) continue;
    let cleaned = keptClauses.join("; ").replace(/\s+/g, " ").trim();
    cleaned = cleaned.replace(/^[;:,]\s*/, "").replace(/^and\s+/i, "").trim();
    cleaned = cleaned.replace(/[;:,.\s]+$/, "");
    if (!cleaned) continue;
    if (keptClauses.length < clauses.length && /^[a-z]/.test(cleaned)) {
      cleaned = cleaned[0].toUpperCase() + cleaned.slice(1);
    }
    kept.push(`${cleaned}.`);
  }
  return kept.join(" ").replace(/\s+/g, " ").trim();
}

function snapshotRating(outcome: EngineOutcome): number {
  return Number.isInteger(outcome.rating) ? outcome.rating : Math.round(outcome.rating * 100);
}

/** Render the canonical snapshot wording from the structured engine outcome. */
export function formatEngineSnapshotWording(outcome: EngineOutcome): string {
  const rating = snapshotRating(outcome);
  const target = outcome.wyrestormSku
    ? `${outcome.decisionType} -> ${outcome.wyrestormSku}`
    : outcome.decisionType;
  const gaps = outcome.gapFields === 1 ? "gap" : "gaps";
  return `${target} (${rating}% on ${outcome.comparableFields} verified fields, ${outcome.gapFields} ${gaps})`;
}

/** Generate the complete snapshot evidence line from structured outcome fields. */
export function formatEngineSnapshotEvidence(outcome: EngineOutcome): string {
  const shortlist = outcome.topSkus.map((sku) => text(sku)).filter(Boolean);
  const shortlistText = shortlist.length > 0 ? `; top shortlist ${shortlist.join(", ")}` : "";
  const verification = outcome.verified ? "verified" : "unverified";
  return `${ENGINE_SNAPSHOT_EVIDENCE_PREFIX}${formatEngineSnapshotWording(outcome)}${shortlistText}; verification ${verification}.`;
}

function isGeneratedEngineSnapshotEvidence(entry: CompareDecisionEvidence | undefined): boolean {
  return Boolean(
    entry &&
      entry.sourceType === "review" &&
      text(entry.note).startsWith(ENGINE_SNAPSHOT_EVIDENCE_PREFIX),
  );
}

function engineSnapshotEvidenceFor(
  outcome: EngineOutcome,
  sourceUrl: string,
  checkedAt: string,
): CompareDecisionEvidence {
  return {
    sourceUrl,
    sourceType: "review",
    checkedAt,
    note: formatEngineSnapshotEvidence(outcome),
  };
}

/** Ledger rows carry the outcome as an extra `engineSnapshot` field. */
export interface SnapshotDecision extends CompetitorMatchDecision {
  engineSnapshot: EngineOutcome;
}

const ENGINE_OUTCOME_FIELDS = [
  "decisionType",
  "wyrestormSku",
  "topSkus",
  "rating",
  "comparableFields",
  "gapFields",
  "verified",
] as const;

export type EngineOutcomeField = (typeof ENGINE_OUTCOME_FIELDS)[number];

interface EngineOutcomeChange {
  field: EngineOutcomeField;
  committed: string;
  current: string;
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

/**
 * Validate a structured reviewed target override plus snapshot consistency. A
 * reviewed target may differ from engineSnapshot only through the explicit
 * override object; top-level target fields must mirror it so runtime promotion
 * and the ledger stay consistent. Without an override, top-level target fields
 * must still match engineSnapshot.
 */
export function reviewedOverrideIssues(decision: ReviewedOverrideSubject & {
  engineSnapshot?: EngineOutcome;
}): string[] {
  const errors = reviewedOverrideErrors(decision);
  if (
    !decision.reviewedOverride &&
    decision.engineSnapshot &&
    (decision.decisionType !== decision.engineSnapshot.decisionType ||
      compareDecisionTargetSku(decision.wyrestormSku) !== compareDecisionTargetSku(decision.engineSnapshot.wyrestormSku))
  ) {
    errors.push("The decision target differs from engineSnapshot without a reviewedOverride.");
  }
  return errors;
}

function engineFieldChanges(
  committed: EngineOutcome | undefined,
  current: EngineOutcome,
): EngineOutcomeChange[] {
  if (!committed) return [];
  const committedValues: Record<EngineOutcomeField, string> = {
    decisionType: committed.decisionType,
    wyrestormSku: committed.wyrestormSku ?? "none",
    topSkus: committed.topSkus.join("|"),
    rating: String(committed.rating),
    comparableFields: String(committed.comparableFields),
    gapFields: String(committed.gapFields),
    verified: String(committed.verified),
  };
  const currentValues: Record<EngineOutcomeField, string> = {
    decisionType: current.decisionType,
    wyrestormSku: current.wyrestormSku ?? "none",
    topSkus: current.topSkus.join("|"),
    rating: String(current.rating),
    comparableFields: String(current.comparableFields),
    gapFields: String(current.gapFields),
    verified: String(current.verified),
  };
  return ENGINE_OUTCOME_FIELDS
    .filter((field) => committedValues[field] !== currentValues[field])
    .map((field) => ({ field, committed: committedValues[field], current: currentValues[field] }));
}

/** One row in the ledger failed the human review record contract. */
export interface ReviewRecordIssue {
  manufacturer: string;
  sku: string;
  message: string;
}

/** Validate reviewer, review date, evidence and blockers for every ledger row. */
export function decisionReviewRecordIssues(ledger: {
  decisions: CompetitorMatchDecision[];
}): ReviewRecordIssue[] {
  const issues: ReviewRecordIssue[] = [];
  for (const decision of ledger.decisions) {
    const manufacturer = text(decision.competitorManufacturer) || "Unknown";
    const sku = text(decision.competitorSku) || "(missing SKU)";
    const add = (message: string) => issues.push({ manufacturer, sku, message });

    if (decision.reviewStatus === "approved" && decision.decisionType === "review-required") {
      add("A review-required decision cannot be approved.");
    }
    if (!text(decision.reviewer)) {
      add("Decision must record a reviewer.");
    }
    const reviewedAt = text(decision.reviewedAt);
    if (!reviewedAt) {
      add("Decision must record a review date.");
    } else if (Number.isNaN(Date.parse(reviewedAt))) {
      add("Decision review date must be a valid date.");
    }
    if (!Array.isArray(decision.evidence) || decision.evidence.length === 0) {
      add("Decision must carry evidence.");
    } else if (
      decision.evidence.some(
        (entry) => !entry || !text(entry.sourceUrl) || !text(entry.checkedAt),
      )
    ) {
      add("Decision evidence must include a source URL and checked date.");
    } else if (decision.evidence.every(isGeneratedEngineSnapshotEvidence)) {
      add("Decision must carry source evidence.");
    }
    if (!Array.isArray(decision.quoteBlockers) || decision.quoteBlockers.length === 0) {
      add("Decision must carry quote blockers.");
    } else if (decision.quoteBlockers.some((blocker) => !text(blocker))) {
      add("Decision quote blockers must be non-empty text.");
    }
  }
  return issues;
}

export function formatReviewRecordIssues(issues: ReviewRecordIssue[]): string {
  return issues
    .map((issue) => `- ${issue.manufacturer} ${issue.sku}: ${issue.message}`)
    .join("\n");
}

function transportClassFor(row: CompetitorRow): CompareTransportClass {
  return competitorFingerprintIdentity(row).transportClass;
}

function fingerprintIdentityFor(row: CompetitorRow): {
  productClass: string;
  endpointRole: CompareEndpointRole;
} {
  const identity = competitorFingerprintIdentity(row);
  return {
    productClass: identity.productClass,
    endpointRole: identity.endpointRole,
  };
}

function codecFor(row: CompetitorRow): string | null {
  const blob = [row.summary, row.features, row.technology].map(text).join(" ").toLowerCase();
  if (/sdvoe/.test(blob)) return "SDVoE";
  if (/jpeg[\s-]?xs/.test(blob)) return "JPEG XS";
  if (/h\.?265|hevc/.test(blob)) return "H.265";
  if (/h\.?264|avc/.test(blob)) return "H.264";
  if (/\bndi\b/.test(blob)) return "NDI";
  return null;
}

function fingerprintFor(row: CompetitorRow): CompetitorMatchDecision["fingerprint"] {
  const sheet = normalizeCompetitor(row as CompetitorEntry);
  const identity = competitorFingerprintIdentity(row);
  return {
    productClass: identity.productClass,
    endpointRole: identity.endpointRole,
    transportClass: identity.transportClass,
    codec: codecFor(row),
    maxResolution: sheet.maxResolutionLabel || null,
    chroma: sheet.chroma || null,
    hdr: sheet.hdr,
    inputCount: sheet.routedIn ?? null,
    routedOutputCount: sheet.routedOut ?? null,
    mirroredOutputCount: sheet.mirroredOut ?? null,
    loopOutputCount: null,
    usb: sheet.usbVersion ? "USB present" : null,
    audio: sheet.audioOptions.length ? sheet.audioOptions.join(" / ") : null,
    control: sheet.controlOptions.length ? sheet.controlOptions.join(" / ") : null,
    dependencies: [],
    notes: cleanList([row.notes, row.knownLimitations]).slice(0, 6),
  };
}

/** The engine's current decision for one competitor row, fail-closed. */
export async function computeEngineOutcome(brand: string, sku: string): Promise<EngineOutcome> {
  const result = await runSpecShowdown(brand, sku);
  if (result.coverage === "missing") {
    return {
      decisionType: "no-suitable-match",
      wyrestormSku: null,
      topSkus: [],
      rating: 0,
      comparableFields: 0,
      gapFields: 0,
      verified: false,
    };
  }
  if (result.matches.length === 0) {
    return {
      decisionType: "review-required",
      wyrestormSku: null,
      topSkus: [],
      rating: 0,
      comparableFields: 0,
      gapFields: 0,
      verified: false,
    };
  }
  const top = result.matches[0];
  return {
    decisionType: top.decision,
    wyrestormSku: top.sheet.sku,
    topSkus: result.matches.map((match) => match.sheet.sku),
    rating: top.rating,
    comparableFields: top.comparableFields,
    gapFields: top.gapFields,
    verified: result.verified,
  };
}

/** Approved competitor rows from the curated catalogue, in stable order. */
export function approvedCompetitorRows(): CompetitorRow[] {
  const raw = competitorCatalogRaw as CompetitorRow[] | { products?: CompetitorRow[] };
  const rows = Array.isArray(raw) ? raw : (raw.products ?? []);
  return rows
    .filter((row) => text(row.status).toLowerCase() === "approved" && text(row.sku))
    .sort((a, b) => `${text(a.brand)}::${text(a.sku)}`.localeCompare(`${text(b.brand)}::${text(b.sku)}`));
}

function snapshotReviewedAt(value: unknown, fallback: string): string {
  const raw = text(value);
  if (!raw) return fallback;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? fallback : new Date(parsed).toISOString();
}

function snapshotSourceType(value: unknown): "manufacturer" | "datasheet" | "manual" | "distributor" | "review" | "other" {
  const blob = text(value).toLowerCase();
  if (/datasheet|data sheet/.test(blob)) return "datasheet";
  if (/manual|guide/.test(blob)) return "manual";
  if (/manufacturer|official/.test(blob)) return "manufacturer";
  if (/distributor/.test(blob)) return "distributor";
  if (/review/.test(blob)) return "review";
  return "other";
}

export function buildSnapshotDecision(row: CompetitorRow, outcome: EngineOutcome): SnapshotDecision {
  const manufacturer = text(row.brand) || text(row.manufacturer) || "Unknown";
  const sku = text(row.sku);
  const wyrestormSku = outcome.wyrestormSku ?? null;
  const now = new Date().toISOString();
  const reviewedAt = snapshotReviewedAt(row.lastReviewed, now);
  const sourceUrl = text(row.sourceUrl);
  const quoteBlockers = cleanList([row.knownLimitations, row.notes]).slice(0, 2);
  const evidence: CompareDecisionEvidence[] = [
    ...(sourceUrl
      ? [{
          sourceUrl,
          sourceType: snapshotSourceType(row.evidenceSource),
          checkedAt: reviewedAt,
          note: text(row.evidenceSource) || "Catalogue source row.",
        }]
      : []),
    engineSnapshotEvidenceFor(outcome, sourceUrl || ENGINE_SNAPSHOT_EVIDENCE_FALLBACK_URL, now),
  ];
  return {
    id: decisionTargetId(manufacturer, sku, { decisionType: outcome.decisionType, wyrestormSku }),
    competitorManufacturer: manufacturer,
    competitorSku: sku,
    fingerprint: fingerprintFor(row),
    wyrestormSku,
    decisionType: outcome.decisionType,
    // Machine baseline, never a human approval: the runtime only promotes
    // `approved` rows, so these snapshots cannot influence live comparisons.
    // Source-row provenance still records who reviewed the catalogue entry,
    // when, from which source URL, and the known quote blockers.
    reviewStatus: "pending-review",
    reviewer: text(row.reviewer) || "Catalogue source review",
    reviewedAt,
    matchedPoints: [],
    importantDifferences: [],
    dependencies: [],
    quoteBlockers,
    evidence,
    engineSnapshot: outcome,
    createdAt: now,
    updatedAt: now,
  };
}

/** Build the full ledger from the current engine, one decision per approved row. */
export async function buildLedgerFromEngine(): Promise<
  Omit<CompetitorMatchDecisionLedger, "decisions"> & { decisions: SnapshotDecision[] }
> {
  const rows = approvedCompetitorRows();
  const decisions: SnapshotDecision[] = [];
  const concurrency = 12;
  for (let index = 0; index < rows.length; index += concurrency) {
    const batch = rows.slice(index, index + concurrency);
    const outcomes = await Promise.all(
      batch.map((row) => computeEngineOutcome(text(row.brand), text(row.sku))),
    );
    outcomes.forEach((outcome, offset) => {
      decisions.push(buildSnapshotDecision(batch[offset], outcome));
    });
  }
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    decisions,
  };
}

function identityKey(manufacturer: string, sku: string): string {
  return `${text(manufacturer).toLowerCase()}::${text(sku).toUpperCase()}`;
}

interface SnapshotRowOptions {
  rows?: CompetitorRow[];
  computeOutcome?: (brand: string, sku: string) => Promise<EngineOutcome>;
  sourceNotesDirectory?: string;
}

export interface StaleFingerprintNote {
  manufacturer: string;
  sku: string;
  committed: string[];
  current: string[];
}

export interface StaleFingerprintProductClass {
  manufacturer: string;
  sku: string;
  committed: string | null;
  current: string;
}

export interface StaleFingerprintEndpointRole {
  manufacturer: string;
  sku: string;
  committed: CompareEndpointRole | null;
  current: CompareEndpointRole;
}

export interface StaleFingerprintTransport {
  manufacturer: string;
  sku: string;
  committed: CompareTransportClass | null;
  current: CompareTransportClass;
}

export interface StaleArchitectureRecommendation {
  manufacturer: string;
  sku: string;
  targetSku: string;
  sourceCsv: string;
  catalog: string;
}

export interface EngineSnapshotWordingIssue {
  manufacturer: string;
  sku: string;
  surface: "evidence";
  index: number;
  message: string;
}

export type EngineSnapshotEvidenceIssue = EngineSnapshotWordingIssue;

/**
 * Check the generated engine-snapshot evidence entry against the structured
 * engineSnapshot. Hand-written quote blockers and evidence notes are review
 * history and are deliberately not parsed: refresh regenerates this entry
 * from engineSnapshot instead of expecting manual wording edits.
 */
export function engineSnapshotEvidenceIssues(
  decision: SnapshotDecision,
): EngineSnapshotEvidenceIssue[] {
  const outcome = decision.engineSnapshot;
  if (!outcome) return [];
  const manufacturer = text(decision.competitorManufacturer) || "Unknown";
  const sku = text(decision.competitorSku) || "(missing SKU)";
  const evidence = decision.evidence ?? [];
  const index = evidence.findIndex(isGeneratedEngineSnapshotEvidence);
  if (index < 0) {
    return [{
      manufacturer,
      sku,
      surface: "evidence",
      index,
      message: "Missing generated engine snapshot evidence.",
    }];
  }
  const expected = formatEngineSnapshotEvidence(outcome);
  const actual = text(evidence[index]?.note);
  if (actual !== expected) {
    return [{
      manufacturer,
      sku,
      surface: "evidence",
      index,
      message: `Generated engine snapshot evidence is stale; run refresh to regenerate it from engineSnapshot.`,
    }];
  }
  return [];
}

/** Backwards-compatible alias for the generated-evidence check. */
export const engineSnapshotWordingIssues = engineSnapshotEvidenceIssues;

export function formatStaleEngineSnapshotWording(issues: EngineSnapshotWordingIssue[]): string {
  return issues
    .map(
      (issue) =>
        `- ${issue.manufacturer} ${issue.sku} [evidence[${issue.index}]]: ${issue.message}`,
    )
    .join("\n");
}

export const formatStaleEngineSnapshotEvidence = formatStaleEngineSnapshotWording;

function rowManufacturer(row: CompetitorRow): string {
  return text(row.brand) || text(row.manufacturer) || "Unknown";
}

function rowSourceNotes(row: CompetitorRow, sourceNotesByKey: Map<string, string[]>): string[] {
  return (
    sourceNotesByKey.get(identityKey(rowManufacturer(row), text(row.sku))) ?? fingerprintFor(row).notes
  );
}

function recommendationSkuTokens(value: string): string[] {
  return text(value).toUpperCase().match(/[A-Z0-9]+(?:-[A-Z0-9]+)+/g) ?? [];
}

function recommendationNamesTarget(recommendation: string, targetSku: string): boolean {
  const target = compareDecisionTargetSku(targetSku);
  const value = text(recommendation);
  if (!target || !value) return false;
  return value.toUpperCase() === target || recommendationSkuTokens(value).includes(target);
}

function decisionRecommendationIssue(
  manufacturer: string,
  sku: string,
  decision: SnapshotDecision,
  sourceCsvRecommendation: string | undefined,
  catalogRecommendation: unknown,
): StaleArchitectureRecommendation | null {
  const targetSku = compareDecisionTargetSku(decision.wyrestormSku) ?? "";
  const sourceCsv = text(sourceCsvRecommendation);
  const catalog = text(catalogRecommendation);
  if (
    sourceCsv === catalog &&
    recommendationNamesTarget(sourceCsv, targetSku) &&
    recommendationNamesTarget(catalog, targetSku)
  ) {
    return null;
  }
  return {
    manufacturer,
    sku,
    targetSku: targetSku || "(missing)",
    sourceCsv: sourceCsv || "(missing)",
    catalog: catalog || "(missing)",
  };
}

function decisionHasTarget(decision: SnapshotDecision): boolean {
  return compareDecisionTargetSku(decision.wyrestormSku) !== null;
}

function decisionNeedsRecommendationAlignment(decision: SnapshotDecision): boolean {
  return (
    decision.decisionType === "closest-technical-match" ||
    (decision.reviewStatus === "approved" && decisionHasTarget(decision))
  );
}

function sameFingerprintNotes(notes: unknown, source: string[]): boolean {
  const current = cleanList(notes);
  return current.length === source.length && current.every((note, index) => note === source[index]);
}

/**
 * Copy the source CSV notes onto an approved decision. Fingerprint notes
 * carry the evidence text and URLs a rep reads, so an approved row must not
 * keep an older note after the source CSV row moves on.
 */
function syncApprovedFingerprintNotes(
  decision: SnapshotDecision,
  row: CompetitorRow,
  sourceNotesByKey: Map<string, string[]>,
): boolean {
  if (decision.reviewStatus !== "approved" || !decision.fingerprint) return false;
  const notes = rowSourceNotes(row, sourceNotesByKey);
  if (sameFingerprintNotes(decision.fingerprint.notes, notes)) return false;
  decision.fingerprint = { ...decision.fingerprint, notes };
  return true;
}

function syncFingerprintClassification(decision: SnapshotDecision, row: CompetitorRow): boolean {
  if (!decision.fingerprint) return false;
  const identity = fingerprintIdentityFor(row);
  const transportClass = transportClassFor(row);
  if (
    decision.fingerprint.productClass === identity.productClass &&
    decision.fingerprint.endpointRole === identity.endpointRole &&
    decision.fingerprint.transportClass === transportClass
  ) return false;
  decision.fingerprint = {
    ...decision.fingerprint,
    ...identity,
    transportClass,
  };
  return true;
}

function syncEngineSnapshotEvidence(
  decision: SnapshotDecision,
  outcome: EngineOutcome,
  checkedAt: string,
): boolean {
  const evidence = Array.isArray(decision.evidence) ? decision.evidence : [];
  const generatedIndex = evidence.findIndex(isGeneratedEngineSnapshotEvidence);
  const current = generatedIndex >= 0 ? evidence[generatedIndex] : undefined;
  const expectedNote = formatEngineSnapshotEvidence(outcome);
  const humanSource = evidence.find(
    (entry) => !isGeneratedEngineSnapshotEvidence(entry) && text(entry.sourceUrl),
  );
  const sourceUrl =
    text(humanSource?.sourceUrl) ||
    text(current?.sourceUrl) ||
    ENGINE_SNAPSHOT_EVIDENCE_FALLBACK_URL;
  if (current && text(current.note) === expectedNote && text(current.sourceUrl) === sourceUrl) {
    return false;
  }

  const next = engineSnapshotEvidenceFor(outcome, sourceUrl, checkedAt);
  if (generatedIndex >= 0) {
    decision.evidence = evidence
      .map((entry, index) =>
        index === generatedIndex ? { ...entry, ...next } : entry,
      )
      .filter((entry, index) =>
        index === generatedIndex || !isGeneratedEngineSnapshotEvidence(entry),
      );
  } else {
    decision.evidence = [...evidence, next];
  }
  return true;
}

function syncLegacyEngineSnapshotWording(decision: SnapshotDecision): boolean {
  let touched = false;
  if (Array.isArray(decision.quoteBlockers)) {
    const cleaned = Array.from(
      new Set(decision.quoteBlockers.map((blocker) => stripLegacyEngineSnapshotClaims(blocker)).filter(Boolean)),
    );
    if (
      cleaned.length !== decision.quoteBlockers.length ||
      cleaned.some((blocker, index) => blocker !== decision.quoteBlockers[index])
    ) {
      decision.quoteBlockers = cleaned;
      touched = true;
    }
  }
  if (Array.isArray(decision.evidence)) {
    let changed = false;
    const next = decision.evidence.map((entry) => {
      if (isGeneratedEngineSnapshotEvidence(entry)) return entry;
      const note = text(entry.note);
      if (!note) return entry;
      const cleaned = stripLegacyEngineSnapshotClaims(note);
      if (cleaned === note) return entry;
      changed = true;
      return { ...entry, note: cleaned || null };
    });
    if (changed) {
      decision.evidence = next;
      touched = true;
    }
  }
  return touched;
}

/**
 * Re-run the engine over every catalogue row and update the rows whose outcome
 * changed, preserving every other field byte-for-byte - human approvals
 * included. Approved fingerprint notes are also synced from the source CSVs on
 * every refresh, even when the outcome is unchanged, so stale evidence URLs
 * cannot stay in the runtime ledger. Fingerprint product classes and endpoint
 * roles are re-derived from the normalized competitor sheet, and transport
 * classes from the shared classification rules, on every refresh. The
 * generated engine-snapshot evidence entry is regenerated from the structured
 * outcome fields, so snapshot changes never need hand-written wording edits.
 * The committed baseline is
 * the source of truth for what a rep sees; this is the deliberate "engine or data moved" path
 * that the drift gate forces, but without the destructive full rewrite of the
 * plain snapshot writer (which wipes approvals).
 *
 * A structured `reviewedOverride` keeps the reviewed target when the engine
 * moves: the engineSnapshot updates, but top-level target fields and the
 * approval stay intact. Without an override, an APPROVED row whose decision
 * type, target SKU or option set changes is demoted to pending-review: the
 * reviewer approved the old answer, so the new answer must be re-reviewed
 * before it can promote again. A rating drop or an increase in gapFields also
 * demotes an approved row to pending-review. Other metric changes (higher
 * rating, comparableFields changes, fewer gaps) refresh engineSnapshot in place
 * without demoting the approval.
 */
export async function refreshLedgerOutcomes(
  ledger: CompetitorMatchDecisionLedger,
  options: SnapshotRowOptions = {},
): Promise<{
  ledger: CompetitorMatchDecisionLedger;
  changed: Array<{ manufacturer: string; sku: string; from: string; to: string }>;
  approvedDemoted: Array<{ manufacturer: string; sku: string; from: string; to: string }>;
  notesUpdated: Array<{ manufacturer: string; sku: string }>;
  snapshotUpdated: Array<{ manufacturer: string; sku: string; fields: EngineOutcomeField[] }>;
  snapshotEvidenceUpdated: Array<{ manufacturer: string; sku: string }>;
  legacyWordingUpdated: Array<{ manufacturer: string; sku: string }>;
  modified: boolean;
}> {
  const rows = options.rows ?? approvedCompetitorRows();
  const computeOutcome = options.computeOutcome ?? computeEngineOutcome;
  const sourceNotesByKey = readCompetitorSourceNotes(options.sourceNotesDirectory);
  const decisions = [...(ledger.decisions as SnapshotDecision[])];
  const byKey = new Map(decisions.map((decision) => [identityKey(decision.competitorManufacturer, decision.competitorSku), decision]));
  const changed: Array<{ manufacturer: string; sku: string; from: string; to: string }> = [];
  const approvedDemoted: Array<{ manufacturer: string; sku: string; from: string; to: string }> = [];
  const notesUpdated: Array<{ manufacturer: string; sku: string }> = [];
  const snapshotUpdated: Array<{ manufacturer: string; sku: string; fields: EngineOutcomeField[] }> = [];
  const snapshotEvidenceUpdated: Array<{ manufacturer: string; sku: string }> = [];
  const legacyWordingUpdated: Array<{ manufacturer: string; sku: string }> = [];
  const now = new Date().toISOString();
  let modified = false;

  const overrideFailures = decisions.flatMap((decision) => [
    ...reviewedOverrideIssues(decision).map(
      (message) => `${decision.competitorManufacturer} ${decision.competitorSku}: ${message}`,
    ),
    ...(decision.engineSnapshot ? [] : [`${decision.competitorManufacturer} ${decision.competitorSku}: engineSnapshot is required.`]),
    ...(decision.reviewStatus === "approved" && decision.decisionType === "review-required"
      ? [`${decision.competitorManufacturer} ${decision.competitorSku}: a review-required decision cannot be approved.`]
      : []),
  ]);
  if (overrideFailures.length > 0) {
    throw new Error(
      ["Cannot refresh ledger with invalid reviewed overrides or missing engine snapshots:", ...overrideFailures.map((entry) => `- ${entry}`)].join("\n"),
    );
  }

  const concurrency = 12;
  for (let index = 0; index < rows.length; index += concurrency) {
    const batch = rows.slice(index, index + concurrency);
    const outcomes = await Promise.all(
      batch.map((row) => computeOutcome(text(row.brand), text(row.sku))),
    );
    outcomes.forEach((outcome, offset) => {
      const row = batch[offset];
      const manufacturer = rowManufacturer(row);
      const sku = text(row.sku);
      const decision = byKey.get(identityKey(manufacturer, sku));
      if (!decision) {
        changed.push({ manufacturer, sku, from: "(no ledger entry)", to: outcome.decisionType });
        return;
      }

      const notesSynced = syncApprovedFingerprintNotes(decision, row, sourceNotesByKey);
      if (notesSynced) notesUpdated.push({ manufacturer, sku });
      const classificationSynced = syncFingerprintClassification(decision, row);
      const legacyWordingSynced = syncLegacyEngineSnapshotWording(decision);
      if (legacyWordingSynced) legacyWordingUpdated.push({ manufacturer, sku });
      const snapshotEvidenceSynced = syncEngineSnapshotEvidence(decision, outcome, now);
      if (snapshotEvidenceSynced) snapshotEvidenceUpdated.push({ manufacturer, sku });

      const committed = decision.engineSnapshot;
      const engineChanges = engineFieldChanges(committed, outcome);
      const override = decision.reviewedOverride ?? null;
      const wasApproved = decision.reviewStatus === "approved";
      let touched = notesSynced || classificationSynced || legacyWordingSynced || snapshotEvidenceSynced;

      if (override) {
        const desiredId = decisionTargetId(manufacturer, sku, override);
        if (decision.id !== desiredId) {
          decision.id = desiredId;
          touched = true;
        }
      } else if (committed) {
        const sameLeadAndOptions =
          committed.decisionType === outcome.decisionType &&
          (committed.wyrestormSku ?? null) === (outcome.wyrestormSku ?? null) &&
          committed.topSkus.join("|") === outcome.topSkus.join("|");
        const ratingDropped = outcome.rating < committed.rating;
        const extraGap = outcome.gapFields > committed.gapFields;
        let demotionFrom: string | null = null;
        let demotionTo: string | null = null;

        if (!sameLeadAndOptions) {
          const from = `${committed.decisionType}${committed.wyrestormSku ? ` -> ${committed.wyrestormSku}` : ""}`;
          const to = `${outcome.decisionType}${outcome.wyrestormSku ? ` -> ${outcome.wyrestormSku}` : ""}`;
          changed.push({ manufacturer, sku, from, to });
          decision.decisionType = outcome.decisionType;
          decision.wyrestormSku = outcome.wyrestormSku ?? null;
          decision.id = decisionTargetId(manufacturer, sku, {
            decisionType: outcome.decisionType,
            wyrestormSku: outcome.wyrestormSku ?? null,
          });
          touched = true;
          if (wasApproved) {
            demotionFrom = from;
            demotionTo = to;
          }
        } else if (wasApproved && (ratingDropped || extraGap)) {
          const from: string[] = [];
          const to: string[] = [];
          if (ratingDropped) {
            from.push(`rating ${committed.rating}`);
            to.push(`rating ${outcome.rating}`);
          }
          if (extraGap) {
            from.push(`gapFields ${committed.gapFields}`);
            to.push(`gapFields ${outcome.gapFields}`);
          }
          demotionFrom = from.join(", ");
          demotionTo = to.join(", ");
        }

        if (wasApproved && demotionFrom !== null && demotionTo !== null) {
          // The old approval no longer describes the answer a rep would see -
          // demote so the reviewer must re-confirm the new outcome or weaker match.
          // Keep the last reviewer and review date as provenance so every row
          // still carries the review record the gate validates; pending-review
          // alone keeps the row out of runtime promotion.
          approvedDemoted.push({
            manufacturer,
            sku,
            from: demotionFrom,
            to: demotionTo,
          });
          decision.reviewStatus = "pending-review";
          touched = true;
        }
      }

      if (engineChanges.length > 0) {
        decision.engineSnapshot = outcome;
        snapshotUpdated.push({
          manufacturer,
          sku,
          fields: engineChanges.map((change) => change.field),
        });
        touched = true;
      }

      if (touched) {
        decision.updatedAt = now;
        modified = true;
      }
    });
  }

  return { ledger: { ...ledger, updatedAt: modified ? now : ledger.updatedAt, decisions }, changed, approvedDemoted, notesUpdated, snapshotUpdated, snapshotEvidenceUpdated, legacyWordingUpdated, modified };
}

export function readLedgerFile(): CompetitorMatchDecisionLedger {
  return JSON.parse(fs.readFileSync(COMPETITOR_DECISION_LEDGER_PATH, "utf8")) as CompetitorMatchDecisionLedger;
}

export function writeLedgerFile(ledger: CompetitorMatchDecisionLedger): void {
  fs.writeFileSync(COMPETITOR_DECISION_LEDGER_PATH, `${JSON.stringify(ledger, null, 2)}\n`, "utf8");
}

export interface OutcomeFlip {
  manufacturer: string;
  sku: string;
  field: EngineOutcomeField | "missing" | "engineSnapshot";
  committed: string;
  current: string;
}

export interface OverrideIssue {
  manufacturer: string;
  sku: string;
  message: string;
}

/**
 * Compare every approved row's committed baseline against the live engine and
 * check that approved ledger fingerprint notes still match the source CSV notes,
 * fingerprint product classes and endpoint roles still match the normalized
 * competitor sheet, fingerprint transport classes still match the source rows,
 * every closest-technical-match row and approved decision target still matches
 * both the source CSV recommendation and the generated catalog (the field
 * battle cards read), and the generated engine-snapshot evidence entry still
 * matches the committed engineSnapshot.
 * Hand-written blockers and notes are not parsed: snapshot changes regenerate
 * the generated evidence entry on refresh.
 * Reviewed overrides are validated separately so an unstructured target edit
 * cannot hide behind the engine snapshot.
 */
export async function diffLedgerAgainstEngine(
  ledger: CompetitorMatchDecisionLedger,
  options: SnapshotRowOptions = {},
): Promise<{
  flips: OutcomeFlip[];
  staleFingerprintNotes: StaleFingerprintNote[];
  staleFingerprintProductClass: StaleFingerprintProductClass[];
  staleFingerprintEndpointRole: StaleFingerprintEndpointRole[];
  staleFingerprintTransport: StaleFingerprintTransport[];
  staleArchitectureRecommendations: StaleArchitectureRecommendation[];
  staleEngineSnapshotWording: EngineSnapshotWordingIssue[];
  staleEngineSnapshotEvidence: EngineSnapshotEvidenceIssue[];
  overrideErrors: OverrideIssue[];
  reviewRecordIssues: ReviewRecordIssue[];
  approvedCount: number;
  coveredCount: number;
}> {
  const rows = options.rows ?? approvedCompetitorRows();
  const computeOutcome = options.computeOutcome ?? computeEngineOutcome;
  const { notesByKey: sourceNotesByKey, recommendationsByKey: sourceRecommendationsByKey } =
    readCompetitorSourceFields(options.sourceNotesDirectory);
  const byKey = new Map(
    (ledger.decisions as SnapshotDecision[]).map((decision) => [
      `${text(decision.competitorManufacturer).toLowerCase()}::${text(decision.competitorSku).toUpperCase()}`,
      decision,
    ]),
  );

  const flips: OutcomeFlip[] = [];
  const staleFingerprintNotes: StaleFingerprintNote[] = [];
  const staleFingerprintProductClass: StaleFingerprintProductClass[] = [];
  const staleFingerprintEndpointRole: StaleFingerprintEndpointRole[] = [];
  const staleFingerprintTransport: StaleFingerprintTransport[] = [];
  const staleArchitectureRecommendations: StaleArchitectureRecommendation[] = [];
  const staleEngineSnapshotEvidence = (ledger.decisions as SnapshotDecision[]).flatMap(
    (decision) => engineSnapshotEvidenceIssues(decision),
  );
  const staleEngineSnapshotWording = staleEngineSnapshotEvidence;
  const overrideErrors: OverrideIssue[] = [];
  const seenDecisionKeys = new Set<string>();
  const concurrency = 12;
  for (let index = 0; index < rows.length; index += concurrency) {
    const batch = rows.slice(index, index + concurrency);
    const outcomes = await Promise.all(
      batch.map((row) => computeOutcome(text(row.brand), text(row.sku))),
    );
    outcomes.forEach((outcome, offset) => {
      const row = batch[offset];
      const manufacturer = rowManufacturer(row);
      const sku = text(row.sku);
      const lookupKey = `${manufacturer.toLowerCase()}::${sku.toUpperCase()}`;
      const committed = byKey.get(lookupKey);

      if (!committed) {
        flips.push({ manufacturer, sku, field: "missing", committed: "(no ledger entry)", current: outcome.decisionType });
        return;
      }
      seenDecisionKeys.add(lookupKey);

      for (const message of reviewedOverrideIssues(committed)) {
        overrideErrors.push({ manufacturer, sku, message });
      }
      if (decisionNeedsRecommendationAlignment(committed)) {
        const issue = decisionRecommendationIssue(
          manufacturer,
          sku,
          committed,
          sourceRecommendationsByKey.get(identityKey(manufacturer, sku)),
          row.closestWyrestormSkuOrFamily,
        );
        if (issue) staleArchitectureRecommendations.push(issue);
      }
      if (!committed.engineSnapshot) {
        flips.push({ manufacturer, sku, field: "engineSnapshot", committed: "(missing)", current: outcome.decisionType });
        return;
      }

      if (committed.reviewStatus === "approved") {
        const currentNotes = rowSourceNotes(row, sourceNotesByKey);
        const committedNotes = cleanList(committed.fingerprint?.notes);
        if (!sameFingerprintNotes(committedNotes, currentNotes)) {
          staleFingerprintNotes.push({ manufacturer, sku, committed: committedNotes, current: currentNotes });
        }
      }
      const currentIdentity = fingerprintIdentityFor(row);
      const committedProductClass = text(committed.fingerprint?.productClass) || null;
      if (committedProductClass !== currentIdentity.productClass) {
        staleFingerprintProductClass.push({
          manufacturer,
          sku,
          committed: committedProductClass,
          current: currentIdentity.productClass,
        });
      }
      const committedEndpointRole = committed.fingerprint?.endpointRole ?? null;
      if (committedEndpointRole !== currentIdentity.endpointRole) {
        staleFingerprintEndpointRole.push({
          manufacturer,
          sku,
          committed: committedEndpointRole,
          current: currentIdentity.endpointRole,
        });
      }
      const currentTransport = transportClassFor(row);
      const committedTransport = committed.fingerprint?.transportClass ?? null;
      if (committedTransport !== currentTransport) {
        staleFingerprintTransport.push({
          manufacturer,
          sku,
          committed: committedTransport,
          current: currentTransport,
        });
      }

      for (const change of engineFieldChanges(committed.engineSnapshot, outcome)) {
        flips.push({
          manufacturer,
          sku,
          field: change.field,
          committed: change.committed,
          current: change.current,
        });
      }
    });
  }

  for (const [key, committed] of byKey) {
    if (seenDecisionKeys.has(key) || !decisionNeedsRecommendationAlignment(committed)) {
      continue;
    }
    const manufacturer = committed.competitorManufacturer;
    const sku = committed.competitorSku;
    const issue = decisionRecommendationIssue(
      manufacturer,
      sku,
      committed,
      sourceRecommendationsByKey.get(identityKey(manufacturer, sku)),
      "",
    );
    if (issue) staleArchitectureRecommendations.push(issue);
  }

  return {
    flips,
    staleFingerprintNotes,
    staleFingerprintProductClass,
    staleFingerprintEndpointRole,
    staleFingerprintTransport,
    staleArchitectureRecommendations,
    staleEngineSnapshotWording,
    staleEngineSnapshotEvidence,
    overrideErrors,
    reviewRecordIssues: decisionReviewRecordIssues(ledger),
    approvedCount: rows.length,
    coveredCount: byKey.size,
  };
}

export function formatStaleArchitectureRecommendations(
  stale: StaleArchitectureRecommendation[],
): string {
  return stale
    .map(
      (entry) =>
        `- ${entry.manufacturer} ${entry.sku}: ledger target differs from the source CSV recommendation or generated catalog` +
        `\n  ledger target: ${entry.targetSku}` +
        `\n  source CSV: ${entry.sourceCsv}` +
        `\n  generated catalog: ${entry.catalog}`,
    )
    .join("\n");
}

export function formatStaleFingerprintProductClass(stale: StaleFingerprintProductClass[]): string {
  return stale
    .map(
      (entry) =>
        `- ${entry.manufacturer} ${entry.sku}: ledger fingerprint product class differs from the normalized competitor sheet` +
        `\n  ledger: ${entry.committed ?? "(missing)"}` +
        `\n  normalized sheet: ${entry.current}`,
    )
    .join("\n");
}

export function formatStaleFingerprintEndpointRole(stale: StaleFingerprintEndpointRole[]): string {
  return stale
    .map(
      (entry) =>
        `- ${entry.manufacturer} ${entry.sku}: ledger fingerprint endpoint role differs from the normalized competitor sheet` +
        `\n  ledger: ${entry.committed ?? "(missing)"}` +
        `\n  normalized sheet: ${entry.current}`,
    )
    .join("\n");
}

export function formatStaleFingerprintTransport(stale: StaleFingerprintTransport[]): string {
  return stale
    .map(
      (entry) =>
        `- ${entry.manufacturer} ${entry.sku}: ledger fingerprint transport class differs from the source row` +
        `\n  ledger: ${entry.committed ?? "(missing)"}` +
        `\n  source row: ${entry.current}`,
    )
    .join("\n");
}

export function formatStaleFingerprintNotes(stale: StaleFingerprintNote[]): string {
  return stale
    .map(
      (entry) =>
        `- ${entry.manufacturer} ${entry.sku}: ledger fingerprint notes differ from the source CSV notes` +
        `\n  ledger: ${entry.committed.join(" | ")}` +
        `\n  source CSV: ${entry.current.join(" | ")}`,
    )
    .join("\n");
}

export function formatOverrideErrors(issues: OverrideIssue[]): string {
  return issues.map((issue) => `- ${issue.manufacturer} ${issue.sku}: ${issue.message}`).join("\n");
}

export function formatFlips(flips: OutcomeFlip[]): string {
  const lines = flips.map(
    (flip) => `- ${flip.manufacturer} ${flip.sku}: ${flip.field} flipped (${flip.committed} → ${flip.current})`,
  );
  return lines.join("\n");
}

/** The approval register does not change when the current engine result needs review. */
export function pendingOutcomeReviews(flips: OutcomeFlip[]): Array<{ manufacturer: string; sku: string }> {
  const byIdentity = new Map<string, { manufacturer: string; sku: string }>();
  for (const { field, manufacturer, sku } of flips) {
    if (field === "decisionType" || field === "wyrestormSku" || field === "missing" || field === "engineSnapshot") {
      byIdentity.set(`${manufacturer}::${sku}`, { manufacturer, sku });
    }
  }
  return [...byIdentity.values()];
}
