/**
 * Discovery room-size focus and carried-fact layout checks.
 *
 * Uses the real UI in a throwaway browser context at two widths:
 *   1366×900 (two-column cards and options)
 *   390×844  (one-column cards and options)
 *
 * Checked after **Change room size** in Simplified, Expert's People and spaces
 * and the full room builder: focus lands on the scale heading or selected
 * room-size option, that control is in view, no horizontal overflow, and the
 * option cards stay inside the viewport. Guided has no Change room size button
 * itself: the Guided test follows Back to room questions to Simplified, checks
 * the scale question there, then checks that the Guided question heading is
 * focused and in view when the walk resumes.
 * Checked on the Guided completion summary and Recommendations: the shared
 * **Carried from the room decision** panel shows all four facts in the right
 * column count with no clipped values or page overflow.
 * The seeded Guided inferred-scale checks confirm a completed room opens in
 * review after the page infers the hidden scale row, capture keeps that row
 * out of its progress and open-question counts, and focused review counts
 * only the rows it shows.
 * The builder reload from the plain `/wingman/discovery` URL checks that the
 * **Review room brief** stage and the open **Change room size** row survive
 * without the `expert` parameter.
 *
 * Run: npx playwright test e2e/discovery-room-size-facts.spec.ts --project=chromium
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "1366×900", width: 1366, height: 900, columns: 2 },
  { name: "390×844", width: 390, height: 844, columns: 1 },
] as const;

type Viewport = (typeof VIEWPORTS)[number];

const SPORTS_COVERAGE = /This room covers one viewing area/;
const SPORTS_SCALE_HEADING = "Which areas of the bar or venue need AV?";
const SCHOOL_HALL_COVERAGE = /This room covers one large room/;
const SCHOOL_HALL_SCALE_HEADING = "How much space will the AV cover?";
const CAMPUS_COVERAGE = /This room covers coverage across floors or buildings/;
const SNAPSHOT_KEY = "wingman-discovery-snapshot-v3";
const UI_MODE_KEY = "wingman-ui-mode-v1";

type GuidedSeed = { questionCount: number; targetId: string | null; shownCount: number };

/** Load a fresh Discovery state at the given path. */
async function openFresh(page: Page, path: string) {
  await page.goto("/wingman");
  await page.evaluate(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await page.goto(path);
}

/** Start the school-hall room from the Simplified template entry. */
async function startSimplifiedSchoolHall(page: Page) {
  await page.getByTestId("discovery-start-template").click();
  await page.getByTestId("discovery-market-education").click();
  await page.getByTestId("discovery-environment-school-hall").click();
  await page.getByTestId("discovery-answer-room-questions").click();
}

/** Start the sports-bar room from the Guided interview entry. */
async function startGuidedSportsRoom(page: Page) {
  await page.getByTestId("discovery-browse-room-templates").click();
  await page.getByTestId("discovery-market-hospitality").click();
  await page.getByTestId("discovery-environment-sports").click();
  await page.getByTestId("discovery-answer-room-questions").click();
}

async function selectExpertRoomContext(survey: Locator, market: string, environment: string) {
  const context = survey.getByRole("group", { name: "Room context" });
  await context.getByRole("combobox", { name: "Market", exact: true }).selectOption(market);
  await context.getByRole("combobox", { name: "Room type", exact: true }).selectOption(environment);
}

async function expectNoPageOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(() => {
    const main = document.querySelector<HTMLElement>(".wingman-app-main");
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      main: main ? main.scrollWidth - main.clientWidth : 0,
    };
  });
  expect(overflow.page, `${label} must not overflow horizontally`).toBeLessThanOrEqual(1);
  expect(overflow.main, `${label} must not overflow its scroll area`).toBeLessThanOrEqual(1);
}

/** Group boxes into rows by their top edge, allowing for the 1px hover shift. */
function rowsByTop(items: Array<{ top: number }>): number[][] {
  const rows: number[][] = [];
  for (const { top } of items) {
    const row = rows.find((group) => Math.abs(group[0] - top) <= 2);
    if (row) row.push(top);
    else rows.push([top]);
  }
  return rows;
}

/** A focused control must also be fully inside the viewport. */
async function expectFocusedInView(control: Locator, label: string) {
  await expect(control, label).toBeVisible();
  await expect(control, label).toBeFocused();
  const controlInView = await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.top >= -1 &&
      rect.left >= -1 &&
      rect.bottom <= window.innerHeight + 1 &&
      rect.right <= window.innerWidth + 1
    );
  });
  expect(controlInView, `${label} must be fully in view`).toBe(true);
}

/**
 * Seed a guided hospitality/sports room. A "completed" seed answers every
 * question except the starting coverage and omits `scale`, so the page infers
 * the hidden scale row after the walk mounts. A "capture" seed stores the
 * inferred scale (`scale` equals `environment-inferred-scale`) and leaves only
 * the last visible question unanswered and unconfirmed, so the walk stays in
 * capture mode. Counts come from the resolved set and the shared capture
 * presentation helper, not from a hardcoded hidden-row count.
 */
async function seedGuidedInferredRoom(page: Page, variant: "completed" | "capture"): Promise<GuidedSeed> {
  await page.goto("/wingman");
  return page.evaluate(async ({ snapshotKey, uiModeKey, variant }) => {
    const { resolveCapturePresentationQuestions, resolveDiscovery } = await import(
      "/src/wingman2/pages/discovery/discoveryQuestionResolver.ts"
    );
    const { orderFocusedDiscoveryQuestions } = await import(
      "/src/wingman2/pages/discovery/discoveryQuestions.ts"
    );
    const answers: Record<string, string> = {
      market: "hospitality",
      environment: "sports",
      opportunity: "hospitality",
      scale: "single-venue-area",
      "environment-inferred-scale": "single-venue-area",
      "physical-source-inputs": JSON.stringify([
        { id: "source-1", name: "Fixed room PC", type: "room-pc-uc-source", position: "room-rack", connector: "hdmi" },
      ]),
    };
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
    let questions = resolveDiscovery(answers, { application: "hospitality" }).questions;
    const unresolved = questions.filter(
      (question) => question.id !== "source-device-workflows" && !answers[question.id],
    );
    if (unresolved.length > 0) {
      throw new Error(`Could not seed Guided questions: ${unresolved.map((question) => question.id).join(", ")}`);
    }
    if (!questions.some((question) => question.id === "scale")) {
      throw new Error("Expected the seeded sports room to resolve the scale question");
    }
    let targetId: string | null = null;
    let confirmed: Record<string, boolean> = {};
    if (variant === "capture") {
      const ordered = orderFocusedDiscoveryQuestions(questions);
      const candidates = ordered.filter((question) => question.id !== "scale" && question.id !== "source-device-workflows");
      targetId = candidates[candidates.length - 1]?.id ?? null;
      if (!targetId) throw new Error("Expected a visible question to leave open");
      delete answers[targetId];
      questions = resolveDiscovery(answers, { application: "hospitality" }).questions;
      if (!questions.some((question) => question.id === targetId)) {
        throw new Error(`Leaving ${targetId} unanswered changed the resolved question set`);
      }
      const unanswered = questions.filter(
        (question) => question.id !== "source-device-workflows" && question.id !== targetId && !answers[question.id],
      );
      if (unanswered.length > 0) {
        throw new Error(`Capture seed left other questions unanswered: ${unanswered.map((question) => question.id).join(", ")}`);
      }
      confirmed = Object.fromEntries(
        questions.map((question) => [question.id, question.id !== "scale" && question.id !== targetId]),
      );
    } else {
      // Let Guided infer the starting coverage after it mounts, so the check
      // exercises the post-mount transition into review.
      delete answers.scale;
      delete answers["environment-inferred-scale"];
    }
    const questionCount = questions.length;
    const shownCount = resolveCapturePresentationQuestions(questions, answers).length;
    const savedAt = new Date().toISOString();
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(uiModeKey, "guided");
    localStorage.setItem(snapshotKey, JSON.stringify({
      activeStepIndex: 0,
      state: { answers, confirmed, notes: {}, appliedDefaults: {}, confidence: {} },
      brief: { savedAt, capturedPercent: variant === "completed" ? 100 : 70, reviewPosition: 0 },
      savedAt,
    }));
    return { questionCount, targetId, shownCount };
  }, { snapshotKey: SNAPSHOT_KEY, uiModeKey: UI_MODE_KEY, variant });
}

/**
 * After Change room size: the focused control is fully in view, and the scale
 * options fit the question without clipping or page overflow.
 */
async function expectScaleFocusAndLayout(
  page: Page,
  focused: Locator,
  question: Locator,
  viewport: Viewport,
  focusedLabel = `${viewport.name}: scale heading`,
) {
  await expectFocusedInView(focused, focusedLabel);
  await expectNoPageOverflow(page, `${viewport.name}: scale question`);

  const reading = await question.evaluate((element) => {
    const visible = (item: Element) => item.getClientRects().length > 0;
    const options = [...element.querySelectorAll<HTMLElement>(".wm-room-wizard-option")]
      .filter(visible);
    const groups = [...element.querySelectorAll<HTMLElement>(".wm-room-wizard-options")]
      .filter(visible);
    return {
      containerFits: element.scrollWidth <= element.clientWidth + 1,
      groupFits: groups.every((group) => group.scrollWidth <= group.clientWidth + 1),
      options: options.map((option) => {
        const rect = option.getBoundingClientRect();
        return {
          top: Math.round(rect.top),
          left: rect.left,
          right: rect.right,
          width: rect.width,
          height: rect.height,
          fits: option.scrollWidth <= option.clientWidth + 1,
          text: (option.textContent ?? "").trim().slice(0, 40),
        };
      }),
    };
  });

  expect(reading.containerFits, `${viewport.name}: scale question must not overflow`).toBe(true);
  expect(reading.groupFits, `${viewport.name}: option grid must not overflow`).toBe(true);
  expect(reading.options.length, `${viewport.name}: scale option count`).toBeGreaterThanOrEqual(3);
  for (const option of reading.options) {
    const name = `${viewport.name}: option "${option.text}"`;
    expect(option.width, `${name} width`).toBeGreaterThan(80);
    expect(option.height, `${name} height`).toBeGreaterThan(32);
    expect(option.left, `${name} left edge`).toBeGreaterThanOrEqual(-1);
    expect(option.right, `${name} right edge`).toBeLessThanOrEqual(viewport.width + 1);
    expect(option.fits, `${name} must not clip its text`).toBe(true);
  }

  const optionRows = rowsByTop(reading.options);
  const widestRow = Math.max(...optionRows.map((row) => row.length));
  expect(
    widestRow,
    viewport.columns === 2
      ? `${viewport.name}: scale options pair in two columns`
      : `${viewport.name}: scale options stack in one column`,
  ).toBe(viewport.columns);
}

/** The shared carried-fact panel lays out all four facts at this width. */
async function expectCarriedFactCards(page: Page, viewport: Viewport) {
  const card = page.getByRole("region", { name: "Carried from the room decision" });
  await expect(card, `${viewport.name}: carried room facts`).toBeVisible();
  await expectNoPageOverflow(page, `${viewport.name}: carried room facts`);

  const reading = await card.evaluate((element) => {
    const list = element.querySelector("dl");
    if (!list) return null;
    const cardRect = element.getBoundingClientRect();
    const styles = window.getComputedStyle(list);
    return {
      columns: styles.gridTemplateColumns.trim().split(/\s+/).filter(Boolean).length,
      cardLeft: cardRect.left,
      cardRight: cardRect.right,
      cardFits: element.scrollWidth <= element.clientWidth + 1,
      listFits: list.scrollWidth <= list.clientWidth + 1,
      labels: [...list.querySelectorAll("dt")].map((item) => (item.textContent ?? "").trim()),
      items: [...list.children].map((item) => {
        const itemRect = item.getBoundingClientRect();
        const value = item.querySelector("dd");
        const valueRect = value?.getBoundingClientRect();
        return {
          top: Math.round(itemRect.top),
          left: itemRect.left,
          right: itemRect.right,
          width: itemRect.width,
          text: (value?.textContent ?? "").trim(),
          valueFits: value ? value.scrollWidth <= value.clientWidth + 1 : false,
          valueInside: valueRect
            ? valueRect.left >= itemRect.left - 1 && valueRect.right <= itemRect.right + 1
            : false,
        };
      }),
    };
  });

  expect(reading, `${viewport.name}: carried room facts list`).not.toBeNull();
  if (!reading) return;

  expect(reading.columns, `${viewport.name}: fact column count`).toBe(viewport.columns);
  expect(reading.cardFits, `${viewport.name}: carried facts panel must not overflow`).toBe(true);
  expect(reading.listFits, `${viewport.name}: fact list must not overflow`).toBe(true);
  expect(reading.cardLeft, `${viewport.name}: card left edge`).toBeGreaterThanOrEqual(-1);
  expect(reading.cardRight, `${viewport.name}: card right edge`).toBeLessThanOrEqual(viewport.width + 1);
  expect(reading.labels).toEqual(["Room type", "Band", "Direction", "Partition"]);
  expect(reading.items).toHaveLength(4);

  for (const item of reading.items) {
    expect(item.width, `${viewport.name}: fact width`).toBeGreaterThan(60);
    expect(item.text.length, `${viewport.name}: fact value must be printed`).toBeGreaterThan(0);
    expect(item.valueFits, `${viewport.name}: fact value "${item.text}" must not clip`).toBe(true);
    expect(item.valueInside, `${viewport.name}: fact value "${item.text}" stays inside its cell`).toBe(true);
    expect(item.left, `${viewport.name}: fact left edge`).toBeGreaterThanOrEqual(reading.cardLeft - 1);
    expect(item.right, `${viewport.name}: fact right edge`).toBeLessThanOrEqual(reading.cardRight + 1);
  }

  const factRows = rowsByTop(reading.items);
  expect(
    factRows.length,
    viewport.columns === 2
      ? `${viewport.name}: facts pair in two rows`
      : `${viewport.name}: facts stack in one column`,
  ).toBe(reading.items.length / viewport.columns);
  for (const row of factRows) {
    expect(row.length, `${viewport.name}: fact row size`).toBe(viewport.columns);
  }
}

test("Simplified keeps focus and layout after Change room size", async ({ page }) => {
  test.setTimeout(120_000);

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openFresh(page, "/wingman/discovery");
    await startSimplifiedSchoolHall(page);

    const capture = page.getByTestId("discovery-essential-capture");
    await expect(capture, `${viewport.name}: Simplified room questions`).toBeVisible();
    await expect(capture.getByText(SCHOOL_HALL_COVERAGE)).toBeVisible();
    await expect(page.getByTestId("discovery-brief-question-scale")).toHaveCount(0);

    await capture.getByRole("button", { name: "Change room size" }).click();
    const scale = page.getByTestId("discovery-brief-question-scale");
    await expect(scale, `${viewport.name}: scale question`).toBeVisible();
    await expect(
      capture.getByRole("button", { name: "Change room size" }),
      `${viewport.name}: inferred coverage notice is replaced`,
    ).toHaveCount(0);
    await expectScaleFocusAndLayout(
      page,
      scale.getByRole("heading", { name: SCHOOL_HALL_SCALE_HEADING }),
      scale,
      viewport,
    );
  }
});

test("Guided reaches Change room size with focus and layout intact", async ({ page }) => {
  test.setTimeout(120_000);

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openFresh(page, "/wingman/discovery?interview=1");
    await startGuidedSportsRoom(page);

    const guidedQuestion = page.locator('[data-guided-question-id="source-device-workflows"]');
    await expect(guidedQuestion, `${viewport.name}: Guided first question`).toBeVisible();
    await expect(page.getByText(/The room from your answers:/)).toContainText("One viewing area");
    await expect(page.locator('[data-guided-question-id="scale"]')).toHaveCount(0);

    await page.getByRole("button", { name: "Back to room questions" }).click();
    const capture = page.getByTestId("discovery-essential-capture");
    await expect(capture, `${viewport.name}: room questions from Guided`).toBeVisible();
    await expect(capture.getByText(SPORTS_COVERAGE)).toBeVisible();

    await capture.getByRole("button", { name: "Change room size" }).click();
    const scale = page.getByTestId("discovery-brief-question-scale");
    await expect(scale, `${viewport.name}: scale question`).toBeVisible();
    await expectScaleFocusAndLayout(
      page,
      scale.getByRole("heading", { name: SPORTS_SCALE_HEADING }),
      scale,
      viewport,
    );

    // The explicit coverage replaces the inferred one and Guided resumes.
    await scale.locator('[data-answer-value="multi-room"]').click();
    await expect(scale.locator('[data-answer-value="multi-room"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "See all room questions" }).click();
    await expect(guidedQuestion, `${viewport.name}: Guided walk resumes`).toBeVisible();
    await expectFocusedInView(
      guidedQuestion.getByRole("heading"),
      `${viewport.name}: Guided question heading`,
    );
    await expectNoPageOverflow(page, `${viewport.name}: Guided walk`);
    const saved = await page.evaluate(() => {
      const snapshot = JSON.parse(localStorage.getItem("wingman-discovery-snapshot-v3") ?? "{}");
      return {
        scale: snapshot.state?.answers?.scale,
        inferredScale: snapshot.state?.answers?.["environment-inferred-scale"] ?? null,
      };
    });
    expect(saved).toEqual({ scale: "multi-room", inferredScale: null });
  }
});

test("Expert People and spaces keeps focus and layout after Change room size", async ({ page }) => {
  test.setTimeout(120_000);

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openFresh(page, "/wingman/discovery?expert=1");

    const survey = page.getByTestId("discovery-expert-builder");
    await expect(survey, `${viewport.name}: Expert survey`).toBeVisible();
    await selectExpertRoomContext(survey, "corporate", "campus");
    const people = survey.getByRole("region", { name: "People and spaces" });
    await expect(people, `${viewport.name}: People and spaces`).toBeVisible();
    await expect(people.getByText(CAMPUS_COVERAGE)).toBeVisible();

    await people.getByRole("button", { name: "Change room size" }).click();
    const options = people.getByRole("group", { name: "Room size" });
    await expect(options, `${viewport.name}: Expert room-size options`).toBeVisible();
    await expect(
      people.getByRole("button", { name: "Change room size" }),
      `${viewport.name}: inferred coverage notice is replaced`,
    ).toHaveCount(0);
    const current = options.locator('[data-answer-value="building-wide"]');
    expect(
      await options.locator("button").first().getAttribute("data-answer-value"),
      `${viewport.name}: current choice is not the first option`,
    ).not.toBe("building-wide");
    await expect(current, `${viewport.name}: current Expert room size`).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expectScaleFocusAndLayout(
      page,
      current,
      people,
      viewport,
      `${viewport.name}: Expert room-size choice`,
    );
  }
});

test("Expert People and spaces fills missing coverage for an older mapped draft", async ({ page }) => {
  await page.goto("/wingman");
  await page.evaluate(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    window.localStorage.setItem("wingman-discovery-snapshot-v3", JSON.stringify({
      projectId: undefined,
      projectName: undefined,
      activeStepIndex: 0,
      savedAt: "2026-12-08T09:00:00Z",
      state: {
        answers: {
          market: "education", environment: "school-hall", opportunity: "classroom", "room-length": "24",
        },
        notes: {},
        clientName: "School",
      },
      brief: { capturedPercent: 5 },
    }));
  });
  await page.goto("/wingman/discovery?expert=1&resume=project");
  const survey = page.getByTestId("discovery-expert-builder");
  await expect(survey).toBeVisible();
  const people = survey.getByRole("region", { name: "People and spaces" });
  await expect(people.getByText(SCHOOL_HALL_COVERAGE)).toBeVisible();
  await people.getByRole("button", { name: "Change room size" }).click();
  await expect(
    people.getByRole("group", { name: "Room size" }).locator('[data-answer-value="single-large-room"]'),
  ).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => page.evaluate(() => {
    const snapshot = JSON.parse(localStorage.getItem("wingman-discovery-snapshot-v3") ?? "{}");
    return snapshot.state?.answers;
  })).toMatchObject({
    opportunity: "classroom",
    "room-length": "24",
    scale: "single-large-room",
    "environment-inferred-scale": "single-large-room",
  });
});

test("Room builder keeps focus and layout after Change room size", async ({ page }) => {
  test.setTimeout(120_000);

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openFresh(page, "/wingman/discovery?expert=1");

    const survey = page.getByTestId("discovery-expert-builder");
    await expect(survey, `${viewport.name}: Expert survey`).toBeVisible();
    await selectExpertRoomContext(survey, "hospitality", "sports");
    await expect(survey.getByText(SPORTS_COVERAGE)).toBeVisible();

    await survey.getByTestId("discovery-room-builder-toggle").click();
    const builder = page.getByTestId("discovery-room-wizard");
    await expect(builder, `${viewport.name}: full room builder`).toBeVisible();
    await builder.getByRole("button", { name: "Equipment and room positions" }).click();
    await builder.getByRole("button", { name: "Review room brief" }).click();
    await expect(builder).toHaveAttribute("data-room-wizard-stage", "review");
    await expect(builder.getByText(SPORTS_COVERAGE)).toBeVisible();

    await builder.getByRole("button", { name: "Change room size" }).click();
    await expect(builder).toHaveAttribute("data-room-wizard-stage", "questions");
    await expect(
      builder.getByRole("button", { name: "Change room size" }),
      `${viewport.name}: inferred coverage notice is left behind`,
    ).toHaveCount(0);
    await expectScaleFocusAndLayout(
      page,
      builder.getByRole("heading", { name: SPORTS_SCALE_HEADING }),
      builder.locator(".wm-room-wizard-layout > div").first(),
      viewport,
    );

    // A reload keeps the builder open on the scale row, with the same focus and layout.
    await page.reload();
    const reloaded = page.getByTestId("discovery-room-wizard");
    await expect(reloaded, `${viewport.name}: room builder after reload`).toBeVisible();
    await expect(reloaded).toHaveAttribute("data-room-wizard-stage", "questions");
    await expect(
      page.getByRole("alertdialog", { name: "Existing Discovery in progress" }),
      `${viewport.name}: no existing room dialog after reload`,
    ).toHaveCount(0);
    await expect(
      reloaded.getByRole("button", { name: "Change room size" }),
      `${viewport.name}: Change room size row stays open after reload`,
    ).toHaveCount(0);
    await expectScaleFocusAndLayout(
      page,
      reloaded.getByRole("heading", { name: SPORTS_SCALE_HEADING }),
      reloaded.locator(".wm-room-wizard-layout > div").first(),
      viewport,
    );
  }
});

test("Room builder reloads on Review room brief from the plain Discovery URL", async ({ page }) => {
  test.setTimeout(120_000);

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openFresh(page, "/wingman/discovery");
    await page.getByTestId("ui-mode-expert").click();

    const survey = page.getByTestId("discovery-expert-builder");
    await expect(survey, `${viewport.name}: Expert survey`).toBeVisible();
    await selectExpertRoomContext(survey, "hospitality", "sports");
    await expect(survey.getByText(SPORTS_COVERAGE)).toBeVisible();

    await survey.getByTestId("discovery-room-builder-toggle").click();
    const builder = page.getByTestId("discovery-room-wizard");
    await expect(builder, `${viewport.name}: full room builder`).toBeVisible();
    await builder.getByRole("button", { name: "Equipment and room positions" }).click();
    await builder.getByRole("button", { name: "Review room brief" }).click();
    await expect(builder, `${viewport.name}: Review room brief stage`).toHaveAttribute("data-room-wizard-stage", "review");
    await expect(builder.getByText(SPORTS_COVERAGE)).toBeVisible();
    await expect(page, `${viewport.name}: plain Discovery URL before reload`).toHaveURL(/\/wingman\/discovery$/);

    await page.reload();
    await expect(page, `${viewport.name}: plain Discovery URL after reload`).toHaveURL(/\/wingman\/discovery$/);
    const reloaded = page.getByTestId("discovery-room-wizard");
    await expect(reloaded, `${viewport.name}: room builder after reload`).toBeVisible();
    await expect(reloaded, `${viewport.name}: review stage after reload`).toHaveAttribute("data-room-wizard-stage", "review");
    await expect(
      reloaded.getByRole("heading", { name: "Review the custom room design" }),
      `${viewport.name}: review heading after reload`,
    ).toBeVisible();
    await expect(reloaded.getByText(SPORTS_COVERAGE)).toBeVisible();
    await expect(
      page.getByRole("alertdialog", { name: "Existing Discovery in progress" }),
      `${viewport.name}: no existing room dialog after reload`,
    ).toHaveCount(0);

    await reloaded.getByRole("button", { name: "Change room size" }).click();
    await expect(reloaded, `${viewport.name}: scale row before second reload`).toHaveAttribute("data-room-wizard-stage", "questions");
    await expect(reloaded.getByRole("button", { name: "Change room size" })).toHaveCount(0);
    await page.reload();
    const scaleReloaded = page.getByTestId("discovery-room-wizard");
    await expect(scaleReloaded, `${viewport.name}: room builder after scale reload`).toBeVisible();
    await expect(scaleReloaded, `${viewport.name}: scale row after reload`).toHaveAttribute("data-room-wizard-stage", "questions");
    await expect(scaleReloaded.getByRole("button", { name: "Change room size" })).toHaveCount(0);
    await expectScaleFocusAndLayout(
      page,
      scaleReloaded.getByRole("heading", { name: SPORTS_SCALE_HEADING }),
      scaleReloaded.locator(".wm-room-wizard-layout > div").first(),
      viewport,
      `${viewport.name}: scale heading after plain URL reload`,
    );
    await expect(
      page.getByRole("alertdialog", { name: "Existing Discovery in progress" }),
      `${viewport.name}: no existing room dialog after scale reload`,
    ).toHaveCount(0);
  }
});

test("Room builder reload keeps a new room's open scale row over an older project", async ({ page }) => {
  test.setTimeout(120_000);

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/wingman");
    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
      const now = new Date().toISOString();
      const project = {
        id: "older-room",
        name: "Older room",
        owner: "Customer",
        stage: "Discovery",
        status: "recommended",
        updated: "Today",
        resumeTo: "/wingman/discovery",
        createdAt: now,
        updatedAt: now,
        discoveryBrief: {
          capturedPercent: 35,
          discoveryAnswers: { market: "corporate", environment: "meeting", opportunity: "meeting-room" },
          discoveryNotes: { opportunity: "Existing project notes." },
        },
      };
      window.localStorage.setItem("wingman-ui-mode-v1", "guided");
      window.localStorage.setItem(
        "wingman-project-store-v1",
        JSON.stringify({ activeProjectId: project.id, projects: [project] }),
      );
    });
    await page.goto("/wingman/discovery?expert=1");
    const warning = page.getByRole("alertdialog", { name: "Existing Discovery in progress" });
    await expect(warning, `${viewport.name}: older project warning`).toBeVisible();
    await warning.getByRole("button", { name: "Start new project" }).click();

    const survey = page.getByTestId("discovery-expert-builder");
    await expect(survey, `${viewport.name}: Expert survey after new project`).toBeVisible();
    await selectExpertRoomContext(survey, "hospitality", "sports");
    await expect(survey.getByText(SPORTS_COVERAGE)).toBeVisible();
    await survey.getByTestId("discovery-room-builder-toggle").click();
    const builder = page.getByTestId("discovery-room-wizard");
    await expect(builder, `${viewport.name}: new room builder`).toBeVisible();
    await builder.getByRole("button", { name: "Equipment and room positions" }).click();
    await builder.getByRole("button", { name: "Review room brief" }).click();
    await builder.getByRole("button", { name: "Change room size" }).click();
    await expect(builder, `${viewport.name}: new room scale row`).toHaveAttribute("data-room-wizard-stage", "questions");
    await expect(builder.getByRole("heading", { name: SPORTS_SCALE_HEADING })).toBeVisible();
    await expect(page, `${viewport.name}: new room plain URL`).toHaveURL(/\/wingman\/discovery$/);

    await page.reload();
    const reloaded = page.getByTestId("discovery-room-wizard");
    await expect(reloaded, `${viewport.name}: new room builder after reload`).toBeVisible();
    await expect(reloaded, `${viewport.name}: new room scale row after reload`).toHaveAttribute("data-room-wizard-stage", "questions");
    await expect(reloaded.getByRole("heading", { name: SPORTS_SCALE_HEADING })).toBeVisible();
    await expect(reloaded.getByRole("button", { name: "Change room size" })).toHaveCount(0);
    await expect(
      page.getByRole("alertdialog", { name: "Existing Discovery in progress" }),
      `${viewport.name}: no older project warning after reload`,
    ).toHaveCount(0);
  }
});

test("Guided inferred scale opens a completed room in review", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 900 });

  // The page infers the starting coverage after the walk mounts, hiding the
  // unanswered scale row from capture and moving the completed room to review.
  const completed = await seedGuidedInferredRoom(page, "completed");
  await page.goto("/wingman/discovery?interview=1");
  const shortcuts = page.getByRole("group", { name: "Review panel shortcuts" });
  await expect(shortcuts, "completed room opens in review").toBeVisible();
  await expect(page.getByText(/Reviewing your answers — every question is answered\./)).toBeVisible();
  await expect(
    page.getByText(`${completed.questionCount} of ${completed.questionCount} questions answered`),
  ).toBeVisible();
  await expect(page.locator(".wm-guided-step")).toHaveText(
    new RegExp(`^Question \\d+ of ${completed.questionCount}$`),
  );

  let sawScale = false;
  for (let step = 0; step <= completed.questionCount; step += 1) {
    if ((await page.locator('[data-guided-question-id="scale"]').count()) > 0) {
      sawScale = true;
      break;
    }
    const active = page.locator("[data-guided-question-id]");
    const id = await active.getAttribute("data-guided-question-id");
    await page.getByRole("button", { name: "Next question", exact: true }).click();
    await expect(page.locator(`[data-guided-question-id="${id}"]`)).toBeHidden();
  }
  expect(sawScale, "review walk shows the inferred scale row").toBe(true);
  await expect(
    page.locator('[data-guided-question-id="scale"]').getByRole("heading", { name: SPORTS_SCALE_HEADING }),
  ).toBeVisible();
  await expect(shortcuts, "review stays open on the inferred scale row").toBeVisible();
});

test("Guided inferred scale stays out of capture counts and focused review counts shown rows", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1366, height: 900 });

  // Capture hides the inferred scale row, so neither the progress count nor
  // the summary open-question count adds that hidden row.
  const capture = await seedGuidedInferredRoom(page, "capture");
  const targetId = capture.targetId;
  if (!targetId) throw new Error("Capture seed did not leave a target question");
  await page.goto("/wingman/discovery?interview=1");
  const shortcuts = page.getByRole("group", { name: "Review panel shortcuts" });
  await expect(shortcuts, "capture is not review mode").toHaveCount(0);
  await expect(page.getByText(/Reviewing your answers — every question is answered\./)).toHaveCount(0);
  await expect(
    page.getByText(`${capture.shownCount - 1} of ${capture.shownCount} questions answered`),
    "capture progress excludes the hidden inferred scale row",
  ).toBeVisible();
  await expect(
    page.locator('[data-guided-question-id="scale"]'),
    "capture hides the inferred scale row",
  ).toHaveCount(0);

  const activeQuestion = page.locator("[data-guided-question-id]");
  await expect(activeQuestion).toBeVisible();
  await expect(
    activeQuestion,
    "capture starts at the one open visible question, not the hidden scale row",
  ).toHaveAttribute("data-guided-question-id", targetId);
  for (let step = 0; step < 60 && (await activeQuestion.count()) > 0; step += 1) {
    const id = await activeQuestion.getAttribute("data-guided-question-id");
    await page.getByRole("button", { name: "Next question", exact: true }).click();
    await expect(page.locator(`[data-guided-question-id="${id}"]`)).toBeHidden();
  }

  const summary = page.locator(".wm-guided-summary");
  await expect(summary.getByRole("heading", { name: "Check your answers", exact: true })).toBeVisible();
  await expect(summary.getByText(/1 question still needs an answer\./)).toBeVisible();
  const checkOne = summary.getByRole("button", { name: "Check 1 open question" });
  await expect(checkOne, "capture open count excludes the hidden inferred scale row").toBeVisible();
  await expect(summary.getByRole("button", { name: /Check 2 open questions/ })).toHaveCount(0);

  // Focused review opens in review mode, where the inferred scale row is
  // shown, so the walk counts and visits exactly the rows it shows.
  await checkOne.click();
  await expect(page.getByText(/Checking 2 questions that still need an answer/)).toBeVisible();
  const openedQuestion = page.locator("[data-guided-question-id]");
  await expect(openedQuestion).toBeVisible();
  const walked: string[] = [];
  for (let step = 0; step < 10; step += 1) {
    if ((await openedQuestion.count()) === 0) break;
    const id = await openedQuestion.getAttribute("data-guided-question-id");
    walked.push(id ?? "");
    await expect(page.locator(".wm-guided-step")).toHaveText(`Open question ${walked.length} of 2`);
    await page.getByRole("button", { name: "Next question", exact: true }).click();
    await expect(page.locator(`[data-guided-question-id="${id}"]`)).toBeHidden();
  }
  expect(walked.slice().sort()).toEqual(["scale", targetId].sort());
  await expect(
    page.locator(".wm-guided-summary").getByRole("button", { name: "Check 2 open questions" }),
    "focused review leaves the summary open count on the rows it showed",
  ).toBeVisible();
});

test("shared room fact cards lay out on the Guided summary and Recommendations", async ({ page }) => {
  test.setTimeout(180_000);

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openFresh(page, "/wingman/discovery?interview=1");
    await startGuidedSportsRoom(page);
    await expect(page.locator('[data-guided-question-id="source-device-workflows"]')).toBeVisible();

    // Walk to the completion summary without changing answers. Wait for each
    // question to leave the DOM so the last Next does not race the summary.
    const activeQuestion = page.locator("[data-guided-question-id]");
    for (let step = 0; step < 60 && (await activeQuestion.count()) > 0; step += 1) {
      const id = await activeQuestion.getAttribute("data-guided-question-id");
      await page.getByRole("button", { name: "Next question", exact: true }).click();
      await expect(page.locator(`[data-guided-question-id="${id}"]`)).toBeHidden();
    }
    const summaryHeading = page
      .locator(".wm-guided-summary")
      .getByRole("heading", { name: "Check your answers", exact: true });
    await expect(summaryHeading, `${viewport.name}: Guided summary`).toBeVisible();
    await expectCarriedFactCards(page, viewport);

    await page.getByRole("button", { name: "See recommended products", exact: true }).click();
    await expect(page).toHaveURL(/\/wingman\/recommendations/);
    await expect(
      page.locator('[data-wingman-page-key="recommendations"]'),
      `${viewport.name}: Recommendations page`,
    ).toBeVisible({ timeout: 15_000 });
    await expectCarriedFactCards(page, viewport);
  }
});
