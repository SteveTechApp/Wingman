import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { runToolBare } from "./test-spawn-guard.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "tools", "generate-product-call-card-products.mjs");
const directories = [];

const product = (sku, name, description) => ({
  sku,
  name,
  family: "Synergy",
  category: "Presentation switcher",
  description,
});

function buildFixture() {
  const dir = mkdtempSync(path.join(tmpdir(), "call-card-generator-"));
  directories.push(dir);
  mkdirSync(path.join(dir, "public"), { recursive: true });
  mkdirSync(path.join(dir, "data-sources", "wyrestorm"), { recursive: true });

  writeFileSync(
    path.join(dir, "data-sources", "wyrestorm", "lifecycle.csv"),
    [
      "sku,lifecycle_status,business_status,do_not_spec,successor,reason,evidence_source,last_reviewed,reviewer",
      "SW-220-TX-W,discontinued,discontinued,true,,Retired SKU.,official,2026-12-29,test",
      "APO-DG2-PRO,do-not-spec,do-not-spec,true,,Blocked SKU.,official,2026-12-29,test",
      "CAB-HDMI-8K,cable,cable,false,,Cable SKU.,official,2026-12-29,test",
      "SW-510-TX,active,active,false,,Active SKU.,official,2026-12-29,test",
    ].join("\n") + "\n",
    "utf8",
  );

  writeFileSync(
    path.join(dir, "public", "product-intelligence-summary.json"),
    JSON.stringify(
      {
        products: [
          product("SW-220-TX-W", "Synergy 2-input switcher", "Retired compact presentation switcher."),
          product("APO-DG2-PRO", "Apollo dongle", "Do-not-spec wireless dongle."),
          product("CAB-HDMI-8K", "HDMI cable", "Cable accessory."),
          product("SW-999-TX", "Unlisted switcher", "Unlisted presentation switcher."),
          product("SW-510-TX", "Synergy 3-input presentation switcher", "Active presentation switcher."),
        ],
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );

  writeFileSync(
    path.join(dir, "public", "product-call-card-products.json"),
    JSON.stringify({ generatedAt: "fixture", products: [] }, null, 2) + "\n",
    "utf8",
  );

  return dir;
}

afterEach(() => {
  for (const dir of directories.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("generate-product-call-card-products lifecycle guard", () => {
  it("adds only active SKUs and skips every non-active status from the product index", () => {
    const dir = buildFixture();

    const result = runToolBare(process.execPath, [cli], "call-card-generator-lifecycle", {
      cwd: dir,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);

    const payload = JSON.parse(
      readFileSync(path.join(dir, "public", "product-call-card-products.json"), "utf8"),
    );
    expect(payload.products.map((item) => item.sku)).toEqual(["SW-510-TX"]);
    expect(payload.count).toBe(1);
  });
});
