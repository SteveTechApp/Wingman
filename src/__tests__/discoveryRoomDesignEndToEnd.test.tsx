import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { readProjectStore, type StoredDiscoveryBrief } from "@/wingman2/data/projectStore";
import { UiModeProvider } from "@/wingman2/data/uiMode";
import { DISCOVERY_SNAPSHOT_KEY, discoveryBriefToFinderNeed } from "@/wingman2/data/workflowHandoff";
import { buildSystemDesign } from "@/wingman2/lib/discoverySystemDesign";
import { clearProductIntelligenceIndexCache } from "@/wingman2/lib/productIntelligenceIndexCache";
import { loadRecommendationsDecisionBoundary } from "@/wingman2/lib/recommendationsDecisionBoundary";
import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";
import type { DiscoveryAnswers } from "@/wingman2/pages/discovery/discoveryTypes";
import { RecommendationsPage } from "@/wingman2/pages/RecommendationsPage";

beforeAll(() => {
  vi.stubGlobal("fetch", vi.fn(async (request: string | URL | Request) => {
    const path = String(request);
    if (path.startsWith("/product-intelligence-")) {
      return new Response(readFileSync(join(process.cwd(), "public", path), "utf8"));
    }
    return Response.json({ records: [] });
  }));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.localStorage.setItem("wingman-ui-mode-v1", "guided");
  clearProductIntelligenceIndexCache();
});

async function renderDiscovery(answers: DiscoveryAnswers) {
  const savedAt = new Date().toISOString();
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: { answers },
    brief: { savedAt, capturedPercent: 20 },
    savedAt,
  }));
  render(
    <MemoryRouter initialEntries={["/wingman/discovery?resume=project"]}>
      <UiModeProvider>
        <Routes>
          <Route path="/wingman/discovery" element={<DiscoveryPage />} />
          <Route path="/wingman/recommendations" element={<RecommendationsPage />} />
        </Routes>
      </UiModeProvider>
    </MemoryRouter>,
  );
  await screen.findByTestId("discovery-essential-capture");
}

function question(id: string) {
  return screen.queryByTestId(`discovery-brief-question-${id}`);
}

function choose(id: string, value: string) {
  const container = screen.getByTestId(`discovery-brief-question-${id}`);
  const option = container.querySelector<HTMLElement>(`[data-answer-value="${value}"]`);
  if (!option) {
    const options = [...container.querySelectorAll<HTMLElement>("[data-answer-value]")]
      .map(item => item.dataset.answerValue);
    throw new Error(`Option ${value} is not available in ${id}: ${options.join(", ")}`);
  }
  fireEvent.click(option);
}

function advanceTo(id: string) {
  for (let step = 0; step < 40; step++) {
    if (question(id)) return;
    const next = screen.queryByTestId("discovery-simple-next");
    if (!next) {
      const current = screen.queryByTestId(/^discovery-brief-question-/);
      throw new Error(`Cannot advance to ${id}; current question is ${current?.getAttribute("data-testid") ?? "unknown"}`);
    }
    fireEvent.click(next);
  }
  throw new Error(`Question ${id} was not reached`);
}

async function openRecommendationBuild() {
  fireEvent.click(screen.getByRole("button", { name: "Check answers", exact: true }));
  fireEvent.click(screen.getByRole("button", { name: "See recommended products" }));
  await screen.findByRole("tab", { name: /Build/ }, { timeout: 8000 });
  fireEvent.click(screen.getByRole("tab", { name: /Build/ }));
  const build = await screen.findByRole("region", { name: "What the complete solution needs" }, { timeout: 8000 });
  expect(build).toBeVisible();
  return build;
}

function savedBrief(): StoredDiscoveryBrief {
  const store = readProjectStore();
  const project = store.projects.find(item => item.id === store.activeProjectId) ?? store.projects[0];
  if (!project?.discoveryBrief) throw new Error("Discovery did not save a room brief");
  return project.discoveryBrief;
}

function buildText(build: HTMLElement) {
  return build.textContent ?? "";
}

function cardText(build: HTMLElement) {
  return within(build).getAllByRole("article").map(article => article.textContent ?? "").join("\n");
}

async function waitForBuildText(build: HTMLElement, text: string | RegExp) {
  await waitFor(() => expect(build).toHaveTextContent(text), { timeout: 8000 });
}

async function walkMeetingRoomWithFixedAndByodDevices(usbChoice: "byod-byom" | "no-usb") {
  await renderDiscovery({ market: "corporate", environment: "meeting", opportunity: "meeting-room" });

  choose("source-device-workflows", "room-pc-uc-source");
  choose("source-device-workflows", "user-laptops");
  fireEvent.click(screen.getByText("Other devices and feeds"));
  choose("source-device-workflows", "signage-media-players");
  fireEvent.click(screen.getByRole("button", { name: "List each device and where it sits" }));

  const rowTypes = screen.getAllByLabelText("Device or feed").map(input => (input as HTMLSelectElement).value);
  const names: Record<string, string> = {
    "room-pc-uc-source": "Finance room PC",
    "signage-media-players": "Lobby signage player",
    "user-laptops": "Visitor laptop",
  };
  for (const type of Object.keys(names)) {
    const index = rowTypes.indexOf(type);
    expect(index, `Expected a recorded row for ${type}`).toBeGreaterThanOrEqual(0);
    fireEvent.change(screen.getAllByLabelText("Name")[index], { target: { value: names[type] } });
    fireEvent.change(screen.getAllByLabelText("Position")[index], {
      target: { value: type === "user-laptops" ? "table" : "room-rack" },
    });
    fireEvent.change(screen.getAllByLabelText("Connection")[index], {
      target: { value: type === "user-laptops" ? "usb-c" : "hdmi" },
    });
  }

  advanceTo("byod-connection-points");
  fireEvent.click(screen.getByText("Other laptop connections"));
  choose("byod-connection-points", "byod-usbc-input");
  choose("byod-connection-points", "byod-usbc-mst");
  choose("byod-connection-points", "byod-wireless-receiver");

  advanceTo("wireless-presentation-operation");
  choose("wireless-presentation-operation", "button-dongle-workflow");

  advanceTo("primary-display");
  choose("primary-display", "single-large-flat-panel");
  advanceTo("repeater-displays");
  choose("repeater-displays", "no-repeater-displays");
  advanceTo("display-behaviour");
  if (question("display-behaviour")) choose("display-behaviour", "same-content-all-displays");
  advanceTo("signal-standard");
  choose("signal-standard", "1080p-standard-hdmi");
  advanceTo("uc-purpose");
  choose("uc-purpose", "no-uc");
  advanceTo("usb");
  choose("usb", usbChoice);

  return openRecommendationBuild();
}

async function walkDivisibleRoom(modes: Array<{ name: string; state: "open" | "closed" }>) {
  await renderDiscovery({ market: "corporate", environment: "divisible", opportunity: "meeting-room" });

  choose("source-device-workflows", "room-pc-uc-source");
  choose("source-device-workflows", "operational-workstations");

  advanceTo("primary-display");
  choose("primary-display", "dual-large-flat-panels");
  advanceTo("repeater-displays");
  choose("repeater-displays", "no-repeater-displays");
  advanceTo("display-behaviour");
  if (question("display-behaviour")) choose("display-behaviour", "same-content-all-displays");
  advanceTo("signal-standard");
  choose("signal-standard", "1080p-standard-hdmi");
  advanceTo("uc-purpose");
  choose("uc-purpose", "no-uc");
  advanceTo("usb");
  choose("usb", "room-pc-uc");
  advanceTo("audio");
  choose("audio", "display-audio");

  advanceTo("locations-connections");
  fireEvent.click(screen.getByText("Record devices and cable routes (optional)"));
  fireEvent.click(screen.getByText("Add positions, devices and connections"));
  for (const mode of modes) {
    fireEvent.change(screen.getByLabelText("New operating mode name"), { target: { value: mode.name } });
    fireEvent.click(screen.getByRole("button", { name: "Add operating mode" }));
    const states = screen.getAllByRole("combobox", { name: /^Partition state / });
    fireEvent.change(states.at(-1)!, { target: { value: mode.state } });
  }

  advanceTo("site-survey");
  advanceTo("network-path");
  choose("network-path", "dedicated-av-lan");
  advanceTo("avoip-profile");
  choose("avoip-profile", "networkhd-500");

  return openRecommendationBuild();
}

function modeSummary(modes: Array<{ name: string; state: "open" | "closed" }>) {
  return modes.map(mode => `${mode.name} (${mode.state})`).join(", ");
}

describe("Discovery room design end to end", () => {
  it("walks fixed devices, BYOD USB-C/MST and wireless UC with APO-DG2 into recommendations and system design", async () => {
    const build = await walkMeetingRoomWithFixedAndByodDevices("byod-byom");

    const brief = savedBrief();
    expect(brief.roomModel?.fixedRoomDevices).toEqual(["Finance room PC", "Lobby signage player"]);
    expect(brief.roomModel?.visitorByodDevices).toEqual(["Visitor laptop"]);
    expect(brief.roomModel?.laptopConnectionMethods).toEqual([
      "byod-usbc-input",
      "byod-usbc-mst",
      "byod-wireless-receiver",
    ]);
    expect(brief.roomModel?.usbGuestHostShared).toBe(true);
    expect(brief.roomModel?.usbOwnershipKnown).toBe(true);

    const design = buildSystemDesign(brief);
    const switching = design.slots.find(slot => slot.kind === "presentation-core")
      ?? design.slots.find(slot => slot.kind === "matrix");
    expect(switching?.derivedFrom.join(" ")).toMatch(
      /Device scope: fixed room devices \[Finance room PC, Lobby signage player\]; visitor BYOD devices \[Visitor laptop\]/,
    );
    expect(switching?.derivedFrom.join(" ")).toMatch(
      /Wireless workflow: wireless UC\/BYOM using room USB peripherals; plug-in dongle requested \(APO-DG2 is a dongle accessory, not a standalone receiver\)/,
    );
    expect(switching?.derivedFrom.join(" ")).toMatch(/Visitor laptops use fixed room USB devices/);
    expect(design.openQuestions.join(" ")).toMatch(/Confirm laptop and display MST support/);
    expect(design.openQuestions.join(" ")).toMatch(/USB-C MST is display routing, not USB device switching/);
    expect(design.openQuestions.join(" ")).toMatch(/Wireless UC\/BYOM: confirm a compatible wireless host core/);
    expect(design.openQuestions.join(" ")).toMatch(/APO-DG2 is a dongle accessory, not a standalone receiver/);

    const boundary = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(boundary.marketReference?.title).toBe("Meeting room with wireless UC (BYOM) and wired sharing");
    expect(boundary.marketReference?.signalPath).toMatch(/wireless host core for room USB peripherals/);
    expect(boundary.marketReference?.signalPath).toMatch(/add APO-DG2 dongles only for the confirmed button workflow/);
    expect(boundary.systemSlots.find(entry => entry.slot.kind === "presentation-core")?.candidates[0]?.sku)
      .toBe("SW-640L-TX-W");

    const title = "Meeting room with wireless UC (BYOM) and wired sharing";
    await waitForBuildText(build, title);
    await waitForBuildText(build, "SW-640L-TX-W");
    expect(within(build).getByText(title, { exact: true })).toBeVisible();
    expect(within(build).getByText(/wireless host core for room USB peripherals/)).toBeVisible();
    expect(within(build).getByText(/add APO-DG2 dongles only for the confirmed button workflow/)).toBeVisible();
    expect(cardText(build)).toMatch(
      /Device scope: fixed room devices \[Finance room PC, Lobby signage player\]; visitor BYOD devices \[Visitor laptop\]/,
    );
    expect(cardText(build)).toMatch(
      /Wireless workflow: wireless UC\/BYOM using room USB peripherals; plug-in dongle requested \(APO-DG2 is a dongle accessory, not a standalone receiver\)/,
    );
    expect(within(build).getByText(/Confirm laptop and display MST support/)).toBeVisible();
    expect(within(build).getByText(/USB-C MST is display routing, not USB device switching/)).toBeVisible();
    expect(within(build).getByText(/Wireless UC\/BYOM: confirm a compatible wireless host core/)).toBeVisible();
  });

  it("keeps wireless presentation-only sharing distinct from wireless UC on the same room devices", async () => {
    const build = await walkMeetingRoomWithFixedAndByodDevices("no-usb");

    const brief = savedBrief();
    expect(brief.roomModel?.usbGuestHostShared).toBe(false);
    expect(brief.roomModel?.usbOwnershipKnown).toBe(true);

    const design = buildSystemDesign(brief);
    const switching = design.slots.find(slot => slot.kind === "presentation-core")
      ?? design.slots.find(slot => slot.kind === "matrix");
    expect(switching?.derivedFrom.join(" ")).toMatch(
      /Wireless workflow: presentation-only wireless sharing; plug-in dongle requested \(APO-DG2 is a dongle accessory, not a standalone receiver\)/,
    );
    expect(switching?.derivedFrom.join(" ")).not.toMatch(/Visitor laptops use fixed room USB devices/);
    expect(design.openQuestions.join(" ")).not.toMatch(/Wireless UC\/BYOM: confirm a compatible wireless host core/);
    expect(design.openQuestions.join(" ")).toMatch(/Confirm laptop and display MST support/);

    const boundary = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(boundary.marketReference?.title).toBe("Meeting room with wired and wireless presentation");
    expect(boundary.marketReference?.signalPath).toMatch(/No fixed room USB devices are assumed unless Discovery confirms the visitor laptop uses them/);
    expect(boundary.marketReference?.checks.join(" ")).toMatch(/Confirm wireless sharing is presentation-only/);
    expect(boundary.marketReference?.checks.join(" ")).toMatch(/APO-DG2 dongle compatibility with SW-640L-TX-W/);
    expect(boundary.systemSlots.find(entry => entry.slot.kind === "presentation-core")?.candidates[0]?.sku)
      .toBe("SW-640L-TX-W");

    const title = "Meeting room with wired and wireless presentation";
    await waitForBuildText(build, title);
    await waitForBuildText(build, "SW-640L-TX-W");
    expect(within(build).getByText(title, { exact: true })).toBeVisible();
    expect(within(build).getByText(/No fixed room USB devices are assumed unless Discovery confirms the visitor laptop uses them/)).toBeVisible();
    expect(within(build).getByText(/Confirm wireless sharing is presentation-only/)).toBeVisible();
    expect(cardText(build)).toMatch(
      /Wireless workflow: presentation-only wireless sharing; plug-in dongle requested \(APO-DG2 is a dongle accessory, not a standalone receiver\)/,
    );
    expect(buildText(build)).not.toContain("Meeting room with wireless UC (BYOM) and wired sharing");
    expect(buildText(build)).not.toContain("Wireless UC/BYOM: confirm a compatible wireless host core");
    expect(buildText(build)).not.toContain("Visitor laptops use fixed room USB devices");
  });

  it("walks a two-way divisible room with separate and combined modes into recommendations and system design", async () => {
    const modes = [
      { name: "Left room (partition closed)", state: "closed" as const },
      { name: "Right room (partition closed)", state: "closed" as const },
      { name: "Combined room (partition open)", state: "open" as const },
    ];
    const build = await walkDivisibleRoom(modes);
    const summary = modeSummary(modes);

    const brief = savedBrief();
    expect(brief.topology?.operatingModes?.map(mode => [mode.name, mode.partitionState])).toEqual(
      modes.map(mode => [mode.name, mode.state]),
    );

    const design = buildSystemDesign(brief);
    expect(design.architecture).toBe("avoip");
    expect(design.slots.some(slot => slot.kind === "presentation-core" || slot.kind === "matrix")).toBe(false);
    expect(design.openQuestions.join(" ")).toMatch(/Divisible room modes are recorded: verify source, display, USB and audio isolation/);
    expect(design.openQuestions.join(" ")).not.toMatch(/Multi-way divisible room/);

    const boundary = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(boundary.marketReference?.title).toBe("Divisible meeting room");
    expect(boundary.marketReference?.source).toBe("WyreStorm Corporate Solutions, PDF page 11");
    expect(boundary.marketReference?.networkSeries).toBe("500");
    expect(boundary.marketReference?.checks.join(" ")).toMatch(new RegExp(`Operating modes recorded: ${summary.replace(/[()]/g, "\\$&")}`));
    expect(boundary.marketReference?.checks.join(" ")).toMatch(/Synergy Flow SYN-CTL-FL10 \+ SYN-TP10-B/);
    expect(boundary.marketReference?.checks.join(" ")).not.toMatch(/including each partition individually for this multi-way room/);
    expect(boundary.systemSlots.map(entry => [entry.slot.kind, entry.candidates[0]?.sku, entry.slot.quantity])).toEqual([
      ["avoip-encoder", "NHD-510-TX", 2],
      ["avoip-decoder", "NHD-500-RX-V2", 2],
      ["avoip-control", "NHD-CTL-PRO-V2", 1],
    ]);

    await waitForBuildText(build, "Divisible meeting room");
    await waitForBuildText(build, "NHD-510-TX");
    expect(within(build).getByText("Divisible meeting room", { exact: true })).toBeVisible();
    expect(within(build).getByText(new RegExp(`Operating modes recorded: ${summary.replace(/[()]/g, "\\$&")}`))).toBeVisible();
    expect(cardText(build)).toContain("NHD-510-TX");
    expect(cardText(build)).toContain("NHD-500-RX-V2");
    expect(cardText(build)).toContain("NHD-CTL-PRO-V2");
    expect(within(build).getByText(/Synergy Flow SYN-CTL-FL10 \+ SYN-TP10-B/)).toBeVisible();
    expect(within(build).getByText(/Divisible room modes are recorded: verify source, display, USB and audio isolation/)).toBeVisible();
    expect(buildText(build)).not.toContain("Multi-way divisible room: map video, USB, audio and control for every individual partition");
  }, 60_000);

  it("walks a three-way divisible room with each partition and combined mode into recommendations and system design", async () => {
    const modes = [
      { name: "Left room (partition closed)", state: "closed" as const },
      { name: "Centre room (partition closed)", state: "closed" as const },
      { name: "Right room (partition closed)", state: "closed" as const },
      { name: "Left and centre rooms (partition open)", state: "open" as const },
      { name: "Centre and right rooms (partition open)", state: "open" as const },
      { name: "Left and right rooms (partition open)", state: "open" as const },
      { name: "Combined room (partition open)", state: "open" as const },
    ];
    const build = await walkDivisibleRoom(modes);
    const summary = modeSummary(modes);

    const brief = savedBrief();
    expect(brief.topology?.operatingModes?.map(mode => [mode.name, mode.partitionState])).toEqual(
      modes.map(mode => [mode.name, mode.state]),
    );

    const design = buildSystemDesign(brief);
    expect(design.architecture).toBe("avoip");
    expect(design.slots.some(slot => slot.kind === "presentation-core" || slot.kind === "matrix")).toBe(false);
    expect(design.openQuestions.join(" ")).toMatch(
      /Multi-way divisible room: map video, USB, audio and control for every individual partition and every combined state/,
    );
    expect(design.openQuestions.join(" ")).not.toMatch(/Divisible room modes are recorded/);

    const boundary = await loadRecommendationsDecisionBoundary(brief, discoveryBriefToFinderNeed(brief) ?? {});
    expect(boundary.marketReference?.title).toBe("3-way divisible meeting room");
    expect(boundary.marketReference?.networkSeries).toBe("500");
    expect(boundary.marketReference?.checks.join(" ")).toMatch(new RegExp(`Operating modes recorded: ${summary.replace(/[()]/g, "\\$&")}`));
    expect(boundary.marketReference?.checks.join(" ")).toMatch(/including each partition individually for this multi-way room/);
    expect(boundary.marketReference?.checks.join(" ")).toMatch(/Synergy Flow SYN-CTL-FL10/);
    expect(boundary.systemSlots.map(entry => [entry.slot.kind, entry.candidates[0]?.sku, entry.slot.quantity])).toEqual([
      ["avoip-encoder", "NHD-510-TX", 2],
      ["avoip-decoder", "NHD-500-RX-V2", 2],
      ["avoip-control", "NHD-CTL-PRO-V2", 1],
    ]);

    await waitForBuildText(build, "3-way divisible meeting room");
    await waitForBuildText(build, "NHD-510-TX");
    expect(within(build).getByText("3-way divisible meeting room", { exact: true })).toBeVisible();
    expect(within(build).getByText(new RegExp(`Operating modes recorded: ${summary.replace(/[()]/g, "\\$&")}`))).toBeVisible();
    expect(cardText(build)).toContain("NHD-510-TX");
    expect(cardText(build)).toContain("NHD-500-RX-V2");
    expect(cardText(build)).toContain("NHD-CTL-PRO-V2");
    expect(within(build).getByText(/including each partition individually for this multi-way room/)).toBeVisible();
    expect(within(build).getByText(/Synergy Flow SYN-CTL-FL10/)).toBeVisible();
    expect(within(build).getByText(/Multi-way divisible room: map video, USB, audio and control for every individual partition and every combined state/)).toBeVisible();
    expect(buildText(build)).not.toContain("Divisible meeting room");
  }, 60_000);
});
