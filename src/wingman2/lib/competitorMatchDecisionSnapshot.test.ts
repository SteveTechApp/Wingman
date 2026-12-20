import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  diffLedgerAgainstEngine,
  formatStaleFingerprintNotes,
  refreshLedgerOutcomes,
  type EngineOutcome,
  type SnapshotDecision,
} from "./competitorMatchDecisionSnapshot";
import type { CompetitorMatchDecisionLedger } from "./competitorMatchDecisionLedger";

const NOW = "2026-12-20T09:00:00.000Z";
const OLD = "2026-12-19T08:00:00.000Z";
const SOURCE_NOTE = "Current official page https://ts.atlona.com/product/at-ome-tx11-wp/";
const SOURCE_LIMITATION = "Confirm display compatibility.";
const OLD_NOTE = "Old product guide https://ts.atlona.com/omega-4k-hdbaset-collaboration/";
const tempDirs: string[] = [];

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function sourceCsvDirectory(notes = SOURCE_NOTE, limitations = SOURCE_LIMITATION): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wingman-competitor-notes-"));
  tempDirs.push(dir);
  const csv = [
    "\uFEFFmanufacturer,model,notes,known_limitations",
    ["Atlona", "AT-OME-TX11-WP", notes, limitations].map(csvCell).join(","),
  ].join("\n");
  fs.writeFileSync(path.join(dir, "atlona.csv"), `${csv}\n`, "utf8");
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
      productClass: "Extender",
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
    quoteBlockers: [],
    evidence: [],
    engineSnapshot: { ...sameOutcome },
    createdAt: OLD,
    updatedAt: OLD,
  };
}

function ledgerWith(decision: SnapshotDecision): CompetitorMatchDecisionLedger {
  return { version: 1, updatedAt: OLD, decisions: [decision] };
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
  });

  it("leaves the row timestamp alone when approved notes already match", async () => {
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
    expect(decision.reviewer).toBeNull();
    expect(decision.reviewedAt).toBeNull();
    expect(decision.updatedAt).toBe(NOW);
    expect(result.changed).toHaveLength(1);
    expect(result.approvedDemoted).toHaveLength(1);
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
  });
});
