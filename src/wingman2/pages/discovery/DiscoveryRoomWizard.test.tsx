import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DiscoveryRoomWizard } from "./DiscoveryRoomWizard";
import { baseDiscoveryQuestions } from "./discoveryQuestions";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import type { DiscoveryAnswers } from "./discoveryTypes";
import { createBlankProjectTopology, type ProjectTopology } from "../../lib/projectTopology";

const question = baseDiscoveryQuestions.find(row => row.id === "display-behaviour")!;
const scaleQuestion = baseDiscoveryQuestions.find(row => row.id === "scale")!;
const inferredHuddleAnswers = () => ({
  opportunity: "meeting-room", market: "corporate", environment: "huddle",
  scale: "single-small-room", "environment-inferred-scale": "single-small-room",
}) as unknown as DiscoveryAnswers;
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

  it("hides an inferred scale while the full room builder captures the room", () => {
    const callbacks = props();
    callbacks.questions = [question, scaleQuestion];
    callbacks.answers = inferredHuddleAnswers();
    callbacks.activeIndex = 1;
    render(<DiscoveryRoomWizard {...callbacks} />);

    expect(screen.getByRole("heading", { name: "How should the primary and repeater displays behave?" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "How big is the space people will use?" })).toBeNull();
  });

  it("shows inferred coverage and Change room size on the design review, then opens the scale row", () => {
    const callbacks = props();
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>(inferredHuddleAnswers());
      const [activeIndex, setActiveIndex] = useState(1);
      const [editScale, setEditScale] = useState(false);
      const [mountKey, setMountKey] = useState(0);
      return (
        <>
          <button type="button" onClick={() => setMountKey(key => key + 1)}>Remount builder</button>
          <DiscoveryRoomWizard key={mountKey} {...callbacks} questions={[question, scaleQuestion]}
            answers={answers} notes={{}} activeIndex={activeIndex} editScale={editScale}
            onEditScaleChange={setEditScale} onActiveIndexChange={setActiveIndex}
            onAnswersChange={update => setAnswers(previous => typeof update === "function" ? update(previous) : update)} />
        </>
      );
    }
    render(<Capture />);
    fireEvent.click(screen.getByTestId("discovery-continue"));
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    expect(screen.getByText(/This room covers one small room/)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    expect(screen.getByRole("heading", { name: "How big is the space people will use?" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Remount builder" }));
    expect(screen.getByRole("heading", { name: "How big is the space people will use?" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Single large room/ }));
    expect(screen.getByRole("heading", { name: "How big is the space people will use?" })).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-continue"));
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    expect(screen.queryByRole("button", { name: "Change room size" })).toBeNull();
  });

  it("routes a room-size change through site reconciliation and review", () => {
    const onReviewAnswer = vi.fn();
    const answers = {
      market: "corporate", environment: "meeting", opportunity: "meeting-room", scale: "multi-room",
      control: ["touch-panel"], "control-operation": ["control-room-modes"],
      audio: ["room-audio"], "audio-zones": ["combinable-audio-zones"],
    } as DiscoveryAnswers;
    const resolved = resolveDiscovery(answers, { application: "meeting-room" });
    const scale = resolved.questions.find(row => row.id === "scale")!;
    render(<DiscoveryRoomWizard {...props()} questions={[scale]} answers={answers}
      roomProfile={resolved.profile} onReviewAnswer={onReviewAnswer} />);

    fireEvent.click(document.querySelector('[data-answer-value="single-large-room"]')!);
    expect(onReviewAnswer).toHaveBeenCalledWith("scale", expect.any(Function), expect.any(Function));
    const [id, update] = onReviewAnswer.mock.calls.at(-1)!;
    expect(id).toBe("scale");
    const next = update(answers);
    expect(next).toMatchObject({ scale: "single-large-room" });
    expect(next).not.toHaveProperty("control-operation");
    expect(next).not.toHaveProperty("audio-zones");
  });

  it("disables the recorded site status until a site detail exists", () => {
    const resolved = resolveDiscovery({ opportunity: "meeting-room" }, { application: "meeting-room" });
    const siteSurvey = resolved.questions.find(row => row.id === "site-survey")!;
    const callbacks = props();
    callbacks.questions = [siteSurvey];
    callbacks.answers = { opportunity: "meeting-room" } as DiscoveryAnswers;
    const { rerender } = render(<DiscoveryRoomWizard {...callbacks} roomProfile={resolved.profile} />);

    const recorded = document.querySelector('[data-answer-value="site-details-recorded"]') as HTMLButtonElement;
    expect(recorded).toBeDisabled();

    rerender(<DiscoveryRoomWizard {...callbacks} roomProfile={resolved.profile}
      answers={{ ...callbacks.answers, "room-length": "6" } as DiscoveryAnswers} />);
    expect(document.querySelector('[data-answer-value="site-details-recorded"]')).toBeEnabled();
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

  it("uses shared room-profile typical choices and disclosures in the full room builder", () => {
    const guide = getDiscoveryRoomGuide("corporate", "divisible")!;
    const answers = {
      opportunity: "meeting-room", market: "corporate", environment: "divisible", scale: "single-room",
      "physical-space-count": "2", "physical-space-features": ["Divisible room"],
      "network-path": "no-network-distribution",
    } as DiscoveryAnswers;
    const resolved = resolveDiscovery(answers, { application: "meeting-room", roomGuide: guide });
    const network = resolved.questions.find(row => row.id === "network-path")!;
    render(<DiscoveryRoomWizard {...props()} questions={[network]} answers={answers}
      roomGuide={guide} roomProfile={resolved.profile} />);

    const vlan = document.querySelector('[data-answer-value="corporate-av-vlan"]')?.closest("button");
    expect(vlan).toHaveTextContent("Typical for this room");
    expect(vlan).toHaveAccessibleDescription("Typical for this room");
    const disclosure = screen.getByText(/More network choices/).closest("details")!;
    expect(disclosure.hasAttribute("open")).toBe(true);
    expect(disclosure.querySelector("summary")?.textContent).toBe("More network choices (1 selected)");
    expect(disclosure.querySelector('[data-answer-value="no-network-distribution"]')).toHaveAttribute("aria-pressed", "true");
  });

  it("shows the complete route and records evidence when a technical check is verified", () => {
    const callbacks = props();
    callbacks.topology = routeTopology();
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

  it("shows the previous evidence reference when a route change reopens a check", () => {
    const callbacks = props();
    callbacks.topology = {
      ...routeTopology(),
      technicalCheckRecords: [{
        checkId: "compatibility-laptop-display",
        evidence: "Old manual and site reference",
        evidenceFingerprint: "stale-fingerprint",
        reviewedAt: "2026-12-20T00:00:00.000Z",
      }],
    };
    render(<DiscoveryRoomWizard {...callbacks} />);
    fireEvent.click(screen.getByRole("button", { name: "Equipment and room positions" }));
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));

    const field = screen.getByRole("textbox", { name: "Evidence for compatibility-laptop-display" });
    expect(field).toHaveValue("Old manual and site reference");
    expect(screen.getByText(/Previous evidence: Old manual and site reference/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Record verified evidence" })).toBeEnabled();
  });
});

function routeTopology() {
  return {
    ...createBlankProjectTopology(),
    locations: [{ id: "room", name: "Room", type: "custom" }],
    devices: [
      { id: "laptop", name: "Laptop", category: "computer", signalRole: "source", locationId: "room", quantity: 1, thirdParty: true, status: "confirmed", ports: [{ id: "out", direction: "output", name: "HDMI output", connector: "HDMI", services: ["video"], status: "confirmed" }] },
      { id: "display", name: "Display", category: "display", signalRole: "destination", locationId: "room", quantity: 1, thirdParty: true, status: "confirmed", ports: [{ id: "in", direction: "input", name: "HDMI input", connector: "HDMI", services: ["video"], status: "confirmed" }] },
    ],
    connections: [{ id: "laptop-display", fromDeviceId: "laptop", fromUnit: 1, fromPort: "out", toDeviceId: "display", toUnit: 1, toPort: "in", services: ["video"], transport: "hdmi", lengthMode: "confirmed", lengthMetres: 4, status: "confirmed" }],
    signalRequirements: [{ id: "presentation", fromDeviceId: "laptop", fromUnit: 1, toDeviceId: "display", toUnit: 1, services: ["video"] }],
  } as ProjectTopology;
}
