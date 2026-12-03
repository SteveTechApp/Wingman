import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DiscoveryRoomWizard } from "./DiscoveryRoomWizard";
import { baseDiscoveryQuestions } from "./discoveryQuestions";
import { createBlankProjectTopology, type ProjectTopology } from "../../lib/projectTopology";

const question = baseDiscoveryQuestions.find(row => row.id === "display-behaviour")!;
const props = () => ({ questions: [question], answers: {}, notes: {}, activeIndex: 0, onActiveIndexChange: vi.fn(), onAnswersChange: vi.fn(), onNotesChange: vi.fn(), onConfirm: vi.fn(), onConfirmCaptureSuggestion: vi.fn(), topology: createBlankProjectTopology(), onTopologyChange: vi.fn(), onSave: vi.fn(), onExport: vi.fn(), onComplete: vi.fn(), savedMessage: "", designDirection: "Local switching under review" });
describe("focused room wizard", () => {
  it("disables Save room brief while the write is in flight", () => {
    render(<DiscoveryRoomWizard {...props()} savePending reviewRequested />);
    expect(screen.getByTestId("discovery-save-brief")).toBeDisabled();
  });

  it("keeps uncertain answers open and advances without inventing a routing choice", () => {
    const callbacks = props();
    render(<DiscoveryRoomWizard {...callbacks} />);
    expect(screen.getByRole("heading", { name: "How should the primary and repeater displays behave?" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /I'm not sure/ }));
    const updater = callbacks.onAnswersChange.mock.calls[0][0];
    expect(updater({})).toMatchObject({ "display-behaviour": "unknown-display-behaviour" });
    expect(callbacks.onConfirm).toHaveBeenCalledWith("display-behaviour", false);
    expect(screen.getByRole("heading", { name: "What equipment do you already use?" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    fireEvent.click(screen.getByRole("button", { name: "Export completion brief" }));
    expect(callbacks.onExport).toHaveBeenCalled();
  });

  it("shows the room the answers decided on the design review, read-only", () => {
    // The builder is a capture surface: its review used to show a design with no
    // room above it, so a rep could not see which room the answers had decided.
    const callbacks = props();
    callbacks.answers = {
      opportunity: "meeting-room",
      "room-occupancy": "12",
      "uc-purpose": ["video-conferencing"],
    } as unknown as typeof callbacks.answers;
    render(<DiscoveryRoomWizard {...callbacks} />);

    fireEvent.click(screen.getByTestId("discovery-continue"));
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));

    const reading = screen.getByRole("region", { name: "Carried from the room decision" });
    expect(reading.textContent).toContain("Meeting room, two screens");
    expect(reading.textContent).toContain("Yes, the room joins calls as a room");
    expect(reading.textContent).toContain("Read-only");
  });

  it("shows the complete route and records evidence when a technical check is verified", () => {
    const callbacks = props();
    callbacks.topology = {
      ...createBlankProjectTopology(),
      locations: [{ id: "room", name: "Room", type: "custom" }],
      devices: [
        { id: "laptop", name: "Laptop", category: "computer", signalRole: "source", locationId: "room", quantity: 1, thirdParty: true, status: "confirmed", ports: [{ id: "out", direction: "output", name: "HDMI output", connector: "HDMI", services: ["video"], status: "confirmed" }] },
        { id: "display", name: "Display", category: "display", signalRole: "destination", locationId: "room", quantity: 1, thirdParty: true, status: "confirmed", ports: [{ id: "in", direction: "input", name: "HDMI input", connector: "HDMI", services: ["video"], status: "confirmed" }] },
      ],
      connections: [{ id: "laptop-display", fromDeviceId: "laptop", fromUnit: 1, fromPort: "out", toDeviceId: "display", toUnit: 1, toPort: "in", services: ["video"], transport: "hdmi", lengthMode: "confirmed", lengthMetres: 4, status: "confirmed" }],
      signalRequirements: [{ id: "presentation", fromDeviceId: "laptop", fromUnit: 1, toDeviceId: "display", toUnit: 1, services: ["video"] }],
    } as ProjectTopology;
    render(<DiscoveryRoomWizard {...callbacks} />);
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));

    expect(screen.getByRole("heading", { name: "End-to-end signal paths" })).toBeVisible();
    expect(screen.getByText(/Laptop → HDMI \(HDMI output → HDMI input\); 4 m confirmed → Display \| required service: video/)).toBeVisible();
    const evidence = screen.getByRole("textbox", { name: /Evidence for compatibility-laptop-display/ });
    fireEvent.change(evidence, { target: { value: "Laptop and display manuals confirm compatible HDMI timing." } });
    fireEvent.click(screen.getByRole("button", { name: "Record verified evidence" }));
    expect(callbacks.onTopologyChange).toHaveBeenCalledWith(expect.objectContaining({
      technicalCheckRecords: [expect.objectContaining({ checkId: "compatibility-laptop-display", evidence: "Laptop and display manuals confirm compatible HDMI timing.", evidenceFingerprint: expect.any(String) })],
    }));
  });
});
