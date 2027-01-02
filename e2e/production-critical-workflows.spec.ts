import { expect, test, type Page } from "@playwright/test";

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

async function resetAt(page: Page, path: string) {
  await page.goto(`${BASE}${path}`);
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload({ waitUntil: "networkidle" });
}

async function completeDiscovery(page: Page) {
  await resetAt(page, "/discovery");
  await page.getByRole("button", { name: "Answer room questions" }).click();
  const questions = page.getByTestId("discovery-essential-capture");
  const heading = questions.locator("h2[data-discovery-question-id]");
  await expect(heading).toBeVisible();
  for (let turn = 0; turn < 24; turn += 1) {
    const id = await heading.getAttribute("data-discovery-question-id");
    const value = discoveryAnswers[id ?? ""];
    if (value) await questions.locator('[data-answer-value="' + value + '"]').click();
    const next = questions.getByTestId("discovery-simple-next");
    if (!(await next.isVisible())) break;
    await next.click();
  }
  await questions.getByRole("button", { name: "Check your answers", exact: true }).click();
  await expect(questions.getByRole("heading", { name: "Check your answers" })).toBeVisible();
  await questions.getByRole("button", { name: "See recommended products" }).click();
  await page.waitForURL("**/wingman/recommendations");
}

test.describe("Windows production-critical workflows", () => {
  test.beforeEach(async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: "networkidle" });
    expect(errors).toEqual([]);
  });

  test("Dashboard exposes the primary workflow navigation", async ({ page }) => {
    await expect(page.getByRole("main", { name: "Wingman guided home" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Good (morning|afternoon|evening)/i);
    await expect(page.getByRole("heading", { level: 2, name: "How do you want to begin?" })).toBeVisible();
    for (const destination of ["discovery", "compare", "product-finder"]) {
      await expect(page.locator(`a[href*="/${destination}"]`).first()).toBeVisible();
    }
  });

  test("Focused Home opens navigation over the landing page", async ({ page }) => {
    const home = page.getByRole("main", { name: "Wingman guided home" });
    const heading = home.getByRole("heading", { level: 1 });
    const toggle = page.getByRole("button", { name: /^(?:Open|Close) Wingman navigation$/ });
    const navigation = page.getByRole("navigation", { name: "Wingman navigation" });
    const homeLink = navigation.getByRole("link", { name: /^Home:/ });
    const homeUrl = page.url();

    await expect(heading).toBeVisible();
    await expect(navigation).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(navigation).toBeVisible();
    await expect(page).toHaveURL(homeUrl);

    const menuBounds = await page.locator(".wingman-guided-menu").boundingBox();
    const toggleBounds = await toggle.boundingBox();
    if (!menuBounds || !toggleBounds) throw new Error("The navigation panel and its toggle must have visible bounds.");
    const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    expect(menuBounds.y).toBeGreaterThanOrEqual(toggleBounds.y + toggleBounds.height);
    expect(menuBounds.x).toBeGreaterThanOrEqual(0);
    expect(menuBounds.x + menuBounds.width).toBeLessThanOrEqual(viewport.width);
    expect(menuBounds.y + menuBounds.height).toBeLessThanOrEqual(viewport.height);

    await homeLink.focus();
    await page.keyboard.press("Escape");
    await expect(navigation).toBeHidden();
    await expect(toggle).toBeFocused();

    await toggle.click();
    // A real click checks that the landing page receives input around the panel.
    await heading.click({ position: { x: 2, y: 2 } });
    await expect(navigation).toBeHidden();
    await expect(page).toHaveURL(homeUrl);

    await toggle.click();
    await homeLink.click();
    await expect(navigation).toBeHidden();
    await expect(page).toHaveURL(homeUrl);
  });

  test("Simplified Home opens Guru from the quick-start grid", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1050 });
    await page.addInitScript(() => {
      localStorage.setItem("wingman-ui-mode-v1", "guided");
      localStorage.setItem("wingman-project-store-v1", JSON.stringify({ projects: [], activeProjectId: null }));
    });
    await page.goto(BASE);

    const launcher = page.getByRole("region", { name: "Quick start" }).getByRole("button", { name: "Ask Guru" });
    const drawer = page.locator("[data-wingman-guru-drawer]");
    await expect(launcher).toBeInViewport();
    await expect(page.locator("[data-wingman-guru-launcher]")).toHaveCount(1);
    await expect.poll(() => page.locator(".wingman-workspace").evaluate(
      (workspace) => Math.abs(workspace.getBoundingClientRect().bottom - window.innerHeight),
    )).toBeLessThanOrEqual(2);
    await launcher.press("Enter");
    await expect(drawer).toHaveAttribute("data-open", "true");
    await drawer.getByRole("button", { name: "Close Guru assistant" }).click();
    await expect(launcher).toBeFocused();

    await page.setViewportSize({ width: 390, height: 844 });
    await launcher.click({ position: { x: 30, y: 30 } });
    await expect(drawer).toHaveAttribute("data-open", "true");
    await expect(drawer.locator("#wingman-guru-question")).toBeFocused();
    await drawer.getByRole("button", { name: "Close Guru assistant" }).click();
    await expect(launcher).toBeFocused();
    await expect(launcher).toBeInViewport();

    await page.goto(`${BASE}/discovery`);
    await expect(page.getByRole("button", { name: /^Open Guru technical assistant/ })).toBeVisible();
  });

  test("Product Finder reveals extender matches and applies cable requirements", async ({ page }) => {
    await resetAt(page, "/product-finder");
    const finder = page.getByTestId("product-finder-wizard");

    await finder.getByRole("button", { name: /^Extend a signal/ }).press("Enter");
    await expect(finder.getByRole("heading", { name: "What needs to reach the other end?" })).toBeFocused();
    await finder.getByRole("button", { name: /^HDMI video only/ }).click();
    await expect(finder.getByRole("heading", { name: "How far does the cable need to run?" })).toBeVisible();
    await finder.getByLabel("Cable length in metres (optional)").fill("50");
    await finder.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(finder.getByRole("heading", { name: "Check the extender requirements" })).toBeVisible();
    await finder.getByRole("combobox", { name: /What cable or network will carry the signal/ }).selectOption({ label: "Cat6" });
    await finder.getByRole("button", { name: "See extender matches" }).click();

    const lead = finder.getByTestId("product-finder-lead");
    await expect(lead).toBeVisible();
    await expect(lead).toContainText("EX-35-8K");
    await expect(finder.getByRole("heading", { name: "Product matches", exact: true })).toBeVisible();
    await expect(finder.getByRole("heading", { name: "Other product matches" })).toBeVisible();
    await expect(finder.getByRole("link", { name: /product details/i }).nth(1)).toBeVisible();
    await expect(finder.getByRole("button", { name: "Show product matches" })).toHaveCount(0);

    await finder.getByText("Refine matches", { exact: true }).click();
    const cable = finder.getByRole("combobox", { name: /What cable or network will carry the signal/ });
    await expect(cable).toHaveValue("cat6");
    await cable.selectOption({ label: "Cat5e" });
    await expect(cable).toHaveValue("cat5e");
    await expect(lead).toContainText("EX-70-H2C");
    await cable.selectOption({ label: "Cat6" });
    await expect(cable).toHaveValue("cat6");
    await expect(lead).toContainText("EX-35-8K");
  });

  test("Product Finder goes straight to the match when no refinements are available", async ({ page }) => {
    const cameraSku = "CAM-210-NDI-PTZ";
    // A single governed camera isolates the empty-refinement state from catalogue growth.
    await page.route("**/product-intelligence-summary.json", async (route) => {
      const response = await route.fetch();
      const { products } = await response.json() as { products: { sku: string }[] };
      await route.fulfill({ json: { products: products.filter(({ sku }) => sku === cameraSku) } });
    });
    await page.route(/\/api\/product-intelligence\?/, (route) => route.fulfill({ json: { records: [] } }));
    await resetAt(page, "/product-finder");
    const finder = page.getByTestId("product-finder-wizard");

    await finder.getByRole("button", { name: /^Camera systems/ }).click();
    await finder.getByRole("button", { name: /^IP \/ NDI stream/ }).click();
    await finder.getByRole("button", { name: /^Remote pan, tilt and zoom/ }).click();

    await expect(finder.getByRole("heading", { name: "Product matches", exact: true })).toBeVisible();
    await expect(finder.getByTestId("product-finder-lead")).toContainText(cameraSku);
    await expect(finder.getByText("Refine matches", { exact: true })).toHaveCount(0);
    await expect(finder.getByRole("heading", { name: "Any additional requirements?" })).toHaveCount(0);
    await expect(finder.getByRole("button", { name: "Show product matches" })).toHaveCount(0);
  });

  test("Product Finder lets reps complete and validate mixed matrix counts", async ({ page }) => {
    await resetAt(page, "/product-finder");
    const finder = page.getByTestId("product-finder-wizard");

    await finder.getByRole("button", { name: /^Matrix switching/ }).click();
    await finder.getByRole("spinbutton", { name: "Sources" }).fill("4");
    await finder.getByRole("spinbutton", { name: "Independently routed displays" }).fill("4");
    const continueButton = finder.getByRole("button", { name: "Continue", exact: true });
    await continueButton.click();
    await finder.getByRole("button", { name: /^A mix of HDMI and HDBaseT/ }).click();

    const directDisplays = finder.getByRole("spinbutton", { name: "Displays wired directly by HDMI" });
    await expect(directDisplays).toBeVisible();
    await directDisplays.fill("4");
    await expect(continueButton).toBeDisabled();
    await directDisplays.fill("1");
    await expect(continueButton).toBeEnabled();
    await continueButton.click();
    const show = finder.getByRole("button", { name: "See matches", exact: true });
    const matches = finder.getByTestId("product-finder-lead");
    await expect(show.or(matches)).toBeVisible();
    if (await show.isVisible()) await show.click();
    await expect(matches).toContainText("MX-0404-KIT");
    await expect(page.getByRole("main")).toHaveCount(1);
    await page.getByRole("link", { name: "Continue in Expert view" }).click();
    const review = page.getByRole("region", { name: "Product Finder review" });
    await expect(review).toContainText("3 HDBaseT + 1 HDMI");
    await expect(review).toContainText("MX-0404-KIT");
    await expect(page.getByRole("main")).toHaveCount(1);
    await review.getByRole("button", { name: "Save search with room" }).click();
    await expect(review).toContainText("Saved for review");
    await page.goBack();
    await expect(matches).toContainText("MX-0404-KIT");
    await page.getByRole("link", { name: "Open Expert view" }).click();
    await expect(review).toContainText("MX-0404-KIT");
  });

  test("Discovery turns customer answers into a recommendation handoff", async ({ page }) => {
    await completeDiscovery(page);
    await expect(page.locator('[data-wingman-page-key="recommendations"]')).toBeVisible();
    await expect(page.getByText(/Meeting room \/ boardroom/i).first()).toBeVisible();
  });

  test("Recommendations give a next step when the room needs more evidence", async ({ page }) => {
    await completeDiscovery(page);
    await page.getByRole("tab", { name: /Build/ }).click();
    await expect(page.getByRole("heading", { name: "Confirm room details first" })).toBeVisible();
    await page.getByRole("button", { name: "Review open questions" }).click();
    await expect(page.getByRole("tab", { name: /Resolve/, selected: true })).toBeVisible();
    await expect(page.getByText("Move the design forward", { exact: true })).toBeVisible();
  });

  test("Idle Compare leaves deferred product detail unloaded", async ({ page }) => {
    const detailRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/product-intelligence-details/")) detailRequests.push(request.url());
    });
    await resetAt(page, "/compare");
    await expect(page.getByRole("combobox", { name: /^Manufacturer$/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Compare", exact: true })).toBeVisible();
    expect(detailRequests).toEqual([]);
  });

  test("Compare resolves a known competitor to a governed WyreStorm match", async ({ page }) => {
    await resetAt(page, "/compare");
    await page.getByRole("combobox", { name: /^Manufacturer$/i }).fill("Crestron");
    await page.getByRole("combobox", { name: /^Competitor SKU$/i }).fill("DM-NVX-350");
    const result = page.getByRole("heading", { name: "Comparison result" });
    if (!(await result.isVisible().catch(() => false))) {
      await page.getByRole("button", { name: "Compare", exact: true }).click();
    }
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[aria-label="Competitor product card"]')).toContainText("DM-NVX-350");
    await expect(page.locator('[aria-label="WyreStorm product card"]')).toContainText(/NHD-|NetworkHD|WyreStorm/i);
    await expect(page.getByText("Product data not loaded")).toHaveCount(0);
  });

  test("Battle Cards filter and expand a populated competitor record", async ({ page }) => {
    await resetAt(page, "/battle-cards");
    await expect(page.getByText(/competitor products across \d+ brands/i)).toBeVisible();
    await page.getByLabel("Search competitors").fill("Crestron");
    const crestron = page.locator(".wm-bc-brand-group").filter({ has: page.locator(".wm-bc-brand-header", { hasText: "Crestron" }) });
    await expect(crestron).toHaveCount(1);
    await crestron.locator(".wm-bc-brand-header").click();
    await crestron.locator(".wm-bc-card-header").first().click();
    await expect(crestron.locator(".wm-bc-card").first()).toContainText(/WyreStorm|equivalent/i);
  });

  test("Templates open a populated design with a quantified equipment schedule", async ({ page }) => {
    await resetAt(page, "/templates");
    await expect(page.getByRole("heading", { name: /^\d+ templates$/ })).toBeVisible();
    await expect(page.locator(".wm-template-library-card").first()).toBeVisible();
    await page.getByRole("button", { name: "Review design", exact: true }).first().click();
    await expect(page.locator('[data-wingman-template-detail-page="true"]')).toBeVisible();
    await page.getByLabel("Room design step").selectOption({ label: "2. Equipment and services" });
    const panel = page.getByRole("tabpanel", { name: "Room design" });
    await expect(panel).toContainText("Design sections");
    await expect(panel).toContainText(/Optional|Items to confirm/i);
    await expect(page.locator('input[aria-label^="Quantity for "]').first()).toHaveValue(/[1-9]/);
  });

  test("Proposal review preserves a populated template BOM and assumptions", async ({ page }) => {
    await resetAt(page, "/templates");
    await page.getByRole("button", { name: "Review design", exact: true }).first().click();
    await page.getByRole("tab", { name: "Proposal", exact: true }).click();
    const proposal = page.getByRole("tabpanel");
    await expect(proposal).toContainText(/proposal/i);
    await expect(proposal).toContainText(/assumption|risk/i);
    await expect(proposal).toContainText(/qty|quantity|equipment|BOM/i);
  });

  test("Product Call Cards load governed product detail after SKU search", async ({ page }) => {
    await resetAt(page, "/product-call-cards");
    await page.getByLabel("Search products").fill("NHD-500-TX");
    const card = page.locator(".wm-pcc-selection-mode button, .wm-pcc-selection-mode a").filter({ hasText: "NHD-500-TX" }).first();
    await expect(card).toBeVisible();
    await card.click();
    await expect(page.getByRole("heading", { level: 1, name: "NHD-500-TX" })).toBeVisible();
    await expect(page.locator("main.wm-pcc-product-mode")).toContainText(/Overview|Key facts|Technical/i);
    await expect(page.locator("main.wm-pcc-product-mode")).toContainText(/HDMI|NetworkHD|4K/i);
  });
});
