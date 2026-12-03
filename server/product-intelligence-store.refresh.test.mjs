import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it, vi } from "vitest";

const fixture = await fs.mkdtemp(path.join(os.tmpdir(), "wingman-manufacturer-"));
const storePath = path.join(fixture, "store.json");
vi.doMock("./catalog/files.mjs", async (importOriginal) => ({
  ...await importOriginal(),
  PRODUCT_INTELLIGENCE_DB_FILE: storePath,
  COMPETITOR_CATALOG_FILE: path.join(fixture, "competitors.json"),
  WINGMAN_CANONICAL_PRODUCT_STORE_FILE: path.join(fixture, "wyrestorm.json"),
}));

const { handleProductIntelligenceRefreshPost, sanitizeRecord, upsertProductIntelligenceRecord } = await import("./product-intelligence-store.mjs");
const refreshUrl = new URL("http://localhost/api/product-intelligence/refresh");

afterAll(async () => {
  vi.unstubAllGlobals();
  vi.doUnmock("./catalog/files.mjs");
  await fs.rm(fixture, { recursive: true, force: true });
});

async function request(body) {
  const response = {};
  await handleProductIntelligenceRefreshPost({}, response, refreshUrl, {
    sendJson: (res, status, payload) => Object.assign(res, { status, payload }),
    parseJsonBody: async () => body,
  });
  return response;
}

it("updates the selected manufacturer's exact products and preserves local edits and other records", async () => {
  const original = [
    { sku: "AT-EXACT-1", brand: "Atlona", sourceType: "manual", summary: "My local description", lifecycle: "discontinued", status: "expired" },
    { sku: "AT-MISSING-1", brand: "Atlona", summary: "Original missing product" },
    { sku: "AT-OTHER-1", brand: "Kramer", summary: "Different manufacturer" },
  ].map((record) => sanitizeRecord({ vendorType: "competitor", lastCapturedAt: "2026-01-01", ...record }));
  await fs.writeFile(storePath, JSON.stringify({ records: original }));
  const sourceUrl = "https://ts.atlona.com/product/at-exact-1/";
  await fs.writeFile(path.join(fixture, "competitors.json"), JSON.stringify([{ sku: "AT-EXACT-1", brand: "Atlona", sourceUrl }]));
  const fetchPage = vi.fn(async (url) => {
    if (String(url) !== sourceUrl) return new Response("Not found", { status: 404 });
    return new Response(`<html><title>Atlona AT-EXACT-1</title><h1>AT-EXACT-1</h1><p>${"The HDMI matrix has four inputs and two outputs with 4K60 resolution. ".repeat(12)}</p></html>`, { headers: { "content-type": "text/html" } });
  });
  vi.stubGlobal("fetch", fetchPage);

  const start = await request({ vendorType: "competitor", manufacturer: "Atlona" });
  expect(start.status).toBe(202);
  const { id } = start.payload.job;
  await upsertProductIntelligenceRecord({ vendorType: "competitor", brand: "Kramer", sku: "AT-OTHER-1", summary: "Saved while scanning" });
  await vi.waitFor(async () => {
    const status = await request({ jobId: id });
    expect(status.payload.job).toMatchObject({ state: "completed", total: 2, scanned: 2, updated: 1 });
  });

  const { records } = JSON.parse(await fs.readFile(storePath, "utf8"));
  expect(records.find(({ sku }) => sku === "AT-EXACT-1")).toMatchObject({
    status: "expired", lifecycle: "discontinued", summary: "My local description",
    evidence: [expect.objectContaining({ label: "Manufacturer scan", sourceUrl, value: expect.stringContaining("HDMI") })],
  });
  expect(records.find(({ sku }) => sku === "AT-MISSING-1")).toMatchObject({ summary: "Original missing product", lastCapturedAt: "2026-01-01" });
  expect(records.find(({ sku }) => sku === "AT-OTHER-1").summary).toBe("Saved while scanning");
  expect(fetchPage.mock.calls.every(([url]) => new URL(url).hostname.endsWith("atlona.com"))).toBe(true);
});
