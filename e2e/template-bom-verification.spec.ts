/**
 * Template BOM verification — critical-path end-to-end test.
 *
 * Covers:
 *   1. Template categories (education, corporate, hospitality)
 *   2. Equipment quantities and scope groups
 *   3. Remaining review checks
 *   4. Customer narrative
 *   5. Back navigation from template detail
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/template-bom-verification.spec.ts
 */
import { test, expect } from "@playwright/test";

test.describe("Template BOM verification", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/wingman/templates");
    await expect(page.getByRole("heading", { name: /^\d+ templates$/ })).toBeVisible();
  });

  test("templates page lists market categories", async ({ page }) => {
    await expect(page.locator("body")).toContainText(/education|corporate|hospitality|government|retail/i);
  });

  test.describe("selected template", () => {
    test.beforeEach(async ({ page }) => {
      await page.getByRole("button", { name: "Review design", exact: true }).first().click();
      await expect(page.getByLabel("Room design step")).toHaveValue("brief");
    });

    test("opens a template and verifies equipment BOM", async ({ page }) => {
      await page.getByLabel("Room design step").selectOption("schedule");
      const panel = page.getByRole("tabpanel", { name: "Room design" });
      await expect(panel).toContainText(/Optional|Items to confirm/i);
      await expect(panel.getByLabel(/^Quantity for /).first()).toHaveValue(/[1-9]/);
    });

    test("template overview shows customer narrative", async ({ page }) => {
      for (const name of ["What the room needs to do", "How the system works"]) {
        await expect(page.getByRole("heading", { name }).locator("+ p")).toHaveText(/\S/);
      }
    });

    test("navigates back to templates list from detail", async ({ page }) => {
      await page.getByRole("link", { name: "All templates", exact: true }).click();
      await expect(page.getByRole("heading", { name: /^\d+ templates$/ })).toBeVisible();
    });

    test("has validation items visible on template", async ({ page }) => {
      await page.getByLabel("Room design step").selectOption("review");
      await expect(page.getByRole("heading", { name: /^\d+ checks remaining$/ })).toBeVisible();
    });
  });
});
