import { describe, expect, it } from "vitest";
import { buildDocument } from "./build-catalogue-confirmations.mjs";

const doc = [
  "# Catalogue confirmations",
  "",
  "| Section | Count | Status |",
  "|---|---|---|",
  "| Competitor matches | 1 | Review 1 pending matches. |",
  "",
  "## Pending competitor matches",
  "",
  "| Competitor | Current proposal | Checks before quoting |",
  "|---|---|---|",
  "| Acme AC-1 | Old SKU (review-required) 1 points, 9 gaps | OLD DOC CHECK |",
  "",
  "## Competitor source records",
  "",
  "Source text stays.",
].join("\n");

describe("build-catalogue-confirmations", () => {
  it("uses current ledger checks when the proposal changed", () => {
    const next = buildDocument(doc, [
      {
        reviewStatus: "pending-review",
        competitorManufacturer: "Acme",
        competitorSku: "AC-1",
        wyrestormSku: "ZR-1",
        decisionType: "recommended",
        quoteBlockers: ["Verify voltage."],
        dependencies: ["Confirm cable."],
        engineSnapshot: { rating: 91, gapFields: 1, topSkus: ["ZR-1"] },
      },
    ]);

    expect(next).toContain("| Acme AC-1 | ZR-1 (recommended) 91 points, 1 gaps. Options include ZR-1 | Verify voltage. Confirm cable. |");
    expect(next).not.toContain("OLD DOC CHECK");
    expect(next).toContain("Source text stays.");
  });
});
