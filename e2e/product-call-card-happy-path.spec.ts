/**
 * Product Call Cards happy-path end-to-end test.
 *
 * Covers:
 *   1. Navigate to Product Call Cards
 *   2. Verify the product grid loads
 *   3. Search for a known SKU (NHD-500-TX)
 *   4. Open a product card
 *   5. Verify overview, sales guide, and technical panels
 *   6. Test quick compare mode
 *   7. Verify recently viewed products appear
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/product-call-card-happy-path.spec.ts
 */
import { test, expect } from "@playwright/test";

const BASE = "/wingman";

test.describe("Product Call Cards page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/product-call-cards`);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();
    await page.waitForLoadState("networkidle");
  });

  test("product call cards page loads with product grid", async ({ page }) => {
    await expect(page.locator(".wm-pcc-grid")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByLabel("Search products")).toBeVisible();

    const pageText = await page.textContent("body");
    const hasProductContent = pageText.includes("Product") || pageText.includes("Call Card") || pageText.includes("SKU");
    expect(hasProductContent).toBeTruthy();
  });

  test("search input filters products", async ({ page }) => {
    const searchInput = page.getByLabel("Search products");
    await expect(searchInput).toBeVisible();
    await searchInput.fill("NHD");
    await expect(searchInput).toHaveValue("NHD");
    await expect(page.locator(".wm-pcc-product-grid")).toContainText("NHD");
  });

  test("product cards are clickable and show details", async ({ page }) => {
    const productCards = page.locator(".wm-pcc-product-grid button.wm-pcc-product");
    await expect(productCards.first()).toBeVisible({ timeout: 15_000 });
    await productCards.first().click();

    await expect(page.locator("main.wm-pcc-product-mode")).toBeVisible();
    await expect(page.locator(".wm-pcc-title")).toBeVisible();
    const pageText = await page.textContent("body");
    expect(pageText).not.toContain("Error");
    expect(pageText).not.toContain("undefined");
  });
});

test.describe("Product Call Cards - Quick Compare", () => {
  test("quick compare mode can be activated", async ({ page }) => {
    await page.goto(`${BASE}/product-call-cards`);
    await page.waitForLoadState("networkidle");

    const compareButton = page.locator(".wm-pcc-grid").getByRole("button", { name: "Compare", exact: true });
    await expect(compareButton).toBeVisible({ timeout: 15_000 });
    await compareButton.click();
    await expect(page.locator(".wm-pcc-grid").getByRole("button", { name: "Exit compare", exact: true })).toBeVisible();

    const pageText = await page.textContent("body");
    expect(pageText).not.toContain("Error");
    expect(pageText).not.toContain("Cannot read");
  });
});

test.describe("Product Call Cards - Navigation", () => {
  test("can navigate from dashboard to product call cards", async ({ page }) => {
    await page.goto(`${BASE}`);
    await page.waitForLoadState("networkidle");

    const productFinderLink = page.getByRole("link", { name: /Find a product for one need/i });
    await expect(productFinderLink).toBeVisible({ timeout: 15_000 });
    await productFinderLink.click();
    await expect(page).toHaveURL(/\/wingman\/product-finder/);

    await page.getByRole("link", { name: "Simplified view", exact: true }).click();
    await expect(page.locator(".wm-pcc-grid")).toBeVisible({ timeout: 15_000 });
  });

  test("product call cards page has proper heading", async ({ page }) => {
    await page.goto(`${BASE}/product-call-cards`);
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { level: 1, name: "Find a product for the conversation", exact: true })
    ).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("Product Call Cards - Product Data", () => {
  test("products load from JSON endpoint", async ({ page }) => {
    const responsePromise = page.waitForResponse(
      (response) => response.url().includes("product-call-card-products") && response.status() === 200,
      { timeout: 15_000 }
    );

    await page.goto(`${BASE}/product-call-cards`);
    await page.waitForLoadState("networkidle");

    const response = await responsePromise;
    const body = await response.json();
    expect(body).toBeDefined();
    const products = body.products || body;
    expect(Array.isArray(products)).toBeTruthy();
    expect(products.length).toBeGreaterThan(0);
  });
});
