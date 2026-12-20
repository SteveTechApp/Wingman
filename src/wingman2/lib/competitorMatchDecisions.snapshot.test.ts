/**
 * Competitor match decision ledger - snapshot writer and drift gate.
 *
 * With `SNAPSHOT_COMPETITOR_DECISIONS=write` this regenerates the golden
 * baseline (`data/governance/competitor-match-decisions.json`) from the live
 * spec engine - run via `npm run snapshot:competitor-decisions`.
 *
 * Without the env flag it is the gate: it re-runs the engine over every
 * approved competitor row and FAILS LOUDLY on any outcome flip (decision type,
 * lead candidate, or option set), on any approved row missing a baseline, or
 * on approved fingerprint notes that no longer match the source CSV notes.
 * A flip means engine or data changed the answer a rep would see, so the
 * baseline must be re-snapshot deliberately.
 */

import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  buildLedgerFromEngine,
  COMPETITOR_DECISION_REVIEW_PATH,
  diffLedgerAgainstEngine,
  formatFlips,
  formatStaleFingerprintNotes,
  pendingOutcomeReviews,
  readLedgerFile,
  refreshLedgerOutcomes,
  writeLedgerFile,
  type SnapshotDecision,
} from "./competitorMatchDecisionSnapshot";

vi.mock("./productIntelligenceIndexCache", async () => {
  const { fullProductIndexRecords } = await import("./testHelpers/fullProductIndexRecords");
  const index = { products: fullProductIndexRecords };
  return {
    loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
    loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
  };
});

const DECISION_TYPES = new Set([
  "confirmed-equivalent",
  "closest-technical-match",
  "architecture-alternative",
  "review-required",
  "no-suitable-match",
]);

function structuralErrors(ledger: { decisions: SnapshotDecision[] }): string[] {
  const errors: string[] = [];
  const identities = new Set<string>();
  for (const decision of ledger.decisions) {
    const identity = `${decision.competitorManufacturer}::${decision.competitorSku}::${decision.wyrestormSku ?? "none"}`;
    if (identities.has(identity)) errors.push(`duplicate identity: ${identity}`);
    identities.add(identity);
    if (!DECISION_TYPES.has(decision.decisionType)) errors.push(`${identity}: bad decisionType ${decision.decisionType}`);
    if (!["pending-review", "approved"].includes(decision.reviewStatus)) {
      errors.push(`${identity}: snapshot reviewStatus must be pending-review or approved, got ${decision.reviewStatus}`);
    }
    // "Approved" requires a human, mirroring the governed profile contract:
    // an approved decision must name its reviewer, review date, and carry the
    // evidence the reviewer confirmed against. Machine rows stay pending-review.
    if (decision.reviewStatus === "approved") {
      if (!String(decision.reviewer ?? "").trim()) errors.push(`${identity}: approved decision must record a reviewer`);
      if (!String(decision.reviewedAt ?? "").trim()) errors.push(`${identity}: approved decision must record a review date`);
      if (!Array.isArray(decision.evidence) || decision.evidence.length === 0) {
        errors.push(`${identity}: approved decision must carry evidence`);
      }
    }
    if (!decision.fingerprint?.productClass || !decision.fingerprint?.endpointRole || !decision.fingerprint?.transportClass) {
      errors.push(`${identity}: fingerprint incomplete`);
    }
    if (!decision.engineSnapshot) errors.push(`${identity}: missing engineSnapshot`);
    if (decision.decisionType === "no-suitable-match" && decision.wyrestormSku) {
      errors.push(`${identity}: no-match must not carry a WyreStorm SKU`);
    }
  }
  return errors;
}

describe("competitor match decision ledger snapshot", () => {
  it("regenerates the golden baseline from the live engine (write mode)", async () => {
    if (process.env.SNAPSHOT_COMPETITOR_DECISIONS !== "write") {
      return;
    }
    const ledger = await buildLedgerFromEngine();
    const errors = structuralErrors(ledger);
    expect(errors).toEqual([]);
    writeLedgerFile(ledger);
    fs.writeFileSync(COMPETITOR_DECISION_REVIEW_PATH, "[]\n", "utf8");
    console.log(
      `[snapshot] wrote ${ledger.decisions.length} decisions (${ledger.decisions.filter((d) => d.decisionType === "confirmed-equivalent").length} confirmed-equivalent, ` +
        `${ledger.decisions.filter((d) => d.decisionType === "closest-technical-match").length} closest-technical-match, ` +
        `${ledger.decisions.filter((d) => d.decisionType === "architecture-alternative").length} architecture-alternative, ` +
        `${ledger.decisions.filter((d) => d.decisionType === "review-required").length} review-required, ` +
        `${ledger.decisions.filter((d) => d.decisionType === "no-suitable-match").length} no-suitable-match)`,
    );
  });

  it("refreshes changed outcomes in place, preserving human approvals (refresh mode)", async () => {
    if (process.env.SNAPSHOT_COMPETITOR_DECISIONS !== "refresh") {
      return;
    }
    const ledger = readLedgerFile();
    const approvedBefore = ledger.decisions.filter((d) => d.reviewStatus === "approved").length;
    const { ledger: refreshed, changed, approvedDemoted, notesUpdated } = await refreshLedgerOutcomes(ledger);
    const approvalDemotionAccepted = process.env.SNAPSHOT_ALLOW_APPROVAL_DEMOTION === "true";
    if (approvedDemoted.length > 0 && !approvalDemotionAccepted) {
      throw new Error(
        [
          "Refresh moved an approved decision's outcome - the approval must be re-reviewed before it can promote:",
          ...approvedDemoted.map((entry) => `- ${entry.manufacturer} ${entry.sku}: ${entry.from} -> ${entry.to}`),
        ].join("\n"),
      );
    }
    const errors = structuralErrors(refreshed as unknown as { decisions: SnapshotDecision[] });
    expect(errors).toEqual([]);
    writeLedgerFile(refreshed);
    const approvedAfter = refreshed.decisions.filter((d) => d.reviewStatus === "approved").length;
    expect(approvedAfter).toBe(approvedBefore - approvedDemoted.length);
    console.log(`[refresh] updated ${changed.length} outcomes in place, synced ${notesUpdated.length} approved fingerprint notes (${approvedAfter} approvals preserved, ${approvedDemoted.length} returned to pending review)`);
  });

  it("fails loudly when the engine outcome flips or coverage is lost", async () => {
    if (process.env.SNAPSHOT_COMPETITOR_DECISIONS === "write" || process.env.SNAPSHOT_COMPETITOR_DECISIONS === "refresh") {
      return;
    }
    const ledger = readLedgerFile();
    const { flips, staleFingerprintNotes, approvedCount, coveredCount } = await diffLedgerAgainstEngine(ledger);
    const reviewRows = pendingOutcomeReviews(flips);

    if (process.env.SNAPSHOT_COMPETITOR_DECISIONS === "review-register") {
      fs.writeFileSync(COMPETITOR_DECISION_REVIEW_PATH, `${JSON.stringify(reviewRows, null, 2)}\n`, "utf8");
      console.log(`[review-register] ${reviewRows.length} comparisons have a changed lead or decision that needs review.`);
      return;
    }

    expect(
      JSON.parse(fs.readFileSync(COMPETITOR_DECISION_REVIEW_PATH, "utf8")),
      "Refresh the pending review register with node tools/snapshot-competitor-match-decisions.mjs --review-register",
    ).toEqual(reviewRows);

    // The gate's honest failure: every approved row must have a baseline.
    expect(coveredCount, `ledger must cover all ${approvedCount} approved competitor rows`).toBe(approvedCount);

    expect(
      staleFingerprintNotes,
      [
        "Approved ledger fingerprint notes are stale against the source CSV notes. Run `npm run refresh:competitor-decisions` to sync them:",
        formatStaleFingerprintNotes(staleFingerprintNotes),
      ].join("\n"),
    ).toEqual([]);

    // And the engine must still make the exact decisions the baseline records.
    expect(
      flips,
      [
        "Engine outcome flip detected - the answer a rep sees changed. Re-run `npm run snapshot:competitor-decisions` only after reviewing the change:",
        formatFlips(flips),
      ].join("\n"),
    ).toEqual([]);
  });
});
