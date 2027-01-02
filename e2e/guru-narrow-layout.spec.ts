import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

const BASE = "/wingman";
const DISCOVERY = "/discovery";
const TEMPLATE_SCHEDULE =
  "/templates/corporate-boardroom-laptop-first-matrix?fromDiscoveryMarket=corporate&step=schedule";

async function enableGuidedMode(page: Page) {
  await page.addInitScript(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("wingman-ui-mode-v1", "guided");
  });
}

async function openGuided(page: Page, path: string) {
  await enableGuidedMode(page);
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
}

type GuruLayout = {
  height: number;
  width: number;
  overflowX: number;
  dockDisplay: string | null;
  fabDisplay: string | null;
  dock: { x: number; y: number; width: number; height: number; right: number; bottom: number } | null;
  fab: { x: number; y: number; width: number; height: number; right: number; bottom: number } | null;
  main: { x: number; y: number; width: number; height: number; right: number; bottom: number } | null;
  mainScrollTop: number;
  mainScrollHeight: number;
  mainClientHeight: number;
};

async function readGuruLayout(page: Page): Promise<GuruLayout> {
  return page.evaluate(() => {
    const measure = (element: Element | null) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        right: Math.round(rect.right),
        bottom: Math.round(rect.bottom),
      };
    };

    const dockElement = document.querySelector(".wingman-mobile-guru-dock");
    const fabElement = document.querySelector("button.wingman-guru-fab");
    const mainElement = document.querySelector<HTMLElement>(".wingman-app-main");

    return {
      width: window.innerWidth,
      height: window.innerHeight,
      overflowX:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dockDisplay: dockElement ? getComputedStyle(dockElement).display : null,
      fabDisplay: fabElement ? getComputedStyle(fabElement).display : null,
      dock: measure(dockElement),
      fab: measure(fabElement),
      main: measure(mainElement),
      mainScrollTop: mainElement?.scrollTop ?? 0,
      mainScrollHeight: mainElement?.scrollHeight ?? 0,
      mainClientHeight: mainElement?.clientHeight ?? 0,
    };
  });
}

function expectDockTouchesMain(layout: GuruLayout, expectedHeight: number) {
  expect(layout.overflowX).toBeLessThanOrEqual(0);
  expect(layout.dockDisplay).toBe("flex");
  expect(layout.dock).not.toBeNull();
  expect(layout.main).not.toBeNull();
  if (!layout.dock || !layout.main) return;

  expect(Math.abs(layout.main.bottom - layout.dock.y)).toBeLessThanOrEqual(1);
  expect(layout.dock.y).toBeGreaterThanOrEqual(layout.main.y);
  expect(layout.dock.bottom).toBeGreaterThanOrEqual(expectedHeight - 1);
  expect(layout.dock.bottom).toBeLessThanOrEqual(expectedHeight + 1);
}

async function expectAboveDock(page: Page, locator: Locator) {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const dockBox = await page.locator(".wingman-mobile-guru-dock").boundingBox();
  expect(box, "control must have visible bounds").not.toBeNull();
  expect(dockBox, "dock must have visible bounds").not.toBeNull();
  if (!box || !dockBox) return;

  expect(box.y + box.height).toBeLessThanOrEqual(dockBox.y + 1);
  const hitsSelf = await locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    );
    return hit === element || element.contains(hit);
  });
  expect(hitsSelf, "control center must be hit-testable above the dock").toBe(true);
}

test.describe("Guru narrow-screen layout", () => {
  test("docks Guru below the workspace from 390 through 1100 px", async ({ page }) => {
    test.setTimeout(120_000);
    await enableGuidedMode(page);

    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [980, 900],
      [981, 900],
      [1100, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE}${DISCOVERY}`, { waitUntil: "networkidle" });

      const fab = page.locator("button.wingman-guru-fab");
      await expect(fab).toHaveCount(1);
      await expect(fab).toBeHidden();

      const dock = page.locator(".wingman-mobile-guru-dock");
      await expect(dock).toBeVisible();

      const launcher = page.getByRole("button", {
        name: /^Open Guru technical assistant — Ask Guru/,
      });
      await expect(launcher).toHaveCount(1);
      await expect(launcher).toBeVisible();
      await expect(launcher).toHaveAttribute("aria-haspopup", "dialog");
      await expect(launcher).toHaveAttribute("aria-expanded", "false");

      const layout = await readGuruLayout(page);
      expectDockTouchesMain(layout, height);

      const main = page.locator(".wingman-app-main");
      const scrolled = await main.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
        return {
          top: element.scrollTop,
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
        };
      });
      if (scrolled.scrollHeight > scrolled.clientHeight + 1) {
        expect(scrolled.top).toBeGreaterThan(0);
        const afterScroll = await readGuruLayout(page);
        expectDockTouchesMain(afterScroll, height);
      }
    }
  });

  test("keeps template schedule controls above the docked Guru row", async ({ page }) => {
    test.setTimeout(150_000);
    await enableGuidedMode(page);

    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [981, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE}${TEMPLATE_SCHEDULE}`, { waitUntil: "networkidle" });
      await expect(page.locator('[data-wingman-template-detail-page="true"]')).toBeVisible();
      await expect(page.locator(".wingman-mobile-guru-dock")).toBeVisible();

      const librarySummary = page.getByText("Add or replace equipment from your saved library", {
        exact: true,
      });
      await expectAboveDock(page, librarySummary);
      await librarySummary.click();

      const saveProduct = page.getByRole("button", { name: "Save a product", exact: true });
      await expectAboveDock(page, saveProduct);
      await saveProduct.click();

      const libraryForm = page.locator(".wm-room-library form");
      await expect(libraryForm).toBeVisible();
      await expect(libraryForm.getByRole("button", { name: "Save product", exact: true })).toBeVisible();
      await libraryForm.getByRole("button", { name: "Cancel", exact: true }).click();

      const moreTools = page.getByText("More tools", { exact: true });
      await expectAboveDock(page, moreTools);
      await moreTools.click();
      await expectAboveDock(page, page.locator(".wm-feature-journey__action").first());
    }
  });

  test("keeps the quick-start card as the only Guru entry on Simplified Home at 390 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openGuided(page, "/dashboard");

    await expect(page.getByRole("main", { name: "Wingman guided home" })).toBeVisible();
    await expect(page.locator(".wingman-mobile-guru-dock")).toHaveCount(0);
    await expect(page.locator("button.wingman-guru-fab")).toHaveCount(0);
    await expect(page.locator("#wingman-guru-launcher")).toHaveCount(0);

    const launchers = page.locator('[data-wingman-guru-launcher="true"]');
    await expect(launchers).toHaveCount(1);

    const card = page
      .getByRole("region", { name: "Quick start" })
      .getByRole("button", { name: "Ask Guru" });
    await expect(card).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await expect(card).toBeInViewport();
    await card.click();

    const dialog = page.getByRole("dialog", { name: "Guru technical assistant" });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("#wingman-guru-question")).toBeFocused();
    await dialog.getByRole("button", { name: "Close Guru assistant" }).click();
    await expect(dialog).toBeHidden();
    await expect(card).toBeFocused();
  });

  test("returns to the floating launcher above 1100 px", async ({ page }) => {
    test.setTimeout(120_000);
    await enableGuidedMode(page);

    for (const [width, height] of [
      [1101, 900],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE}${DISCOVERY}`, { waitUntil: "networkidle" });

      await expect(page.locator(".wingman-mobile-guru-dock")).toBeHidden();
      const fab = page.locator("button.wingman-guru-fab");
      await expect(fab).toBeVisible();
      await expect(fab).toHaveAttribute("aria-haspopup", "dialog");
      await expect(fab).toHaveAttribute("aria-label", /^Open Guru technical assistant/);

      const layout = await readGuruLayout(page);
      expect(layout.dockDisplay).toBe("none");
      expect(layout.fabDisplay).not.toBe("none");
      expect(layout.fab).not.toBeNull();
      if (!layout.fab) continue;
      expect(layout.fab.right).toBeLessThanOrEqual(width + 1);
      expect(layout.fab.bottom).toBeLessThanOrEqual(height + 1);

      await fab.click();
      const dialog = page.getByRole("dialog", { name: "Guru technical assistant" });
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("#wingman-guru-question")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(page.locator("#wingman-guru-launcher")).toBeFocused();
    }
  });

  test("supports keyboard focus, Escape close, focus return, and axe checks on the docked drawer", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openGuided(page, DISCOVERY);

    const launcher = page.getByRole("button", {
      name: /^Open Guru technical assistant — Ask Guru/,
    });
    await launcher.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Guru technical assistant" });
    await expect(dialog).toBeVisible();
    await expect(launcher).toHaveAttribute("aria-expanded", "true");
    await expect(dialog.locator("#wingman-guru-question")).toBeFocused();

    const focusableCount = await dialog.evaluate((element) => {
      const items = [...element.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter((item) => !item.hidden && item.getAttribute("aria-hidden") !== "true" && item.getClientRects().length > 0);
      items[0]?.setAttribute("data-test-first-focusable", "true");
      items[items.length - 1]?.setAttribute("data-test-last-focusable", "true");
      return items.length;
    });
    expect(focusableCount).toBeGreaterThan(2);

    const first = dialog.locator('[data-test-first-focusable="true"]');
    const last = dialog.locator('[data-test-last-focusable="true"]');
    await last.focus();
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(last).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(launcher).toHaveAttribute("aria-expanded", "false");
    await expect(launcher).toBeFocused();

    await launcher.click();
    await expect(dialog).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("keeps short, landscape, keyboard-sized, and safe-area layouts usable", async ({ page }) => {
    test.setTimeout(150_000);
    await enableGuidedMode(page);

    for (const [width, height] of [
      [844, 390],
      [390, 420],
      [390, 600],
      [320, 568],
      [640, 450], // 1280x900 at 200% browser zoom.
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE}${DISCOVERY}`, { waitUntil: "networkidle" });

      await expect(page.locator(".wingman-mobile-guru-dock")).toBeVisible();
      const layout = await readGuruLayout(page);
      expectDockTouchesMain(layout, height);
      expect(layout.main?.height ?? 0).toBeGreaterThan(120);

      const dockButton = page.locator(".wingman-mobile-guru-button");
      const dockButtonBox = await dockButton.boundingBox();
      expect(dockButtonBox).not.toBeNull();
      expect(dockButtonBox?.height ?? 0).toBeGreaterThanOrEqual(44);

      const scrolled = await page.locator(".wingman-app-main").evaluate((element) => {
        element.scrollTop = element.scrollHeight;
        return element.scrollTop;
      });
      if ((layout.mainScrollHeight ?? 0) > (layout.mainClientHeight ?? 0) + 1) {
        expect(scrolled).toBeGreaterThan(0);
      }
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}${DISCOVERY}`, { waitUntil: "networkidle" });
    await page.addStyleTag({
      content: ".wingman-mobile-guru-dock { padding-bottom: calc(8px + 34px) !important; }",
    });
    const safeAreaLayout = await readGuruLayout(page);
    expectDockTouchesMain(safeAreaLayout, 844);
    expect(safeAreaLayout.dock?.height ?? 0).toBeGreaterThan(90);

    await page.setViewportSize({ width: 390, height: 420 });
    await page.goto(`${BASE}${DISCOVERY}`, { waitUntil: "networkidle" });
    await page.locator(".wingman-mobile-guru-button").click();
    const input = page.locator("#wingman-guru-question");
    await expect(input).toBeFocused();
    const inputBox = await input.boundingBox();
    expect(inputBox).not.toBeNull();
    expect((inputBox?.y ?? 420) + (inputBox?.height ?? 0)).toBeLessThanOrEqual(420);
  });

  test("keeps the dock visible and scrolling intact with storage and offline strips at 390x600", async ({ page, context }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 390, height: 600 });
    await page.addInitScript(() => {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem("wingman-ui-mode-v1", "guided");
      localStorage.setItem(
        "wingman-retired-storage-reclaim-v1",
        JSON.stringify({ bytes: 2048, webhookBytes: 0 }),
      );
    });
    await page.goto(`${BASE}${DISCOVERY}`, { waitUntil: "networkidle" });

    const banner = page.locator(".wm-offline-banner");
    await expect(banner).toHaveCount(0);
    const storageNote = page.getByTestId("storage-reclaim-note");
    await expect(storageNote).toBeVisible();
    expectDockTouchesMain(await readGuruLayout(page), 600);

    await context.setOffline(true);
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Offline");
    expectDockTouchesMain(await readGuruLayout(page), 600);

    const scrolled = await page.locator(".wingman-app-main").evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);
    expectDockTouchesMain(await readGuruLayout(page), 600);

    await banner.getByRole("button", { name: "Dismiss" }).click();
    await expect(banner).toHaveCount(0);
    expectDockTouchesMain(await readGuruLayout(page), 600);

    await page.getByTestId("storage-reclaim-dismiss").click();
    await expect(storageNote).toHaveCount(0);
    expectDockTouchesMain(await readGuruLayout(page), 600);

    await context.setOffline(false);
    await expect(banner).toHaveCount(0);

    await context.setOffline(true);
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Offline");
    await context.setOffline(false);
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Connection restored.");
    expectDockTouchesMain(await readGuruLayout(page), 600);

    await banner.getByRole("button", { name: "Dismiss" }).click();
    await expect(banner).toHaveCount(0);
    expectDockTouchesMain(await readGuruLayout(page), 600);
  });

  test("keeps the unguided sidebar and dock reachable when a storage strip is visible", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem("wingman-ui-mode-v1", "unguided");
      localStorage.setItem(
        "wingman-retired-storage-reclaim-v1",
        JSON.stringify({ bytes: 4096, webhookBytes: 0 }),
      );
    });

    for (const [width, height] of [
      [1280, 800],
      [981, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE}${DISCOVERY}`, { waitUntil: "networkidle" });

      await expect(page.getByTestId("storage-reclaim-note")).toBeVisible();
      const sidebar = page.locator(".wingman-sidebar").first();
      await expect(sidebar).toBeVisible();

      const metrics = await sidebar.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
        const controls = [...element.querySelectorAll<HTMLElement>("a[href], button")].filter(
          (control) => {
            const rect = control.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          },
        );
        const lastControl = controls[controls.length - 1];
        const lastRect = lastControl?.getBoundingClientRect();
        const sidebarRect = element.getBoundingClientRect();
        const shellRect = element.parentElement?.getBoundingClientRect();
        return {
          sidebarTop: Math.round(sidebarRect.top),
          sidebarBottom: Math.round(sidebarRect.bottom),
          shellBottom: Math.round(shellRect?.bottom ?? 0),
          lastControlTop: Math.round(lastRect?.top ?? 0),
          lastControlBottom: Math.round(lastRect?.bottom ?? 0),
        };
      });

      expect(metrics.sidebarTop).toBeGreaterThan(0);
      expect(metrics.sidebarBottom).toBeLessThanOrEqual(height + 1);
      expect(metrics.shellBottom).toBeLessThanOrEqual(height + 1);
      expect(metrics.lastControlTop).toBeGreaterThanOrEqual(metrics.sidebarTop);
      expect(metrics.lastControlBottom).toBeLessThanOrEqual(metrics.sidebarBottom + 1);

      if (width <= 1100) {
        const layout = await readGuruLayout(page);
        expectDockTouchesMain(layout, height);
        expect(layout.overflowX).toBeLessThanOrEqual(0);
      }
    }
  });
});
