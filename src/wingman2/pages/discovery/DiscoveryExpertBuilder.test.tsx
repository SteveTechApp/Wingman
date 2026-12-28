import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createBlankProjectTopology } from "../../lib/projectTopology";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import { presentDiscoveryOptions } from "./discoveryOptionPresentation";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import { getExpertSurveySections } from "./expertDiscoverySurvey";
import type { DiscoveryAnswers } from "./discoveryTypes";
import { DiscoveryExpertBuilder } from "./DiscoveryExpertBuilder";

describe("expert room builder", () => {
  it("disables Save room brief while the write is in flight", () => {
    render(<DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "meeting-room" }).questions} answers={{}} notes={{}} confirmed={{}}
      topology={createBlankProjectTopology()} issues={[]} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()} savePending
      onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);
    expect(screen.getByRole("button", { name: "Save room brief" })).toBeDisabled();
  });

  it("groups the shared discovery questions into editable engineering sections", () => {
    const onAnswersChange = vi.fn();
    render(<DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "meeting-room" }).questions} answers={{}} notes={{}} confirmed={{}}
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
    render(<DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "meeting-room" }).questions} answers={{}} notes={{}} confirmed={{}}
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
      return <DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "meeting-room" }).questions} answers={answers}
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

  it("shows room-type field applicability and applies the shared site survey status rules", () => {
    const context: DiscoveryAnswers = {
      market: "corporate", environment: "huddle", opportunity: "meeting-room",
      scale: "single-small-room",
    };
    function Survey() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>(context);
      return <DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "meeting-room" }).questions} answers={answers}
        notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]} onAnswersChange={setAnswers}
        onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()}
        onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />;
    }
    render(<Survey />);

    const notApplicable = screen.getByRole("region", { name: "Site fields not applicable to this room type" });
    expect(within(notApplicable).getByText("Floor type")).toBeVisible();
    expect(within(notApplicable).getByText("Design coordination and responsibilities")).toBeVisible();
    expect(within(notApplicable).queryByText("Daylight and existing lighting")).toBeNull();
    expect(screen.getByRole("button", { name: "I have added the room details I know" })).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Length (m)" }), { target: { value: "7.5" } });
    expect(screen.getByRole("button", { name: "I have added the room details I know" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "I have added the room details I know" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "These details need an onsite check" }));
    fireEvent.change(screen.getByLabelText("Existing AV and sound system"), { target: { value: "Keep the wall display." } });
    expect(screen.getByRole("button", { name: "These details need an onsite check" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "I have added the room details I know" })).toHaveAttribute("aria-pressed", "false");
  });

  it("clears recorded site status when a room-size change removes the only recorded field", () => {
    const context: DiscoveryAnswers = {
      market: "corporate", environment: "meeting", opportunity: "meeting-room", scale: "single-room",
      "site-floor-type": "Raised floor", "site-survey": "site-details-recorded",
    };
    function Survey() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>(context);
      return <DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "meeting-room" }).questions}
        answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
        onAnswersChange={setAnswers} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
        onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />;
    }
    render(<Survey />);

    expect(screen.getByRole("button", { name: "I have added the room details I know" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    fireEvent.click(document.querySelector('[data-answer-value="single-small-room"]')!);

    const notApplicable = screen.getByRole("region", { name: "Site fields not applicable to this room type" });
    expect(within(notApplicable).getByLabelText("Floor type")).toHaveValue("Raised floor");
    const recorded = screen.getByRole("button", { name: "I have added the room details I know" });
    expect(recorded).toBeDisabled();
    expect(recorded).toHaveAttribute("aria-pressed", "false");
  });

  it("routes site and space edits through shared reconciliation and answer review", () => {
    const onReviewAnswer = vi.fn();
    const context: DiscoveryAnswers = {
      market: "corporate", environment: "huddle", opportunity: "meeting-room", scale: "single-small-room",
    };
    render(<DiscoveryExpertBuilder questions={resolveDiscovery(context, { application: "meeting-room" }).questions}
      answers={context} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onReviewAnswer={onReviewAnswer} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()}
      onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    fireEvent.change(screen.getByRole("spinbutton", { name: "Length (m)" }), { target: { value: "6" } });
    expect(onReviewAnswer).toHaveBeenLastCalledWith("site-survey", expect.any(Function), expect.any(Function));
    let [id, update] = onReviewAnswer.mock.calls.at(-1)!;
    expect(id).toBe("site-survey");
    let next = update(context);
    expect(next).toMatchObject({
      "room-length": "6", "site-survey": "site-details-recorded",
    });

    fireEvent.change(screen.getByRole("spinbutton", { name: "Number of spaces or zones" }), { target: { value: "2" } });
    [id, update] = onReviewAnswer.mock.calls.at(-1)!;
    next = update({ ...context, "physical-space-count": "1" });
    expect(id).toBe("site-survey");
    expect(next).toMatchObject({
      "physical-space-count": "2", scale: "multi-room", "site-derived-scale": "multi-room",
      "site-survey": "site-details-recorded",
    });
  });

  it("prunes site-fact options through the shared review path when the room size changes", () => {
    const onReviewAnswer = vi.fn();
    const context: DiscoveryAnswers = {
      market: "corporate", environment: "meeting", opportunity: "meeting-room", scale: "multi-room",
      control: ["touch-panel"], "control-operation": ["control-room-modes"],
      audio: ["room-audio"], "audio-zones": ["combinable-audio-zones"],
    };
    render(<DiscoveryExpertBuilder questions={resolveDiscovery(context, { application: "meeting-room" }).questions}
      answers={context} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onReviewAnswer={onReviewAnswer} onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()}
      onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()}
      onContinue={vi.fn()} savedMessage="" />);

    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Room size" })).getByRole("button", { name: /Single large room/ }));
    const [id, update] = onReviewAnswer.mock.calls.at(-1)!;
    expect(id).toBe("scale");
    const next = update(context);
    expect(next).toMatchObject({ scale: "single-large-room" });
    expect(next).not.toHaveProperty("control-operation");
    expect(next).not.toHaveProperty("audio-zones");
  });

  it("shows inferred room coverage in People and spaces with Change room size and keeps the chosen room size", () => {
    const inferred: DiscoveryAnswers = {
      market: "corporate", environment: "huddle", opportunity: "meeting-room",
      scale: "single-small-room", "environment-inferred-scale": "single-small-room",
    };
    function Survey() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>(inferred);
      const [mountKey, setMountKey] = useState(0);
      return <>
        <button type="button" onClick={() => setMountKey(key => key + 1)}>Remount survey</button>
        <DiscoveryExpertBuilder key={mountKey} questions={resolveDiscovery(answers, { application: "meeting-room" }).questions}
          answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
          onAnswersChange={setAnswers} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
          onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />
      </>;
    }
    render(<Survey />);

    expect(screen.getByText(/This room covers one small room/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    const group = screen.getByRole("group", { name: "Room size" });
    const current = within(group).getByRole("button", { name: /Single small room/ });
    expect(current).toHaveAttribute("aria-pressed", "true");
    expect(current).toHaveFocus();
    fireEvent.click(within(group).getByRole("button", { name: /Single large room/ }));
    expect(within(group).getByRole("button", { name: /Single large room/ })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Remount survey" }));
    expect(screen.getByRole("button", { name: "Change room size" })).toBeVisible();
    expect(screen.queryByText(/This room covers one small room/)).toBeNull();
    expect(screen.getByText(/Room size:/)).toHaveTextContent(/Single large room/);
  });

  it("routes an Expert room-size change through the shared answer review", () => {
    const onReviewAnswer = vi.fn();
    const onConfirm = vi.fn();
    const context: DiscoveryAnswers = {
      market: "corporate", environment: "huddle", opportunity: "meeting-room",
      scale: "single-small-room", "environment-inferred-scale": "single-small-room",
    };
    render(<DiscoveryExpertBuilder questions={resolveDiscovery(context, { application: "meeting-room" }).questions}
      answers={context} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onReviewAnswer={onReviewAnswer} onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={onConfirm}
      onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()}
      onContinue={vi.fn()} savedMessage="" />);

    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Room size" })).getByRole("button", { name: /Single large room/ }));
    expect(onReviewAnswer).toHaveBeenLastCalledWith("scale", expect.any(Function), expect.any(Function));
    const [id, update, afterApply] = onReviewAnswer.mock.calls.at(-1)!;
    expect(id).toBe("scale");
    const next = update(context);
    expect(next).toMatchObject({ scale: "single-large-room" });
    expect(next).not.toHaveProperty("environment-inferred-scale");
    afterApply();
    expect(onConfirm).toHaveBeenCalledWith("scale", false);
  });

  it("keeps venue room-size wording on the Expert starting-coverage control", () => {
    const answers: DiscoveryAnswers = {
      market: "hospitality", environment: "sports", opportunity: "hospitality",
      scale: "single-venue-area", "environment-inferred-scale": "single-venue-area",
    };
    render(<DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "hospitality" }).questions}
      answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    expect(screen.getByText(/This room covers one viewing area/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    const group = screen.getByRole("group", { name: "Room size" });
    expect(within(group).getByRole("button", { name: /One viewing area/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: /Several viewing areas/ })).toBeVisible();
  });

  it("uses the resolved venue scale wording in the Expert room summary", () => {
    const answers: DiscoveryAnswers = {
      market: "hospitality", environment: "sports", opportunity: "hospitality",
      scale: "multi-room", "environment-inferred-scale": "single-venue-area",
    };
    render(<DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "hospitality" }).questions}
      answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    expect(screen.getByText(/Room size:/)).toHaveTextContent(/Several viewing areas/);
    fireEvent.click(screen.getByRole("button", { name: /Review & validation/ }));
    expect(screen.getByText("Coverage: Several viewing areas")).toBeVisible();
  });

  it("offers Change room size in the Expert room-size follow-up", () => {
    const onReviewAnswer = vi.fn();
    const answers: DiscoveryAnswers = {
      market: "corporate", environment: "huddle", opportunity: "meeting-room",
      scale: "single-small-room", "environment-inferred-scale": "single-small-room",
    };
    render(<DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "meeting-room" }).questions}
      answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onReviewAnswer={onReviewAnswer} onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()}
      onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()}
      onContinue={vi.fn()} savedMessage="" initialQuestionId="scale" followUp={{ onReturn: vi.fn() }} />);

    expect(screen.getByText(/This room covers one small room/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Room size" })).getByRole("button", { name: /Single large room/ }));
    expect(onReviewAnswer).toHaveBeenCalledWith("scale", expect.any(Function), expect.any(Function));
  });

  it("switches the source question from quick choices to the shared device list", () => {
    function Survey() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({});
      return <DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "meeting-room" }).questions}
        answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]} onAnswersChange={setAnswers}
        onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()}
        onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />;
    }
    render(<Survey />);

    fireEvent.click(screen.getByRole("button", { name: /Sources & inputs/ }));
    expect(screen.queryByLabelText("Connection")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Local laptop connection (BYOD)" }));
    fireEvent.click(screen.getByRole("button", { name: "List each device and where it sits" }));
    expect(screen.getByLabelText("Connection")).toBeVisible();
    expect(screen.getAllByDisplayValue("Local laptop connection (BYOD)").some(element => element.tagName === "INPUT")).toBe(true);
    expect(document.querySelector('[data-answer-value="user-laptops"]')).toBeNull();
  });

  it("hides room features and offers HDMI and USB Host for source devices", () => {
    function Survey() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({
        "physical-source-inputs": JSON.stringify([{ id: "input-1", name: "Room PC", type: "room-pc-uc-source", position: "room-rack", connector: "unknown" }]),
      });
      return <DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "meeting-room" }).questions}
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
    render(<DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "meeting-room" }).questions} answers={{}} notes={{}} confirmed={{}}
      topology={createBlankProjectTopology()} issues={[]} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()}
      onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" initialQuestionId="source-connection"
      followUp={{ onReturn: vi.fn() }} />);

    expect(screen.queryByRole("heading", { name: "Room features" })).toBeNull();
    expect(screen.getByText("This question is no longer part of the room brief.")).toBeVisible();
  });

  it("marks room-guide typical options while keeping other compatible options available", () => {
    const guide = getDiscoveryRoomGuide("education", "classroom")!;
    render(<DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "classroom", roomGuide: guide }).questions}
      roomGuide={guide} answers={{}} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    fireEvent.click(screen.getByRole("button", { name: /Displays & viewing/ }));
    const typical = document.querySelector('[data-answer-value="single-large-flat-panel"]')?.closest("button");
    expect(typical?.textContent).toContain("Typical for this room");
    expect(typical).toHaveAccessibleDescription("Typical for this room");
    expect(document.querySelector('[data-answer-value="three-large-flat-panels"]')?.closest("button")).not.toBeNull();
  });

  it("uses the room profile for typical choices, filtering and disclosures across the survey topics", () => {
    const guide = getDiscoveryRoomGuide("corporate", "huddle")!;
    const answers: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "huddle", scale: "single-small-room",
      control: ["simple-auto"], audio: ["room-audio"], "uc-purpose": ["no-uc"],
    };
    render(<DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "meeting-room", roomGuide: guide }).questions}
      roomGuide={guide} roomProfile={resolveDiscovery(answers, { application: "meeting-room", roomGuide: guide }).profile}
      answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    fireEvent.click(screen.getByRole("button", { name: /Control & operation/ }));
    const remote = document.getElementById("expert-question-remote-management")!;
    expect(within(remote).getByRole("button", { name: /See device status and receive fault alerts/ })).toHaveTextContent("Typical for this room");
    const remoteDisclosure = remote.querySelector("details")!;
    expect(remoteDisclosure.querySelector("summary")?.textContent).toBe("More support choices");
    expect(remoteDisclosure.hasAttribute("open")).toBe(false);
    expect(remoteDisclosure.querySelector('[data-answer-value="manage-updates"]')).not.toBeNull();
    const actions = document.getElementById("expert-question-control-operation")!;
    expect(actions.querySelector('[data-answer-value="control-lighting"]')).toBeNull();
    expect(within(actions).getByRole("button", { name: /Start and shut down the room/ })).toHaveTextContent("Typical for this room");

    fireEvent.click(screen.getByRole("button", { name: /Audio/ }));
    const zones = document.getElementById("expert-question-audio-zones")!;
    expect(zones.querySelector('[data-answer-value="combinable-audio-zones"]')).toBeNull();
    const acoustics = document.getElementById("expert-question-room-acoustics")!;
    expect(acoustics.querySelector('[data-answer-value="deep-tiered-room"]')).toBeNull();
    expect(acoustics.querySelector('[data-answer-value="outdoor-exposed"]')).toBeNull();
    expect(within(acoustics).getByRole("button", { name: /Absorptive finishes or existing treatment/ })).toHaveTextContent("Typical for this room");

    fireEvent.click(screen.getByRole("button", { name: /Displays & viewing/ }));
    const display = document.getElementById("expert-question-primary-display")!;
    expect(within(display).getByTestId("expert-room-question-guidance")).toHaveTextContent("Ask what everyone at the table will look at during a quick meeting.");
    expect(within(display).getByRole("button", { name: /One large flat panel display/ })).toHaveTextContent("Typical for this room");
    const displayDisclosure = display.querySelector("details")!;
    expect(displayDisclosure.querySelector("summary")?.textContent).toBe("More main screen choices");
    expect(displayDisclosure.querySelector('[data-answer-value="dual-large-flat-panels"]')).not.toBeNull();
    const repeaters = document.getElementById("expert-question-repeater-displays")!;
    expect(repeaters.querySelector("details summary")?.textContent).toBe("More extra screen choices");
    const picture = document.getElementById("expert-question-signal-standard")!;
    expect(within(picture).getByRole("button", { name: /Standard HD/ })).toHaveTextContent("Typical for this room");
    const pictureDisclosure = picture.querySelector("details")!;
    expect(pictureDisclosure.querySelector("summary")?.textContent).toBe("More picture quality choices");
    expect(pictureDisclosure.querySelector('[data-answer-value="4k60-hdr-hdcp"]')).not.toBeNull();
    expect(document.getElementById("expert-question-network-path")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Sources & inputs/ }));
    const sources = document.getElementById("expert-question-source-device-workflows")!;
    expect(sources.querySelector("details summary")?.textContent).toBe("Other devices and feeds");
    expect(sources.querySelector('[data-answer-value="cameras-production"]')?.closest("details")).not.toBeNull();
    expect(sources.querySelectorAll("details summary")[2]?.textContent).toBe("Video leaving this room");
  });

  it("matches the shared room-profile presentation for the listed topics in a divisible room", () => {
    const guide = getDiscoveryRoomGuide("corporate", "divisible")!;
    const answers: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "divisible", scale: "single-room",
      "physical-space-count": "2", "physical-space-features": ["Divisible room"],
      control: ["touch-panel"], audio: ["room-audio"], "uc-purpose": ["video-conferencing"],
      "uc-platform": ["microsoft-teams-room"], "uc-camera": ["fixed-usb-camera"],
      "source-device-workflows": ["user-laptops"], "network-path": "no-network-distribution",
    };
    const resolved = resolveDiscovery(answers, { application: "meeting-room", roomGuide: guide });
    const listedIds = [
      "remote-management", "control-operation", "audio-zones", "room-acoustics", "signal-standard",
      "primary-display", "repeater-displays", "display-behaviour", "source-device-workflows",
      "byod-connection-points", "network-path",
    ];
    expect(resolved.questions.map(question => question.id)).toEqual(expect.arrayContaining(listedIds));
    render(<DiscoveryExpertBuilder questions={resolved.questions} roomGuide={guide} roomProfile={resolved.profile}
      answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    for (const section of getExpertSurveySections(resolved.questions)) {
      const questions = section.rows.filter(question => listedIds.includes(question.id));
      if (!questions.length) continue;
      fireEvent.click(screen.getByRole("button", { name: new RegExp(section.title) }));
      for (const question of questions) {
        const presentation = presentDiscoveryOptions(question, resolved.profile, answers, guide);
        const article = document.getElementById(`expert-question-${question.id}`)!;
        expect(article, question.id).not.toBeNull();
        const primary = Array.from(article.querySelectorAll(".wm-room-wizard-options[role='group'] > button[data-answer-value]"))
          .filter(button => !button.closest("details"));
        expect(primary.map(button => button.getAttribute("data-answer-value")), `${question.id} primary`)
          .toEqual(presentation.primary.map(option => option.value));
        for (const button of primary) {
          const value = button.getAttribute("data-answer-value")!;
          const isTypical = presentation.typicalValues.includes(value);
          expect(button.textContent?.includes("Typical for this room"), `${question.id} ${value} typical`).toBe(isTypical);
          expect(button.getAttribute("aria-describedby"), `${question.id} ${value} description`).toBe(isTypical ? `expert-typical-${question.id}-${value}` : null);
        }
        const stored = answers[question.id];
        const selected = Array.isArray(stored) ? stored.map(String) : stored ? [String(stored)] : [];
        const disclosures = Array.from(article.querySelectorAll("details.wm-essential-site-details"));
        expect(disclosures.length, `${question.id} disclosure count`).toBe(presentation.disclosures.length);
        disclosures.forEach((details, index) => {
          const group = presentation.disclosures[index];
          const selectedCount = group.options.filter(option => selected.includes(option.value)).length;
          expect(details.querySelector("summary")?.textContent, `${question.id} ${group.label} summary`)
            .toBe(`${group.label}${selectedCount ? ` (${selectedCount} selected)` : ""}`);
          expect(details.hasAttribute("open"), `${question.id} ${group.label} open`).toBe(selectedCount > 0);
          const buttons = Array.from(details.querySelectorAll("button[data-answer-value]"));
          expect(buttons.map(button => button.getAttribute("data-answer-value")), `${question.id} ${group.label} options`)
            .toEqual(group.options.map(option => option.value));
        });
      }
    }
  });

  it("opens an expert disclosure when it holds a recorded atypical answer", () => {
    const guide = getDiscoveryRoomGuide("corporate", "huddle")!;
    const answers: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "huddle", scale: "single-small-room",
      control: ["simple-auto"], audio: ["room-audio"], "uc-purpose": ["no-uc"],
      "remote-management": ["manage-updates"], "primary-display": "three-large-flat-panels",
    };
    render(<DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "meeting-room", roomGuide: guide }).questions}
      roomGuide={guide} roomProfile={resolveDiscovery(answers, { application: "meeting-room", roomGuide: guide }).profile}
      answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    fireEvent.click(screen.getByRole("button", { name: /Control & operation/ }));
    const remote = document.getElementById("expert-question-remote-management")!;
    const remoteDisclosure = remote.querySelector("details")!;
    expect(remoteDisclosure.querySelector("summary")?.textContent).toBe("More support choices (1 selected)");
    expect(remoteDisclosure.hasAttribute("open")).toBe(true);
    expect(within(remote).getByRole("button", { name: /Manage firmware or configuration changes/ })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: /Displays & viewing/ }));
    const display = document.getElementById("expert-question-primary-display")!;
    const displayDisclosure = display.querySelector("details")!;
    expect(displayDisclosure.querySelector("summary")?.textContent).toBe("More main screen choices (1 selected)");
    expect(displayDisclosure.hasAttribute("open")).toBe(true);
    expect(within(display).getByRole("button", { name: /Three large flat panel displays/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows classroom guide typical sources and picture choices with the other choices disclosed", () => {
    const guide = getDiscoveryRoomGuide("education", "classroom")!;
    const answers: DiscoveryAnswers = {
      opportunity: "classroom", market: "education", environment: "classroom",
      "source-device-workflows": ["user-laptops"], "byod-connection-points": ["byod-hdmi-input"],
      "uc-purpose": ["no-uc"], control: ["touch-panel"], audio: ["room-audio"],
    };
    render(<DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "classroom", roomGuide: guide }).questions}
      roomGuide={guide} roomProfile={resolveDiscovery(answers, { application: "classroom", roomGuide: guide }).profile}
      answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);

    fireEvent.click(screen.getByRole("button", { name: /Sources & inputs/ }));
    const sources = document.getElementById("expert-question-source-device-workflows")!;
    expect(within(sources).getByTestId("expert-room-question-guidance")).toHaveTextContent("Check the lectern computer, instructor laptop");
    expect(within(sources).getByText(/Typical for this room: Room PC, Local laptop connection \(BYOD\), Visualiser/)).toBeVisible();
    expect(sources.querySelector('[data-answer-value="user-laptops"]')?.closest("details")).toBeNull();
    const signage = sources.querySelector('[data-answer-value="signage-media-players"]')!;
    expect(signage.closest("details")?.querySelector("summary")?.textContent).toBe("Other devices and feeds");
    const outgoing = sources.querySelector('[data-answer-value="streaming-feed-out"]')!;
    expect(outgoing.closest("details")?.querySelector("summary")?.textContent).toBe("Video leaving this room");
    const laptop = document.getElementById("expert-question-byod-connection-points")!;
    expect(within(laptop).getByRole("button", { name: /An HDMI cable for picture and sound/ })).toHaveTextContent("Typical for this room");
    const mst = laptop.querySelector('[data-answer-value="byod-usbc-mst"]')!;
    expect(mst.closest("details")?.querySelector("summary")?.textContent).toBe("Other laptop connections");

    fireEvent.click(screen.getByRole("button", { name: /Displays & viewing/ }));
    const display = document.getElementById("expert-question-primary-display")!;
    const three = display.querySelector('[data-answer-value="three-large-flat-panels"]')!;
    expect(three.closest("details")?.querySelector("summary")?.textContent).toBe("More main screen choices");
    const picture = document.getElementById("expert-question-signal-standard")!;
    expect(within(picture).getByRole("button", { name: /Standard HD/ })).toHaveTextContent("Typical for this room");
    expect(within(picture).getByRole("button", { name: /Standard 4K/ })).toHaveTextContent("Typical for this room");
    const hdr = picture.querySelector('[data-answer-value="4k60-hdr-hdcp"]')!;
    expect(hdr.closest("details")?.querySelector("summary")?.textContent).toBe("More picture quality choices");
  });

  it("ends on the decided room reading", () => {
    render(<DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "meeting-room" }).questions}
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
    return <DiscoveryExpertBuilder questions={resolveDiscovery(answers, { application: "meeting-room" }).questions} answers={answers}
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
  render(<DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "" }).questions} answers={{}} notes={{}} confirmed={{}}
    topology={createBlankProjectTopology()} issues={[{ kind: "underspecified", questionIds: ["locations-connections"],
      title: "Location is open", detail: "The equipment position is missing.", followUpQuestion: "Where will the main rack go?" }]}
    onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
    onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);
  fireEvent.click(screen.getByRole("button", { name: /Review & validation/ }));
  fireEvent.click(screen.getByRole("button", { name: /Open positions/ }));
  expect(document.getElementById("expert-question-locations-connections")).toBeVisible();
  expect(document.getElementById("expert-field-locations-connections")).toHaveFocus();
});
