import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { UiModeProvider } from "@/wingman2/data/uiMode";
import { DISCOVERY_SNAPSHOT_KEY } from "@/wingman2/data/workflowHandoff";
import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";
import { resolveDiscovery } from "@/wingman2/pages/discovery/discoveryQuestionResolver";
import type { DiscoveryAnswers } from "@/wingman2/pages/discovery/discoveryTypes";

const savedAt = "2026-01-01T00:00:00.000Z";

function reviewAnswers(): DiscoveryAnswers {
  const answers: DiscoveryAnswers = {
    market: "corporate",
    environment: "huddle",
    opportunity: "meeting-room",
    scale: "single-small-room",
    partition: "yes",
    displays: "one-display",
    "display-behaviour": "independent-routing-per-display",
    "remote-management": ["manage-status-alerts"],
    usb: ["remote-kvm"],
    control: ["third-party-control"],
  };
  for (let pass = 0; pass < 8; pass += 1) {
    for (const question of resolveDiscovery(answers, { application: "meeting-room" }).questions) {
      if (answers[question.id] === undefined) answers[question.id] = question.options[0]?.value ?? "unknown";
    }
  }
  const visible = resolveDiscovery(answers, { application: "meeting-room" }).questions;
  const missing = visible.find((question) => question.id === "commissioning" && question.required)
    ?? [...visible].reverse().find((question) => question.required && !["opportunity", "scale"].includes(question.id));
  if (missing) delete answers[missing.id];
  return answers;
}

function seed(answers: DiscoveryAnswers) {
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: { answers },
    brief: { savedAt, capturedPercent: 50 },
    savedAt,
  }));
}

function sharedPanelText() {
  return screen.getByTestId("discovery-review-validation").textContent?.replace(/\s+/g, " ").trim() ?? "";
}

describe("shared Discovery review in the rendered page", () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("shows the same page-built review in Simplified, Guided and Expert and opens owners", async () => {
    const answers = reviewAnswers();

    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    seed(answers);
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?resume=project"]}>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );
    await screen.findByTestId("discovery-essential-capture");
    fireEvent.click(screen.getByRole("button", { name: "Check answers", exact: true }));
    const simplifiedPanel = sharedPanelText();
    expect(simplifiedPanel).toContain("Review and validation");
    expect(simplifiedPanel).toContain("Answer does not fit the room decision");
    fireEvent.click(screen.getAllByRole("button", { name: /^Open site survey for/i })[0]);
    expect(screen.getByTestId("discovery-brief-question-site-survey")).toBeVisible();

    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    seed(answers);
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?interview=1&resume=project"]}>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("navigation", { name: "Interview navigation" })).toBeVisible();
    for (let step = 0; step < 80 && !screen.queryByRole("heading", { name: "Check your answers" }); step += 1) {
      const next = screen.queryByRole("button", { name: "Next question" })
        ?? screen.queryByRole("button", { name: "Skip this question" });
      if (!next) break;
      fireEvent.click(next);
    }
    expect(screen.getByRole("heading", { name: "Check your answers" })).toBeVisible();
    expect(sharedPanelText()).toBe(simplifiedPanel);
    fireEvent.click(screen.getAllByRole("button", { name: /^Open site survey for/i })[0]);
    expect(document.querySelector('[data-guided-question-id="site-survey"]')).toBeVisible();

    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    seed(answers);
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?resume=project"]}>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("region", { name: "Expert room design" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Review & validation/ }));
    expect(sharedPanelText()).toBe(simplifiedPanel);
    fireEvent.click(screen.getAllByRole("button", { name: /^Open site survey for/i })[0]);
    expect(document.getElementById("expert-field-site-survey")).toBeVisible();
  });

  it("shows the same missing room purpose and scale in Simplified and Expert", async () => {
    const answers: DiscoveryAnswers = { market: "corporate", environment: "custom-room" };

    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    seed(answers);
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?resume=project"]}>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );
    await screen.findByTestId("discovery-essential-capture");
    fireEvent.click(screen.getByRole("button", { name: "Check answers", exact: true }));
    const simplifiedPanel = sharedPanelText();
    expect(simplifiedPanel).toContain("Opportunity needs confirmation");
    expect(simplifiedPanel).toContain("Scale needs confirmation");

    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    seed(answers);
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?resume=project"]}>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("region", { name: "Expert room design" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Review & validation/ }));
    expect(sharedPanelText()).toBe(simplifiedPanel);
    fireEvent.click(screen.getAllByRole("button", { name: /^Open opportunity for/i })[0]);
    const purpose = document.getElementById("expert-room-purpose") as HTMLSelectElement;
    expect(purpose).toHaveFocus();
    fireEvent.change(purpose, { target: { value: "meeting-room" } });
    expect(sharedPanelText()).not.toContain("Opportunity needs confirmation");
    fireEvent.click(screen.getAllByRole("button", { name: /^Open scale for/i })[0]);
    expect(screen.getByRole("region", { name: "Expert room design" })).toHaveAttribute("data-expert-section", "site");
    expect(document.getElementById("expert-people-and-spaces")).toHaveFocus();
  });
});
