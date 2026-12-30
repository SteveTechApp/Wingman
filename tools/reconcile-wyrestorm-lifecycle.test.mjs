import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyVersionFamilyPromotions, collectSurfaceDrift } from "./reconcile-wyrestorm-lifecycle.mjs";

// Minimal lifecycle rows in the CSV shape the reconcile tool consumes.
// The statuses mirror statusOf(): active / discontinued / do-not-spec / cable / unlisted.
const row = (sku, lifecycle_status, overrides = {}) => ({
  sku,
  lifecycle_status,
  business_status: lifecycle_status === "cable" ? "cable" : "product",
  successor: "",
  reason: "",
  evidence_source: "",
  last_reviewed: "2026-09-03",
  reviewer: "test",
  ...overrides,
});

describe("collectSurfaceDrift (call cards, positioning cards, commercial overrides, curated copy and tool seed copy)", () => {
  it("flags any non-active SKU status on all five surfaces and ignores active SKUs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lifecycle-drift-"));
    try {
      fs.mkdirSync(path.join(root, "public"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "data"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "lib"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "pages"), { recursive: true });
      fs.mkdirSync(path.join(root, "tools"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "public", "product-call-card-products.json"),
        JSON.stringify({
          products: [
            { sku: "OLD-1" },
            { sku: "DNP-1" },
            { sku: "UNLISTED-1" },
            { sku: "CABLE-1" },
            { sku: "REVIEW-1" },
            { sku: "NEW-1" },
          ],
        }),
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productPositioningCards.ts"),
        [
          "const cards = [",
          "  {",
          '    sku: "OLD-1",',
          "    attachProducts: [",
          '      { sku: "CABLE-1", reason: "non-active attach" },',
          "    ],",
          "  },",
          "  {",
          '    sku: "NEW-1",',
          "  },",
          "];",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "productCallCommercialOverrides.ts"),
        [
          "const PRODUCT_CALL_COMMERCIAL_OVERRIDES: Record<string, unknown> = {",
          '  "DNP-1": "retired override",',
          '  "UNLISTED-1": "unlisted override",',
          '  "NEW-1": "active override",',
          "};",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "pages", "ProductCallCardsPage.tsx"),
        [
          "const CURATED: Record<string, Partial<ProductCard>> = {",
          '  "OLD-1": {',
          '    family: "retired copy",',
          "  },",
          '  "DNP-1": {',
          '    family: "do-not-spec copy",',
          "  },",
          '  "NEW-1": {',
          '    family: "active copy",',
          "  },",
          "};",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(root, "tools", "repair-product-call-card-practical-copy.mjs"),
        [
          "const TOP_SKU_TALK_TRACK_OVERRIDES = {",
          '  "OLD-1":',
          '    "retired seed",',
          '  "REVIEW-1":',
          '    "review seed",',
          '  "NEW-1":',
          '    "active seed",',
          "};",
        ].join("\n"),
      );
      const rows = new Map([
        ["OLD-1", { lifecycle_status: "discontinued" }],
        ["DNP-1", { lifecycle_status: "do-not-spec" }],
        ["CABLE-1", { lifecycle_status: "cable" }],
        ["REVIEW-1", { lifecycle_status: "review" }],
        ["NEW-1", { lifecycle_status: "active" }],
      ]);

      expect(collectSurfaceDrift(root, rows)).toEqual({
        callCards: [
          { sku: "CABLE-1", where: "call-card record", status: "cable" },
          { sku: "DNP-1", where: "call-card record", status: "do-not-spec" },
          { sku: "OLD-1", where: "call-card record", status: "discontinued" },
          { sku: "REVIEW-1", where: "call-card record", status: "review" },
          { sku: "UNLISTED-1", where: "call-card record", status: "unlisted" },
        ],
        positioning: [
          { sku: "CABLE-1", where: "attach reference", status: "cable" },
          { sku: "OLD-1", where: "card", status: "discontinued" },
        ],
        commercialOverrides: [
          { sku: "DNP-1", where: "commercial override", status: "do-not-spec" },
          { sku: "UNLISTED-1", where: "commercial override", status: "unlisted" },
        ],
        curatedCopy: [
          { sku: "DNP-1", where: "curated call-card copy", status: "do-not-spec" },
          { sku: "OLD-1", where: "curated call-card copy", status: "discontinued" },
        ],
        seedCopy: [
          { sku: "OLD-1", where: "tool seed copy", status: "discontinued" },
          { sku: "REVIEW-1", where: "tool seed copy", status: "review" },
        ],
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps the shipped call cards, positioning cards, commercial overrides, curated copy and tool seed copy free of non-active SKUs", () => {
    expect(collectSurfaceDrift()).toEqual({
      callCards: [],
      positioning: [],
      commercialOverrides: [],
      curatedCopy: [],
      seedCopy: [],
    });
  });

  it("exits non-zero when non-active SKUs remain on a surface", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lifecycle-drift-exit-"));
    try {
      fs.mkdirSync(path.join(root, "public"), { recursive: true });
      fs.mkdirSync(path.join(root, "docs"), { recursive: true });
      fs.mkdirSync(path.join(root, "data-sources", "wyrestorm"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "data"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "lib"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "pages"), { recursive: true });
      fs.mkdirSync(path.join(root, "tools"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "data-sources", "wyrestorm", "lifecycle.csv"),
        "sku,lifecycle_status,business_status,successor,reason,evidence_source,last_reviewed,reviewer\nDNP-1,do-not-spec,product,,,,,\nNEW-1,active,product,,,,,\n",
      );
      fs.writeFileSync(path.join(root, "public", "product-intelligence-summary.json"), '{"products":[]}');
      fs.writeFileSync(
        path.join(root, "public", "product-call-card-products.json"),
        '{"products":[{"sku":"UNLISTED-1"}]}',
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productPositioningCards.ts"),
        'const cards = [\n  {\n    sku: "NEW-1",\n  },\n];\n',
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "productCallCommercialOverrides.ts"),
        'const PRODUCT_CALL_COMMERCIAL_OVERRIDES = {\n  "DNP-1": "retired override",\n};\n',
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productStories.ts"),
        "export const PRODUCT_STORIES = [];\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productStoriesRoster2026.ts"),
        "export const ROSTER_2026_PRODUCT_STORIES = [];\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "pages", "ProductCallCardsPage.tsx"),
        'const CURATED: Record<string, Partial<ProductCard>> = {\n  "DNP-1": {\n    family: "retired copy",\n  },\n};\n',
      );
      fs.writeFileSync(
        path.join(root, "tools", "repair-product-call-card-practical-copy.mjs"),
        "const TOP_SKU_TALK_TRACK_OVERRIDES = {\n};\n",
      );

      const scriptPath = path.resolve(process.cwd(), "tools", "reconcile-wyrestorm-lifecycle.mjs");
      const result = spawnSync(process.execPath, [scriptPath], { cwd: root, encoding: "utf8" });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("FAIL: 3 non-active SKU reference(s)");
      const report = fs.readFileSync(
        path.join(root, "docs", "wyrestorm-lifecycle-reconciliation.md"),
        "utf8",
      );
      expect(report).toContain("## CALL CARDS — call-card records referencing a non-active SKU (1)");
      expect(report).toContain(
        "## COMMERCIAL OVERRIDES — commercial call-card overrides referencing a non-active SKU (1)",
      );
      expect(report).toContain("## CURATED COPY — static curated call-card copy referencing a non-active SKU (1)");
      expect(report).toContain("- UNLISTED-1 — call-card record — `unlisted`");
      expect(report).toContain("- DNP-1 — commercial override — `do-not-spec`");
      expect(report).toContain("- DNP-1 — curated call-card copy — `do-not-spec`");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("classifyVersionFamilyPromotions (reconcile SUPERSEDED / REFUSED split)", () => {
  it("promotes a discontinued SKU whose active sibling is a real active successor", () => {
    const rows = [
      row("NHD-500-IW-TX", "discontinued"),
      row("NHD-500-IW-TX-V2", "active"),
    ];
    const members = [
      { sku: "NHD-500-IW-TX", status: "discontinued" },
      { sku: "NHD-500-IW-TX-V2", status: "active" },
    ];
    const { acceptable, refused } = classifyVersionFamilyPromotions(rows, members);
    expect(acceptable).toEqual([{ sourceSku: "NHD-500-IW-TX", successorSku: "NHD-500-IW-TX-V2" }]);
    expect(refused).toEqual([]);
  });

  it("refuses a family whose 'successor' is itself discontinued (the dangling-remap class)", () => {
    const rows = [
      row("NHD-TOUCH", "discontinued"),
      row("NETWORKHDTOUCHTM", "discontinued", { successor: "NHD-TOUCH" }),
    ];
    const members = [
      { sku: "NETWORKHDTOUCHTM", status: "discontinued" },
      { sku: "NHD-TOUCH", status: "discontinued" },
    ];
    const { acceptable, refused } = classifyVersionFamilyPromotions(rows, members);
    expect(acceptable).toEqual([]);
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ sourceSku: "NETWORKHDTOUCHTM", successorSku: "NHD-TOUCH" });
    expect(refused[0].reason).toMatch(/must point at an active/);
  });

  it("refuses a family whose successor is not in the lifecycle table at all", () => {
    const rows = [row("MXV-OLD", "discontinued", { successor: "MXV-MISSING" })];
    const members = [{ sku: "MXV-OLD", status: "discontinued" }];
    const { acceptable, refused } = classifyVersionFamilyPromotions(rows, members);
    expect(acceptable).toEqual([]);
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toMatch(/does not resolve to any lifecycle row/);
  });

  it("refuses a family with no active member (nothing quotable to promote onto)", () => {
    const rows = [
      row("SYN-OLD-1", "discontinued"),
      row("SYN-OLD-2", "do-not-spec"),
    ];
    const members = [
      { sku: "SYN-OLD-1", status: "discontinued" },
      { sku: "SYN-OLD-2", status: "do-not-spec" },
    ];
    const { acceptable, refused } = classifyVersionFamilyPromotions(rows, members);
    expect(acceptable).toEqual([]);
    expect(refused).toEqual([]);
  });

  it("splits a multi-member family per pair, refusing only the invalid leg", () => {
    const rows = [
      row("MXV-0808-H2A-V2", "discontinued"),
      row("MXV-0808-H2A-V3", "discontinued"),
      row("MXV-0808-H2A-V4", "active"),
    ];
    const members = [
      { sku: "MXV-0808-H2A-V2", status: "discontinued" },
      { sku: "MXV-0808-H2A-V3", status: "discontinued" },
      { sku: "MXV-0808-H2A-V4", status: "active" },
    ];
    const { acceptable, refused } = classifyVersionFamilyPromotions(rows, members);
    expect(acceptable).toHaveLength(2);
    expect(acceptable).toContainEqual({ sourceSku: "MXV-0808-H2A-V2", successorSku: "MXV-0808-H2A-V4" });
    expect(acceptable).toContainEqual({ sourceSku: "MXV-0808-H2A-V3", successorSku: "MXV-0808-H2A-V4" });
    expect(refused).toEqual([]);
  });
});
