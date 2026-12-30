import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import summaryIndex from "../../../public/product-intelligence-summary.json";
import { resolveProductLifecycle } from "../lib/wyrestormProductLifecycle";

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue(summaryIndex),
  loadProductIntelligenceDetail: vi.fn().mockResolvedValue(null),
}));

import ProductCallCardsPage from "./ProductCallCardsPage";

type SummaryProduct = { sku?: string };

const summarySkus = ((summaryIndex as { products?: SummaryProduct[] }).products ?? [])
  .map((product) => String(product.sku ?? "").trim().toUpperCase())
  .filter(Boolean);
const summarySkuSet = new Set(summarySkus);
const retiredSkus = ["NHD-300-TX", "SW-220-TX-W"];
const doNotSpecSkus = [...new Set(summarySkus)].filter(
  (sku) => resolveProductLifecycle(sku).status === "do-not-spec",
);
const blockedSkus = [...new Set([...retiredSkus, ...doNotSpecSkus])];

function renderRoute(path: string) {
  window.history.replaceState({}, "", path);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ProductCallCardsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ products: [] }), { status: 200 })));
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
});

describe("ProductCallCardsPage direct route lifecycle gate", () => {
  it("keeps named retired SKUs and do-not-spec records in the real summary fixture", () => {
    for (const sku of retiredSkus) {
      expect(summarySkuSet.has(sku), `${sku} must stay in product-intelligence-summary.json`).toBe(true);
      expect(resolveProductLifecycle(sku).status).not.toBe("active");
    }
    expect(doNotSpecSkus.length).toBeGreaterThan(0);
  });

  it.each(blockedSkus)(
    "does not render retired or do-not-spec SKU %s from the real product intelligence summary",
    async (sku) => {
      renderRoute(`/wingman/product-call-cards/${sku}`);

      expect(await screen.findByRole("heading", { level: 1, name: "Find a product for the conversation" })).not.toBeNull();
      expect(screen.queryByRole("heading", { level: 1, name: sku })).toBeNull();
      expect(screen.queryByRole("heading", { level: 2, name: sku })).toBeNull();
    },
  );

  it("still renders an active SKU from the real summary", async () => {
    expect(summarySkuSet.has("SW-510-TX")).toBe(true);

    renderRoute("/wingman/product-call-cards/SW-510-TX");

    expect(await screen.findByRole("heading", { level: 1, name: "SW-510-TX" })).not.toBeNull();
  });

  it.each([
    ["CAB-USBC-15", "cable"],
    ["PSU-12V-1A", "unlisted"],
  ] as const)(
    "still renders %s %s reference SKU from the real summary",
    async (sku, status) => {
      expect(summarySkuSet.has(sku)).toBe(true);
      expect(resolveProductLifecycle(sku).status).toBe(status);

      renderRoute(`/wingman/product-call-cards/${sku}`);

      expect(await screen.findByRole("heading", { level: 1, name: sku })).not.toBeNull();
    },
  );
});
