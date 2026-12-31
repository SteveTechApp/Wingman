import { execFileSync } from "node:child_process";
import path from "node:path";
import type { TestInfo } from "@playwright/test";

// Run the real exporter with the same frozen date and assertions as the release gate.
// Each Playwright project and retry owns its files, including the writable manifest.
export function generateProposal(info: TestInfo) {
  const outputDir = info.outputPath("proposal");
  execFileSync(process.execPath, [
    path.resolve("node_modules/vitest/vitest.mjs"), "run",
    "src/wingman2/lib/proposalDocxExport.test.ts", "-t", "keeps the canonical completed proposal",
  ], {
    env: { ...process.env, WINGMAN_WRITE_PROPOSAL_PARITY: "1", WINGMAN_PARITY_TEST_DIR: outputDir },
    stdio: "inherit",
  });
  return outputDir;
}
