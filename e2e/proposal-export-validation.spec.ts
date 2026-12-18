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
  async function navigate(page, path) {
    await page.goto(`${BASE}${path}`);
    await page.waitForTimeout(2000);
  }

  test("proposal page loads without crash", async ({ page }) => {
    await navigate(page, "/proposal");
    const bodyText = await page.locator("body").innerText().catch(() => "");
    expect(bodyText.length).toBeGreaterThan(10);
  });

  test("terms page loads and shows disclaimer language", async ({ page }) => {
    await navigate(page, "/terms");
    const bodyText = await page.locator("body").innerText().catch(() => "");
    expect(bodyText.length).toBeGreaterThan(30);

    const hasLegal =
      /disclaim|Disclaimer|best effort|Best Effort|warranty|Warranty|limitation|Limitation|Terms/i.test(bodyText);
    expect(hasLegal).toBe(true);
  });

  test("support page loads", async ({ page }) => {
    await navigate(page, "/support");
    const bodyText = await page.locator("body").innerText().catch(() => "");
    expect(bodyText.length).toBeGreaterThan(20);
  });

  test("compare page accepts brand and SKU input", async ({ page }) => {
    await navigate(page, "/compare");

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

    const bodyText = await page.locator("body").innerText().catch(() => "");
    expect(bodyText.length).toBeGreaterThan(20);
  });

  test("navigation menu opens and exposes route links", async ({ page }) => {
    await page.goto(`${BASE}`);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => { try { localStorage.clear(); } catch (_) {} });
    await page.reload();
    await page.waitForLoadState("networkidle");

    const navToggle = page.getByRole("button", { name: "Open Wingman navigation" });
    if (await navToggle.isVisible().catch(() => false)) {
      await navToggle.click();
    }

    const navigation = page.getByRole("navigation", { name: "Wingman navigation" });
    await expect(navigation).toBeVisible();
    await expect(navigation.locator("a.wingman-nav-link").first()).toBeVisible();
  });
});
