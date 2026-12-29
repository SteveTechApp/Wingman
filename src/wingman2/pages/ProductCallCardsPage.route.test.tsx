import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const summaryProducts = vi.hoisted(() => [
  {
    sku: "SW-510-TX",
    name: "Synergy 3-input presentation switcher",
    family: "Synergy",
    category: "Presentation switcher",
    description: "Presentation switcher for local meeting-room sources.",
    tags: ["presentation", "HDMI"],
  },
  {
    sku: "NHD-300-TX",
    name: "NetworkHD 300 encoder",
    family: "NetworkHD 300",
    category: "AV over IP encoder",
    description: "Retired streaming encoder.",
    tags: ["networkhd"],
  },
  {
    sku: "SW-220-TX-W",
    name: "Synergy 2-input switcher",
    family: "Synergy",
    category: "Presentation switcher",
    description: "Retired compact presentation switcher.",
    tags: ["presentation"],
  },
  {
    sku: "APO-DG2-PRO",
    name: "Apollo dongle",
    family: "Apollo",
    category: "Wireless presentation dongle",
    description: "Do-not-spec wireless dongle.",
    tags: ["wireless"],
  },
]);

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue({ products: summaryProducts }),
  loadProductIntelligenceDetail: vi.fn().mockResolvedValue(null),
}));

import ProductCallCardsPage from "./ProductCallCardsPage";

function renderRoute(path: string) {
  window.history.replaceState({}, "", path);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ProductCallCardsPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
});

describe("ProductCallCardsPage direct route lifecycle gate", () => {
  it.each(["NHD-300-TX", "SW-220-TX-W", "APO-DG2-PRO"])(
    "does not render retired or do-not-spec SKU %s from the product intelligence summary",
    async (sku) => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ products: [] }), { status: 200 })));

      renderRoute(`/wingman/product-call-cards/${sku}`);

      expect(await screen.findByRole("heading", { level: 1, name: "Find a product for the conversation" })).not.toBeNull();
      expect(screen.queryByRole("heading", { level: 1, name: sku })).toBeNull();
      expect(screen.queryByRole("heading", { level: 2, name: sku })).toBeNull();
    },
  );

  it("still renders an active SKU from the same summary", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ products: [] }), { status: 200 })));

    renderRoute("/wingman/product-call-cards/SW-510-TX");

    expect(await screen.findByRole("heading", { level: 1, name: "SW-510-TX" })).not.toBeNull();
  });
});
