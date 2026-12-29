#!/usr/bin/env node
// Regenerate the pending competitor-match section of
// docs/CATALOGUE_CONFIRMATIONS.md from the governed decision ledger.
//
// The ledger is the source of truth for what needs human confirmation. The
// doc keeps the curated "Checks before quoting" text for rows it already
// lists, and falls back to the decision quote blockers for new rows. Run with
// --check to fail when the doc and ledger disagree.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DOC_FILE = path.join(root, "docs", "CATALOGUE_CONFIRMATIONS.md");
const LEDGER_FILE = path.join(root, "data", "governance", "competitor-match-decisions.json");
const END_HEADING = "## Competitor source records";
const START_HEADINGS = ["## Reopened competitor matches", "## Existing pending matches", "## Pending competitor matches"];

const RETURNED_TO_PENDING = [
  "AMX NMX-ENC-N2412A",
  "AVPro Edge MXNet-1G-E",
  "Crestron DM-MD8X8",
  "Extron NAV E 101",
  "Extron NAV E 501",
  "Just Add Power MC-TX2",
  "Just Add Power MC-TX3",
  "Just Add Power UL-759A",
  "Lightware VINX-120-HDMI-ENC",
  "ZeeVee ZUHD60-1E",
  "ZeeVee ZyPerUHD Encoder",
];

function cleanCell(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

export function competitorLabel(decision) {
  return `${decision.competitorManufacturer} ${decision.competitorSku}`;
}

export function renderProposal(decision) {
  const snapshot = decision.engineSnapshot ?? {};
  if (decision.decisionType === "review-required" || !decision.wyrestormSku) {
    return `No target (review-required) ${Number(snapshot.rating) || 0} points, ${Number(snapshot.gapFields) || 0} gaps`;
  }
  const options = Array.isArray(snapshot.topSkus) && snapshot.topSkus.length > 0
    ? `. Options include ${snapshot.topSkus.join(", ")}`
    : "";
  return `${decision.wyrestormSku} (${decision.decisionType}) ${Number(snapshot.rating) || 0} points, ${Number(snapshot.gapFields) || 0} gaps${options}`;
}

function existingRows(doc) {
  const rows = new Map();
  let inCompetitorSection = false;
  for (const line of doc.split(/\r?\n/)) {
    if (line.startsWith("## ")) {
      inCompetitorSection = line.startsWith("## Reopened competitor matches") ||
        line.startsWith("## Existing pending matches") ||
        line.startsWith("## Pending competitor matches");
      continue;
    }
    if (!inCompetitorSection || !line.startsWith("|")) continue;
    const cells = line.slice(1, -1).split("|").map((cell) => cell.trim());
    if (cells.length < 3 || cells[0] === "Competitor" || /^-+$/.test(cells[0])) continue;
    const checks = cells[cells.length - 1];
    const proposal = cells[cells.length - 2];
    if (checks) rows.set(cells[0], { proposal, checks });
  }
  return rows;
}

export function pendingSection(pending, rows) {
  const lines = [
    "## Pending competitor matches",
    "",
    "Confirm or reject the proposed match and check the listed limitations. For a row with no target, decide whether to retain it without a recommendation.",
    "",
    `The 29 December refresh returned ${RETURNED_TO_PENDING.length} approved matches to pending review because their target or option set moved: ${RETURNED_TO_PENDING.join(", ")}. The full current proposals are in data/governance/competitor-match-decisions.json.`,
    "",
    "| Competitor | Current proposal | Checks before quoting |",
    "|---|---|---|",
  ];

  for (const decision of [...pending].sort((a, b) => competitorLabel(a).localeCompare(competitorLabel(b)))) {
    const label = competitorLabel(decision);
    const proposal = renderProposal(decision);
    const previous = rows.get(label);
    const ledgerChecks = [
      ...(Array.isArray(decision.quoteBlockers) ? decision.quoteBlockers : []),
      ...(Array.isArray(decision.dependencies) ? decision.dependencies : []),
    ].join(" ").replace(/\s+/g, " ").trim();
    const text = previous && previous.proposal === proposal
      ? previous.checks
      : ledgerChecks || "Confirm the proposed match against the current manufacturer source before quoting.";
    lines.push(`| ${cleanCell(label)} | ${cleanCell(proposal)} | ${cleanCell(text)} |`);
  }
  return lines.join("\n");
}

export function buildDocument(doc, decisions) {
  const pending = decisions.filter((decision) => decision.reviewStatus === "pending-review");
  const rows = existingRows(doc);
  const start = START_HEADINGS
    .map((heading) => doc.indexOf(heading))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0];
  const end = doc.indexOf(END_HEADING);
  if (start === undefined || end < 0 || end < start) {
    throw new Error("Could not find the competitor-match and source-record sections in docs/CATALOGUE_CONFIRMATIONS.md.");
  }

  let next = `${doc.slice(0, start)}${pendingSection(pending, rows)}\n\n${doc.slice(end)}`;
  next = next.replace(
    /^\| Competitor matches \| \d+ \|.*\|$/m,
    `| Competitor matches | ${pending.length} | Review ${pending.length} pending matches, including ${RETURNED_TO_PENDING.length} returned to pending review on 29 December. |`,
  );
  return next;
}

function runCli() {
  if (!existsSync(DOC_FILE) || !existsSync(LEDGER_FILE)) {
    console.error("[catalogue-confirmations] missing confirmation doc or competitor ledger");
    process.exit(1);
  }
  const doc = readFileSync(DOC_FILE, "utf8");
  const ledger = JSON.parse(readFileSync(LEDGER_FILE, "utf8"));
  const decisions = Array.isArray(ledger.decisions) ? ledger.decisions : [];
  const next = buildDocument(doc, decisions);
  const check = process.argv.includes("--check");

  if (check) {
    if (next !== doc) {
      console.error("[catalogue-confirmations] docs/CATALOGUE_CONFIRMATIONS.md is out of date with the competitor ledger. Run npm run sync:catalogue-confirmations.");
      process.exit(1);
    }
    console.log("[catalogue-confirmations] pending competitor doc matches the ledger.");
    return;
  }

  writeFileSync(DOC_FILE, next, "utf8");
  console.log("[catalogue-confirmations] regenerated pending competitor matches.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli();
