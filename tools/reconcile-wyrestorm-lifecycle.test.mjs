import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  classifyVersionFamilyPromotions,
  collectStoryDrift,
  collectSurfaceDrift,
  parseReconcileArgs,
} from "./reconcile-wyrestorm-lifecycle.mjs";
import { RETIRED_LIFECYCLE_STATUSES } from "./lib/sku-lifecycle.mjs";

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

describe("collectStoryDrift (canonical story SKU matching)", () => {
  it("fails malformed SKU spellings such as HALO 80 while allowing canonical and alias-aware matches", () => {
    const rows = new Map([
      ["HALO-80", { lifecycle_status: "active" }],
      ["APO-VX20-UC", { lifecycle_status: "review" }],
      ["APO-VX20-UC-V2", { lifecycle_status: "active" }],
    ]);

    const malformed = [
      "const stories = [",
      "  {",
      '    sku: "HALO 80",',
      '    plainEnglishName: "Halo 80",',
      "  },",
      "  worksWith: [",
      '    { sku: "HALO 80", reason: "Malformed spelling." },',
      "  ],",
      "];",
    ].join("\n");
    expect(collectStoryDrift(malformed, rows)).toEqual([
      { sku: "HALO 80", where: "story lead", status: "unlisted" },
      { sku: "HALO 80", where: "worksWith", status: "unlisted" },
    ]);

    const canonicalAndAlias = [
      "const stories = [",
      "  {",
      '    sku: "HALO-80",',
      '    plainEnglishName: "Halo 80",',
      "  },",
      "  worksWith: [",
      '    { sku: "APO-VX20-UC", reason: "Alias resolves to the active V2 SKU." },',
      "  ],",
      "];",
    ].join("\n");
    expect(collectStoryDrift(canonicalAndAlias, rows)).toEqual([]);
  });

  it("keeps the shipped governed stories free of non-active or malformed SKU references", () => {
    expect(collectStoryDrift()).toEqual([]);
  });
});

describe("collectSurfaceDrift (copy and data-map surfaces)", () => {
  it("flags any non-active SKU status on all checked surfaces and ignores active SKUs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lifecycle-drift-"));
    try {
      fs.mkdirSync(path.join(root, "public"), { recursive: true });
      fs.mkdirSync(path.join(root, "data"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "data"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "lib"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "pages"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "pages", "compare"), { recursive: true });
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
        path.join(root, "src", "wingman2", "lib", "wyrestormSolutionProductNames.ts"),
        [
          "const PRODUCT_NAMES: Readonly<Record<string, string>> = {",
          '  "OLD-1": "retired name",',
          '  "DNP-1": "do-not-spec name",',
          '  "NEW-1": "active name",',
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
      fs.writeFileSync(
        path.join(root, "data", "wingman-real-av-scenarios.json"),
        JSON.stringify({
          scenarios: [
            {
              id: "scenario-one",
              expected: {
                leadProducts: ["OLD-1", "NEW-1"],
                requiredDependencies: ["DNP-1"],
                acceptableArchitectures: ["CABLE-1"],
              },
            },
          ],
        }),
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "pages", "compare", "compareCandidateScoring.ts"),
        'export const refs = ["OLD-1", "DNP-1", "UNLISTED-1", "NEW-1"];\n',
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
        solutionNames: [
          { sku: "DNP-1", where: "solution product name", status: "do-not-spec" },
          { sku: "OLD-1", where: "solution product name", status: "discontinued" },
        ],
        seedCopy: [
          { sku: "OLD-1", where: "tool seed copy", status: "discontinued" },
          { sku: "REVIEW-1", where: "tool seed copy", status: "review" },
        ],
        productMedia: [],
        extenderModes: [],
        guideRecords: [],
        mediaKitOverrides: [],
        catalogOverrides: [],
        usbTierRules: [],
        scenarios: [
          { sku: "CABLE-1", where: "scenario reference", status: "cable" },
          { sku: "DNP-1", where: "scenario reference", status: "do-not-spec" },
          { sku: "OLD-1", where: "scenario reference", status: "discontinued" },
        ],
        compareScoring: [
          { sku: "DNP-1", where: "compare scoring reference", status: "do-not-spec" },
          { sku: "OLD-1", where: "compare scoring reference", status: "discontinued" },
          { sku: "UNLISTED-1", where: "compare scoring reference", status: "unlisted" },
        ],
        storyCopy: [],
        positioningCopy: [],
        callCardCopy: [],
        productMediaCopy: [],
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps shipped curated surfaces free of retired and do-not-spec SKUs while reporting unlisted family cards and records", () => {
    const shipped = collectSurfaceDrift();
    const blocking = Object.fromEntries(
      Object.entries(shipped).map(([surface, issues]) => [
        surface,
        issues.filter((issue) => RETIRED_LIFECYCLE_STATUSES.has(issue.status)),
      ]),
    );
    expect(blocking).toEqual({
      callCards: [],
      positioning: [],
      commercialOverrides: [],
      curatedCopy: [],
      solutionNames: [],
      seedCopy: [],
      productMedia: [],
      extenderModes: [],
      guideRecords: [],
      mediaKitOverrides: [],
      catalogOverrides: [],
      usbTierRules: [],
      scenarios: [],
      compareScoring: [],
      storyCopy: [],
      positioningCopy: [],
      callCardCopy: [],
      productMediaCopy: [],
    });
    expect(shipped.callCards).toEqual([]);
    expect(shipped.scenarios).toEqual([]);
    expect(shipped.compareScoring).toEqual([]);
    expect(shipped.storyCopy).toEqual([]);
    expect(shipped.positioningCopy).toEqual([]);
    expect(shipped.callCardCopy).toEqual([]);
    expect(shipped.productMediaCopy).toEqual([]);
    expect(shipped.positioning).toEqual([
      { sku: "NHD-500 Series", where: "card", status: "unlisted" },
    ]);
  });

  it("scans active copy for retired SKU mentions and applies official-name, compatibility-tag and history-note rules", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lifecycle-copy-scan-"));
    try {
      fs.mkdirSync(path.join(root, "public"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "data"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "lib"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "pages"), { recursive: true });
      fs.mkdirSync(path.join(root, "tools"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "productCallCommercialOverrides.ts"),
        "const PRODUCT_CALL_COMMERCIAL_OVERRIDES = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "pages", "ProductCallCardsPage.tsx"),
        "const CURATED = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "wyrestormSolutionProductNames.ts"),
        "const PRODUCT_NAMES = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "tools", "repair-product-call-card-practical-copy.mjs"),
        "const TOP_SKU_TALK_TRACK_OVERRIDES = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productStories.ts"),
        [
          "export const PRODUCT_STORIES = [",
          "  {",
          '    sku: "ACTIVE-1-V2",',
          '    plainEnglishName: "Adapter for OLD-1",',
          '    whatItIs: "Use OLD-1 only when checking an upgrade, or ACTIVE-1 v2 for the current path.",',
          '    historyNotes: "Replaces DNP-1.",',
          "  },",
          "  {",
          '    sku: "OLD-1",',
          '    plainEnglishName: "Retired story",',
          '    whatItIs: "This inactive record is not scanned.",',
          "  },",
          "];",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productPositioningCards.ts"),
        [
          "const cards = [",
          "  {",
          '    sku: "ACTIVE-2",',
          '    productName: "Positioning card for OLD-1",',
          '    oneMinuteBrief: "Pair it with DNP-1 in older rooms.",',
          '    historyNotes: "History note for OLD-1.",',
          '    caveats: ["Legacy OLD-1 caveat."],',
          "  },",
          "];",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(root, "public", "product-call-card-products.json"),
        JSON.stringify({
          products: [
            {
              sku: "ACTIVE-3",
              name: "Docking station for OLD-1",
              description: "Use DNP-1 in active copy.",
              tags: [
                "Docking station for OLD-1",
                "Compatible with OLD-1",
                "Legacy OLD-1 workflow",
              ],
              copyRefreshRule: "Replaces OLD-1.",
              historyNotes: "Previous DNP-1 copy.",
            },
          ],
        }),
      );
      const rows = new Map([
        ["ACTIVE-1", { lifecycle_status: "discontinued" }],
        ["ACTIVE-1-V2", { lifecycle_status: "active" }],
        ["ACTIVE-2", { lifecycle_status: "active" }],
        ["ACTIVE-3", { lifecycle_status: "active" }],
        ["OLD-1", { lifecycle_status: "discontinued" }],
        ["DNP-1", { lifecycle_status: "do-not-spec" }],
      ]);

      expect(collectSurfaceDrift(root, rows)).toMatchObject({
        storyCopy: [
          { sku: "OLD-1", where: "story copy (ACTIVE-1-V2.whatItIs)", status: "discontinued" },
        ],
        positioningCopy: [
          { sku: "DNP-1", where: "positioning copy (ACTIVE-2.oneMinuteBrief)", status: "do-not-spec" },
          { sku: "OLD-1", where: "positioning copy (ACTIVE-2.caveats[0])", status: "discontinued" },
        ],
        callCardCopy: [
          { sku: "DNP-1", where: "call-card copy (ACTIVE-3.description)", status: "do-not-spec" },
          { sku: "OLD-1", where: "call-card copy (ACTIVE-3.name)", status: "discontinued" },
          { sku: "OLD-1", where: "call-card copy (ACTIVE-3.tags[0])", status: "discontinued" },
          { sku: "OLD-1", where: "call-card copy (ACTIVE-3.tags[2])", status: "discontinued" },
        ],
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("scans a call-card display name and keeps a tag only when it matches the official products.csv title", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lifecycle-copy-official-title-"));
    try {
      fs.mkdirSync(path.join(root, "public"), { recursive: true });
      fs.mkdirSync(path.join(root, "data-sources", "wyrestorm"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "data"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "lib"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "pages"), { recursive: true });
      fs.mkdirSync(path.join(root, "tools"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "productCallCommercialOverrides.ts"),
        "const PRODUCT_CALL_COMMERCIAL_OVERRIDES = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "pages", "ProductCallCardsPage.tsx"),
        "const CURATED = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "wyrestormSolutionProductNames.ts"),
        "const PRODUCT_NAMES = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "tools", "repair-product-call-card-practical-copy.mjs"),
        "const TOP_SKU_TALK_TRACK_OVERRIDES = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productStories.ts"),
        "export const PRODUCT_STORIES = [];\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productPositioningCards.ts"),
        "const cards = [\n];\n",
      );
      fs.writeFileSync(
        path.join(root, "data-sources", "wyrestorm", "products.csv"),
        "sku,product_name\nACTIVE-3,Official Adapter for OLD-1 & NEW-1 - WyreStorm\n",
      );
      fs.writeFileSync(
        path.join(root, "public", "product-call-card-products.json"),
        JSON.stringify({
          products: [
            {
              sku: "ACTIVE-3",
              name: "Call-card adapter for OLD-1",
              description: "Current adapter for NEW-1.",
              tags: [
                "Official Adapter for OLD-1 &#038; NEW-1 - WyreStorm",
                "Call-card adapter for OLD-1",
                "Legacy OLD-1 kit",
              ],
              copyRefreshRule: "Replaces OLD-1.",
            },
          ],
        }),
      );
      const rows = new Map([
        ["ACTIVE-3", { lifecycle_status: "active" }],
        ["NEW-1", { lifecycle_status: "active" }],
        ["OLD-1", { lifecycle_status: "discontinued" }],
      ]);

      expect(collectSurfaceDrift(root, rows)).toMatchObject({
        callCardCopy: [
          { sku: "OLD-1", where: "call-card copy (ACTIVE-3.name)", status: "discontinued" },
          { sku: "OLD-1", where: "call-card copy (ACTIVE-3.tags[1])", status: "discontinued" },
          { sku: "OLD-1", where: "call-card copy (ACTIVE-3.tags[2])", status: "discontinued" },
        ],
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  // Exercise 14 sequential CLI invocations, including cold Node startup under CI load.
  it("reports unlisted SKUs without failing but exits non-zero for retired or do-not-spec drift", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lifecycle-drift-exit-"));
    try {
      fs.mkdirSync(path.join(root, "public"), { recursive: true });
      fs.mkdirSync(path.join(root, "data"), { recursive: true });
      fs.mkdirSync(path.join(root, "docs"), { recursive: true });
      fs.mkdirSync(path.join(root, "data-sources", "wyrestorm"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "data"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "lib"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "pages"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "pages", "compare"), { recursive: true });
      fs.mkdirSync(path.join(root, "tools"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "data-sources", "wyrestorm", "lifecycle.csv"),
        "sku,lifecycle_status,business_status,successor,reason,evidence_source,last_reviewed,reviewer\nDNP-1,do-not-spec,product,,,,,\nOLD-1,discontinued,product,,,,,\nOLD-1-V2,active,product,,,,,\nNEW-1,active,product,,,,,\n",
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
        'const CURATED: Record<string, Partial<ProductCard>> = {\n  "OLD-1": {\n    family: "retired copy",\n  },\n};\n',
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "wyrestormSolutionProductNames.ts"),
        'const PRODUCT_NAMES: Readonly<Record<string, string>> = {\n  "DNP-1": "retired name",\n};\n',
      );
      fs.writeFileSync(
        path.join(root, "tools", "repair-product-call-card-practical-copy.mjs"),
        "const TOP_SKU_TALK_TRACK_OVERRIDES = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "data", "wingman-real-av-scenarios.json"),
        JSON.stringify({ scenarios: [{ id: "retired", expected: { leadProducts: ["DNP-1"] } }] }),
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "pages", "compare", "compareCandidateScoring.ts"),
        'export const ref = "OLD-1";\n',
      );

      const scriptPath = path.resolve(process.cwd(), "tools", "reconcile-wyrestorm-lifecycle.mjs");
      const result = spawnSync(process.execPath, [scriptPath], { cwd: root, encoding: "utf8" });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("FAIL: 5 retired or do-not-spec SKU reference(s)");
      let report = fs.readFileSync(
        path.join(root, "docs", "wyrestorm-lifecycle-reconciliation.md"),
        "utf8",
      );
      expect(report).toContain("## CALL CARDS — call-card records referencing a non-active SKU (1)");
      expect(report).toContain(
        "## COMMERCIAL OVERRIDES — commercial call-card overrides referencing a non-active SKU (1)",
      );
      expect(report).toContain("## CURATED COPY — static curated call-card copy referencing a non-active SKU (1)");
      expect(report).toContain("## SOLUTION NAMES — solution product names referencing a non-active SKU (1)");
      expect(report).toContain("## SCENARIOS — real AV scenario references to a non-active SKU (1)");
      expect(report).toContain("## COMPARE SCORING — compare scoring SKU references to a non-active SKU (1)");
      expect(report).toContain("## SUPERSEDED — version families with a discontinued SKU and an active successor (1)");
      expect(report).toContain("- OLD-1 → **OLD-1-V2**");
      expect(report).toContain("- OLD-1 — compare scoring reference — `discontinued` → use `OLD-1-V2`");
      expect(report).not.toContain("## REFUSED — version-family promotions whose successor is not active");
      expect(report).not.toContain("## CALL CARD COPY — active call-card copy mentioning a retired SKU");
      expect(report).toContain("Surfaces with no findings hidden:");
      expect(result.stdout).not.toContain("REFUSED (successor not active):");
      expect(result.stdout).toContain("surface(s) with no findings hidden; pass --all-surfaces");
      expect(report).toContain("- UNLISTED-1 — call-card record — `unlisted`");

      const jsonBlocking = spawnSync(process.execPath, [scriptPath, "--json", "--surface=compareScoring"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(jsonBlocking.status).toBe(1);
      const blockingPayload = JSON.parse(jsonBlocking.stdout);
      expect(blockingPayload.summary.blockingFindings).toBe(5);
      expect(blockingPayload.filters).toEqual({ surfaces: ["compareScoring"], statuses: [] });
      expect(blockingPayload.sections).toHaveLength(1);
      expect(blockingPayload.sections[0].items[0]).toMatchObject({
        sku: "OLD-1",
        status: "discontinued",
        successor: "OLD-1-V2",
      });
      expect(fs.readFileSync(path.join(root, "docs", "wyrestorm-lifecycle-reconciliation.md"), "utf8")).toBe(report);
      expect(report).toContain("- DNP-1 — scenario reference — `do-not-spec`");
      expect(report).toContain("- OLD-1 — compare scoring reference — `discontinued`");
      expect(report).toContain("- DNP-1 — commercial override — `do-not-spec`");
      expect(report).toContain("- OLD-1 — curated call-card copy — `discontinued`");
      expect(report).toContain("- DNP-1 — solution product name — `do-not-spec`");

      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "productCallCommercialOverrides.ts"),
        "const PRODUCT_CALL_COMMERCIAL_OVERRIDES = {};\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "pages", "ProductCallCardsPage.tsx"),
        "const CURATED: Record<string, Partial<ProductCard>> = {};\n",
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "wyrestormSolutionProductNames.ts"),
        "const PRODUCT_NAMES: Readonly<Record<string, string>> = {};\n",
      );
      fs.writeFileSync(
        path.join(root, "data", "wingman-real-av-scenarios.json"),
        JSON.stringify({ scenarios: [] }),
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "pages", "compare", "compareCandidateScoring.ts"),
        "export const ref = \"NEW-1\";\n",
      );

      const unlistedOnly = spawnSync(process.execPath, [scriptPath], { cwd: root, encoding: "utf8" });
      expect(unlistedOnly.status).toBe(0);
      expect(unlistedOnly.stdout).toContain("Advisory: 1 unlisted, review or cable SKU reference(s)");
      expect(unlistedOnly.stderr).toBe("");
      report = fs.readFileSync(
        path.join(root, "docs", "wyrestorm-lifecycle-reconciliation.md"),
        "utf8",
      );
      expect(report).toContain("## CALL CARDS — call-card records referencing a non-active SKU (1)");
      expect(report).toContain("- UNLISTED-1 — call-card record — `unlisted`");

      const strictAdvisory = spawnSync(process.execPath, [scriptPath, "--strict"], { cwd: root, encoding: "utf8" });
      expect(strictAdvisory.status).toBe(1);
      expect(strictAdvisory.stderr).toContain("FAIL (--strict): 1 unlisted, review or cable SKU reference(s)");

      const current = spawnSync(process.execPath, [scriptPath, "--check"], { cwd: root, encoding: "utf8" });
      expect(current.status).toBe(0);
      expect(current.stdout).toContain("docs/wyrestorm-lifecycle-reconciliation.md is current.");

      const reportPath = path.join(root, "docs", "wyrestorm-lifecycle-reconciliation.md");
      fs.writeFileSync(reportPath, "# stale report\n", "utf8");
      const stale = spawnSync(process.execPath, [scriptPath, "--check"], { cwd: root, encoding: "utf8" });
      expect(stale.status).toBe(1);
      expect(stale.stderr).toContain("docs/wyrestorm-lifecycle-reconciliation.md is stale");
      expect(fs.readFileSync(reportPath, "utf8")).toBe("# stale report\n");

      const allSurfaces = spawnSync(process.execPath, [scriptPath, "--all-surfaces"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(allSurfaces.status).toBe(0);
      expect(allSurfaces.stdout).toContain("REFUSED (successor not active):");
      expect(allSurfaces.stdout).toContain("CALL CARD COPY (retired):");
      expect(allSurfaces.stdout).not.toContain("surface(s) with no findings hidden");
      const allReport = fs.readFileSync(reportPath, "utf8");
      expect(allReport).toContain("## REFUSED — version-family promotions whose successor is not active (0)");
      expect(allReport).toContain("## CALL CARD COPY — active call-card copy mentioning a retired SKU (0)");
      expect(allReport).not.toContain("Surfaces with no findings hidden:");

      const defaultAgain = spawnSync(process.execPath, [scriptPath], { cwd: root, encoding: "utf8" });
      expect(defaultAgain.status).toBe(0);
      const defaultReport = fs.readFileSync(reportPath, "utf8");
      expect(defaultReport).not.toContain("## CALL CARD COPY —");
      expect(defaultReport).toContain("## CALL CARDS — call-card records referencing a non-active SKU (1)");
      const currentAgain = spawnSync(process.execPath, [scriptPath, "--check"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(currentAgain.status).toBe(0);

      const filtered = spawnSync(process.execPath, [scriptPath, "--surface", "callCards", "--status", "unlisted"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(filtered.status).toBe(0);
      const filteredReport = fs.readFileSync(reportPath, "utf8");
      expect(filteredReport).toContain("- Filtered to surfaces: callCards");
      expect(filteredReport).toContain("- Filtered to statuses: unlisted");
      expect(filteredReport).toContain("## CALL CARDS — call-card records referencing a non-active SKU (1)");
      expect(filteredReport).not.toContain("## ADD —");

      const filteredJson = spawnSync(
        process.execPath,
        [scriptPath, "--json", "--surface=callCards", "--status=unlisted"],
        { cwd: root, encoding: "utf8" },
      );
      expect(filteredJson.status).toBe(0);
      const filteredPayload = JSON.parse(filteredJson.stdout);
      expect(filteredPayload.sections).toHaveLength(1);
      expect(filteredPayload.sections[0]).toMatchObject({ key: "callCards", count: 1 });
      expect(filteredPayload.sections[0].items).toEqual([
        { sku: "UNLISTED-1", where: "call-card record", status: "unlisted" },
      ]);

      const badArgs = spawnSync(process.execPath, [scriptPath, "--surface=nope", "--status=active"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(badArgs.status).toBe(1);
      expect(badArgs.stderr).toContain("Unknown surface: nope");
      expect(badArgs.stderr).toContain("Unknown status: active");

      const restored = spawnSync(process.execPath, [scriptPath], { cwd: root, encoding: "utf8" });
      expect(restored.status).toBe(0);
      expect(spawnSync(process.execPath, [scriptPath, "--check"], { cwd: root, encoding: "utf8" }).status).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  it("scans product-media names and alt text, loose SKU spellings and retired product names", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lifecycle-copy-names-"));
    try {
      fs.mkdirSync(path.join(root, "public"), { recursive: true });
      fs.mkdirSync(path.join(root, "data-sources", "wyrestorm"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "data", "productStories"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "data"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "lib"), { recursive: true });
      fs.mkdirSync(path.join(root, "src", "wingman2", "pages"), { recursive: true });
      fs.mkdirSync(path.join(root, "tools"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "productCallCommercialOverrides.ts"),
        "const PRODUCT_CALL_COMMERCIAL_OVERRIDES = {\n};\n",
      );
      fs.writeFileSync(path.join(root, "src", "wingman2", "pages", "ProductCallCardsPage.tsx"), "const CURATED = {\n};\n");
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "lib", "wyrestormSolutionProductNames.ts"),
        "const PRODUCT_NAMES = {\n};\n",
      );
      fs.writeFileSync(
        path.join(root, "tools", "repair-product-call-card-practical-copy.mjs"),
        "const TOP_SKU_TALK_TRACK_OVERRIDES = {\n};\n",
      );
      fs.writeFileSync(path.join(root, "src", "wingman2", "data", "productStoriesRoster2026.ts"), "export const R = [];\n");
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productStories.ts"),
        [
          "export const PRODUCT_STORIES = [",
          "  {",
          '    sku: "ACTIVE-1",',
          '    plainEnglishName: "Loose spelling",',
          '    whatItIs: "Use HALO 80 or the Apollo Series Conference Speakerphone.",',
          "  },",
          "  {",
          '    sku: "FOCUS-200-PRO",',
          '    plainEnglishName: "Active sibling",',
          '    whatItIs: "FOCUS 200 PRO is the current webcam.",',
          "  },",
          "];",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(root, "src", "wingman2", "data", "productPositioningCards.ts"),
        "const cards = [\n  {\n    sku: \"ACTIVE-1\",\n    productName: \"Active\",\n  },\n];\n",
      );
      fs.writeFileSync(path.join(root, "public", "product-call-card-products.json"), '{"products":[]}');
      fs.writeFileSync(
        path.join(root, "public", "product-media-index.json"),
        JSON.stringify({
          products: [
            {
              sku: "MEDIA-ACTIVE",
              productName: "Apollo Series Conference Speakerphone",
              front: { alt: "HALO 80 controller in a rack" },
              gallery: [{ alt: "MEDIA-ACTIVE front view" }],
            },
          ],
        }),
      );
      fs.writeFileSync(
        path.join(root, "data-sources", "wyrestorm", "products.csv"),
        "sku,product_name\nOLD-1,Apollo Series Conference Speakerphone - WyreStorm\n",
      );
      const rows = new Map([
        ["ACTIVE-1", { lifecycle_status: "active" }],
        ["MEDIA-ACTIVE", { lifecycle_status: "active" }],
        ["FOCUS-200", { lifecycle_status: "discontinued" }],
        ["FOCUS-200-PRO", { lifecycle_status: "active" }],
        ["HALO-80", { lifecycle_status: "discontinued" }],
        ["OLD-1", { lifecycle_status: "discontinued" }],
      ]);

      const drift = collectSurfaceDrift(root, rows);
      expect(drift.storyCopy).toEqual([
        { sku: "HALO-80", where: "story copy (ACTIVE-1.whatItIs)", status: "discontinued" },
        { sku: "OLD-1", where: "story copy (ACTIVE-1.whatItIs)", status: "discontinued" },
      ]);
      expect(drift.productMediaCopy).toEqual([
        { sku: "HALO-80", where: "product media copy (MEDIA-ACTIVE.front.alt)", status: "discontinued" },
        { sku: "OLD-1", where: "product media copy (MEDIA-ACTIVE.productName)", status: "discontinued" },
      ]);
      expect(collectStoryDrift()).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("parseReconcileArgs", () => {
  it("parses repeatable surface and status filters plus output modes", () => {
    expect(parseReconcileArgs(["--check", "--json", "--strict", "--surface=callCards,storyCopy", "--surface", "productMediaCopy", "--status=unlisted"]))
      .toEqual({
        checkMode: true,
        showAllSurfaces: false,
        jsonMode: true,
        strictMode: true,
        surfaces: ["callCards", "storyCopy", "productMediaCopy"],
        statuses: ["unlisted"],
        errors: [],
      });
  });

  it("reports unknown options and missing or unknown values", () => {
    const options = parseReconcileArgs(["--wat", "--surface", "--json", "--status=nope", "--surface="]);
    expect(options.errors).toEqual([
      "Unknown argument: --wat",
      "--surface needs a value",
      "Unknown status: nope. Expected one of: discontinued, do-not-spec, unlisted, review, cable",
      "--surface needs a value",
    ]);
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
