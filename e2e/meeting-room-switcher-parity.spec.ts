import { expect, test, type Page } from "@playwright/test";
import { openExpertSection } from "./fixtures/expert-section";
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

const modes = [
  { view: "Simplified", mode: "guided" },
  { view: "Expert", mode: "unguided" },
] as const;

async function submitRoom(page: Page, answers: DiscoveryAnswers, mode: "guided" | "unguided") {
  await page.goto("/wingman");
  await page.evaluate(async ({ answers, mode }) => {
    // Compile the seeded answers with the app's own brief codec in the browser.
    const builderPath = "/src/wingman2/pages/discovery/discoveryBriefBuilder.ts";
    const questionsPath = "/src/wingman2/pages/discovery/discoveryQuestionResolver.ts";
    const handoffPath = "/src/wingman2/data/workflowHandoff.ts";
    const { compileDiscoveryBrief } = await import(builderPath);
    const { resolveDiscovery } = await import(questionsPath);
    const { writeLatestDiscoverySnapshot } = await import(handoffPath);
    const selectedApplication = String(answers.opportunity);
    const questions = resolveDiscovery(answers, { application: selectedApplication }).questions;
    const brief = compileDiscoveryBrief({
      answers, notes: {}, discoveryQuestions: questions, modeQuestions: questions,
      basicQuestionIds: new Set(), progressiveMode: "expert", selectedApplication,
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
    const essentialReview = page.getByRole("button", { name: "Check answers", exact: true });
    const purposeHandoff = page.getByRole("button", { name: "See recommended products", exact: true });
    await expect(essentialReview.or(purposeHandoff).first()).toBeVisible();
    if (await purposeHandoff.isVisible()) {
      await purposeHandoff.click();
    } else {
      await essentialReview.click();
      await page.getByRole("button", { name: "See recommended products", exact: true }).click();
    }
  } else {
    await openExpertSection(page, /Review & validation/);
    await page.getByRole("button", { name: "Continue to WyreStorm recommendations", exact: true }).click();
  }
}

async function openRecommendationBuild(page: Page) {
  const fullSystem = page.getByRole("button", { name: "Review full system", exact: true });
  const build = page.getByRole("tab", { name: /Build/ });
  await expect(fullSystem.or(build).first()).toBeVisible();
  if (await fullSystem.isVisible()) await fullSystem.click();
  await build.click();
}

const networkHd500Room: DiscoveryAnswers = {
  market: "education", environment: "lecture", opportunity: "classroom",
  "network-path": "dedicated-av-lan", "avoip-profile": "networkhd-500",
  sources: "two-four-sources", "source-count-exact": "2", displays: "three-eight-displays",
  "display-count-exact": "5", "display-behaviour": ["independent-routing-per-display"],
  "signal-standard": ["1080p-standard-hdmi"],
};

const marketScenarios: {
  name: string;
  answers: DiscoveryAnswers;
  roles: { name: string; sku: string; quantity: number }[];
}[] = [
  {
    name: "dual-display Teams classroom",
    answers: {
      ...meetingRoom, market: "education", environment: "classroom", opportunity: "classroom",
      "byod-connection-points": ["byod-usbc-input"],
      "uc-purpose": ["video-conferencing"], "uc-platform": ["microsoft-teams-room"],
      "mtr-av-integration": "mtr-feed-to-av-only", "uc-camera": ["fixed-usb-camera"],
      "uc-camera-count": "one-camera",
    },
    roles: [{ name: "Matrix switcher", sku: "MX-0402-MST-V2", quantity: 1 }],
  },
  {
    name: "distributed lecture theatre",
    answers: networkHd500Room,
    roles: [
      { name: "Source encoder", sku: "NHD-500-E-TX", quantity: 2 },
      { name: "Display decoder", sku: "NHD-500-E-RX", quantity: 5 },
      { name: "AV-over-IP controller", sku: "NHD-CTL-PRO-V2", quantity: 1 },
    ],
  },
  {
    name: "sports venue with a single multiview screen",
    answers: {
      market: "hospitality", environment: "sports", opportunity: "hospitality",
      "network-path": "dedicated-av-lan", "avoip-profile": "multiview-avoip",
      sources: "two-four-sources", "source-count-exact": "4", displays: "one-display",
      "display-count-exact": "1", "display-behaviour": ["multiview-on-one-output"],
      "multiview-destination": ["multiview-single-display"], "multiview-operation": ["two-four-simultaneous"],
      "signal-standard": ["1080p-standard-hdmi"],
    },
    roles: [
      { name: "Source encoder", sku: "NHD-120-TX", quantity: 4 },
      { name: "Multiview display receiver", sku: "NHD-150-RX", quantity: 1 },
      { name: "AV-over-IP controller", sku: "NHD-CTL-PRO-V2", quantity: 1 },
    ],
  },
];

for (const scenario of marketScenarios) {
  for (const { view, mode } of modes) {
    test(`${view} sizes the documented system for a ${scenario.name}`, async ({ page }) => {
      await submitRoom(page, scenario.answers, mode);
      await openRecommendationBuild(page);
      for (const role of scenario.roles) {
        const card = page.getByRole("article").filter({
          has: page.getByRole("heading", { name: role.name, exact: true }),
        });
        await expect(card.getByText(role.sku, { exact: true })).toBeVisible();
        await expect(card.getByText(`Qty ${role.quantity}`, { exact: true })).toBeVisible();
      }
    });
  }
}


const networkHd500UsbScenarios: {
  name: string;
  answers: DiscoveryAnswers;
  encoder: string;
  decoder: string;
  separateUsbPath?: boolean;
}[] = [
  {
    name: "HDMI-only video",
    answers: { usb: ["no-usb"] },
    encoder: "NHD-500-E-TX",
    decoder: "NHD-500-E-RX",
  },
  {
    name: "keyboard and mouse KVM",
    answers: { usb: ["remote-kvm", "room-host-usb2"] },
    encoder: "NHD-500-TX-V2",
    decoder: "NHD-500-RX-V2",
  },
  {
    name: "a USB 3.x camera",
    answers: {
      usb: ["room-pc-uc", "usb3-high-bandwidth-path"],
      "uc-purpose": ["video-conferencing"],
      "uc-platform": ["room-pc-conferencing"],
      "uc-camera": ["fixed-usb-camera"],
      "uc-camera-count": "one-camera",
    },
    encoder: "NHD-500-E-TX",
    decoder: "NHD-500-E-RX",
    separateUsbPath: true,
  },
];

for (const scenario of networkHd500UsbScenarios) {
  for (const { view, mode } of modes) {
    test(`${view} recommends NetworkHD 500 endpoints for ${scenario.name}`, async ({ page }) => {
      await submitRoom(page, { ...networkHd500Room, ...scenario.answers }, mode);
      await openRecommendationBuild(page);

      for (const [role, sku] of [
        ["Source encoder", scenario.encoder],
        ["Display decoder", scenario.decoder],
      ]) {
        const card = page.getByRole("article").filter({
          has: page.getByRole("heading", { name: role, exact: true }),
        });
        await expect(card.locator(".wm-rec-lead-product").getByText(sku, { exact: true })).toBeVisible();
      }

      const separateUsbPath = page.getByText("Qualify a separate USB 3.x path", { exact: false });
      if (scenario.separateUsbPath) {
        await expect(separateUsbPath).toBeVisible();
      } else {
        await expect(separateUsbPath).toHaveCount(0);
      }
    });
  }
}

for (const { technology, label } of [
  { technology: "lcd-array", label: "LCD video wall" },
  { technology: "direct-view-led", label: "LED video wall" },
]) {
  for (const { view, mode } of modes) {
    test(`${view} opens the ${label} designer for retail signage`, async ({ page }) => {
      await submitRoom(page, {
        market: "retail", environment: "experience", opportunity: "video-wall",
        "network-path": "no-network-distribution", "video-wall-purpose": "single-canvas",
        "video-wall-technology": technology,
      }, mode);
      if (mode === "guided") {
        await expect(page.getByRole("region", { name: "Your answers", exact: true })).toContainText(label);
      } else {
        await expect(page.getByRole("button", { name: new RegExp(`^${label}\\b`), pressed: true })).toBeVisible();
      }
    });
  }
}

for (const { requirement, connections, sku } of [
  { requirement: "wired sharing", connections: ["byod-usbc-input"], sku: "MX-0402-MST-V2" },
  { requirement: "casting", connections: ["byod-usbc-input", "byod-wireless-receiver"], sku: "SW-640L-TX-W" },
]) {
  for (const { view, mode } of modes) {
    test(`${view} recommends ${sku} for a meeting room with ${requirement}`, async ({ page }) => {
      await submitRoom(page, { ...meetingRoom, "byod-connection-points": connections }, mode);
      await openRecommendationBuild(page);
      const matrix = page.getByRole("article").filter({
        has: page.getByRole("heading", { name: "Matrix switcher", exact: true }),
      });
      await expect(matrix.getByText(sku, { exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Laptop input stage", exact: true })).toHaveCount(0);
    });
  }
}
