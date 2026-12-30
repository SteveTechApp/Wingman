import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { readCsv } from "./product-update-utils.mjs";
import { successorAcceptabilityProblem } from "./check-lifecycle-successor-refs.mjs";
import { readStorySourceText } from "./lib/story-source-files.mjs";
import { loadLifecycleRows, RETIRED_LIFECYCLE_STATUSES, resolveSkuStatus } from "./lib/sku-lifecycle.mjs";
import { collectLifecycleCopyMentions } from "./lib/lifecycle-copy-scan.mjs";

/**
 * WyreStorm product lifecycle reconciliation.
 *
 * The mechanism that keeps product information honest as the catalogue changes.
 * It diffs the authoritative lifecycle/product CSVs against what the app actually
 * ships - the product-intelligence index and the governed sales stories - and
 * reports the drift that a human needs to act on:
 *
 *   BLOCKED   indexed products that are discontinued or do-not-spec
 *   ADD       active products missing from the index
 *   REVIEW    indexed products not on any business list (stale / unknown)
 *   SUPERSEDED version families where a discontinued SKU has an active successor
 *   REFUSED   version-family promotions whose successor is not active - these are
 *             NOT surfaced as promotion candidates (a pair promoted into
 *             WYRESTORM_SUPERSESSIONS must name a current, quotable product, the
 *             same active-successor rule the runtime supersession table enforces)
 *   STORIES   governed stories that lead with, or recommend, a non-active SKU
 *   CALL CARDS call-card records for a non-active SKU
 *   POSITIONING positioning-card SKUs or attach references for a non-active SKU
 *   COMMERCIAL OVERRIDES commercial call-card overrides for a non-active SKU
 *   CURATED COPY static curated call-card copy for a non-active SKU
 *   SOLUTION NAMES solution product display names for a non-active SKU
 *   TOOL SEED COPY practical-copy tool seeds for a non-active SKU
 *   PRODUCT MEDIA media-index records for a non-active SKU
 *   EXTENDER MODES extender operating-mode rows for a non-active SKU
 *   GUIDE RECORDS product-guide import records for a non-active SKU
 *   MEDIA KIT OVERRIDES kit overview photo keys for a non-active SKU
 *   CATALOG OVERRIDES catalog intelligence override keys for a non-active SKU
 *   USB TIER RULES USB tier rule keys for a non-active SKU
 *   SCENARIOS real AV scenario SKU references for a non-active SKU
 *   COMPARE SCORING compare scoring SKU literals for a non-active SKU
 *   STORY COPY active story copy mentioning a retired SKU
 *   POSITIONING COPY active positioning copy mentioning a retired SKU
 *   CALL CARD COPY active call-card copy mentioning a retired SKU
 *
 * Run: node tools/reconcile-wyrestorm-lifecycle.mjs   (npm run lifecycle:reconcile)
 * Writes docs/wyrestorm-lifecycle-reconciliation.md and prints a summary.
 * Run with `--check` to compare the committed report without writing it; a missing
 * or stale report exits non-zero.
 * Exits non-zero when any checked surface contains discontinued or do-not-spec
 * drift. Unlisted, review and cable entries are reported for review without failing.
 *
 * Refresh cadence: import current WyreStorm business lists with
 * `npm run product-update:import-lifecycle`, review the source diff, then run this.
 * It does not edit data.
 */

const repoRoot = process.cwd();
const indexPath = path.join(repoRoot, "public", "product-intelligence-summary.json");
const reportPath = path.join(repoRoot, "docs", "wyrestorm-lifecycle-reconciliation.md");
const lifecycleStatusRows = loadLifecycleRows(repoRoot);

const normKey = (value) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9]+/g, "");

const lifecycleRows = readCsv("data-sources/wyrestorm/lifecycle.csv");
const lifecycleByKey = new Map(lifecycleRows.map((row) => [normKey(row.sku), row]));

const statusOf = (sku) => {
  const key = normKey(sku);
  const status = String(lifecycleByKey.get(key)?.lifecycle_status ?? "").toLowerCase();
  if (status === "do-not-spec") return "do-not-spec";
  if (["discontinued", "eol", "superseded", "archive"].includes(status)) return "discontinued";
  if (lifecycleByKey.get(key)?.business_status === "cable") return "cable";
  if (status === "active") return "active";
  return "unlisted";
};
const skusWithStatus = (status) => lifecycleRows.map((row) => row.sku).filter((sku) => statusOf(sku) === status);
const active = { skus: skusWithStatus("active"), keys: new Set(skusWithStatus("active").map(normKey)) };
const discontinued = { skus: skusWithStatus("discontinued") };
const doNotSpec = { skus: skusWithStatus("do-not-spec") };
const cable = { skus: skusWithStatus("cable") };

// --- Product index --------------------------------------------------------
const index = JSON.parse(readFileSync(indexPath, "utf8"));
const indexProducts = Array.isArray(index) ? index : index.products ?? [];
const indexedSkus = indexProducts.map((p) => String(p?.sku ?? "")).filter(Boolean);
const indexedKeys = new Set(indexedSkus.map(normKey));

// --- Governed stories -----------------------------------------------------
const storiesText = readStorySourceText(repoRoot);
const STORY_LEAD_SKU_PATTERN = /\n\s*sku:\s*"([^"]+)",\s*\n\s*plainEnglishName:/g;
const STORY_WORKS_WITH_SKU_PATTERN = /\{\s*sku:\s*"([^"]+)",\s*reason:/g;
const storySkus = [...storiesText.matchAll(STORY_LEAD_SKU_PATTERN)].map((m) => m[1]);

/**
 * Reports governed stories that lead with or recommend a non-active SKU.
 * Uses the shared canonical/alias-aware lifecycle resolver instead of the
 * punctuation-normalised key, so a malformed spelling such as "HALO 80" does
 * not quietly match the active "HALO-80" row.
 */
export function collectStoryDrift(text = storiesText, rows = lifecycleStatusRows) {
  const statusFor = (sku) => resolveSkuStatus(sku, rows);
  const source = String(text ?? "");
  const leads = [...source.matchAll(STORY_LEAD_SKU_PATTERN)].map((m) => m[1]);
  const worksWith = [...source.matchAll(STORY_WORKS_WITH_SKU_PATTERN)].map((m) => m[1]);
  const issues = [];
  for (const sku of leads) {
    const status = statusFor(sku);
    if (status !== "active") issues.push({ sku, where: "story lead", status });
  }
  for (const sku of [...new Set(worksWith)]) {
    const status = statusFor(sku);
    if (status !== "active") issues.push({ sku, where: "worksWith", status });
  }
  return issues;
}

/**
 * Checks the copy and data-map surfaces that sit beside the indexed product
 * data for non-active SKUs (anything other than active).
 * Uses the shared alias-aware lifecycle status, so a legacy placeholder with an
 * active canonical SKU is not flagged. Exported so the drift check can be
 * tested against sample files and against the repo.
 */
export function collectSurfaceDrift(root = repoRoot, rows = lifecycleStatusRows) {
  const statusFor = (sku) => resolveSkuStatus(sku, rows);
  const uniqueIssues = (entries) => {
    const byKey = new Map();
    for (const entry of entries) {
      const sku = String(entry.sku ?? "").trim();
      if (!sku) continue;
      const status = statusFor(sku);
      if (status === "active") continue;
      const key = `${sku.toUpperCase()}::${entry.where}`;
      if (!byKey.has(key)) byKey.set(key, { sku, where: entry.where, status });
    }
    return [...byKey.values()].sort(
      (a, b) => a.sku.localeCompare(b.sku) || a.where.localeCompare(b.where),
    );
  };

  const callCardPayload = JSON.parse(
    readFileSync(path.join(root, "public", "product-call-card-products.json"), "utf8"),
  );
  const callCardRecords = Array.isArray(callCardPayload) ? callCardPayload : callCardPayload.products ?? [];
  const callCards = uniqueIssues(
    callCardRecords.map((record) => ({ sku: record?.sku, where: "call-card record" })),
  );

  const positioningText = readFileSync(
    path.join(root, "src", "wingman2", "data", "productPositioningCards.ts"),
    "utf8",
  );
  const positioning = uniqueIssues([
    ...[...positioningText.matchAll(/^\s{4}sku:\s*"([^"]+)"/gm)].map((match) => ({
      sku: match[1],
      where: "card",
    })),
    ...[...positioningText.matchAll(/\{[ \t]*sku:\s*"([^"]+)"/g)].map((match) => ({
      sku: match[1],
      where: "attach reference",
    })),
  ]);

  const commercialOverrideText = readFileSync(
    path.join(root, "src", "wingman2", "lib", "productCallCommercialOverrides.ts"),
    "utf8",
  );
  const commercialOverridesBlock =
    commercialOverrideText.match(
      /const PRODUCT_CALL_COMMERCIAL_OVERRIDES(?::[^=]+)? = \{([\s\S]*?)\n\};/,
    )?.[1] ?? "";
  const commercialOverrides = uniqueIssues(
    [...commercialOverridesBlock.matchAll(/^\s{2}"([^"]+)":/gm)].map((match) => ({
      sku: match[1],
      where: "commercial override",
    })),
  );

  const callCardsPageText = readFileSync(
    path.join(root, "src", "wingman2", "pages", "ProductCallCardsPage.tsx"),
    "utf8",
  );
  const curatedCopyBlock =
    callCardsPageText.match(/const CURATED(?::[^=]+)? = \{([\s\S]*?)\n\};/)?.[1] ?? "";
  const curatedCopy = uniqueIssues(
    [...curatedCopyBlock.matchAll(/^\s{2}"([^"]+)":/gm)].map((match) => ({
      sku: match[1],
      where: "curated call-card copy",
    })),
  );

  const solutionNamesText = readFileSync(
    path.join(root, "src", "wingman2", "lib", "wyrestormSolutionProductNames.ts"),
    "utf8",
  );
  const solutionNamesBlock =
    solutionNamesText.match(/const PRODUCT_NAMES(?::[^=]+)? = \{([\s\S]*?)\n\};/)?.[1] ?? "";
  const solutionNames = uniqueIssues(
    [...solutionNamesBlock.matchAll(/^\s{2}"([^"]+)":/gm)].map((match) => ({
      sku: match[1],
      where: "solution product name",
    })),
  );

  const copySeedText = readFileSync(
    path.join(root, "tools", "repair-product-call-card-practical-copy.mjs"),
    "utf8",
  );
  const overridesBlock =
    copySeedText.match(/const TOP_SKU_TALK_TRACK_OVERRIDES = \{([\s\S]*?)\n\};/)?.[1] ?? "";
  const seedCopy = uniqueIssues(
    [...overridesBlock.matchAll(/^\s{2}"([^"]+)":\s*$/gm)].map((match) => ({
      sku: match[1],
      where: "tool seed copy",
    })),
  );

  const readOptional = (relativePath) => {
    const filePath = path.join(root, relativePath);
    return existsSync(filePath) ? readFileSync(filePath, "utf8") : "";
  };

  const mediaJson = readOptional("public/product-media-index.json");
  const mediaPayload = mediaJson ? JSON.parse(mediaJson) : {};
  const productMedia = uniqueIssues(
    [...new Set([
      ...(Array.isArray(mediaPayload.products) ? mediaPayload.products : [])
        .map((record) => String(record?.sku ?? "").trim())
        .filter(Boolean),
      ...Object.keys(mediaPayload.lookup ?? {}),
    ])].map((sku) => ({ sku, where: "product media record" })),
  );

  const extenderText = readOptional("src/wingman2/lib/avExtenderModes.ts");
  const extenderBlock = extenderText.match(/const operatingModes[^=]*= \{([\s\S]*?)\n\};/)?.[1] ?? "";
  const extenderModes = uniqueIssues(
    [...extenderBlock.matchAll(/^\s{2}"([^"]+)":/gm)].map((match) => ({
      sku: match[1],
      where: "extender operating mode",
    })),
  );

  const guideText = readOptional("tools/import-wyrestorm-product-guide.mjs");
  const guideBlock = guideText.match(/const GUIDE_ONLY_RECORDS = \{([\s\S]*?)\n\};/)?.[1] ?? "";
  const guideRecords = uniqueIssues(
    [...guideBlock.matchAll(/^\s{2}"([^"]+)":/gm)].map((match) => ({
      sku: match[1],
      where: "product-guide record",
    })),
  );

  const productMediaText = readOptional("src/wingman2/data/productMedia.ts");
  const kitOverviewBlock = productMediaText.match(/const kitOverviewUrls[^=]*= \{([\s\S]*?)\n\};/)?.[1] ?? "";
  const mediaKitOverrides = uniqueIssues(
    [...kitOverviewBlock.matchAll(/^\s{2}"([^"]+)":/gm)].map((match) => ({
      sku: match[1],
      where: "media kit overview",
    })),
  );

  const catalogText = readOptional("src/features/catalog/catalogIntelligence.ts");
  const catalogOverrideBlock = catalogText.match(/const MANUAL_OVERRIDES[^=]*= \{([\s\S]*?)\n\};/)?.[1] ?? "";
  const catalogOverrides = uniqueIssues(
    [...catalogOverrideBlock.matchAll(/^\s{2}"([^"]+)":/gm)].map((match) => ({
      sku: match[1],
      where: "catalog override",
    })),
  );

  const usbRulesText = readOptional("src/wingman2/data/usbTierRules.ts");
  const usbRulesBlock = usbRulesText.match(/export const USB_TIER_RULES[^=]*= \[([\s\S]*?)\n\] as const;/)?.[1] ?? "";
  const usbTierRules = uniqueIssues(
    [...usbRulesBlock.matchAll(/^\s{4}sku:\s*"([^"]+)"/gm)].map((match) => ({
      sku: match[1],
      where: "USB tier rule",
    })),
  );

  const scenarioText = readOptional("data/wingman-real-av-scenarios.json");
  const scenarioPayload = scenarioText ? JSON.parse(scenarioText) : {};
  const scenarioSkus = [];
  for (const scenario of Array.isArray(scenarioPayload.scenarios) ? scenarioPayload.scenarios : []) {
    for (const field of ["leadProducts", "requiredDependencies", "acceptableArchitectures"]) {
      const values = Array.isArray(scenario?.expected?.[field]) ? scenario.expected[field] : [];
      for (const value of values) {
        for (const match of String(value ?? "").matchAll(/\b[A-Z][A-Z0-9]{1,11}(?:-[A-Z0-9]+)+\b/g)) {
          scenarioSkus.push({ sku: match[0], where: "scenario reference" });
        }
      }
    }
  }
  const scenarios = uniqueIssues(scenarioSkus);

  const compareScoringText = readOptional("src/wingman2/pages/compare/compareCandidateScoring.ts");
  const compareScoring = uniqueIssues(
    [...compareScoringText.matchAll(/["'`]([A-Z][A-Z0-9]{1,11}(?:-[A-Z0-9]+)+)["'`]/g)].map((match) => ({
      sku: match[1],
      where: "compare scoring reference",
    })),
  );

  const copyMentions = collectLifecycleCopyMentions(root, rows);
  const storyCopy = uniqueIssues(copyMentions.storyCopy);
  const positioningCopy = uniqueIssues(copyMentions.positioningCopy);
  const callCardCopy = uniqueIssues(copyMentions.callCardCopy);

  return {
    callCards,
    positioning,
    commercialOverrides,
    curatedCopy,
    solutionNames,
    seedCopy,
    productMedia,
    extenderModes,
    guideRecords,
    mediaKitOverrides,
    catalogOverrides,
    usbTierRules,
    scenarios,
    compareScoring,
    storyCopy,
    positioningCopy,
    callCardCopy,
  };
}

// --- Reconciliation -------------------------------------------------------
const archive = indexedSkus.filter((sku) => ["discontinued", "do-not-spec"].includes(statusOf(sku)));
const add = active.skus.filter((sku) => !indexedKeys.has(normKey(sku)));
const review = indexedSkus.filter((sku) => statusOf(sku) === "unlisted");

// Version families: strip trailing version tokens to a base, group active+discon.
const baseKey = (sku) =>
  normKey(
    String(sku)
      .split(/[-\s]+/)
      .filter((token) => !/^(V\d+|MK\d+)$/i.test(token))
      .join("-"),
  );

/**
 * Splits every version family that contains both a discontinued and an active
 * member into source→successor promotion pairs, then applies the shared
 * active-successor rule to each pair. Returns the pairs that MAY be promoted
 * into WYRESTORM_SUPERSESSIONS and the ones that must be REFUSED (with the
 * rule's reason). Exported for the test suite; the runner uses the result to
 * render the SUPERSEDED / REFUSED report sections.
 */
export function classifyVersionFamilyPromotions(rows, familyMembers) {
  const rowBySku = new Map(rows.map((row) => [normKey(row.sku), row]));
  const families = new Map();
  for (const { sku, status } of familyMembers) {
    const base = baseKey(sku);
    if (!families.has(base)) families.set(base, []);
    families.get(base).push({ sku, status });
  }
  const inferredPairs = [...families.values()]
    .filter(
    (members) =>
      members.length > 1 &&
      members.some((m) => m.status === "discontinued") &&
      members.some((m) => m.status === "active"),
    )
    .flatMap((members) => {
    const dead = members.filter((m) => m.status === "discontinued");
    const live = members.filter((m) => m.status === "active");
    return dead.flatMap((d) => live.map((l) => ({ sourceSku: d.sku, successorSku: l.sku })));
    });
  const explicitPairs = familyMembers.flatMap(({ sku, status }) => {
    if (status !== "discontinued") return [];
    const successorSku = String(rowBySku.get(normKey(sku))?.successor ?? "").trim();
    return successorSku ? [{ sourceSku: sku, successorSku }] : [];
  });
  const pairs = [...new Map(
    [...explicitPairs, ...inferredPairs].map((pair) => [
      `${normKey(pair.sourceSku)}>${normKey(pair.successorSku)}`,
      pair,
    ]),
  ).values()];

  const acceptable = [];
  const refused = [];
  for (const pair of pairs) {
    const problem = successorAcceptabilityProblem(rows, pair.sourceSku, pair.successorSku);
    if (problem) refused.push({ ...pair, reason: problem });
    else acceptable.push(pair);
  }
  return { acceptable, refused };
}

const families = new Map();
for (const sku of [...active.skus, ...discontinued.skus]) {
  const base = baseKey(sku);
  if (!families.has(base)) families.set(base, []);
  families.get(base).push({ sku, status: statusOf(sku) });
}
const { acceptable: acceptablePairs, refused: refusedPairs } = classifyVersionFamilyPromotions(
  lifecycleRows,
  [...families.values()].flat(),
);
const superseded = acceptablePairs;

// Stories that lead with or recommend a non-active SKU.
const storyIssues = collectStoryDrift();

const surfaceDrift = collectSurfaceDrift();
const surfaceIssues = Object.values(surfaceDrift).flat();
const surfaceDriftCount = surfaceIssues.length;
const blockingSurfaceDriftCount = surfaceIssues.filter((issue) =>
  RETIRED_LIFECYCLE_STATUSES.has(String(issue.status ?? "").toLowerCase()),
).length;
const advisorySurfaceDriftCount = surfaceDriftCount - blockingSurfaceDriftCount;
const formatIssue = (issue) => `- ${issue.sku} — ${issue.where} — \`${issue.status}\``;

// --- Report ---------------------------------------------------------------
const lines = [];
lines.push("# WyreStorm lifecycle reconciliation");
lines.push("");
lines.push("> Generated by `npm run lifecycle:reconcile`. Do not edit by hand.");
lines.push("");
lines.push(`- Governed lifecycle source: active ${active.skus.length}, discontinued ${discontinued.skus.length}, do-not-spec ${doNotSpec.skus.length}, cable ${cable.skus.length}, review ${review.length}`);
lines.push(`- Indexed products: ${indexedSkus.length} · Governed stories: ${storySkus.length}`);
lines.push("");

const section = (title, body) => {
  lines.push(`## ${title}`);
  lines.push("");
  lines.push(body.length ? body : "_None._");
  lines.push("");
};

section(
  `BLOCKED — retained for history, excluded from recommendations (${archive.length})`,
  archive.sort().map((sku) => `- [ ] ${sku} (${statusOf(sku)})`).join("\n"),
);
section(
  `ADD — active products missing from the index (${add.length})`,
  add.sort().map((sku) => `- [ ] ${sku}`).join("\n"),
);
section(
  `REVIEW — indexed but on no business list (${review.length})`,
  review.sort().map((sku) => `- [ ] ${sku}`).join("\n"),
);
section(
  `SUPERSEDED — version families with a discontinued SKU and an active successor (${superseded.length})`,
  superseded.map((pair) => `- ${pair.sourceSku} → **${pair.successorSku}**`).join("\n"),
);
section(
  `REFUSED — version-family promotions whose successor is not active (${refusedPairs.length})`,
  refusedPairs
    .map(
      (pair) =>
        `- ${pair.sourceSku} → ${pair.successorSku} — ${pair.reason.replace(/^lifecycle: /, "")}`,
    )
    .join("\n"),
);
section(
  `STORIES — governed stories referencing a non-active SKU (${storyIssues.length})`,
  storyIssues
    .sort((a, b) => a.sku.localeCompare(b.sku))
    .map(formatIssue)
    .join("\n"),
);
section(
  `CALL CARDS — call-card records referencing a non-active SKU (${surfaceDrift.callCards.length})`,
  surfaceDrift.callCards.map(formatIssue).join("\n"),
);
section(
  `POSITIONING — positioning cards referencing a non-active SKU (${surfaceDrift.positioning.length})`,
  surfaceDrift.positioning.map(formatIssue).join("\n"),
);
section(
  `COMMERCIAL OVERRIDES — commercial call-card overrides referencing a non-active SKU (${surfaceDrift.commercialOverrides.length})`,
  surfaceDrift.commercialOverrides.map(formatIssue).join("\n"),
);
section(
  `CURATED COPY — static curated call-card copy referencing a non-active SKU (${surfaceDrift.curatedCopy.length})`,
  surfaceDrift.curatedCopy.map(formatIssue).join("\n"),
);
section(
  `SOLUTION NAMES — solution product names referencing a non-active SKU (${surfaceDrift.solutionNames.length})`,
  surfaceDrift.solutionNames.map(formatIssue).join("\n"),
);
section(
  `TOOL SEED COPY — practical-copy tool seeds referencing a non-active SKU (${surfaceDrift.seedCopy.length})`,
  surfaceDrift.seedCopy.map(formatIssue).join("\n"),
);
section(
  `PRODUCT MEDIA — media index entries referencing a non-active SKU (${surfaceDrift.productMedia.length})`,
  surfaceDrift.productMedia.map(formatIssue).join("\n"),
);
section(
  `EXTENDER MODES — extender operating-mode rows referencing a non-active SKU (${surfaceDrift.extenderModes.length})`,
  surfaceDrift.extenderModes.map(formatIssue).join("\n"),
);
section(
  `GUIDE RECORDS — product-guide import records referencing a non-active SKU (${surfaceDrift.guideRecords.length})`,
  surfaceDrift.guideRecords.map(formatIssue).join("\n"),
);
section(
  `MEDIA KIT OVERRIDES — kit overview photo keys referencing a non-active SKU (${surfaceDrift.mediaKitOverrides.length})`,
  surfaceDrift.mediaKitOverrides.map(formatIssue).join("\n"),
);
section(
  `CATALOG OVERRIDES — catalog intelligence override keys referencing a non-active SKU (${surfaceDrift.catalogOverrides.length})`,
  surfaceDrift.catalogOverrides.map(formatIssue).join("\n"),
);
section(
  `USB TIER RULES — USB tier rule keys referencing a non-active SKU (${surfaceDrift.usbTierRules.length})`,
  surfaceDrift.usbTierRules.map(formatIssue).join("\n"),
);
section(
  `SCENARIOS — real AV scenario references to a non-active SKU (${surfaceDrift.scenarios.length})`,
  surfaceDrift.scenarios.map(formatIssue).join("\n"),
);
section(
  `COMPARE SCORING — compare scoring SKU references to a non-active SKU (${surfaceDrift.compareScoring.length})`,
  surfaceDrift.compareScoring.map(formatIssue).join("\n"),
);
section(
  `STORY COPY — active story copy mentioning a retired SKU (${surfaceDrift.storyCopy.length})`,
  surfaceDrift.storyCopy.map(formatIssue).join("\n"),
);
section(
  `POSITIONING COPY — active positioning copy mentioning a retired SKU (${surfaceDrift.positioningCopy.length})`,
  surfaceDrift.positioningCopy.map(formatIssue).join("\n"),
);
section(
  `CALL CARD COPY — active call-card copy mentioning a retired SKU (${surfaceDrift.callCardCopy.length})`,
  surfaceDrift.callCardCopy.map(formatIssue).join("\n"),
);

const report = lines.join("\n");
const checkMode = process.argv.includes("--check");
const reportRelative = path.relative(repoRoot, reportPath).replace(/\\/g, "/");
if (checkMode) {
  const current = existsSync(reportPath)
    ? readFileSync(reportPath, "utf8").replace(/\r\n/g, "\n")
    : null;
  if (current !== report) {
    console.error(
      `[lifecycle] FAIL: ${reportRelative} is stale. Run npm run lifecycle:reconcile and commit the refreshed report.`,
    );
    process.exitCode = 1;
  } else {
    console.log(`[lifecycle] ${reportRelative} is current.`);
  }
} else {
  if (!existsSync(path.dirname(reportPath))) mkdirSync(path.dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, report);
}

console.log("[lifecycle] WyreStorm lifecycle reconciliation");
console.log(`[lifecycle]   BLOCKED (indexed & EoL/do-not-spec): ${archive.length}`);
console.log(`[lifecycle]   ADD (active & not indexed):          ${add.length}`);
console.log(`[lifecycle]   REVIEW (indexed & unlisted):         ${review.length}`);
console.log(`[lifecycle]   SUPERSEDED (version families):       ${superseded.length}`);
console.log(`[lifecycle]   REFUSED (successor not active):       ${refusedPairs.length}`);
console.log(`[lifecycle]   STORIES (referencing non-active):    ${storyIssues.length}`);
console.log(`[lifecycle]   CALL CARDS (non-active):            ${surfaceDrift.callCards.length}`);
console.log(`[lifecycle]   POSITIONING (non-active):           ${surfaceDrift.positioning.length}`);
console.log(`[lifecycle]   COMMERCIAL OVERRIDES (non-active):  ${surfaceDrift.commercialOverrides.length}`);
console.log(`[lifecycle]   CURATED COPY (non-active):         ${surfaceDrift.curatedCopy.length}`);
console.log(`[lifecycle]   SOLUTION NAMES (non-active):       ${surfaceDrift.solutionNames.length}`);
console.log(`[lifecycle]   TOOL SEED COPY (non-active):        ${surfaceDrift.seedCopy.length}`);
console.log(`[lifecycle]   PRODUCT MEDIA (non-active):         ${surfaceDrift.productMedia.length}`);
console.log(`[lifecycle]   EXTENDER MODES (non-active):        ${surfaceDrift.extenderModes.length}`);
console.log(`[lifecycle]   GUIDE RECORDS (non-active):         ${surfaceDrift.guideRecords.length}`);
console.log(`[lifecycle]   MEDIA KIT OVERRIDES (non-active):   ${surfaceDrift.mediaKitOverrides.length}`);
console.log(`[lifecycle]   CATALOG OVERRIDES (non-active):     ${surfaceDrift.catalogOverrides.length}`);
console.log(`[lifecycle]   USB TIER RULES (non-active):        ${surfaceDrift.usbTierRules.length}`);
console.log(`[lifecycle]   SCENARIOS (non-active):            ${surfaceDrift.scenarios.length}`);
console.log(`[lifecycle]   COMPARE SCORING (non-active):      ${surfaceDrift.compareScoring.length}`);
console.log(`[lifecycle]   STORY COPY (retired mentions):     ${surfaceDrift.storyCopy.length}`);
console.log(`[lifecycle]   POSITIONING COPY (retired):       ${surfaceDrift.positioningCopy.length}`);
console.log(`[lifecycle]   CALL CARD COPY (retired):          ${surfaceDrift.callCardCopy.length}`);
if (!checkMode) console.log(`[lifecycle] Report written to ${reportRelative}`);
if (advisorySurfaceDriftCount > 0) {
  console.log(
    `[lifecycle] Advisory: ${advisorySurfaceDriftCount} unlisted, review or cable SKU reference(s) reported for review (not failing).`,
  );
}
if (blockingSurfaceDriftCount > 0) {
  console.error(
    `[lifecycle] FAIL: ${blockingSurfaceDriftCount} retired or do-not-spec SKU reference(s) remain in scenarios, compare scoring, story copy, positioning copy, call-card copy, call cards, positioning cards, commercial overrides, curated call-card copy, solution product names, tool seed copy, product media, extender modes, product-guide records, media kit overrides, catalog overrides or USB tier rules.`,
  );
  process.exitCode = 1;
}
