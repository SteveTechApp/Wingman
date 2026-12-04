import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { UiModeProvider } from "@/wingman2/data/uiMode";
import { DISCOVERY_SNAPSHOT_KEY } from "@/wingman2/data/workflowHandoff";
import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";

const savedAt = "2026-01-01T00:00:00.000Z";

function CurrentLocation() {
  const location = useLocation();
  return <output data-testid="current-location">{`${location.pathname}${location.search}`}</output>;
}

function seedDisplayChange() {
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: {
      answers: {
        opportunity: "classroom",
        "primary-display": "dual-large-flat-panels",
        "repeater-displays": "one-two-repeater-displays",
        displays: "three-eight-displays",
        "display-count-exact": "3",
      },
    },
    brief: { savedAt, capturedPercent: 50 },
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

    fireEvent.click(three);
    const firstReview = await within(page).findByRole("alert", { name: "This change affects earlier answers" });
    expect(firstReview).toHaveTextContent("Exact display count will need review");
    expect(firstReview).toHaveTextContent("need at least 4 feeds");

    fireEvent.click(screen.getByRole("button", { name: "Keep current answers" }));
    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    expect(page).toBeVisible();
    expect(heading).toBeVisible();
    expect(dual).toHaveAttribute("aria-pressed", "true");
    expect(three).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("current-location")).toHaveTextContent("/wingman/discovery?edit=primary-display");

    pickQuestion("displays");
    expect(await screen.findByRole("heading", { name: "How many video feeds must the distribution system deliver?" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^3-8 displays \/ outputs/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("spinbutton", { name: /Exact number of video feed endpoints/ })).toHaveValue(3);

    pickQuestion("primary-display");
    expect(await screen.findByRole("heading", { name: "What is the primary display arrangement?" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Three large flat panel displays" }));
    expect(await within(page).findByRole("alert", { name: "This change affects earlier answers" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Apply change" }));

    expect(within(page).queryByRole("alert", { name: "This change affects earlier answers" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Three large flat panel displays" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Two large flat panel displays" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("current-location")).toHaveTextContent("/wingman/discovery?edit=primary-display");

    pickQuestion("displays");
    expect(await screen.findByRole("heading", { name: "How many video feeds must the distribution system deliver?" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^3-8 displays \/ outputs/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("spinbutton", { name: /Exact number of video feed endpoints/ })).toHaveValue(null);
  });
});
