#!/usr/bin/env node
/**
 * Guards the pre-commit hook's steps and keeps CI's pre-commit lane aligned
 * with the hook.
 *
 * The hook is the first gate a commit meets. Dropping one of its early guards
 * or replacing `precommit:check` with a subset makes commits pass locally while
 * the checks still look wired in `package.json`. CI's `Pre-commit lane ×2` job
 * characterizes the same command the hook runs, so a lane that falls back to a
 * narrower script stops exercising the hook people use every day.
 *
 * Usage: node tools/check-precommit-hook.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LANE_SCRIPTS } from "./characterize-test-lane.mjs";
import { precommitSteps } from "./run-precommit-checks.mjs";

export const HOOK_FILE = ".githooks/pre-commit";
export const CI_FILE = ".github/workflows/ci.yml";
export const GUARD_SCRIPT = "check:precommit-hook";
export const REQUIRED_HOOK_STEPS = [
  { id: "override floors", pattern: /npm run(?:\s+--silent)?\s+check:override-floors\b/ },
  { id: "tracked-asset duplicates", pattern: /vitest run src\/__tests__\/trackedAssetDuplicates\.test\.ts\b/ },
  { id: "dead CSS autofix", pattern: /node tools\/autofix-dead-css\.mjs\b/ },
  { id: "dead CSS gate", pattern: /npm run(?:\s+--silent)?\s+check:dead-css\b/ },
  { id: "local precommit check", pattern: /npm run(?:\s+--silent)?\s+precommit:check\b/ },
];

const executableHookLines = (hook) =>
  String(hook ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+#.*$/, "").trim())
    .filter((line) => line && !line.startsWith("#"));

/** What is wrong with the hook and CI pre-commit lane, as actionable sentences. */
export function collectPrecommitHookProblems({
  hook,
  scripts,
  ci,
  laneScripts = LANE_SCRIPTS,
}) {
  const problems = [];
  const lines = executableHookLines(hook);
  const active = lines.join("\n");

  for (const step of REQUIRED_HOOK_STEPS) {
    if (!step.pattern.test(active)) {
      problems.push(
        `${HOOK_FILE} no longer runs the ${step.id} step. Restore it so a commit cannot bypass this guard.`,
      );
    }
  }

  for (const script of ["precommit:check", "check:override-floors", "check:dead-css"]) {
    if (!scripts?.[script]) {
      problems.push(`package.json has no \`${script}\` script, so the hook calls a missing step.`);
    }
  }
  if (scripts?.["precommit:check"] !== "node tools/run-precommit-checks.mjs") {
    problems.push(
      `package.json's \`precommit:check\` must run \`node tools/run-precommit-checks.mjs\`; the hook and CI lane rely on the shared parallel runner.`,
    );
  }

  const precommitLine = lines.findIndex((line) => /\bnpm run(?:\s+--silent)?\s+precommit:check\b/.test(line));
  const earlyExit = lines.findIndex((line, index) => index < precommitLine && /\bexit 0\b/.test(line));
  if (precommitLine >= 0 && earlyExit >= 0) {
    problems.push(
      `${HOOK_FILE} exits 0 before \`precommit:check\` (line ${earlyExit + 1}), so the main verification lane is skipped.`,
    );
  }

  const steps = precommitSteps(scripts);
  if (!steps.includes("test")) {
    problems.push(
      "`precommit:check` no longer reaches the behavioral `test` suite through `verify:fast`; the hook would pass without running tests.",
    );
  }

  if (laneScripts?.precommit !== "precommit:check") {
    problems.push(
      `CI's pre-commit lane runs \`${String(laneScripts?.precommit)}\`, not the hook's \`precommit:check\`. Set LANE_SCRIPTS.precommit to the same command the hook runs.`,
    );
  }
  const precommitJob = String(ci ?? "").match(/\n[ ]{2}precommit-pass:\n([\s\S]*?)(?=\n[ ]{2}[A-Za-z0-9_-]+:\n|$)/)?.[1] ?? "";
  if (!precommitJob) {
    problems.push(`${CI_FILE} has no \`precommit-pass:\` job, so CI no longer characterizes the local pre-commit lane.`);
  } else if (!/characterize-test-lane\.mjs\s+precommit\b/.test(precommitJob)) {
    problems.push(
      `${CI_FILE}'s \`precommit-pass\` job does not run \`tools/characterize-test-lane.mjs precommit\`, so its matrix no longer measures the hook's command.`,
    );
  }
  if (!/\n[ ]{2}precommit-lane-twice:\n/.test(String(ci ?? ""))) {
    problems.push(`${CI_FILE} has no \`precommit-lane-twice:\` job to summarize both pre-commit passes.`);
  }

  return problems;
}

/** Read the tree's own hook, scripts and workflow and return the problems. */
export function checkPrecommitHook(projectRoot) {
  const hook = fs.readFileSync(path.join(projectRoot, HOOK_FILE), "utf8");
  const scripts = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8")).scripts ?? {};
  const ci = fs.readFileSync(path.join(projectRoot, CI_FILE), "utf8");
  return collectPrecommitHookProblems({ hook, scripts, ci });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  let problems;
  try {
    problems = checkPrecommitHook(root);
  } catch (caught) {
    console.error(`[precommit-hook] ${caught instanceof Error ? caught.message : String(caught)}`);
    process.exit(1);
  }
  if (problems.length) {
    console.error("[precommit-hook] Check failed:");
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    "[precommit-hook] OK — the local hook runs every required step, and CI's pre-commit lane runs the same `precommit:check` command.",
  );
}
