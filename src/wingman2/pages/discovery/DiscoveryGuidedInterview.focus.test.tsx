import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DiscoveryGuidedInterview } from "./DiscoveryGuidedInterview";
import type { DiscoveryQuestion } from "./discoveryTypes";

const questions: DiscoveryQuestion[] = [
  {
    id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
    options: [{ value: "a", label: "Option A" }],
  },
  {
    id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
    options: [{ value: "c", label: "Option C" }],
  },
];

describe("DiscoveryGuidedInterview focus", () => {
  it("focuses the first question, the completion heading, and back to the question", () => {
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    // Both answers are captured, so the walk opens in review mode at question
    // one, focused before the rep moves it.
    expect(screen.getByRole("heading", { name: "First question" })).toHaveFocus();

    // Each Next moves the reading and its focus together.
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByRole("heading", { name: "Second question" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByRole("heading", { name: "Check your answers" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Back to last question" }));
    expect(screen.getByRole("heading", { name: "Second question" })).toHaveFocus();
  });

  it("focuses the first open question when resuming a partial walk", () => {
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Second question" })).toHaveFocus();
  });

  it("focuses the first open question when entering focused re-verify", () => {
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c" }}
        notes={{}}
        confirmed={{ q1: true, q2: false }}
        onConfirmedChange={vi.fn()}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        initialReviewOpen
      />,
    );

    expect(screen.getByRole("heading", { name: "Second question" })).toHaveFocus();
  });
});