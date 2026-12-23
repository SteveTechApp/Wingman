/**
 * Regenerate or refresh the golden competitor-match-decision baseline from the
 * live spec engine, then verify it still matches the engine (the drift gate).
 *
 * Default (no flag): full rewrite via SNAPSHOT_COMPETITOR_DECISIONS=write -
 * every row becomes a fresh pending-review machine baseline. Destructive to
 * human approvals, so only use after deliberately reviewing an engine or data
 * change that alters comparison outcomes wholesale.
 *
 * `--preserve`: in-place refresh via SNAPSHOT_COMPETITOR_DECISIONS=refresh -
 * rows whose outcome changed are updated, approved fingerprint notes are synced
 * from the source catalogue, generated engine-snapshot evidence is regenerated
 * from the structured fields, and approved rows keep their approval unless their
 * decision type, target or option set moved, or their rating dropped or
 * gapFields increased (which fails loudly, requiring re-review). Other metric
 * changes refresh the engineSnapshot in place without demoting approval. A
 * structured `reviewedOverride` keeps the reviewed target when the engine moves.
 * When nothing changed, the ledger file and its timestamp are left alone. Once
 * verification passes, the pending review register is cleared because the
 * baseline now matches the engine.
 *
 * `--accept-demotions`: with `--preserve`, accept reviewed approved-row
 * demotions and return those rows to pending-review instead of stopping.
 *
 * `--review-register`: record changed leads and decision types without updating
 * the baseline, so the changed results can be reviewed before release.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const reviewRegisterPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../data/governance/competitor-match-review.json",
);
const testFile = "src/wingman2/lib/competitorMatchDecisions.snapshot.test.ts";
const preserve = process.argv.includes("--preserve");
const acceptDemotions = process.argv.includes("--accept-demotions");
const reportOnly = process.argv.includes("--review-register");
const mode = reportOnly ? "review-register" : preserve ? "refresh" : "write";

// `shell: true` so the npx shim resolves on every platform (cmd.exe on
// Windows, sh elsewhere).
const write = spawnSync("npx", ["vitest", "run", "--config", "vitest.config.catalogue.ts", testFile], {
  shell: true,
  env: {
    ...process.env,
    SNAPSHOT_COMPETITOR_DECISIONS: mode,
    SNAPSHOT_ALLOW_APPROVAL_DEMOTION: acceptDemotions ? "true" : "",
  },
  stdio: "inherit",
});

if (write.status !== 0) {
  console.error(`[snapshot] failed to ${mode} the baseline ledger`);
  process.exit(write.status ?? 1);
}

if (reportOnly) process.exit(0);

console.log("[snapshot] verifying the written baseline against the live engine...");
const verify = spawnSync("npx", ["vitest", "run", "--config", "vitest.config.catalogue.ts", testFile], {
  shell: true,
  env: {
    ...process.env,
    SNAPSHOT_COMPETITOR_DECISIONS: "",
    SNAPSHOT_REFRESH_VERIFY: mode === "refresh" ? "true" : "",
  },
  stdio: "inherit",
});

if (verify.status === 0 && mode === "refresh") {
  fs.writeFileSync(reviewRegisterPath, "[]\n", "utf8");
}

process.exit(verify.status ?? 1);
