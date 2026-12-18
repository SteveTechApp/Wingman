/**
 * Win/Loss recording and pattern detection end-to-end test.
 *
 * Covers:
 *   1. Navigate to Projects page
 *   2. Open a project detail
 *   3. Record a deal outcome (won/lost/deferred)
 *   4. Add "why" text
 *   5. Verify outcome is saved
 *   6. Navigate to Feedback Consolidation
 *   7. Verify patterns are displayed
 *
 * Prerequisites: none. Playwright starts the API and Vite dev servers on
 * 127.0.0.1 (UI 4310, API 8787); set PLAYWRIGHT_BASE_URL to target an
 * already-running API/UI pair instead.
 * Run: npx playwright test e2e/win-loss-recording.spec.ts
 */
import { test, expect } from "@playwright/test";

const BASE = "/wingman";

test.describe("Win/Loss recording", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/projects`);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();
    await page.waitForLoadState("networkidle");
  });

  test("records a deal outcome on project detail page", async ({ page }) => {
    await expect(page.locator('[data-wingman-page="projects"]')).toBeVisible({ timeout: 15_000 });

    const detailLink = page.locator(".wm-project-visual-card a.wm-project-row-link", { hasText: "Detail" }).first();
    await expect(detailLink).toBeVisible();
    const detailHref = await detailLink.getAttribute("href");
    expect(detailHref).toBeTruthy();

    await page.goto(`${detailHref}?view=handoff`);
    await page.waitForLoadState("networkidle");

    const outcomeSection = page.locator(".wm-deal-outcome");
    await expect(outcomeSection).toBeVisible({ timeout: 15_000 });

    await outcomeSection.getByRole("button", { name: "Won", exact: true }).click();
    await outcomeSection.getByLabel("Why?").fill("Won because of better product fit and faster delivery");
    await outcomeSection.getByRole("button", { name: "Save outcome", exact: true }).click();

    await expect(outcomeSection.getByText("Saved", { exact: true })).toBeVisible();
    await expect(page.locator(".wm-deal-win-summary")).toContainText("Won because of better product fit and faster delivery");
  });

  test("projects page shows project list", async ({ page }) => {
    await expect(page.locator('[data-wingman-page="projects"]')).toBeVisible({ timeout: 15_000 });

    const projectCards = page.locator(".wm-project-gallery .wm-project-visual-card");
    await expect(projectCards.first()).toBeVisible();
    expect(await projectCards.count()).toBeGreaterThanOrEqual(1);
  });

  test("projects page has start discovery action", async ({ page }) => {
    await expect(page.locator('[data-wingman-page="projects"]')).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator(".wm-projects-compact-actions").getByRole("link", { name: "Start discovery", exact: true })
    ).toBeVisible();
  });
});

test.describe("Feedback Consolidation", () => {
  test("feedback consolidation panel shows captured feedback and win/loss patterns", async ({ page }) => {
    await page.goto(`${BASE}/projects`);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => {
      const timestamp = new Date().toISOString();
      localStorage.setItem("wingman-project-store-v1", JSON.stringify({
        activeProjectId: null,
        proposalDrafts: [],
        projects: [{
          id: "feedback-signal-project",
          name: "Feedback Signal Project",
          owner: "Field team",
          stage: "Proposal Builder",
          status: "alternative",
          updated: "Just now",
          resumeTo: "/wingman/discovery",
          createdAt: timestamp,
          updatedAt: timestamp,
          dealOutcome: "lost",
          dealOutcomeWhy: "Lost to Crestron because of existing ecosystem",
          productSelections: [{
            sku: "NHD-500-TX",
            quantity: 1,
            status: "alternative",
            addedAt: timestamp,
            source: "Recommendations",
            tags: [],
            evidence: [],
            cautions: [],
          }],
          feedback: [{
            id: "feedback-1",
            createdAt: timestamp,
            scope: "proposal",
            rating: "wrong-fit",
            label: "Wrong fit",
            note: "Needs a different transmitter",
            sku: "NHD-500-TX",
          }],
        }],
      }));
    });
    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(page.locator('[data-wingman-page="projects"]')).toBeVisible({ timeout: 15_000 });
    const feedbackHeading = page.getByRole("heading", { name: "What the field said about these products", exact: true });
    await expect(feedbackHeading).toBeVisible();
    const feedbackPanel = page.locator(".wm-projects-sections > section").filter({ has: feedbackHeading });
    await expect(feedbackPanel).toContainText("NHD-500-TX");
    await expect(feedbackPanel.getByRole("heading", { name: "Win / loss patterns", exact: true })).toBeVisible();
    await expect(feedbackPanel).toContainText("Crestron");
  });
});
