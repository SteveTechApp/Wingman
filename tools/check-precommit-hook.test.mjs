import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { collectPrecommitHookProblems } from "./check-precommit-hook.mjs";

const read = (relative) => readFileSync(path.resolve(process.cwd(), relative), "utf8");
const scripts = JSON.parse(read("package.json")).scripts ?? {};
const hook = read(".githooks/pre-commit");
const ci = read(".github/workflows/ci.yml");
const laneScripts = { precommit: "precommit:check", crash: "test:crash-atomicity" };

const problemsFor = (overrides = {}) =>
  collectPrecommitHookProblems({
    hook: overrides.hook ?? hook,
    scripts: overrides.scripts ?? scripts,
    ci: overrides.ci ?? ci,
    laneScripts: overrides.laneScripts ?? laneScripts,
  });

describe("pre-commit hook and CI lane", () => {
  it("passes this repository's hook, runner and workflow", () => {
    expect(problemsFor()).toEqual([]);
  });

  it.each(["check:override-floors", "precommit:check", "autofix-dead-css.mjs", "check:dead-css"])(
    "fails when the hook drops the %s step",
    (marker) => {
      const stripped = hook
        .split(/\r?\n/)
        .filter((line) => !line.includes(marker))
        .join("\n");
      if (!stripped) throw new Error("hook fixture is empty");
      const problems = problemsFor({ hook: stripped });
      expect(problems.length).toBeGreaterThan(0);
      expect(problems.join("\n")).toContain("no longer runs");
    },
  );

  it("fails when the hook drops the tracked-asset duplicate step", () => {
    const stripped = hook.replace(/npx --no-install vitest run src\/__tests__\/trackedAssetDuplicates\.test\.ts/g, "");
    expect(problemsFor({ hook: stripped }).join("\n")).toContain("tracked-asset duplicates");
  });

  it("fails when the hook exits 0 before the main check", () => {
    const broken = hook.replace('echo "Wingman pre-commit..."', 'echo "Wingman pre-commit..."\nexit 0');
    expect(problemsFor({ hook: broken }).join("\n")).toContain("exits 0 before `precommit:check`");
  });

  it("fails when precommit:check stops pointing at the shared runner", () => {
    const brokenScripts = { ...scripts, "precommit:check": "npm run typecheck" };
    expect(problemsFor({ scripts: brokenScripts }).join("\n")).toContain("must run `node tools/run-precommit-checks.mjs`");
  });

  it("fails when CI's pre-commit lane runs a narrower command than the hook", () => {
    const problems = problemsFor({ laneScripts: { ...laneScripts, precommit: "test" } });
    expect(problems.join("\n")).toContain("CI's pre-commit lane runs `test`, not the hook's `precommit:check`");
  });

  it("fails when the CI pre-commit job or summary job is missing", () => {
    const ciWithoutJob = ci.replace(/\n[ ]{2}precommit-pass:\n[\s\S]*?(?=\n[ ]{2}[A-Za-z0-9_-]+:\n)/, "\n");
    expect(problemsFor({ ci: ciWithoutJob }).join("\n")).toContain("no `precommit-pass:` job");
    const ciWithoutSummary = ci.replace("\n  precommit-lane-twice:\n", "\n  other-job:\n");
    expect(problemsFor({ ci: ciWithoutSummary }).join("\n")).toContain("no `precommit-lane-twice:` job");
  });
});
