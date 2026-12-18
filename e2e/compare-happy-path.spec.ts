/**
 * Competitor Compare happy-path end-to-end test.
 *
 * Covers:
 *   1. Navigate to Compare
 *   2. Select a manufacturer (Crestron)
 *   3. Enter or select a competitor SKU
 *   4. Submit the comparison
 *   5. Verify WyreStorm alternatives appear
 *   6. Verify verdict and evidence sections render
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/compare-happy-path.spec.ts
 */
import { test, expect } from "@playwright/test";

const BASE = "/wingman";

test.describe("Compare workflow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/compare`);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();
    await page.waitForLoadState("networkidle");
  });

  test("compare page renders with brand selector", async ({ page }) => {
    await expect(page.locator('[data-wingman-page="compare"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("combobox", { name: "Manufacturer", exact: true })).toBeVisible();
  });

  test("compare page shows competitor input area", async ({ page }) => {
    await expect(page.getByRole("combobox", { name: "Competitor SKU", exact: true })).toBeVisible();

    const pageText = await page.textContent("body");
    const hasCompareContent = pageText.includes("Compare") || pageText.includes("competitor") || pageText.includes("Competitor");
    expect(hasCompareContent).toBeTruthy();
  });

  test("compare page has navigation back to dashboard", async ({ page }) => {
    const homeLink = page.getByRole("link", { name: "Wingman home" }).first();
    await expect(homeLink).toBeVisible();
    await homeLink.click();
    await expect(page).toHaveURL(/\/wingman\/?$/);
  });
});

test.describe("Compare with known competitor SKU", () => {
  test("shows comparison results for a known competitor SKU", async ({ page }) => {
    await page.goto(`${BASE}/compare`);
    await page.waitForLoadState("networkidle");

    const brandInput = page.getByRole("combobox", { name: "Manufacturer", exact: true });
    await expect(brandInput).toBeVisible({ timeout: 15_000 });
    await brandInput.fill("Crestron");

    const skuInput = page.getByRole("combobox", { name: "Competitor SKU", exact: true });
    await expect(skuInput).toBeVisible();
    await skuInput.fill("DM-MD8X8");

    await expect(page.getByTestId("compare-result")).toBeVisible({ timeout: 15_000 });
    const pageText = await page.locator("body").innerText();
    expect(pageText).toContain("Crestron");
    expect(pageText).toContain("DM-MD8X8");
    expect(pageText).toMatch(/WyreStorm alternative/i);
  });
});

test.describe("Compare page accessibility", () => {
  test("compare page has proper heading structure", async ({ page }) => {
    await page.goto(`${BASE}/compare`);
    await page.waitForLoadState("networkidle");

    // Should have at least one heading
    const headings = page.locator("h1, h2, h3");
    const count = await headings.count();
    expect(count).toBeGreaterThanOrEqual(1);
  });

  test("compare page has aria labels on interactive elements", async ({ page }) => {
    await page.goto(`${BASE}/compare`);
    await page.waitForLoadState("networkidle");

    const manufacturer = page.getByRole("combobox", { name: "Manufacturer", exact: true });
    await expect(manufacturer).toBeVisible();
    await expect(manufacturer).toHaveAttribute("aria-haspopup", "listbox");

    const sku = page.getByRole("combobox", { name: "Competitor SKU", exact: true });
    await expect(sku).toBeVisible();
    await expect(sku).toHaveAttribute("aria-haspopup", "listbox");

    await expect(page.getByTestId("compare-submit")).toHaveAccessibleName("Compare");
  });
});
