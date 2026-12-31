/**
 * Template → Proposal critical-path end-to-end test.
 *
 * Covers:
 *   1. Browse templates
 *   2. Open a room template
 *   3. Check the brief, equipment schedule, drawings and proposal
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/template-to-proposal-workflow.spec.ts
 */
import { test, expect } from "@playwright/test";

test.describe("Template to Proposal workflow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/wingman/templates");
    await expect(page.getByRole("button", { name: "Review design", exact: true }).first()).toBeVisible({ timeout: 15_000 });
  });

  test("templates page loads with template cards", async ({ page }) => {
    await expect(page.locator(".wm-template-library-card").first()).toBeVisible();
  });

  test("opens a template and navigates tabs", async ({ page }) => {
    await page.getByRole("button", { name: "Review design", exact: true }).first().click();
    const step = page.getByLabel("Room design step");
    await expect(step).toHaveValue("brief");
    await step.selectOption({ label: "2. Equipment and services" });
    await expect(step).toHaveValue("schedule");
    await expect(page.getByRole("tabpanel", { name: "Room design" })).toContainText("Design sections");
  });

  test("verifies drawing controls render", async ({ page }) => {
    await page.getByRole("button", { name: "Review design", exact: true }).first().click();
    await page.getByRole("tab", { name: "Drawings", exact: true }).click();
    await expect(page.getByRole("tabpanel", { name: "Drawings" }).getByRole("group", { name: "Drawing view" })).toBeVisible();
  });

  test("navigates to proposal tab from template", async ({ page }) => {
    await page.getByRole("button", { name: "Review design", exact: true }).first().click();
    await page.getByRole("tab", { name: "Proposal", exact: true }).click();
    const panel = page.getByRole("tabpanel", { name: "Proposal" });
    await expect(panel).toContainText(/assumption|risk/i);
    await expect(panel).toContainText(/qty|quantity|equipment|BOM/i);
  });
});
