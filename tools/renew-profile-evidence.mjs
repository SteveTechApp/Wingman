/**
 * Evidence-renewal write path for human-verified WyreStorm profiles.
 *
 * A re-check, not a re-confirmation: after a reviewer opens the live official
 * page and confirms the profile values still match, this appends one dated
 * evidence entry. Status, verifiedBy, confirmedFields, values and older
 * evidence entries stay unchanged.
 *
 * Usage:
 *   node tools/renew-profile-evidence.mjs --sku SYN-KEY10 --reviewer "Name" \
 *     --note "What the live official page showed"
 *
 * The evidence URL is taken from the newest existing evidence entry.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renewProfileEvidence } from "../server/governance/profile-confirmation.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROFILES_FILE = path.join(root, "data/governance/wyrestorm-technical-profiles.json");

function arg(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return "";
  const value = String(process.argv[index + 1] ?? "").trim();
  return value.startsWith("--") ? "" : value;
}

const sku = arg("--sku");
const reviewer = arg("--reviewer");
const note = arg("--note");

if (!sku || !reviewer || !note) {
  console.error("[renew-evidence] --sku, --reviewer and --note are required.");
  process.exit(1);
}

const payload = JSON.parse(fs.readFileSync(PROFILES_FILE, "utf8"));
const profiles = Array.isArray(payload.profiles) ? payload.profiles : [];
const profile = profiles.find((candidate) => String(candidate.sku ?? "").toUpperCase() === sku.toUpperCase());
const newest = [...(profile?.evidence ?? [])].reverse().find((entry) => String(entry?.sourceUrl ?? "").trim());
const evidenceUrl = String(newest?.sourceUrl ?? "").trim();

const result = await renewProfileEvidence({ sku, reviewer, evidenceUrl, note }, PROFILES_FILE);
if (!result.ok) {
  console.error(`[renew-evidence] FAILED ${sku}: ${result.error}`);
  process.exit(1);
}

const added = result.profile.evidence.at(-1);
console.log(`[renew-evidence] RENEWED ${sku}: evidence dated ${added.reviewedOn} by ${added.reviewer} -> ${added.sourceUrl}`);
