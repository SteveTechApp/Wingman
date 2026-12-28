import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  DiscoveryGuidedInterview,
  DiscoveryGuidedInterviewEntry,
} from "./DiscoveryGuidedInterview";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import { presentDiscoveryOptions } from "./discoveryOptionPresentation";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import { WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY } from "../../data/wingmanLanguage";
import {
  isInterviewLanguageLoaded,
  loadInterviewLanguage,
} from "./discoveryGuidedInterviewI18n";
import { discoverySectionFor } from "./discoverySections";
import { plainDiscoveryOption, plainQuestionTitle } from "./discoveryPlainLanguage";

// The non-English stem tables are lazy-loaded (see loadInterviewLanguage);
// tests assert the localized stems synchronously after render, so preload the
// languages those tests use before the suite runs.
beforeAll(async () => {
  await Promise.all(["fr", "de"].map((lang) => loadInterviewLanguage(lang)));
});

afterEach(() => {
  window.localStorage.removeItem(WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY);
  // @ts-expect-error jsdom-only cleanup
  delete window.speechSynthesis;
  // @ts-expect-error jsdom-only cleanup
  delete window.SpeechSynthesisUtterance;
  delete window.SpeechRecognition;
});

// Makes the browser speech APIs look supported so the voice controls
// (auto-speak, preview, spoken-language toggle) render, and records what the
// component asks the synthesizer to say.
function stubSpeechSynthesis() {
  class SpeechSynthesisUtteranceStub {
    lang = "";
    rate = 1;
    pitch = 1;
    voice: unknown = null;
    constructor(public text: string) {}
  }
  const speak = vi.fn();
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    value: SpeechSynthesisUtteranceStub,
    configurable: true,
  });
  Object.defineProperty(window, "speechSynthesis", {
    value: { cancel: vi.fn(), speak, getVoices: () => [] },
    configurable: true,
  });
  return speak;
}

function interviewQuestions() {
  return resolveDiscovery({}, { application: "meeting-room" }).questions;
}

function renderInterview(answers: DiscoveryAnswers = {}) {
  const questions = interviewQuestions();
  render(
    <DiscoveryGuidedInterview
      questions={questions}
      answers={answers}
      notes={{}}
      onAnswersChange={vi.fn()}
      onNotesChange={vi.fn()}
      onExit={vi.fn()}
      onComplete={vi.fn()}
    />,
  );
  return questions;
}

describe("DiscoveryGuidedInterview contradiction", () => {
  it("prints a dropped partition under Does not fit in review mode", () => {
    const questions = interviewQuestions();
    const capturedInputs = JSON.stringify([
      { id: "lectern", name: "Lectern PC", type: "room-pc-uc-source", position: "lectern", connector: "hdmi" },
    ]);
    const answers: DiscoveryAnswers = Object.fromEntries(
      [...questions.map((question) => [question.id, question.options[0]?.value ?? "unknown"]), ["physical-source-inputs", capturedInputs]],
    );
    answers.scale = "single-small-room";
    answers.partition = "yes";
    renderInterview(answers);

    expect(screen.getByText("Reviewing your answers — every question is answered. Answers stay saved. Change anything before you finish.")).toBeTruthy();
    expect(screen.getByText("Does not fit")).toBeVisible();
  });

  const summaryQuestions: DiscoveryQuestion[] = [
    {
      id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
      options: [{ value: "a", label: "Option A" }],
    },
    {
      id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
      options: [{ value: "c", label: "Option C" }],
    },
  ];

  function renderGuidedSummary(partition: string) {
    render(
      <DiscoveryGuidedInterview
        questions={summaryQuestions}
        answers={{ q1: "a", q2: "c", opportunity: "meeting-room", scale: "single-small-room", partition }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    // Both questions are captured, so the walk opens in review mode; walking
    // past the last question opens the completion summary.
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByText("Check your answers")).toBeTruthy();
    return screen.getByRole("region", { name: "Carried from the room decision" });
  }

  it("prints the dropped partition and its fix under Does not fit in the completion summary", () => {
    const reading = renderGuidedSummary("yes");
    const heading = within(reading).getByText("Does not fit");
    const list = heading.nextElementSibling;
    expect(list?.tagName).toBe("UL");

    const items = within(list as HTMLElement).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("“Yes, there is a movable partition” fits none of the room types");
    expect(items[0]).toHaveTextContent("the capture's own “Single small room” says one contained room");
    expect(items[0]).toHaveTextContent("Change “How much space will the AV cover?” to a larger room");
  });

  it("omits Does not fit when the carried partition matches the room", () => {
    const reading = renderGuidedSummary("no");
    expect(within(reading).queryByText("Does not fit")).toBeNull();
    expect(within(reading).getByText("No, it is one room")).toBeVisible();
  });
});

describe("DiscoveryGuidedInterview resume", () => {
  it("starts at the first unanswered question when a discovery is partially complete", () => {
    const questions = renderInterview({ opportunity: "meeting-room" });

    // The interview skips the answered first question and lands on question 2.
    expect(screen.getByText(`Question 2 of ${questions.length}`)).toBeTruthy();
    expect(screen.getByText(plainQuestionTitle(questions[1]))).toBeTruthy();
    expect(screen.queryByText(plainQuestionTitle(questions[0]))).toBeNull();

    // A banner tells the rep the interview resumed rather than restarted.
    expect(
      screen.getByText(/Resumed — continuing at the first open question/),
    ).toBeTruthy();
  });

  it("keeps interview navigation and voice controls outside the question", () => {
    stubSpeechSynthesis();
    const questions = renderInterview({ opportunity: "meeting-room" });
    const question = screen.getByText(plainQuestionTitle(questions[1])).closest("[data-guided-question]");
    const navigation = screen.getByRole("navigation", { name: "Interview navigation" });

    expect(question).not.toContainElement(navigation);
    expect(question).not.toContainElement(screen.getByRole("navigation", { name: "Room sections" }));
    expect(within(navigation).getByRole("button", { name: "Back" })).toBeVisible();
    expect(within(navigation).getByRole("button", { name: "Skip this question" })).toBeVisible();
    expect(within(navigation).getByRole("button", { name: "Next question" })).toBeVisible();
    expect(within(navigation).getByRole("group", { name: "Voice controls" })).toContainElement(
      within(navigation).getByRole("button", { name: "Read question" }),
    );
  });

  it("starts at question one with no banner when nothing has been answered", () => {
    const questions = renderInterview({});

    expect(screen.getByText(`Question 1 of ${questions.length}`)).toBeTruthy();
    expect(
      screen.queryByText(/Resumed — continuing at the first open question/),
    ).toBeNull();
  });

  const capturedInputs = JSON.stringify([
    { id: "lectern", name: "Lectern PC", type: "room-pc-uc-source", position: "lectern", connector: "hdmi" },
  ]);

  it("opens a fully-captured discovery in review mode at question one", () => {
    const questions = interviewQuestions();
    const all = Object.fromEntries(
      [...questions.map((q) => [q.id, q.options[0]?.value ?? "unknown"]), ["physical-source-inputs", capturedInputs]],
    );
    renderInterview(all);

    expect(screen.getByText("Reviewing your answers — every question is answered. Answers stay saved. Change anything before you finish.")).toBeTruthy();
    expect(screen.getByText(`Question 1 of ${questions.length}`)).toBeTruthy();
    expect(screen.getByText(plainQuestionTitle(questions[0]))).toBeTruthy();
    // The captured answer is pre-selected — changing it does not reset anything.
    expect(screen.getByRole("button", { name: new RegExp(plainDiscoveryOption(questions[0], questions[0].options[0]).label) }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows what was captured for the current question while re-walking in review mode", () => {
    const questions = interviewQuestions();
    const answers: DiscoveryAnswers = { "physical-source-inputs": capturedInputs };
    for (const q of questions) answers[q.id] = q.options[0]?.value ?? "unknown";
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={answers}
        notes={{ [questions[0].id]: "The exec boardroom on the top floor." }}
        confirmed={{ [questions[0].id]: true }}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    // The banner summarises the captured governed answer, the customer's own
    // wording and the settled status — no hunting through the options.
    const banner = document.querySelector('[data-guided-captured="true"]');
    expect(banner).toBeTruthy();
    expect(banner?.textContent).toContain("Your current answer");
    expect(banner?.textContent).toContain(plainDiscoveryOption(questions[0], questions[0].options[0]).label);
    expect(banner?.textContent).toContain("The exec boardroom on the top floor.");
    expect(banner?.textContent).toContain("Customer confirmed");
    expect(banner?.textContent).toContain("No other answers change");

    // The banner tracks the walk: answering moves on and the next question's
    // captured answer is shown the same way — earlier answers stay saved.
    fireEvent.click(screen.getByRole("button", { name: new RegExp(plainDiscoveryOption(questions[0], questions[0].options[1]).label) }));
    const nextBanner = document.querySelector('[data-guided-captured="true"]');
    expect(nextBanner?.textContent).toContain(plainDiscoveryOption(questions[1], questions[1].options[0]).label);
  });

  it("shows the same 3-tier interpretation confidence as the capture chip in the 'You said' panel", () => {
    // Drive the real speech pipeline: a fake recogniser whose onresult fires
    // the transcript through matchSpokenAnswer, exactly as a browser would.
    const instances: Array<{
      onresult: ((event: unknown) => void) | null;
    }> = [];
    class FakeSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((event: unknown) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      start() {}
      stop() {}
      constructor() {
        instances.push(this);
      }
    }
    Object.defineProperty(window, "SpeechRecognition", {
      value: FakeSpeechRecognition,
      configurable: true,
    });

    const questions = interviewQuestions();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{}}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    const answer = (transcript: string) => {
      fireEvent.click(screen.getByRole("button", { name: /Open mic/ }));
      // The recogniser's onresult fires outside React's event system, so the
      // state updates it triggers need an act() wrap to flush synchronously.
      act(() => {
        instances.at(-1)?.onresult?.({
          results: { length: 1, 0: { isFinal: true, 0: { transcript } } },
        });
      });
    };

    // Strong phrase match (two curated phrases) → High confidence, 3 bars.
    answer("a meeting room in the boardroom");
    let panel = document.querySelector('[data-guided-heard="true"]');
    expect(panel?.textContent).toContain("You said");
    expect(screen.getByText("High confidence")).toBeTruthy();
    expect(screen.getByLabelText("Confidence 3 of 3")).toBeTruthy();
    expect(panel?.textContent).toContain("Meeting room / boardroom");

    // Single curated phrase → Matched, 2 bars — same tier the capture chip
    // would show for the same wording.
    answer("a conference room");
    panel = document.querySelector('[data-guided-heard="true"]');
    expect(screen.getByText("Matched")).toBeTruthy();
    expect(screen.getByLabelText("Confidence 2 of 3")).toBeTruthy();
    expect(panel?.textContent).toContain("Meeting room / boardroom");

    // Keyword-only hit → Low confidence — verify, 1 bar.
    answer("we need a wall");
    panel = document.querySelector('[data-guided-heard="true"]');
    expect(screen.getByText("Low confidence — verify")).toBeTruthy();
    expect(screen.getByLabelText("Confidence 1 of 3")).toBeTruthy();
    expect(panel?.textContent).toContain("Video wall / LED wall");
  });

  it("lists low-confidence captured answers in the one-line completion summary", () => {
    const instances: Array<{ onresult: ((e: unknown) => void) | null }> = [];
    class FakeSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((e: unknown) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      start() {}
      stop() {}
      constructor() {
        instances.push(this);
      }
    }
    Object.defineProperty(window, "SpeechRecognition", {
      value: FakeSpeechRecognition,
      configurable: true,
    });

    const questions: DiscoveryQuestion[] = [
      {
        id: "opportunity", shortLabel: "Opportunity", section: "Test", question: "What type of opportunity is this?", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "meeting-room", label: "Meeting room / boardroom" }, { value: "video-wall", label: "Video wall / LED wall" }],
      },
      {
        id: "scale", shortLabel: "Scale", section: "Test", question: "What is the room scale?", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "single-large-room", label: "Single large room" }],
      },
    ];
    // `answers` is a controlled prop: the parent must reflect what the mic
    // confirms, otherwise the completion summary would treat every row as
    // unanswered. A tiny stateful harness keeps the map in sync the way
    // DiscoveryPage does.
    const AnswersHarness = ({ questions }: { questions: DiscoveryQuestion[] }) => {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({});
      return (
        <DiscoveryGuidedInterview
          questions={questions}
          answers={answers}
          notes={{}}
          onAnswersChange={setAnswers}
          onNotesChange={() => {}}
          onExit={() => {}}
          onComplete={() => {}}
        />
      );
    };
    render(<AnswersHarness questions={questions} />);

    const answer = (transcript: string) => {
      fireEvent.click(screen.getByRole("button", { name: /Open mic/ }));
      act(() => {
        instances.at(-1)?.onresult?.({
          results: { length: 1, 0: { isFinal: true, 0: { transcript } } },
        });
      });
      // Confirm the interpretation — this applies the answer, records the
      // confidence, and advances to the next question.
      fireEvent.click(screen.getByRole("button", { name: /That's right/ }));
    };

    // q1 answered via a keyword-only partial match → low confidence
    // (that's what makes it a guess rather than a settled pick).
    answer("we need a wall");
    // q2 answered → advancing past the last question lands on the summary.
    answer("single large room");
    expect(screen.getByText("Check your answers")).toBeTruthy();

    // The one-line summary names exactly the low-confidence captured answer
    // (q1 "video-wall", answered on a partial match).
    expect(
      screen.getByText(
        /Wingman was not sure about 1 answer\. Check it before you choose products: Video wall or large LED screen/,
      ),
    ).toBeTruthy();
  });

  it("resumes review mode at the persisted position instead of question one", () => {
    const questions = interviewQuestions();
    const all = Object.fromEntries(
      [...questions.map((q) => [q.id, q.options[0]?.value ?? "unknown"]), ["physical-source-inputs", capturedInputs]],
    );
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={all}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        reviewPosition={4}
        onReviewPositionChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Reviewing your answers — every question is answered. Answers stay saved. Change anything before you finish.")).toBeTruthy();
    expect(screen.getByText(`Question 5 of ${questions.length}`)).toBeTruthy();
    expect(screen.getByText(plainQuestionTitle(questions[4]))).toBeTruthy();
    expect(screen.queryByText(plainQuestionTitle(questions[0]))).toBeNull();
  });

  it("opens a fully answered walk in review with the focused question scrolled into view", () => {
    const questions = interviewQuestions();
    const capturedInputs = JSON.stringify([
      { id: "lectern", name: "Lectern PC", type: "room-pc-uc-source", position: "lectern", connector: "hdmi" },
    ]);
    const all = Object.fromEntries(
      [...questions.map((question) => [question.id, question.options[0]?.value ?? "unknown"]), ["physical-source-inputs", capturedInputs]],
    );
    const scrollIntoView = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      renderInterview(all);

      const card = document.querySelector("[data-guided-question-id]");
      const heading = within(card as HTMLElement).getByRole("heading", { name: plainQuestionTitle(questions[0]) });
      expect(heading).toHaveFocus();
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
      expect(scrollIntoView.mock.instances[0]).toBe(card);
    } finally {
      if (original) HTMLElement.prototype.scrollIntoView = original;
      else delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("offers shortcuts back to the carried room facts and review checks from review", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "a", label: "Option A" }],
      },
      {
        id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "b", label: "Option B" }],
      },
    ];
    const scrollIntoView = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      render(
        <DiscoveryGuidedInterview
          questions={questions}
          answers={{
            q1: "a", q2: "b", opportunity: "meeting-room", "room-occupancy": "12",
            "uc-purpose": ["video-conferencing"],
          }}
          notes={{}}
          onAnswersChange={vi.fn()}
          onNotesChange={vi.fn()}
          onExit={vi.fn()}
          onComplete={vi.fn()}
        />,
      );

      const card = document.querySelector("[data-guided-question-id]") as HTMLElement;
      const shortcuts = within(card).getByRole("group", { name: "Review panel shortcuts" });
      expect(shortcuts).toHaveTextContent(/Carried room: Meeting room, two screens\./);
      expect(shortcuts).toHaveTextContent(/Review checks: (none open|\d+ open items?)\./);
      const factsPanel = screen.getByRole("region", { name: "Carried from the room decision" });
      const checksPanel = screen.getByRole("region", { name: "Review and validation" });

      fireEvent.click(within(shortcuts).getByRole("button", { name: "Carried room facts" }));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
      expect(scrollIntoView.mock.instances.at(-1)).toBe(factsPanel);
      expect(factsPanel).toHaveFocus();

      scrollIntoView.mockClear();
      fireEvent.click(within(shortcuts).getByRole("button", { name: "Review checks" }));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
      expect(scrollIntoView.mock.instances.at(-1)).toBe(checksPanel);
      expect(checksPanel).toHaveFocus();

      scrollIntoView.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Back to current question" }));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
      expect(scrollIntoView.mock.instances.at(-1)).toBe(card);
      expect(within(card).getByRole("heading", { name: "First question" })).toHaveFocus();
    } finally {
      if (original) HTMLElement.prototype.scrollIntoView = original;
      else delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("shows the review panel shortcuts in focused review", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "a", label: "Option A" }],
      },
      {
        id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "b", label: "Option B" }],
      },
    ];
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "b" }}
        confirmed={{ q1: true, q2: false }}
        initialReviewOpen
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    const card = document.querySelector('[data-guided-question-id="q2"]') as HTMLElement;
    const shortcuts = within(card).getByRole("group", { name: "Review panel shortcuts" });
    expect(within(shortcuts).getByRole("button", { name: "Review checks" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to current question" })).toBeTruthy();
  });

  it("jumps straight to a section from the review stepper", () => {
    const questions = interviewQuestions();
    const all = Object.fromEntries(
      [...questions.map((q) => [q.id, q.options[0]?.value ?? "unknown"]), ["physical-source-inputs", capturedInputs]],
    );
    renderInterview(all);

    expect(screen.getByText("Jump to section:")).toBeTruthy();
    const firstDisplayAndCamera = questions.findIndex((q) => discoverySectionFor(q) === "outputs");
    fireEvent.click(screen.getByRole("button", { name: "Screens and cameras" }));
    expect(screen.getByText(`Question ${firstDisplayAndCamera + 1} of ${questions.length}`)).toBeTruthy();
    expect(screen.getByText(plainQuestionTitle(questions[firstDisplayAndCamera]))).toBeTruthy();
    expect(screen.getByRole("button", { name: "Screens and cameras" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows only the sections with open rows in the focused re-verify stepper", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "opportunity", shortLabel: "First", section: "Room brief", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "a", label: "Option A" }],
      },
      {
        id: "uc-purpose", shortLabel: "Second", section: "Displays & cameras", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "c", label: "Option C" }],
      },
      {
        id: "control", shortLabel: "Third", section: "Room & AV control", question: "Third question", prompt: "Prompt three", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "d", label: "Option D" }],
      },
    ];
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ opportunity: "a", "uc-purpose": "c", control: "d" }}
        notes={{}}
        confirmed={{ "uc-purpose": true }}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        initialReviewOpen
      />,
    );

    // The confirmed camera/conferencing question drops its section from the stepper.
    expect(screen.getByRole("button", { name: "Room and use" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Room controls" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Screens and cameras" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Room controls" }));
    expect(screen.getByText("Open question 2 of 2")).toBeTruthy();
    expect(screen.getByText(plainQuestionTitle(questions[2]))).toBeTruthy();
  });

  it("persists the review position as the walk moves", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "a", label: "Option A" }, { value: "b", label: "Option B" }],
      },
      {
        id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "c", label: "Option C" }],
      },
    ];
    const onReviewPositionChange = vi.fn();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        reviewPosition={1}
        onReviewPositionChange={onReviewPositionChange}
      />,
    );

    // Mounting in review mode reports the restored position.
    expect(onReviewPositionChange).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onReviewPositionChange).toHaveBeenLastCalledWith(0);

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(onReviewPositionChange).toHaveBeenLastCalledWith(1);
  });

  it("lets the rep walk back to a previous question in review mode", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "a", label: "Option A" }, { value: "b", label: "Option B" }],
      },
      {
        id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "c", label: "Option C" }],
      },
    ];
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

    expect(screen.getByText("Reviewing your answers — every question is answered. Answers stay saved. Change anything before you finish.")).toBeTruthy();
    expect(screen.getByText("Question 1 of 2")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByText("Question 2 of 2")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Question 1 of 2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Option A" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("re-verifies only the to-be-confirmed questions in focused review mode", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "a", label: "Option A" }],
      },
      {
        id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "c", label: "Option C" }],
      },
      {
        id: "q3", shortLabel: "Third", section: "Test", question: "Third question", prompt: "Prompt three", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "d", label: "Option D" }],
      },
    ];
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c", q3: "d" }}
        notes={{}}
        confirmed={{ q2: true }}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        initialReviewOpen
      />,
    );

    // The confirmed question is skipped; the walk covers only the open rows.
    expect(screen.getByText("Checking 2 questions that still need an answer — confirm with the customer before you finish.")).toBeTruthy();
    expect(screen.getByText("Open question 1 of 2")).toBeTruthy();
    expect(screen.getByText("First question")).toBeTruthy();
    expect(screen.queryByText("Second question")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByText("Open question 2 of 2")).toBeTruthy();
    expect(screen.getByText("Third question")).toBeTruthy();
    expect(screen.queryByText("Second question")).toBeNull();
  });

  it("offers the re-verify walk from the summary for the open rows", () => {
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
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c" }}
        notes={{}}
        confirmed={{ q2: true }}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        initialReviewOpen
      />,
    );

    // One open question — walking to the end lands on the summary.
    expect(screen.getByText("Open question 1 of 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByText("Check your answers")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Check 1 open question" }));
    expect(screen.getByText("Open question 1 of 1")).toBeTruthy();
    expect(screen.getByText("First question")).toBeTruthy();
  });

  it("shows the re-verify open-questions entry while rows are still open", () => {
    const onStartReviewOpen = vi.fn();
    render(
      <DiscoveryGuidedInterviewEntry
        onStart={vi.fn()}
        onStartReviewOpen={onStartReviewOpen}
        answeredCount={2}
        total={2}
        reviewing
        openCount={1}
      />,
    );
    expect(screen.getByText("Check open answers by voice")).toBeTruthy();
    expect(screen.getByText(/1 question still needs an answer/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Check open answers by voice/ }));
    expect(onStartReviewOpen).toHaveBeenCalled();
  });

  it("hides the re-verify open-questions entry when everything is confirmed", () => {
    render(
      <DiscoveryGuidedInterviewEntry
        onStart={vi.fn()}
        onStartReviewOpen={vi.fn()}
        answeredCount={2}
        total={2}
        reviewing
        openCount={0}
      />,
    );
    expect(screen.queryByText("Check open answers by voice")).toBeNull();
  });

  it("shows the room the brief decides while capturing, and the facts it was read from on review", () => {
    // One answered question and one open one, so the walk opens on the capture
    // step rather than in review: the line is the capture reading, the panel is
    // the review's.
    const questions: DiscoveryQuestion[] = [
      {
        id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "a", label: "Option A" }],
      },
      {
        id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "b", label: "Option B" }],
      },
    ];
    // The capture's own answers decide the room: the walk should name it as it
    // goes, and the review should show the band and direction it was read from.
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{
          q1: "a",
          opportunity: "meeting-room",
          "room-occupancy": "12",
          "uc-purpose": ["video-conferencing"],
        }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    const line = screen.getByText(/The room from your answers:/).closest("p");
    expect(line?.textContent).toContain("Meeting room, two screens");
    expect(line?.textContent).toContain("11–20 people");
    expect(line?.textContent).toContain("Yes, the room joins calls as a room");
    // Facts the brief does not hold stay on the review panel, not the line.
    expect(line?.textContent).not.toContain("Not in this brief");
    expect(screen.queryByRole("group", { name: "Review panel shortcuts" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    const reading = screen.getByRole("region", { name: "Carried from the room decision" });
    expect(reading.textContent).toContain("Meeting room, two screens");
    expect(reading.textContent).toContain("11–20 people");
    expect(reading.textContent).toContain("Yes, the room joins calls as a room");
    // No partition answer was captured, and no key can stand in for one.
    expect(reading.textContent).toContain("Not in this brief");

    // Re-walking in review mode keeps the reading on screen, and the one-line
    // version is reserved for the capture step so the two never double up.
    fireEvent.click(screen.getByRole("button", { name: /Check all questions/ }));
    const reviewReading = screen.getByRole("region", { name: "Carried from the room decision" });
    expect(reviewReading.textContent).toContain("Meeting room, two screens");
    expect(screen.queryByText(/The room from your answers:/)).toBeNull();
  });

  it("returns to question one from the summary via Review all questions", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "a", label: "Option A" }],
      },
    ];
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

    // Walk to the summary (single question, already answered).
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByText("Check your answers")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Check all questions/ }));
    expect(screen.getByText("Question 1 of 1")).toBeTruthy();
    expect(screen.queryByText("Check your answers")).toBeNull();
  });

  it("reads and shows the question in the capture language when it is not English", () => {
    window.localStorage.setItem(WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY, "fr-FR");
    const questions = renderInterview({});

    // The English heading stays, with the French stem shown beneath it.
    expect(screen.getByText(plainQuestionTitle(questions[0]))).toBeTruthy();
    expect(screen.getByText("Quel type de projet est-ce ?")).toBeTruthy();
  });

  it("lets the rep switch the spoken language mid-call without changing the profile", () => {
    window.localStorage.setItem(WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY, "fr-FR");
    stubSpeechSynthesis();
    renderInterview({});

    // Default: the question is read (and shown) in the profile language.
    expect(screen.getByText("Quel type de projet est-ce ?")).toBeTruthy();

    // Switch the spoken language to English — the localized stem flips.
    fireEvent.change(screen.getByLabelText("Spoken language"), {
      target: { value: "en" },
    });
    expect(screen.queryByText("Quel type de projet est-ce ?")).toBeNull();

    // The stored profile capture language is untouched.
    expect(window.localStorage.getItem(WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY)).toBe("fr-FR");
  });

  it("previews the voice in the selected spoken language from the header", () => {
    window.localStorage.setItem(WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY, "de-DE");
    const speak = stubSpeechSynthesis();
    renderInterview({});

    fireEvent.click(screen.getByRole("button", { name: "Preview voice" }));

    const utterance = speak.mock.calls.at(-1)?.[0] as
      | { text: string; lang: string }
      | undefined;
    expect(utterance?.lang.startsWith("de")).toBe(true);
    expect(utterance?.text).toContain("Hallo");
  });

  it("pairs the localized stem with the English wording in the notes trail", () => {
    window.localStorage.setItem(WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY, "fr-FR");
    const questions = interviewQuestions();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ opportunity: "meeting-room" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    // The captured row keeps the English stem and adds the French stem.
    fireEvent.click(screen.getByRole("button", { name: /Answers so far/ }));
    expect(
      screen.getByText("What will people use this room for? — Quel type de projet est-ce ?"),
    ).toBeTruthy();
  });

  it("shows an inline loading indicator on the stem until the capture language's tables arrive", async () => {
    // es is not preloaded by this suite (only fr/de/pt are), so the registry
    // is cold — the stem starts as the English fallback with a loading note.
    window.localStorage.setItem(WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY, "es-ES");
    expect(isInterviewLanguageLoaded("es")).toBe(false);

    const questions = interviewQuestions();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{}}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    // While the tables are still being fetched, the stem shows the small
    // inline loading indicator so the fallback isn't mistaken for final copy.
    expect(screen.getByRole("status", { name: /Loading language tables/ })).toBeTruthy();

    // Once the tables land the indicator disappears (the localized stem is final).
    await waitFor(() =>
      expect(screen.queryByRole("status", { name: /Loading language tables/ })).toBeNull(),
    );
    expect(isInterviewLanguageLoaded("es")).toBe(true);
  });

  it("shows the localized stem alongside the English wording in the completion summary", () => {
    window.localStorage.setItem(WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY, "fr-FR");
    const questions: DiscoveryQuestion[] = [
      {
        id: "opportunity", shortLabel: "Opportunity", section: "Test", question: "What type of opportunity is this?", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "meeting-room", label: "Meeting room" }],
      },
    ];
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ opportunity: "meeting-room" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByText("Check your answers")).toBeTruthy();
    // English stem stays, French stem shown alongside it.
    expect(screen.getByText("What will people use this room for?")).toBeTruthy();
    expect(screen.getByText("Quel type de projet est-ce ?")).toBeTruthy();
  });

  it("lets the rep mark a captured row as confirmed with the customer from the notes trail", () => {
    const questions = interviewQuestions();
    const onConfirmedChange = vi.fn();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ opportunity: "meeting-room", scale: "single-large-room" }}
        notes={{}}
        confirmed={{ opportunity: true }}
        onConfirmedChange={onConfirmedChange}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    // The notes trail lists captured rows with their confirmation status.
    fireEvent.click(screen.getByRole("button", { name: /Answers so far/ }));
    const confirmedButton = screen.getByRole("button", { name: "Confirmed" });
    expect(confirmedButton.getAttribute("aria-pressed")).toBe("true");

    // Toggling the open scale row flips it to confirmed.
    fireEvent.click(screen.getByRole("button", { name: "Confirm with customer" }));
    expect(onConfirmedChange).toHaveBeenCalled();
    const updater = onConfirmedChange.mock.calls[0][0] as (previous: Record<string, boolean>) => Record<string, boolean>;
    expect(updater({ scale: false })).toEqual({ scale: true });
  });

  it("confirms every captured row in bulk from the summary, leaving open rows untouched", () => {
    const questions: DiscoveryQuestion[] = [
      {
        id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "a", label: "Option A" }],
      },
      {
        id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "c", label: "Option C" }],
      },
      {
        id: "q3", shortLabel: "Third", section: "Test", question: "Third question", prompt: "Prompt three", why: "", required: true, capturePlaceholder: "",
        options: [{ value: "d", label: "Option D" }],
      },
    ];
    const onConfirmedChange = vi.fn();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c" }}
        notes={{}}
        confirmed={{ q1: true }}
        onConfirmedChange={onConfirmedChange}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    // The interview resumes at the first open question (q3) — skipping it
    // lands on the summary. The bulk action targets only captured rows still
    // open (q2); q1 is already confirmed and q3 was left unanswered.
    expect(screen.getByText("Question 3 of 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Skip this question/ }));
    expect(screen.getByText("Check your answers")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Confirm all answered \(1\)/ }),
    );
    const updater = onConfirmedChange.mock.calls[0][0] as (previous: Record<string, boolean>) => Record<string, boolean>;
    // The already-confirmed row stays confirmed and the captured row joins it.
    expect(updater({ q1: true })).toEqual({ q1: true, q2: true });
    // The unanswered row is never assumed confirmed.
    expect(updater({ q1: true, q2: true }).q3).toBeUndefined();
  });
});

describe("DiscoveryGuidedInterviewEntry", () => {
  it("reads as 'Continue' with progress when a discovery is partially complete", () => {
    render(
      <DiscoveryGuidedInterviewEntry
        onStart={vi.fn()}
        answeredCount={2}
        total={10}
      />,
    );

    expect(screen.getByText("Continue answering")).toBeTruthy();
    expect(screen.getByText(/2 of 10 answered/)).toBeTruthy();
  });

  it("reads as 'Start' when nothing has been captured", () => {
    render(<DiscoveryGuidedInterviewEntry onStart={vi.fn()} />);

    expect(screen.getByText("Answer by voice")).toBeTruthy();
    expect(screen.queryByText(/Continue answering/)).toBeNull();
  });

  it("preloads the stored capture language's tables so the first question never flashes English", async () => {
    // pt-PT is not preloaded by the suite (only fr/de are), so the registry is
    // cold for it — rendering the entry card must kick off the load.
    window.localStorage.setItem(WINGMAN_CAPTURE_LANGUAGE_STORAGE_KEY, "pt-PT");
    expect(isInterviewLanguageLoaded("pt")).toBe(false);

    render(<DiscoveryGuidedInterviewEntry onStart={vi.fn()} />);

    // The preload effect fetches the pt tables; wait for the registry to warm.
    await waitFor(() => expect(isInterviewLanguageLoaded("pt")).toBe(true));
  });
});

describe("DiscoveryGuidedInterview stranded defaults in the review trail", () => {
  const twoQuestionFixture = (): DiscoveryQuestion[] => [
    {
      id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "",
      options: [{ value: "a", label: "Option A" }, { value: "b", label: "Option B" }],
    },
    {
      id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "",
      options: [{ value: "c", label: "Option C" }],
    },
  ];

  // Fully-captured interviews open in review mode; two "Next question" clicks
  // walk past the last question into the completion summary (the review trail).
  function walkToSummary(_questions: DiscoveryQuestion[]) {
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByText("Check your answers")).toBeTruthy();
  }

  it("shows the remove-stranded action inside the review trail and stays there", () => {
    const questions = twoQuestionFixture();
    const onRemoveStranded = vi.fn();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "b" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        strandedQuickStart={[
          { questionId: "q2", questionLabel: "Second question", optionValue: "b", optionLabel: "Option B", origin: "quick-start" },
        ]}
        onRemoveStranded={onRemoveStranded}
      />,
    );

    walkToSummary(questions);

    // The hidden default is flagged inside the trail with the bulk action.
    expect(screen.getByText("Pre-filled answer no longer fits your current answers")).toBeTruthy();
    expect(screen.getByText("Option B")).toBeTruthy();
    const removeButton = screen.getByTestId("remove-stranded-answers");

    // Triggering the action clears the hidden defaults without leaving the
    // review — the completion summary is still the surface on screen.
    fireEvent.click(removeButton);
    expect(onRemoveStranded).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Check your answers")).toBeTruthy();
    expect(screen.getByRole("button", { name: /See recommended products/ })).toBeTruthy();
  });

  it("opens the owning question from the review trail without exiting the interview", () => {
    const questions = twoQuestionFixture();
    const onOpenStrandedStep = vi.fn();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "b" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        strandedQuickStart={[
          { questionId: "q2", questionLabel: "Second question", optionValue: "b", optionLabel: "Option B", origin: "quick-start" },
        ]}
        onOpenStrandedStep={onOpenStrandedStep}
      />,
    );

    walkToSummary(questions);

    // The jump stays inside the guided walk: summary closes, question two opens.
    fireEvent.click(screen.getByRole("button", { name: "Open Second question" }));
    expect(onOpenStrandedStep).not.toHaveBeenCalled();
    expect(screen.queryByText("Check your answers")).toBeNull();
    expect(screen.getByText("Question 2 of 2")).toBeTruthy();
    expect(screen.getByText("Second question")).toBeTruthy();
  });

  it("delegates rows outside the guided walk to the page-level step opener", () => {
    const questions = twoQuestionFixture();
    const onOpenStrandedStep = vi.fn();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        strandedQuickStart={[
          { questionId: "q-missing", questionLabel: "Hidden question", optionValue: "x", optionLabel: "Option X", origin: "quick-start" },
        ]}
        onOpenStrandedStep={onOpenStrandedStep}
      />,
    );

    walkToSummary(questions);

    fireEvent.click(screen.getByRole("button", { name: "Open Hidden question" }));
    expect(onOpenStrandedStep).toHaveBeenCalledWith("q-missing");
    expect(screen.getByText("Check your answers")).toBeTruthy();
  });
});

describe("guided site answer review", () => {
  it("keeps venue coverage wording on Guided scale choices", () => {
    const context: DiscoveryAnswers = {
      market: "hospitality", environment: "sports", opportunity: "hospitality", scale: "single-venue-area",
    };
    const questions = resolveDiscovery(context, { application: "hospitality" }).questions
      .filter(question => question.id === "scale");
    render(<DiscoveryGuidedInterview questions={questions} answers={context} notes={{}}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onExit={vi.fn()} onComplete={vi.fn()} />);

    expect(screen.getByRole("button", { name: /One viewing area/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Several viewing areas/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Coverage to confirm/ })).toBeVisible();
  });

  it("routes a room-size change through site reconciliation and review", () => {
    const onReviewAnswer = vi.fn();
    const context: DiscoveryAnswers = {
      market: "corporate", environment: "meeting", opportunity: "meeting-room", scale: "multi-room",
      control: ["touch-panel"], "control-operation": ["control-room-modes"],
      audio: ["room-audio"], "audio-zones": ["combinable-audio-zones"],
    };
    const questions = resolveDiscovery(context, { application: "meeting-room" }).questions
      .filter(question => question.id === "scale");
    render(<DiscoveryGuidedInterview questions={questions} answers={context} notes={{}}
      onReviewAnswer={onReviewAnswer} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onExit={vi.fn()} onComplete={vi.fn()} />);

    fireEvent.click(document.querySelector('[data-guided-answer-value="single-large-room"]')!);
    expect(onReviewAnswer).toHaveBeenCalledWith("scale", expect.any(Function), expect.any(Function));
    const [id, update] = onReviewAnswer.mock.calls.at(-1)!;
    expect(id).toBe("scale");
    const next = update(context);
    expect(next).toMatchObject({ scale: "single-large-room" });
    expect(next).not.toHaveProperty("control-operation");
    expect(next).not.toHaveProperty("audio-zones");
  });

  it("disables the recorded site status until a site detail exists", () => {
    const resolved = resolveDiscovery({ opportunity: "meeting-room" }, { application: "meeting-room" });
    const siteSurvey = resolved.questions.find(question => question.id === "site-survey")!;
    const baseProps = {
      questions: [siteSurvey], notes: {}, onAnswersChange: vi.fn(), onNotesChange: vi.fn(),
      onExit: vi.fn(), onComplete: vi.fn(), roomProfile: resolved.profile,
    };
    const { rerender } = render(<DiscoveryGuidedInterview {...baseProps}
      answers={{ opportunity: "meeting-room" } as DiscoveryAnswers} />);

    const recorded = document.querySelector('[data-guided-answer-value="site-details-recorded"]') as HTMLButtonElement;
    expect(recorded).toBeDisabled();

    rerender(<DiscoveryGuidedInterview {...baseProps}
      answers={{ opportunity: "meeting-room", "room-length": "6" } as DiscoveryAnswers} />);
    expect(document.querySelector('[data-guided-answer-value="site-details-recorded"]')).toBeEnabled();
  });
});

describe("voice interview review and resume entry", () => {
  it("offers a review entry once every question is answered, without hiding", () => {
    render(
      <DiscoveryGuidedInterviewEntry
        onStart={vi.fn()}
        answeredCount={5}
        total={5}
        reviewing
      />,
    );
    expect(screen.getByText("Check your answers")).toBeTruthy();
    expect(screen.getByText(/Check every question/)).toBeTruthy();
  });

  it("shows a resume entry for a partially complete discovery", () => {
    render(
      <DiscoveryGuidedInterviewEntry
        onStart={vi.fn()}
        answeredCount={3}
        total={10}
      />,
    );
    expect(screen.getByText("Continue answering")).toBeTruthy();
  });
});

describe("remove-drift action in the review trail", () => {
  function walkToSummary(_questions: DiscoveryQuestion[]) {
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByText("Check your answers")).toBeTruthy();
  }

  function driftFixture() {
    return [
      { id: "q1", shortLabel: "First", section: "Test", question: "First question", prompt: "Prompt one", why: "", required: true, capturePlaceholder: "", options: [{ value: "a", label: "Option A" }] },
      { id: "q2", shortLabel: "Second", section: "Test", question: "Second question", prompt: "Prompt two", why: "", required: true, capturePlaceholder: "", options: [{ value: "c", label: "Option C" }] },
    ] as DiscoveryQuestion[];
  }

  it("offers and triggers the remove-old-profile action from the review trail", () => {
    const questions = driftFixture();
    const onRemoveDrift = vi.fn();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        applicationDrift={{
          previousApplication: "hospitality",
          application: "classroom",
          items: [{ questionId: "q2", questionLabel: "Second question", roomText: "Option C", standardText: "Option A", reason: "differs-from-new-standard" }],
        }}
        onRemoveDrift={onRemoveDrift}
      />,
    );

    walkToSummary(questions);

    // The drift section renders with its own bulk action, distinct from the
    // stranded one (this fixture has no stranded rows, so only one button).
    expect(screen.getByText("Answers still follow the Bar / venue / hospitality profile")).toBeTruthy();
    fireEvent.click(screen.getByTestId("remove-drift-answers"));
    expect(onRemoveDrift).toHaveBeenCalledTimes(1);
    // The action never navigates away from the review trail.
    expect(screen.getByText("Check your answers")).toBeTruthy();
  });

  it("hides the remove-old-profile action when the handler is not provided", () => {
    const questions = driftFixture();
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c" }}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
        applicationDrift={{
          previousApplication: "hospitality",
          application: "classroom",
          items: [{ questionId: "q2", questionLabel: "Second question", roomText: "Option C", standardText: "Option A", reason: "differs-from-new-standard" }],
        }}
      />,
    );
    walkToSummary(questions);
    expect(screen.getByText("Answers still follow the Bar / venue / hospitality profile")).toBeTruthy();
    expect(screen.queryByTestId("remove-drift-answers")).toBeNull();
  });

  function renderInferredScale(answers: DiscoveryAnswers, confirmed?: Record<string, boolean>, initialReviewOpen = false) {
    const all = resolveDiscovery(answers, { application: "meeting-room" }).questions;
    const questions = ["scale", "source-device-workflows"].flatMap((id) => all.find((question) => question.id === id) ?? []);
    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={answers}
        confirmed={confirmed}
        initialReviewOpen={initialReviewOpen}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );
  }

  it("hides an inferred scale during capture through the shared presentation helper", () => {
    renderInferredScale({
      opportunity: "meeting-room", market: "corporate", environment: "huddle",
      scale: "single-small-room", "environment-inferred-scale": "single-small-room",
    });

    expect(document.querySelector('[data-guided-question-id="source-device-workflows"]')).toBeVisible();
    expect(document.querySelector('[data-guided-question-id="scale"]')).toBeNull();
  });

  it("shows the inferred scale when the Guided review walks recorded answers", () => {
    renderInferredScale({
      opportunity: "meeting-room", market: "corporate", environment: "huddle",
      scale: "single-small-room", "environment-inferred-scale": "single-small-room",
      "physical-source-inputs": JSON.stringify([
        { id: "laptop", name: "Laptop", type: "user-laptops", position: "table", connector: "hdmi" },
      ]),
    });

    expect(document.querySelector('[data-guided-question-id="scale"]')).toBeVisible();
  });

  it("counts only the shown questions as open while the inferred scale row is hidden", () => {
    renderInferredScale({
      opportunity: "meeting-room", market: "corporate", environment: "huddle",
      scale: "single-small-room", "environment-inferred-scale": "single-small-room",
    });

    expect(document.querySelector('[data-guided-question-id="scale"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Skip this question/ }));
    expect(screen.getByText("Check your answers")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check 1 open question" })).toBeVisible();
  });

  it("counts the inferred scale row when focused review shows it", () => {
    renderInferredScale({
      opportunity: "meeting-room", market: "corporate", environment: "huddle",
      scale: "single-small-room", "environment-inferred-scale": "single-small-room",
      "physical-source-inputs": JSON.stringify([
        { id: "laptop", name: "Laptop", type: "user-laptops", position: "table", connector: "hdmi" },
      ]),
    }, { "source-device-workflows": true }, true);

    expect(screen.getByText("Checking 1 question that still needs an answer — confirm with the customer before you finish.")).toBeTruthy();
    expect(document.querySelector('[data-guided-question-id="scale"]')).toBeVisible();
  });

  it("keeps ordinary capture completion in capture mode until the rep starts review", () => {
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
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({});
      return <DiscoveryGuidedInterview questions={questions} answers={answers} notes={{}}
        onAnswersChange={setAnswers} onNotesChange={vi.fn()} onExit={vi.fn()} onComplete={vi.fn()} />;
    }
    render(<Capture />);

    fireEvent.click(screen.getByRole("button", { name: /Option A/ }));
    fireEvent.click(screen.getByRole("button", { name: /Option C/ }));
    expect(screen.getByText("Check your answers")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to last question" }));

    expect(screen.queryByText("Reviewing your answers — every question is answered. Answers stay saved. Change anything before you finish.")).toBeNull();
    expect(screen.queryByRole("group", { name: "Review panel shortcuts" })).toBeNull();
  });

  it("enters review when inference hides an unanswered scale row after capture mounts", () => {
    const fullAnswers: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "huddle",
      scale: "single-small-room", "environment-inferred-scale": "single-small-room",
      "physical-source-inputs": JSON.stringify([
        { id: "laptop", name: "Laptop", type: "user-laptops", position: "table", connector: "hdmi" },
      ]),
    };
    const all = resolveDiscovery(fullAnswers, { application: "meeting-room" }).questions;
    const questions = ["scale", "source-device-workflows"].flatMap((id) => all.find((question) => question.id === id) ?? []);
    const beforeInference: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "huddle",
      "physical-source-inputs": fullAnswers["physical-source-inputs"],
    };
    const baseProps = {
      questions, notes: {}, onAnswersChange: vi.fn(), onNotesChange: vi.fn(), onExit: vi.fn(), onComplete: vi.fn(),
    };
    const { rerender } = render(<DiscoveryGuidedInterview {...baseProps} answers={beforeInference} />);
    expect(document.querySelector('[data-guided-question-id="scale"]')).toBeVisible();
    expect(screen.queryByText("Reviewing your answers — every question is answered. Answers stay saved. Change anything before you finish.")).toBeNull();

    rerender(<DiscoveryGuidedInterview {...baseProps} answers={fullAnswers} />);
    expect(document.querySelector('[data-guided-question-id="scale"]')).toBeVisible();
    expect(screen.getByText("Reviewing your answers — every question is answered. Answers stay saved. Change anything before you finish.")).toBeTruthy();
  });

  describe("shared Guided option presentation", () => {
    const guide = getDiscoveryRoomGuide("education", "classroom")!;
    const context: DiscoveryAnswers = {
      opportunity: "classroom", market: "education", environment: "classroom",
      "source-device-workflows": ["user-laptops"], "byod-connection-points": ["byod-hdmi-input"],
      "signal-standard": "4k60-hdr-hdcp",
      "uc-purpose": ["no-uc"], control: ["touch-panel"], audio: ["room-audio"],
    };

    it("uses the room-profile primary choices, typical markers and disclosures for source and other topics", () => {
      const resolved = resolveDiscovery(context, { application: "classroom", roomGuide: guide });
      const presentedIds = ["primary-display", "signal-standard", "source-device-workflows", "byod-connection-points", "control"];
      for (const id of presentedIds) {
        const question = resolved.questions.find(row => row.id === id);
        expect(question, `${id} should be applicable`).toBeDefined();
        const presentation = presentDiscoveryOptions(question!, resolved.profile, context, guide);
        expect(presentation.typicalValues.length, `${id} should have typical choices`).toBeGreaterThan(0);
        const { unmount } = render(
          <DiscoveryGuidedInterview
            questions={[question!]}
            answers={context}
            notes={{}}
            roomGuide={guide}
            roomProfile={resolved.profile}
            onAnswersChange={vi.fn()}
            onNotesChange={vi.fn()}
            onExit={vi.fn()}
            onComplete={vi.fn()}
          />,
        );
        const card = document.querySelector(`[data-guided-question-id="${id}"]`) as HTMLElement;
        expect(card, id).not.toBeNull();
        const primary = Array.from(card.querySelectorAll(".wm-room-wizard-options[role='group'] > button[data-guided-answer-value]"))
          .filter(button => !button.closest("details"));
        expect(primary.map(button => button.getAttribute("data-guided-answer-value")), `${id} primary`)
          .toEqual(presentation.primary.map(option => option.value));
        for (const button of primary) {
          const value = button.getAttribute("data-guided-answer-value")!;
          const isTypical = presentation.typicalValues.includes(value);
          expect(button.textContent?.includes("Typical for this room"), `${id} ${value} typical`).toBe(isTypical);
          expect(button.getAttribute("aria-describedby"), `${id} ${value} description`)
            .toBe(isTypical ? `guided-typical-${id}-${value}` : null);
          const option = presentation.primary.find(row => row.value === value)!;
          expect(button.querySelector("strong")?.textContent, `${id} ${value} plain label`)
            .toBe(plainDiscoveryOption(question!, option, guide).label);
        }
        const selected = Array.isArray(context[id]) ? context[id] as string[] : context[id] ? [String(context[id])] : [];
        const disclosures = Array.from(card.querySelectorAll("details.wm-essential-site-details"));
        expect(disclosures.length, `${id} disclosure count`).toBe(presentation.disclosures.length);
        disclosures.forEach((details, index) => {
          const group = presentation.disclosures[index];
          const selectedCount = group.options.filter(option => selected.includes(option.value)).length;
          expect(details.querySelector("summary")?.textContent, `${id} ${group.label} summary`)
            .toBe(`${group.label}${selectedCount ? ` (${selectedCount} selected)` : ""}`);
          expect(details.hasAttribute("open"), `${id} ${group.label} open`).toBe(selectedCount > 0);
          const buttons = Array.from(details.querySelectorAll("button[data-guided-answer-value]"));
          expect(buttons.map(button => button.getAttribute("data-guided-answer-value")), `${id} ${group.label} options`)
            .toEqual(group.options.map(option => option.value));
        });
        unmount();
      }
    });

    it("passes typical USB choices and the other-device disclosure from the shared presentation", () => {
      const resolved = resolveDiscovery(context, { application: "classroom", roomGuide: guide });
      const usb = resolved.questions.find(question => question.id === "usb")!;
      expect(usb).toBeDefined();
      const presentation = presentDiscoveryOptions(usb, resolved.profile, context, guide);
      expect(presentation.typicalValues).toEqual(expect.arrayContaining(["interactive-usb", "room-pc-uc"]));
      function Capture() {
        const [answers, setAnswers] = useState<DiscoveryAnswers>(context);
        const current = resolveDiscovery(answers, { application: "classroom", roomGuide: guide });
        const currentUsb = current.questions.find(question => question.id === "usb")!;
        return <DiscoveryGuidedInterview
          questions={[currentUsb]}
          answers={answers}
          notes={{}}
          roomGuide={guide}
          roomProfile={current.profile}
          onAnswersChange={setAnswers}
          onNotesChange={vi.fn()}
          onExit={vi.fn()}
          onComplete={vi.fn()}
        />;
      }
      render(<Capture />);
      const card = document.querySelector('[data-guided-question-id="usb"]') as HTMLElement;
      const hosts = within(card).getByRole("group", { name: "Which computer uses the room camera and microphone?" });
      const roomPc = within(hosts).getByRole("button", { name: /A room computer uses the room camera/ });
      expect(roomPc).toHaveTextContent("Typical for this room");
      expect(roomPc).toHaveAttribute("aria-describedby", "usb-typical-room-pc-uc");
      const touch = within(within(card).getByRole("group", { name: "How do people control a computer?" }))
        .getByRole("button", { name: /Touch the screen to control/ });
      expect(touch).toHaveTextContent("Typical for this room");
      const other = within(card).getByText("Other USB devices").closest("details")!;
      expect(within(other).getByRole("button", { name: /Visitor laptops use the room camera/ })).not.toBeVisible();
      fireEvent.click(other.querySelector("summary")!);
      expect(other.hasAttribute("open")).toBe(true);
      const visitor = other.querySelector('[data-guided-answer-value="byod-byom"]') as HTMLButtonElement;
      fireEvent.click(visitor);
      expect(within(card).getByRole("button", { name: /Visitor laptops use the room camera/ })).toHaveAttribute("aria-pressed", "true");
      expect(within(card).getByText("Other USB devices").closest("details")?.hasAttribute("open")).toBe(true);
    });

    it("opens a closed shared disclosure and applies an atypical Guided choice", () => {
      function Capture() {
        const [answers, setAnswers] = useState<DiscoveryAnswers>({
          market: "education", environment: "classroom", opportunity: "classroom",
          "signal-standard": "1080p-standard-hdmi",
        });
        const current = resolveDiscovery(answers, { application: "classroom", roomGuide: guide });
        const signal = current.questions.find(question => question.id === "signal-standard")!;
        return <DiscoveryGuidedInterview
          questions={[signal]}
          answers={answers}
          notes={{}}
          roomGuide={guide}
          roomProfile={current.profile}
          onAnswersChange={setAnswers}
          onNotesChange={vi.fn()}
          onExit={vi.fn()}
          onComplete={vi.fn()}
        />;
      }
      render(<Capture />);
      const card = document.querySelector('[data-guided-question-id="signal-standard"]') as HTMLElement;
      const atypical = card.querySelector('[data-guided-answer-value="4k60-hdr-hdcp"]') as HTMLButtonElement;
      const details = atypical.closest("details") as HTMLDetailsElement;
      expect(details.hasAttribute("open")).toBe(false);
      fireEvent.click(details.querySelector("summary")!);
      expect(details.hasAttribute("open")).toBe(true);
      fireEvent.click(atypical);
      expect(card.querySelector('[data-guided-answer-value="4k60-hdr-hdcp"]')).toHaveAttribute("aria-pressed", "true");
      expect(details.hasAttribute("open")).toBe(true);
      expect(details.querySelector("summary")?.textContent).toBe("More picture quality choices (1 selected)");
    });

    it("counts a quick source choice as answered and seeds source rows on request", () => {
      const initial = resolveDiscovery(context, { application: "classroom", roomGuide: guide });
      const initialSource = initial.questions.find(question => question.id === "source-device-workflows")!;
      const presentation = presentDiscoveryOptions(initialSource, initial.profile, context, guide);
      const first = presentation.primary[0];
      expect(first).toBeDefined();
      function Capture() {
        const [answers, setAnswers] = useState<DiscoveryAnswers>({
          market: "education", environment: "classroom", opportunity: "classroom",
        });
        const resolved = resolveDiscovery(answers, { application: "classroom", roomGuide: guide });
        const source = resolved.questions.find(question => question.id === "source-device-workflows")!;
        return <DiscoveryGuidedInterview
          questions={[source]}
          answers={answers}
          notes={{}}
          roomGuide={guide}
          roomProfile={resolved.profile}
          onAnswersChange={setAnswers}
          onNotesChange={vi.fn()}
          onExit={vi.fn()}
          onComplete={vi.fn()}
        />;
      }
      render(<Capture />);
      const card = () => document.querySelector('[data-guided-question-id="source-device-workflows"]') as HTMLElement;
      expect(within(card()).getByRole("button", { name: "List each device and where it sits" })).toBeVisible();
      expect(within(card()).queryByRole("button", { name: "Add device or feed" })).toBeNull();
      const choice = card().querySelector(`[data-guided-answer-value="${first.value}"]`) as HTMLButtonElement;
      expect(choice).not.toBeNull();
      fireEvent.click(choice);
      expect(card().querySelector(`[data-guided-answer-value="${first.value}"]`)).toHaveAttribute("aria-pressed", "true");
      expect(document.querySelector(".wm-guided-meter-line span")).toHaveTextContent("1 of 1 questions answered");
      expect(within(card()).queryByText(/No answer yet/)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Next question" }));
      const summary = document.querySelector(".wm-guided-summary") as HTMLElement;
      expect(within(summary).getByText("Answered")).toBeVisible();
      expect(within(summary).queryByText("Needs an answer")).toBeNull();
      fireEvent.click(within(summary).getByRole("button", { name: "Back to last question" }));

      fireEvent.click(within(card()).getByRole("button", { name: "List each device and where it sits" }));
      expect(within(card()).getByRole("button", { name: "Add device or feed" })).toBeVisible();
      expect(card().querySelectorAll(".wm-room-input-row")).toHaveLength(1);
      expect(card().querySelector(`[data-guided-answer-value="${first.value}"]`)).toBeNull();
    });
  });
});
