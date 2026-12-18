import { test, expect } from "@playwright/test";

const BATTLE_CARDS_PATH = "/wingman/battle-cards";

test.describe("Battle Cards search workflow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BATTLE_CARDS_PATH);
    await page.waitForLoadState("networkidle");
  });

  test("battle cards page loads and shows brand categories", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 1, name: "Battle cards", exact: true })).toBeVisible();

    const brandSections = page.locator(".wm-bc-brand-group");
    await expect(brandSections.first()).toBeVisible();
    expect(await brandSections.count()).toBeGreaterThanOrEqual(1);
  });

  test("search input filters battle cards by brand name", async ({ page }) => {
    const brandSections = page.locator(".wm-bc-brand-group");
    await expect(brandSections.first()).toBeVisible();
    const initialCount = await brandSections.count();
    expect(initialCount).toBeGreaterThan(1);

    const searchInput = page.getByLabel("Search competitors");
    await expect(searchInput).toBeVisible();
    await searchInput.fill("Crestron");
    await expect.poll(() => brandSections.count()).toBeLessThan(initialCount);

    const crestronHeader = page.locator(".wm-bc-brand-header", { hasText: "Crestron" });
    await expect(crestronHeader.first()).toBeVisible();
    await expect(crestronHeader.first()).toContainText("Crestron");
  });

  test("battle cards expand to show competitor details", async ({ page }) => {
    const brandHeader = page.locator(".wm-bc-brand-header").first();
    await expect(brandHeader).toBeVisible();
    await brandHeader.click();

    const cardHeader = page.locator(".wm-bc-card-header").first();
    await expect(cardHeader).toBeVisible();
    await cardHeader.click();

    const cardBody = page.locator(".wm-bc-card-body").first();
    await expect(cardBody).toBeVisible();
    await expect(cardBody).toContainText(/WyreStorm equivalent/i);
  });

  test("battle cards page has proper navigation links", async ({ page }) => {
    const homeLink = page.getByRole("link", { name: "Wingman home" }).first();
    await expect(homeLink).toBeVisible();
    await expect(homeLink).toHaveAttribute("href", "/wingman");
  });
});
