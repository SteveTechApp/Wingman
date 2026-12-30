import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  loadRequiredGates,
  requiredGatesForLane,
  validateRequiredGatesData,
} from "./required-gates.mjs";

const tempFiles = [];
const writeTemp = (content) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "required-gates-")), "gates.json");
  tempFiles.push(file);
  fs.writeFileSync(file, content);
  return file;
};

afterEach(() => {
  for (const file of tempFiles.splice(0)) fs.rmSync(path.dirname(file), { recursive: true, force: true });
});

describe("shared required-gate pins", () => {
  it("accepts a valid pin file and filters by lane", () => {
    const file = writeTemp(
      JSON.stringify({
        gates: [
          { stage: "data", script: "check:one", lanes: ["normal"] },
          { stage: "contract", script: "check:two", lanes: ["normal", "strict"] },
        ],
      }),
    );
    expect(requiredGatesForLane("normal", file)).toEqual([
      { stage: "data", script: "check:one" },
      { stage: "contract", script: "check:two" },
    ]);
    expect(requiredGatesForLane("strict", file)).toEqual([
      { stage: "contract", script: "check:two" },
    ]);
  });

  it.each([
    ["not an object", "[]", "JSON object with a `gates` array"],
    ["missing gates", "{}", "`gates` must be a non-empty array"],
    ["empty gates", '{"gates":[]}', "`gates` must be a non-empty array"],
  ])("rejects a malformed root: %s", (_name, content, fragment) => {
    const file = writeTemp(content);
    expect(() => loadRequiredGates(file)).toThrow(fragment);
  });

  it("reports every malformed gate entry in one error", () => {
    const file = writeTemp(
      JSON.stringify({
        gates: [
          { stage: "unknown", script: "", lanes: [], extra: true },
          { stage: "data", script: "check:dup", lanes: ["normal", "normal", "other"] },
          { stage: "data", script: "check:dup", lanes: ["normal"] },
        ],
      }),
    );
    let message = "";
    try {
      loadRequiredGates(file);
    } catch (error) {
      message = error.message;
    }
    expect(message).toContain("gates[0] has unknown key `extra`");
    expect(message).toContain("gates[0].stage must be one of");
    expect(message).toContain("gates[0].script must be a non-empty script name");
    expect(message).toContain("gates[0].lanes must be a non-empty array");
    expect(message).toContain("gates[1].lanes lists `normal` more than once");
    expect(message).toContain("gates[1].lanes contains `other`");
    expect(message).toContain("gates[2] duplicates the gate `data:check:dup`");
  });

  it("rejects an unknown lane and validates the repository's own file", () => {
    expect(() => requiredGatesForLane("fast")).toThrow("Unknown required-gate lane: fast");
    expect(validateRequiredGatesData({ gates: loadRequiredGates() })).toEqual([]);
    expect(requiredGatesForLane("normal").length).toBeGreaterThan(0);
    expect(requiredGatesForLane("strict").length).toBeGreaterThan(0);
  });
});
