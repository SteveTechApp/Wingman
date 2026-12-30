import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  LANE_SCRIPTS,
  classifyRuns,
  runPass,
  summarizeLane,
} from "./characterize-test-lane.mjs";

const tempDirs = [];

function makeBaseDir() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "wingman-char-lane-"));
  tempDirs.push(directory);
  return directory;
}

function laneDir(baseDir, lane = "precommit") {
  return path.join(baseDir, "data", "runtime", "flake-characterization", lane);
}

function writePass(baseDir, pass, code, output = "") {
  const directory = laneDir(baseDir);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(
    path.join(directory, `result-pass-${pass}.json`),
    JSON.stringify({ lane: "precommit", pass, code }),
  );
  fs.writeFileSync(path.join(directory, `pass-${pass}.log`), output);
}

afterEach(() => {
  for (const directory of tempDirs.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe("characterize-test-lane", () => {
  it("distinguishes flakes in either order from failure and missing results", () => {
    expect(classifyRuns(0, 0)).toBe("passed");
    expect(classifyRuns(1, 0)).toBe("flake");
    expect(classifyRuns(0, 1)).toBe("flake");
    expect(classifyRuns(1, 1)).toBe("failed-both");
    expect(classifyRuns(null, 0)).toBe("incomplete");
  });

  it("runs the same precommit:check command as the local hook for the precommit lane", () => {
    expect(LANE_SCRIPTS.precommit).toBe("precommit:check");
    expect(LANE_SCRIPTS.crash).toBe("test:crash-atomicity");
  });

  it("writes the pass log and result from the injected runner", () => {
    const baseDir = makeBaseDir();
    const calls = [];
    const code = runPass("precommit", 1, (command, args, options) => {
      calls.push({ command, args });
      fs.writeSync(options.stdio[1], "one test failed\n");
      return { status: 1 };
    }, baseDir);

    expect(code).toBe(1);
    expect(calls).toHaveLength(1);
    expect(calls[0].args).toEqual(["run", "precommit:check"]);
    expect(fs.readFileSync(path.join(laneDir(baseDir), "pass-1.log"), "utf8")).toBe("one test failed\n");
    expect(JSON.parse(fs.readFileSync(path.join(laneDir(baseDir), "result-pass-1.json"), "utf8"))).toEqual({
      lane: "precommit",
      pass: 1,
      code: 1,
    });
  });

  it("records a missing exit status as a failed pass", () => {
    const baseDir = makeBaseDir();
    const code = runPass("precommit", 2, () => ({ error: new Error("spawn failed") }), baseDir);
    expect(code).toBe(1);
    expect(JSON.parse(fs.readFileSync(path.join(laneDir(baseDir), "result-pass-2.json"), "utf8")).code).toBeNull();
    expect(fs.readFileSync(path.join(laneDir(baseDir), "pass-2.log"), "utf8")).toContain("spawn failed");
  });

  it.each([
    ["passed", 0, 0, 0],
    ["flake", 0, 1, 1],
    ["flake", 1, 0, 1],
    ["failed-both", 1, 1, 1],
  ])("summarizes %s (%s/%s) and returns %s", (classification, first, second, expectedExit) => {
    const baseDir = makeBaseDir();
    writePass(baseDir, 1, first, "first pass tail\n");
    writePass(baseDir, 2, second, "second pass tail\n");
    const logged = [];

    const exitCode = summarizeLane("precommit", {
      baseDir,
      env: {},
      log: (text) => logged.push(text),
    });

    expect(exitCode).toBe(expectedExit);
    expect(JSON.parse(fs.readFileSync(path.join(laneDir(baseDir), "result.json"), "utf8"))).toEqual({
      lane: "precommit",
      codes: [first, second],
      classification,
    });
    expect(logged.join("\n")).toContain("first pass tail");
    expect(logged.join("\n")).toContain("second pass tail");
    expect(fs.readFileSync(path.join(laneDir(baseDir), "incident.md"), "utf8")).toContain(classification);
  });

  it("summarizes missing pass results as incomplete", () => {
    const baseDir = makeBaseDir();
    writePass(baseDir, 1, 0, "only pass one ran\n");

    const exitCode = summarizeLane("precommit", { baseDir, env: {}, log: () => {} });

    expect(exitCode).toBe(1);
    expect(JSON.parse(fs.readFileSync(path.join(laneDir(baseDir), "result.json"), "utf8"))).toEqual({
      lane: "precommit",
      codes: [0, null],
      classification: "incomplete",
    });
  });
});
