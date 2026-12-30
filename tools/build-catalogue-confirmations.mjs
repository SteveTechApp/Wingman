#!/usr/bin/env node
// Regenerate the pending competitor-match section of
// docs/CATALOGUE_CONFIRMATIONS.md from the governed decision ledger.
//
// A row keeps its existing "Checks before quoting" text only while its proposal
// is unchanged. A changed or new proposal uses the ledger's quote blockers and
// dependencies. Run with --check to fail when the doc and ledger disagree.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DOC_FILE = path.join(root, "docs", "CATALOGUE_CONFIRMATIONS.md");
const LEDGER_FILE = path.join(root, "data", "governance", "competitor-match-decisions.json");
const START_HEADING = "## Pending competitor matches";
const END_HEADING = "## Competitor source records";

function cleanCell(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/\|/g, "/")
    .trim();
}

function label(decision) {
  return `${decision.competitorManufacturer} ${decision.competitorSku}`;
}

function proposal(decision) {
  const snapshot = decision.engineSnapshot ?? {};
  if (!decision.wyrestormSku) {
    return `No target (review-required) ${snapshot.rating ?? 0} points, ${snapshot.gapFields ?? 0} gaps`;
  }
  const options = snapshot.topSkus?.length ? `. Options include ${snapshot.topSkus.join(", ")}` : "";
  return `${decision.wyrestormSku} (${decision.decisionType}) ${snapshot.rating ?? 0} points, ${snapshot.gapFields ?? 0} gaps${options}`;
}

function existingRows(section) {
  const rows = new Map();
  for (const line of section.split(/\r?\n/)) {
    if (!line.startsWith("| ") || line.startsWith("| Competitor") || line.startsWith("|---")) continue;
    const cells = line.slice(1, -1).split("|").map((cell) => cell.trim());
    if (cells.length === 3) rows.set(cells[0], { proposal: cells[1], checks: cells[2] });
  }
  return rows;
}

function ledgerChecks(decision) {
  return [...(decision.quoteBlockers ?? []), ...(decision.dependencies ?? [])]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function pendingSection(pending, rows) {
  const lines = [
    START_HEADING,
    "",
    "Confirm or reject the proposed match and check the listed limitations. For a row with no target, decide whether to retain it without a recommendation.",
    "",
    "The full current proposals are in data/governance/competitor-match-decisions.json.",
    "",
    "| Competitor | Current proposal | Checks before quoting |",
    "|---|---|---|",
  ];

  for (const decision of [...pending].sort((a, b) => label(a).localeCompare(label(b)))) {
    const name = label(decision);
    const current = proposal(decision);
    const previous = rows.get(name);
    const checks = previous?.proposal === current
      ? previous.checks
      : ledgerChecks(decision) || "Confirm the proposed match against the current manufacturer source before quoting.";
    lines.push(`| ${cleanCell(name)} | ${cleanCell(current)} | ${cleanCell(checks)} |`);
  }
  return lines.join("\n");
}

export function buildDocument(doc, decisions) {
  const start = doc.indexOf(START_HEADING);
  const end = doc.indexOf(END_HEADING);
  if (start < 0 || end < start) {
    throw new Error(`Could not find ${START_HEADING} before ${END_HEADING}.`);
  }

  const pending = decisions.filter((decision) => decision.reviewStatus === "pending-review");
  const next = `${doc.slice(0, start)}${pendingSection(pending, existingRows(doc.slice(start, end)))}\n\n${doc.slice(end)}`;
  return next.replace(
    /^\| Competitor matches \| \d+ \|.*\|$/m,
    `| Competitor matches | ${pending.length} | Review ${pending.length} pending matches. |`,
  );
}

function runCli() {
  const doc = readFileSync(DOC_FILE, "utf8");
  const ledger = JSON.parse(readFileSync(LEDGER_FILE, "utf8"));
  const next = buildDocument(doc, ledger.decisions ?? []);

  if (!process.argv.includes("--check")) {
    writeFileSync(DOC_FILE, next, "utf8");
    console.log("[catalogue-confirmations] regenerated pending competitor matches.");
    return;
  }

  if (next !== doc) {
    console.error("[catalogue-confirmations] docs/CATALOGUE_CONFIRMATIONS.md is out of date with the competitor ledger. Run npm run sync:catalogue-confirmations.");
    process.exit(1);
  }
  console.log("[catalogue-confirmations] pending competitor doc matches the ledger.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli();
