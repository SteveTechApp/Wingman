import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { UiModeProvider } from "@/wingman2/data/uiMode";
import { DISCOVERY_SNAPSHOT_KEY, readLatestDiscoverySnapshot } from "@/wingman2/data/workflowHandoff";
import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";
import { resolveDiscovery } from "@/wingman2/pages/discovery/discoveryQuestionResolver";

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

function seedDivisibleSiteChange() {
  const answers = {
    opportunity: "meeting-room", market: "corporate", environment: "meeting", scale: "single-room",
    "physical-space-count": "1", "physical-space-features": ["Divisible room"],
    control: ["touch-panel"], "control-operation": ["control-room-modes"],
  };
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: { answers, confirmed: { "control-operation": true, "site-survey": true } },
    brief: { savedAt, capturedPercent: 50 },
    savedAt,
  }));
}

function completeGuidedAnswers() {
  const answers: Record<string, string> = {};
  // Answer every question the classroom walk reveals, including follow-ups
  // that only appear once an earlier answer is present.
  for (let pass = 0; pass < 6; pass += 1) {
    for (const question of resolveDiscovery(answers, { application: "classroom" }).questions) {
      answers[question.id] ??= question.options[0]?.value ?? "unknown";
    }
  }
  // The seed has no site details, so record the visit as still needed instead
  // of claiming details that do not exist.
  answers["site-survey"] = "site-visit-needed";
  return { ...answers, ...seededAnswers, "physical-source-inputs": capturedSourceInputs };
}

function seedMultiRoomScaleChange() {
  const answers = {
    opportunity: "meeting-room", market: "corporate", environment: "meeting",
    scale: "multi-room",
    control: ["touch-panel"], "control-operation": ["control-room-modes"],
    audio: ["room-audio"], "audio-zones": ["combinable-audio-zones"],
  };
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: { answers, confirmed: { "control-operation": true, "audio-zones": true } },
    brief: { savedAt, capturedPercent: 50 },
    savedAt,
  }));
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
    const heading = await screen.findByRole("heading", { name: "Primary display" });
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

    expect(await screen.findByRole("heading", { name: "Displays" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^3-8 displays \/ outputs/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("spinbutton", { name: /Exact number of video feed endpoints/ })).toHaveValue(3);

    expect(await screen.findByRole("heading", { name: "Primary display" })).toBeVisible();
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

    expect(await screen.findByRole("heading", { name: "Displays" })).toBeVisible();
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
    await screen.findByRole("heading", { name: "Primary display" });
    const three = screen.getByRole("button", { name: "Three large flat panel displays" });
    three.focus();
    fireEvent.click(three);
    const firstReview = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(within(firstReview).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    // Edit a second field in the same section. The review replaces its advice in place, so closing
    // must return to this control, not the one that opened the first review.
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

  it("opens the answer review when a site fact removes dependent options", async () => {
    window.localStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    seedDivisibleSiteChange();
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?edit=scale"]}>
        <UiModeProvider>
          <DiscoveryPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const page = screen.getByRole("main");
    const divisible = await screen.findByRole("checkbox", { name: "Divisible room" });
    expect(divisible).toBeChecked();
    fireEvent.click(divisible);
    const review = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(review).toHaveTextContent(/Control operation will need review/i);
    expect(review).toHaveTextContent(/Recall layouts or combine rooms/i);
    expect(within(review).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    fireEvent.click(within(review).getByRole("button", { name: "Apply change" }));
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Divisible room" })).not.toBeChecked();
    await waitFor(() => {
      const saved = readLatestDiscoverySnapshot();
      expect(saved?.state.answers).not.toHaveProperty("control-operation");
      expect(saved?.state.answers["physical-space-features"]).toEqual([]);
      expect(saved?.state.confirmed).not.toHaveProperty("control-operation");
    });
  });

  it("opens the answer review when a room-size change removes site-fact options", async () => {
    window.localStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    seedMultiRoomScaleChange();
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?edit=scale"]}>
        <UiModeProvider>
          <DiscoveryPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const page = screen.getByRole("main");
    fireEvent.click(await screen.findByRole("button", { name: "Change room size" }));
    fireEvent.click(document.querySelector('[data-answer-value="single-large-room"]')!);
    const review = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(review).toHaveTextContent(/Control operation will need review/i);
    expect(review).toHaveTextContent(/Recall layouts or combine rooms/i);
    expect(review).toHaveTextContent(/Divisible or combinable rooms/i);

    fireEvent.click(within(review).getByRole("button", { name: "Apply change" }));
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    await waitFor(() => {
      const saved = readLatestDiscoverySnapshot();
      expect(saved?.state.answers.scale).toBe("single-large-room");
      expect(saved?.state.answers).not.toHaveProperty("control-operation");
      expect(saved?.state.answers).not.toHaveProperty("audio-zones");
    });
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
    const heading = await screen.findByRole("heading", { name: "Primary display" });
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
    const heading = await screen.findByRole("heading", { name: "What will people look at?" });
    expect(heading).toBeVisible();
    expect(screen.getByRole("navigation", { name: "Interview navigation" })).toBeVisible();
    expect(heading.closest("[data-guided-question]")).toHaveAttribute(
      "data-guided-question-id",
      "primary-display",
    );

    const dual = screen.getByRole("button", { name: "Two large screens" });
    const three = screen.getByRole("button", { name: "Three large screens" });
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
      screen.getByRole("heading", { name: "What will people look at?" })
        .closest("[data-guided-question]"),
    ).toHaveAttribute("data-guided-question-id", "primary-display");

    const reopenedThree = screen.getByRole("button", { name: "Three large screens" });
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
      name: "How many separate pictures must the screens show?",
    });
    expect(heading.closest("[data-guided-question]")).toHaveAttribute(
      "data-guided-question-id",
      "displays",
    );

    expect(screen.getByRole("button", { name: /^3 to 8 separate pictures/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByText("Last question. Next, check your answers."),
    ).toBeVisible();
    const nine = screen.getByRole("button", { name: /^9 or more separate pictures/ });
    nine.focus();
    fireEvent.click(nine);

    const review = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(review).toHaveTextContent("Exact display count will need review");
    expect(within(review).getByRole("button", { name: "Keep current answers" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Apply change" }));
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();

    const summaryHeading = await screen.findByRole("heading", { name: "Check your answers", level: 2 });
    expect(summaryHeading).toHaveAttribute("tabindex", "-1");
    expect(summaryHeading).toBeVisible();
    await waitFor(() => expect(summaryHeading).toHaveFocus());
    expect(within(page).getByText("9 or more separate pictures")).toBeVisible();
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
    const heading = await screen.findByRole("heading", { name: "What will people look at?" });
    expect(heading).toBeVisible();
    expect(screen.getByText(/Question \d+ of \d+/)).toBeVisible();

    const three = screen.getByRole("button", { name: "Three large screens" });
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

    const reopenedThree = screen.getByRole("button", { name: "Three large screens" });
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
