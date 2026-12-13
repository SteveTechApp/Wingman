import { expect, test, type Page } from "@playwright/test";
import type { DiscoveryAnswers } from "../src/wingman2/pages/discovery/discoveryTypes";

const meetingRoom: DiscoveryAnswers = {
  market: "corporate",
  environment: "meeting",
  opportunity: "meeting",
  scale: "single-room",
  "network-path": "no-network-distribution",
  sources: "two-four-sources",
  "source-device-workflows": ["user-laptops"],
  "source-type-quantity-user-laptops": "4",
  displays: "two-displays",
  "display-count-exact": "2",
  "primary-display": "dual-large-flat-panels",
  "display-behaviour": ["independent-routing-per-display"],
  "signal-standard": ["1080p-standard-hdmi"],
  "uc-purpose": ["no-uc"],
};

async function openRoom(page: Page, answers: DiscoveryAnswers, mode: "guided" | "unguided") {
  await page.goto("/wingman");
  await page.evaluate(async ({ answers, mode }) => {
    // Compile the seeded answers with the app's own brief codec in the browser.
    const builderPath = "/src/wingman2/pages/discovery/discoveryBriefBuilder.ts";
    const questionsPath = "/src/wingman2/pages/discovery/discoveryQuestions.ts";
    const handoffPath = "/src/wingman2/data/workflowHandoff.ts";
    const { compileDiscoveryBrief } = await import(builderPath);
    const { getVisibleDiscoveryQuestions } = await import(questionsPath);
    const { writeLatestDiscoverySnapshot } = await import(handoffPath);
    const questions = getVisibleDiscoveryQuestions("meeting", answers);
    const brief = compileDiscoveryBrief({
      answers, notes: {}, discoveryQuestions: questions, modeQuestions: questions,
      basicQuestionIds: new Set(), progressiveMode: "expert", selectedApplication: "meeting",
      capturedSummary: [], opportunityDescription: "", clientName: "", contactName: "", siteName: "",
      budgetLevel: "", timeline: "", completionPercent: 80, confirmedSteps: {}, confidenceByStep: {},
      confidenceScoresByStep: {}, decisionIntegrity: { canProceedToRecommendation: true, issues: [] },
    });
    localStorage.setItem("wingman-ui-mode-v1", mode);
    sessionStorage.setItem("wingman:resume-existing-discovery", "1");
    writeLatestDiscoverySnapshot({
      projectId: undefined, brief, activeStepIndex: 0, state: { answers }, savedAt: new Date().toISOString(),
    });
  }, { answers, mode });

  const simplified = mode === "guided";
  await page.goto(simplified ? "/wingman/discovery" : "/wingman/discovery?expert=1");
  const toggle = page.getByTestId(simplified ? "ui-mode-focused" : "ui-mode-expert");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  if (simplified) {
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await page.getByRole("button", { name: "See room recommendations", exact: true }).click();
  } else {
    await page.getByRole("button", { name: /Review & validation/ }).click();
    await page.getByRole("button", { name: "Continue to WyreStorm recommendations", exact: true }).click();
  }
  await page.getByRole("tab", { name: /Build/ }).click();
}

for (const { requirement, connections, sku } of [
  { requirement: "wired sharing", connections: ["byod-usbc-input"], sku: "MX-0402-MST-V2" },
  { requirement: "casting", connections: ["byod-usbc-input", "byod-wireless-receiver"], sku: "SW-640L-TX-W" },
]) {
  for (const { view, mode } of [
    { view: "Simplified", mode: "guided" },
    { view: "Expert", mode: "unguided" },
  ] as const) {
    test(`${view} recommends ${sku} for a meeting room with ${requirement}`, async ({ page }) => {
      await openRoom(page, { ...meetingRoom, "byod-connection-points": connections }, mode);
      const matrix = page.getByRole("article").filter({
        has: page.getByRole("heading", { name: "Matrix switcher", exact: true }),
      });
      await expect(matrix.getByText(sku, { exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Laptop input stage", exact: true })).toHaveCount(0);
    });
  }
}
