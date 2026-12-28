import { expect, test } from "@playwright/test";

const scenarios = [
  ["teaching with KVM and touch", {
    opportunity: ["classroom"], "uc-purpose": ["no-uc"],
    usb: ["room-pc-uc", "remote-kvm", "interactive-usb"],
    "usb-kvm-operation": [], "usb-touch-operation": ["touch-fixed-host"],
  }],
  ["Teams with guest takeover", {
    opportunity: ["meeting-room"], "uc-purpose": ["video-conferencing"],
    "uc-platform": ["microsoft-teams-room", "byom-user-laptop"], "uc-camera": ["usb-ptz-camera"],
    usb: ["switchable-host-usb", "usb3-high-bandwidth-path", "interactive-usb"],
    "usb-peripheral-operation": ["share-room-camera"], "uc-microphones": ["no-microphones"],
  }],
  ["recording without calls", {
    opportunity: ["classroom"], "uc-purpose": ["recording-streaming"],
    "uc-camera": ["hdmi-ptz-camera"], "uc-camera-count": ["three-four-cameras"],
    "uc-multi-camera-path": ["multi-camera-non-ndi"],
  }],
  ["display speakers only", {
    opportunity: ["classroom"], "uc-purpose": ["no-uc"],
    audio: ["display-audio"], control: ["no-user-control"],
  }],
  ["networked room with third-party control", {
    opportunity: ["meeting-room"],
    "source-device-workflows": [],
    control: ["third-party-control"], "control-operation": ["control-source-display"],
    "remote-management": ["manage-status-alerts"], "network-path": ["corporate-av-vlan"],
  }],
] as const;

test.use({ reducedMotion: "reduce" });

test("uses venue coverage and screen counts for a sports bar", async ({ page }) => {
  await page.goto("/wingman/discovery?interview=1");
  await page.getByTestId("discovery-browse-room-templates").click();
  await page.getByTestId("discovery-market-hospitality").click();
  await page.getByTestId("discovery-environment-sports").click();
  await page.getByTestId("discovery-answer-room-questions").click();
  // Sports venues infer one viewing area, so the guided interview skips scale
  // and starts at the first open question.
  const sourceQuestion = page.locator('[data-guided-question-id="source-device-workflows"]');
  await expect(sourceQuestion).toBeVisible();
  await expect(page.locator('[data-guided-question-id="scale"]')).toHaveCount(0);
  await expect(page.getByText(/The room from your answers:/)).toContainText("One viewing area");
  // Coverage stays editable in the standard questions; change it there, then
  // return to the guided interview for the screen-count flow.
  await page.getByRole("button", { name: "Back to room questions" }).click();
  await expect(page.getByTestId("discovery-essential-capture")).toBeVisible();
  await expect(page.getByText(/This room covers one viewing area/)).toBeVisible();
  await page.getByRole("button", { name: "Change room size" }).click();
  const coverage = page.getByTestId("discovery-brief-question-scale");
  await expect(coverage.getByRole("heading", { name: "Which areas of the bar or venue need AV?" })).toBeVisible();
  await expect(coverage.getByText(/single small room|single large room/i)).toHaveCount(0);
  await coverage.getByText("Several viewing areas", { exact: true }).click();
  await expect(coverage.locator('[data-answer-value="multi-room"]')).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "See all room questions" }).click();
  await expect(sourceQuestion).toBeVisible();
  await expect.poll(async () => page.evaluate(() => {
    const answers = JSON.parse(localStorage.getItem("wingman-discovery-snapshot-v3") ?? "{}").state?.answers ?? {};
    return { scale: answers.scale, inferredScale: answers["environment-inferred-scale"] ?? null };
  })).toEqual({ scale: "multi-room", inferredScale: null });
  const primary = page.locator('[data-guided-question-id="primary-display"]');
  const repeaters = page.locator('[data-guided-question-id="repeater-displays"]');
  const displays = page.locator('[data-guided-question-id="displays"]');
  const current = page.locator("[data-guided-question-id]");
  for (let step = 0; step < 12 && !(await primary.isVisible()); step += 1) {
    const id = await current.getAttribute("data-guided-question-id");
    await page.getByRole("button", { name: "Next question", exact: true }).click();
    await expect(page.locator(`[data-guided-question-id="${id}"]`)).toBeHidden();
  }
  await primary.locator('[data-guided-answer-value="single-large-flat-panel"]').click();
  await repeaters.locator('[data-guided-answer-value="no-repeater-displays"]').click();
  await displays.locator('[data-guided-answer-value="one-display"]').click();
  for (const question of [displays, repeaters, primary]) {
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(question).toBeVisible();
  }
  const twoMainScreens = primary.locator('[data-guided-answer-value="dual-large-flat-panels"]');
  const review = page.getByRole("alert", { name: "This change affects earlier answers" });
  await twoMainScreens.click();
  await expect(review).toContainText("Previously selected 1 display / output");
  await review.getByRole("button", { name: "Keep current answers" }).click();
  await expect(primary.locator('[data-guided-answer-value="single-large-flat-panel"]')).toHaveAttribute("aria-pressed", "true");
  await twoMainScreens.click();
  await review.getByRole("button", { name: "Apply change" }).click();
  await expect(repeaters).toBeVisible();
  await page.getByRole("button", { name: "Next question", exact: true }).click();
  await expect(displays.locator('[data-guided-answer-value="one-display"]')).toHaveCount(0);
});

for (const [name, choices] of scenarios) {
  test(`The full room interview builds a draft for ${name}`, async ({ page }) => {
    await page.goto("/wingman/discovery?interview=1");
    await page.getByTestId("discovery-start-blank-design").click();
    const questionSelector = "[data-guided-question-id]";
    const question = page.locator(questionSelector);
    const finish = page.getByRole("button", { name: "See recommended products", exact: true });
    const selections: Record<string, readonly string[]> = {
      ...choices, scale: [name.includes("Teams") ? "single-small-room" : "single-large-room"], "primary-display": ["single-large-flat-panel"],
      displays: ["one-display"], "repeater-displays": ["no-repeater-displays"],
      "signal-standard": ["1080p-standard-hdmi"],
    };
    const seen = new Set<string>();
    const supportNote = "Site IT handles approved device alerts.";
    const expectedControlNote = "Site AV owns programming and testing.";
    for (let step = 0; step < 60 && await question.isVisible(); step += 1) {
      const id = await question.getAttribute("data-guided-question-id");
      if (!id) throw new Error("Discovery did not identify the active question");
      if (id === "scale") {
        await page.getByTestId("ui-mode-expert").click();
        await page.getByTestId("ui-mode-focused").click();
        await expect(question).toHaveAttribute("data-guided-question-id", "scale");
        await page.goto("/wingman/discovery?resume=project&interview=1");
        await expect(question).toHaveAttribute("data-guided-question-id", "scale");
        const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem("wingman-discovery-snapshot-v3") ?? "{}"));
        expect(snapshot.state.answers.opportunity).toBe(choices.opportunity[0]);
      }
      expect(seen.has(id), `Repeated question ${id}`).toBe(false);
      seen.add(id);
      if (id === "remote-management" && name.includes("third-party")) {
        await question.getByRole("textbox", { name: "Anything else to remember (optional)" }).fill(supportNote);
      }
      if (id === "control-operation") {
        await question.getByRole("textbox", { name: "Anything else to remember (optional)" }).fill(expectedControlNote);
      }
      if (id === "source-device-workflows") {
        const listDevices = question.getByRole("button", { name: "List each device and where it sits", exact: true });
        if (await listDevices.isVisible()) await listDevices.click();
        const fixed = ["room-pc-uc-source", "Fixed room PC", "room-rack", "hdmi"];
        const wired = [
          ["user-laptops", "Guest table USB-C", "table", "usb-c"],
          ["user-laptops", "Guest wall HDMI", "display-wall", "hdmi"],
        ];
        const campus = ["avoip-feed-in", "Campus network feed", "network", "shared-ip-network"];
        const sources = name.includes("third-party") ? [fixed, ...wired, campus]
          : name.includes("recording") ? [fixed, ...wired, campus,
              ["teaching-visualisers", "Document camera", "lectern", "hdmi"],
              ["signage-media-players", "Media player", "central-rack", "hdmi"]]
          : name.includes("Teams") ? [fixed, ...wired]
          : name.includes("teaching with KVM") ? [fixed, ["operational-workstations", "Teaching workstation", "central-rack", "displayport"]] : [];
        for (const [index, [type, title, position, connector]] of sources.entries()) {
          await question.getByRole("button", { name: "Add device or feed", exact: true }).click();
          const row = question.getByRole("group", { name: `Source input ${index + 1}` });
          await row.getByLabel("Device or feed", { exact: true }).selectOption(type);
          await row.getByLabel("Name", { exact: true }).fill(title);
          await row.getByLabel("Position", { exact: true }).selectOption(position);
          await row.getByLabel("Connection", { exact: true }).selectOption(connector);
          if (position === "table" && name.includes("third-party")) {
            await row.getByLabel("Connection", { exact: true }).selectOption("desk-box");
            const box = row.getByRole("group", { name: "What should the table box provide?" });
            await expect(box.getByLabel("Video connections")).toHaveValue("usb-c");
            await box.getByLabel("Video connections").selectOption("both");
            await box.getByLabel("Use room USB devices from the laptop?").selectOption("yes");
            await box.getByLabel("Charge the laptop over USB-C?").selectOption("yes");
            await expect(box.getByLabel("Mains power supply").getByRole("option", { name: "Schuko socket in the floor box" })).toHaveCount(1);
            await box.getByLabel("Mains power supply").selectOption("uk");
            await box.getByLabel("Cable management").selectOption("both");
          }
          if (position === "display-wall") {
            await expect(row.getByLabel("Connection", { exact: true }).locator('option[value="desk-box"]')).toHaveCount(0);
          }
        }
        if (sources.length > 1) {
          const earlier = question.locator(".wm-room-input-row").first();
          const summary = earlier.locator("summary");
          await expect(summary).toContainText("Fixed room PC · Room equipment rack · HDMI");
          await expect(earlier.getByLabel("Device or feed", { exact: true })).toBeHidden();
          await summary.click();
          await expect(earlier.getByLabel("Name", { exact: true })).toHaveValue("Fixed room PC");
        }
        if (name.includes("third-party")) {
          await question.getByRole("button", { name: "Add device or feed", exact: true }).click();
          const chooser = question.getByRole("group", { name: "Source input 5" }).getByLabel("Device or feed", { exact: true });
          await expect(chooser.locator('optgroup[label="Fixed room devices"] option[value="cameras-production"]')).toHaveCount(1);
          await chooser.selectOption("teams-mtr-in");
          const feed = question.getByRole("group", { name: "Output feed 5" });
          await expect(feed.getByLabel("Name", { exact: true })).toHaveValue("Room AV → Teams Room input");
          await feed.getByLabel("Position", { exact: true }).selectOption("room-rack");
          await feed.getByLabel("Connection", { exact: true }).selectOption("hdmi");
        }
      }
      if (id === "uc-camera-count" && name.includes("recording")) {
        await question.getByLabel("Exact count if known").fill("3");
      }
      if (id === "usb-kvm-operation" && name === "teaching with KVM and touch") {
        await question.getByLabel("Where will the keyboard and mouse be used?").selectOption("Lectern");
        await question.getByLabel("Which computer should they control?").selectOption("Fixed room PC");
        await expect(question.getByText("When they switch computers", { exact: false })).toHaveCount(0);
        await question.getByRole("button", { name: "Add another computer" }).click();
        await question.getByLabel("Additional computer").selectOption("Teaching workstation");
        await question.getByRole("button", { name: "Add computer", exact: true }).click();
        await question.getByLabel("When they switch computers, what should happen to the picture?").selectOption("kvm-video-follows");
      }
      if (id === "locations-connections" && name === "teaching with KVM and touch") {
        const planning = question.getByRole("region", { name: "Physical layout and cable planning" });
        const positions = planning.getByRole("combobox", { name: /^Position for / });
        for (const position of await positions.all()) await position.selectOption({ index: 1 });
        const cable = planning.getByRole("group", { name: /Main display/ }).first();
        await cable.getByLabel("Planned transport").selectOption("unknown");
        await cable.getByLabel("Installed route (m)").fill("24");
        await cable.getByLabel("Route basis").fill("Via the ceiling tray");
        await expect(cable).toContainText("Planning option: HDBaseT");
        await cable.getByRole("button", { name: "Use planning option" }).click();
        await expect(cable.getByLabel("Planned transport")).toHaveValue("hdbaset-3");
      }
      if (id === "usb") {
        const speedSummary = question.getByText("USB speed and cable length (optional)", { exact: true });
        if (await speedSummary.isVisible()) await speedSummary.click();
      }
      const values = selections[id] ?? [];
      const multiple = await question.getAttribute("data-guided-multiple") === "true";
      for (const value of values) {
        const disclosure = question.locator(`details:has([data-guided-answer-value="${value}"])`);
        if ((await disclosure.count()) > 0 && (await disclosure.first().getAttribute("open")) === null) {
          await disclosure.first().locator("summary").click();
        }
        await question.locator(`[data-guided-answer-value="${value}"]`).click();
      }
      if (multiple || values.length === 0) await page.getByRole("button", { name: "Next question", exact: true }).click();
      await expect(page.locator(`[data-guided-question-id="${id}"]`)).toBeHidden();
    }
    for (const id of Object.keys(choices)) expect(seen.has(id), `Missing question ${id}`).toBe(true);
    const brief = await page.evaluate(() => JSON.parse(localStorage.getItem("wingman-discovery-brief") ?? "{}"));
    if (name === "teaching with KVM and touch") {
      expect(brief.topology.connections).toEqual(expect.arrayContaining([
        expect.objectContaining({ lengthMetres: 24, lengthMode: "estimated", estimateReason: "Via the ceiling tray", transport: "hdbaset-3" }),
      ]));
      expect(brief.roomModel.usbDeviceBehaviour).toEqual(expect.arrayContaining(["Keyboard and mouse at Lectern", "Controls Fixed room PC", "Controls Teaching workstation"]));
      expect(brief.roomModel.cableSchedule.join(" ")).toContain("24 m estimated | basis: Via the ceiling tray");
    }
    if (name.includes("Teams")) expect(brief.roomModel.sourceCount).toBe("3");
    if (name.includes("recording")) {
      expect(brief.roomModel.sourceCount).toBe("6");
      expect(brief.topology.devices.find((device: { id: string }) => device.id === "device-camera").quantity).toBe(3);
      expect(brief.topology.connections.filter((route: { fromDeviceId: string; toDeviceId: string }) =>
        route.fromDeviceId === "device-camera" && route.toDeviceId === "device-camera-routing-bridge")).toHaveLength(3);
    }
    if (name === "display speakers only") expect(brief.roomModel.audioDesign.requiredScope).toHaveLength(0);
    if (name.includes("third-party")) {
      expect(brief.roomModel.remoteManagementDetails).toBe(supportNote);
      expect(brief.roomModel.sourceCount).toBe("4");
      expect(brief.roomModel.deskBoxRequirements).toEqual([
        "Guest table USB-C — In-desk connection box · HDMI and USB-C video · Yes, connect room USB devices · USB-C laptop charging · UK socket in the floor box · Retractable leads and under-table cable management",
      ]);
      expect(brief.missingInformation).toEqual(expect.arrayContaining([
        expect.stringContaining("Verify the mains outlet location, socket type and matching power lead"),
      ]));
      const table = brief.topology.devices.find((device: { name: string }) => device.name === "Guest table USB-C");
      const tableVideo = brief.topology.connections.find((connection: { fromDeviceId: string; fromPort?: string }) =>
        connection.fromDeviceId === table.id && connection.fromPort === "output");
      expect(tableVideo).toMatchObject({ toDeviceId: `encoder-${table.id}`, transport: "hdmi" });
      const tableUsb = brief.topology.connections.find((connection: { fromDeviceId: string; fromPort?: string }) =>
        connection.fromDeviceId === table.id && connection.fromPort === "usb-host");
      expect(tableUsb).toMatchObject({ toDeviceId: "device-system-core", services: ["usb-2"] });
      expect(["usb-data", "usb-extender"]).toContain(tableUsb?.transport);
      const outputFeed = brief.topology.devices.find((device: { name: string }) => device.name === "Room AV → Teams Room input");
      expect(outputFeed).toMatchObject({ signalRole: "destination" });
      expect(brief.topology.connections).toEqual(expect.arrayContaining([
        expect.objectContaining({ fromDeviceId: "device-system-core", toDeviceId: outputFeed.id, toPort: "input" }),
      ]));
      expect(brief.topology.devices.map((device: { name: string }) => device.name)).toEqual(expect.arrayContaining(["Guest table USB-C", "Guest wall HDMI"]));
      expect(brief.roomModel.cableSchedule.join(" ")).toContain("Guest wall HDMI");
      expect(brief.roomModel.controlIntegration).toBe(expectedControlNote);
    }
    await finish.click();
    await page.getByRole("tab", { name: /Handoff/ }).click();
    await page.getByRole("button", { name: "Build AV proposal draft" }).click();
    await expect(page.locator(".wm-proposal-route-page")).toContainText("Draft saved");
    if (name.includes("third-party")) {
      await page.getByRole("button", { name: /Requirements review/ }).click();
      await expect(page.getByRole("link", { name: "Edit Table BYOD connection in Discovery" }))
        .toContainText(brief.roomModel.deskBoxRequirements[0]);
    }
  });
}
