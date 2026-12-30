import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const summaryProducts = vi.hoisted(() => [
  {
    sku: "SW-510-TX",
    name: "Synergy 3-input presentation switcher",
    family: "Synergy",
    category: "Presentation switcher",
    description: "Presentation switcher for local meeting-room sources.",
  },
  {
    sku: "NHD-300-TX",
    name: "NetworkHD 300 encoder",
    family: "NetworkHD 300",
    category: "AV over IP encoder",
    description: "Retired streaming encoder.",
  },
  {
    sku: "SW-220-TX-W",
    name: "Synergy 2-input switcher",
    family: "Synergy",
    category: "Presentation switcher",
    description: "Retired compact presentation switcher.",
  },
  {
    sku: "APO-DG2-PRO",
    name: "Apollo dongle",
    family: "Apollo",
    category: "Wireless presentation dongle",
    description: "Do-not-spec wireless dongle.",
  },
]);

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue({ products: summaryProducts }),
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue({ products: summaryProducts }),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue({ products: summaryProducts }),
}));

vi.mock("../data/productMedia", () => ({
  loadProductMediaIndex: vi.fn().mockResolvedValue(null),
  getProductMediaBySku: vi.fn().mockReturnValue(null),
  getProductDisplayImage: vi.fn().mockReturnValue(undefined),
  isProductMediaKit: vi.fn().mockReturnValue(false),
}));

import ProductPitchPage from "./ProductPitchPage";

function renderRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ProductPitchPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("ProductPitchPage direct route lifecycle gate", () => {
  it.each(["NHD-300-TX", "SW-220-TX-W", "APO-DG2-PRO"])(
    "does not open a retired or do-not-spec SKU %s from the product summary",
    async (sku) => {
      renderRoute(`/wingman/product-pitch?sku=${sku}`);

      expect(
        await screen.findByRole("heading", { level: 1, name: `No product workspace found for ${sku}` }),
      ).not.toBeNull();
      expect(screen.queryByRole("heading", { level: 1, name: sku })).toBeNull();
    },
  );

  it("still opens an active SKU from the same summary", async () => {
    renderRoute("/wingman/product-pitch?sku=SW-510-TX");

    expect(await screen.findByRole("heading", { level: 1, name: "SW-510-TX" })).not.toBeNull();
  });

  it("keeps the explicit reference view for a retired SKU", async () => {
    renderRoute("/wingman/product-pitch?sku=NHD-300-TX&reference=1");

    expect(await screen.findByRole("heading", { level: 1, name: "NHD-300-TX" })).not.toBeNull();
  });
});
