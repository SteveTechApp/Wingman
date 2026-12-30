/**
 * Guided Discovery focus regression.
 *
 * Seeds a fully captured room with the primary display and picture-quality
 * rows open, then drives the focus lifecycle by keyboard in a real browser:
 *   Next     -> the next guided heading; Previous -> the heading it came from
 *   Keep     -> the option that opened the review
 *   Apply    -> the next heading after the opener is replaced
 *   Next     -> the completion summary; Back to last question -> the last heading
 *   Apply on the final open row -> the completion summary
 *
 * The run uses the Playwright config's base URL. With PLAYWRIGHT_BASE_URL
 * unset, Playwright starts the dev pair itself: the API on 8787 (reused
 * outside CI when already running) and a fresh Vite on 4310. Override the
 * ports with WINGMAN_E2E_UI_PORT (or WINGMAN_UI_PORT) and
 * WINGMAN_E2E_API_PORT, or set PLAYWRIGHT_BASE_URL to target an
 * already-running UI without starting either server.
 * Run: npm run test:e2e:guided-focus
 */
import { expect, test, type Page } from "@playwright/test";

const SNAPSHOT_KEY = "wingman-discovery-snapshot-v3";
const UI_MODE_KEY = "wingman-ui-mode-v1";

const primaryHeading = "What will people look at?";
const displaysHeading = "How many separate pictures must the screens show?";
const signalHeading = "What picture quality does the room need?";

async function seedOpenQuestions(page: Page, openQuestions: string[], answerOverrides: Record<string, string> = {}) {
  await page.goto("/wingman");
  await page.evaluate(async ({ snapshotKey, uiModeKey, openQuestions, answerOverrides }) => {
    const { resolveDiscovery } = await import(
      "/src/wingman2/pages/discovery/discoveryQuestionResolver.ts"
    );
    const answers: Record<string, string> = {
      "physical-source-inputs": JSON.stringify([
        { id: "source-1", name: "Fixed room PC", type: "room-pc-uc-source", position: "room-rack", connector: "hdmi" },
      ]),
      ...answerOverrides,
    };
    // Answer every question the room walk reveals. Follow-ups appear only
    // after an earlier answer, so repeat until the visible set stops growing.
    let added = true;
    while (added) {
      added = false;
      for (const question of resolveDiscovery(answers, { application: String(answers.opportunity ?? "") }).questions) {
        if (question.id === "source-device-workflows" || answers[question.id]) continue;
        const value = question.options[0]?.value;
        if (!value) continue;
        answers[question.id] = value;
        added = true;
      }
    }
    const questions = resolveDiscovery(answers, { application: String(answers.opportunity ?? "") }).questions;
    const unresolved = questions.filter(
      (question) => question.id !== "source-device-workflows" && !answers[question.id],
    );
    if (unresolved.length > 0) {
      throw new Error(`Could not seed Discovery questions: ${unresolved.map((question) => question.id).join(", ")}`);
    }
    for (const id of openQuestions) {
      if (!questions.some((question) => question.id === id)) throw new Error(`Discovery question not visible: ${id}`);
    }
    // Focused review starts at the first row still marked "to be confirmed";
    // every other row is settled so the requested questions are the open walk.
    const confirmed = Object.fromEntries(questions.map((question) => [question.id, !openQuestions.includes(question.id)]));
    const savedAt = new Date().toISOString();
    localStorage.clear();
    localStorage.setItem(uiModeKey, "guided");
    localStorage.setItem(snapshotKey, JSON.stringify({
      activeStepIndex: 0,
      state: { answers, confirmed, notes: {}, appliedDefaults: {}, confidence: {} },
      brief: { savedAt, capturedPercent: 100, reviewPosition: 0 },
      savedAt,
    }));
  }, { snapshotKey: SNAPSHOT_KEY, uiModeKey: UI_MODE_KEY, openQuestions, answerOverrides });
  await page.goto("/wingman/discovery?interview=1&review=open");
}

test("guided focus follows keyboard Next, Back, Keep, Apply, and the summary", async ({ page }) => {
  await seedOpenQuestions(page, ["primary-display", "signal-standard"]);

  const primary = page.locator('[data-guided-question-id="primary-display"]');
  const signal = page.locator('[data-guided-question-id="signal-standard"]');
  const next = page.getByRole("button", { name: "Next question", exact: true });
  const previous = page.getByRole("button", { name: "Back", exact: true });
  await expect(primary.getByRole("heading", { name: primaryHeading })).toBeFocused();

  await next.press("Enter");
  await expect(signal.getByRole("heading", { name: signalHeading })).toBeFocused();
  await previous.press("Enter");
  await expect(primary.getByRole("heading", { name: primaryHeading })).toBeFocused();

  const current = primary.locator('[data-guided-answer-value="single-large-flat-panel"]');
  await expect(current).toHaveAttribute("aria-pressed", "true");
  const changed = primary.locator('[data-guided-answer-value="three-large-flat-panels"]');
  const primaryDisclosure = primary.locator('details:has([data-guided-answer-value="three-large-flat-panels"])');
  if ((await primaryDisclosure.count()) > 0 && (await primaryDisclosure.getAttribute("open")) === null) {
    await primaryDisclosure.locator("summary").click();
  }

  await changed.press("Enter");
  const review = page.getByRole("alert", { name: "This change affects earlier answers" });
  const keep = review.getByRole("button", { name: "Keep current answers" });
  const apply = review.getByRole("button", { name: "Apply change" });
  await expect(keep).toBeFocused();

  await keep.press("Enter");
  await expect(review).toHaveCount(0);
  await expect(changed).toBeFocused();
  await expect(current).toHaveAttribute("aria-pressed", "true");

  await changed.press("Enter");
  await expect(keep).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(apply).toBeFocused();
  await apply.press("Enter");
  await expect(review).toHaveCount(0);
  // Apply advances the walk, replacing the option that opened the review.
  await expect(changed).toHaveCount(0);

  const displays = page.locator('[data-guided-question-id="displays"]');
  await expect(displays.getByRole("heading", { name: displaysHeading })).toBeFocused();
  await next.press("Enter");
  await expect(signal.getByRole("heading", { name: signalHeading })).toBeFocused();

  // The change reopens the affected follow-ups, so Next walks those before the
  // completion summary.
  const summaryHeading = page.getByRole("heading", { name: "Check your answers" });
  const currentQuestion = page.locator("[data-guided-question-id]");
  let lastQuestionId = "";
  for (let step = 0; step < 12; step += 1) {
    await expect(currentQuestion.locator("h2")).toBeFocused();
    lastQuestionId = await currentQuestion.getAttribute("data-guided-question-id") ?? "";
    await next.press("Enter");
    // Next advances in a React effect. Wait for the outgoing card to leave
    // before reading the new question or deciding we reached the summary.
    await expect(page.locator(`[data-guided-question-id="${lastQuestionId}"]`)).toHaveCount(0);
    if (await summaryHeading.count()) break;
  }
  await expect(summaryHeading).toBeFocused();
  expect(lastQuestionId).not.toBe("");

  await page.getByRole("button", { name: "Back to last question" }).press("Enter");
  await expect(page.locator(`[data-guided-question-id="${lastQuestionId}"]`).locator("h2")).toBeFocused();
});

test("guided review shortcuts return to the carried room facts and review checks", async ({ page }) => {
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await seedOpenQuestions(page, []);

    const card = page.locator("[data-guided-question-id]");
    await expect(card.locator("h2")).toBeFocused();
    const shortcuts = page.getByRole("group", { name: "Review panel shortcuts" });
    await expect(shortcuts).toBeVisible();
    await expect(shortcuts).toBeInViewport();
    await expect(shortcuts).toContainText("Carried room:");
    await expect(shortcuts).toContainText(/Review checks: (none open|\d+ open items?)\./);

    const facts = page.getByRole("region", { name: "Carried from the room decision" });
    const checks = page.getByRole("region", { name: "Review and validation" });
    await shortcuts.getByRole("button", { name: "Carried room facts" }).click();
    await expect(facts).toBeFocused();
    await expect(facts).toBeInViewport();

    await shortcuts.getByRole("button", { name: "Review checks" }).click();
    await expect(checks).toBeFocused();
    await expect(checks).toBeInViewport();

    await page.getByRole("button", { name: "Back to current question" }).click();
    await expect(card.locator("h2")).toBeFocused();
    await expect(card).toBeInViewport();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${viewport.width}px page overflow`).toBeLessThanOrEqual(1);

    await seedOpenQuestions(page, ["signal-standard"]);
    const focusedShortcuts = page.locator('[data-guided-question-id="signal-standard"]')
      .getByRole("group", { name: "Review panel shortcuts" });
    await expect(focusedShortcuts).toBeInViewport();
    await focusedShortcuts.getByRole("button", { name: "Review checks" }).click();
    await expect(checks).toBeFocused();
  }
});

test("guided Apply on the final open row lands focus on the completion summary", async ({ page }) => {
  const siteSurveyHeading = "Who will check the room and site details?";
  await seedOpenQuestions(page, ["site-survey"]);

  const siteSurvey = page.locator('[data-guided-question-id="site-survey"]');
  await expect(siteSurvey.getByRole("heading", { name: siteSurveyHeading })).toBeFocused();
  const current = siteSurvey.locator('[data-guided-answer-value="site-details-recorded"]');
  await expect(current).toHaveAttribute("aria-pressed", "true");
  const changed = siteSurvey.locator('[data-guided-answer-value="site-visit-needed"]');

  await changed.press("Enter");
  const review = page.getByRole("alert", { name: "This change affects earlier answers" });
  const keep = review.getByRole("button", { name: "Keep current answers" });
  const apply = review.getByRole("button", { name: "Apply change" });
  await expect(keep).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(apply).toBeFocused();
  await apply.press("Enter");
  await expect(review).toHaveCount(0);
  await expect(siteSurvey).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Check your answers" })).toBeFocused();
});
