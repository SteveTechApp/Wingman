import { test, expect } from "@playwright/test";

/**
 * Visual regression tests for Wingman pages.
 *
 * These tests capture screenshots and compare them against baselines.
 * To update baselines after intentional styling changes:
 *   npx playwright test --update-snapshots
 *
 * To run visual tests only:
 *   npx playwright test e2e/visual-regression.spec.ts
 */

// Explicit viewport tests share a reference. The tablet project's default
// viewport is also 768 × 1024, the size used by the responsive checks.
function baseline(name: string) {
  const project = test.info().project.name;
  if (project === "chromium") return name;
  if (project === "windows-critical-tablet" && /^(dashboard|battle-cards|product-call-cards)-full\.png$/.test(name)) {
    return name.replace("-full", "-tablet");
  }
  return [project, name];
}

// The dashboard greeting changes at noon and 6pm. Keep timers and animations live.
test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-11T14:00:00Z"));
});

async function waitForPageReady(page: import("@playwright/test").Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

async function dismissConnectionNotice(page: import("@playwright/test").Page) {
  await page.addStyleTag({ content: ".wm-offline-banner { display: none !important; }" });
}

async function openCompletedRecommendation(page: import("@playwright/test").Page) {
  const answers: Record<string, string | string[]> = {
    opportunity: "meeting-room",
    scale: "single-large-room",
    "source-device-workflows": ["user-laptops", "room-pc-uc-source"],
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
  await page.goto("/wingman/discovery");
  await page.getByRole("button", { name: "Answer room questions" }).click();
  const questions = page.getByTestId("discovery-essential-capture");
  const heading = questions.locator("h2[data-discovery-question-id]");
  await expect(heading).toBeVisible();
  for (let turn = 0; turn < 24; turn += 1) {
    const id = await heading.getAttribute("data-discovery-question-id");
    const answer = answers[id ?? ""];
    for (const value of Array.isArray(answer) ? answer : answer ? [answer] : []) {
      await questions.locator(`[data-answer-value="${value}"]`).first().click();
    }
    const next = questions.getByTestId("discovery-simple-next");
    if (!(await next.isVisible())) break;
    await next.click();
  }
  await questions.getByRole("button", { name: "Check your answers", exact: true }).click();
  await expect(questions.getByRole("heading", { name: "Check your answers" })).toBeVisible();
  await questions.getByRole("button", { name: "See recommended products" }).click();
  await expect(page).toHaveURL(/\/wingman\/recommendations/);
  await page.getByRole("tab", { name: /Build/ }).click();
}

test.describe("Visual regression - Dashboard", () => {
  test("dashboard page matches baseline", async ({ page }) => {
    await page.goto("/wingman/dashboard");
    await waitForPageReady(page);

    // Full page screenshot
    await expect(page).toHaveScreenshot(baseline("dashboard-full.png"), {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });

  test("dashboard hero section matches baseline", async ({ page }) => {
    await page.goto("/wingman/dashboard");
    await waitForPageReady(page);

    // Screenshot just the guided home hero/header area
    const hero = page.getByTestId("dashboard-hero");
    await expect(hero).toBeVisible();
    await expect(hero).toHaveScreenshot(baseline("dashboard-hero.png"), {
      maxDiffPixelRatio: 0.01,
    });
  });
});

test.describe("Visual regression - Discovery", () => {
  test("discovery template chooser matches baseline", async ({ page }) => {
    await page.goto("/wingman/discovery");
    await expect(page.getByRole("heading", { name: "How do you want to start?" })).toBeVisible();
    await page.getByRole("button", { name: "Choose a room template" }).click();
    await expect(page.getByRole("heading", { name: "Choose a room template" })).toBeVisible();
    await waitForPageReady(page);
    await dismissConnectionNotice(page);
    await page.evaluate(async () => { await document.fonts.ready; });

    await expect(page).toHaveScreenshot(baseline("discovery-initial.png"), {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });

  test("discovery page with progressive disclosure matches baseline", async ({
    page,
  }) => {
    // Keep the room-questions section inside the scroll container's viewport so
    // its element screenshot is not clipped at the bottom.
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto("/wingman/discovery");
    // The room-questions walk is the current progressive disclosure surface.
    await page.getByRole("button", { name: "Answer room questions" }).click();
    const progressiveDisclosure = page.getByTestId("discovery-essential-capture");
    await expect(progressiveDisclosure).toBeVisible();
    await waitForPageReady(page);

    await expect(progressiveDisclosure).toHaveScreenshot(
      "discovery-progressive-disclosure.png",
      {
        maxDiffPixelRatio: 0.01,
      }
    );
  });
});

test.describe("Visual regression - Compare", () => {
  test("compare page empty state matches baseline", async ({ page }) => {
    await page.goto("/wingman/compare");
    await waitForPageReady(page);

    await expect(page).toHaveScreenshot(baseline("compare-empty.png"), {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });

  test("compare page with brand selector matches baseline", async ({
    page,
  }) => {
    await page.goto("/wingman/compare");
    await waitForPageReady(page);

    // Focus on the manufacturer selector area
    const brandSelector = page.getByRole("combobox", { name: /^Manufacturer$/i });
    await expect(brandSelector).toBeVisible();
    await expect(brandSelector).toHaveScreenshot(
      baseline("compare-brand-selector.png"),
      {
        maxDiffPixelRatio: 0.01,
      }
    );
  });
});

test.describe("Visual regression - Battle Cards", () => {
  test("battle cards page matches baseline", async ({ page }) => {
    await page.goto("/wingman/battle-cards");
    await waitForPageReady(page);

    await expect(page).toHaveScreenshot(baseline("battle-cards-full.png"), {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });

  test("battle cards first brand section matches baseline", async ({
    page,
  }) => {
    await page.goto("/wingman/battle-cards");
    await waitForPageReady(page);

    // Find the first brand card/section
    const firstBrand = page.locator(".wm-bc-brand-group").first();
    await expect(firstBrand).toBeVisible();
    await expect(firstBrand).toHaveScreenshot(
      baseline("battle-cards-brand-section.png"),
      {
        maxDiffPixelRatio: 0.01,
      }
    );
  });
});

test.describe("Visual regression - Product Call Cards", () => {
  test("product call cards page matches baseline", async ({ page }) => {
    await page.goto("/wingman/product-call-cards");
    await waitForPageReady(page);

    await expect(page).toHaveScreenshot(baseline("product-call-cards-full.png"), {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });

  test("product call cards product grid matches baseline", async ({ page }) => {
    await page.goto("/wingman/product-call-cards");
    await waitForPageReady(page);

    // Focus on the product grid area
    const productGrid = page.locator(".wm-pcc-product-grid");
    await expect(productGrid).toBeVisible();
    // The grid sits inside the app's scroll container. A locator screenshot
    // otherwise captures blank space for rows outside the visible scrollport.
    const height = await productGrid.evaluate(grid => Math.ceil(grid.getBoundingClientRect().bottom));
    await page.setViewportSize({ width: page.viewportSize()!.width, height: height + 160 });
    await expect(productGrid.locator("button.wm-pcc-product").last()).toBeInViewport();
    await expect(productGrid).toHaveScreenshot(
      baseline("product-call-cards-grid.png"),
      {
        maxDiffPixelRatio: 0.01,
      }
    );
  });
});

test.describe("Visual regression - Recommendations", () => {
  test("recommendations page empty state matches baseline", async ({
    page,
  }) => {
    await page.goto("/wingman/recommendations");
    await waitForPageReady(page);

    await expect(page).toHaveScreenshot(baseline("recommendations-empty.png"), {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });
});

test.describe("Visual regression - Responsive", () => {
  test("dashboard tablet view matches baseline", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/wingman/dashboard");
    await waitForPageReady(page);

    await expect(page).toHaveScreenshot("dashboard-tablet.png", {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });

  test("dashboard mobile view matches baseline", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/wingman/dashboard");
    await waitForPageReady(page);

    await expect(page).toHaveScreenshot("dashboard-mobile.png", {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });

  test("battle cards tablet view matches baseline", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/wingman/battle-cards");
    await waitForPageReady(page);

    await expect(page).toHaveScreenshot("battle-cards-tablet.png", {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });

  test("product call cards tablet view matches baseline", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/wingman/product-call-cards");
    await waitForPageReady(page);

    await expect(page).toHaveScreenshot("product-call-cards-tablet.png", {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });
});

test.describe("Visual regression - Populated decisions", () => {
  test("completed recommendation matches baseline", async ({ page }) => {
    await openCompletedRecommendation(page);
    await expect(page.locator(".wm-rec-system")).toBeVisible();
    await dismissConnectionNotice(page);
    await expect(page).toHaveScreenshot(baseline("recommendation-completed.png"), { fullPage: true });
  });

  test("known competitor comparison matches baseline", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/wingman/compare");
    await page.getByRole("combobox", { name: /^Manufacturer$/i }).fill("Crestron");
    await page.getByRole("combobox", { name: /^Competitor SKU$/i }).fill("DM-NVX-350");
    const heading = page.getByRole("heading", { name: "Comparison result" });
    if (!(await heading.isVisible().catch(() => false))) await page.getByRole("button", { name: "Compare", exact: true }).click();
    await expect(heading).toBeVisible({ timeout: 20_000 });
    await dismissConnectionNotice(page);
    await expect(page.getByLabel("WyreStorm product card")).toContainText("Lite 4K60Hz 4:4:4 Encoder");
    await expect(page.getByLabel(/^Main WyreStorm match: NHD-/)).toBeFocused();
    await expect(page.getByRole("button", { name: "New Compare", exact: true })).toBeInViewport({ ratio: 1 });
    // Mobile Chromium retains its font rendering even at this desktop width.
    const reference = test.info().project.use.isMobile ? baseline("compare-populated.png") : "compare-populated.png";
    await expect(page).toHaveScreenshot(reference, { fullPage: true });
  });

  test("expanded battle card matches baseline", async ({ page }) => {
    await page.goto("/wingman/battle-cards", { waitUntil: "networkidle" });
    await page.getByLabel("Search competitors").fill("Crestron");
    const crestron = page.locator(".wm-bc-brand-group").filter({ has: page.locator(".wm-bc-brand-header", { hasText: "Crestron" }) });
    await crestron.locator(".wm-bc-brand-header").click();
    await crestron.locator(".wm-bc-card-header").first().click();
    await expect(crestron.locator(".wm-bc-card").first()).toContainText(/WyreStorm|equivalent/i);
    await dismissConnectionNotice(page);
    await expect(page).toHaveScreenshot(baseline("battle-card-populated.png"), { fullPage: true });

    // A multi-class SKU must expand only the comparison the rep chose.
    const variants = crestron.locator(".wm-bc-card-header").filter({ hasText: "DM-DA4-4K-C" });
    await expect(variants.nth(1)).toBeVisible();
    if (await variants.first().getAttribute("aria-expanded") !== "true") await variants.first().click();
    await expect(variants.first()).toHaveAttribute("aria-expanded", "true");
    await expect(variants.nth(1)).toHaveAttribute("aria-expanded", "false");
    await variants.nth(1).click();
    await expect(variants.nth(1)).toHaveAttribute("aria-expanded", "true");
    await expect(variants.first()).toHaveAttribute("aria-expanded", "true");
  });

  test("populated product call card matches baseline", async ({ page }) => {
    await page.goto("/wingman/product-call-cards", { waitUntil: "networkidle" });
    await page.getByLabel("Search products").fill("NHD-500-TX");
    await page.locator(".wm-pcc-selection-mode button, .wm-pcc-selection-mode a").filter({ hasText: "NHD-500-TX" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "NHD-500-TX" })).toBeVisible();
    await dismissConnectionNotice(page);
    await expect(page).toHaveScreenshot(baseline("product-call-card-populated.png"), { fullPage: true });
  });

  test("template proposal review matches baseline", async ({ page }) => {
    await page.goto("/wingman/templates", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Corporate Huddle Room — Single-Screen BYOD", exact: true }).click();
    await page.getByRole("tab", { name: "Proposal", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Resolve technical blockers first" })).toBeVisible();
    await expect(page.getByRole("tabpanel")).toContainText(/assumption|risk/i);
    await expect(page.getByTestId("template-preissue-status")).toContainText(/blockers must clear/);
    await dismissConnectionNotice(page);
    await expect(page).toHaveScreenshot(baseline("proposal-review-populated.png"), {
      fullPage: true,
      mask: [page.getByText("Start from room, vertical and application templates.", { exact: true })],
    });
  });
});

test.describe("Visual regression - Color scheme", () => {
  test("primary button styles match baseline", async ({ page }) => {
    await page.goto("/wingman/dashboard");
    await waitForPageReady(page);

    // The guided home has no primary button; switch to Expert view for the
    // header's New Project primary button.
    await page.getByTestId("ui-mode-expert").click();
    const primaryButton = page.locator("button.wingman-new-project-button");
    await expect(primaryButton).toBeVisible();
    await expect(primaryButton).toHaveScreenshot(baseline("button-primary.png"), {
      maxDiffPixelRatio: 0.01,
    });
  });

  test("card component styles match baseline", async ({ page }) => {
    await page.goto("/wingman/dashboard");
    await waitForPageReady(page);

    const card = page.locator('[data-testid="dashboard-journey-card"][href="/wingman/discovery"]');
    await expect(card).toBeVisible();
    await expect(card).toHaveScreenshot(baseline("card-component.png"), {
      maxDiffPixelRatio: 0.01,
    });
  });
});
