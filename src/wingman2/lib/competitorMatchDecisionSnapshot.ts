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
import { normaliseProductTechnology } from "./technologyNormalizer";
import {
  cleanList,
  readCompetitorSourceFields,
  readCompetitorSourceNotes,
} from "./competitorMatchDecisionSnapshotSources";
import {
  compareDecisionTargetSku,
  decisionTargetId,
  reviewedOverrideErrors,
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

/** Render the canonical snapshot wording from the structured engine outcome. */
export function formatEngineSnapshotWording(outcome: EngineOutcome): string {
  const rating = Number.isInteger(outcome.rating) ? outcome.rating : Math.round(outcome.rating * 100);
  const target = outcome.wyrestormSku
    ? `${outcome.decisionType} -> ${outcome.wyrestormSku}`
    : outcome.decisionType;
  const gaps = outcome.gapFields === 1 ? "gap" : "gaps";
  return `${target} (${rating}% on ${outcome.comparableFields} verified fields, ${outcome.gapFields} ${gaps})`;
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
  };
  const currentValues: Record<EngineOutcomeField, string> = {
    decisionType: current.decisionType,
    wyrestormSku: current.wyrestormSku ?? "none",
    topSkus: current.topSkus.join("|"),
    rating: String(current.rating),
    comparableFields: String(current.comparableFields),
    gapFields: String(current.gapFields),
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

function endpointRoleFor(row: CompetitorRow): CompareEndpointRole {
  const blob = [row.category, row.role, row.technology, row.subcategory, row.summary]
    .map(text)
    .join(" ")
    .toLowerCase();
  if (/transceiver|encoder\/decoder|\btrx\b/.test(blob)) return "transceiver";
  if (/matrix/.test(blob)) return "matrix";
  // A wireless conferencing / presentation hub is the room-side receiving unit
  // of the casting system (ClickShare hub vs the laptop-side button/dongle),
  // mirroring the base catalogue rows labelled "receiver / hub".
  if (/\bhub\b/.test(blob) && /wireless|conferencing|presentation/.test(blob) && !/peripheral/.test(blob)) return "receiver";
  if (/switcher|presentation/.test(blob)) return "switcher";
  if (/encoder|transmitter|\btx\b/.test(blob)) return "transmitter";
  if (/decoder|receiver|\brx\b/.test(blob)) return "receiver";
  if (/extender/.test(blob)) return "extender-kit";
  if (/processor|multiview|video wall/.test(blob)) return "processor";
  if (/controller|control system/.test(blob)) return "controller";
  if (/accessory|cable|mount|power supply/.test(blob)) return "accessory";
  return "unknown";
}

function transportClassFor(row: CompetitorRow): CompareTransportClass {
  const blob = [row.technology, row.transport, row.category, row.summary]
    .map(text)
    .join(" ")
    .toLowerCase();
  const technologyProfile = normaliseProductTechnology({
    manufacturer: text(row.brand) || text(row.manufacturer),
    sku: text(row.sku),
    model: text(row.model) || text(row.name),
    family: text(row.family),
    productClass: text(row.category),
    transport: text(row.transport),
    technology: text(row.technology),
    summary: text(row.summary),
    features: row.features,
    specs: row.specs,
  });
  if (technologyProfile.vendorTechnology === "Extron DTP") {
    if (
      technologyProfile.canonicalTransport === "HDBaseT" &&
      technologyProfile.standardRelationship !== "proprietary"
    ) {
      return "hdbaset";
    }
    const declaredDtp = [
      row.transport,
      row.category,
      row.technology,
      row.sku,
      row.model,
      row.name,
    ]
      .map(text)
      .join(" ");
    if (
      technologyProfile.standardRelationship === "proprietary" &&
      /\bdtp[23]?\b/i.test(declaredDtp)
    ) {
      return "dtp";
    }
  }
  const transportBlob = text(row.transport).toLowerCase();
  if (
    /\b10\s*g(?:b(?:e|ps)?)?\b/.test(transportBlob) ||
    /\b10\s*g(?:be|bps)?\b|\bsdvoe\b/.test(blob) ||
    technologyProfile.networkClass === "10GbE"
  ) {
    return "avoip-10g";
  }
  if (/\b1\s*g(?:be|bps)?\b|\bavoip\b|networkhd|jpeg[\s-]?xs|h\.?26[45]|\bndi\b/.test(blob)) return "avoip-1g";
  if (/hdbaset|hdbt|tps/.test(blob)) return "hdbaset";
  if (/usb/.test(blob) && /hdmi|video|hdbaset|wireless/.test(blob)) return "hybrid";
  if (/usb/.test(blob)) return "usb";
  if (/hdmi/.test(blob)) return "hdmi";
  return "unknown";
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
  const summary = text(row.summary);
  const specs = (row.specs ?? {}) as Record<string, unknown>;
  const video = (specs.video ?? {}) as Record<string, unknown>;
  const inputCount = Number(row.routedInputCount ?? row.matrixInputs ?? specs.matrixInputs);
  const routedOutputCount = Number(row.routedOutputCount ?? row.matrixOutputs ?? specs.matrixOutputs);
  const control = Array.isArray(row.control) ? (row.control as unknown[]).map(text) : [];
  const audio = Array.isArray(row.audio) ? (row.audio as unknown[]).map(text) : [];
  const blob = [summary, ...audio, ...(Array.isArray(row.features) ? (row.features as unknown[]).map(text) : [])].join(" ");

  return {
    productClass: text(row.category) || "Unknown product class",
    endpointRole: endpointRoleFor(row),
    transportClass: transportClassFor(row),
    codec: codecFor(row),
    maxResolution: text(video.maxResolution || row.video ? (row.video as Record<string, unknown>).maxResolution : "") || null,
    chroma: text(video.chroma) || null,
    hdr: /hdr|dolby vision/i.test(blob) ? true : null,
    inputCount: Number.isFinite(inputCount) && inputCount > 0 ? inputCount : null,
    routedOutputCount: Number.isFinite(routedOutputCount) && routedOutputCount > 0 ? routedOutputCount : null,
    mirroredOutputCount: null,
    loopOutputCount: null,
    usb: /usb/i.test(blob) ? "USB present" : null,
    audio: audio.length ? audio.join(" / ") : null,
    control: control.length ? control.join(" / ") : null,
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
    evidence: sourceUrl
      ? [
          {
            sourceUrl,
            sourceType: snapshotSourceType(row.evidenceSource),
            checkedAt: reviewedAt,
            note: text(row.evidenceSource) || "Catalogue source row.",
          },
        ]
      : [],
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
  surface: "blocker" | "evidence";
  index: number;
  message: string;
}

const DECISION_TYPE_WORDING = "confirmed-equivalent|closest-technical-match|architecture-alternative|review-required|no-suitable-match";
const SKU_WORDING =
  "(?=[A-Z0-9/.-]*[A-Z])(?=[A-Z0-9/.-]*[0-9])(?=[A-Z0-9/.-]{3,})(?=[A-Z0-9/.-]*-)[A-Z0-9][A-Z0-9/-]*(?:\\.[A-Z0-9/-]+)*";

function comparableSku(value: unknown): string | null {
  const normalised = compareDecisionTargetSku(value);
  return normalised ? normalised.toUpperCase() : null;
}

function wordingSku(value: string): string | null {
  const token = value.trim().replace(/[.,;:)\]]+$/g, "").toUpperCase();
  if (
    !/^[A-Z0-9][A-Z0-9._/-]*$/.test(token) ||
    token.length < 3 ||
    !/[0-9]/.test(token) ||
    !/[A-Z]/.test(token)
  ) {
    return null;
  }
  return token;
}

function snapshotRating(outcome: EngineOutcome): number {
  return Number.isInteger(outcome.rating) ? outcome.rating : Math.round(outcome.rating * 100);
}

/**
 * Check every engine-snapshot sentence in a decision's quote blockers and
 * evidence notes against its structured engineSnapshot. Hand-written prose
 * survives an engine refresh, so an old lead, rating, field count, gap count
 * or top shortlist must be caught here instead of drifting away from the data.
 */
function engineSnapshotTextIssues(outcome: EngineOutcome, sourceText: string): string[] {
  const expectedDecision = text(outcome.decisionType).toLowerCase();
  const expectedLead = comparableSku(outcome.wyrestormSku);
  const expectedRating = snapshotRating(outcome);
  const expectedShortlist = outcome.topSkus.join(", ");
  const messages = new Set<string>();
  const checkDecision = (value: string, claim: string) => {
    if (value.toLowerCase() !== expectedDecision) {
      messages.add(
        `Decision type wording "${claim}" does not match engineSnapshot decisionType "${outcome.decisionType}".`,
      );
    }
  };
  const checkLead = (value: string, claim: string) => {
    const sku = wordingSku(value);
    if (!sku) return;
    if (sku !== expectedLead) {
      messages.add(
        `Lead wording "${claim}" does not match engineSnapshot lead "${outcome.wyrestormSku ?? "none"}".`,
      );
    }
  };
  const checkRating = (value: number, claim: string) => {
    if (value !== expectedRating) {
      messages.add(`Rating wording "${claim}" does not match engineSnapshot rating ${expectedRating}%.`);
    }
  };
  const checkFields = (value: number, claim: string) => {
    if (value !== outcome.comparableFields) {
      messages.add(
        `Field count wording "${claim}" does not match engineSnapshot comparableFields ${outcome.comparableFields}.`,
      );
    }
  };
  const checkGaps = (value: number, claim: string) => {
    if (value !== outcome.gapFields) {
      messages.add(
        `Gap count wording "${claim}" does not match engineSnapshot gapFields ${outcome.gapFields}.`,
      );
    }
  };

  // Decision -> SKU claims. Ignore the old side of a documented transition
  // ("reclassified away from closest-technical-match -> EX-100-KVM-H2 to
  // architecture-alternative -> RX3-100"); the destination is still checked.
  const transitionPattern = new RegExp(
    `\\b(?:away\\s+)?from\\s+(?:${DECISION_TYPE_WORDING})\\s*(?:->|→)\\s*${SKU_WORDING}\\s+to\\s+`,
    "gi",
  );
  const transitionRanges = [...sourceText.matchAll(transitionPattern)].map((match) => [
    match.index ?? 0,
    (match.index ?? 0) + match[0].length,
  ]);
  const inTransition = (index: number) =>
    transitionRanges.some(([start, end]) => index >= start && index < end);

  // A reviewed override names the human target, not the engine snapshot. Skip
  // only its own clause; an engine claim in the same sentence is still checked.
  const inReviewedOverrideClause = (index: number) => {
    const clauseStart = Math.max(
      sourceText.lastIndexOf(".", index),
      sourceText.lastIndexOf(";", index),
      sourceText.lastIndexOf("\n", index),
    ) + 1;
    const clauseBefore = sourceText.slice(clauseStart, index);
    return (
      /reviewedOverride|reviewed override|reviewed target|reviewed decision/i.test(clauseBefore) &&
      !/\bengine\b|\bsnapshot\b/i.test(clauseBefore)
    );
  };
  const decisionArrowPattern = new RegExp(
    `\\b(${DECISION_TYPE_WORDING})\\s*(?:->|→)\\s*(${SKU_WORDING})`,
    "gi",
  );
  for (const match of sourceText.matchAll(decisionArrowPattern)) {
    const index = match.index ?? 0;
    if (inTransition(index) || inReviewedOverrideClause(index)) continue;
    checkDecision(match[1], match[0]);
    checkLead(match[2], match[0]);
  }
  for (const match of sourceText.matchAll(
    new RegExp(`\\b(?:remains|stays|is)\\s+(${DECISION_TYPE_WORDING})\\s+to\\s+(${SKU_WORDING})`, "gi"),
  )) {
    if (inReviewedOverrideClause(match.index ?? 0)) continue;
    checkDecision(match[1], match[0]);
    checkLead(match[2], match[0]);
  }
  for (const match of sourceText.matchAll(
    new RegExp(
      `\\b(${DECISION_TYPE_WORDING})\\s+from\\s+${SKU_WORDING}\\s+to\\s+(${SKU_WORDING})`,
      "gi",
    ),
  )) {
    if (inReviewedOverrideClause(match.index ?? 0)) continue;
    checkDecision(match[1], match[0]);
    checkLead(match[2], match[0]);
  }
  for (const match of sourceText.matchAll(
    new RegExp(`\\b(?:decision|outcome|snapshot)\\s+(?:is|remains|stays|returned to)\\s+(${DECISION_TYPE_WORDING})\\b`, "gi"),
  )) {
    if (inReviewedOverrideClause(match.index ?? 0)) continue;
    checkDecision(match[1], match[0]);
  }

  // Lead claims that are not written with a decision-type arrow.
  for (const match of sourceText.matchAll(
    new RegExp(`\\blead\\s+changed\\s+from\\s+${SKU_WORDING}\\s+to\\s+(${SKU_WORDING})`, "g"),
  )) {
    checkLead(match[1], match[0]);
  }
  for (const match of sourceText.matchAll(
    new RegExp(`\\blead\\s+(?:is|remains|stays)(?:\\s+now)?\\s+(${SKU_WORDING})`, "g"),
  )) {
    checkLead(match[1], match[0]);
  }
  for (const match of sourceText.matchAll(
    new RegExp(`\\blead\\s+(${SKU_WORDING})\\s+(?:is|remains|stays)\\b`, "g"),
  )) {
    checkLead(match[1], match[0]);
  }
  for (const match of sourceText.matchAll(
    new RegExp(`\\bleads?\\s+(?:with|by)\\s+(${SKU_WORDING})`, "g"),
  )) {
    checkLead(match[1], match[0]);
  }
  // Short forms such as "engine tie lead MX-0808-KIT-V2:" or "engine lead
  // MX-1616-SCL is an empty chassis".
  for (const match of sourceText.matchAll(
    new RegExp(`\\blead\\s+(${SKU_WORDING})(?![A-Z0-9/.-])(?!\\s+(?:is|remains|stays)\\b)`, "g"),
  )) {
    checkLead(match[1], match[0]);
  }

  // Top shortlist claim, if present, must match the recorded topSkus order.
  for (const match of sourceText.matchAll(
    new RegExp(`\\btop(?:\\s+shortlist)?(?:\\s+(?:is(?:\\s+now)?|now))?\\s*[:\\-]?\\s*(${SKU_WORDING}(?:\\s*,\\s*${SKU_WORDING})*(?:\\s+and\\s+${SKU_WORDING})?)`, "g"),
  )) {
    const listed = match[1]
      .split(/\s*,\s*|\s+and\s+/i)
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (listed.join(", ") !== expectedShortlist) {
      messages.add(
        `Top shortlist wording "${listed.join(", ")}" does not match engineSnapshot topSkus "${expectedShortlist}".`,
      );
    }
  }

  // Rating / field / gap claims in common snapshot phrasings.
  for (const match of sourceText.matchAll(
    /\b(\d{1,3})%\s*(?:on|over)?\s*(\d+)\s+(?:verified|comparable)\s+fields?(?:[,\s]+(\d+)\s+gaps?)?/gi,
  )) {
    checkRating(Number(match[1]), match[0]);
    checkFields(Number(match[2]), match[0]);
    if (match[3] !== undefined) checkGaps(Number(match[3]), match[0]);
  }
  for (const match of sourceText.matchAll(
    /\brating\s+(\d{1,3})\b[^.;()]{0,60}?\b(\d+)\s+(?:comparable|verified)\s+fields?(?:[^.;()]{0,25}?\b(\d+)\s+gaps?)?/gi,
  )) {
    checkRating(Number(match[1]), match[0]);
    checkFields(Number(match[2]), match[0]);
    if (match[3] !== undefined) checkGaps(Number(match[3]), match[0]);
  }
  for (const match of sourceText.matchAll(/\b(\d{1,3})\/100,\s*(\d+)\s+gap fields?/gi)) {
    checkRating(Number(match[1]), match[0]);
    checkGaps(Number(match[2]), match[0]);
  }
  // Bare NN/100 ratings (e.g. "current 40/100 lead"), ignoring network speed
  // notation such as "10/100 Ethernet" and "10/100/1000".
  for (const match of sourceText.matchAll(
    /\b(\d{1,3})\/100\b(?!\s*(?:,\s*\d+\s+gap fields?|Ethernet|Base|Mbps|Gbps|network|\/))/gi,
  )) {
    checkRating(Number(match[1]), match[0]);
  }
  for (const match of sourceText.matchAll(/\bengine\s+snapshot\s+shows\s+(\d+)\s+gaps?/gi)) {
    checkGaps(Number(match[1]), match[0]);
  }

  return [...messages];
}

/** Validate snapshot wording in every quote blocker and evidence note. */
export function engineSnapshotWordingIssues(
  decision: SnapshotDecision,
): EngineSnapshotWordingIssue[] {
  const outcome = decision.engineSnapshot;
  if (!outcome) return [];
  const manufacturer = text(decision.competitorManufacturer) || "Unknown";
  const sku = text(decision.competitorSku) || "(missing SKU)";
  const issues: EngineSnapshotWordingIssue[] = [];
  for (const [index, blocker] of (decision.quoteBlockers ?? []).entries()) {
    for (const message of engineSnapshotTextIssues(outcome, text(blocker))) {
      issues.push({ manufacturer, sku, surface: "blocker", index, message });
    }
  }
  for (const [index, evidence] of (decision.evidence ?? []).entries()) {
    for (const message of engineSnapshotTextIssues(outcome, text(evidence?.note))) {
      issues.push({ manufacturer, sku, surface: "evidence", index, message });
    }
  }
  return issues;
}

export function formatStaleEngineSnapshotWording(issues: EngineSnapshotWordingIssue[]): string {
  return issues
    .map(
      (issue) =>
        `- ${issue.manufacturer} ${issue.sku} [${issue.surface === "blocker" ? "quoteBlockers" : "evidence"}[${issue.index}]]: ${issue.message}`,
    )
    .join("\n");
}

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

function architectureRecommendationIssue(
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

function syncFingerprintTransport(decision: SnapshotDecision, row: CompetitorRow): boolean {
  if (!decision.fingerprint) return false;
  const transportClass = transportClassFor(row);
  if (decision.fingerprint.transportClass === transportClass) return false;
  decision.fingerprint = { ...decision.fingerprint, transportClass };
  return true;
}

/**
 * Re-run the engine over every catalogue row and update the rows whose outcome
 * changed, preserving every other field byte-for-byte - human approvals
 * included. Approved fingerprint notes are also synced from the source CSVs on
 * every refresh, even when the outcome is unchanged, so stale evidence URLs
 * cannot stay in the runtime ledger. Fingerprint transport classes are also
 * re-derived from the current row on every refresh. The committed baseline is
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
  const now = new Date().toISOString();

  const overrideFailures = decisions.flatMap((decision) => [
    ...reviewedOverrideIssues(decision).map(
      (message) => `${decision.competitorManufacturer} ${decision.competitorSku}: ${message}`,
    ),
    ...(decision.engineSnapshot ? [] : [`${decision.competitorManufacturer} ${decision.competitorSku}: engineSnapshot is required.`]),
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
      const transportSynced = syncFingerprintTransport(decision, row);

      const committed = decision.engineSnapshot;
      const engineChanges = engineFieldChanges(committed, outcome);
      const override = decision.reviewedOverride ?? null;
      const wasApproved = decision.reviewStatus === "approved";
      let touched = notesSynced || transportSynced;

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

      if (touched) decision.updatedAt = now;
    });
  }

  return { ledger: { ...ledger, updatedAt: now, decisions }, changed, approvedDemoted, notesUpdated, snapshotUpdated };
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
 * fingerprint transport classes still match the source rows, reviewed
 * architecture-alternative targets still match both the source CSV
 * recommendation and the generated catalog, and snapshot wording in every
 * quote blocker and evidence note still matches the committed engineSnapshot.
 * Reviewed overrides are validated separately so an unstructured target edit
 * cannot hide behind the engine snapshot.
 */
export async function diffLedgerAgainstEngine(
  ledger: CompetitorMatchDecisionLedger,
  options: SnapshotRowOptions = {},
): Promise<{
  flips: OutcomeFlip[];
  staleFingerprintNotes: StaleFingerprintNote[];
  staleFingerprintTransport: StaleFingerprintTransport[];
  staleArchitectureRecommendations: StaleArchitectureRecommendation[];
  staleEngineSnapshotWording: EngineSnapshotWordingIssue[];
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
  const staleFingerprintTransport: StaleFingerprintTransport[] = [];
  const staleArchitectureRecommendations: StaleArchitectureRecommendation[] = [];
  const staleEngineSnapshotWording = (ledger.decisions as SnapshotDecision[]).flatMap(
    (decision) => engineSnapshotWordingIssues(decision),
  );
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
      if (committed.reviewStatus === "approved" && committed.decisionType === "architecture-alternative") {
        const issue = architectureRecommendationIssue(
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
    if (
      seenDecisionKeys.has(key) ||
      committed.reviewStatus !== "approved" ||
      committed.decisionType !== "architecture-alternative"
    ) {
      continue;
    }
    const manufacturer = committed.competitorManufacturer;
    const sku = committed.competitorSku;
    const issue = architectureRecommendationIssue(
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
    staleFingerprintTransport,
    staleArchitectureRecommendations,
    staleEngineSnapshotWording,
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
        `- ${entry.manufacturer} ${entry.sku}: reviewed architecture-alternative target differs from the source CSV recommendation or generated catalog` +
        `\n  reviewed target: ${entry.targetSku}` +
        `\n  source CSV: ${entry.sourceCsv}` +
        `\n  generated catalog: ${entry.catalog}`,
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
