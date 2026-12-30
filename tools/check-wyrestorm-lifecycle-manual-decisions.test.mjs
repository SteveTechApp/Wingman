import { runToolBare } from "./test-spawn-guard.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

function runLifecycle(args, options) {
  return runToolBare(process.execPath, args, "lifecycle", options);
}

const scriptPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "check-wyrestorm-lifecycle-manual-decisions.mjs",
);

function runScript(root, args = []) {
  return runLifecycle([scriptPath, ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

function makeTempRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lifecycle-manual-decisions-"));
  for (const relativePath of [
    "data/wyrestorm-lifecycle-manual-decisions.json",
    "docs/wyrestorm-lifecycle-manual-decisions.md",
    "docs/product-story-coverage-backlog.md",
    "src/wingman2/data/productStories.ts",
    "src/wingman2/data/productStoriesRoster2026.ts",
  ]) {
    const target = path.join(root, relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(relativePath, target);
  }
  return root;
}

describe("manual lifecycle decisions doc check", () => {
  it("fails when the JSON changes without regenerating the doc, and the generator fixes it", () => {
    const root = makeTempRoot();
    try {
      const jsonPath = path.join(root, "data/wyrestorm-lifecycle-manual-decisions.json");
      const docPath = path.join(root, "docs/wyrestorm-lifecycle-manual-decisions.md");
      const decisions = JSON.parse(fs.readFileSync(jsonPath, "utf8").replace(/^\uFEFF/, ""));
      decisions.keep.push("TEST-DRIFT-SKU");
      fs.writeFileSync(jsonPath, JSON.stringify(decisions, null, 2) + "\n", "utf8");

      const stale = runScript(root, ["--check"]);
      expect(stale.status).toBe(1);
      expect(stale.stderr).toContain("wyrestorm-lifecycle-manual-decisions.md is missing or stale");
      expect(stale.stderr).toContain("product-story-coverage-backlog.md is missing or has a stale generated manual lifecycle section");
      expect(fs.readFileSync(docPath, "utf8")).not.toContain("TEST-DRIFT-SKU");

      const generated = runScript(root);
      expect(generated.status).toBe(0);
      expect(fs.readFileSync(docPath, "utf8")).toContain("- TEST-DRIFT-SKU");

      const current = runScript(root, ["--check"]);
      expect(current.status).toBe(0);
      expect(current.stdout).toContain("Manual decisions doc is current.");
      expect(current.stdout).toContain("Backlog manual decisions section is current.");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails when only the generated backlog section drifts, and the generator repairs it", () => {
    const root = makeTempRoot();
    try {
      const backlogPath = path.join(root, "docs/product-story-coverage-backlog.md");
      const original = fs.readFileSync(backlogPath, "utf8");
      fs.writeFileSync(
        backlogPath,
        original.replace("- APO-210-UC\n", "- APO-210-UC\n- STALE-BACKLOG-SKU\n"),
        "utf8",
      );

      const stale = runScript(root, ["--check"]);
      expect(stale.status).toBe(1);
      expect(stale.stderr).toContain("product-story-coverage-backlog.md is missing or has a stale generated manual lifecycle section");
      expect(stale.stdout).toContain("Manual decisions doc is current.");

      const generated = runScript(root);
      expect(generated.status).toBe(0);
      expect(fs.readFileSync(backlogPath, "utf8")).not.toContain("STALE-BACKLOG-SKU");

      const current = runScript(root, ["--check"]);
      expect(current.status).toBe(0);
      expect(current.stdout).toContain("Backlog manual decisions section is current.");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
