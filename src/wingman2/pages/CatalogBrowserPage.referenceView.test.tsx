import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import index from "../../../public/product-intelligence-summary.json";

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue(index),
}));

vi.mock("../data/productMedia", () => ({
  loadProductMediaIndex: vi.fn().mockResolvedValue(null),
  getProductMediaBySku: vi.fn().mockReturnValue(null),
  getProductDisplayImage: vi.fn().mockReturnValue(undefined),
  isProductMediaKit: vi.fn().mockReturnValue(false),
}));

vi.mock("../api/wingmanApi", () => ({
  getWingmanSession: vi.fn().mockResolvedValue({
    ok: true,
    session: { workspaceRole: "sales", permissions: { canManageWorkspace: false } },
  }),
  getWingmanJson: vi.fn(),
  postWingmanJson: vi.fn(),
}));

import { CatalogBrowserPage } from "./CatalogBrowserPage";
import { ProductPitchPage } from "./ProductPitchPage";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function linkForSku(container: HTMLElement, sku: string): Element | undefined {
  const card = [...container.querySelectorAll(".wm-catalog-product-card")].find(
    (candidate) => candidate.querySelector(".wm-catalog-product-sku")?.textContent?.trim() === sku,
  );
  return card?.querySelector("a.wm-catalog-product-link") ?? undefined;
}

describe("CatalogBrowserPage reference view links", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("adds reference=1 to the Product Pitch link for suppressed SKUs", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/wingman/catalog-browser"]}>
        <CatalogBrowserPage />
      </MemoryRouter>,
    );

    await waitFor(
      () => expect(container.querySelectorAll(".wm-catalog-product-card").length).toBeGreaterThan(0),
      { timeout: 15000 },
    );

    const hideEndOfLife = screen.getByRole("button", { name: /Hide end-of-life/ });
    if (hideEndOfLife.getAttribute("aria-pressed") === "true") {
      fireEvent.click(hideEndOfLife);
    }
    fireEvent.change(screen.getByLabelText("Search products"), { target: { value: "MXV-0808-H2A" } });

    await waitFor(
      () => {
        expect(linkForSku(container, "MXV-0808-H2A-V2")).toBeDefined();
        expect(linkForSku(container, "MXV-0808-H2A-70-V3")).toBeDefined();
      },
      { timeout: 10000 },
    );

    expect(linkForSku(container, "MXV-0808-H2A-V2")?.getAttribute("href"))
      .toBe("/wingman/product-pitch?sku=MXV-0808-H2A-V2&reference=1");
    expect(linkForSku(container, "MXV-0808-H2A-70-V3")?.getAttribute("href"))
      .toBe("/wingman/product-pitch?sku=MXV-0808-H2A-70-V3");

    fireEvent.change(screen.getByLabelText("Search products"), { target: { value: "CAM-200-PTZ" } });

    await waitFor(
      () => expect(linkForSku(container, "CAM-200-PTZ")).toBeDefined(),
      { timeout: 10000 },
    );
    expect(linkForSku(container, "CAM-200-PTZ")?.getAttribute("href"))
      .toBe("/wingman/product-pitch?sku=CAM-200-PTZ&reference=1");
  }, 30000);

  it("opens a suppressed SKU in Product Pitch with reference=1 after a catalog click", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/wingman/catalog-browser"]}>
        <LocationProbe />
        <Routes>
          <Route path="/wingman/catalog-browser" element={<CatalogBrowserPage />} />
          <Route path="/wingman/product-pitch" element={<ProductPitchPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(
      () => expect(container.querySelectorAll(".wm-catalog-product-card").length).toBeGreaterThan(0),
      { timeout: 15000 },
    );

    const hideEndOfLife = screen.getByRole("button", { name: /Hide end-of-life/ });
    if (hideEndOfLife.getAttribute("aria-pressed") === "true") {
      fireEvent.click(hideEndOfLife);
    }
    fireEvent.change(screen.getByLabelText("Search products"), { target: { value: "MXV-0808-H2A" } });

    await waitFor(
      () => expect(linkForSku(container, "MXV-0808-H2A-V2")).toBeDefined(),
      { timeout: 10000 },
    );

    fireEvent.click(linkForSku(container, "MXV-0808-H2A-V2")!);

    expect(await screen.findByRole("heading", { name: "MXV-0808-H2A-V2", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "MXV-0808-H2A-70-V3", level: 1 })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent(
        "/wingman/product-pitch?sku=MXV-0808-H2A-V2&reference=1",
      );
    });
  }, 30000);
});
