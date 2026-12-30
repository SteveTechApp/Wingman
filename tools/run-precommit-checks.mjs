import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Runs every step of `verify:fast` plus the architecture boundary guard in
 * parallel for the pre-commit hook.
 *
 * The steps are the same checks, not a subset: the list is read from
 * `package.json`'s `verify:fast` chain, so a step added there runs in the hook
 * too. Running typecheck, lint and the full test suite one after another put
 * the hook over its time budget; the test suite already uses almost every core,
 * so hiding the single-core typecheck and lint passes saves their wall time.
 */
export function precommitSteps(scripts) {
  const verifyFast = String(scripts?.["verify:fast"] ?? "");
  const steps = [...verifyFast.matchAll(/npm run ([a-zA-Z0-9:_-]+)/g)].map((match) => match[1]);
  return [...new Set([...steps, "check:architecture-boundaries"])];
}

function runStep(step) {
  return new Promise((resolve) => {
    const child = spawn(`npm run ${step}`, {
      shell: true,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, FORCE_COLOR: "0" },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      resolve({ step, code: 1, stdout, stderr: `${stderr}${error.message}\n` });
    });
    child.on("close", (code, signal) => {
      resolve({
        step,
        code: Number.isInteger(code) ? code : 1,
        stdout,
        stderr: signal ? `${stderr}${step} killed by ${signal}\n` : stderr,
      });
    });
  });
}

export async function runPrecommitChecks() {
  const scripts = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")).scripts ?? {};
  const steps = precommitSteps(scripts);
  let failed = 0;

  await Promise.all(
    steps.map(async (step) => {
      const result = await runStep(step);
      if (result.code !== 0) failed += 1;
      console.log(`\n[precommit] --- ${step} (exit ${result.code}) ---`);
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
    }),
  );

  if (failed > 0) {
    console.error(`[precommit] FAIL: ${failed} of ${steps.length} checks failed.`);
    return 1;
  }
  console.log(`[precommit] OK — ${steps.length} checks passed in parallel.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runPrecommitChecks();
}
