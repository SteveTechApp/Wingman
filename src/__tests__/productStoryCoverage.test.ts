import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { PRODUCT_STORIES, type ProductStory } from "../wingman2/data/productStories";
import canonicalStore from "../../data/wingman-canonical-product-store.json";

// Coverage ratchet. Governed product stories are the "high confidence" sales copy
// (everything else falls back to auto-generated positioning flagged for review in
// the UI). These baselines can only be RAISED: the point is that coverage never
// silently regresses and the gap stays visible and managed.
// The erroneous MXV MK2 listing counted once in both baselines. Its removal
// leaves every active lead covered, enforced independently below.
// 2026-12-29 lifecycle correction: stale story leads were removed for
// EX-100-H2-EARC, EX-35-G2, EX-35-H2-ARC, HALO 60, NHD-300-TX and
// SW-220-TX-W (166 stories). Five active SKUs moved to discontinued, so the
// live-catalogue coverage baseline is 153 (every active lead still covered).
const MIN_TOTAL_STORIES = 166;
// Every active lead catalogue SKU has a governed story (catalogue-grounded copy was
// authored for the active range, alias-deduped; cables, dependency-only exclusions,
// discontinued and do-not-spec SKUs are deliberately excluded per
// productStoriesLifecycle and data/product-story-coverage-policy.json).
const MIN_CATALOG_SKUS_COVERED = 153;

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

type StoryField =
  | "oneLinePosition"
  | "whatItIs"
  | "whatItDoes"
  | "whenToUse"
  | "whenNotToUse"
  | "quoteChecks"
  | "customerSafeWording"
  | "internalRepGuidance"
  | "keyFeatures";

type SwitchStoryFactExpectation = {
  sku: string;
  fieldFacts: Partial<Record<StoryField, readonly string[]>>;
  forbiddenCopyClaims?: readonly RegExp[];
};

const WRONG_600W_BUDGET_CLAIMS = [
  /\b600\s*W\s+(?:maximum\s+|total\s+)?(?:PoE\+?\s+)?(?:power|budget)\b/i,
  /\b(?:PoE\+?\s+)?(?:power|budget)\s+(?:of|is)\s+600\s*W\b/i,
  /\b(?:rated\s+(?:for|at)|up\s+to|supports?|provides?|maximum|max)\s+(?:a\s+)?600\s*W\b/i,
  /\bPoE(?:\+)?\s+(?:power|budget)\b[^.;]{0,25}\b600\s*W\b/i,
] as const;

const SWITCH_STORY_FACT_EXPECTATIONS: readonly SwitchStoryFactExpectation[] = [
  {
    sku: "M4250-GSM4212PX-10P",
    fieldFacts: {
      oneLinePosition: ["8 PoE+ ports, 2 SFP+ uplinks"],
      whatItIs: [
        "10-port 1GbE copper layout",
        "8x 1G PoE+ ports",
        "2x 1G non-PoE ports",
        "rated for 240W total PoE power",
        "2x SFP+ (1G/10G) uplinks",
      ],
      quoteChecks: ["240W PoE budget", "Confirm SFP+ uplink cabling and optics where used."],
      whenNotToUse: [
        "Do not assume the copper access ports provide 10G",
        "Do not exceed the 240W PoE budget",
      ],
      keyFeatures: ["8x 1G PoE+ ports with 240W budget"],
    },
  },
  {
    sku: "M4250-GSM4230PX-26P",
    fieldFacts: {
      oneLinePosition: ["24 PoE+ ports, a 480W PoE budget, 4 SFP+ uplinks"],
      whatItIs: [
        "26-port 1GbE copper layout",
        "24x 1G PoE+ ports",
        "2x 1G non-PoE ports",
        "rated for 480W total PoE power",
        "4x SFP+ (1G/10G) uplinks",
      ],
      quoteChecks: ["480W PoE budget", "Confirm SFP+ uplink cabling and optics where used."],
      whenNotToUse: [
        "Do not assume the copper access ports provide 10G",
        "Do not exceed the 480W PoE budget",
      ],
      keyFeatures: ["24x 1G PoE+ ports with 480W budget"],
    },
  },
  {
    sku: "M4250-GSM4248PX-40P",
    fieldFacts: {
      oneLinePosition: ["40 PoE+ ports, a 960W PoE budget, 8 SFP+ ports"],
      whatItIs: [
        "48-port layout",
        "40x 1G PoE+ ports",
        "rated for 960W total PoE power",
        "8x SFP+ (1G/10G) ports",
      ],
      quoteChecks: ["960W PoE budget", "Confirm SFP+ cabling and optics where used."],
      whenNotToUse: [
        "Do not assume the copper access ports provide 10G",
        "Do not exceed the 960W PoE budget",
      ],
      keyFeatures: ["40x 1G PoE+ ports with 960W budget", "8x SFP+ (1G/10G) ports"],
    },
  },
  {
    sku: "M4300-XSM4316PA-16X",
    fieldFacts: {
      oneLinePosition: ["16x 10GBASE-T PoE+ ports, a 199W PoE budget and no dedicated SFP+ uplinks"],
      whatItIs: [
        "16x 100M/1G/2.5G/5G/10GBASE-T PoE+ ports",
        "199W total PoE+ budget from the included 299W power supply",
        "one 1G out-of-band management port",
        "no dedicated SFP+ uplink ports",
      ],
      whenToUse: ["Uplinks or stacking can use the 16 copper 10G ports, because the switch has no dedicated SFP+ ports."],
      whenNotToUse: [
        "Do not specify it as 600W",
        "600W PSU variant is XSM4316PB with a 500W budget",
        "Do not plan dedicated SFP+ or fibre uplinks on this model",
      ],
      quoteChecks: ["199W PoE budget", "because the switch has no dedicated SFP+ ports."],
      keyFeatures: [
        "16x 10GBASE-T PoE+ ports (up to 10G)",
        "199W PoE+ budget with included 299W PSU",
        "No dedicated SFP+ uplinks; 1G out-of-band management port",
      ],
      internalRepGuidance: ["199W PoE budget with the included 299W PSU", "no dedicated SFP+ uplinks"],
    },
  },
  {
    sku: "M4300-XSM4324CS-24X",
    fieldFacts: {
      oneLinePosition: ["24x 10GBASE-T non-PoE copper ports and 4x SFP+ ports shared with four of the copper ports"],
      whatItIs: [
        "24x 100M/1G/10G copper ports (non-PoE)",
        "4x 1G/10G SFP+ ports shared with four of the copper ports",
      ],
      whatItDoes: ["It offers 24 ports in total, not 28"],
      whenNotToUse: [
        "Do not count the 4 shared SFP+ ports as extra ports beyond the 24 - each SFP+ port shares with a 10GBASE-T copper port",
      ],
      quoteChecks: ["does not provide PoE", "4x SFP+ ports shared with four copper ports"],
      customerSafeWording: ["24x 10GBASE-T non-PoE copper ports and 4x SFP+ ports shared with four of those copper ports"],
      internalRepGuidance: ["shared with four copper ports (24 ports total, not 28)"],
      keyFeatures: ["24x 10GBASE-T non-PoE copper ports", "4x SFP+ ports shared with four copper ports"],
    },
    forbiddenCopyClaims: [
      /\bPoE\+?\s+budget\b/i,
      /\bPoE\+?[-\s]capable\b/i,
      /\b28\s+ports?\b/i,
      /\bdedicated\s+SFP\+/i,
      /\b(?:[5-9]|[1-9]\d+)\s*SFP\+/i,
    ],
  },
];

const GOVERNED_NETWORK_SWITCH_SKUS = SWITCH_STORY_FACT_EXPECTATIONS.map((expectation) => expectation.sku);

function storyFieldText(story: ProductStory, field: StoryField): string {
  const value = story[field];
  return Array.isArray(value) ? value.join(" ") : value;
}

function storyCopy(story: ProductStory): string {
  return [
    story.plainEnglishName,
    story.oneLinePosition,
    story.whatItIs,
    story.whatItDoes,
    story.customerProblem,
    story.salesTalkTrack,
    ...story.idealApplications,
    story.familyContext,
    ...story.whenToUse,
    ...story.whenNotToUse,
    ...story.discoveryQuestions,
    ...story.quoteChecks,
    story.customerSafeWording,
    story.internalRepGuidance,
    ...story.keyFeatures,
  ].join(" ");
}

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

  it("pins port, PoE budget and uplink facts for the five network switch stories", () => {
    const switchStories = PRODUCT_STORIES.filter((story) => story.family === "Network Switch");
    expect(switchStories.map((story) => story.sku).sort()).toEqual(
      SWITCH_STORY_FACT_EXPECTATIONS.map((expectation) => expectation.sku).sort(),
    );

    for (const expectation of SWITCH_STORY_FACT_EXPECTATIONS) {
      const story = switchStories.find((entry) => entry.sku === expectation.sku);
      if (!story) throw new Error(`Missing network switch story: ${expectation.sku}`);
      for (const field of Object.keys(expectation.fieldFacts) as StoryField[]) {
        const fieldText = storyFieldText(story, field);
        for (const fact of expectation.fieldFacts[field] ?? []) {
          expect(fieldText, `${expectation.sku}.${field}: ${fact}`).toContain(fact);
        }
      }
      const copy = storyCopy(story);
      for (const pattern of WRONG_600W_BUDGET_CLAIMS) {
        expect(copy, `${expectation.sku}: wrong 600W budget claim ${pattern}`).not.toMatch(pattern);
      }
      for (const pattern of expectation.forbiddenCopyClaims ?? []) {
        expect(copy, `${expectation.sku}: forbidden copy claim ${pattern}`).not.toMatch(pattern);
      }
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

      expect(firstDocument).toContain("Governed stories: **166** (reviewed **41**, catalogue-grounded **125**)");
      expect(firstDocument).toContain("Active catalogue SKUs (alias-deduped): **151**");
      expect(firstDocument).toContain("Active covered: **151 (100%)** · Active uncovered: **0**");
      expect(firstDocument).toContain("cable **36**, dependency-only **14**, discontinued **0**, do-not-spec **1**");
      expect(firstDocument).toContain("NHD-124-RACK-1U — rack:");
    } finally {
      fs.writeFileSync(backlogPath, originalDocument);
    }
  });
});
