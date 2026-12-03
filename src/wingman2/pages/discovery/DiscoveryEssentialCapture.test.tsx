import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DiscoveryEssentialCapture } from "./DiscoveryEssentialCapture";
import { baseDiscoveryQuestions, getVisibleDiscoveryQuestions } from "./discoveryQuestions";
import type { DiscoveryAnswers, DiscoveryNotes } from "./discoveryTypes";

describe("essential capture", () => {
  it("disables Save room brief while the write is in flight", () => {
    render(<DiscoveryEssentialCapture questions={baseDiscoveryQuestions.filter(question => question.id === "opportunity")} answers={{}} notes={{}}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
      onContinue={vi.fn()} onDetails={vi.fn()} savePending />);
    expect(screen.getByRole("button", { name: "Save room brief" })).toBeDisabled();
  });

  it("asks one question at a time and keeps unknown answers open", () => {
    const onContinue = vi.fn();
    const onChanged = vi.fn();
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({ displays: "two-displays", "room-length": "8", "room-width": "6", "room-height": "3.2", "room-layout": "24 seats around a table" });
      const [notes, setNotes] = useState<DiscoveryNotes>({ opportunity: "Use the existing room displays" });
      return <DiscoveryEssentialCapture questions={baseDiscoveryQuestions.filter(question => ["opportunity", "sources", "displays"].includes(question.id))} answers={answers} notes={notes} onAnswersChange={setAnswers} onNotesChange={setNotes} onChanged={onChanged} onSave={vi.fn()} onContinue={onContinue} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    fireEvent.click(screen.getByText("Room measurements and notes (optional)"));
    expect(screen.getByLabelText("Length (m)")).toHaveValue(8);
    expect(screen.getByLabelText("Width (m)")).toHaveValue(6);
    expect(screen.getByLabelText("Height (m)")).toHaveValue(3.2);
    expect(screen.getByDisplayValue("24 seats around a table")).toBeVisible();
    expect(screen.getByDisplayValue("Use the existing room displays")).toBeVisible();
    expect(screen.queryByTestId("discovery-brief-question-sources")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    fireEvent.click(screen.getByTestId("discovery-brief-question-sources").querySelector('[data-answer-value="one-source"]')!);
    expect(onChanged).toHaveBeenCalledWith("sources");
    expect(screen.queryByLabelText(/Confirmed with/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "See room recommendations" }));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("uses source quantities from the device step and offers an estimate after switching to unknown", () => {
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({});
      const questions = getVisibleDiscoveryQuestions("", answers)
        .filter(question => ["sources", "source-device-workflows", "displays"].includes(question.id));
      return <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
        onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
        onContinue={vi.fn()} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    const devices = screen.getByTestId("discovery-brief-question-source-device-workflows");
    fireEvent.click(devices.querySelector('[data-answer-value="room-pc-uc-source"]')!);
    fireEvent.click(devices.querySelector('[data-answer-value="signage-media-players"]')!);
    fireEvent.click(screen.getByText("Adjust source quantities (2 counted)"));
    fireEvent.change(screen.getByLabelText(/(?:media player|signage)/i), { target: { value: "3" } });
    expect(screen.getByText("Adjust source quantities (4 counted)")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-displays")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "I can only estimate the source count" }));
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-sources")).toBeVisible();
  });

  it("skips the display total for a known primary and repeater range, and restores it if the range is unknown", () => {
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({});
      const questions = getVisibleDiscoveryQuestions("", answers)
        .filter(question => ["primary-display", "repeater-displays", "displays", "display-behaviour"].includes(question.id));
      return <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
        onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
        onContinue={vi.fn()} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    fireEvent.click(screen.getByTestId("discovery-brief-question-primary-display").querySelector('[data-answer-value="dual-large-flat-panels"]')!);
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    const repeaters = screen.getByTestId("discovery-brief-question-repeater-displays");
    fireEvent.click(repeaters.querySelector('[data-answer-value="one-two-repeater-displays"]')!);
    expect(screen.getByText("Planned video feeds: 3–4.")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-display-behaviour")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByTestId("discovery-brief-question-repeater-displays").querySelector('[data-answer-value="unknown-repeater-displays"]')!);
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-displays")).toBeVisible();
  });

  it("skips the inferred scale in the normal sports-bar flow and lets the rep edit it", () => {
    const answers = { market: "hospitality", environment: "sports", opportunity: "hospitality", scale: "single-venue-area", "environment-inferred-scale": "single-venue-area" };
    const questions = getVisibleDiscoveryQuestions("hospitality", answers)
      .filter(question => ["opportunity", "scale", "sources", "source-device-workflows"].includes(question.id));
    render(<DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
      onContinue={vi.fn()} onDetails={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    expect(screen.queryByTestId("discovery-brief-question-scale")).toBeNull();
    expect(screen.getByText(/Starting coverage is one viewing area/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Change coverage" }));
    expect(screen.getByTestId("discovery-brief-question-scale")).toBeVisible();
  });

  it("shows inferred lecture-theatre capacity as an estimate and leaves dimensions open", () => {
    render(<DiscoveryEssentialCapture
      questions={baseDiscoveryQuestions.filter(question => ["opportunity", "scale"].includes(question.id))}
      answers={{ opportunity: "classroom", scale: "single-large-room", "room-occupancy": "100" }}
      notes={{ "room-occupancy": "Starting estimate from Education · Lecture theatre: the capacity is approximate." }}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
      onContinue={vi.fn()} onDetails={vi.fn()}
    />);
    fireEvent.click(screen.getByText("Room measurements and notes (optional)"));
    expect(screen.getByLabelText(/Expected number of people \(starting estimate\)/)).toHaveValue(100);
    expect(screen.getByText(/capacity is approximate/)).toBeVisible();
    expect(screen.getByLabelText("Length (m)")).toHaveValue(null);
    expect(screen.getByLabelText("Width (m)")).toHaveValue(null);
    expect(screen.getByLabelText("Height (m)")).toHaveValue(null);
  });
});

it("walks mixed equipment, livestreaming and existing AV through the same room brief", () => {
  const onContinue = vi.fn();
  function Capture() {
    const [answers, setAnswers] = useState<DiscoveryAnswers>({});
    const [notes, setNotes] = useState<DiscoveryNotes>({});
    return <DiscoveryEssentialCapture
      questions={getVisibleDiscoveryQuestions(String(answers.opportunity || ""), answers)}
      answers={answers} notes={notes} onAnswersChange={setAnswers} onNotesChange={setNotes}
      onChanged={vi.fn()} onSave={vi.fn()} onContinue={onContinue} onDetails={vi.fn()}
      roomLayout={<button type="button">Add cable route</button>}
    />;
  }
  render(<Capture />);

  function choose(id: string, value: string) {
    fireEvent.click(screen.getByTestId(`discovery-brief-question-${id}`).querySelector(`[data-answer-value="${value}"]`)!);
  }

  expect(screen.getByRole("heading", { name: "What will people use this room for?" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "See room recommendations" })).toBeNull();
  choose("opportunity", "meeting-room");
  fireEvent.click(screen.getByRole("button", { name: "What connects" }));
  choose("source-device-workflows", "room-pc-uc-source");
  choose("source-device-workflows", "user-laptops");
  fireEvent.click(screen.getByText("Device details (optional)"));
  fireEvent.change(screen.getByLabelText("Device names, equipment to keep and connections"), {
    target: { value: "Keep the rack PC. Visitors connect laptops at the table." },
  });
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  expect(screen.getByTestId("discovery-brief-question-byod-connection-points")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Sound, calls & streaming" }));
  choose("audio", "display-audio");
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  choose("uc-purpose", "live-stream-out");
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  choose("stream-feed", "stream-presentation");
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  choose("stream-audience", "stream-private");

  fireEvent.click(screen.getByRole("button", { name: "Room & site" }));
  choose("locations-connections", "source-position-table");
  fireEvent.click(screen.getByText("Record devices and cable routes (optional)"));
  expect(screen.getByRole("button", { name: "Add cable route" })).toBeVisible();
  fireEvent.change(screen.getByLabelText("What connects to what?"), { target: { value: "Table to the front wall, approximately 15 m." } });
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  fireEvent.change(screen.getByLabelText("Existing AV and sound system"), { target: { value: "Keep the front display." } });
  choose("site-survey", "site-visit-needed");

  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(screen.getByRole("heading", { name: "Review the room brief" })).toHaveFocus();
  fireEvent.click(screen.getByText(/Room & site \(\d+ open\)/));
  const survey = screen.getByText("What do we already know about the site?").closest("li")!;
  expect(within(survey).getByText("To confirm")).toBeVisible();
  expect(within(survey).getByText("Existing AV: Keep the front display.")).toBeVisible();
  expect(screen.getByText("Table to the front wall, approximately 15 m.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Edit What do we already know about the site?" }));
  expect(screen.getByLabelText("Existing AV and sound system")).toHaveValue("Keep the front display.");
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  fireEvent.click(screen.getByRole("button", { name: "See room recommendations" }));
  expect(onContinue).toHaveBeenCalledOnce();
});
