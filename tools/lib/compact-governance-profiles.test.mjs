import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { compactGovernanceProfileModule } from "./compact-governance-profiles.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function evaluateModule(code) {
  assert.match(code, /^const __S=\[/);
  return new Function(code.replace("export default", "return"))();
}

describe("compact governance profile module", () => {
  it("round-trips the governed technical profiles", () => {
    const profiles = JSON.parse(readFileSync(path.join(root, "data/governance/wyrestorm-technical-profiles.json"), "utf8"));
    const code = compactGovernanceProfileModule(profiles);
    assert.deepEqual(evaluateModule(code), profiles);
  });

  it("stores repeated values once and escapes line separators", () => {
    const sample = {
      title: "line\u2028separator",
      "escaped\u2029key": "line\u2028separator",
      items: [{ note: "a repeated specification sentence" }, { note: "a repeated specification sentence" }],
    };
    const code = compactGovernanceProfileModule(sample);
    assert.match(code, /__S\[/);
    assert.match(code, /\\u2028/);
    assert.match(code, /\\u2029/);
    assert.deepEqual(evaluateModule(code), sample);
  });
});
