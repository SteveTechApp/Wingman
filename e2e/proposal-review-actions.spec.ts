import { expect, test, type Page } from "@playwright/test";
import { defaultWallRequirements } from "../src/wingman2/lib/videowallOptions";
import type { StoredProject } from "../src/wingman2/features/projects/model/projectTypes";

const projectStoreKey = "wingman-project-store-v1";

async function startRoom(page: Page, market: string, environment: string) {
  await page.goto("/wingman");
  await page.getByRole("link", { name: /Build a Room/i }).click();
  const startNew = page.getByRole("button", { name: "Start new project", exact: true });
  const startTemplate = page.getByRole("button", { name: "Choose a room template" });
  await expect(startNew.or(startTemplate).first()).toBeVisible();
  if (await startNew.isVisible()) await startNew.click();
  await startTemplate.click();
  await page.getByTestId(market).click();
  await page.getByTestId(environment).click();
  await page.getByRole("button", { name: "Answer room questions", exact: true }).click();
}

async function saveProposal(page: Page) {
  await page.getByRole("button", { name: "See recommended products" }).click();
  await page.getByRole("button", { name: "Build AV proposal draft" }).click({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Review and export", exact: true })).toBeVisible();
  const projectId = new URL(page.url()).searchParams.get("projectId");
  if (!projectId) throw new Error("Proposal opened without a project ID");
  await expect.poll(() => page.evaluate(({ key, id }) => {
    const store = JSON.parse(localStorage.getItem(key) ?? "{}");
    return store.projects?.find((project: StoredProject) => project.id === id)?.proposal?.approvalStatus;
  }, { key: projectStoreKey, id: projectId })).toBe("draft");
  return projectId;
}

test("reopens both room drafts from Home and expands their open checks", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("wingman-ui-mode-v1", "guided"));

  await startRoom(page, "discovery-market-corporate", "discovery-environment-huddle");
  await page.getByRole("button", { name: "A visitor's laptop", exact: true }).click();
  await page.getByRole("button", { name: "One shared screen", exact: true }).click();
  await page.getByRole("textbox", { name: "Equipment to keep (optional)" }).fill("Existing display");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const meetingId = await saveProposal(page);

  await startRoom(page, "discovery-market-hospitality", "discovery-environment-sports");
  await page.getByRole("button", { name: /Zoned TVs for matches/ }).click();
  await page.getByRole("button", { name: /Menu boards and digital signage/ }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Number of zoned TVs" }).fill("12");
  await page.getByRole("spinbutton", { name: /Number of menu boards/ }).fill("3");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Choose separately by area or screen" }).click();
  await page.getByRole("spinbutton", { name: "Available feeds" }).fill("4");
  await page.getByRole("button", { name: "Check answers", exact: true }).click();
  const sportsId = await saveProposal(page);
  expect(sportsId).not.toBe(meetingId);

  for (const [room, projectId] of [["small meeting room", meetingId], ["sports bar", sportsId]]) {
    await test.step(`Reopen the ${room} proposal from Home`, async () => {
      await page.goto("/wingman");
      await page.getByRole("link", { name: /^Open proposal draft for / })
        .and(page.locator(`a[href*="projectId=${encodeURIComponent(projectId)}"]`)).click();
      const review = page.getByRole("heading", { name: "Review and export", exact: true });
      await expect(review).toBeVisible();
      expect(new URL(page.url()).searchParams.get("projectId")).toBe(projectId);
      await expect(page.getByRole("button", { name: "Go to export", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Show details", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Review open checks", exact: true }).click();
      await expect(review).toBeFocused();
      await expect(page.getByRole("button", { name: "Hide details", exact: true })).toBeVisible();
      await expect(page.locator(".wm-proposal-validation-item").first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Export formatted DOCX", exact: true })).toBeDisabled();
    });
  }
});

test("keeps Go to export for an export-ready proposal", async ({ page }) => {
  const now = new Date().toISOString();
  const project: StoredProject = {
    id: "export-ready-presentation",
    name: "Export-ready presentation room",
    owner: "Browser test",
    stage: "Proposal Builder",
    status: "recommended",
    updated: "Just now",
    resumeTo: "/wingman/proposal",
    createdAt: now,
    updatedAt: now,
    discoveryBrief: {
      capturedPercent: 40,
      roomModel: {},
      discoveryConversation: [{ stepId: "opportunity", question: "Room purpose", answer: "Presentation", note: "Share slides", confirmed: false }],
    },
    proposal: {
      title: "Presentation room",
      summary: "Share slides",
      sections: [],
      assumptions: ["Cable routes to measure"],
      updatedAt: now,
      approvalStatus: "draft",
      products: [{ sku: "MX-0402-MST-V2", title: "Presentation matrix", quantity: 1 }],
      bomRows: [{
        item: 1, sku: "MX-0402-MST-V2", description: "Presentation matrix",
        role: "Source input, switching processing, HDMI cable transport and display output",
        qty: 1, type: "Required", status: "included", evidence: "Customer brief", notes: "",
      }],
    },
    videowall: {
      savedAt: now,
      wallType: "lcd",
      summary: {
        version: 2,
        requirements: {
          ...defaultWallRequirements,
          application: "lcd-direct", layout: "independent", columns: 2, rows: 1,
          sources: 2, windows: 2, measuredRuns: { "display-1": 3, "display-2": 3 },
        },
      },
    },
  };
  await page.addInitScript(({ key, readyProject }) => {
    localStorage.setItem(key, JSON.stringify({ activeProjectId: readyProject.id, projects: [readyProject] }));
  }, { key: projectStoreKey, readyProject: project });
  await page.goto(`/wingman/proposal?projectId=${project.id}`);
  await expect(page.getByRole("button", { name: "Review open checks", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Go to export", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review and export", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "Export formatted DOCX", exact: true })).toBeEnabled();
});
