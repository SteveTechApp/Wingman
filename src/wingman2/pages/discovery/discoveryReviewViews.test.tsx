import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createBlankProjectTopology } from "../../lib/projectTopology";
import { DiscoveryEssentialCapture } from "./DiscoveryEssentialCapture";
import { DiscoveryExpertBuilder } from "./DiscoveryExpertBuilder";
import { DiscoveryGuidedInterview } from "./DiscoveryGuidedInterview";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import type { DiscoveryReviewModel } from "./discoveryReviewModel";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";

const reviewModel: DiscoveryReviewModel = {
  missingAnswers: [{
    id: "missing-site-evidence",
    kind: "missing-answer",
    title: "Site survey needs confirmation",
    detail: "The site survey answer is missing.",
    questionIds: ["site-survey"],
    ownerQuestionId: "site-survey",
    ownerLabel: "Site survey",
    nextQuestion: "What site evidence is available?",
  }],
  contradictions: [{
    id: "contradiction-room",
    kind: "contradiction",
    title: "Answer does not fit the room decision",
    detail: "The room size and partition do not fit together.",
    questionIds: ["scale"],
    ownerQuestionId: "scale",
    ownerLabel: "Room size",
    nextQuestion: "Which room size should change?",
  }],
  siteChecks: [{
    id: "site-check-survey",
    kind: "site-check",
    title: "Site survey details to confirm",
    detail: "Confirm these site details during the site survey: Room acoustics and noise.",
    questionIds: ["site-survey"],
    ownerQuestionId: "site-survey",
    ownerLabel: "Site survey",
    nextQuestion: "Who will confirm the open site details during the site survey?",
  }],
  nextQuestions: [{
    id: "next-question-site",
    question: "Who will confirm the open site details during the site survey?",
    reason: "Site survey details to confirm",
    source: "site-check",
    ownerQuestionId: "site-survey",
    ownerLabel: "Site survey",
  }],
  canProceedToRecommendation: false,
};

function expectSharedGroups() {
  expect(screen.getByRole("heading", { name: /Missing answers/ })).toBeVisible();
  expect(screen.getByRole("heading", { name: /Contradictions/ })).toBeVisible();
  expect(screen.getByRole("heading", { name: /Site checks/ })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Next questions (1)" })).toBeVisible();
  expect(screen.getAllByText("Site survey details to confirm").length).toBeGreaterThan(0);
  const nextQuestions = document.querySelector('[data-review-group="next-questions"]') as HTMLElement;
  expect(within(nextQuestions).getByRole("button", { name: /^Answer site survey for/i })).toBeVisible();
  expect(within(nextQuestions).queryByRole("listitem")).toBeNull();
  expect(within(nextQuestions).queryByText("Who will confirm the open site details during the site survey?")).toBeNull();
}

describe("shared review and validation in the three Discovery views", () => {
  it("shows the same review groups in Simplified and opens the owning site question", () => {
    render(<DiscoveryEssentialCapture
      questions={resolveDiscovery({}, { application: "meeting-room" }).questions}
      answers={{}}
      notes={{}}
      reviewModel={reviewModel}
      onAnswersChange={vi.fn()}
      onNotesChange={vi.fn()}
      onChanged={vi.fn()}
      onSave={vi.fn()}
      onContinue={vi.fn()}
      onDetails={vi.fn()}
    />);

    fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
    expectSharedGroups();
    fireEvent.click(screen.getAllByRole("button", { name: /^Open site survey for/i })[0]);
    expect(screen.getByTestId("discovery-brief-question-site-survey")).toBeVisible();
  });

  it("shows the same review groups in Guided and returns to the owning question", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "site-survey", shortLabel: "Site survey", section: "Site",
        question: "What site evidence is available?", prompt: "Record what is known.",
        why: "", required: true, capturePlaceholder: "",
        options: [{ value: "site-details-recorded", label: "I have added the room details I know" }],
      },
      {
        id: "sources", shortLabel: "Sources", section: "Inputs",
        question: "How many sources?", prompt: "Count the sources.",
        why: "", required: true, capturePlaceholder: "",
        options: [{ value: "one-source", label: "1 source" }],
      },
    ];
    const answers: DiscoveryAnswers = { "site-survey": "site-details-recorded", sources: "one-source" };
    render(<DiscoveryGuidedInterview
      questions={questions}
      answers={answers}
      notes={{}}
      reviewModel={reviewModel}
      onAnswersChange={vi.fn()}
      onNotesChange={vi.fn()}
      onExit={vi.fn()}
      onComplete={vi.fn()}
    />);

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByRole("heading", { name: "Check your answers" })).toBeVisible();
    expectSharedGroups();
    const nextQuestions = document.querySelector('[data-review-group="next-questions"]') as HTMLElement;
    fireEvent.click(within(nextQuestions).getByRole("button", { name: /^Answer site survey for/i }));

    expect(screen.queryByRole("heading", { name: "Check your answers" })).toBeNull();
    expect(document.querySelector('[data-guided-question-id="site-survey"]')).toBeVisible();
    expect(screen.getByRole("heading", { name: "Who will check the room and site details?" })).toBeVisible();
  });

  it("shows the same review groups in Expert and opens the owning site question", () => {
    render(<DiscoveryExpertBuilder
      questions={resolveDiscovery({}, { application: "meeting-room" }).questions}
      answers={{}}
      notes={{}}
      confirmed={{}}
      topology={createBlankProjectTopology()}
      issues={[]}
      reviewModel={reviewModel}
      onAnswersChange={vi.fn()}
      onNotesChange={vi.fn()}
      onConfirm={vi.fn()}
      onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()}
      onSave={vi.fn()}
      onExport={vi.fn()}
      onContinue={vi.fn()}
      savedMessage=""
    />);

    fireEvent.click(screen.getByRole("button", { name: /Review & validation/ }));
    expectSharedGroups();
    const nextQuestions = document.querySelector('[data-review-group="next-questions"]') as HTMLElement;
    fireEvent.click(within(nextQuestions).getByRole("button", { name: /^Answer site survey for/i }));
    expect(document.getElementById("expert-field-site-survey")).toBeVisible();
    expect(document.getElementById("expert-field-site-survey")).toHaveFocus();
  });

  it("reaches a confirmed owner from Guided focused review instead of doing nothing", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "site-survey", shortLabel: "Site survey", section: "Site",
        question: "What site evidence is available?", prompt: "Record what is known.",
        why: "", required: true, capturePlaceholder: "",
        options: [{ value: "site-details-recorded", label: "I have added the room details I know" }],
      },
      {
        id: "sources", shortLabel: "Sources", section: "Inputs",
        question: "How many sources?", prompt: "Count the sources.",
        why: "", required: true, capturePlaceholder: "",
        options: [{ value: "one-source", label: "1 source" }],
      },
    ];
    const answers: DiscoveryAnswers = { "site-survey": "site-details-recorded", sources: "one-source" };
    render(<DiscoveryGuidedInterview
      questions={questions}
      answers={answers}
      notes={{}}
      confirmed={{ "site-survey": true, sources: false }}
      initialReviewOpen
      reviewModel={reviewModel}
      onAnswersChange={vi.fn()}
      onNotesChange={vi.fn()}
      onExit={vi.fn()}
      onComplete={vi.fn()}
    />);

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByRole("heading", { name: "Check your answers" })).toBeVisible();
    fireEvent.click(screen.getAllByRole("button", { name: /^Open site survey for/i })[0]);

    expect(screen.queryByRole("heading", { name: "Check your answers" })).toBeNull();
    expect(document.querySelector('[data-guided-question-id="site-survey"]')).toBeVisible();
  });

  it("keeps one compact Next questions link for an owner with several open items", () => {
    const repeatedModel: DiscoveryReviewModel = {
      ...reviewModel,
      nextQuestions: [
        reviewModel.nextQuestions[0],
        {
          ...reviewModel.nextQuestions[0],
          id: "next-question-site-missing",
          question: "What site evidence is available?",
          reason: "Site survey needs confirmation",
          source: "missing-answer",
        },
      ],
    };
    render(<DiscoveryEssentialCapture
      questions={resolveDiscovery({}, { application: "meeting-room" }).questions}
      answers={{}}
      notes={{}}
      reviewModel={repeatedModel}
      onAnswersChange={vi.fn()}
      onNotesChange={vi.fn()}
      onChanged={vi.fn()}
      onSave={vi.fn()}
      onContinue={vi.fn()}
      onDetails={vi.fn()}
    />);

    fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
    const nextQuestions = document.querySelector('[data-review-group="next-questions"]') as HTMLElement;
    expect(within(nextQuestions).getByRole("heading", { name: "Next questions (1)" })).toBeVisible();
    const answer = within(nextQuestions).getByRole("button", { name: "Answer site survey for 2 open items" });
    expect(within(nextQuestions).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(answer);
    expect(screen.getByTestId("discovery-brief-question-site-survey")).toBeVisible();
  });

  it("opens the People and spaces block for a room-size review link in Expert", () => {
    const roomSizeModel: DiscoveryReviewModel = {
      ...reviewModel,
      contradictions: [{
        ...reviewModel.contradictions[0],
        ownerQuestionId: "scale",
        ownerLabel: "Room size",
        questionIds: ["scale"],
      }],
    };
    render(<DiscoveryExpertBuilder
      questions={resolveDiscovery({}, { application: "meeting-room" }).questions}
      answers={{}}
      notes={{}}
      confirmed={{}}
      topology={createBlankProjectTopology()}
      issues={[]}
      reviewModel={roomSizeModel}
      onAnswersChange={vi.fn()}
      onNotesChange={vi.fn()}
      onConfirm={vi.fn()}
      onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()}
      onSave={vi.fn()}
      onExport={vi.fn()}
      onContinue={vi.fn()}
      savedMessage=""
    />);

    fireEvent.click(screen.getByRole("button", { name: /Review & validation/ }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Open room size for/i })[0]);
    expect(screen.getByRole("region", { name: "Expert room design" })).toHaveAttribute("data-expert-section", "site");
    expect(document.getElementById("expert-people-and-spaces")).toHaveFocus();
  });
});
