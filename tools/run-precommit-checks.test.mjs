import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { precommitSteps } from "./run-precommit-checks.mjs";

const read = (relative) => readFileSync(path.resolve(process.cwd(), relative), "utf8");

describe("pre-commit checks", () => {
  it("runs every verify:fast script plus architecture boundaries", () => {
    const scripts = JSON.parse(read("package.json")).scripts ?? {};
    const steps = precommitSteps(scripts);
    for (const match of String(scripts["verify:fast"] ?? "").matchAll(/npm run ([a-zA-Z0-9:_-]+)/g)) {
      expect(steps, match[1]).toContain(match[1]);
    }
    expect(steps).toContain("check:architecture-boundaries");
  });

  it("keeps precommit:check wired to the parallel runner in the hook", () => {
    const scripts = JSON.parse(read("package.json")).scripts ?? {};
    expect(scripts["precommit:check"]).toBe("node tools/run-precommit-checks.mjs");
    expect(read(".githooks/pre-commit")).toContain("npm run precommit:check");
  });
});
