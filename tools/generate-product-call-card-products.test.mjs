import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { runToolBare } from "./test-spawn-guard.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "tools", "generate-product-call-card-products.mjs");
const directories = [];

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
      "SW-510-TX,active,active,false,,Active SKU.,official,2026-12-29,test",
    ].join("\n") + "\n",
    "utf8",
  );

  writeFileSync(
    path.join(dir, "public", "product-intelligence-summary.json"),
    JSON.stringify(
      {
        products: [
          {
            sku: "SW-220-TX-W",
            name: "Synergy 2-input switcher",
            family: "Synergy",
            category: "Presentation switcher",
            description: "Retired compact presentation switcher.",
          },
          {
            sku: "SW-510-TX",
            name: "Synergy 3-input presentation switcher",
            family: "Synergy",
            category: "Presentation switcher",
            description: "Active presentation switcher.",
          },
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
  it("does not add a new call-card entry for a retired SKU from the product index", () => {
    const dir = buildFixture();

    const result = runToolBare(process.execPath, [cli], "call-card-generator-retired", {
      cwd: dir,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);

    const payload = JSON.parse(
      readFileSync(path.join(dir, "public", "product-call-card-products.json"), "utf8"),
    );
    const skus = payload.products.map((product) => product.sku);
    expect(skus).toContain("SW-510-TX");
    expect(skus).not.toContain("SW-220-TX-W");
    expect(payload.count).toBe(1);
  });
});
