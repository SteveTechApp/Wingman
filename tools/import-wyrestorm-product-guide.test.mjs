import { describe, expect, it } from "vitest";
import { buildGuideImportResult } from "./import-wyrestorm-product-guide.mjs";
import { lifecycleRowsBySku } from "./lib/sku-lifecycle.mjs";

const pdfMeta = {
  path: "Product.pdf",
  lastModified: "2026-01-01T00:00:00.000Z",
  sizeBytes: 1,
};

const lifecycleRows = lifecycleRowsBySku([
  { sku: "AMP-2120", lifecycle_status: "do-not-spec" },
  { sku: "EX-60D-KVM", lifecycle_status: "discontinued" },
  { sku: "IDB-PWR-UK", lifecycle_status: "active" },
]);

const rawHits = new Map([
  ["AMP-2120", new Set([14])],
  ["EX-60D-KVM", new Set([28])],
  ["IDB-PWR-UK", new Set([12])],
]);

describe("product-guide importer lifecycle gate", () => {
  it("skips retired and do-not-spec guide records and does not add them back", () => {
    const existingRetired = {
      sku: "EX-60D-KVM",
      name: "Existing retired guide record",
      tags: ["old"],
      source: "old source",
    };

    const first = buildGuideImportResult({
      rawHits,
      sourceRecords: [existingRetired],
      pdfMeta,
      pageCount: 1,
      lifecycleRows,
    });

    expect(first.importSummary.skippedRetired).toEqual(["AMP-2120", "EX-60D-KVM"]);
    expect(first.importSummary.addedFromGuideOnly).toEqual(["IDB-PWR-UK"]);
    expect(first.importSummary.addedFromGuideOnlyCount).toBe(1);
    expect(first.nextDb.records.map((record) => record.sku)).toEqual(["EX-60D-KVM", "IDB-PWR-UK"]);
    expect(first.nextDb.records.find((record) => record.sku === "EX-60D-KVM")).toEqual(existingRetired);

    const second = buildGuideImportResult({
      rawHits,
      sourceRecords: first.nextDb.records,
      pdfMeta,
      pageCount: 1,
      lifecycleRows,
    });

    expect(second.importSummary.skippedRetired).toEqual(["AMP-2120", "EX-60D-KVM"]);
    expect(second.importSummary.addedFromGuideOnly).toEqual([]);
    expect(second.nextDb.records.map((record) => record.sku)).toEqual(["EX-60D-KVM", "IDB-PWR-UK"]);
  });
});
