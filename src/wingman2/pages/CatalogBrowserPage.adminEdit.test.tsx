import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import index from "../../../public/product-intelligence-summary.json";

const { getWingmanSession, getWingmanJson, postWingmanJson } = vi.hoisted(() => ({
  getWingmanSession: vi.fn(),
  getWingmanJson: vi.fn(),
  postWingmanJson: vi.fn(),
}));

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  clearProductIntelligenceIndexCache: vi.fn(),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue({ ...index, products: index.products.filter(({ sku }) => sku === "AMP-2120") }),
}));

vi.mock("../api/wingmanApi", () => ({
  getWingmanSession,
  getWingmanJson,
  postWingmanJson,
}));

import { CatalogBrowserPage } from "./CatalogBrowserPage";

describe("CatalogBrowserPage admin record editing", () => {
  beforeEach(() => {
    getWingmanSession.mockReset();
  });

  it("lets an administrator save structured catalogue edits", async () => {
    getWingmanSession.mockResolvedValue({
      ok: true,
      session: {
        workspaceRole: "admin",
        permissions: { canManageWorkspace: true },
      },
    });

    render(
      <MemoryRouter initialEntries={["/wingman/catalog-browser"]}>
        <CatalogBrowserPage />
      </MemoryRouter>,
    );

    expect((await screen.findAllByRole("button", { name: "Edit record" })).length).toBeGreaterThan(0);

    getWingmanJson.mockImplementation(async (url: string) => ({
      ok: true,
      records: [{ vendorType: "wyrestorm", brand: "WyreStorm", sku: new URL(url, "http://localhost").searchParams.get("sku"), name: "Original", status: "draft", evidence: [{ url: "keep" }] }],
    }));
    postWingmanJson.mockImplementation(async (_url, record) => ({ ok: true, record }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Edit record" }))[0]);
    expect(await screen.findByRole("button", { name: "Allow product" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove product" })).toBeTruthy();
    expect(await screen.findByLabelText("Model / SKU (read-only)")).toHaveAttribute("readonly");
    fireEvent.change(screen.getByLabelText("Product name"), { target: { value: "Updated specifications" } });
    fireEvent.change(screen.getByLabelText("HDR support"), { target: { value: "na" } });
    fireEvent.click(screen.getByRole("button", { name: "Save record" }));
    await waitFor(() => expect(postWingmanJson).toHaveBeenCalledWith("/api/product-intelligence/upsert", expect.objectContaining({
      name: "Updated specifications", video: { hdrApplicable: false }, evidence: [{ url: "keep" }], replaceMode: true,
    })));
  });

  it("does not expose Edit record actions to a non-admin user", async () => {
    getWingmanSession.mockResolvedValue({
      ok: true,
      session: {
        workspaceRole: "sales",
        permissions: { canManageWorkspace: false },
      },
    });

    render(
      <MemoryRouter initialEntries={["/wingman/catalog-browser"]}>
        <CatalogBrowserPage />
      </MemoryRouter>,
    );

    await screen.findByText(/\d+ products?/);
    expect(screen.queryByRole("button", { name: "Edit record" })).toBeNull();
  });
});
