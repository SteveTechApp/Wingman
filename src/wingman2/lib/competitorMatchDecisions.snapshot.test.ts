/**
 * Competitor match decision ledger - snapshot writer and drift gate.
 *
 * With `SNAPSHOT_COMPETITOR_DECISIONS=write` this regenerates the golden
 * baseline (`data/governance/competitor-match-decisions.json`) from the live
 * spec engine - run via `npm run snapshot:competitor-decisions`.
 *
 * Without the env flag it is the gate: it re-runs the engine over every
 * approved competitor row and FAILS LOUDLY on any outcome flip (decision type,
 * lead candidate, option set, rating drop or extra gap), on any approved row
 * missing a baseline, on any ledger row missing a reviewer, review date,
 * evidence or quote blockers, on approved fingerprint notes that no longer
 * match the source CSV notes, on fingerprint product classes or endpoint roles
 * that no longer match the normalized competitor sheet, on any
 * closest-technical-match row or approved ledger target whose source CSV
 * recommendation or generated catalog no longer matches and names that target,
 * or on generated engine-snapshot evidence that no longer matches its
 * engineSnapshot. Hand-written blockers and notes are not regex-validated;
 * refresh regenerates the generated evidence entry instead.
 * A flip means engine or data changed the answer a rep would see, so the
 * baseline must be re-snapshot deliberately.
 */

import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { CompetitorMatchDecision } from "./competitorMatchDecisionLedger";
import {
  buildLedgerFromEngine,
  COMPETITOR_DECISION_REVIEW_PATH,
  decisionReviewRecordIssues,
  diffLedgerAgainstEngine,
  formatFlips,
  formatOverrideErrors,
  formatReviewRecordIssues,
  formatStaleArchitectureRecommendations,
  formatStaleEngineSnapshotWording,
  formatStaleFingerprintEndpointRole,
  formatStaleFingerprintNotes,
  formatStaleFingerprintProductClass,
  formatStaleFingerprintTransport,
  pendingOutcomeReviews,
  readLedgerFile,
  refreshLedgerOutcomes,
  reviewedOverrideIssues,
  writeLedgerFile,
  type EngineOutcome,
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

function structuralErrors(ledger: {
  decisions: Array<CompetitorMatchDecision & { engineSnapshot?: EngineOutcome }>;
}): string[] {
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
    if (!decision.fingerprint?.productClass || !decision.fingerprint?.endpointRole || !decision.fingerprint?.transportClass) {
      errors.push(`${identity}: fingerprint incomplete`);
    }
    if (!decision.engineSnapshot) errors.push(`${identity}: missing engineSnapshot`);
    if (decision.decisionType === "review-required" && decision.reviewStatus === "approved") {
      errors.push(`${identity}: review-required decision cannot be approved`);
    }
    for (const message of reviewedOverrideIssues(decision)) {
      errors.push(`${identity}: ${message}`);
    }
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
    const reviewIssues = decisionReviewRecordIssues(ledger);
    expect(reviewIssues, formatReviewRecordIssues(reviewIssues)).toEqual([]);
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
    const { ledger: refreshed, changed, approvedDemoted, notesUpdated, snapshotUpdated, snapshotEvidenceUpdated, legacyWordingUpdated, modified } = await refreshLedgerOutcomes(ledger);
    const approvalDemotionAccepted = process.env.SNAPSHOT_ALLOW_APPROVAL_DEMOTION === "true";
    if (approvedDemoted.length > 0 && !approvalDemotionAccepted) {
      throw new Error(
        [
          "Refresh moved an approved decision's outcome - the approval must be re-reviewed before it can promote. Review each row, then rerun `npm run refresh:competitor-decisions -- --accept-demotions`:",
          ...approvedDemoted.map((entry) => `- ${entry.manufacturer} ${entry.sku}: ${entry.from} -> ${entry.to}`),
        ].join("\n"),
      );
    }
    const errors = structuralErrors(refreshed as unknown as { decisions: SnapshotDecision[] });
    expect(errors).toEqual([]);
    const reviewIssues = decisionReviewRecordIssues(refreshed);
    expect(reviewIssues, formatReviewRecordIssues(reviewIssues)).toEqual([]);
    if (modified) writeLedgerFile(refreshed);
    const approvedAfter = refreshed.decisions.filter((d) => d.reviewStatus === "approved").length;
    expect(approvedAfter).toBe(approvedBefore - approvedDemoted.length);
    const summary = modified
      ? `updated ${changed.length} outcomes in place, refreshed ${snapshotUpdated.length} engine snapshots, synced ${notesUpdated.length} approved fingerprint notes, cleaned ${legacyWordingUpdated.length} legacy snapshot wording rows, regenerated ${snapshotEvidenceUpdated.length} snapshot evidence entries`
      : "no ledger changes needed";
    console.log(`[refresh] ${summary} (${approvedAfter} approvals preserved, ${approvedDemoted.length} returned to pending review)`);
  });

  it("fails loudly when the engine outcome flips or coverage is lost", { timeout: 60_000 }, async () => {
    if (process.env.SNAPSHOT_COMPETITOR_DECISIONS === "write" || process.env.SNAPSHOT_COMPETITOR_DECISIONS === "refresh") {
      return;
    }
    const ledger = readLedgerFile();
    const {
      flips,
      staleFingerprintNotes,
      staleFingerprintProductClass,
      staleFingerprintEndpointRole,
      staleFingerprintTransport,
      staleArchitectureRecommendations,
      staleEngineSnapshotWording,
      overrideErrors,
      reviewRecordIssues,
      approvedCount,
      coveredCount,
    } = await diffLedgerAgainstEngine(ledger);
    const reviewRows = pendingOutcomeReviews(flips);

    if (process.env.SNAPSHOT_COMPETITOR_DECISIONS === "review-register") {
      fs.writeFileSync(COMPETITOR_DECISION_REVIEW_PATH, `${JSON.stringify(reviewRows, null, 2)}\n`, "utf8");
      console.log(`[review-register] ${reviewRows.length} comparisons have a changed lead or decision that needs review.`);
      return;
    }

    if (process.env.SNAPSHOT_REFRESH_VERIFY !== "true") {
      expect(
        JSON.parse(fs.readFileSync(COMPETITOR_DECISION_REVIEW_PATH, "utf8")),
        "Refresh the pending review register with node tools/snapshot-competitor-match-decisions.mjs --review-register",
      ).toEqual(reviewRows);
    }

    // The gate's honest failure: every approved row must have a baseline.
    expect(coveredCount, `ledger must cover all ${approvedCount} approved competitor rows`).toBe(approvedCount);

    const structural = structuralErrors(ledger);
    expect(
      structural,
      ["Ledger structural validation failed:", ...structural.map((entry) => `- ${entry}`)].join("\n"),
    ).toEqual([]);

    expect(
      reviewRecordIssues,
      [
        "Every ledger row must record its reviewer, review date, evidence and quote blockers:",
        formatReviewRecordIssues(reviewRecordIssues),
      ].join("\n"),
    ).toEqual([]);

    expect(
      overrideErrors,
      [
        "Reviewed override validation failed. Fix the structured override or use `npm run refresh:competitor-decisions` for engine-only field updates:",
        formatOverrideErrors(overrideErrors),
      ].join("\n"),
    ).toEqual([]);

    expect(
      staleFingerprintNotes,
      [
        "Approved ledger fingerprint notes are stale against the source CSV notes. Run `npm run refresh:competitor-decisions` to sync them:",
        formatStaleFingerprintNotes(staleFingerprintNotes),
      ].join("\n"),
    ).toEqual([]);

    expect(
      staleFingerprintProductClass,
      [
        "Ledger fingerprint product classes are stale against the normalized competitor sheet. Run `npm run refresh:competitor-decisions` to sync them:",
        formatStaleFingerprintProductClass(staleFingerprintProductClass),
      ].join("\n"),
    ).toEqual([]);

    expect(
      staleFingerprintEndpointRole,
      [
        "Ledger fingerprint endpoint roles are stale against the normalized competitor sheet. Run `npm run refresh:competitor-decisions` to sync them:",
        formatStaleFingerprintEndpointRole(staleFingerprintEndpointRole),
      ].join("\n"),
    ).toEqual([]);

    expect(
      staleFingerprintTransport,
      [
        "Ledger fingerprint transport classes are stale against the source rows. Run `npm run refresh:competitor-decisions` to sync them:",
        formatStaleFingerprintTransport(staleFingerprintTransport),
      ].join("\n"),
    ).toEqual([]);

    expect(
      staleArchitectureRecommendations,
      [
        "Closest-technical-match rows or approved ledger rows with a target do not match the source CSV recommendation or generated catalog. Align `closest_wyrestorm_sku_or_family` in the source CSV and run `npm run data:canonical-products`, or amend the ledger target:",
        formatStaleArchitectureRecommendations(staleArchitectureRecommendations),
      ].join("\n"),
    ).toEqual([]);

    expect(
      staleEngineSnapshotWording,
      [
        "Generated engine snapshot evidence is missing or stale against engineSnapshot. Run `npm run refresh:competitor-decisions` to regenerate it:",
        formatStaleEngineSnapshotWording(staleEngineSnapshotWording),
      ].join("\n"),
    ).toEqual([]);

    // And the engine must still make the exact decisions the baseline records.
    expect(
      flips,
      [
        "Engine outcome drift detected - an answer, option set or recorded metric changed. Run `npm run refresh:competitor-decisions` to update engine snapshots in place, or `npm run snapshot:competitor-decisions` only after reviewing an answer change:",
        formatFlips(flips),
      ].join("\n"),
    ).toEqual([]);
  });

  it("rejects ledger rows that are both approved and review-required", async () => {
    const ledger = readLedgerFile();
    const row = ledger.decisions.find(
      (decision) => decision.decisionType === "review-required",
    ) as SnapshotDecision | undefined;
    expect(row).toBeTruthy();
    const invalid: SnapshotDecision = {
      ...row!,
      reviewStatus: "approved",
      engineSnapshot: {
        ...row!.engineSnapshot,
        decisionType: "review-required",
        wyrestormSku: null,
      },
    };
    const invalidLedger = { version: 1 as const, updatedAt: ledger.updatedAt, decisions: [invalid] };

    expect(structuralErrors(invalidLedger).join("\n")).toContain(
      "review-required decision cannot be approved",
    );
    expect(formatReviewRecordIssues(decisionReviewRecordIssues(invalidLedger))).toContain(
      "A review-required decision cannot be approved.",
    );
    await expect(
      refreshLedgerOutcomes(invalidLedger, { rows: [] }),
    ).rejects.toThrow(/review-required decision cannot be approved/i);
  });
});
