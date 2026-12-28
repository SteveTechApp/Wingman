import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { UiModeProvider } from "../data/uiMode";
import { UiModeToggle } from "../components/UiModeToggle";
import { readProjectStore } from "../data/projectStore";
import { DISCOVERY_SNAPSHOT_KEY, readLatestDiscoverySnapshot, writeLatestDiscoverySnapshot } from "../data/workflowHandoff";
import { getCustomRoomTemplates } from "../lib/customRoomTemplates";
import { roomTemplates } from "../lib/roomTemplates";
import { PROJECT_SCOPE_SECTIONS, projectScopeSection } from "../lib/projectScope";
import { readDiscoverySourceInputs } from "../lib/discoverySourceInputs";
import { OpportunitiesPage } from "./OpportunitiesPage";
import { TemplatesPage } from "./TemplatesPage";
import { TemplateReviewPage } from "./TemplateReviewPage";
import { TemplateBuilderPage } from "./TemplateBuilderPage";

function AddressProbe() {
  const location = useLocation();
  return <output data-testid="address" hidden>{location.search}</output>;
}
function mount(path = "/wingman/discovery") {
  return render(<MemoryRouter initialEntries={[path]}><UiModeProvider><UiModeToggle /><AddressProbe /><Routes>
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
function startWithTemplate() {
  const start = screen.queryByRole("button", { name: "Choose a room template" });
  if (start) fireEvent.click(start);
}
function startGuidedWizard() {
  fireEvent.click(screen.getByRole("button", { name: "Answer room questions" }));
}

describe("Simplified and Expert room workflows", () => {
  beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); });
  it("starts at the first guided question after setting aside an existing room", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    seedRoomBrief();
    render(<div className="wingman-workspace" />);
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Start new project" }));
    expect(screen.getByRole("heading", { name: "How do you want to start?" })).toBeVisible();
    startGuidedWizard();
    expect(screen.getByRole("heading", { name: "What will people use this room for?" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Review the room" })).toBeNull();
  });
  it("starts a second room at its first question after setting aside an existing draft", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    seedRoomBrief();
    render(<div className="wingman-workspace" />);
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Start new project" }));
    startWithTemplate();
    fireEvent.click(screen.getByTestId("discovery-market-hospitality"));
    fireEvent.click(screen.getByTestId("discovery-environment-sports"));
    fireEvent.click(screen.getByRole("button", { name: "Answer room questions" }));
    expect(screen.getByRole("heading", { name: "What should customers see around the bar?" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Review the room" })).toBeNull();
  });
  it("starts from the template or guided wizard entry and opens the matching room questions after template confirmation", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    expect(screen.getByRole("heading", { name: "How do you want to start?" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Choose a room template" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Answer room questions" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "What will people use this room for?" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Choose a room template" }));
    expect(screen.getByTestId("discovery-market-entry")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Choose a room template" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Filter market and room examples" })).toBeVisible();
    expect(screen.getByTestId("discovery-market-corporate")).toBeVisible();
    expect(screen.getByRole("button", { name: "Answer room questions instead" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back to start options" }));
    expect(screen.getByRole("heading", { name: "How do you want to start?" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Choose a room template" }));
    fireEvent.click(screen.getByTestId("discovery-market-corporate"));
    expect(screen.getByRole("heading", { name: "Choose a room in Corporate & enterprise" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Back to start options" })).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-environment-meeting"));
    expect(screen.getByRole("heading", { name: "Meeting or boardroom" })).toHaveFocus();
    expect(screen.getByRole("link", { name: "Open equipment list" })).toHaveAttribute(
      "href", "/wingman/templates/corporate-teams-room-medium-apollo?fromDiscoveryMarket=corporate&step=schedule",
    );
    expect(screen.getByRole("button", { name: "Answer room questions" })).toBeVisible();
    expect(readLatestDiscoverySnapshot()?.state.answers ?? {}).not.toHaveProperty("environment");
    fireEvent.click(screen.getByRole("link", { name: "Open equipment list" }));
    expect(screen.getByLabelText("Room design step")).toHaveValue("schedule");
    expect(screen.getByRole("heading", { name: "Input sources" })).toBeVisible();
  });
  it("keeps the room-design step and the address together", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount(`/wingman/templates/${template.id}?step=schedule`);
    expect(screen.getByLabelText("Room design step")).toHaveValue("schedule");
    fireEvent.change(screen.getByLabelText("Room design step"), { target: { value: "brief" } });
    expect(screen.getByLabelText("Room design step")).toHaveValue("brief");
    expect(screen.getByTestId("address")).not.toHaveTextContent("step=");
    fireEvent.change(screen.getByLabelText("Room design step"), { target: { value: "schedule" } });
    expect(screen.getByTestId("address")).toHaveTextContent("step=schedule");
  });
  it("returns Room design to the brief after visiting another tab", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount(`/wingman/templates/${template.id}?step=schedule`);
    expect(screen.getByLabelText("Room design step")).toHaveValue("schedule");
    fireEvent.click(screen.getByRole("tab", { name: "Drawings" }));
    expect(screen.getByTestId("address")).not.toHaveTextContent("step=");
    fireEvent.click(screen.getByRole("tab", { name: "Room design" }));
    expect(screen.getByLabelText("Room design step")).toHaveValue("brief");
    expect(screen.getByTestId("address")).not.toHaveTextContent("step=");
  });
  it("opens the room brief when the address names no valid step", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount(`/wingman/templates/${template.id}?step=bogus`);
    expect(screen.getByLabelText("Room design step")).toHaveValue("brief");
  });
  it("opens the room questions when the rep chooses the secondary action", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    startWithTemplate();
    fireEvent.click(screen.getByTestId("discovery-market-corporate"));
    fireEvent.click(screen.getByTestId("discovery-environment-meeting"));
    fireEvent.click(screen.getByRole("button", { name: "Answer room questions" }));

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
  it("starts the school hall with its coverage and opens the first room-specific question", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    startWithTemplate();
    fireEvent.click(screen.getByTestId("discovery-market-education"));
    fireEvent.click(screen.getByTestId("discovery-environment-school-hall"));
    fireEvent.click(screen.getByTestId("discovery-answer-room-questions"));

    expect(screen.getByText("This room covers one large room.")).toBeVisible();
    const sourceQuestion = screen.getByTestId("discovery-brief-question-source-device-workflows");
    expect(sourceQuestion).toBeVisible();
    const primary = within(sourceQuestion).getByRole("group", { name: "Which devices will staff and presenters use in the hall?" });
    expect(within(primary).getByRole("button", { name: /School computer/ })).toHaveAttribute("aria-pressed", "false");
    const presenter = within(primary).getByRole("button", { name: /Presenter’s laptop/ });
    expect(presenter).toHaveAttribute("aria-pressed", "false");
    expect(within(primary).queryByRole("button", { name: /signage|production/i })).toBeNull();
    fireEvent.click(within(sourceQuestion).getByText("Other devices and feeds", { exact: true }));
    const incoming = sourceQuestion.querySelector('[role="group"][aria-labelledby="discovery-simple-question-title"]') as HTMLElement;
    expect(within(incoming).queryByRole("button", { name: /Streaming feed from the room|AV over IP feed from the room/ })).toBeNull();
    expect(screen.queryByTestId("discovery-brief-question-scale")).toBeNull();
    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({
      opportunity: "classroom", scale: "single-large-room", "environment-inferred-scale": "single-large-room",
    });
    expect(readLatestDiscoverySnapshot()?.state.answers).not.toHaveProperty("room-occupancy");
    expect(readLatestDiscoverySnapshot()?.state.answers).not.toHaveProperty("physical-source-inputs");
    expect(readLatestDiscoverySnapshot()?.brief.roomModel?.referenceLayout).toMatchObject({
      templateId: "education-school-hall-hdbaset-projector",
      sources: expect.arrayContaining([["School PC HDMI output", 1, "stage input point"]]),
    });

    fireEvent.click(presenter);
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByRole("heading", { name: "How will presenters connect a laptop at the stage?" })).toBeVisible();
    expect(screen.getByRole("button", { name: /USB-C cable for picture/ })).toBeVisible();
    expect(screen.getByText("HDMI + USB for camera or microphone")).not.toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    expect(screen.getByTestId("discovery-brief-question-scale")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Several rooms or areas/ }));
    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({ scale: "multi-room" });
    expect(readLatestDiscoverySnapshot()?.state.answers).not.toHaveProperty("environment-inferred-scale");
  });
  it("records actual school hall source positions separately from the reference layout", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    startWithTemplate();
    fireEvent.click(screen.getByTestId("discovery-market-education"));
    fireEvent.click(screen.getByTestId("discovery-environment-school-hall"));
    fireEvent.click(screen.getByTestId("discovery-answer-room-questions"));
    fireEvent.click(screen.getByRole("button", { name: /School computer/ }));
    fireEvent.click(screen.getByRole("button", { name: /Presenter’s laptop/ }));
    fireEvent.click(screen.getByRole("button", { name: "List each device and where it sits" }));

    const laptop = within(screen.getByRole("group", { name: "Source input 2" }));
    expect(laptop.getByLabelText("Position", { exact: true })).toHaveValue("unknown");
    expect(laptop.getByLabelText("Connection", { exact: true })).toHaveValue("unknown");
    fireEvent.change(laptop.getByLabelText("Position", { exact: true }), { target: { value: "lectern" } });
    fireEvent.change(laptop.getByLabelText("Position name (optional)"), { target: { value: "Stage-left lectern" } });
    fireEvent.change(laptop.getByLabelText("Connection", { exact: true }), { target: { value: "usb-c" } });

    fireEvent.click(screen.getByText("School computer · Position to confirm · Connection to confirm"));
    const schoolPc = within(screen.getByRole("group", { name: "Source input 1" }));
    fireEvent.change(schoolPc.getByLabelText("Position", { exact: true }), { target: { value: "central-rack" } });
    fireEvent.change(schoolPc.getByLabelText("Position name (optional)"), { target: { value: "Control booth rack" } });
    fireEvent.change(schoolPc.getByLabelText("Connection", { exact: true }), { target: { value: "hdmi" } });

    const snapshot = readLatestDiscoverySnapshot();
    expect(snapshot?.state.answers).toMatchObject({ "source-count-exact": "2" });
    expect(snapshot?.brief.topology?.locations).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Stage-left lectern", type: "lectern" }),
      expect.objectContaining({ name: "Control booth rack", type: "central-rack" }),
    ]));
    expect(readDiscoverySourceInputs(snapshot?.brief.discoveryAnswers?.["physical-source-inputs"])).toMatchObject([
      { type: "room-pc-uc-source", connector: "hdmi", positionName: "Control booth rack" },
      { type: "user-laptops", connector: "usb-c", positionName: "Stage-left lectern" },
    ]);
    expect(snapshot?.brief.roomModel?.referenceLayout).toMatchObject({
      sources: expect.arrayContaining([["School PC HDMI output", 1, "stage input point"]]),
    });
    fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
    fireEvent.click(screen.getByText(/^What connects \(/));
    expect(screen.getByText("School computer · Control booth rack · HDMI")).toBeVisible();
    expect(screen.getByText("Presenter’s laptop · Stage-left lectern · USB-C video")).toBeVisible();
  });
  it("fills missing coverage when an older school hall draft is reopened", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    writeLatestDiscoverySnapshot({
      projectId: undefined, projectName: undefined, activeStepIndex: 0, savedAt: "2026-12-08T09:00:00Z",
      state: { answers: { market: "education", environment: "school-hall", opportunity: "classroom", "room-length": "24" }, notes: {}, clientName: "School" },
      brief: { capturedPercent: 5 },
    });
    mount();
    expect(screen.getByText("This room covers one large room.")).toBeVisible();
    expect(screen.getByTestId("discovery-brief-question-source-device-workflows")).toBeVisible();
    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({ "room-length": "24", scale: "single-large-room" });
  });
  it("fills missing Expert starting coverage from the room context", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    writeLatestDiscoverySnapshot({
      projectId: undefined, projectName: undefined, activeStepIndex: 0, savedAt: "2026-12-08T09:00:00Z",
      state: { answers: { market: "education", environment: "school-hall", opportunity: "classroom", "room-length": "24" }, notes: {}, clientName: "School" },
      brief: { capturedPercent: 5 },
    });
    mount("/wingman/discovery?resume=project");
    const people = screen.getByRole("region", { name: "People and spaces" });
    expect(within(people).getByText(/This room covers one large room/)).toBeVisible();
    fireEvent.click(within(people).getByRole("button", { name: "Change room size" }));
    const options = within(people).getByRole("group", { name: "Room size" });
    expect(within(options).getByRole("button", { name: /Single large room/ })).toHaveAttribute("aria-pressed", "true");
    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({
      opportunity: "classroom", "room-length": "24",
      scale: "single-large-room", "environment-inferred-scale": "single-large-room",
    });
  });
  it("retains template equipment edits when switching from Focused to Expert", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount(`/wingman/templates/${template.id}`);
    fireEvent.change(screen.getByLabelText("Room design step"), { target: { value: "schedule" } });
    fireEvent.click(screen.getByRole("tab", { name: PROJECT_SCOPE_SECTIONS.find(section => section.id === projectScopeSection(row))!.title }));
    fireEvent.change(screen.getByRole("spinbutton", { name: `Quantity for ${row.sku}` }), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /^Expert view:/ }));
    await waitFor(() => expect(screen.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "equipment"));
    expect(screen.getByTestId("address")).toHaveTextContent("?routeReview=1");
    const device = screen.getByDisplayValue(row.description).closest("div")!;
    expect(within(device).getByRole("spinbutton", { name: "Quantity" })).toHaveValue(4);
    expect(readLatestDiscoverySnapshot()).toBeNull();
  });
  it("offers a blank guided brief when the customer’s purpose is unclear", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    startGuidedWizard();
    expect(screen.getByRole("heading", { name: "What will people use this room for?" })).toBeVisible();
    expect(screen.queryByTestId("discovery-room-guide")).toBeNull();
    expect(screen.getByRole("button", { name: /Not sure yet/ })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: /Not sure yet/ }));
    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({ environment: "custom-room", market: "", opportunity: "not-sure" });
  });

  it("opens a room directly from search and leaves its brief intact when a market change is cancelled", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    startWithTemplate();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter market and room examples" }), { target: { value: "digital menu boards" } });
    fireEvent.click(screen.getByRole("button", { name: /Quick-service restaurant or digital menu boards/ }));
    fireEvent.click(screen.getByRole("button", { name: "Back to room choices" }));
    expect(screen.getByRole("textbox", { name: "Filter market and room examples" })).toHaveValue("digital menu boards");
    fireEvent.click(screen.getByRole("button", { name: /Quick-service restaurant or digital menu boards/ }));
    fireEvent.click(screen.getByRole("button", { name: "Answer room questions" }));

    expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({
      market: "retail", environment: "menu-boards", opportunity: "hospitality",
    });
    fireEvent.click(screen.getByRole("button", { name: "What connects" }));
    expect(screen.getByRole("heading", { name: "Where does the information on these screens come from?" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Change market or environment/ }));
    fireEvent.click(screen.getByRole("button", { name: "Back to room types" }));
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
  it("shows Expert starting coverage in People and spaces and records Change room size", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    mount();
    const context = screen.getByRole("group", { name: "Room context" });
    fireEvent.change(within(context).getByRole("combobox", { name: "Market" }), { target: { value: "corporate" } });
    fireEvent.change(within(context).getByRole("combobox", { name: "Room type" }), { target: { value: "huddle" } });

    expect(await screen.findByText(/This room covers one small room/)).toBeVisible();
    expect(screen.queryByText("Coverage notes from earlier capture")).toBeNull();
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({
      opportunity: "meeting-room", scale: "single-small-room", "environment-inferred-scale": "single-small-room",
    }));
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Room size" })).getByRole("button", { name: /Single large room/ }));
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({ scale: "single-large-room" }));
    expect(readLatestDiscoverySnapshot()?.state.answers).not.toHaveProperty("environment-inferred-scale");
  });
  it("clears a starting room-scale assumption note when Expert records an explicit room size", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    writeLatestDiscoverySnapshot({ projectId: undefined, projectName: undefined, activeStepIndex: 0,
      state: {
        answers: { market: "corporate", environment: "huddle", opportunity: "meeting-room", scale: "single-small-room", "environment-inferred-scale": "single-small-room" },
        notes: { scale: "Starting room-scale assumption for Huddle room or small meeting room is one small room. Confirm the areas the AV needs to serve." },
      },
      brief: { capturedPercent: 5 }, savedAt: "" });
    mount("/wingman/discovery?resume=project");

    expect(screen.getByText(/This room covers one small room/)).toBeVisible();
    expect(screen.queryByText("Coverage notes from earlier capture")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Room size" })).getByRole("button", { name: /Single large room/ }));
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.state.answers).toMatchObject({ scale: "single-large-room" }));
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.state.notes).not.toHaveProperty("scale"));
  });
  it("switches an open focused discovery into the Expert survey when the global view changes", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount();
    startWithTemplate();
    fireEvent.click(screen.getByTestId("discovery-market-corporate"));
    fireEvent.click(screen.getByTestId("discovery-environment-meeting"));
    fireEvent.click(screen.getByRole("button", { name: "Answer room questions" }));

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
    fireEvent.click(screen.getByRole("button", { name: "Build the room" }));
    expect(screen.getByRole("region", { name: "Full room builder" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    expect(screen.getByRole("region", { name: "Room signal connections" })).toBeVisible();
    fireEvent.change(screen.getByRole("textbox", { name: "Location name" }), { target: { value: "Rear confidence display" } });
    fireEvent.click(screen.getByRole("button", { name: "Add location" }));
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.brief.topology?.locations.some(item => item.name === "Rear confidence display")).toBe(true));
    expect(screen.getByRole("button", { name: "All room questions" })).toBeVisible();
  });
  it("reopens the room builder at the stage and room-size row left before a reload", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    render(<div className="wingman-workspace" />);
    const first = mount("/wingman/discovery?expert=1");
    const context = within(screen.getByRole("group", { name: "Room context" }));
    fireEvent.change(context.getByRole("combobox", { name: /^Market$/ }), { target: { value: "hospitality" } });
    fireEvent.change(context.getByRole("combobox", { name: /^Room type$/ }), { target: { value: "sports" } });
    fireEvent.click(screen.getByTestId("discovery-room-builder-toggle"));
    expect(screen.getByRole("region", { name: "Full room builder" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    expect(screen.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "equipment");
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    expect(screen.getByRole("heading", { name: "Which areas of the bar or venue need AV?" })).toHaveFocus();
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.state).toMatchObject({
      builderActive: true, builderStage: "questions", builderEditScale: true,
    }));

    first.unmount();
    const second = mount("/wingman/discovery?expert=1");
    expect(screen.getByRole("alertdialog", { name: "Existing Discovery in progress" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Continue existing Discovery" }));
    const reopened = screen.getByTestId("discovery-room-wizard");
    expect(reopened).toBeVisible();
    expect(reopened).toHaveAttribute("data-room-wizard-stage", "questions");
    expect(screen.getByRole("heading", { name: "Which areas of the bar or venue need AV?" })).toBeVisible();
    expect(within(reopened).queryByRole("button", { name: "Change room size" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.state.builderStage).toBe("equipment"));
    second.unmount();
    const third = mount("/wingman/discovery");
    fireEvent.click(screen.getByRole("button", { name: "Continue existing Discovery" }));
    expect(screen.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "equipment");
    expect(screen.getByRole("heading", { name: "What equipment do you already use?" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.state.builderStage).toBe("review"));
    third.unmount();
    mount("/wingman/discovery?expert=1");
    fireEvent.click(screen.getByRole("button", { name: "Continue existing Discovery" }));
    expect(screen.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "review");
    expect(screen.getByRole("heading", { name: "Review the custom room design" })).toBeVisible();
  });
  it("reopens the saved room builder when a resume link enters from Guided mode", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    render(<div className="wingman-workspace" />);
    const first = mount("/wingman/discovery?expert=1");
    const context = within(screen.getByRole("group", { name: "Room context" }));
    fireEvent.change(context.getByRole("combobox", { name: /^Market$/ }), { target: { value: "hospitality" } });
    fireEvent.change(context.getByRole("combobox", { name: /^Room type$/ }), { target: { value: "sports" } });
    fireEvent.click(screen.getByTestId("discovery-room-builder-toggle"));
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    await waitFor(() => expect(readLatestDiscoverySnapshot()?.state).toMatchObject({
      builderActive: true, builderStage: "questions", builderEditScale: true,
    }));
    first.unmount();

    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    mount("/wingman/discovery?resume=project");
    const reopened = screen.getByTestId("discovery-room-wizard");
    expect(reopened).toHaveAttribute("data-room-wizard-stage", "questions");
    expect(screen.getByRole("heading", { name: "Which areas of the bar or venue need AV?" })).toBeVisible();
    expect(within(reopened).queryByRole("button", { name: "Change room size" })).toBeNull();
    expect(screen.queryByRole("alertdialog", { name: "Existing Discovery in progress" })).toBeNull();
  });
  it("keeps an unfinished Expert room when changing interface views", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    seedRoomBrief();
    mount("/wingman/discovery?resume=project");
    expect(screen.getByRole("region", { name: "Expert room design" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Build the room" }));
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Location name" }), { target: { value: "Lectern" } });
    fireEvent.click(screen.getByRole("button", { name: "Add location" }));
    fireEvent.click(screen.getByRole("button", { name: /^Simplified view:/ }));
    expect(screen.getByRole("region", { name: "Room questions" })).toBeVisible();
    expect(readLatestDiscoverySnapshot()?.brief.topology?.locations.some(item => item.name === "Lectern")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Expert view:/ }));
    fireEvent.click(screen.getByRole("button", { name: "Build the room" }));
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
