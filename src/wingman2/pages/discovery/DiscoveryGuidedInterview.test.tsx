import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  DiscoveryGuidedInterview,
  DiscoveryGuidedInterviewEntry,
} from "./DiscoveryGuidedInterview";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";
import { getVisibleDiscoveryQuestions } from "./discoveryQuestions";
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
  return getVisibleDiscoveryQuestions("meeting-room", {});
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

describe("DiscoveryGuidedInterview saved room", () => {
  it("does not present a saved room when the current answers derive none", () => {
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
    const savedRoomDecision: RoomDecision = {
      archetype: "divisible-boardroom",
      roomType: "Divisible boardroom",
      summary: "One large room that becomes two.",
      requirements: [],
      verifyOnSite: [],
      assumptions: [],
      changesIf: [],
      market: "",
      questionsAsked: 0,
      unresolved: [],
      displayCount: 4,
      contradictions: ["A saved answer no longer fits."],
    };

    render(
      <DiscoveryGuidedInterview
        questions={questions}
        answers={{ q1: "a", q2: "c" }}
        savedRoomDecision={savedRoomDecision}
        notes={{}}
        onAnswersChange={vi.fn()}
        onNotesChange={vi.fn()}
        onExit={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByText("Interview complete")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Carried from the room decision" })).toBeNull();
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
    expect(screen.getByRole("button", { name: plainDiscoveryOption(questions[0].id, questions[0].options[0]).label }).getAttribute("aria-pressed")).toBe("true");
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
    expect(banner?.textContent).toContain(plainDiscoveryOption(questions[0].id, questions[0].options[0]).label);
    expect(banner?.textContent).toContain("The exec boardroom on the top floor.");
    expect(banner?.textContent).toContain("Customer confirmed");
    expect(banner?.textContent).toContain("No other answers change");

    // The banner tracks the walk: answering moves on and the next question's
    // captured answer is shown the same way — earlier answers stay saved.
    fireEvent.click(screen.getByRole("button", { name: plainDiscoveryOption(questions[0].id, questions[0].options[1]).label }));
    const nextBanner = document.querySelector('[data-guided-captured="true"]');
    expect(nextBanner?.textContent).toContain(plainDiscoveryOption(questions[1].id, questions[1].options[0]).label);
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

    const line = screen.getByText(/The room this brief decides:/).closest("p");
    expect(line?.textContent).toContain("Meeting room, two screens");
    expect(line?.textContent).toContain("11–20 people");
    expect(line?.textContent).toContain("Yes, the room joins calls as a room");

    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    const reading = screen.getByRole("region", { name: "Carried from the room decision" });
    expect(reading.textContent).toContain("Meeting room, two screens");
    expect(reading.textContent).toContain("11–20 people");
    expect(reading.textContent).toContain("Yes, the room joins calls as a room");
    // No partition answer was captured, and no key can stand in for one.
    expect(reading.textContent).toContain("Not in this brief");

    // Re-walking in review mode keeps the reading on screen, and the one-line
    // version is reserved for the capture step so the two never double up.
    fireEvent.click(screen.getByRole("button", { name: /Review all questions/ }));
    const reviewReading = screen.getByRole("region", { name: "Carried from the room decision" });
    expect(reviewReading.textContent).toContain("Meeting room, two screens");
    expect(screen.queryByText(/The room this brief decides:/)).toBeNull();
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
});
