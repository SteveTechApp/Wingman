import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { UiModeProvider } from "../data/uiMode";
import { UiModeToggle } from "../components/UiModeToggle";
import { readProjectStore } from "../data/projectStore";
import { DISCOVERY_SNAPSHOT_KEY, readLatestDiscoverySnapshot, writeLatestDiscoverySnapshot } from "../data/workflowHandoff";
import { getCustomRoomTemplates } from "../lib/customRoomTemplates";
import { roomTemplates } from "../lib/roomTemplates";
import { PROJECT_SCOPE_SECTIONS, projectScopeSection } from "../lib/projectScope";
import { OpportunitiesPage } from "./OpportunitiesPage";
import { TemplatesPage } from "./TemplatesPage";
import { TemplateReviewPage } from "./TemplateReviewPage";
import { TemplateBuilderPage } from "./TemplateBuilderPage";

function mount(path = "/wingman/discovery") {
  return render(<MemoryRouter initialEntries={[path]}><UiModeProvider><UiModeToggle /><Routes>
    <Route path="/wingman/discovery" element={<OpportunitiesPage />} />
    <Route path="/wingman/templates/new" element={<TemplateBuilderPage />} />
    <Route path="/wingman/templates/:templateId/edit" element={<TemplateBuilderPage />} />
    <Route path="/wingman/templates/:templateId" element={<TemplateReviewPage />} />
    <Route path="/wingman/templates" element={<TemplatesPage />} />
  </Routes></UiModeProvider></MemoryRouter>);
}
const template = roomTemplates.find(row => row.vertical === "Corporate")!;
const row = template.bom.find(item => item.type === "Required")!;
function seedRoomBrief() {
  writeLatestDiscoverySnapshot({ projectId: undefined, projectName: undefined, activeStepIndex: 0,
    state: { answers: { market: "corporate", environment: "meeting", opportunity: "meeting-room" }, notes: {}, clientName: "Original customer" },
    brief: { capturedPercent: 5 }, savedAt: "" });
}

describe("Simplified and Expert room workflows", () => {
  beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); });
  it("starts Simplified Discovery with templates and opens the matching room questions after confirmation", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    expect(screen.getByRole("heading", { name: "Build a Room" })).toBeVisible();
    expect(screen.getByTestId("discovery-market-entry")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Start with a room template" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "What will people use this room for?" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Full room builder" })).toBeNull();
    fireEvent.click(screen.getByTestId("discovery-market-corporate"));
    expect(screen.getByRole("heading", { name: "Choose a room in Corporate & enterprise" })).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-environment-meeting"));
    expect(screen.getByRole("heading", { name: "Meeting or boardroom" })).toHaveFocus();
    expect(screen.getByRole("link", { name: "Open full template design" })).toHaveAttribute(
      "href", "/wingman/templates/corporate-teams-room-medium-apollo?fromDiscoveryMarket=corporate",
    );
    expect(readLatestDiscoverySnapshot()?.state.answers ?? {}).not.toHaveProperty("environment");
    fireEvent.click(screen.getByRole("button", { name: "Use this template" }));
    expect(screen.queryByTestId("discovery-market-entry")).toBeNull();
    expect(screen.getByRole("region", { name: "Room questions" })).toBeVisible();
    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({ market: "corporate", environment: "meeting" });
    expect(readLatestDiscoverySnapshot()?.state.answers).not.toHaveProperty("displays");
    expect(readLatestDiscoverySnapshot()?.state.answers).not.toHaveProperty("source-device-workflows");
  });
  it("edits a room template's quantities and saves them as a project", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount("/wingman/templates");
    expect(screen.queryByRole("region", { name: "Full room builder" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: template.name }));
    fireEvent.change(screen.getByLabelText("Room design step"), { target: { value: "schedule" } });
    fireEvent.click(screen.getByRole("tab", { name: PROJECT_SCOPE_SECTIONS.find(section => section.id === projectScopeSection(row))!.title }));
    fireEvent.change(screen.getByRole("spinbutton", { name: `Quantity for ${row.sku}` }), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Save as project" }));
    const project = readProjectStore().projects.find(item => item.name === template.name)!;
    expect(project.productSelections?.find(item => item.sku === row.sku)?.quantity).toBe(3);
  });
  it("retains template equipment edits when switching from Focused to Expert", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount(`/wingman/templates/${template.id}`);
    fireEvent.change(screen.getByLabelText("Room design step"), { target: { value: "schedule" } });
    fireEvent.click(screen.getByRole("tab", { name: PROJECT_SCOPE_SECTIONS.find(section => section.id === projectScopeSection(row))!.title }));
    fireEvent.change(screen.getByRole("spinbutton", { name: `Quantity for ${row.sku}` }), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /^Expert view:/ }));
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.brief.topology?.devices.find(item => item.id === row.id)?.quantity).toBe(4));
    expect(readLatestDiscoverySnapshot()?.state.sourceTemplateId).toBe(template.id);
  });
  it("offers a blank guided brief when the customer’s purpose is unclear", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Start with room questions" }));
    expect(screen.getByRole("heading", { name: "What will people use this room for?" })).toBeVisible();
    expect(screen.queryByTestId("discovery-room-guide")).toBeNull();
    expect(screen.getByRole("button", { name: /Not sure yet/ })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: /Not sure yet/ }));
    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({ environment: "custom-room", market: "", opportunity: "not-sure" });
  });

  it("opens a room directly from search and leaves its brief intact when a market change is cancelled", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter market and room examples" }), { target: { value: "digital menu boards" } });
    fireEvent.click(screen.getByRole("button", { name: /Quick-service restaurant or digital menu boards/ }));
    fireEvent.click(screen.getByRole("button", { name: "Back to room matches" }));
    expect(screen.getByRole("textbox", { name: "Filter market and room examples" })).toHaveValue("digital menu boards");
    fireEvent.click(screen.getByRole("button", { name: /Quick-service restaurant or digital menu boards/ }));
    fireEvent.click(screen.getByRole("button", { name: "Use this template" }));

    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({
      market: "retail", environment: "menu-boards", opportunity: "hospitality",
    });
    fireEvent.click(screen.getByRole("button", { name: "What connects" }));
    expect(screen.getByRole("heading", { name: "Where does the information on these screens come from?" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Change market or environment/ }));
    fireEvent.click(screen.getByRole("button", { name: "Change market" }));
    fireEvent.click(screen.getByTestId("discovery-market-corporate"));
    fireEvent.click(screen.getByRole("button", { name: "Back to room questions" }));

    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({
      market: "retail", environment: "menu-boards", opportunity: "hospitality",
    });
  });
  it("opens a fresh Expert survey on site conditions", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    mount();
    expect(screen.getByRole("heading", { name: "Site conditions" })).toBeVisible();
    expect(screen.queryByTestId("discovery-market-entry")).toBeNull();
    expect(screen.queryByTestId("discovery-essential-capture")).toBeNull();
  });
  it("switches an open focused discovery into the Expert survey when the global view changes", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    fireEvent.click(screen.getByTestId("discovery-market-corporate"));
    fireEvent.click(screen.getByTestId("discovery-environment-meeting"));
    fireEvent.click(screen.getByRole("button", { name: "Use this template" }));

    fireEvent.click(screen.getByTestId("ui-mode-expert"));

    expect(await screen.findByRole("region", { name: "Expert room design" })).toBeVisible();
    expect(screen.queryByTestId("discovery-essential-capture")).toBeNull();
  });
  it("opens the formal Expert survey by default and keeps the room builder available", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    seedRoomBrief();
    mount("/wingman/discovery?resume=project");
    expect(screen.getByRole("region", { name: "Expert room design" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Essential room details" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Room builder" }));
    expect(screen.getByRole("region", { name: "Full room builder" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    expect(screen.getByRole("region", { name: "Room signal connections" })).toBeVisible();
    fireEvent.change(screen.getByRole("textbox", { name: "Location name" }), { target: { value: "Rear confidence display" } });
    fireEvent.click(screen.getByRole("button", { name: "Add location" }));
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.brief.topology?.locations.some(item => item.name === "Rear confidence display")).toBe(true));
    expect(screen.getByRole("button", { name: "Detailed questions" })).toBeVisible();
  });
  it("keeps an unfinished Expert room when changing interface views", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    seedRoomBrief();
    mount("/wingman/discovery?resume=project");
    expect(screen.getByRole("region", { name: "Expert room design" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Room builder" }));
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Location name" }), { target: { value: "Lectern" } });
    fireEvent.click(screen.getByRole("button", { name: "Add location" }));
    fireEvent.click(screen.getByRole("button", { name: /^Simplified view:/ }));
    expect(screen.getByRole("region", { name: "Room questions" })).toBeVisible();
    expect(readLatestDiscoverySnapshot()?.brief.topology?.locations.some(item => item.name === "Lectern")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Expert view:/ }));
    fireEvent.click(screen.getByRole("button", { name: "Room builder" }));
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    expect(screen.getByRole("textbox", { name: "Name for Lectern" })).toHaveValue("Lectern");
  });
  it("restores an unfinished reusable template after reopening its builder", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    const view = mount("/wingman/templates/new");
    fireEvent.change(screen.getByRole("textbox", { name: "Template name" }), { target: { value: "Draft room template" } });
    fireEvent.click(screen.getByRole("button", { name: /Corporate & enterprise/i }));
    fireEvent.click(screen.getByRole("button", { name: /Meeting or boardroom/i }));
    view.unmount();
    mount("/wingman/templates/new");
    expect(screen.getByRole("textbox", { name: "Template name" })).toHaveValue("Draft room template");
    expect(screen.getByRole("region", { name: "Full room builder" })).toBeVisible();
  });
  it.each(["guided", "unguided"])("keeps reusable template authoring separate from the customer draft in %s view", async (mode) => {
    window.localStorage.setItem("wingman-ui-mode-v1", mode);
    seedRoomBrief();
    const original = window.localStorage.getItem(DISCOVERY_SNAPSHOT_KEY);
    const projectIds = readProjectStore().projects.map(item => item.id);
    mount("/wingman/templates/new");
    expect(screen.getByRole("heading", { name: "Custom room template", level: 1 })).toBeVisible();
    expect(screen.queryByPlaceholderText("Client name")).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Template name" }), { target: { value: "Reusable meeting room" } });
    fireEvent.click(screen.getByRole("button", { name: /Corporate & enterprise/i }));
    fireEvent.click(screen.getByRole("button", { name: /Meeting or boardroom/i }));
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    expect(screen.queryByRole("button", { name: "Find WyreStorm products" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Save Custom Template" })[0]);
    await waitFor(() => expect(getCustomRoomTemplates().some(item => item.name === "Reusable meeting room")).toBe(true));
    expect(window.localStorage.getItem(DISCOVERY_SNAPSHOT_KEY)).toBe(original);
    expect(readProjectStore().projects.map(item => item.id)).toEqual(projectIds);
  });
});
