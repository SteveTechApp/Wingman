import { readFile, writeFile } from "node:fs/promises";
import JSZip from "jszip";
import { readPdfPages } from "../tools/lib/pdf-text.mjs";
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

  await sportsBrief(page);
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

async function sportsBrief(page: Page) {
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
}

test("sports venue takes four feeds to 12 TVs and three signs through proposal downloads", async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem("wingman-ui-mode-v1", "guided"));
  const surveyRequests: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/wingman/site-survey/sync")) surveyRequests.push(request.url());
  });
  await sportsBrief(page);
  const id = await saveProposal(page);
  await page.getByRole("button", { name: "Review open checks", exact: true }).click();
  const word = page.getByRole("button", { name: "Export formatted DOCX" });
  await expect(word).toBeDisabled();
  await page.getByLabel("Document to export").selectOption("engineering");
  await expect(word).toBeDisabled();
  await page.locator('[data-dependency-scope-row="TBC-AV-NETWORK"] button').click();
  await expect(word).toBeEnabled();
  await page.reload();
  await page.getByRole("button", { name: "Go to export", exact: true }).click();
  await expect(word).toBeEnabled();
  expect(new URL(page.url()).searchParams.get("projectId")).toBe(id);
  async function download(name: string, file: string) {
    const download = page.waitForEvent("download", { timeout: 30000 });
    await page.getByRole("button", { name, exact: true }).click();
    const result = await download;
    const path = info.outputPath(file);
    await result.saveAs(path);
    return readFile(path);
  }
  const csv = (await download("Export BOM CSV", "venue.csv")).toString();
  async function output(part: string) {
    const doc = await JSZip.loadAsync(await download("Export formatted DOCX", part + ".docx"));
    const xml = await doc.file("word/document.xml")!.async("string");
    const popup = page.waitForEvent("popup");
    await page.getByRole("button", { name: "Export PDF", exact: true }).click();
    const print = await popup;
    await expect(print.getByRole("heading", { name: "Document control" })).toBeAttached();
    await print.emulateMedia({ media: "print" });
    const pdf = await print.pdf({ path: info.outputPath(part + ".pdf"), printBackground: true, preferCSSPageSize: true });
    await print.close();
    const pages = await readPdfPages(pdf);
    const html = (await download("Export HTML", part + ".txt")).toString();
    return { xml, html, text: pages.join(" ").replace(/\s+/g, " "), pages };
  }
  const choice = page.getByLabel("Document to export");
  await expect(choice).toHaveValue("customer");
  const customer = await output("customer");
  await choice.selectOption("engineering");
  const { xml, html, text, pages } = await output("engineering");
  await writeFile(info.outputPath("customer.html"), customer.html);
  await writeFile(info.outputPath("engineering.html"), html);
  expect(customer.pages.length).toBeLessThanOrEqual(4);
  expect(pages.length).toBeGreaterThan(customer.pages.length);
  const revision = xml.match(/dp1-[\da-f]+/i)?.[0];
  expect(revision).toBeTruthy();
  for (const content of [customer.html, customer.xml, customer.text]) {
    for (const title of ["Executive Summary", "Understanding of Requirements", "Solution Overview"]) {
      expect(content.includes(title), title).toBe(true);
    }
    expect(content.includes("Equipment Schedule")).toBe(false);
    expect(content.includes("NET-024")).toBe(false);
    expect(content.includes("4 encoders"), content.slice(0, 45)).toBe(true);
    expect(content.includes("15 decoders")).toBe(true);
    expect(content.includes("Sources: 4")).toBe(true);
  }
  for (const content of [customer.html, customer.xml, customer.text, html, xml, text]) {
    expect(content.includes(revision!), revision).toBe(true);
    expect(content.includes("Draft system proposal")).toBe(true);
  }
  const diagram = html.match(/<svg[^>]+aria-label="Concept signal-flow diagram"[\s\S]*?<\/svg>/)?.[0] ?? "";
  expect(diagram.match(/<title>Display feed \d+<\/title>/g)).toHaveLength(15);
  expect(diagram.includes("BY-OTHERS-NET")).toBe(false);
  expect(html.includes("An agreed conferencing workflow")).toBe(false);
  expect(html.includes("2-4 sources")).toBe(false);
  const reference = xml.match(/Reference: (WM-[A-Z0-9-]+)/)?.[1];
  expect(reference).toBeTruthy();
  for (const content of [customer.html, customer.xml, customer.text]) expect(content.includes(reference!)).toBe(true);
  for (const content of [html, text, xml]) {
    expect(content.includes(reference!)).toBe(true);
    expect(content.toLowerCase().includes("engineering appendix")).toBe(true);
    expect(content.includes("Executive Summary")).toBe(false);
    expect(content.includes("Source positions: 4")).toBe(true);
    expect(content.includes("Equipment Evidence and Verification")).toBe(true);
    expect(content.indexOf("Installation notes")).toBeGreaterThan(content.indexOf("Equipment Schedule"));
  }
  for (const content of [html, xml]) {
    expect(content.includes("Unspecified source 4")).toBe(true);
    expect(content.includes("Unspecified source 7")).toBe(false);
  }
  for (const [sku, qty] of [["NHD-500-E-RX", 15], ["NHD-500-DNT-TX", 4], ["NHD-CTL-PRO-V2", 1], ["M4250-GSM4248PX-40P", 1]] as const) {
    const lines = csv.split(/\r?\n/).filter(line => line.includes(`,"${sku}",`));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(`,"${qty}","`);
    for (const content of [html, xml, text]) expect(content.includes(sku), sku).toBe(true);
  }
  for (const marker of ["Network cable schedule", "NET-024", "Network schematic"]) {
    for (const content of [html, xml, text]) expect(content.includes(marker), marker).toBe(true);
  }
  expect(csv).not.toContain("TBC-AV-NETWORK");
  for (const content of [csv, html, xml, text]) {
    expect(content.includes("NHD-0401-MV")).toBe(false);
    expect(content.includes("TBC-AV-NETWORK: Network infrastructure")).toBe(false);
  }
  expect(csv.split(/\r?\n/).find(line => line.includes("BY-OTHERS-NET-1GBE-COPPER"))).toContain(',"24","');
  expect(surveyRequests).toEqual([]);
});

test("live rep and manager review the same revision and both exports", async ({ page, browser, baseURL }, info) => {
  test.setTimeout(150_000);
  const manager = await browser.newPage({ baseURL });
  const suffix = Date.now();
  const password = "Local-review-" + suffix;
  const api = "/api/wingman";
  async function post(seat: Page, route: string, data: object, expected = 200) {
    const request = seat.context().request;
    const { token } = await (await request.get("/api/csrf")).json();
    const response = await request.post(api + route, { data, headers: { "X-CSRF-Token": token } });
    const body = await response.json();
    expect(response.status(), route + " " + (body.error ?? "")).toBe(expected);
    return body;
  }
  try {
    const owner = await post(manager, "/auth/signup", { name: "Morgan Manager", company: "Review Lab", email: `manager-${suffix}@example.com`, password });
    expect(owner.session.permissions.canManageWorkspace).toBe(true);
    const invite = await post(manager, "/workspace/invitations", { email: `sales-${suffix}@example.com`, role: "sales" });
    const token = new URL(invite.invitation.acceptUrl, baseURL).searchParams.get("token");
    const rep = await post(page, "/invitations/accept", { token, name: "Sam Sales", password });
    expect(rep.session.workspaceRole).toBe("sales");
    await page.addInitScript(() => localStorage.setItem("wingman-ui-mode-v1", "guided"));
    await page.goto("/wingman");
    const backendSyncEnabled = await page.evaluate(async () => {
      const { projectBackendSyncEnabled } = await import("/src/wingman2/features/projects/useProjects.ts");
      return projectBackendSyncEnabled();
    });
    expect(
      backendSyncEnabled,
      "Project backend sync is disabled. Start the e2e dev server with VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC=true.",
    ).toBe(true);
    await sportsBrief(page);
    await page.getByRole("button", { name: "See recommended products" }).click();
    await page.getByRole("button", { name: "Build AV proposal draft" }).click();
    await page.getByRole("button", { name: "Review open checks", exact: true }).click();
    await page.locator('[data-dependency-scope-row="TBC-AV-NETWORK"] button').click();
    const url = page.url();
    const route = "/projects/" + new URL(url).searchParams.get("projectId");
    async function read() {
      const response = await manager.request.get(api + route);
      const body = await response.json();
      return body.project?.proposal;
    }
    async function status(value: string) {
      await expect.poll(async () => (await read())?.approvalStatus, { timeout: 12000, message: "Server status " + value }).toBe(value);
      return read();
    }
    async function openReview() {
      const toggle = page.getByText("Optional team review", { exact: true });
      if (!await toggle.isVisible()) await page.getByRole("button", { name: "Go to export", exact: true }).click();
      if (!await page.locator(".wm-proposal-approval-section[open]").count()) await toggle.click();
    }
    async function submit() {
      await openReview();
      await page.getByRole("button", { name: "Submit for approval" }).click();
      return status("pending");
    }
    async function decide(approve: boolean, revision: string) {
      await manager.goto("/wingman/approval-queue");
      const name = approve ? "Approve" : "Request changes";
      const card = manager.locator(`[data-submitted-revision="${revision}"]`);
      await card.getByRole("button", { name, exact: true }).click({timeout:12000});
      const confirm = manager.getByRole("dialog").getByRole("button", { name, exact: true });
      if (!approve) await expect(confirm).toBeDisabled();
      await manager.getByLabel("Comment for the proposer").fill(approve ? "Reviewed" : "Clarify staff controls");
      const [response] = await Promise.all([
        manager.waitForResponse(r => new URL(r.url()).pathname === api + route + "/proposal-decision" && r.request().method() === "POST"),
        confirm.click(),
      ]);
      expect(response.request().postDataJSON().expectedRevisionHash).toBe(revision);
      expect(response.status(), response.ok() ? "" : await response.text()).toBe(200);
      await expect(manager.getByRole("dialog")).toHaveCount(0);
      const decision = await status(approve ? "approved" : "rejected");
      expect(decision.approvedBy).toBe("Morgan Manager");
      await page.reload();
      await openReview();
      await expect(page.getByText(approve ? /Approved by Morgan Manager/ : /Clarify staff controls/).first()).toBeVisible();
      return decision;
    }
    async function revise(value: string) {
      await page.getByRole("button", { name: /Requirements review/i }).click();
      await page.getByLabel("Executive summary").fill(value);
      await expect.poll(async () => (await read())?.summary, {timeout:12000}).toBe(value);
      await page.getByRole("button", { name: /Review and export/i }).click();
    }
    await status("draft");
    const initial = await submit();
    await post(page, route + "/proposal-decision", { decision: "approve", expectedRevisionHash: initial.submittedRevisionHash }, 403);
    await decide(false, initial.submittedRevisionHash);
    await revise("Staff select a separate programme for each zone.");
    const second = await submit();
    expect(second.submittedRevisionHash).not.toBe(initial.submittedRevisionHash);
    await post(manager, route + "/proposal-decision", { decision: "approve", expectedRevisionHash: initial.submittedRevisionHash }, 409);
    await decide(true, second.submittedRevisionHash);
    await revise("Staff select separate programmes and a closing preset.");
    await status("draft");
    const third = await submit();
    expect(third.submittedRevisionHash).not.toBe(second.submittedRevisionHash);
    const approved = await decide(true, third.submittedRevisionHash);
    for (const part of ["customer", "engineering"]) {
      await page.getByLabel("Document to export").selectOption(part);
      const file = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export HTML", exact: true }).click();
      const html = await readFile(await (await file).path(), "utf8");
      expect(html.includes(approved.approvedRevisionHash)).toBe(true);
      expect(html.includes("Approved design")).toBe(true);
      await writeFile(info.outputPath(part + ".txt"), html);
    }
    expect(approved.submittedBy).toBe("Sam Sales");
  } finally {
    await manager.context().close();
  }
});
