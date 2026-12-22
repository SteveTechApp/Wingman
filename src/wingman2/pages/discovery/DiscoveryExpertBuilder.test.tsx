import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createBlankProjectTopology } from "../../lib/projectTopology";
import { getVisibleDiscoveryQuestions } from "./discoveryQuestions";
import type { DiscoveryAnswers } from "./discoveryTypes";
import { DiscoveryExpertBuilder } from "./DiscoveryExpertBuilder";

describe("expert room builder", () => {
  it("disables Save room brief while the write is in flight", () => {
    render(<DiscoveryExpertBuilder questions={getVisibleDiscoveryQuestions("meeting-room", {})} answers={{}} notes={{}} confirmed={{}}
      topology={createBlankProjectTopology()} issues={[]} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()} savePending
      onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);
    expect(screen.getByRole("button", { name: "Save room brief" })).toBeDisabled();
  });

  it("groups the shared discovery questions into editable engineering sections", () => {
    const onAnswersChange = vi.fn();
    render(<DiscoveryExpertBuilder questions={getVisibleDiscoveryQuestions("meeting-room", {})} answers={{}} notes={{}} confirmed={{}}
      topology={createBlankProjectTopology()} issues={[]} onAnswersChange={onAnswersChange} onNotesChange={vi.fn()}
      onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    expect(screen.getByRole("region", { name: "Expert room design" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Site conditions" })).toBeVisible();
    expect(screen.getByRole("spinbutton", { name: "Number of spaces or zones" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Next question" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Site conditions/ }));
    expect(screen.getByRole("heading", { name: "Site conditions" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: /Displays & viewing/ }));
    expect(screen.getByRole("heading", { name: "Primary display" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Display behaviour" })).toBeVisible();
    expect(screen.getByRole("button", { name: /One large flat panel display/ })).toBeVisible();
  });

  it("orders the site survey into clear blocks with section progress", () => {
    render(<DiscoveryExpertBuilder questions={getVisibleDiscoveryQuestions("meeting-room", {})} answers={{}} notes={{}} confirmed={{}}
      topology={createBlankProjectTopology()} issues={[]} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    expect(screen.getByText("Section 1 of 10")).toBeVisible();
    expect(screen.getByText("Existing equipment, dimensions, structure, access and services")).toBeVisible();
    expect(screen.getByText(/^0 of \d+ answered$/)).toBeVisible();
    expect(screen.getByRole("button", { name: /Site conditions 0 of 1 answered/ })).toBeVisible();
    const headings = screen.getAllByRole("heading", { level: 3 }).map(heading => heading.textContent);
    expect(headings.indexOf("People and spaces")).toBeLessThan(headings.indexOf("Room dimensions and seating"));
    expect(headings.indexOf("Room dimensions and seating")).toBeLessThan(headings.indexOf("Room and site conditions"));
    expect(headings.indexOf("Room and site conditions")).toBeLessThan(headings.indexOf("Site survey"));
    expect(screen.getByRole("spinbutton", { name: "Length (m)" })).toBeVisible();
  });

  it("counts a site visit status as an answered survey item", () => {
    function Survey() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({});
      return <DiscoveryExpertBuilder questions={getVisibleDiscoveryQuestions("meeting-room", {})} answers={answers}
        notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]} onAnswersChange={setAnswers}
        onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()}
        onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />;
    }
    render(<Survey />);

    fireEvent.click(screen.getByRole("button", { name: "These details need an onsite check" }));
    expect(screen.getByText("Needs site visit")).toBeVisible();
    expect(screen.getByRole("button", { name: /Site conditions 1 of 1 answered/ })).toBeVisible();
    expect(screen.getByText(/^1 of \d+ answered$/)).toBeVisible();
  });

  it("hides room features and offers HDMI and USB Host for source devices", () => {
    function Survey() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({
        "physical-source-inputs": JSON.stringify([{ id: "input-1", name: "Room PC", type: "room-pc-uc-source", position: "room-rack", connector: "unknown" }]),
      });
      return <DiscoveryExpertBuilder questions={getVisibleDiscoveryQuestions("meeting-room", {})}
        answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]} onAnswersChange={setAnswers}
        onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()}
        onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />;
    }
    render(<Survey />);

    fireEvent.click(screen.getByRole("button", { name: /Sources & inputs/ }));
    expect(screen.queryByRole("heading", { name: "Room features" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Connection"), { target: { value: "hdmi-usb-host" } });
    expect(screen.getByLabelText("Connection")).toHaveValue("hdmi-usb-host");
    expect(screen.getByText("Room PC · Room equipment rack · HDMI and USB Host")).toBeVisible();
  });

  it("does not reopen room features from a follow-up link", () => {
    render(<DiscoveryExpertBuilder questions={getVisibleDiscoveryQuestions("meeting-room", {})} answers={{}} notes={{}} confirmed={{}}
      topology={createBlankProjectTopology()} issues={[]} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()}
      onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" initialQuestionId="source-connection"
      followUp={{ onReturn: vi.fn() }} />);

    expect(screen.queryByRole("heading", { name: "Room features" })).toBeNull();
    expect(screen.getByText("This question is no longer part of the room brief.")).toBeVisible();
  });

  it("ends on the decided room reading", () => {
    render(<DiscoveryExpertBuilder questions={getVisibleDiscoveryQuestions("meeting-room", {})}
      answers={{ opportunity: "meeting-room", market: "corporate", "room-occupancy": "12", "display-behaviour": "independent-routing-per-display", "uc-purpose": ["video-conferencing"] }}
      notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    fireEvent.click(screen.getByRole("button", { name: /Review & validation/ }));
    expect(screen.getByRole("heading", { name: "The decided room" })).toBeVisible();
    expect(screen.getByText("What this room needs")).toBeVisible();
    expect(screen.getByText("Check on site")).toBeVisible();
    expect(screen.getByText("This changes if")).toBeVisible();
  });
});

it("sets the camera band from an exact count and keeps the current link stable after option changes", () => {
  function Survey() {
    const [answers, setAnswers] = useState<DiscoveryAnswers>({
      opportunity: "meeting-room", "uc-purpose": ["video-conferencing"], "uc-camera": ["usb-ptz-camera"],
    });
    return <DiscoveryExpertBuilder questions={getVisibleDiscoveryQuestions("meeting-room", answers)} answers={answers}
      notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]} onAnswersChange={setAnswers}
      onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()}
      onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" initialQuestionId="uc-purpose" />;
  }
  render(<Survey />);
  expect(document.getElementById("expert-field-uc-purpose")).toHaveFocus();
  fireEvent.change(screen.getByRole("spinbutton", { name: "Exact number of cameras" }), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply quantity" }));
  expect(screen.getByRole("button", { name: /Three or four cameras/ })).toHaveAttribute("aria-pressed", "true");
  expect(document.getElementById("expert-question-uc-multi-camera-path")).toBeVisible();
});

it("returns from a review check to its owning question", () => {
  render(<DiscoveryExpertBuilder questions={getVisibleDiscoveryQuestions("", {})} answers={{}} notes={{}} confirmed={{}}
    topology={createBlankProjectTopology()} issues={[{ kind: "underspecified", questionIds: ["locations-connections"],
      title: "Location is open", detail: "The equipment position is missing.", followUpQuestion: "Where will the main rack go?" }]}
    onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
    onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);
  fireEvent.click(screen.getByRole("button", { name: /Review & validation/ }));
  fireEvent.click(screen.getByRole("button", { name: /Open positions/ }));
  expect(document.getElementById("expert-question-locations-connections")).toBeVisible();
  expect(document.getElementById("expert-field-locations-connections")).toHaveFocus();
});
