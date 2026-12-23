import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import {
  compactAvProductSemanticsRegistryModule,
  compactDataModule,
  compactGovernanceProfileModule,
  projectAvProductSemanticsRegistry,
} from "./compact-governance-profiles.mjs";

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

  it("round-trips the admin product override database", () => {
    const database = JSON.parse(
      readFileSync(path.join(root, "data/admin/wingman-product-admin-db.json"), "utf8"),
    );
    const code = compactDataModule(database);
    assert.match(code, /__S\[/);
    assert.deepEqual(evaluateModule(code), database);
  });

  it("keeps the AV registry projection in step with the fields the profiler reads", () => {
    const profilerSource = readFileSync(
      path.join(root, "src/wingman2/lib/avProductSemanticProfiler.ts"),
      "utf8",
    );
    const projectedFields = new Set(
      Object.keys(
        projectAvProductSemanticsRegistry({
          productArchetypes: [
            { id: "sample", name: "sample", purpose: "sample", topologyModel: "sample", typicalDependencies: [] },
          ],
        }).productArchetypes[0],
      ),
    );
    const readTopLevel = new Set(
      [...profilerSource.matchAll(/\bREGISTRY\??\.([A-Za-z_$][\w$]*)/g)].map((match) => match[1]),
    );
    assert.deepEqual([...readTopLevel], ["productArchetypes"]);
    const readArchetypeFields = new Set(
      [...profilerSource.matchAll(/\barchetype\??\.([A-Za-z_$][\w$]*)/g)].map((match) => match[1]),
    );
    assert.ok(readArchetypeFields.size > 0);
    for (const field of readArchetypeFields) {
      assert.ok(projectedFields.has(field), `projected archetype fields miss \`${field}\``);
    }
    const mapEntryFields = [
      ...profilerSource.matchAll(/\(entry\)\s*=>\s*\[entry\.([A-Za-z_$][\w$]*)/g),
    ].map((match) => match[1]);
    assert.ok(mapEntryFields.length > 0);
    for (const field of mapEntryFields) {
      assert.ok(projectedFields.has(field), `projected archetype fields miss \`${field}\``);
    }
  });

  it("projects and compacts the AV product semantics registry to profiler fields", () => {
    const registry = JSON.parse(
      readFileSync(path.join(root, "data/governance/av-product-semantics-registry.json"), "utf8"),
    );
    const projected = projectAvProductSemanticsRegistry(registry);
    assert.deepEqual(Object.keys(projected), ["productArchetypes"]);
    assert.equal(projected.productArchetypes.length, registry.productArchetypes.length);
    for (const [index, archetype] of registry.productArchetypes.entries()) {
      const entry = projected.productArchetypes[index];
      assert.equal(entry.id, archetype.id);
      assert.equal(entry.name, archetype.name);
      assert.equal(entry.purpose, archetype.purpose);
      assert.equal(entry.topologyModel, archetype.topologyModel);
      assert.deepEqual(entry.typicalDependencies, archetype.typicalDependencies);
      const allowed = new Set(["id", "name", "purpose", "topologyModel", "typicalDependencies"]);
      assert.deepEqual(Object.keys(entry).filter((key) => !allowed.has(key)), []);
      if (archetype.typicalDependencies === undefined) {
        assert.equal("typicalDependencies" in entry, false);
      }
    }
    const code = compactAvProductSemanticsRegistryModule(registry);
    assert.match(code, /__S\[/);
    assert.deepEqual(evaluateModule(code), projected);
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
