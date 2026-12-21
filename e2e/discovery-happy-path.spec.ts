/**
 * Discovery happy-path end-to-end test.
 *
 * Covers:
 *   1. Navigate to Discovery
 *   2. Select application type (meeting room)
 *   3. Select scale (single large room)
 *   4. Select sources (2)
 *   5. Select displays (1)
 *   6. Navigate through remaining steps
 *   7. Verify completion panel appears
 *   8. Click through to Recommendations
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/discovery-happy-path.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = "/wingman";

const discoveryAnswers: Record<string, string> = {
  opportunity: "meeting-room",
  scale: "single-large-room",
  "source-device-workflows": "user-laptops",
  sources: "one-source",
  "byod-connection-points": "byod-hdmi-input",
  usb: "no-usb",
  "repeater-displays": "no-repeater-displays",
  control: "simple-auto",
  "primary-display": "single-large-flat-panel",
  displays: "one-display",
  "display-behaviour": "same-content-all-displays",
  "signal-standard": "1080p-standard-hdmi",
  "uc-purpose": "no-uc",
  audio: "no-room-audio",
  "locations-connections": "source-position-table",
  "site-survey": "site-visit-needed",
};

async function enterEssentialCapture(page: Page) {
  const startBlank = page.getByRole("button", { name: "Start with the guided wizard" });
  if (await startBlank.isVisible({ timeout: 1_500 }).catch(() => false)) {
    await startBlank.click();
  }
  const questions = page.getByTestId("discovery-essential-capture");
  await expect(questions).toBeVisible({ timeout: 15_000 });
  return questions;
}

async function completeDiscovery(page: Page) {
  const questions = await enterEssentialCapture(page);
  const heading = questions.locator("h2[data-discovery-question-id]");
  await expect(heading).toBeVisible();

  for (let turn = 0; turn < 24; turn += 1) {
    const id = await heading.getAttribute("data-discovery-question-id");
    const value = discoveryAnswers[id ?? ""];
    if (value) {
      const option = questions.locator(`[data-answer-value="${value}"]`).first();
      await expect(option).toBeVisible();
      await option.click();
    }
    const next = questions.getByTestId("discovery-simple-next");
    if (!(await next.isVisible().catch(() => false))) break;
    await next.click();
  }

  await questions.getByRole("button", { name: "Review room brief", exact: true }).click();
  await expect(questions.getByRole("heading", { name: "Review the room brief", exact: true })).toBeVisible();
  await questions.getByRole("button", { name: "See room recommendations", exact: true }).click();
  await expect(page).toHaveURL(/\/wingman\/recommendations/, { timeout: 15_000 });
}

test.describe("Discovery workflow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/discovery`);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();
    await page.waitForLoadState("networkidle");
  });

  test("completes a meeting room discovery and navigates to recommendations", async ({ page }) => {
    await completeDiscovery(page);
    await expect(page.locator('[data-wingman-page-key="recommendations"]')).toBeVisible({ timeout: 15_000 });
  });

  test("discovery page renders the opportunity question first", async ({ page }) => {
    const questions = await enterEssentialCapture(page);
    await expect(questions.getByTestId("discovery-brief-question-opportunity")).toBeVisible();
    await expect(questions.locator('h2[data-discovery-question-id="opportunity"]')).toBeVisible();
  });

  test("discovery page shows answer options", async ({ page }) => {
    const questions = await enterEssentialCapture(page);
    await expect(questions.locator("[data-answer-value]").first()).toBeVisible();
  });
});

test.describe("Discovery navigation", () => {
  test("discovery page is accessible from dashboard", async ({ page }) => {
    await page.goto(`${BASE}`);
    await page.waitForLoadState("networkidle");

    const discoveryLink = page.locator('a[href="/wingman/discovery"]').first();
    await expect(discoveryLink).toBeVisible();
    await discoveryLink.click();
    await expect(page).toHaveURL(/\/wingman\/discovery/);
  });
});
