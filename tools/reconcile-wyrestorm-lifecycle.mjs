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
 * Writes docs/wyrestorm-lifecycle-reconciliation.md and prints a summary. Only
 * surfaces with findings appear by default; pass `--all-surfaces` to include the
 * zero-count surfaces too.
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
  const productMediaCopy = uniqueIssues(copyMentions.productMediaCopy);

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
    productMediaCopy,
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
export const RECONCILE_SECTION_KEYS = [
  "blocked",
  "add",
  "review",
  "superseded",
  "refused",
  "stories",
  "callCards",
  "positioning",
  "commercialOverrides",
  "curatedCopy",
  "solutionNames",
  "seedCopy",
  "productMedia",
  "extenderModes",
  "guideRecords",
  "mediaKitOverrides",
  "catalogOverrides",
  "usbTierRules",
  "scenarios",
  "compareScoring",
  "storyCopy",
  "positioningCopy",
  "callCardCopy",
  "productMediaCopy",
];
export const RECONCILE_STATUSES = [
  "discontinued",
  "do-not-spec",
  "unlisted",
  "review",
  "cable",
];

/** Parse CLI options without touching the tree, so tests can pin their rules. */
export function parseReconcileArgs(argv) {
  const options = {
    checkMode: false,
    showAllSurfaces: false,
    jsonMode: false,
    strictMode: false,
    surfaces: [],
    statuses: [],
    errors: [],
  };
  const addValues = (values, target, allowed, label) => {
    for (const raw of values) {
      const value = raw.trim();
      if (!value) {
        options.errors.push(`${label} needs a value`);
        continue;
      }
      if (!allowed.includes(value)) {
        options.errors.push(`Unknown ${label}: ${value}. Expected one of: ${allowed.join(", ")}`);
        continue;
      }
      if (!target.includes(value)) target.push(value);
    }
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--") continue;
    if (arg === "--check") options.checkMode = true;
    else if (arg === "--all-surfaces") options.showAllSurfaces = true;
    else if (arg === "--json") options.jsonMode = true;
    else if (arg === "--strict") options.strictMode = true;
    else if (arg === "--surface" || arg.startsWith("--surface=")) {
      const value = arg === "--surface" ? argv[++index] : arg.slice("--surface=".length);
      if (value === undefined || value === "" || (arg === "--surface" && value.startsWith("--"))) {
        options.errors.push("--surface needs a value");
        continue;
      }
      addValues(value.split(","), options.surfaces, RECONCILE_SECTION_KEYS, "surface");
    } else if (arg === "--status" || arg.startsWith("--status=")) {
      const value = arg === "--status" ? argv[++index] : arg.slice("--status=".length);
      if (value === undefined || value === "" || (arg === "--status" && value.startsWith("--"))) {
        options.errors.push("--status needs a value");
        continue;
      }
      addValues(value.split(","), options.statuses, RECONCILE_STATUSES, "status");
    } else {
      options.errors.push(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

// Active-successor hints for retired SKUs: explicit valid successors first, then
// inferred version-family pairs. Findings carry the hint so a reader knows what
// to use instead of only what is wrong.
const successorByKey = new Map();
for (const row of lifecycleRows) {
  const successorSku = String(row.successor ?? "").trim();
  if (!successorSku) continue;
  if (resolveSkuStatus(successorSku, lifecycleStatusRows) !== "active") continue;
  successorByKey.set(normKey(row.sku), successorSku);
}
for (const pair of acceptablePairs) {
  const key = normKey(pair.sourceSku);
  if (!successorByKey.has(key)) successorByKey.set(key, pair.successorSku);
}
const successorFor = (sku) => successorByKey.get(normKey(sku));
const withSuccessor = (issue) => {
  const successor = issue.successor ?? successorFor(issue.sku);
  return successor ? { ...issue, successor } : { ...issue };
};
const issueItems = (issues) => issues.map(withSuccessor);
const formatIssue = (issue) => {
  const hint = issue.successor ? ` → use \`${issue.successor}\`` : "";
  return `- ${issue.sku} — ${issue.where} — \`${issue.status}\`${hint}`;
};
const storyItems = storyIssues
  .slice()
  .sort((a, b) => a.sku.localeCompare(b.sku))
  .map(withSuccessor);
const blockedItems = archive
  .slice()
  .sort()
  .map((sku) => withSuccessor({ sku, status: statusOf(sku) }));
const addItems = add.slice().sort().map((sku) => ({ sku }));
const reviewItems = review.slice().sort().map((sku) => ({ sku }));
const supersededItems = superseded.map((pair) => ({ ...pair }));
const refusedItems = refusedPairs.map((pair) => ({ ...pair }));
const surfaceSections = [
  ["callCards", "CALL CARDS — call-card records referencing a non-active SKU", "CALL CARDS (non-active):"],
  ["positioning", "POSITIONING — positioning cards referencing a non-active SKU", "POSITIONING (non-active):"],
  ["commercialOverrides", "COMMERCIAL OVERRIDES — commercial call-card overrides referencing a non-active SKU", "COMMERCIAL OVERRIDES (non-active):"],
  ["curatedCopy", "CURATED COPY — static curated call-card copy referencing a non-active SKU", "CURATED COPY (non-active):"],
  ["solutionNames", "SOLUTION NAMES — solution product names referencing a non-active SKU", "SOLUTION NAMES (non-active):"],
  ["seedCopy", "TOOL SEED COPY — practical-copy tool seeds referencing a non-active SKU", "TOOL SEED COPY (non-active):"],
  ["productMedia", "PRODUCT MEDIA — media index entries referencing a non-active SKU", "PRODUCT MEDIA (non-active):"],
  ["extenderModes", "EXTENDER MODES — extender operating-mode rows referencing a non-active SKU", "EXTENDER MODES (non-active):"],
  ["guideRecords", "GUIDE RECORDS — product-guide import records referencing a non-active SKU", "GUIDE RECORDS (non-active):"],
  ["mediaKitOverrides", "MEDIA KIT OVERRIDES — kit overview photo keys referencing a non-active SKU", "MEDIA KIT OVERRIDES (non-active):"],
  ["catalogOverrides", "CATALOG OVERRIDES — catalog intelligence override keys referencing a non-active SKU", "CATALOG OVERRIDES (non-active):"],
  ["usbTierRules", "USB TIER RULES — USB tier rule keys referencing a non-active SKU", "USB TIER RULES (non-active):"],
  ["scenarios", "SCENARIOS — real AV scenario references to a non-active SKU", "SCENARIOS (non-active):"],
  ["compareScoring", "COMPARE SCORING — compare scoring SKU references to a non-active SKU", "COMPARE SCORING (non-active):"],
  ["storyCopy", "STORY COPY — active story copy mentioning a retired SKU", "STORY COPY (retired mentions):"],
  ["positioningCopy", "POSITIONING COPY — active positioning copy mentioning a retired SKU", "POSITIONING COPY (retired):"],
  ["callCardCopy", "CALL CARD COPY — active call-card copy mentioning a retired SKU", "CALL CARD COPY (retired):"],
  ["productMediaCopy", "PRODUCT MEDIA COPY — active media names or alt text mentioning a retired SKU", "PRODUCT MEDIA COPY (retired):"],
].map(([key, title, summaryLabel]) => ({
  key,
  title,
  summaryLabel,
  items: issueItems(surfaceDrift[key]),
}));

const allSections = [
  {
    key: "blocked",
    title: "BLOCKED — retained for history, excluded from recommendations",
    summaryLabel: "BLOCKED (indexed & EoL/do-not-spec):",
    items: blockedItems,
  },
  {
    key: "add",
    title: "ADD — active products missing from the index",
    summaryLabel: "ADD (active & not indexed):",
    items: addItems,
  },
  {
    key: "review",
    title: "REVIEW — indexed but on no business list",
    summaryLabel: "REVIEW (indexed & unlisted):",
    items: reviewItems,
  },
  {
    key: "superseded",
    title: "SUPERSEDED — version families with a discontinued SKU and an active successor",
    summaryLabel: "SUPERSEDED (version families):",
    items: supersededItems,
  },
  {
    key: "refused",
    title: "REFUSED — version-family promotions whose successor is not active",
    summaryLabel: "REFUSED (successor not active):",
    items: refusedItems,
  },
  {
    key: "stories",
    title: "STORIES — governed stories referencing a non-active SKU",
    summaryLabel: "STORIES (referencing non-active):",
    items: storyItems,
  },
  ...surfaceSections,
].map((entry) => ({ ...entry, count: entry.items.length }));

const renderItems = (key, items) => {
  if (key === "blocked") {
    return items
      .map((item) => `- [ ] ${item.sku} (${item.status})${item.successor ? ` → use **${item.successor}**` : ""}`)
      .join("\n");
  }
  if (key === "add" || key === "review") return items.map((item) => `- [ ] ${item.sku}`).join("\n");
  if (key === "superseded") return items.map((pair) => `- ${pair.sourceSku} → **${pair.successorSku}**`).join("\n");
  if (key === "refused") {
    return items
      .map((pair) => `- ${pair.sourceSku} → ${pair.successorSku} — ${pair.reason.replace(/^lifecycle: /, "")}`)
      .join("\n");
  }
  return items.map(formatIssue).join("\n");
};

const args = parseReconcileArgs(process.argv.slice(2));
const invalidArgs = args.errors.length > 0;
if (invalidArgs) {
  console.error("[lifecycle] FAIL: invalid arguments:");
  for (const error of args.errors) console.error(`  - ${error}`);
  process.exitCode = 1;
}

let selectedSections = allSections;
if (args.surfaces.length > 0) {
  selectedSections = selectedSections.filter((section) => args.surfaces.includes(section.key));
}
const candidateSections = selectedSections.map((section) => {
  const items =
    args.statuses.length === 0
      ? section.items
      : section.items.filter((item) => item.status && args.statuses.includes(item.status));
  return {
    ...section,
    items,
    count: items.length,
    body: renderItems(section.key, items),
  };
});
const visibleSections = candidateSections.filter(
  (section) => section.count > 0 || args.showAllSurfaces || args.surfaces.length > 0,
);
const hiddenSurfaceCount =
  args.showAllSurfaces || args.surfaces.length > 0
    ? 0
    : candidateSections.filter((section) => section.count === 0).length;

// --- Report ---------------------------------------------------------------
const lines = [];
lines.push("# WyreStorm lifecycle reconciliation");
lines.push("");
lines.push("> Generated by `npm run lifecycle:reconcile`. Do not edit by hand.");
lines.push("");
lines.push(`- Governed lifecycle source: active ${active.skus.length}, discontinued ${discontinued.skus.length}, do-not-spec ${doNotSpec.skus.length}, cable ${cable.skus.length}, review ${review.length}`);
lines.push(`- Indexed products: ${indexedSkus.length} · Governed stories: ${storySkus.length}`);
if (args.surfaces.length > 0) lines.push(`- Filtered to surfaces: ${args.surfaces.join(", ")}`);
if (args.statuses.length > 0) lines.push(`- Filtered to statuses: ${args.statuses.join(", ")}`);
if (hiddenSurfaceCount > 0) {
  lines.push(
    `- Surfaces with no findings hidden: ${hiddenSurfaceCount}. Run with \`--all-surfaces\` to include every surface.`,
  );
}
lines.push("");

const section = (title, body) => {
  lines.push(`## ${title}`);
  lines.push("");
  lines.push(body.length ? body : "_None._");
  lines.push("");
};

for (const entry of visibleSections) {
  section(`${entry.title} (${entry.count})`, entry.body);
}

const report = lines.join("\n");
const reportRelative = path.relative(repoRoot, reportPath).replace(/\\/g, "/");
if (!invalidArgs) {
  if (args.checkMode) {
    const current = existsSync(reportPath)
      ? readFileSync(reportPath, "utf8").replace(/\r\n/g, "\n")
      : null;
    if (current !== report) {
      console.error(
        `[lifecycle] FAIL: ${reportRelative} is stale. Run npm run lifecycle:reconcile and commit the refreshed report.`,
      );
      process.exitCode = 1;
    } else if (!args.jsonMode) {
      console.log(`[lifecycle] ${reportRelative} is current.`);
    }
  } else if (!args.jsonMode) {
    if (!existsSync(path.dirname(reportPath))) mkdirSync(path.dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, report);
  }
}

if (args.jsonMode && !invalidArgs) {
  const payload = {
    tool: "reconcile-wyrestorm-lifecycle",
    filters: { surfaces: args.surfaces, statuses: args.statuses },
    summary: {
      activeProducts: active.skus.length,
      discontinuedProducts: discontinued.skus.length,
      doNotSpecProducts: doNotSpec.skus.length,
      cableProducts: cable.skus.length,
      reviewProducts: review.length,
      indexedProducts: indexedSkus.length,
      governedStories: storySkus.length,
      blockingFindings: blockingSurfaceDriftCount,
      advisoryFindings: advisorySurfaceDriftCount,
      hiddenZeroFindingSections: hiddenSurfaceCount,
      strictMode: args.strictMode,
    },
    sections: visibleSections.map(({ key, title, summaryLabel, count, items }) => ({
      key,
      title,
      summaryLabel,
      count,
      items,
    })),
  };
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
} else if (!invalidArgs) {
  console.log("[lifecycle] WyreStorm lifecycle reconciliation");
  for (const entry of visibleSections) {
    console.log(`[lifecycle]   ${entry.summaryLabel.padEnd(36)} ${entry.count}`);
  }
  if (hiddenSurfaceCount > 0) {
    console.log(
      `[lifecycle]   ${hiddenSurfaceCount} surface(s) with no findings hidden; pass --all-surfaces to show all ${allSections.length}.`,
    );
  }
  if (!args.checkMode) console.log(`[lifecycle] Report written to ${reportRelative}`);
  if (advisorySurfaceDriftCount > 0) {
    console.log(
      `[lifecycle] Advisory: ${advisorySurfaceDriftCount} unlisted, review or cable SKU reference(s) reported for review (not failing).`,
    );
  }
}
if (blockingSurfaceDriftCount > 0) {
  console.error(
    `[lifecycle] FAIL: ${blockingSurfaceDriftCount} retired or do-not-spec SKU reference(s) remain in scenarios, compare scoring, story copy, positioning copy, call-card copy, product media names or alt text, call cards, positioning cards, commercial overrides, curated call-card copy, solution product names, tool seed copy, product media, extender modes, product-guide records, media kit overrides, catalog overrides or USB tier rules.`,
  );
  process.exitCode = 1;
}
if (args.strictMode && advisorySurfaceDriftCount > 0) {
  console.error(
    `[lifecycle] FAIL (--strict): ${advisorySurfaceDriftCount} unlisted, review or cable SKU reference(s) remain; strict mode treats advisory findings as failures.`,
  );
  process.exitCode = 1;
}
