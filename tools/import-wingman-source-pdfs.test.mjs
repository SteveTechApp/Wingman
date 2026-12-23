import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  chartCompatibilityTags,
  enrichRecords,
  isChartCompatibilityTag,
  mergeSource,
} from "./import-wingman-source-pdfs.mjs";

const APPROVED_ENRICHMENT_PATH = "data-sources/wyrestorm/enrichment.json";

function mentionFor(sku, document = {}) {
  return {
    sku,
    documents: [
      {
        documentId: "test-document",
        title: "Test Document",
        sourceType: "market-application",
        fileName: "Test Document.pdf",
        pages: [1],
        contexts: ["Classroom"],
        marketApplications: ["Education"],
        searchTags: ["test search tag"],
        wordingCues: ["Test wording cue."],
        compatibilityNotes: [],
        ...document,
      },
    ],
  };
}

describe("source PDF importer source handling", () => {
  it("keeps an object source field as an object when a PDF mention enriches the record", () => {
    const source = {
      type: "official-product-page",
      url: "https://www.wyrestorm.com/product/mx-1007-hyb/",
      capturedFieldsOnly: true,
    };
    const record = { sku: "MX-1007-HYB", source, tags: [] };

    const enriched = enrichRecords({ records: [record] }, [mentionFor(record.sku)]).productDb.records[0];

    expect(enriched.source).toBe(source);
    expect(JSON.stringify(enriched)).not.toContain("[object Object]");
  });

  it("merges string sources idempotently without duplicating document labels", () => {
    const source = "2026 WyreStorm SKU spreadsheet | Switcher Receiver Compatibility Chart pages 2";
    const chartDocument = {
      documentId: "switcher-receiver-compatibility-2026",
      title: "Switcher Receiver Compatibility Chart",
      sourceType: "compatibility-reference",
      fileName: "chart.pdf",
      pages: [2],
    };

    expect(mergeSource(source, [chartDocument])).toBe(source);
    expect(mergeSource(source, [{ ...chartDocument, title: "New Document", pages: [4] }])).toBe(
      `${source} | New Document pages 4`,
    );

    const objectSource = { type: "official-product-page" };
    expect(mergeSource(objectSource, [chartDocument])).toBe(objectSource);
  });
});

describe("source PDF importer chart compatibility data", () => {
  it("reproduces the approved enrichment chart data and leaves records unchanged with no mentions", () => {
    const approved = JSON.parse(readFileSync(APPROVED_ENRICHMENT_PATH, "utf8"));

    const { productDb, changedCount } = enrichRecords({ records: approved }, []);

    expect(JSON.stringify(productDb.records)).toBe(JSON.stringify(approved));
    expect(changedCount).toBeGreaterThan(0);
  });

  it("replaces stale chart tags and references with current rule output", () => {
    const record = {
      sku: "MXV-0808-H2A-V3",
      tags: [
        "Keep",
        "Receiver compatibility",
        "Compatibility chart page 3",
        "Compatible with OLD-SKU",
        "Compatible receivers: OLD-SKU",
      ],
      compatibilityReferences: [
        {
          sourceDocumentId: "other-document",
          sourceSku: "OTHER-SKU",
          compatibleSkus: ["KEEP-SKU"],
          note: "Keep this non-chart reference.",
          role: "compatible-device",
        },
        {
          sourceDocumentId: "switcher-receiver-compatibility-2026",
          sourceSku: "MXV-0808-H2A-V3",
          compatibleSkus: ["OLD-SKU"],
          note: "Stale chart reference.",
          role: "source",
        },
      ],
    };

    const enriched = enrichRecords({ records: [record] }, []).productDb.records[0];

    expect(enriched.tags).toEqual([
      "Keep",
      "Compatibility chart page 3",
      "Compatible receivers: RXV-35-4K",
    ]);
    expect(enriched.compatibilityReferences).toEqual([
      {
        sourceDocumentId: "other-document",
        sourceSku: "OTHER-SKU",
        compatibleSkus: ["KEEP-SKU"],
        note: "Keep this non-chart reference.",
        role: "compatible-device",
      },
      {
        sourceDocumentId: "switcher-receiver-compatibility-2026",
        sourcePage: 3,
        sourceSku: "MXV-0808-H2A-V3",
        compatibleSkus: ["RXV-35-4K"],
        note: "Recommended receiver for MXV H2A matrix path with 35m 4K 18Gbps A/V.",
        role: "source",
      },
    ]);
  });

  it("applies the chart rules to real MXV H2A variants and the chart-listed SW/TX options", () => {
    const skus = [
      "MXV-0404-H2A-KIT-V2",
      "MXV-0606-H2A-70",
      "MXV-0808-H2A-V3",
      "MXV-0808-H2A-70-V2",
      "SW-130-TX-UK",
      "SW-510-TX",
      "TX-70-4K",
      "RXV-35-4K",
      "RXV-70-4K-G2",
    ];
    const records = skus.map((sku) => ({ sku }));
    const enriched = enrichRecords({ records }, []).productDb.records;
    const tagsFor = (sku) => enriched.find((record) => record.sku === sku)?.tags ?? [];

    expect(tagsFor("MXV-0404-H2A-KIT-V2")).toContain("Compatible receivers: RXV-35-4K");
    expect(tagsFor("MXV-0606-H2A-70")).toContain("Compatible receivers: RXV-70-4K-G2");
    expect(tagsFor("MXV-0808-H2A-V3")).toContain("Compatible receivers: RXV-35-4K");
    expect(tagsFor("MXV-0808-H2A-70-V2")).toContain("Compatible receivers: RXV-70-4K-G2");
    expect(tagsFor("SW-130-TX-UK")).toContain("Compatible receivers: RX-700, RX-70-4K, TX-H2X-HDBT, SW-515-RX");
    expect(tagsFor("SW-510-TX")).toContain("Compatible receivers: SW-515-RX, RX-700, TX-H2X-HDBT");
    expect(tagsFor("TX-70-4K")).toContain("Compatible receivers: RX-70-4K, TX-H2X-HDBT");
    expect(tagsFor("RXV-35-4K")).toContain("Compatible with MXV-0404-H2A-KIT-V2");
    expect(tagsFor("RXV-35-4K")).toContain("Compatible with MXV-0808-H2A-V3");
    expect(tagsFor("RXV-35-4K")).not.toContain("Compatible with MXV-0808-H2A");
    expect(tagsFor("RXV-70-4K-G2")).toContain("Compatible with MXV-0606-H2A-70");
    expect(tagsFor("RXV-70-4K-G2")).toContain("Compatible with MXV-0808-H2A-70-V2");
  });

  it("removes stale chart data when no rule matches and preserves the object source", () => {
    const source = { type: "official-product-page", url: "https://example.test/product/" };
    const record = {
      sku: "ZZZ-OLD",
      source,
      tags: ["Keep", "Receiver compatibility", "Compatibility chart page 9", "Compatible receivers: A"],
      compatibilityReferences: [
        {
          sourceDocumentId: "switcher-receiver-compatibility-2026",
          sourceSku: "ZZZ-OLD",
          compatibleSkus: ["A"],
          note: "Old rule.",
          role: "source",
        },
      ],
    };

    const enriched = enrichRecords({ records: [record] }, []).productDb.records[0];

    expect(enriched.tags).toEqual(["Keep"]);
    expect(enriched.compatibilityReferences).toEqual([]);
    expect(enriched.source).toBe(source);
  });

  it("builds canonical chart tags without a synthetic Receiver compatibility tag", () => {
    const tags = chartCompatibilityTags([
      { sourcePage: 2, sourceSku: "TX-SCL-HDBT", compatibleSkus: ["RX-70-4K"], role: "source" },
    ]);

    expect(tags).toEqual(["Compatibility chart page 2", "Compatible receivers: RX-70-4K"]);
    expect(tags).not.toContain("Receiver compatibility");
    expect(isChartCompatibilityTag("Receiver compatibility")).toBe(true);
    expect(isChartCompatibilityTag("receiver compatibility")).toBe(false);
  });
});
