/**
 * Project governed technical-profile facts into source enrichment.
 *
 * Usage:
 *   node tools/apply-governed-product-facts.mjs
 *   node tools/apply-governed-product-facts.mjs --check
 *
 * The canonical store and public product-intelligence files are rebuilt from
 * enrichment by the product-data pipeline after this script runs.
 */
import fs from "node:fs";
import path from "node:path";
import { projectGovernedFacts } from "./lib/governed-product-facts.mjs";

const root = process.cwd();
const checkOnly = process.argv.includes("--check");
const profilesPath = path.join(root, "data", "governance", "wyrestorm-technical-profiles.json");
const enrichmentPath = path.join(root, "data-sources", "wyrestorm", "enrichment.json");

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function normaliseSku(value) {
  return String(value ?? "").trim().toUpperCase();
}

const profilePayload = readJson(profilesPath);
const profiles = Array.isArray(profilePayload.profiles) ? profilePayload.profiles : [];
const profilesBySku = new Map(profiles.map((profile) => [normaliseSku(profile?.sku), profile]));
const enrichment = readJson(enrichmentPath);
if (!Array.isArray(enrichment)) {
  console.error("[governed-product-facts] enrichment.json must contain an array.");
  process.exit(1);
}

const changed = [];
for (let index = 0; index < enrichment.length; index += 1) {
  const row = enrichment[index];
  const sku = normaliseSku(row?.sku ?? row?.id);
  const profile = profilesBySku.get(sku);
  if (!profile) continue;
  const next = projectGovernedFacts(row, profile);
  if (JSON.stringify(next) === JSON.stringify(row)) continue;
  changed.push(sku);
  if (!checkOnly) enrichment[index] = next;
}

if (checkOnly) {
  if (changed.length) {
    console.error(
      `[governed-product-facts] ${changed.length} enrichment row(s) differ from governed technical profiles: ${changed.join(", ")}. Run: node tools/apply-governed-product-facts.mjs`,
    );
    process.exit(1);
  }
  console.log("[governed-product-facts] Enrichment matches governed technical profiles.");
  process.exit(0);
}

if (changed.length) {
  fs.writeFileSync(enrichmentPath, `${JSON.stringify(enrichment, null, 2)}\n`, "utf8");
  console.log(`[governed-product-facts] Updated ${changed.length} enrichment row(s): ${changed.join(", ")}`);
} else {
  console.log("[governed-product-facts] No enrichment rows changed.");
}
