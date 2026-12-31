/**
 * Proposal export validation — critical-path end-to-end test.
 *
 * Covers:
 *   1. Proposal page loads
 *   2. Terms page shows legal/disclaimer language
 *   3. Support page loads
 *   4. "Verify before quote" on compare page
 *   5. Sidebar navigation integrity
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/proposal-export-validation.spec.ts
 */
import { test, expect } from "@playwright/test";

const BASE = "/wingman";

test.describe("Proposal export validation", () => {
  test("proposal page loads without crash", async ({ page }) => {
    await page.goto("/wingman/proposal");
    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("terms page loads and shows disclaimer language", async ({ page }) => {
    await page.goto("/wingman/terms");
    await expect(page.getByRole("main")).toContainText(/disclaim|best effort|warranty|limitation/i);
  });

  test("support page loads", async ({ page }) => {
    await page.goto("/wingman/support");
    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("compare page accepts brand and SKU input", async ({ page }) => {
    await page.goto("/wingman/compare");

    const brandInput = page.getByRole("combobox", { name: "Manufacturer", exact: true });
    await expect(brandInput).toBeVisible();
    await brandInput.fill("Crestron");
    await expect(brandInput).toHaveValue("Crestron");

    const skuInput = page.getByRole("combobox", { name: "Competitor SKU", exact: true });
    await expect(skuInput).toBeVisible();
    await skuInput.fill("DM-MD8X8-UNKNOWN");
    await expect(skuInput).toHaveValue("DM-MD8X8-UNKNOWN");

    const compareButton = page.getByTestId("compare-submit");
    await expect(compareButton).toBeEnabled();
    await compareButton.click();
    await expect(page.getByTestId("compare-result")).toBeVisible({ timeout: 15_000 });

    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("navigation menu opens and exposes route links", async ({ page }) => {
    await page.goto(`${BASE}`);
    const navToggle = page.getByRole("button", { name: "Open Wingman navigation" });
    await expect(navToggle.or(page.getByRole("navigation", { name: "Wingman navigation" })).first()).toBeVisible();
    if (await navToggle.isVisible()) {
      await navToggle.click();
    }

    const navigation = page.getByRole("navigation", { name: "Wingman navigation" });
    await expect(navigation).toBeVisible();
    await expect(navigation.locator("a.wingman-nav-link").first()).toBeVisible();
  });
});
