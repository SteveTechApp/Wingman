/**
 * Discovery to Proposal full workflow end-to-end test.
 *
 * Covers:
 *   1. Complete a meeting room discovery
 *   2. Navigate to Recommendations
 *   3. Select products from recommendations
 *   4. Navigate to Proposal
 *   5. Verify proposal page loads with products
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/discovery-to-proposal-workflow.spec.ts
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
  const startBlank = page.getByRole("button", { name: "Answer room questions" });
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

  await questions.getByRole("button", { name: "Check your answers", exact: true }).click();
  await expect(questions.getByRole("heading", { name: "Check your answers", exact: true })).toBeVisible();
  await questions.getByRole("button", { name: "See recommended products", exact: true }).click();
  await expect(page).toHaveURL(/\/wingman\/recommendations/, { timeout: 15_000 });
}

test.describe("Discovery to Proposal workflow", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/discovery`);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();
    await page.waitForLoadState("networkidle");
  });

  test("keeps the incomplete meeting room draft blocked after Discovery handoff", async ({ page }) => {
    await completeDiscovery(page);
    await expect(page.locator('[data-wingman-page-key="recommendations"]')).toBeVisible({ timeout: 15_000 });

    await page.getByRole("tab", { name: /Handoff/i }).click();
    const buildProposal = page.getByRole("button", { name: "Build AV proposal draft", exact: true });
    await expect(buildProposal).toBeVisible();
    await buildProposal.click();

    await expect(page).toHaveURL(/\/wingman\/proposal/, { timeout: 15_000 });
    await page.getByRole("button", { name: "Review open checks", exact: true }).click();
    for (const name of ["Export formatted DOCX", "Export HTML", "Export BOM CSV"]) {
      await expect(page.getByRole("button", { name, exact: true })).toBeDisabled();
    }
  });

  test("discovery page shows progress indicator", async ({ page }) => {
    const questions = await enterEssentialCapture(page);
    await expect(questions.getByText(/Question \d+ of \d+/).first()).toBeVisible();
  });

  test("discovery page has navigation buttons", async ({ page }) => {
    const questions = await enterEssentialCapture(page);
    await expect(questions.getByTestId("discovery-simple-next")).toBeVisible();
  });
});
