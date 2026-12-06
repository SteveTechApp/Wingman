import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { UiModeProvider } from "@/wingman2/data/uiMode";
import { DISCOVERY_SNAPSHOT_KEY, readLatestDiscoverySnapshot } from "@/wingman2/data/workflowHandoff";
import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";
import { getVisibleDiscoveryQuestions } from "@/wingman2/pages/discovery/discoveryQuestions";

const savedAt = "2026-01-01T00:00:00.000Z";
const seededAnswers = {
  opportunity: "classroom",
  "primary-display": "dual-large-flat-panels",
  "repeater-displays": "one-two-repeater-displays",
  displays: "three-eight-displays",
  "display-count-exact": "3",
};
const capturedSourceInputs = JSON.stringify([
  { id: "laptop", name: "Laptop", type: "user-laptops", position: "table", connector: "hdmi" },
]);

function CurrentLocation() {
  const location = useLocation();
  return <output data-testid="current-location">{`${location.pathname}${location.search}`}</output>;
}

function seedDisplayChange() {
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: {
      answers: { ...seededAnswers },
      // The changed display arrangement affects this earlier verification;
      // Apply must reopen it and leave the unrelated confirmation settled.
      confirmed: { displays: true, sources: true },
    },
    brief: { savedAt, capturedPercent: 50 },
    savedAt,
  }));
}

function completeGuidedAnswers() {
  const answers: Record<string, string> = {};
  // Answer every question the classroom walk reveals, including follow-ups
  // that only appear once an earlier answer is present.
  for (let pass = 0; pass < 6; pass += 1) {
    for (const question of getVisibleDiscoveryQuestions("classroom", answers)) {
      answers[question.id] ??= question.options[0]?.value ?? "unknown";
    }
  }
  return { ...answers, ...seededAnswers, "physical-source-inputs": capturedSourceInputs };
}

function seedGuidedOpenQuestion(openQuestionId: "primary-display" | "displays") {
  const answers = completeGuidedAnswers();
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: {
      answers,
      // Focused review starts at the first row still marked "to be confirmed";
      // every other row is settled so only the requested question is open.
      confirmed: Object.fromEntries(
        Object.keys(answers).map((id) => [id, id !== openQuestionId]),
      ),
    },
    brief: { savedAt, capturedPercent: 100 },
    savedAt,
  }));
}

function seedGuidedDefaultDisplayChange() {
  const answers = completeGuidedAnswers();
  // Leave only the primary display open. The ordinary full interview resumes
  // at that first open question without the focused `review=open` entry.
  delete answers["primary-display"];
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: {
      answers,
      confirmed: Object.fromEntries(Object.keys(answers).map((id) => [id, true])),
    },
    brief: { savedAt, capturedPercent: 100 },
    savedAt,
  }));
}

describe("Discovery answer review in the page flow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    seedDisplayChange();
  });

  it("keeps the current answers on Keep and applies the option change on Apply", async () => {
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?edit=primary-display"]}>
        <UiModeProvider>
          <DiscoveryPage />
          <CurrentLocation />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const page = screen.getByRole("main");
    const pickQuestion = (value: string) => fireEvent.change(
      screen.getByRole("combobox", { name: "Question in this section" }),
      { target: { value } },
    );
    const heading = await screen.findByRole("heading", { name: "What is the primary display arrangement?" });
    const dual = screen.getByRole("button", { name: "Two large flat panel displays" });
    const three = screen.getByRole("button", { name: "Three large flat panel displays" });
    expect(heading).toBeVisible();
    expect(dual).toHaveAttribute("aria-pressed", "true");
    expect(three).toHaveAttribute("aria-pressed", "false");
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();

    three.focus();
    expect(three).toHaveFocus();
    fireEvent.click(three);
    const firstReview = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(firstReview).toHaveTextContent("Exact display count will need review");
    expect(firstReview).toHaveTextContent("need at least 4 feeds");
    expect(within(firstReview).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    // fireEvent.click does not move focus to the button like a real pointer
    // click would, so this only returns to three if the page captured the
    // opener when the review opened rather than reading focus on close.
    fireEvent.click(screen.getByRole("button", { name: "Keep current answers" }));
    expect(three).toHaveFocus();
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    expect(page).toBeVisible();
    expect(heading).toBeVisible();
    expect(dual).toHaveAttribute("aria-pressed", "true");
    expect(three).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("current-location")).toHaveTextContent("/wingman/discovery?edit=primary-display");
    await waitFor(() => {
      const saved = readLatestDiscoverySnapshot();
      expect(saved?.state.answers).toEqual(seededAnswers);
      expect(saved?.state.confirmed).toEqual({ displays: true, sources: true });
    });

    pickQuestion("displays");
    expect(await screen.findByRole("heading", { name: "How many video feeds must the distribution system deliver?" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^3-8 displays \/ outputs/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("spinbutton", { name: /Exact number of video feed endpoints/ })).toHaveValue(3);

    pickQuestion("primary-display");
    expect(await screen.findByRole("heading", { name: "What is the primary display arrangement?" })).toBeVisible();
    const secondThree = screen.getByRole("button", { name: "Three large flat panel displays" });
    secondThree.focus();
    expect(secondThree).toHaveFocus();
    fireEvent.click(secondThree);
    const secondReview = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(secondReview).toBeVisible();
    expect(within(secondReview).getByRole("button", { name: "Keep current answers" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Apply change" }));
    expect(secondThree).toHaveFocus();

    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Three large flat panel displays" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Two large flat panel displays" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("current-location")).toHaveTextContent("/wingman/discovery?edit=primary-display");
    await waitFor(() => {
      const saved = readLatestDiscoverySnapshot();
      expect(saved?.state.answers).toMatchObject({
        "primary-display": "three-large-flat-panels",
      });
      expect(saved?.state.answers).not.toHaveProperty("display-count-exact");
      expect(saved?.state.confirmed).toMatchObject({ sources: true });
      expect(saved?.state.confirmed).not.toHaveProperty("displays");
    });

    pickQuestion("displays");
    expect(await screen.findByRole("heading", { name: "How many video feeds must the distribution system deliver?" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^3-8 displays \/ outputs/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("spinbutton", { name: /Exact number of video feed endpoints/ })).toHaveValue(null);
  });

  it("captures the latest control when a review replaces an open one", async () => {
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?edit=primary-display"]}>
        <UiModeProvider>
          <DiscoveryPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const page = screen.getByRole("main");
    await screen.findByRole("heading", { name: "What is the primary display arrangement?" });
    const three = screen.getByRole("button", { name: "Three large flat panel displays" });
    three.focus();
    fireEvent.click(three);
    const firstReview = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(within(firstReview).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    // Move behind the review to another question whose change invalidates the
    // exact display count. The review replaces its advice in place, so closing
    // must return to this control, not the one that opened the first review.
    fireEvent.change(screen.getByRole("combobox", { name: "Question in this section" }), {
      target: { value: "displays" },
    });
    const nine = await screen.findByRole("button", { name: /^9\+ displays \/ outputs/ });
    nine.focus();
    expect(nine).toHaveFocus();
    fireEvent.click(nine);
    const replacementReview = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(replacementReview).toHaveTextContent("will need review");
    expect(within(replacementReview).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Keep current answers" }));
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    expect(nine).toHaveFocus();
    expect(nine).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /^3-8 displays \/ outputs/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("returns focus to the question heading when no opener was captured", async () => {
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?edit=primary-display"]}>
        <UiModeProvider>
          <DiscoveryPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const page = screen.getByRole("main");
    const heading = await screen.findByRole("heading", { name: "What is the primary display arrangement?" });
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    expect(document.activeElement).toBe(document.body);

    fireEvent.click(screen.getByRole("button", { name: "Three large flat panel displays" }));
    const review = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(within(review).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Keep current answers" }));
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("opens the answer review inside the guided interview", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    seedGuidedOpenQuestion("primary-display");
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?interview=1&review=open"]}>
        <UiModeProvider>
          <DiscoveryPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const page = screen.getByRole("main");
    const heading = await screen.findByRole("heading", { name: "What is the primary display arrangement?" });
    expect(heading).toBeVisible();
    expect(screen.getByRole("navigation", { name: "Interview navigation" })).toBeVisible();
    expect(heading.closest("[data-guided-question]")).toHaveAttribute(
      "data-guided-question-id",
      "primary-display",
    );

    const dual = screen.getByRole("button", { name: "Two large flat panel displays" });
    const three = screen.getByRole("button", { name: "Three large flat panel displays" });
    expect(dual).toHaveAttribute("aria-pressed", "true");
    expect(three).toHaveAttribute("aria-pressed", "false");

    three.focus();
    expect(three).toHaveFocus();
    fireEvent.click(three);
    const review = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(review).toHaveTextContent("Exact display count will need review");
    expect(review).toHaveTextContent("need at least 4 feeds");
    expect(within(review).getByRole("button", { name: "Keep current answers" })).toHaveFocus();
    expect(dual).toHaveAttribute("aria-pressed", "true");
    expect(three).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "Keep current answers" }));
    expect(three).toHaveFocus();
    // The review opens over the guided surface rather than replacing it; a
    // fresh query proves the surface and its current question are still mounted.
    expect(screen.getByRole("navigation", { name: "Interview navigation" })).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "What is the primary display arrangement?" })
        .closest("[data-guided-question]"),
    ).toHaveAttribute("data-guided-question-id", "primary-display");

    const reopenedThree = screen.getByRole("button", { name: "Three large flat panel displays" });
    reopenedThree.focus();
    fireEvent.click(reopenedThree);
    const secondReview = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(within(secondReview).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Apply change" }));
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    // Apply advances the guided walk, so the opener is replaced rather than
    // moved. Recovery lands on the next question's heading, not on body.
    expect(reopenedThree).not.toBeInTheDocument();
    await waitFor(() => {
      const nextQuestionHeading = document.querySelector<HTMLElement>("[data-guided-question] h2");
      expect(nextQuestionHeading).not.toBeNull();
      expect(nextQuestionHeading).toHaveFocus();
    });
  });

  it("lands focus on the completion heading when Apply finishes the final guided question", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    // Only the display total is open. Every row Apply reopens sits earlier in
    // the focused walk, so this is the final question and applying its change
    // must close the walk onto the completion summary.
    seedGuidedOpenQuestion("displays");
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?interview=1&review=open"]}>
        <UiModeProvider>
          <DiscoveryPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const page = screen.getByRole("main");
    const heading = await screen.findByRole("heading", {
      name: "How many video feeds must the distribution system deliver?",
    });
    expect(heading.closest("[data-guided-question]")).toHaveAttribute(
      "data-guided-question-id",
      "displays",
    );

    expect(screen.getByRole("button", { name: "3-8 displays / outputs" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByText("Last question in this walk — continuing opens the review of what was captured."),
    ).toBeVisible();
    const nine = screen.getByRole("button", { name: "9+ displays / outputs" });
    nine.focus();
    fireEvent.click(nine);

    const review = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(review).toHaveTextContent("Exact display count will need review");
    expect(within(review).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Apply change" }));
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();

    const summaryHeading = await screen.findByRole("heading", { name: "Interview complete", level: 2 });
    expect(summaryHeading).toHaveAttribute("tabindex", "-1");
    expect(summaryHeading).toBeVisible();
    await waitFor(() => expect(summaryHeading).toHaveFocus());
    expect(within(page).getByText("9+ displays / outputs")).toBeVisible();
    expect(page.querySelector("[data-guided-question]")).toBeNull();
  });

  it("opens the answer review on the default full guided walk", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    seedGuidedDefaultDisplayChange();
    render(
      // No `review=open` and no stored review position: this is the ordinary
      // full interview, resuming at the first open question.
      <MemoryRouter initialEntries={["/wingman/discovery?interview=1"]}>
        <UiModeProvider>
          <DiscoveryPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const page = screen.getByRole("main");
    expect(await screen.findByText("Resumed — continuing at the first open question. Earlier answers are saved.")).toBeVisible();
    expect(screen.queryByText(/Reviewing conversation/)).not.toBeInTheDocument();
    const heading = await screen.findByRole("heading", { name: "What is the primary display arrangement?" });
    expect(heading).toBeVisible();
    expect(screen.getByText(/Question \d+ of \d+/)).toBeVisible();

    const three = screen.getByRole("button", { name: "Three large flat panel displays" });
    expect(three).toHaveAttribute("aria-pressed", "false");
    three.focus();
    expect(three).toHaveFocus();
    fireEvent.click(three);
    const firstReview = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(firstReview).toHaveTextContent("need at least 4 feeds");
    expect(within(firstReview).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    fireEvent.click(within(firstReview).getByRole("button", { name: "Keep current answers" }));
    expect(three).toHaveFocus();
    expect(three).toHaveAttribute("aria-pressed", "false");
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();

    const reopenedThree = screen.getByRole("button", { name: "Three large flat panel displays" });
    reopenedThree.focus();
    fireEvent.click(reopenedThree);
    const secondReview = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(within(secondReview).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    fireEvent.click(within(secondReview).getByRole("button", { name: "Apply change" }));
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    expect(reopenedThree).not.toBeInTheDocument();
    await waitFor(() => {
      const nextQuestion = document.querySelector<HTMLElement>("[data-guided-question]");
      expect(nextQuestion).toHaveAttribute("data-guided-question-id", "repeater-displays");
      expect(nextQuestion?.querySelector("h2")).toHaveFocus();
    });
    await waitFor(() => {
      const saved = readLatestDiscoverySnapshot();
      expect(saved?.state.answers).toMatchObject({
        opportunity: "classroom",
        "primary-display": "three-large-flat-panels",
        "repeater-displays": "one-two-repeater-displays",
        displays: "three-eight-displays",
      });
      expect(saved?.state.answers).not.toHaveProperty("display-count-exact");
      expect(saved?.state.confirmed).toMatchObject({ sources: true });
      expect(saved?.state.confirmed).not.toHaveProperty("displays");
    });
  });
});
