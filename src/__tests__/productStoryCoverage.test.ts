import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { PRODUCT_STORIES } from "../wingman2/data/productStories";
import canonicalStore from "../../data/wingman-canonical-product-store.json";

// Coverage ratchet. Governed product stories are the "high confidence" sales copy
// (everything else falls back to auto-generated positioning flagged for review in
// the UI). These baselines can only be RAISED: the point is that coverage never
// silently regresses and the gap stays visible and managed.
const MIN_TOTAL_STORIES = 173;
// Every active lead catalogue SKU has a governed story (catalogue-grounded copy was
// authored for the active range, alias-deduped; cables, dependency-only exclusions,
// discontinued and do-not-spec SKUs are deliberately excluded per
// productStoriesLifecycle and data/product-story-coverage-policy.json).
const MIN_CATALOG_SKUS_COVERED = 158;

const repoRoot = process.cwd();
const auditPath = path.join(repoRoot, "tools", "audit-product-story-coverage.mjs");
const backlogPath = path.join(repoRoot, "docs", "product-story-coverage-backlog.md");
const policyPath = path.join(repoRoot, "data", "product-story-coverage-policy.json");

// Ratchet: the active lead-story backlog is empty. The 49 active SKUs surfaced by
// the 2026-11-11 roster update were reconciled with governed stories for lead
// products and dependency-only policy exclusions for cables, parts, power, racks
// and cards; the five active M4250/M4300 network switches are primary-hardware
// products with governed stories, not dependency-only exclusions.
// This must only ever move toward empty; a new entry here means an active SKU
// lost or never gained a governed story.
const EXPECTED_ACTIVE_BACKLOG: string[] = [];

const GOVERNED_NETWORK_SWITCH_SKUS = [
  "M4250-GSM4212PX-10P",
  "M4250-GSM4230PX-26P",
  "M4250-GSM4248PX-40P",
  "M4300-XSM4316PA-16X",
  "M4300-XSM4324CS-24X",
];

const EXPECTED_DEPENDENCY_CLASSIFICATIONS = new Map([
  ["CAB-HAOC-FRL-XX", "cable"],
  ["CAB-HAOC-XX", "cable"],
  ["CAB-HAOC-XX-C", "cable"],
  ["CAB-HAOC-XX-P", "cable"],
  ["EXP-HDMI-DVI", "cable"],
  ["EXP-HDMI-USBC", "cable"],
  ["EXP-HDMI-VGA", "cable"],
  ["IDB-CBL-SPINE", "cable"],
  ["IDB-HDMI-C", "accessory"],
  ["IDB-K2-C", "accessory"],
  ["IDB-PWR-SCH", "power-supply"],
  ["IDB-PWR-UK", "power-supply"],
  ["IDB-RJ45-C", "accessory"],
  ["NHD-124-RACK-1U", "rack"],
  ["NHD-140-RACK-1U", "rack"],
  ["NHD-RACK4-BLK", "rack"],
  ["PSU-20V-6A-BOX", "power-supply"],
  ["PSU-20V-6A-WP", "power-supply"],
  ["SR-10G-MM-SFPP", "dependency"],
  ["SR-1G-MM-SFP", "dependency"],
  ["TX-SCL-HDBT", "dependency"],
  ["TX-SCL-HDMI", "dependency"],
]);

type DependencyPolicyEntry = {
  sku: string;
  classification: string;
  reason: string;
};

type CoveragePolicy = {
  schemaVersion: number;
  dependencyOnly: DependencyPolicyEntry[];
};

function catalogSkus(): string[] {
  return (canonicalStore.products as Array<{ sku?: string; doNotSpec?: boolean }>)
    .filter((entry) => entry.doNotSpec !== true)
    .map((entry) => String(entry.sku ?? "").toUpperCase())
    .filter(Boolean);
}

function readCoveragePolicy(): CoveragePolicy {
  return JSON.parse(fs.readFileSync(policyPath, "utf8")) as CoveragePolicy;
}

function runCoverageAudit(): string {
  return execFileSync(process.execPath, [auditPath], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

function readActiveBacklog(document: string): string[] {
  const afterHeading = document.split("## Active SKUs still needing a governed story")[1] ?? "";
  const section = afterHeading.split("## Dependency-only exclusions")[0] ?? "";
  return [...section.matchAll(/^- \[ \] (.+)$/gm)].map((match) => match[1].trim());
}

describe("product story coverage ratchet", () => {
  it("never drops below the governed-story baseline", () => {
    expect(PRODUCT_STORIES.length).toBeGreaterThanOrEqual(MIN_TOTAL_STORIES);
  });

  it("has no duplicate story SKUs", () => {
    const skus = PRODUCT_STORIES.map((story) => story.sku.toUpperCase());
    expect(new Set(skus).size).toBe(skus.length);
  });

  it("keeps at least the baseline number of live-catalogue SKUs governed", () => {
    const stories = new Set(PRODUCT_STORIES.map((story) => story.sku.toUpperCase()));
    const covered = catalogSkus().filter((sku) => stories.has(sku));
    expect(covered.length).toBeGreaterThanOrEqual(MIN_CATALOG_SKUS_COVERED);
  });
});

describe("product story backlog hygiene", () => {
  it("uses governed classifications for cable and rack dependencies", () => {
    const policy = readCoveragePolicy();
    expect(policy.schemaVersion).toBe(1);

    const bySku = new Map(
      policy.dependencyOnly.map((entry) => [entry.sku.toUpperCase(), entry]),
    );

    for (const [sku, classification] of EXPECTED_DEPENDENCY_CLASSIFICATIONS) {
      expect(bySku.get(sku)?.classification).toBe(classification);
      expect(bySku.get(sku)?.reason.trim().length).toBeGreaterThan(0);
    }
  });

  it("keeps dependency-only products in the canonical catalogue", () => {
    const catalogue = new Set(catalogSkus());
    for (const sku of EXPECTED_DEPENDENCY_CLASSIFICATIONS.keys()) {
      expect(catalogue.has(sku)).toBe(true);
    }
  });

  it("keeps the five M4250/M4300 network switches as governed stories, not dependency-only exclusions", () => {
    const policy = readCoveragePolicy();
    const excluded = new Set(policy.dependencyOnly.map((entry) => entry.sku.toUpperCase()));
    const storied = new Set(PRODUCT_STORIES.map((story) => story.sku.toUpperCase()));
    const catalogue = new Set(catalogSkus());

    for (const sku of GOVERNED_NETWORK_SWITCH_SKUS) {
      expect(storied.has(sku), `${sku} should have a governed story`).toBe(true);
      expect(excluded.has(sku), `${sku} should not be excluded from story coverage`).toBe(false);
      expect(catalogue.has(sku), `${sku} should stay in the canonical catalogue`).toBe(true);
    }
  });

  it("reports only genuine uncovered lead products with deterministic counts", () => {
    // The audit script writes docs/product-story-coverage-backlog.md for real
    // (it's the same tool `npm run audit:story-coverage` runs), and it fully
    // overwrites that file rather than preserving the separate
    // "<!-- lifecycle-manual-decisions -->" section that
    // `npm run lifecycle:manual-decisions` appends afterwards. Running this
    // test standalone would otherwise leave the tracked doc missing that
    // section. Snapshot and restore it so this test's real side effect never
    // leaks into the working tree, regardless of what order/isolation it runs
    // under.
    const originalDocument = fs.readFileSync(backlogPath, "utf8");
    try {
      const firstOutput = runCoverageAudit();
      const firstDocument = fs.readFileSync(backlogPath, "utf8");
      const secondOutput = runCoverageAudit();
      const secondDocument = fs.readFileSync(backlogPath, "utf8");

      expect(secondOutput).toBe(firstOutput);
      expect(secondDocument).toBe(firstDocument);
      expect(readActiveBacklog(firstDocument)).toEqual(EXPECTED_ACTIVE_BACKLOG);

      for (const sku of EXPECTED_DEPENDENCY_CLASSIFICATIONS.keys()) {
        expect(readActiveBacklog(firstDocument)).not.toContain(sku);
      }

      expect(firstDocument).toContain("Governed stories: **173** (reviewed **43**, catalogue-grounded **130**)");
      expect(firstDocument).toContain("Active catalogue SKUs (alias-deduped): **157**");
      expect(firstDocument).toContain("Active covered: **157 (100%)** · Active uncovered: **0**");
      expect(firstDocument).toContain("cable **37**, dependency-only **14**");
      expect(firstDocument).toContain("NHD-124-RACK-1U — rack:");
    } finally {
      fs.writeFileSync(backlogPath, originalDocument);
    }
  });
});
