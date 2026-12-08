import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

test("room-building navigation uses the label for the current view", async ({ page }) => {
  await page.goto("/wingman/discovery");
  await expect(page.getByRole("navigation", { name: "What are you helping the customer with?" })
    .getByText("Build a Room", { exact: true })).toBeVisible();
  await expect(page.locator(".wingman-topbar-page-label")).toHaveText("Build a Room");
  await page.getByRole("button", { name: "Open Wingman navigation" }).click();
  await expect(page.getByRole("link", { name: /^Build a Room:/ })).toBeVisible();
  await page.getByRole("button", { name: "Close Wingman navigation" }).click();
  await page.getByTestId("ui-mode-expert").click();
  await expect(page.getByRole("heading", { name: "Virtual Site Survey", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Virtual Site Survey:/ })).toBeVisible();
});

test("Expert opens a venue survey by context and saves a mixed display schedule", async ({ page }) => {
  await page.goto("/wingman/discovery?expert=1");
  const { survey, question, option, openSection } = expertSurvey(page);
  const context = survey.getByRole("group", { name: "Room context" });
  await expect(survey.getByRole("heading", { name: "Virtual Site Survey" })).toBeVisible();
  await expect(survey.getByRole("heading", { name: "Site conditions", exact: true })).toBeVisible();
  await expect(survey.getByRole("button", { name: /Room requirements/ })).toHaveCount(0);
  await context.getByRole("combobox", { name: "Market", exact: true }).selectOption("hospitality");
  await context.getByRole("combobox", { name: "Room type", exact: true }).selectOption("sports");
  await context.getByLabel("Room or space description").fill("Main bar and terrace");
  await context.getByRole("textbox", { name: "Room use or application" }).fill("Match viewing and menu signage");
  await survey.getByRole("spinbutton", { name: "Number of spaces or zones" }).fill("2");
  await survey.getByRole("spinbutton", { name: "Expected number of people" }).fill("80");
  await openSection(/Displays & viewing/);
  for (const role of ["zoned-tvs", "menu-signage", "main-projector", "led-wall"]) {
    await option("display-roles", role).click();
  }
  const displays = question("display-roles");
  await displays.getByLabel("Number of zoned TVs").fill("6");
  await displays.getByLabel("Number of menu boards or signage displays").fill("2");
  await displays.getByLabel("Number of feeds to the LED wall").fill("2");
  await expect(displays.getByText("11 video feeds captured.")).toBeVisible();
  await expect(question("video-wall-purpose")).toBeVisible();
  await expect(question("display-behaviour")).toBeVisible();
  await openSection(/Site conditions/);
  await question("site-survey").getByRole("spinbutton", { name: "Length (m)" }).fill("12");
  await survey.getByRole("button", { name: "Save room brief" }).click();
  await expect(survey.getByText(/Room brief saved to your project/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Continue existing Discovery" }).click();
  await expect(survey.getByRole("spinbutton", { name: "Expected number of people" })).toHaveValue("80");
  await openSection(/Displays & viewing/);
  await expect(displays.getByText("11 video feeds captured.")).toBeVisible();
  await expect(context.getByRole("combobox", { name: "Room type", exact: true })).toHaveValue("sports");
  await openSection(/Review & validation/);
  await survey.getByRole("button", { name: "Continue to WyreStorm recommendations" }).click();
  await expect(page).toHaveURL(/\/recommendations(?:\?|$)/);
});

test("Expert Discovery updates adjacent questions and clears answers from a removed scope", async ({ page }) => {
  await page.goto("/wingman/discovery?expert=1");
  const { survey, question, option, openSection } = expertSurvey(page);
  const openCalls = () => openSection(/Calls & capture/);

  await selectMeetingRoom(survey);

  await openCalls();
  await option("uc-purpose", "video-conferencing").click();
  await expect(question("uc-platform")).toBeVisible();
  await option("uc-platform", "microsoft-teams-room").click();
  await expect(question("mtr-av-integration")).toBeVisible();
  await option("mtr-av-integration", "mtr-bidirectional-av").click();

  await openCalls();
  await option("uc-purpose", "live-stream-out").click();
  await expect(question("stream-feed")).toBeVisible();
  await option("stream-feed", "stream-presentation").click();
  await expect(question("stream-audience")).toBeVisible();
  await option("stream-audience", "stream-private").click();

  await openCalls();
  await option("uc-purpose", "no-uc").click();
  const change = page.getByRole("alert", { name: "This change affects earlier answers" });
  await expect(change).toContainText("Two-way AV integration");
  await expect(change).toContainText("A private service or organisation network");
  await change.getByRole("button", { name: "Keep current answers" }).click();
  await expect(option("uc-purpose", "live-stream-out")).toHaveAttribute("aria-pressed", "true");

  await option("uc-purpose", "no-uc").click();
  await change.getByRole("button", { name: "Apply change" }).click();
  await expect(option("uc-purpose", "no-uc")).toHaveAttribute("aria-pressed", "true");
  const removedQuestionIds = ["uc-platform", "mtr-av-integration", "stream-feed", "stream-audience"];
  for (const id of removedQuestionIds) await expect(question(id)).toHaveCount(0);

  const savedAnswers = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("wingman-discovery-snapshot-v3") ?? "{}").state.answers
  );
  expect(savedAnswers["uc-purpose"]).toEqual(["no-uc"]);
  for (const id of removedQuestionIds) expect(savedAnswers).not.toHaveProperty(id);

  await openSection(/Review & validation/);
  await expect(survey.getByRole("heading", { name: "The decided room" })).toBeVisible();
  await survey.getByRole("button", { name: "Continue to WyreStorm recommendations" }).click();
  await expect(page).toHaveURL(/\/recommendations(?:\?|$)/);
  const brief = await page.evaluate(() => JSON.parse(localStorage.getItem("wingman-discovery-brief") ?? "{}"));
  expect(brief.discoveryConversation).toEqual(expect.arrayContaining([
    expect.objectContaining({ stepId: "opportunity" }),
    expect.objectContaining({ stepId: "uc-purpose" }),
  ]));
  const savedQuestionIds = brief.discoveryConversation.map((entry: { stepId: string }) => entry.stepId);
  for (const id of removedQuestionIds) expect(savedQuestionIds).not.toContain(id);
});

test("Expert Discovery offers only display choices supported by the screen plan", async ({ page }) => {
  await page.goto("/wingman/discovery?expert=1");
  const { question, option, openSection } = expertSurvey(page);
  const openDisplays = () => openSection(/Displays & viewing/);

  await openDisplays();
  await option("primary-display", "single-large-flat-panel").click();
  await option("repeater-displays", "no-repeater-displays").click();
  await expect(question("display-behaviour")).toBeVisible();
  for (const value of ["independent-routing-per-display", "overflow-viewing", "video-wall-or-processor-feed"]) {
    await expect(option("display-behaviour", value)).toHaveCount(0);
  }

  await openDisplays();
  await option("primary-display", "dual-large-flat-panels").click();
  await expect(option("repeater-displays", "no-repeater-displays")).toHaveAttribute("aria-pressed", "true");
  await expect(question("display-behaviour")).toBeVisible();
  await expect(option("display-behaviour", "independent-routing-per-display")).toBeVisible();
  await expect(option("display-behaviour", "overflow-viewing")).toHaveCount(0);
});

test("Expert Discovery carries the agreed acceptance requirements into Proposal Builder", async ({ page }) => {
  await page.goto("/wingman/discovery?expert=1");
  const { survey, question, option, openSection } = expertSurvey(page);
  await selectMeetingRoom(survey);
  await openSection(/Displays & viewing/);
  await option("primary-display", "single-large-flat-panel").click();

  await openSection(/Site conditions/);
  const siteStatus = option("site-survey", "site-visit-needed");
  await siteStatus.click();
  await question("site-survey").getByRole("spinbutton", { name: "Length (m)" }).fill("8");
  await expect(siteStatus).toHaveAttribute("aria-pressed", "true");

  await openSection(/Verification & handover/);
  const commissioning = question("commissioning");
  await option("commissioning", "commissioning-functional-test").click();
  await commissioning.getByText("Add survey notes").click();
  const detail = "Demonstrate the guest laptop connection and get sign-off from site AV.";
  await commissioning.getByRole("textbox", { name: "Design notes and exact details" }).fill(detail);
  await openSection(/Review & validation/);
  await expect(survey.getByText(detail, { exact: true })).toBeVisible();
  await survey.getByRole("button", { name: "Continue to WyreStorm recommendations" }).click();
  await page.getByRole("tab", { name: /Handoff/i }).click();
  await page.getByRole("button", { name: "Build AV proposal draft" }).click();
  await expect(page).toHaveURL(/\/proposal(?:\?|$)/);

  await page.getByRole("button", { name: /Review and export/ }).click();
  const acceptance = page.getByRole("region", { name: "Survey acceptance requirements" });
  await expect(acceptance).toContainText("Verify the required AV functions");
  await expect(acceptance).toContainText(detail);
});

function expertSurvey(page: Page) {
  const survey = page.getByTestId("discovery-expert-builder");
  const sections = survey.getByTestId("discovery-room-sections");
  const question = (id: string) => survey.locator(`#expert-question-${id}`);
  const option = (id: string, value: string) => question(id).locator(`[data-answer-value="${value}"]`);
  const openSection = (name: RegExp) => sections.getByRole("button", { name }).click();
  return { survey, question, option, openSection };
}

async function selectMeetingRoom(survey: ReturnType<Page["getByTestId"]>) {
  await survey.getByRole("combobox", { name: "Market", exact: true }).selectOption("corporate");
  await survey.getByRole("combobox", { name: "Room type", exact: true }).selectOption("meeting");
}
