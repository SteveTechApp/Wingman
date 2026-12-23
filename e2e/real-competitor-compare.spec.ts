/**
 * Real competitor compare — critical-path end-to-end test.
 *
 * Covers comparing real-world competitor products:
 *   Crestron, Extron, CYP, Atlona brand selection and SKU entry.
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/real-competitor-compare.spec.ts
 */
import { test, expect } from "@playwright/test";

const BASE = "/wingman";

test.describe("Real competitor compare", () => {
  async function navigateAndClear(page) {
    await page.goto(`${BASE}/compare`);
    await page.waitForTimeout(2000);
    await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (_) {} });
    await page.reload();
    await page.waitForTimeout(2000);
  }

  test("compare page loads with input fields", async ({ page }) => {
    await navigateAndClear(page);

    const bodyText = await page.locator("body").innerText().catch(() => "");
    expect(bodyText.length).toBeGreaterThan(20);

    await expect(page.getByRole("combobox", { name: "Manufacturer", exact: true })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Competitor SKU", exact: true })).toBeVisible();
  });

  test("selects a known brand (Crestron) and types a SKU", async ({ page }) => {
    await navigateAndClear(page);

    const brandInput = page.getByRole("combobox", { name: "Manufacturer", exact: true });
    await expect(brandInput).toBeVisible();
    await brandInput.fill("Crestron");
    await expect(brandInput).toHaveValue("Crestron");

    const skuInput = page.getByRole("combobox", { name: "Competitor SKU", exact: true });
    await expect(skuInput).toBeVisible();
    await skuInput.fill("DM-MD8X8");
    await expect(page.getByTestId("compare-result")).toBeVisible({ timeout: 15_000 });

    const resultText = await page.locator("body").innerText();
    expect(resultText).toContain("Crestron");
    expect(resultText).toContain("DM-MD8X8");
  });

  test("enters Extron brand with a model", async ({ page }) => {
    await navigateAndClear(page);

    const brandInput = page.getByRole("combobox", { name: "Manufacturer", exact: true });
    await expect(brandInput).toBeVisible();
    await brandInput.fill("Extron");
    await expect(brandInput).toHaveValue("Extron");

    const skuInput = page.getByRole("combobox", { name: "Competitor SKU", exact: true });
    await expect(skuInput).toBeVisible();
    await skuInput.fill("IN1608");
    await expect(page.getByTestId("compare-result")).toBeVisible({ timeout: 15_000 });

    const resultText = await page.locator("body").innerText();
    expect(resultText).toContain("Extron");
    expect(resultText).toContain("IN1608");
  });

  test("enters a custom brand (CYP) manually", async ({ page }) => {
    await navigateAndClear(page);

    const brandInput = page.getByRole("combobox", { name: "Manufacturer", exact: true });
    await expect(brandInput).toBeVisible();
    await brandInput.fill("CYP");

    const skuInput = page.getByRole("combobox", { name: "Competitor SKU", exact: true });
    await expect(skuInput).toBeVisible();
    await skuInput.fill("PU-1107-KIT");

    await expect(brandInput).toHaveValue("CYP");
    await expect(skuInput).toHaveValue("PU-1107-KIT");
    const bodyText = await page.locator("body").innerText().catch(() => "");
    expect(bodyText.length).toBeGreaterThan(20);
  });
});
