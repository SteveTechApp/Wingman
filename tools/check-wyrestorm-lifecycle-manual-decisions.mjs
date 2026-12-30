import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { readStorySourceText } from "./lib/story-source-files.mjs";

const decisionsPath = "data/wyrestorm-lifecycle-manual-decisions.json";
const manualDecisionsDocPath = "docs/wyrestorm-lifecycle-manual-decisions.md";
const backlogPath = "docs/product-story-coverage-backlog.md";

const decisions = JSON.parse(readFileSync(decisionsPath, "utf8").replace(/^\uFEFF/, ""));
const keep = decisions.keep.map((sku) => sku.toUpperCase());
const doNotUse = decisions.doNotUse.map((sku) => sku.toUpperCase());
const notes = Array.isArray(decisions.notes) ? decisions.notes.map(String) : [];

const duplicated = keep.filter((sku) => doNotUse.includes(sku));

if (duplicated.length > 0) {
  throw new Error(`Manual lifecycle decision conflict: ${duplicated.join(", ")}`);
}

if (keep.includes("SW-0X01-8K") || doNotUse.includes("SW-0X01-8K")) {
  throw new Error("SW-0X01-8K is a shared page reference, not a catalogue SKU; use EXP-SW-0201-8K and EXP-SW-0401-8K.");
}

if (!notes.some((note) => note.includes("SW-0X01-8K"))) {
  throw new Error("Manual lifecycle decisions must keep the SW-0X01-8K shared-page note.");
}

const productStories = readStorySourceText().toUpperCase();
// Match whole SKU-shaped tokens rather than raw substrings - a naive
// `.includes()` check flags false positives whenever a do-not-use SKU is a
// dash-separated prefix of a different, legitimately storied SKU (e.g.
// "NHD-500" inside "NHD-500-E-TX", or "NHD-500-T" inside "NHD-500-TXRX-V2").
const skuTokens = new Set(productStories.match(/\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+\b/g) || []);
const storyOffenders = doNotUse.filter((sku) => skuTokens.has(sku));

if (storyOffenders.length > 0) {
  throw new Error(`Do-not-use SKUs still referenced in productStories.ts: ${storyOffenders.join(", ")}`);
}

const checkMode = process.argv.includes("--check");

const manualDecisionsDoc = [
  "# WyreStorm lifecycle manual decisions",
  "",
  `> Generated from \`${decisionsPath}\` by \`npm run lifecycle:manual-decisions\`. Do not edit by hand.`,
  "",
  "These decisions record reviewed handling for currently unlisted or ambiguous WyreStorm SKUs.",
  "",
  "## Keep / allow for review or storying",
  "",
  ...keep.map((sku) => `- ${sku}`),
  "",
  "## Do not use / block from storying",
  "",
  ...doNotUse.map((sku) => `- ${sku}`),
  "",
  "## Notes",
  "",
  ...notes.map((note) => `- ${note}`),
  "",
].join("\n");

const marker = "<!-- lifecycle-manual-decisions -->";
const manualSection = `
${marker}

## Manual lifecycle decisions

These SKUs have been reviewed separately from the generated lifecycle status.

### Keep / allow for review or storying

${keep.map((sku) => `- ${sku}`).join("\n")}

### Do not use / block from storying

${doNotUse.map((sku) => `- ${sku}`).join("\n")}

### Shared-page note

- The shared 0X01 product page resolves to two saleable SKUs: EXP-SW-0201-8K (2 HDMI inputs) and EXP-SW-0401-8K (4 HDMI inputs). Both have one HDMI output.
`;

if (checkMode) {
  const current = existsSync(manualDecisionsDocPath)
    ? readFileSync(manualDecisionsDocPath, "utf8").replace(/\r\n/g, "\n")
    : null;
  if (current !== manualDecisionsDoc) {
    console.error(
      `[lifecycle-manual-decisions] FAIL: ${manualDecisionsDocPath} is missing or stale. Run npm run lifecycle:manual-decisions and commit the refreshed doc.`,
    );
    process.exitCode = 1;
  } else {
    console.log("[lifecycle-manual-decisions] Manual decisions doc is current.");
  }

  const backlog = existsSync(backlogPath)
    ? readFileSync(backlogPath, "utf8").replace(/\r\n/g, "\n")
    : null;
  const markerIndex = backlog ? backlog.indexOf(marker) : -1;
  const currentSection = markerIndex >= 0 ? backlog.slice(markerIndex).trimEnd() : null;
  if (currentSection !== manualSection.trimStart().trimEnd()) {
    console.error(
      `[lifecycle-manual-decisions] FAIL: ${backlogPath} is missing or has a stale generated manual lifecycle section. Run npm run lifecycle:manual-decisions and commit the refreshed backlog.`,
    );
    process.exitCode = 1;
  } else {
    console.log("[lifecycle-manual-decisions] Backlog manual decisions section is current.");
  }
} else {
  writeFileSync(manualDecisionsDocPath, manualDecisionsDoc, "utf8");

  let backlog = "";
  try {
    backlog = readFileSync(backlogPath, "utf8");
  } catch {
    backlog = "# Product story coverage backlog\n";
  }

  const markerIndex = backlog.indexOf(marker);

  if (markerIndex >= 0) {
    backlog = backlog.slice(0, markerIndex).trimEnd() + "\n\n" + manualSection.trimStart();
  }

  if (markerIndex < 0) {
    backlog = backlog.trimEnd() + "\n\n" + manualSection.trimStart();
  }

  writeFileSync(backlogPath, backlog.trimEnd() + "\n", "utf8");
}

console.log("[lifecycle-manual-decisions] Keep:", keep.length);
console.log("[lifecycle-manual-decisions] Do not use:", doNotUse.length);
console.log("[lifecycle-manual-decisions] Story offenders:", storyOffenders.length);
