/**
 * Error states and edge cases — critical-path end-to-end test.
 *
 * Covers empty/invalid inputs on Compare, Templates, Call Cards,
 * Proposal, Recommendations, and invalid URL handling.
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/error-states-and-edge-cases.spec.ts
 */
import { test, expect } from "@playwright/test";

const BASE = "/wingman";

test.describe("Error states and edge cases", () => {
  test("compare page: empty inputs — button disabled or page stable", async ({ page }) => {
    await page.goto("/wingman/compare");

    await expect(page.locator('[data-wingman-page="compare"]')).toBeVisible({ timeout: 15_000 });
    const submitBtn = page.getByTestId("compare-submit");
    await expect(submitBtn).toBeVisible();
    await expect(submitBtn).toBeDisabled();

    // Page must exist — no crash
    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("compare page: malformed SKU should not crash", async ({ page }) => {
    await page.goto("/wingman/compare");

    const brandInput = page.getByRole("combobox", { name: "Manufacturer", exact: true });
    await expect(brandInput).toBeVisible({ timeout: 15_000 });
    await brandInput.fill("Crestron");

    const skuInput = page.getByRole("combobox", { name: "Competitor SKU", exact: true });
    await expect(skuInput).toBeVisible();
    await skuInput.fill("!@#");
    await expect(skuInput).toHaveValue("!@#");

    const submitBtn = page.getByTestId("compare-submit");
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();
    await expect(page.getByTestId("compare-result")).toBeVisible({ timeout: 15_000 });

    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("templates page: renders without crash", async ({ page }) => {
    await page.goto("/wingman/templates");

    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("proposal page: renders without project data", async ({ page }) => {
    await page.goto("/wingman/proposal");

    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("invalid URL does not error", async ({ page }) => {
    await page.goto(`${BASE}/nonexistent-12345`);

    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("recommendations page: renders without discovery", async ({ page }) => {
    await page.goto("/wingman/recommendations");

    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("product call cards: renders without crash", async ({ page }) => {
    await page.goto("/wingman/product-call-cards");

    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  });

  test("Data Manager reports governed validation pending, failure and success accurately", async ({ page }) => {
    await page.route("**/api/wingman/auth/session", (route) => route.fulfill({ json: { ok: true, session: { user: { id: "admin", email: "admin@example.com", role: "admin" }, workspaceRole: "admin", permissions: { canManageWorkspace: true } } } }));
    await page.route("**/api/product-intelligence**", (route) => route.fulfill({ json: { ok: true, records: [] } }));
    let fail = true;
    await page.route("**/api/governance/data-jobs/validate", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await route.fulfill({ status: fail ? 400 : 200, json: fail
        ? { ok: false, error: "Import JSON must be an array of product records.", state: "failed" }
        : { ok: true, jobId: "job-1", state: "completed", findings: [], startedAt: new Date().toISOString(), completedAt: new Date().toISOString() } });
    });
    await page.goto(`${BASE}/admin/data-manager`);
    await page.getByRole("button", { name: "Import / Export" }).click();
    const chooser = page.getByLabel("Choose JSON import to validate");
    const validationStatus = page.getByRole("main").getByRole("status");
    await chooser.setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("not-json") });
    await expect(validationStatus).toHaveText("Validation is running…");
    await expect(validationStatus).toContainText("Validation failed");
    await expect(validationStatus).not.toContainText("completed");

    fail = false;
    await chooser.setInputFiles({ name: "good.json", mimeType: "application/json", buffer: Buffer.from("[]") });
    await expect(validationStatus).toHaveText("Validation is running…");
    await expect(validationStatus).toHaveText("Validation completed with 0 findings.");
  });
});
