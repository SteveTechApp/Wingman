/**
 * Guided Discovery focus regression.
 *
 * Seeds a fully captured room with the primary display and picture-quality
 * rows open, then drives the focus lifecycle by keyboard in a real browser:
 *   Next     -> the next guided heading; Previous -> the heading it came from
 *   Keep     -> the option that opened the review
 *   Apply    -> the next heading after the opener is replaced
 *   Next     -> the completion summary; Back to questions -> the last heading
 *   Apply on the final open row -> the completion summary
 *
 * The run uses the Playwright config's base URL. With PLAYWRIGHT_BASE_URL
 * unset, Playwright starts the dev pair itself: the API on 8787 (reused
 * outside CI when already running) and a fresh Vite on 4310. Override the
 * ports with WINGMAN_E2E_UI_PORT (or WINGMAN_UI_PORT) and
 * WINGMAN_E2E_API_PORT, or set PLAYWRIGHT_BASE_URL to target an
 * already-running UI without starting either server.
 * Run: npx playwright test e2e/discovery-guided-focus.spec.ts
 */
import { expect, test, type Page } from "@playwright/test";

const SNAPSHOT_KEY = "wingman-discovery-snapshot-v3";
const UI_MODE_KEY = "wingman-ui-mode-v1";

const primaryHeading = "What is the primary display arrangement?";
const displaysHeading = "How many video feeds must the distribution system deliver?";
const signalHeading = "Which video formats and compatibility constraints must the system support?";

async function seedOpenQuestions(page: Page, openQuestions: string[], answerOverrides: Record<string, string> = {}) {
  await page.goto("/wingman");
  await page.evaluate(async ({ snapshotKey, uiModeKey, openQuestions, answerOverrides }) => {
    const { getVisibleDiscoveryQuestions } = await import(
      "/src/wingman2/pages/discovery/discoveryQuestions.ts"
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
      for (const question of getVisibleDiscoveryQuestions(String(answers.opportunity ?? ""), answers)) {
        if (question.id === "source-device-workflows" || answers[question.id]) continue;
        const value = question.options[0]?.value;
        if (!value) continue;
        answers[question.id] = value;
        added = true;
      }
    }
    const questions = getVisibleDiscoveryQuestions(String(answers.opportunity ?? ""), answers);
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
  const previous = page.getByRole("button", { name: "Previous question", exact: true });
  await expect(primary.getByRole("heading", { name: primaryHeading })).toBeFocused();

  await next.press("Enter");
  await expect(signal.getByRole("heading", { name: signalHeading })).toBeFocused();
  await previous.press("Enter");
  await expect(primary.getByRole("heading", { name: primaryHeading })).toBeFocused();

  const current = primary.locator('[data-guided-answer-value="single-large-flat-panel"]');
  await expect(current).toHaveAttribute("aria-pressed", "true");
  const changed = primary.locator('[data-guided-answer-value="three-large-flat-panels"]');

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
  await next.press("Enter");
  await expect(page.getByRole("heading", { name: "Interview complete" })).toBeFocused();

  await page.getByRole("button", { name: "Back to questions" }).press("Enter");
  await expect(signal.getByRole("heading", { name: signalHeading })).toBeFocused();
});

test("guided Apply on the final open row lands focus on the completion summary", async ({ page }) => {
  await seedOpenQuestions(page, ["displays"], { "display-count-exact": "1" });

  const displays = page.locator('[data-guided-question-id="displays"]');
  await expect(displays.getByRole("heading", { name: displaysHeading })).toBeFocused();
  const current = displays.locator('[data-guided-answer-value="one-display"]');
  await expect(current).toHaveAttribute("aria-pressed", "true");
  const changed = displays.locator('[data-guided-answer-value="nine-plus-displays"]');

  await changed.press("Enter");
  const review = page.getByRole("alert", { name: "This change affects earlier answers" });
  const keep = review.getByRole("button", { name: "Keep current answers" });
  const apply = review.getByRole("button", { name: "Apply change" });
  await expect(keep).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(apply).toBeFocused();
  await apply.press("Enter");
  await expect(review).toHaveCount(0);
  await expect(displays).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Interview complete" })).toBeFocused();
});
