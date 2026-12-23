import { describe, expect, it } from "vitest";
import {
  COMPETITOR_MATCH_DECISION_STORAGE_KEY,
  emptyCompetitorMatchDecisionLedger,
  findApprovedCompetitorMatchDecision,
  readCompetitorMatchDecisionLedger,
  saveCompetitorMatchDecision,
  validateCompetitorMatchDecision,
  type CompareDecisionStorage,
  type CompetitorMatchDecision,
} from "./competitorMatchDecisionLedger";

class MemoryStorage implements CompareDecisionStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

function baseDecision(
  overrides: Partial<CompetitorMatchDecision> = {},
): CompetitorMatchDecision {
  const now = "2026-07-11T08:00:00.000Z";

  return {
    id: "blustream-ip250uhd-tx-to-nhd-500-tx",
    competitorManufacturer: "Blustream",
    competitorSku: "IP250UHD-TX",
    fingerprint: {
      productClass: "AV-over-IP encoder",
      endpointRole: "transmitter",
      transportClass: "avoip-1g",
      codec: "JPEG XS",
      maxResolution: "4K60",
      chroma: "4:4:4",
      hdr: true,
      inputCount: 1,
      routedOutputCount: 0,
      mirroredOutputCount: 1,
      loopOutputCount: 0,
      usb: "USB extension",
      audio: "Embedded audio",
      control: "Network control",
      dependencies: ["Compatible decoder", "Managed network"],
      notes: [],
    },
    wyrestormSku: "NHD-500-TX",
    decisionType: "confirmed-equivalent",
    reviewStatus: "approved",
    reviewer: "Technical review",
    reviewedAt: now,
    matchedPoints: [
      "1G AV-over-IP encoder role",
      "4K60 transport class",
    ],
    importantDifferences: [
      "Confirm codec and USB behaviour from current datasheets",
    ],
    dependencies: ["NHD-CTL-PRO", "Compatible NetworkHD 500 decoder"],
    quoteBlockers: [],
    evidence: [
      {
        sourceUrl: "https://example.com/manufacturer-datasheet",
        sourceType: "manufacturer",
        checkedAt: now,
        note: "Test evidence record",
      },
    ],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("competitorMatchDecisionLedger", () => {
  it("starts with an empty versioned ledger", () => {
    expect(emptyCompetitorMatchDecisionLedger()).toEqual({
      version: 1,
      updatedAt: null,
      decisions: [],
    });
  });

  it("requires review and evidence before confirming an equivalent", () => {
    const decision = baseDecision({
      reviewStatus: "pending-review",
      reviewer: null,
      reviewedAt: null,
      evidence: [],
    });

    const errors = validateCompetitorMatchDecision(decision);

    expect(errors).toContain("Confirmed equivalents must be approved.");
    expect(errors).toContain("Confirmed equivalents require a reviewer.");
    expect(errors).toContain("Confirmed equivalents require a review date.");
    expect(errors).toContain("Confirmed equivalents require supporting evidence.");
  });

  it("stores a browser-local decision as pending review, never approved", () => {
    const storage = new MemoryStorage();
    const ledger = saveCompetitorMatchDecision(
      storage,
      baseDecision({
        decisionType: "closest-technical-match",
        reviewStatus: "approved",
      }),
    );

    expect(ledger.decisions).toHaveLength(1);
    expect(ledger.decisions[0].reviewStatus).toBe("pending-review");
    expect(ledger.decisions[0].reviewedAt).toBeNull();
    expect(storage.getItem(COMPETITOR_MATCH_DECISION_STORAGE_KEY)).toBeTruthy();

    const reloaded = readCompetitorMatchDecisionLedger(storage);
    expect(reloaded.decisions[0].reviewStatus).toBe("pending-review");
    expect(
      findApprovedCompetitorMatchDecision(
        reloaded,
        "blustream",
        "ip250uhd-tx",
      ),
    ).toBeNull();
  });

  it("sanitizes legacy browser-local approved rows when reading", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      COMPETITOR_MATCH_DECISION_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        updatedAt: "2026-07-11T08:00:00.000Z",
        decisions: [baseDecision({ decisionType: "closest-technical-match" })],
      }),
    );

    const reloaded = readCompetitorMatchDecisionLedger(storage);

    expect(reloaded.decisions[0].reviewStatus).toBe("pending-review");
    expect(reloaded.decisions[0].reviewedAt).toBeNull();
    expect(
      findApprovedCompetitorMatchDecision(
        reloaded,
        "blustream",
        "ip250uhd-tx",
      ),
    ).toBeNull();
  });

  it("rejects browser-local confirmed-equivalent claims", () => {
    const storage = new MemoryStorage();

    expect(() => saveCompetitorMatchDecision(storage, baseDecision())).toThrow(
      /server approval/i,
    );
  });

  it("downgrades legacy browser-local confirmed-equivalent claims to pending closest matches", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      COMPETITOR_MATCH_DECISION_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        updatedAt: "2026-07-11T08:00:00.000Z",
        decisions: [baseDecision({ reviewStatus: "approved" })],
      }),
    );

    const reloaded = readCompetitorMatchDecisionLedger(storage);
    const row = reloaded.decisions[0];

    expect(row.reviewStatus).toBe("pending-review");
    expect(row.reviewedAt).toBeNull();
    expect(row.decisionType).toBe("closest-technical-match");
    expect(row.reviewedOverride).toBeNull();
    expect(validateCompetitorMatchDecision({ ...row, reviewedOverride: undefined })).toEqual([]);
  });

  it("supports an explicit no-match decision without a WyreStorm SKU", () => {
    const storage = new MemoryStorage();
    const decision = baseDecision({
      id: "unsupported-product-no-match",
      competitorSku: "UNSUPPORTED-1",
      wyrestormSku: null,
      decisionType: "no-suitable-match",
      reviewStatus: "approved",
    });

    const ledger = saveCompetitorMatchDecision(storage, decision);

    expect(ledger.decisions[0].decisionType).toBe("no-suitable-match");
    expect(ledger.decisions[0].wyrestormSku).toBeNull();
    expect(ledger.decisions[0].reviewStatus).toBe("pending-review");
  });

  it("rejects a row that is both approved and review-required", () => {
    const decision = baseDecision({
      decisionType: "review-required",
      wyrestormSku: null,
      reviewStatus: "approved",
    });

    expect(validateCompetitorMatchDecision(decision)).toContain(
      "A review-required decision cannot be approved.",
    );
  });

  it("rejects a transmitter decision that is saved as a no-match with a WyreStorm SKU", () => {
    const decision = baseDecision({
      decisionType: "no-suitable-match",
      wyrestormSku: "NHD-500-RX",
    });

    expect(validateCompetitorMatchDecision(decision)).toContain(
      "A no-suitable-match decision must not include a WyreStorm SKU.",
    );
  });

  it("validates a structured reviewed override that matches the decision target", () => {
    const decision = baseDecision({
      reviewedOverride: {
        decisionType: "confirmed-equivalent",
        wyrestormSku: "NHD-500-TX",
        reason: "Verified against the current datasheet.",
      },
    });

    expect(validateCompetitorMatchDecision(decision)).toEqual([]);
  });

  it("rejects a reviewed override that is missing a reason or differs from the decision target", () => {
    const decision = baseDecision({
      reviewedOverride: {
        decisionType: "closest-technical-match",
        wyrestormSku: "NHD-600-TRX",
        reason: "  ",
      },
    });

    const errors = validateCompetitorMatchDecision(decision);
    expect(errors).toContain("reviewedOverride.reason is required.");
    expect(errors).toContain("decisionType must match reviewedOverride.decisionType.");
    expect(errors).toContain("wyrestormSku must match reviewedOverride.wyrestormSku.");
  });

  it("requires reviewer and review date for a reviewed override", () => {
    const decision = baseDecision({
      reviewStatus: "pending-review",
      reviewer: null,
      reviewedAt: null,
      reviewedOverride: {
        decisionType: "confirmed-equivalent",
        wyrestormSku: "NHD-500-TX",
        reason: "Verified against the current datasheet.",
      },
    });

    const errors = validateCompetitorMatchDecision(decision);
    expect(errors).toContain("reviewedOverride requires a reviewer on the decision.");
    expect(errors).toContain("reviewedOverride requires reviewedAt on the decision.");
  });
});