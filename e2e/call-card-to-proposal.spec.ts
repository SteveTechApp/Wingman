/**
 * Call Card → Proposal critical-path end-to-end test.
 *
 * Covers browsing, searching, and opening product call cards.
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/call-card-to-proposal.spec.ts
 */
import { test, expect } from "@playwright/test";

test.describe("Call Card to Proposal workflow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/wingman/product-call-cards");
    await expect(page.getByLabel("Search products")).toBeVisible();
  });

  test("product call cards page loads with product grid", async ({ page }) => {
    const productGrid = page.locator(".wm-pcc-product-grid");
    await expect(productGrid).toBeVisible({ timeout: 15_000 });
    await expect(productGrid.locator("button.wm-pcc-product").first()).toBeVisible();
  });

  test("search input filters by SKU", async ({ page }) => {
    const searchInput = page.getByLabel("Search products");
    await expect(searchInput).toBeVisible();
    await searchInput.fill("NHD-500-TX");

    await expect(searchInput).toHaveValue("NHD-500-TX");
    await expect(page.locator(".wm-pcc-product-grid")).toContainText("NHD-500-TX");
  });

  test("opens first product detail card", async ({ page }) => {
    const firstCard = page.locator(".wm-pcc-product-grid button.wm-pcc-product").first();
    await expect(firstCard).toBeVisible();
    await firstCard.click();

    await expect(page.locator("main.wm-pcc-product-mode")).toBeVisible();
    await expect(page.locator(".wm-pcc-title")).toBeVisible();
    await expect(page.getByRole("button", { name: "Return to product selection", exact: true })).toBeVisible();
  });

  test("navigate back to dashboard from call cards", async ({ page }) => {
    const homeLink = page.getByRole("link", { name: "Wingman home" }).first();
    await expect(homeLink).toBeVisible();
    await homeLink.click();
    await expect(page).toHaveURL(/\/wingman\/?$/);
  });
});
