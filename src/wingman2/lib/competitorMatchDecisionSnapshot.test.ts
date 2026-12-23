import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ENGINE_SNAPSHOT_EVIDENCE_FALLBACK_URL,
  buildSnapshotDecision,
  decisionReviewRecordIssues,
  diffLedgerAgainstEngine,
  engineSnapshotEvidenceIssues,
  engineSnapshotWordingIssues,
  formatEngineSnapshotEvidence,
  formatEngineSnapshotWording,
  formatOverrideErrors,
  formatStaleEngineSnapshotWording,
  formatStaleArchitectureRecommendations,
  formatStaleFingerprintEndpointRole,
  formatStaleFingerprintNotes,
  formatStaleFingerprintProductClass,
  formatStaleFingerprintTransport,
  pendingOutcomeReviews,
  refreshLedgerOutcomes,
  reviewedOverrideIssues,
  stripLegacyEngineSnapshotClaims,
  type EngineOutcome,
  type SnapshotDecision,
} from "./competitorMatchDecisionSnapshot";
import type { CompetitorMatchDecisionLedger } from "./competitorMatchDecisionLedger";

const NOW = "2026-12-20T09:00:00.000Z";
const OLD = "2026-12-19T08:00:00.000Z";
const SOURCE_NOTE = "Current official page https://ts.atlona.com/product/at-ome-tx11-wp/";
const SOURCE_LIMITATION = "Confirm display compatibility.";
const OLD_NOTE = "Old product guide https://ts.atlona.com/omega-4k-hdbaset-collaboration/";
const DTP2_NOTE = "Extron confirms the 100 m DTP2 receiver, HDMI output, audio de-embedding and RS-232/IR pass-through.";
const DTP2_LIMITATION =
  "DTP2 is proprietary receiver-only transport, not HDBaseT. It needs a compatible DTP2 transmitter and cannot use complete extender kits.";
const tempDirs: string[] = [];

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function sourceCsvDirectory(
  notes = SOURCE_NOTE,
  limitations = SOURCE_LIMITATION,
  options: { manufacturer?: string; model?: string; recommendation?: string } = {},
): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wingman-competitor-notes-"));
  tempDirs.push(dir);
  const manufacturer = options.manufacturer ?? "Atlona";
  const model = options.model ?? "AT-OME-TX11-WP";
  const recommendation = options.recommendation ?? "TX-35-IW";
  const csv = [
    "\uFEFFmanufacturer,model,notes,known_limitations,closest_wyrestorm_sku_or_family",
    [manufacturer, model, notes, limitations, recommendation].map(csvCell).join(","),
  ].join("\n");
  fs.writeFileSync(path.join(dir, `${manufacturer.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`), `${csv}\n`, "utf8");
  return dir;
}

function sourceRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    brand: "Atlona",
    manufacturer: "Atlona",
    sku: "AT-OME-TX11-WP",
    status: "approved",
    category: "Extender",
    role: "tx",
    transport: "HDBaseT",
    technology: "HDBaseT",
    summary: "Wallplate HDBaseT transmitter.",
    features: ["HDBaseT"],
    control: ["RS-232"],
    audio: ["Embedded Audio"],
    notes: SOURCE_NOTE,
    knownLimitations: SOURCE_LIMITATION,
    closestWyrestormSkuOrFamily: "TX-35-IW",
    ...overrides,
  };
}

const sameOutcome: EngineOutcome = {
  decisionType: "closest-technical-match",
  wyrestormSku: "TX-35-IW",
  topSkus: ["TX-35-IW"],
  rating: 0.8,
  comparableFields: 10,
  gapFields: 2,
  verified: true,
};

function approvedDecision(): SnapshotDecision {
  return {
    id: "atlona-AT-OME-TX11-WP--TX-35-IW",
    competitorManufacturer: "Atlona",
    competitorSku: "AT-OME-TX11-WP",
    fingerprint: {
      productClass: "EXTENDER",
      endpointRole: "transmitter",
      transportClass: "hdbaset",
      dependencies: [],
      notes: [OLD_NOTE],
    },
    wyrestormSku: "TX-35-IW",
    decisionType: "closest-technical-match",
    reviewStatus: "approved",
    reviewer: "Technical review",
    reviewedAt: OLD,
    matchedPoints: [],
    importantDifferences: [],
    dependencies: [],
    quoteBlockers: ["Confirm display compatibility before quoting."],
    evidence: [
      {
        sourceUrl: "https://ts.atlona.com/product/at-ome-tx11-wp/",
        sourceType: "manufacturer",
        checkedAt: OLD,
      },
      {
        sourceUrl: "https://ts.atlona.com/product/at-ome-tx11-wp/",
        sourceType: "review",
        checkedAt: OLD,
        note: formatEngineSnapshotEvidence(sameOutcome),
      },
    ],
    engineSnapshot: { ...sameOutcome },
    createdAt: OLD,
    updatedAt: OLD,
  };
}

function ledgerWith(decision: SnapshotDecision): CompetitorMatchDecisionLedger {
  return { version: 1, updatedAt: OLD, decisions: [decision] };
}

const dtp2Outcome: EngineOutcome = {
  ...sameOutcome,
  decisionType: "architecture-alternative",
  wyrestormSku: "RX3-100",
  topSkus: ["RX3-100"],
};

function dtp2Row(): Record<string, unknown> {
  return sourceRow({
    brand: "Extron",
    manufacturer: "Extron",
    sku: "DTP2 R 211",
    category: "Extender",
    role: "Receiver",
    transport: "DTP2",
    technology: "DTP2",
    summary: "Extron DTP2 R 211 is a long-distance HDMI DTP2 receiver.",
    features: ["4K/60 4:4:4 HDMI receiver", "330ft (100m) DTP2 extension"],
    notes: DTP2_NOTE,
    knownLimitations: DTP2_LIMITATION,
  });
}

function dtp2Decision(): SnapshotDecision {
  return {
    ...approvedDecision(),
    id: "extron-DTP2 R 211-RX3-100",
    competitorManufacturer: "Extron",
    competitorSku: "DTP2 R 211",
    fingerprint: {
      productClass: "EXTENDER",
      endpointRole: "receiver",
      transportClass: "dtp",
      dependencies: [],
      notes: [DTP2_NOTE, DTP2_LIMITATION],
    },
    wyrestormSku: "RX3-100",
    decisionType: "architecture-alternative",
    engineSnapshot: { ...dtp2Outcome },
    evidence: [
      {
        sourceUrl: "https://ts.atlona.com/product/at-ome-tx11-wp/",
        sourceType: "manufacturer",
        checkedAt: OLD,
      },
      {
        sourceUrl: "https://ts.atlona.com/product/at-ome-tx11-wp/",
        sourceType: "review",
        checkedAt: OLD,
        note: formatEngineSnapshotEvidence(dtp2Outcome),
      },
    ],
  };
}

describe("competitor match decision snapshot refresh", () => {
  afterEach(() => {
    vi.useRealTimers();
    for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("syncs approved fingerprint notes from the source CSV and keeps the approval", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const row = sourceRow({ notes: "Stale generated catalogue note" });
    const result = await refreshLedgerOutcomes(ledgerWith(approvedDecision()), {
      rows: [row],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });
    const decision = result.ledger.decisions[0];

    expect(decision.fingerprint.notes).toEqual([SOURCE_NOTE, SOURCE_LIMITATION]);
    expect(decision.reviewStatus).toBe("approved");
    expect(decision.reviewer).toBe("Technical review");
    expect(decision.reviewedAt).toBe(OLD);
    expect(decision.updatedAt).toBe(NOW);
    expect(result.changed).toEqual([]);
    expect(result.approvedDemoted).toEqual([]);
    expect(result.notesUpdated).toEqual([{ manufacturer: "Atlona", sku: "AT-OME-TX11-WP" }]);
    expect(result.ledger.updatedAt).toBe(NOW);
    expect(result.modified).toBe(true);
  });

  it("leaves the row and ledger timestamps alone when nothing changed", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const row = sourceRow();
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const result = await refreshLedgerOutcomes(ledgerWith(decision), {
      rows: [row],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.notesUpdated).toEqual([]);
    expect(result.changed).toEqual([]);
    expect(result.ledger.decisions[0].updatedAt).toBe(OLD);
    expect(result.ledger.updatedAt).toBe(OLD);
    expect(result.modified).toBe(false);
  });

  it("syncs notes and still demotes an approved outcome flip", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const row = sourceRow();
    const flippedOutcome: EngineOutcome = {
      ...sameOutcome,
      decisionType: "architecture-alternative",
      wyrestormSku: "TX-70-IW",
      topSkus: ["TX-70-IW"],
    };
    const result = await refreshLedgerOutcomes(ledgerWith(approvedDecision()), {
      rows: [row],
      computeOutcome: async () => flippedOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });
    const decision = result.ledger.decisions[0];

    expect(decision.fingerprint.notes).toEqual([SOURCE_NOTE, SOURCE_LIMITATION]);
    expect(decision.decisionType).toBe("architecture-alternative");
    expect(decision.wyrestormSku).toBe("TX-70-IW");
    expect(decision.reviewStatus).toBe("pending-review");
    expect(decision.reviewer).toBe("Technical review");
    expect(decision.reviewedAt).toBe(OLD);
    expect(decision.updatedAt).toBe(NOW);
    expect(result.changed).toHaveLength(1);
    expect(result.approvedDemoted).toHaveLength(1);
    expect(decisionReviewRecordIssues(result.ledger)).toEqual([]);
    expect(result.notesUpdated).toEqual([{ manufacturer: "Atlona", sku: "AT-OME-TX11-WP" }]);
  });

  it("flags approved fingerprint notes when the source CSV notes change", async () => {
    const changedNote = "Changed source CSV note, https://ts.atlona.com/product/at-ome-tx11-wp/";
    const result = await diffLedgerAgainstEngine(ledgerWith(approvedDecision()), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(changedNote),
    });

    expect(result.flips).toEqual([]);
    expect(result.staleFingerprintNotes).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        committed: [OLD_NOTE],
        current: [changedNote, SOURCE_LIMITATION],
      },
    ]);
    const message = formatStaleFingerprintNotes(result.staleFingerprintNotes);
    expect(message).toContain("source CSV notes");
    expect(message).toContain(OLD_NOTE);
    expect(message).toContain(changedNote);
  });

  it("accepts approved fingerprint notes that match the source CSV notes", async () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.flips).toEqual([]);
    expect(result.staleFingerprintNotes).toEqual([]);
    expect(result.overrideErrors).toEqual([]);
  });

  it("accepts a structured reviewed override whose target differs from engineSnapshot", async () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    decision.wyrestormSku = "MX-0404-KIT";
    decision.id = "atlona-AT-OME-TX11-WP--MX-0404-KIT";
    decision.reviewedOverride = {
      decisionType: "closest-technical-match",
      wyrestormSku: "MX-0404-KIT",
      reason: "Reviewer chose MX-0404-KIT over the engine lead TX-35-IW.",
    };
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(reviewedOverrideIssues(decision)).toEqual([]);
    expect(result.flips).toEqual([]);
    expect(result.overrideErrors).toEqual([]);
  });

  it("fails loudly when a target differs from engineSnapshot without a reviewed override", async () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    decision.wyrestormSku = "MX-0404-KIT";
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.overrideErrors).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        message: "The decision target differs from engineSnapshot without a reviewedOverride.",
      },
    ]);
    expect(formatOverrideErrors(result.overrideErrors)).toContain("reviewedOverride");
  });

  it("rejects a reviewed override with no reason on refresh", async () => {
    const decision = approvedDecision();
    decision.wyrestormSku = "MX-0404-KIT";
    decision.reviewedOverride = {
      decisionType: "closest-technical-match",
      wyrestormSku: "MX-0404-KIT",
      reason: "  ",
    };

    await expect(
      refreshLedgerOutcomes(ledgerWith(decision), {
        rows: [sourceRow()],
        computeOutcome: async () => sameOutcome,
        sourceNotesDirectory: sourceCsvDirectory(),
      }),
    ).rejects.toThrow(/reviewedOverride\.reason is required/);
  });

  it("flags stale fingerprint transport classes against the source row", async () => {
    const decision = dtp2Decision();
    decision.fingerprint.transportClass = "hdbaset";
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [dtp2Row()],
      computeOutcome: async () => dtp2Outcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.staleFingerprintTransport).toEqual([
      {
        manufacturer: "Extron",
        sku: "DTP2 R 211",
        committed: "hdbaset",
        current: "dtp",
      },
    ]);
    expect(formatStaleFingerprintTransport(result.staleFingerprintTransport)).toContain("DTP2 R 211");
  });

  it("derives snapshot fingerprint identity from the normalized competitor sheet", () => {
    const extender = buildSnapshotDecision(sourceRow(), sameOutcome);
    expect(extender.fingerprint.productClass).toBe("EXTENDER");
    expect(extender.fingerprint.endpointRole).toBe("transmitter");

    const camera = buildSnapshotDecision(
      sourceRow({
        brand: "BirdDog",
        manufacturer: "BirdDog",
        sku: "P4K",
        category: "Camera",
        role: "ptz-camera",
        summary: "4K NDI PTZ camera with HDMI output.",
      }),
      sameOutcome,
    );
    expect(camera.fingerprint.productClass).toBe("CAMERA");
    expect(camera.fingerprint.endpointRole).toBe("camera");

    const full = buildSnapshotDecision(
      sourceRow({
        specs: {
          video: { maxResolution: "4K60 4:4:4", chroma: "4:4:4", hdr: true },
          matrixInputs: 2,
        },
        routedInputCount: 4,
        routedOutputCount: 2,
      }),
      sameOutcome,
    );
    expect(full.fingerprint).toMatchObject({
      maxResolution: "4K60 4:4:4",
      chroma: "4:4:4",
      hdr: true,
      inputCount: 4,
      routedOutputCount: 2,
      audio: "Embedded Audio",
      control: "RS-232",
    });
  });

  it("flags stale fingerprint product class and endpoint role against the normalized sheet", async () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    decision.fingerprint.productClass = "Extender";
    decision.fingerprint.endpointRole = "receiver";
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.staleFingerprintProductClass).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        committed: "Extender",
        current: "EXTENDER",
      },
    ]);
    expect(result.staleFingerprintEndpointRole).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        committed: "receiver",
        current: "transmitter",
      },
    ]);
    expect(formatStaleFingerprintProductClass(result.staleFingerprintProductClass)).toContain("EXTENDER");
    expect(formatStaleFingerprintEndpointRole(result.staleFingerprintEndpointRole)).toContain("transmitter");
  });

  it("syncs fingerprint product class and endpoint role on refresh", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    decision.fingerprint.productClass = "Extender";
    decision.fingerprint.endpointRole = "receiver";
    const result = await refreshLedgerOutcomes(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });
    const refreshed = result.ledger.decisions[0] as SnapshotDecision;

    expect(refreshed.fingerprint.productClass).toBe("EXTENDER");
    expect(refreshed.fingerprint.endpointRole).toBe("transmitter");
    expect(refreshed.reviewStatus).toBe("approved");
    expect(refreshed.updatedAt).toBe(NOW);
    expect(result.changed).toEqual([]);
    expect(result.approvedDemoted).toEqual([]);
    expect(result.notesUpdated).toEqual([]);
  });

  it("accepts a reviewed architecture-alternative row when source CSV and catalog match the target", async () => {
    const decision = dtp2Decision();
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [{ ...dtp2Row(), closestWyrestormSkuOrFamily: "RX3-100 / RX-class receiver direction" }],
      computeOutcome: async () => dtp2Outcome,
      sourceNotesDirectory: sourceCsvDirectory(DTP2_NOTE, DTP2_LIMITATION, {
        manufacturer: "Extron",
        model: "DTP2 R 211",
        recommendation: "RX3-100 / RX-class receiver direction",
      }),
    });

    expect(result.staleArchitectureRecommendations).toEqual([]);
  });

  it("accepts an approved closest-technical-match row when source CSV and catalog name the target", async () => {
    const decision = approvedDecision();
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.staleArchitectureRecommendations).toEqual([]);
  });

  it("flags an approved closest-technical-match target that differs from the source CSV recommendation", async () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(SOURCE_NOTE, SOURCE_LIMITATION, {
        recommendation: "APO-DG2",
      }),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        targetSku: "TX-35-IW",
        sourceCsv: "APO-DG2",
        catalog: "TX-35-IW",
      },
    ]);
  });

  it("flags a reviewed override target that differs from the generated catalog", async () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    decision.wyrestormSku = "MX-0404-KIT";
    decision.id = "atlona-AT-OME-TX11-WP--MX-0404-KIT";
    decision.reviewedOverride = {
      decisionType: "closest-technical-match",
      wyrestormSku: "MX-0404-KIT",
      reason: "Reviewer chose MX-0404-KIT over the engine lead TX-35-IW.",
    };
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [{ ...sourceRow(), closestWyrestormSkuOrFamily: "MX-0404-KIT" }],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.overrideErrors).toEqual([]);
    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        targetSku: "MX-0404-KIT",
        sourceCsv: "TX-35-IW",
        catalog: "MX-0404-KIT",
      },
    ]);
  });

  it("flags a reviewed architecture-alternative target that differs from the source CSV recommendation", async () => {
    const decision = dtp2Decision();
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [{ ...dtp2Row(), closestWyrestormSkuOrFamily: "RX3-100" }],
      computeOutcome: async () => dtp2Outcome,
      sourceNotesDirectory: sourceCsvDirectory(DTP2_NOTE, DTP2_LIMITATION, {
        manufacturer: "Extron",
        model: "DTP2 R 211",
        recommendation: "RX-70-4K",
      }),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Extron",
        sku: "DTP2 R 211",
        targetSku: "RX3-100",
        sourceCsv: "RX-70-4K",
        catalog: "RX3-100",
      },
    ]);
    const message = formatStaleArchitectureRecommendations(result.staleArchitectureRecommendations);
    expect(message).toContain("ledger target: RX3-100");
    expect(message).toContain("source CSV: RX-70-4K");
    expect(message).toContain("generated catalog: RX3-100");
  });

  it("flags a reviewed architecture-alternative target that differs from the generated catalog", async () => {
    const decision = dtp2Decision();
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [{ ...dtp2Row(), closestWyrestormSkuOrFamily: "RX-70-4K" }],
      computeOutcome: async () => dtp2Outcome,
      sourceNotesDirectory: sourceCsvDirectory(DTP2_NOTE, DTP2_LIMITATION, {
        manufacturer: "Extron",
        model: "DTP2 R 211",
        recommendation: "RX3-100",
      }),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Extron",
        sku: "DTP2 R 211",
        targetSku: "RX3-100",
        sourceCsv: "RX3-100",
        catalog: "RX-70-4K",
      },
    ]);
  });

  it("does not accept a reviewed architecture-alternative target as a substring of another SKU", async () => {
    const decision = dtp2Decision();
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [{ ...dtp2Row(), closestWyrestormSkuOrFamily: "EXP-RX3-100" }],
      computeOutcome: async () => dtp2Outcome,
      sourceNotesDirectory: sourceCsvDirectory(DTP2_NOTE, DTP2_LIMITATION, {
        manufacturer: "Extron",
        model: "DTP2 R 211",
        recommendation: "EXP-RX3-100",
      }),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Extron",
        sku: "DTP2 R 211",
        targetSku: "RX3-100",
        sourceCsv: "EXP-RX3-100",
        catalog: "EXP-RX3-100",
      },
    ]);
  });

  it("accepts a pending-review closest-technical-match row when source CSV and catalog name the target", async () => {
    const decision = approvedDecision();
    decision.reviewStatus = "pending-review";
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.staleArchitectureRecommendations).toEqual([]);
  });

  it("flags a pending-review closest-technical-match target that differs from the source CSV recommendation", async () => {
    const decision = approvedDecision();
    decision.reviewStatus = "pending-review";
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(SOURCE_NOTE, SOURCE_LIMITATION, {
        recommendation: "APO-DG2",
      }),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        targetSku: "TX-35-IW",
        sourceCsv: "APO-DG2",
        catalog: "TX-35-IW",
      },
    ]);
  });

  it("flags a pending-review closest-technical-match target that differs from the generated catalog", async () => {
    const decision = approvedDecision();
    decision.reviewStatus = "pending-review";
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [{ ...sourceRow(), closestWyrestormSkuOrFamily: "APO-DG2" }],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        targetSku: "TX-35-IW",
        sourceCsv: "TX-35-IW",
        catalog: "APO-DG2",
      },
    ]);
  });

  it("flags a closest-technical-match row when the source CSV and catalog differ even though both name the target", async () => {
    const decision = approvedDecision();
    decision.reviewStatus = "pending-review";
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [{ ...sourceRow(), closestWyrestormSkuOrFamily: "TX-35-IW (wallplate)" }],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        targetSku: "TX-35-IW",
        sourceCsv: "TX-35-IW",
        catalog: "TX-35-IW (wallplate)",
      },
    ]);
  });

  it("ignores pending-review architecture-alternative rows in the recommendation check", async () => {
    const decision = dtp2Decision();
    decision.reviewStatus = "pending-review";
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [{ ...dtp2Row(), closestWyrestormSkuOrFamily: "RX-70-4K" }],
      computeOutcome: async () => dtp2Outcome,
      sourceNotesDirectory: sourceCsvDirectory(DTP2_NOTE, DTP2_LIMITATION, {
        manufacturer: "Extron",
        model: "DTP2 R 211",
        recommendation: "RX-70-4K",
      }),
    });

    expect(result.staleArchitectureRecommendations).toEqual([]);
  });

  it("flags an approved closest-technical-match row with no approved catalog row", async () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [],
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        targetSku: "TX-35-IW",
        sourceCsv: "TX-35-IW",
        catalog: "(missing)",
      },
    ]);
  });

  it("flags a pending-review closest-technical-match row with no approved catalog row", async () => {
    const decision = approvedDecision();
    decision.reviewStatus = "pending-review";
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [],
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        targetSku: "TX-35-IW",
        sourceCsv: "TX-35-IW",
        catalog: "(missing)",
      },
    ]);
  });

  it("flags an approved architecture-alternative row with no approved catalog row", async () => {
    const decision = dtp2Decision();
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [],
      sourceNotesDirectory: sourceCsvDirectory(DTP2_NOTE, DTP2_LIMITATION, {
        manufacturer: "Extron",
        model: "DTP2 R 211",
        recommendation: "RX3-100",
      }),
    });

    expect(result.staleArchitectureRecommendations).toEqual([
      {
        manufacturer: "Extron",
        sku: "DTP2 R 211",
        targetSku: "RX3-100",
        sourceCsv: "RX3-100",
        catalog: "(missing)",
      },
    ]);
  });

  it("keeps the DTP2 receiver transport and notes stable across refreshes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const decision = dtp2Decision();
    decision.fingerprint.transportClass = "hdbaset";
    const options = {
      rows: [dtp2Row()],
      computeOutcome: async () => dtp2Outcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    };
    const first = await refreshLedgerOutcomes(ledgerWith(decision), options);
    const refreshed = first.ledger.decisions[0] as SnapshotDecision;

    expect(refreshed.fingerprint.transportClass).toBe("dtp");
    expect(refreshed.fingerprint.notes).toEqual([DTP2_NOTE, DTP2_LIMITATION]);
    expect(refreshed.reviewStatus).toBe("approved");
    expect(first.notesUpdated).toEqual([]);
    expect(first.changed).toEqual([]);

    vi.setSystemTime(new Date("2026-12-20T10:00:00.000Z"));
    const second = await refreshLedgerOutcomes(first.ledger, options);
    const stable = second.ledger.decisions[0] as SnapshotDecision;
    expect(stable.fingerprint.transportClass).toBe("dtp");
    expect(stable.fingerprint.notes).toEqual([DTP2_NOTE, DTP2_LIMITATION]);
    expect(stable.updatedAt).toBe(NOW);
    expect(second.notesUpdated).toEqual([]);
    expect(second.changed).toEqual([]);
  });

  it("updates a higher rating, comparableFields and a lower gap without demoting the approval", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const changedMetrics: EngineOutcome = {
      ...sameOutcome,
      rating: 0.95,
      comparableFields: 11,
      gapFields: 1,
    };
    const result = await refreshLedgerOutcomes(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => changedMetrics,
      sourceNotesDirectory: sourceCsvDirectory(),
    });
    const refreshed = result.ledger.decisions[0] as SnapshotDecision;

    expect(refreshed.engineSnapshot).toEqual(changedMetrics);
    expect(refreshed.reviewStatus).toBe("approved");
    expect(refreshed.reviewer).toBe("Technical review");
    expect(refreshed.reviewedAt).toBe(OLD);
    expect(refreshed.updatedAt).toBe(NOW);
    expect(result.changed).toEqual([]);
    expect(result.approvedDemoted).toEqual([]);
    expect(result.snapshotUpdated).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        fields: ["rating", "comparableFields", "gapFields"],
      },
    ]);
  });

  it("returns an approved row to pending-review when its rating drops", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const weakerOutcome: EngineOutcome = {
      ...sameOutcome,
      rating: 0.75,
    };
    const result = await refreshLedgerOutcomes(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => weakerOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });
    const refreshed = result.ledger.decisions[0] as SnapshotDecision;

    expect(refreshed.engineSnapshot).toEqual(weakerOutcome);
    expect(refreshed.reviewStatus).toBe("pending-review");
    expect(refreshed.reviewer).toBe("Technical review");
    expect(refreshed.reviewedAt).toBe(OLD);
    expect(refreshed.updatedAt).toBe(NOW);
    expect(result.changed).toEqual([]);
    expect(decisionReviewRecordIssues(result.ledger)).toEqual([]);
    expect(result.approvedDemoted).toEqual([
      { manufacturer: "Atlona", sku: "AT-OME-TX11-WP", from: "rating 0.8", to: "rating 0.75" },
    ]);
    expect(result.snapshotUpdated).toEqual([
      { manufacturer: "Atlona", sku: "AT-OME-TX11-WP", fields: ["rating"] },
    ]);
  });

  it("returns an approved row to pending-review when an extra gap appears", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const extraGapOutcome: EngineOutcome = {
      ...sameOutcome,
      gapFields: 3,
    };
    const result = await refreshLedgerOutcomes(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => extraGapOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });
    const refreshed = result.ledger.decisions[0] as SnapshotDecision;

    expect(refreshed.engineSnapshot).toEqual(extraGapOutcome);
    expect(refreshed.reviewStatus).toBe("pending-review");
    expect(refreshed.reviewer).toBe("Technical review");
    expect(refreshed.reviewedAt).toBe(OLD);
    expect(refreshed.updatedAt).toBe(NOW);
    expect(result.changed).toEqual([]);
    expect(decisionReviewRecordIssues(result.ledger)).toEqual([]);
    expect(result.approvedDemoted).toEqual([
      { manufacturer: "Atlona", sku: "AT-OME-TX11-WP", from: "gapFields 2", to: "gapFields 3" },
    ]);
    expect(result.snapshotUpdated).toEqual([
      { manufacturer: "Atlona", sku: "AT-OME-TX11-WP", fields: ["gapFields"] },
    ]);
  });

  it("validates reviewer, review date, evidence and blockers for every row", () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    expect(decisionReviewRecordIssues({ decisions: [decision] })).toEqual([]);

    const pendingWithoutEvidence = {
      ...decision,
      reviewStatus: "pending-review" as const,
      reviewer: null,
      reviewedAt: null,
      evidence: [],
      quoteBlockers: [],
    };
    const issues = decisionReviewRecordIssues({ decisions: [pendingWithoutEvidence] });
    expect(issues.map((issue) => issue.message)).toEqual([
      "Decision must record a reviewer.",
      "Decision must record a review date.",
      "Decision must carry evidence.",
      "Decision must carry quote blockers.",
    ]);
  });

  it("reports review record issues for a pending row in the drift gate", async () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    decision.reviewStatus = "pending-review";
    decision.reviewer = null;
    decision.reviewedAt = null;
    decision.evidence = [];
    decision.quoteBlockers = [];
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => sameOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.reviewRecordIssues.map((issue) => issue.message)).toEqual([
      "Decision must record a reviewer.",
      "Decision must record a review date.",
      "Decision must carry evidence.",
      "Decision must carry quote blockers.",
    ]);
  });

  it("builds fresh snapshot rows with source reviewer, review date, evidence and blockers", () => {
    const row = sourceRow({
      sourceUrl: "https://ts.atlona.com/product/at-ome-tx11-wp/",
      evidenceSource: "Official manufacturer product page",
      lastReviewed: "2026-12-14",
      reviewer: "Codex manufacturer-source review",
    });
    const decision = buildSnapshotDecision(row, sameOutcome);

    expect(decision.reviewStatus).toBe("pending-review");
    expect(decision.reviewer).toBe("Codex manufacturer-source review");
    expect(decision.reviewedAt).toBe("2026-12-14T00:00:00.000Z");
    expect(decisionReviewRecordIssues({ decisions: [decision] })).toEqual([]);
  });

  it("reports rating, comparableFields and gapFields flips in the drift gate", async () => {
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const changedMetrics: EngineOutcome = {
      ...sameOutcome,
      rating: 0.75,
      comparableFields: 9,
      gapFields: 3,
    };
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => changedMetrics,
      sourceNotesDirectory: sourceCsvDirectory(),
    });

    expect(result.flips.map((flip) => flip.field)).toEqual([
      "rating",
      "comparableFields",
      "gapFields",
    ]);
    expect(result.flips).toEqual([
      { manufacturer: "Atlona", sku: "AT-OME-TX11-WP", field: "rating", committed: "0.8", current: "0.75" },
      { manufacturer: "Atlona", sku: "AT-OME-TX11-WP", field: "comparableFields", committed: "10", current: "9" },
      { manufacturer: "Atlona", sku: "AT-OME-TX11-WP", field: "gapFields", committed: "2", current: "3" },
    ]);
    expect(pendingOutcomeReviews(result.flips)).toEqual([]);
  });

  it("preserves an approved reviewed override target when the engine outcome moves", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const decision = approvedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    decision.wyrestormSku = "MX-0404-KIT";
    decision.id = "atlona-AT-OME-TX11-WP--MX-0404-KIT";
    decision.reviewedOverride = {
      decisionType: "closest-technical-match",
      wyrestormSku: "MX-0404-KIT",
      reason: "Reviewer kept MX-0404-KIT after checking the alternatives.",
    };
    const movedOutcome: EngineOutcome = {
      decisionType: "architecture-alternative",
      wyrestormSku: "TX-70-IW",
      topSkus: ["TX-70-IW", "TX-35-IW"],
      rating: 0.7,
      comparableFields: 9,
      gapFields: 3,
      verified: true,
    };
    const result = await refreshLedgerOutcomes(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => movedOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });
    const refreshed = result.ledger.decisions[0] as SnapshotDecision;

    expect(refreshed.decisionType).toBe("closest-technical-match");
    expect(refreshed.wyrestormSku).toBe("MX-0404-KIT");
    expect(refreshed.id).toBe("atlona-AT-OME-TX11-WP-MX-0404-KIT");
    expect(refreshed.reviewedOverride).toEqual(decision.reviewedOverride);
    expect(refreshed.engineSnapshot).toEqual(movedOutcome);
    expect(refreshed.reviewStatus).toBe("approved");
    expect(refreshed.reviewer).toBe("Technical review");
    expect(refreshed.reviewedAt).toBe(OLD);
    expect(refreshed.updatedAt).toBe(NOW);
    expect(result.changed).toEqual([]);
    expect(result.approvedDemoted).toEqual([]);
    expect(result.snapshotUpdated).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        fields: ["decisionType", "wyrestormSku", "topSkus", "rating", "comparableFields", "gapFields"],
      },
    ]);
  });
});

describe("generated engine snapshot evidence", () => {
  const outcome: EngineOutcome = {
    decisionType: "architecture-alternative",
    wyrestormSku: "RX3-100",
    topSkus: ["RX3-100", "RX-700", "RXV-35-4K"],
    rating: 86,
    comparableFields: 7,
    gapFields: 1,
    verified: false,
  };

  function generatedDecision(): SnapshotDecision {
    const decision = approvedDecision();
    decision.decisionType = outcome.decisionType;
    decision.wyrestormSku = outcome.wyrestormSku;
    decision.engineSnapshot = { ...outcome };
    decision.quoteBlockers = [
      "Engine snapshot: closest-technical-match -> OLD-100 (63% on 8 verified fields, 3 gaps); hand-written caveat stays as review history.",
    ];
    const sourceUrl = decision.evidence[0].sourceUrl;
    decision.evidence = [
      { ...decision.evidence[0], note: "Reviewed manual caveat stays; engine snapshot supports closest-technical-match -> OLD-100." },
      {
        sourceUrl,
        sourceType: "review",
        checkedAt: OLD,
        note: formatEngineSnapshotEvidence(outcome),
      },
    ];
    return decision;
  }

  it("formats snapshot wording and evidence from structured outcome fields", () => {
    expect(formatEngineSnapshotWording(outcome)).toBe(
      "architecture-alternative -> RX3-100 (86% on 7 verified fields, 1 gap)",
    );
    expect(formatEngineSnapshotEvidence(outcome)).toBe(
      "Engine snapshot: architecture-alternative -> RX3-100 (86% on 7 verified fields, 1 gap); top shortlist RX3-100, RX-700, RXV-35-4K; verification unverified.",
    );
    expect(formatEngineSnapshotEvidence({ ...outcome, verified: true })).toBe(
      "Engine snapshot: architecture-alternative -> RX3-100 (86% on 7 verified fields, 1 gap); top shortlist RX3-100, RX-700, RXV-35-4K; verification verified.",
    );
    expect(formatEngineSnapshotEvidence({
      ...outcome,
      decisionType: "review-required",
      wyrestormSku: null,
      topSkus: [],
      rating: 0,
      comparableFields: 0,
      gapFields: 0,
      verified: false,
    })).toBe("Engine snapshot: review-required (0% on 0 verified fields, 0 gaps); verification unverified.");
    expect(formatEngineSnapshotWording({ ...sameOutcome, rating: 0.8 })).toBe(
      "closest-technical-match -> TX-35-IW (80% on 10 verified fields, 2 gaps)",
    );
  });

  it("adds generated evidence to fresh snapshot rows", () => {
    const row = sourceRow({
      sourceUrl: "https://ts.atlona.com/product/at-ome-tx11-wp/",
      evidenceSource: "Official manufacturer product page",
    });
    const decision = buildSnapshotDecision(row, sameOutcome);

    expect(decision.evidence).toHaveLength(2);
    expect(decision.evidence[1]).toMatchObject({
      sourceUrl: "https://ts.atlona.com/product/at-ome-tx11-wp/",
      sourceType: "review",
      note: formatEngineSnapshotEvidence(sameOutcome),
    });
    expect(engineSnapshotEvidenceIssues(decision)).toEqual([]);
    expect(decisionReviewRecordIssues({ decisions: [decision] })).toEqual([]);
  });

  it("generates snapshot evidence with a fallback URL when the row has no source URL", () => {
    const decision = buildSnapshotDecision(sourceRow({ sourceUrl: "" }), sameOutcome);

    expect(decision.evidence).toHaveLength(1);
    expect(decision.evidence[0]).toMatchObject({
      sourceUrl: ENGINE_SNAPSHOT_EVIDENCE_FALLBACK_URL,
      sourceType: "review",
      note: formatEngineSnapshotEvidence(sameOutcome),
    });
    expect(engineSnapshotEvidenceIssues(decision)).toEqual([]);
    expect(decisionReviewRecordIssues({ decisions: [decision] }).map((issue) => issue.message)).toEqual([
      "Decision must carry source evidence.",
    ]);
  });

  it("strips legacy snapshot claims while keeping hand-written caveats", () => {
    expect(stripLegacyEngineSnapshotClaims(
      "Engine recheck 2026-12-21: complete extender kits now normalize as extender-kit; lead is RX3-100 (closest-technical-match; 100% on 7 verified fields, 0 gaps), and the top shortlist is now RX3-100, RX-700. Confirm 80m reach against RX3-100; kits cannot replace a receiver-only module.",
    )).toBe("Confirm 80m reach against RX3-100; kits cannot replace a receiver-only module.");
    expect(stripLegacyEngineSnapshotClaims(
      "Reviewed manual caveat stays; engine snapshot supports closest-technical-match -> OLD-100.",
    )).toBe("Reviewed manual caveat stays.");
    expect(stripLegacyEngineSnapshotClaims("Reviewed and held: the engine found no safe single-product WyreStorm match. Decision remains review-required.")).toBe("");
    expect(stripLegacyEngineSnapshotClaims("No snapshot wording here; confirm ports.")).toBe("No snapshot wording here; confirm ports.");
  });

  it("accepts generated evidence and ignores stale hand-written blockers and notes", () => {
    expect(engineSnapshotWordingIssues(generatedDecision())).toEqual([]);
  });

  it("flags missing or stale generated evidence without parsing hand-written prose", () => {
    const missing = generatedDecision();
    missing.evidence = [missing.evidence[0]];
    expect(engineSnapshotEvidenceIssues(missing)).toEqual([
      {
        manufacturer: "Atlona",
        sku: "AT-OME-TX11-WP",
        surface: "evidence",
        index: -1,
        message: "Missing generated engine snapshot evidence.",
      },
    ]);

    const stale = generatedDecision();
    stale.evidence[1] = {
      ...stale.evidence[1],
      note: formatEngineSnapshotEvidence({ ...outcome, wyrestormSku: "OLD-100" }),
    };
    const issues = engineSnapshotEvidenceIssues(stale);
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain("Generated engine snapshot evidence is stale");
    expect(formatStaleEngineSnapshotWording(issues)).toContain("[evidence[1]]");
  });

  it("regenerates evidence from structured fields and strips legacy snapshot wording on refresh", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const decision = generatedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const changedOutcome: EngineOutcome = { ...outcome, rating: 0.95, comparableFields: 9, gapFields: 0 };
    const options = {
      rows: [sourceRow({ closestWyrestormSkuOrFamily: "RX3-100" })],
      computeOutcome: async () => changedOutcome,
      sourceNotesDirectory: sourceCsvDirectory(SOURCE_NOTE, SOURCE_LIMITATION, { recommendation: "RX3-100" }),
    };
    const result = await refreshLedgerOutcomes(ledgerWith(decision), options);
    const refreshed = result.ledger.decisions[0] as SnapshotDecision;
    const generated = refreshed.evidence.find((entry) => entry.sourceType === "review");

    expect(generated?.note).toBe(formatEngineSnapshotEvidence(changedOutcome));
    expect(refreshed.quoteBlockers).toEqual(["Hand-written caveat stays as review history."]);
    expect(refreshed.evidence[0].note).toBe("Reviewed manual caveat stays.");
    expect(JSON.stringify(refreshed.quoteBlockers)).not.toMatch(/Engine snapshot|OLD-100/);
    expect(refreshed.evidence[0].note).not.toMatch(/engine snapshot|OLD-100/i);
    expect(result.snapshotEvidenceUpdated).toEqual([{ manufacturer: "Atlona", sku: "AT-OME-TX11-WP" }]);
    expect(result.legacyWordingUpdated).toEqual([{ manufacturer: "Atlona", sku: "AT-OME-TX11-WP" }]);
    expect(engineSnapshotEvidenceIssues(refreshed)).toEqual([]);

    const diff = await diffLedgerAgainstEngine(result.ledger, options);
    expect(diff.staleEngineSnapshotWording).toEqual([]);
    expect(diff.staleEngineSnapshotEvidence).toEqual([]);
  });

  it("tracks verified drift in outcome change fields and generated evidence", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const decision = approvedDecision();
    decision.engineSnapshot = { ...sameOutcome };
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    const changedOutcome: EngineOutcome = { ...sameOutcome, verified: false };
    const result = await refreshLedgerOutcomes(ledgerWith(decision), {
      rows: [sourceRow()],
      computeOutcome: async () => changedOutcome,
      sourceNotesDirectory: sourceCsvDirectory(),
    });
    const refreshed = result.ledger.decisions[0] as SnapshotDecision;

    expect(result.snapshotUpdated).toEqual([
      { manufacturer: "Atlona", sku: "AT-OME-TX11-WP", fields: ["verified"] },
    ]);
    expect(result.legacyWordingUpdated).toEqual([]);
    expect(refreshed.engineSnapshot.verified).toBe(false);
    expect(refreshed.evidence[1].note).toBe(formatEngineSnapshotEvidence(changedOutcome));
  });

  it("reports stale generated evidence through the drift gate", async () => {
    const decision = generatedDecision();
    decision.fingerprint.notes = [SOURCE_NOTE, SOURCE_LIMITATION];
    decision.evidence[1] = {
      ...decision.evidence[1],
      note: formatEngineSnapshotEvidence({ ...outcome, wyrestormSku: "OLD-100" }),
    };
    const result = await diffLedgerAgainstEngine(ledgerWith(decision), {
      rows: [sourceRow({ closestWyrestormSkuOrFamily: "RX3-100" })],
      computeOutcome: async () => outcome,
      sourceNotesDirectory: sourceCsvDirectory(SOURCE_NOTE, SOURCE_LIMITATION, { recommendation: "RX3-100" }),
    });

    expect(result.staleEngineSnapshotWording).toHaveLength(1);
    expect(result.staleEngineSnapshotWording[0]).toMatchObject({
      manufacturer: "Atlona",
      sku: "AT-OME-TX11-WP",
      surface: "evidence",
      index: 1,
    });
    expect(result.staleEngineSnapshotWording[0].message).toContain("Generated engine snapshot evidence is stale");
  });
});
