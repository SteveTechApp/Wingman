import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

test("Expert Discovery updates adjacent questions and clears answers from a removed scope", async ({ page }) => {
  await page.goto("/wingman/discovery?expert=1");
  const { survey, question, option, next, openSection } = expertSurvey(page);
  const openCalls = () => openSection(/Calls & capture/);

  await expect(question("opportunity")).toBeVisible();
  await option("opportunity", "meeting-room").click();

  await openCalls();
  await option("uc-purpose", "video-conferencing").click();
  await next();
  await expect(question("uc-platform")).toBeVisible();
  await option("uc-platform", "microsoft-teams-room").click();
  await next();
  await expect(question("mtr-av-integration")).toBeVisible();
  await option("mtr-av-integration", "mtr-bidirectional-av").click();

  await openCalls();
  await option("uc-purpose", "live-stream-out").click();
  await next();
  await expect(question("stream-feed")).toBeVisible();
  await option("stream-feed", "stream-presentation").click();
  await next();
  await expect(question("stream-audience")).toBeVisible();
  await option("stream-audience", "stream-private").click();

  await openCalls();
  await option("uc-purpose", "no-uc").click();
  const change = page.getByRole("alertdialog");
  await expect(change).toContainText("Two-way AV integration");
  await expect(change).toContainText("A private service or organisation network");
  await change.getByRole("button", { name: "Keep current answers" }).click();
  await expect(option("uc-purpose", "live-stream-out")).toHaveAttribute("aria-pressed", "true");

  await option("uc-purpose", "no-uc").click();
  await change.getByRole("button", { name: "Apply change" }).click();
  await expect(option("uc-purpose", "no-uc")).toHaveAttribute("aria-pressed", "true");
  await next();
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
  const { question, option, next, openSection } = expertSurvey(page);
  const openDisplays = () => openSection(/Displays & viewing/);
  const showBehaviour = async () => {
    // Expert can ask for a feed count even after the display and repeater choices.
    for (let step = 0; step < 3 && !(await question("display-behaviour").isVisible()); step += 1) {
      await next();
    }
    await expect(question("display-behaviour")).toBeVisible();
  };

  await option("opportunity", "meeting-room").click();
  await openDisplays();
  await option("primary-display", "single-large-flat-panel").click();
  await next();
  await option("repeater-displays", "no-repeater-displays").click();
  await showBehaviour();
  for (const value of ["independent-routing-per-display", "overflow-viewing", "video-wall-or-processor-feed"]) {
    await expect(option("display-behaviour", value)).toHaveCount(0);
  }

  await openDisplays();
  await option("primary-display", "dual-large-flat-panels").click();
  await next();
  await expect(option("repeater-displays", "no-repeater-displays")).toHaveAttribute("aria-pressed", "true");
  await showBehaviour();
  await expect(option("display-behaviour", "independent-routing-per-display")).toBeVisible();
  await expect(option("display-behaviour", "overflow-viewing")).toHaveCount(0);
});

test("Expert Discovery carries the agreed acceptance requirements into Proposal Builder", async ({ page }) => {
  await page.goto("/wingman/discovery?expert=1");
  const { survey, question, option, openSection } = expertSurvey(page);
  await option("opportunity", "meeting-room").click();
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
  await commissioning.getByText("Add an exact detail or voice note (optional)").click();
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
  const next = () => survey.getByRole("button", { name: /^Next question$|^Next:/ }).click();
  const openSection = (name: RegExp) => sections.getByRole("button", { name }).click();
  return { survey, question, option, next, openSection };
}
