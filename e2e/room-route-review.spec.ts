import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { expect, test, type Page } from "@playwright/test";
import type { StoredProject } from "../src/wingman2/data/projectStore";
import { createBlankProjectTopology, type ProjectDevice, type ProjectConnection } from "../src/wingman2/lib/projectTopologyTypes";

const port = (id: string, direction: "input" | "output") =>
  ({ id, name: id, direction, connector: "HDMI", services: ["video" as const], status: "confirmed" as const });
const device = (id: string, signalRole: ProjectDevice["signalRole"], quantity: number, ports: ProjectDevice["ports"]): ProjectDevice =>
  ({ id, name: id, category: signalRole ?? "other", signalRole, quantity, ports, locationId: "room", ownership: "third-party", thirdParty: true, status: "confirmed" });
const cable: Pick<ProjectConnection, "services" | "transport" | "lengthMode" | "lengthMetres" | "status"> =
  { services: ["video"], transport: "hdmi", lengthMode: "confirmed", lengthMetres: 2, status: "confirmed" };
function boardroom() {
  const topology = createBlankProjectTopology();
  topology.locations = [{ id: "room", name: "Boardroom", type: "central-rack" }];
  topology.devices = [
    device("laptop", "source", 2, [port("out", "output")]),
    device("matrix", "processor", 1, [port("in1", "input"), port("in2", "input"), port("out1", "output"), port("out2", "output")]),
    device("display", "destination", 2, [port("in", "input")]),
  ];
  topology.operatingModes = [
    { id: "combined", name: "Combined room", partitionState: "open" },
    { id: "independent", name: "Independent halves", partitionState: "closed" },
  ];
  topology.connections = [1, 2].flatMap(unit => [
    { ...cable, id: `input${unit}`, fromDeviceId: "laptop", fromUnit: unit, fromPort: "out", toDeviceId: "matrix", toPort: `in${unit}` },
    { ...cable, id: `combined${unit}`, fromDeviceId: "matrix", fromPort: `out${unit}`, fromInputPortIds: ["in1"], toDeviceId: "display", toPort: "in", toUnit: unit, operatingModeIds: ["combined"] },
    { ...cable, id: `independent${unit}`, fromDeviceId: "matrix", fromPort: `out${unit}`, fromInputPortIds: [`in${unit}`], toDeviceId: "display", toPort: "in", toUnit: unit, operatingModeIds: ["independent"] },
  ]);
  topology.signalRequirements = [1, 2].flatMap(unit => [
    { id: `share${unit}`, fromDeviceId: "laptop", fromUnit: 1, toDeviceId: "display", toUnit: unit, services: ["video"], operatingModeIds: ["combined"] },
    { id: `local${unit}`, fromDeviceId: "laptop", fromUnit: unit, toDeviceId: "display", toUnit: unit, services: ["video"], operatingModeIds: ["independent"] },
  ]);
  topology.signalExclusions = [1, 2].map(unit => ({
    id: `isolate${unit}`, fromDeviceId: "laptop", fromUnit: unit, toDeviceId: "display", toUnit: 3 - unit,
    services: ["video"], operatingModeIds: ["independent"],
  }));
  return topology;
}

function smallMeetingRoom() {
  const topology = createBlankProjectTopology();
  topology.locations = [{ id: "room", name: "Meeting room", type: "table" }];
  const usbPort = (id: string, direction: "input" | "output") =>
    ({ ...port(id, direction), connector: "USB-C", services: ["usb-2" as const] });
  topology.devices = [
    device("laptop", "source", 1, [port("out", "output"), usbPort("host", "input")]),
    device("display", "destination", 1, [port("in", "input")]),
    device("videobar", "other", 1, [usbPort("camera", "output")]),
  ];
  topology.connections = [
    { ...cable, id: "video", fromDeviceId: "laptop", fromPort: "out", toDeviceId: "display", toPort: "in" },
    { ...cable, id: "usb", fromDeviceId: "videobar", fromPort: "camera", toDeviceId: "laptop", toPort: "host", transport: "usb-data", services: ["usb-2"] },
  ];
  topology.signalRequirements = [
    { id: "share", fromDeviceId: "laptop", fromUnit: 1, toDeviceId: "display", toUnit: 1, services: ["video"] },
    { id: "call", fromDeviceId: "videobar", fromUnit: 1, toDeviceId: "laptop", toUnit: 1, services: ["usb-2"] },
  ];
  return topology;
}

const storeKey = "wingman-project-store-v1";

async function storedProjects(page: Page) {
  // Record the state before and after handoff, including an empty workspace.
  return page.evaluate((key) => {
    const stored = JSON.parse(localStorage.getItem(key) ?? "null") as { projects?: unknown; activeProjectId?: unknown } | null;
    return { projects: stored?.projects ?? null, activeProjectId: stored?.activeProjectId ?? null };
  }, storeKey);
}

async function openDraft(page: Page, environment: "huddle" | "divisible", topology: ReturnType<typeof createBlankProjectTopology>) {
  const now = new Date().toISOString();
  const small = environment === "huddle";
  const id = "route-review-" + environment;
  const title = small ? "Small meeting room route checks" : "Divisible boardroom route checks";
  const products = small
    ? [{ sku: "APO-VX20-UC-V2", quantity: 1, title: "Apollo display output and local USB host AV bar", category: "Presentation input, switching, USB host, camera audio and HDMI cable transport" }]
    : [{ sku: "MX-0808-KIT-V2", quantity: 1, title: "Local matrix routing with receiver kit", category: "Source input, switching, display outputs, control and HDBaseT cable transport" },
      { sku: "CAM-210-PTZ", quantity: 1, title: "Room camera", category: "USB camera" },
      { sku: "COM-MIC-HUB", quantity: 1, title: "Conferencing microphone hub", category: "Audio and USB host" }];
  const draft: StoredProject = {
    id, name: title, owner: "Browser test", stage: "Proposal Builder", status: "recommended",
    updated: "Just now", resumeTo: "/wingman/proposal", createdAt: now, updatedAt: now,
    productSelections: products,
    // These separate scope decisions are already documented on the test draft.
    unquotedDependencySkus: ["TBC-NHD-ENDPOINTS", "TBC-AV-NETWORK", "TBC-USB-TOPOLOGY", "TBC-AUDIO-HANDOFF", "TBC-CONTROL-HANDOFF"],
    discoveryBrief: {
      capturedPercent: 40, roomModel: {}, topology,
      discoveryConversation: [{ stepId: "opportunity", question: "Room purpose", answer: "Presentation", note: "Share slides", confirmed: false }],
      discoveryAnswers: { market: "corporate", environment, opportunity: "meeting",
        ...(small ? { scale: "single-small-room", "environment-inferred-scale": "single-small-room" } : {}),
        "network-path": "no-network-distribution", control: ["front-panel-remote"], "uc-purpose": small ? "video-conferencing" : "no-uc" },
    },
    proposal: { title, summary: "Share slides", sections: [], assumptions: ["Cable routes to measure"], updatedAt: now, approvalStatus: "draft", products },
  };
  await page.goto("/wingman");
  await page.evaluate(({ key, project }) => {
    localStorage.setItem("wingman-ui-mode-v1", "guided");
    localStorage.setItem(key, JSON.stringify({ activeProjectId: project.id, projects: [project] }));
  }, { key: storeKey, project: draft });
  const url = "/wingman/proposal?projectId=" + id + "&roomFlow=purpose";
  await page.goto(url);
  return { id, url };
}

async function reviewRoutes(page: Page) {
  await page.getByRole("button", { name: "Review open checks", exact: true }).click();
  await expect(page.getByRole("button", { name: "Export formatted DOCX", exact: true })).toBeDisabled();
  await page.getByRole("link", { name: "Review room routes", exact: true }).click();
  await expect(page.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "equipment");
  await expect(page.getByRole("alertdialog", { name: "Existing Discovery in progress" })).toHaveCount(0);
}

async function recordEvidence(page: Page, id: string) {
  const field = page.getByRole("textbox", { name: "Evidence for " + id, exact: true });
  await field.fill("Browser fixture evidence: " + id);
  await field.locator("xpath=ancestor::li[1]").getByRole("button", { name: "Record verified evidence" }).click();
}

async function saveToDraft(page: Page, draft: { id: string; url: string }, recordedCheck: string) {
  await page.getByRole("button", { name: "Save and return to proposal" }).click();
  await expect(page).toHaveURL(draft.url);
  const saved = await page.evaluate(({ key, id }) => {
    const projects: StoredProject[] = JSON.parse(localStorage.getItem(key) ?? "{}").projects ?? [];
    const original = projects.find(project => project.id === id);
    return { count: projects.filter(project => project.id.startsWith("route-review-")).length,
      status: original?.proposal?.approvalStatus,
      checks: original?.discoveryBrief?.topology?.technicalCheckRecords?.map(record => record.checkId) };
  }, { key: storeKey, id: draft.id });
  expect(saved).toMatchObject({ count: 1, status: "draft", checks: expect.arrayContaining([recordedCheck]) });
}

async function expectExportAvailable(page: Page) {
  await page.getByRole("button", { name: "Go to export", exact: true }).click();
  const word = page.getByRole("button", { name: "Export formatted DOCX", exact: true });
  await expect(word).toBeEnabled();
  await page.getByLabel("Document to export").selectOption("engineering");
  const download = page.waitForEvent("download", { timeout: 30000 });
  await word.click();
  const file = test.info().outputPath("room.docx");
  await (await download).saveAs(file);
  const doc = await JSZip.loadAsync(await readFile(file));
  const xml = await doc.file("word/document.xml")!.async("string");
  const small = page.url().includes("route-review-huddle");
  const destinations = xml.match(/Displays and destinations: Covered[^<]*/)?.[0];
  expect(destinations).toContain(small ? "APO-VX20-UC-V2" : "MX-0808-KIT-V2");
  expect(destinations).not.toMatch(/CAM-210-PTZ|COM-MIC-HUB|BY-OTHERS-DISCOVERY-AUDIO/);
  expect(xml.includes("Network infrastructure: Covered")).toBe(false);
  for (const sku of small ? ["APO-VX20-UC-V2"] : ["MX-0808-KIT-V2", "CAM-210-PTZ", "COM-MIC-HUB"]) {
    expect(xml.includes(sku), sku).toBe(true);
  }
}

test("project route review keeps the open room-size row after a reload", async ({ page }) => {
  await openDraft(page, "huddle", smallMeetingRoom());
  await reviewRoutes(page);
  await page.getByRole("button", { name: "Review room brief" }).click();
  const builder = page.getByTestId("discovery-room-wizard");
  await expect(builder.getByText(/This room covers one small room/)).toBeVisible();
  await builder.getByRole("button", { name: "Change room size" }).click();
  await expect(builder).toHaveAttribute("data-room-wizard-stage", "questions");
  const scaleHeading = builder.getByRole("heading", { name: "How big is the space people will use?" });
  await expect(scaleHeading).toBeVisible();
  await expect(builder.getByRole("button", { name: "Change room size" })).toHaveCount(0);

  await page.reload();
  await expect(page).toHaveURL(/\/wingman\/discovery\?projectId=route-review-huddle&routeReview=1&roomFlow=purpose$/);
  await expect(page.getByRole("alertdialog", { name: "Existing Discovery in progress" })).toHaveCount(0);
  const reloaded = page.getByTestId("discovery-room-wizard");
  await expect(reloaded).toHaveAttribute("data-room-wizard-stage", "questions");
  await expect(reloaded.getByRole("heading", { name: "How big is the space people will use?" })).toBeVisible();
  await expect(reloaded.getByRole("button", { name: "Change room size" })).toHaveCount(0);
});

test("small meeting room export waits for presentation and conferencing route evidence", async ({ page }) => {
  const draft = await openDraft(page, "huddle", smallMeetingRoom());
  await reviewRoutes(page);
  await page.getByRole("button", { name: "Review room brief" }).click();
  await recordEvidence(page, "compatibility-video");
  await saveToDraft(page, draft, "compatibility-video");

  await reviewRoutes(page);
  await page.getByRole("button", { name: "Review room brief" }).click();
  await expect(page.getByRole("textbox", { name: "Evidence for compatibility-video", exact: true }))
    .toHaveValue("Browser fixture evidence: compatibility-video");
  await recordEvidence(page, "compatibility-usb");
  await saveToDraft(page, draft, "compatibility-usb");
  await expectExportAvailable(page);
});

test("divisible boardroom export waits for combined routing and independent isolation evidence", async ({ page }) => {
  const draft = await openDraft(page, "divisible", boardroom());
  await reviewRoutes(page);
  await expect(page.getByRole("combobox", { name: "Partition state combined" })).toHaveValue("open");
  await expect(page.getByRole("combobox", { name: "Partition state independent" })).toHaveValue("closed");
  const matrixInputs = (id: string) => page.getByRole("combobox", { name: "Source output " + id, exact: true })
    .locator("xpath=ancestor::fieldset[1]").getByRole("listbox", { name: /Processor inputs/ });
  await matrixInputs("combined2").selectOption(["in2"]);
  await matrixInputs("independent2").selectOption(["in1", "in2"]);
  await page.getByRole("button", { name: "Review room brief" }).click();
  await expect(page.getByText(/No recorded route carries video.*Combined room/)).toBeVisible();
  await expect(page.getByText(/Signal isolation is not demonstrated.*Independent halves/)).toBeVisible();

  await page.getByRole("button", { name: "Edit room design" }).click();
  await matrixInputs("combined2").selectOption(["in1"]);
  await matrixInputs("independent2").selectOption(["in2"]);
  await page.getByRole("button", { name: "Review room brief" }).click();
  await expect(page.getByText(/No recorded route carries video.*Combined room/)).toHaveCount(0);
  await expect(page.getByText(/Signal isolation is not demonstrated.*Independent halves/)).toHaveCount(0);
  for (const id of ["input1", "input2", "combined1", "combined2", "independent1", "independent2"]) {
    await recordEvidence(page, "compatibility-" + id);
  }
  await recordEvidence(page, "processor-routing-matrix");
  await recordEvidence(page, "operating-mode-combined");
  await saveToDraft(page, draft, "operating-mode-combined");

  await reviewRoutes(page);
  await page.getByRole("button", { name: "Review room brief" }).click();
  await expect(page.getByRole("textbox", { name: "Evidence for operating-mode-combined", exact: true }))
    .toHaveValue("Browser fixture evidence: operating-mode-combined");
  await recordEvidence(page, "operating-mode-independent");
  await saveToDraft(page, draft, "operating-mode-independent");
  await expectExportAvailable(page);
});

test("template route review keeps the open room-size row after a reload", async ({ page }) => {
  await page.goto("/wingman");
  await page.evaluate(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    const now = new Date().toISOString();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    window.localStorage.setItem("wingman-custom-room-templates-v1", JSON.stringify([{
      id: "custom-huddle-row-template",
      name: "Huddle size row template",
      vertical: "Corporate",
      application: "Meeting room / boardroom",
      scale: "Single small room",
      summary: "Route review room-size reload check.",
      customTemplate: true,
      schemaVersion: 4,
      sourceTemplateId: "corporate-huddle-apollo",
      createdAt: now,
      updatedAt: now,
      discoveryAnswers: {
        market: "corporate", environment: "huddle", opportunity: "meeting-room",
        scale: "single-small-room", "environment-inferred-scale": "single-small-room",
      },
      discoveryNotes: {},
      bom: [],
      designNotes: [],
      assumptions: [],
      validationItems: [],
      upgradePaths: [],
    }]));
    window.localStorage.setItem("wingman:template-route-review:v1:custom-huddle-row-template", JSON.stringify({
      schemaVersion: 1,
      mode: "simple",
      locations: [{ id: "room", name: "Huddle room", type: "table" }],
      devices: [],
      connections: [],
    }));
  });
  await page.goto("/wingman/templates/custom-huddle-row-template");
  await page.getByRole("button", { name: "Open room builder" }).click();
  await expect(page).toHaveURL(/\/wingman\/discovery\?routeReview=1$/);
  const builder = page.getByTestId("discovery-room-wizard");
  await expect(builder).toHaveAttribute("data-room-wizard-stage", "equipment");
  await builder.getByRole("button", { name: "Review room brief" }).click();
  await builder.getByRole("button", { name: "Change room size" }).click();
  await expect(builder).toHaveAttribute("data-room-wizard-stage", "questions");
  await expect(builder.getByRole("heading", { name: "How big is the space people will use?" })).toBeVisible();
  await expect(builder.getByRole("button", { name: "Change room size" })).toHaveCount(0);

  await page.reload();
  await expect(page).toHaveURL(/\/wingman\/discovery\?routeReview=1$/);
  await expect(page.getByRole("alertdialog", { name: "Existing Discovery in progress" })).toHaveCount(0);
  const reloaded = page.getByTestId("discovery-room-wizard");
  await expect(reloaded).toHaveAttribute("data-room-wizard-stage", "questions");
  await expect(reloaded.getByRole("heading", { name: "How big is the space people will use?" })).toBeVisible();
  await expect(reloaded.getByRole("button", { name: "Change room size" })).toHaveCount(0);
  expect(await page.evaluate(() => ({
    snapshot: localStorage.getItem("wingman-discovery-snapshot-v3"),
    brief: localStorage.getItem("wingman-discovery-brief"),
  }))).toEqual({ snapshot: null, brief: null });
});

test("template handoff route review opens without a project and writes evidence back", async ({ page }) => {
  const routeReviewKey = "wingman:template-route-review:v1:corporate-boardroom-networkhd500";
  await page.goto("/wingman");
  await page.evaluate(() => localStorage.setItem("wingman-ui-mode-v1", "unguided"));
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({
    projects: [], proposalDrafts: [], activeProjectId: null,
  })), storeKey);
  await page.goto("/wingman/templates/corporate-boardroom-networkhd500");
  const projectStoreBefore = await storedProjects(page);
  const sharedDiscoveryBefore = await page.evaluate(() => ({
    snapshot: localStorage.getItem("wingman-discovery-snapshot-v3"),
    brief: localStorage.getItem("wingman-discovery-brief"),
  }));

  await page.getByRole("button", { name: "Open room builder" }).click();
  await expect(page).toHaveURL(/\/wingman\/discovery\?routeReview=1$/);
  await expect(page.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "equipment");
  await expect(page.getByRole("alertdialog", { name: "Existing Discovery in progress" })).toHaveCount(0);
  await expect(page.getByText("Pre-populated from template: Divisible Boardroom — One Screen per Half")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Partition state partition-open" })).toHaveValue("open");
  await expect(page.getByRole("combobox", { name: "Partition state partition-closed" })).toHaveValue("closed");

  await page.getByRole("button", { name: "Review room brief" }).click();
  await expect(page.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "review");
  await page.reload();
  await expect(page).toHaveURL(/\/wingman\/discovery\?routeReview=1$/);
  await expect(page.getByRole("alertdialog", { name: "Existing Discovery in progress" })).toHaveCount(0);
  await expect(page.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "review");
  await expect(page.getByText("Pre-populated from template: Divisible Boardroom — One Screen per Half")).toBeVisible();
  expect(await page.evaluate(() => ({
    snapshot: localStorage.getItem("wingman-discovery-snapshot-v3"),
    brief: localStorage.getItem("wingman-discovery-brief"),
  }))).toEqual(sharedDiscoveryBefore);

  await recordEvidence(page, "operating-mode-partition-open");
  await expect(page.getByText("Evidence recorded: Browser fixture evidence: operating-mode-partition-open")).toBeVisible();
  await page.getByRole("button", { name: "Save and return to proposal" }).click();

  await expect(page).toHaveURL(/\/wingman\/templates\/corporate-boardroom-networkhd500\?stage=blockers$/);
  await expect(page.getByRole("tab", { name: "Proposal", exact: true })).toHaveAttribute("aria-selected", "true");
  const blockers = page.getByTestId("template-preissue-panel-blockers");
  await expect(blockers).toBeVisible();
  await expect(blockers.getByText("Verify routes with the partition closed: Independent halves")).toBeVisible();
  await expect(blockers.getByText("Verify routes with the partition open: Combined boardroom")).toHaveCount(0);
  expect(await storedProjects(page)).toEqual(projectStoreBefore);

  const stored = await page.evaluate((key) => {
    return JSON.parse(localStorage.getItem(key) ?? "null") as {
      operatingModes?: Array<{ id: string }>;
      technicalCheckRecords?: Array<{ checkId: string; evidence: string }>;
    } | null;
  }, routeReviewKey);
  expect(stored?.operatingModes?.map((mode) => mode.id)).toEqual(["partition-open", "partition-closed"]);
  expect(stored?.technicalCheckRecords).toEqual(expect.arrayContaining([
    expect.objectContaining({ checkId: "operating-mode-partition-open", evidence: "Browser fixture evidence: operating-mode-partition-open" }),
  ]));
});

test("small meeting template handoff opens route review without a project and saves the review", async ({ page }) => {
  const routeReviewKey = "wingman:template-route-review:v1:corporate-huddle-apollo";
  await page.goto("/wingman");
  await page.evaluate(() => localStorage.setItem("wingman-ui-mode-v1", "unguided"));
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({
    projects: [], proposalDrafts: [], activeProjectId: null,
  })), storeKey);
  await page.goto("/wingman/templates/corporate-huddle-apollo");
  const projectStoreBefore = await storedProjects(page);

  await page.getByRole("button", { name: "Open room builder" }).click();
  await expect(page).toHaveURL(/\/wingman\/discovery\?routeReview=1$/);
  await expect(page.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "equipment");
  await expect(page.getByRole("alertdialog", { name: "Existing Discovery in progress" })).toHaveCount(0);
  await expect(page.getByText("Pre-populated from template: Corporate Huddle Room — Single-Screen BYOD")).toBeVisible();

  await page.getByRole("button", { name: "Review room brief" }).click();
  await expect(page.getByRole("heading", { name: "Technical evidence checks" })).toBeVisible();
  await page.getByRole("button", { name: "Save and return to proposal" }).click();

  await expect(page).toHaveURL(/\/wingman\/templates\/corporate-huddle-apollo\?stage=blockers$/);
  await expect(page.getByRole("tab", { name: "Proposal", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("template-preissue-panel-blockers")).toBeVisible();
  expect(await storedProjects(page)).toEqual(projectStoreBefore);

  const stored = await page.evaluate((key) => {
    return JSON.parse(localStorage.getItem(key) ?? "null") as { devices?: Array<{ id: string }> } | null;
  }, routeReviewKey);
  expect(stored?.devices?.length).toBeGreaterThan(0);
});
