import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { UiModeProvider } from "@/wingman2/data/uiMode";
import { DISCOVERY_SNAPSHOT_KEY } from "@/wingman2/data/workflowHandoff";
import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";
import { deriveDiscoveryRoomDecision } from "@/wingman2/pages/discovery/discoveryBriefBuilder";
import { buildDiscoveryRoomProfile, resolveDiscoveryQuestions } from "@/wingman2/pages/discovery/discoveryQuestionResolver";

const savedAt = "2026-01-01T00:00:00.000Z";
const storedContradiction =
  "“Divisible boardroom” came with the capture but fits none of the room types the rest of this capture allows (Meeting room), so it did not decide the room.";
const capturedSourceInputs = JSON.stringify([
  { id: "lectern", name: "Lectern PC", type: "room-pc-uc-source", position: "lectern", connector: "hdmi" },
]);

function completeAnswers() {
  const answers: Record<string, string> = { opportunity: "meeting-room" };
  // Answer every question the meeting-room walk reveals, including follow-ups
  // that only appear once an earlier answer is present.
  for (let pass = 0; pass < 6; pass += 1) {
    for (const question of resolveDiscoveryQuestions(buildDiscoveryRoomProfile(answers), answers)) {
      answers[question.id] ??= question.options[0]?.value ?? "unknown";
    }
  }
  return {
    ...answers,
    "physical-source-inputs": capturedSourceInputs,
    scale: "single-small-room",
    partition: "yes",
  };
}

function seedSavedDecision() {
  const answers = completeAnswers();
  const derived = deriveDiscoveryRoomDecision(answers);
  // The answers themselves derive the movable-partition contradiction. The
  // saved brief also carries a contradiction from the capture it came from.
  expect(derived?.contradictions?.some((line) => line.includes("movable partition"))).toBe(true);
  const brief = {
    savedAt,
    capturedPercent: 100,
    discoveryAnswers: answers,
    roomDecision: {
      ...derived!,
      // The loaded decision names a different room so the test also proves the
      // live answers, not the saved room type, are what the summary reads.
      archetype: "divisible-boardroom",
      roomType: "Divisible boardroom",
      summary: "One large room that becomes two, each half a working room on its own.",
      displayCount: 4,
      contradictions: [storedContradiction],
    },
  };
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: { answers, notes: {}, confirmed: {}, confidence: {} },
    brief,
    savedAt,
  }));
  return derived!.roomType;
}

describe("guided completion summary on DiscoveryPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
  });

  it("prints a persisted contradiction and one the answers derive together under Does not fit", async () => {
    const liveRoomType = seedSavedDecision();
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?resume=project&interview=1"]}>
        <UiModeProvider>
          <DiscoveryPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("navigation", { name: "Interview navigation" })).toBeVisible();

    // Every question is captured, so the walk opens in review mode. Walk past
    // the last question into the completion summary.
    for (let step = 0; step < 40 && !screen.queryByText("Check your answers"); step += 1) {
      fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    }
    expect(screen.getByText("Check your answers")).toBeVisible();

    const reading = screen.getByRole("region", { name: "Carried from the room decision" });
    expect(liveRoomType).not.toBe("Divisible boardroom");
    expect(within(reading).getByText(liveRoomType)).toBeVisible();
    const heading = within(reading).getByText("Does not fit");
    const list = heading.parentElement?.querySelector("ul");
    expect(list).not.toBeNull();
    expect(within(list as HTMLElement).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list as HTMLElement).getByText(storedContradiction)).toBeVisible();
    expect(within(list as HTMLElement).getByText(/“Yes, there is a movable partition”/)).toBeVisible();
  });
});
