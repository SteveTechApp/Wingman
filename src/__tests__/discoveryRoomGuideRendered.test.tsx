import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { UiModeProvider } from "@/wingman2/data/uiMode";
import { DISCOVERY_SNAPSHOT_KEY } from "@/wingman2/data/workflowHandoff";
import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";

const namedRoom = {
  market: "education",
  environment: "lecture",
  opportunity: "classroom",
  scale: "single-large-room",
};

function seedNamedRoom() {
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: { answers: namedRoom, notes: {} },
    brief: { savedAt: "2026-01-01T00:00:00.000Z", capturedPercent: 25 },
    savedAt: "2026-01-01T00:00:00.000Z",
  }));
}

function renderDiscoveryPage(
  path: string,
  props: Parameters<typeof DiscoveryPage>[0] = {},
) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <UiModeProvider>
        <DiscoveryPage {...props} />
      </UiModeProvider>
    </MemoryRouter>,
  );
}

function expectNamedRoomGuide() {
  const guide = screen.getByTestId("discovery-room-guide");
  expect(guide).toBeInTheDocument();
  fireEvent.click(within(guide).getByText(/Typical functions and equipment/));
  expect(within(guide).getByText(/University Theatre — Main Room and Overflow/)).toBeVisible();
  return guide;
}

describe("named room guide on DiscoveryPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
  });

  it("reaches Essential Capture", async () => {
    seedNamedRoom();
    renderDiscoveryPage("/wingman/discovery?resume=project");

    expect(await screen.findByTestId("discovery-essential-capture")).toBeVisible();
    expectNamedRoomGuide();
  });

  it("reaches the room builder", async () => {
    renderDiscoveryPage("/wingman/discovery", {
      roomBuilder: true,
      templateHandoff: {
        mode: "template-create",
        answers: namedRoom,
        startAtQuestionId: "source-device-workflows",
      },
    });

    expect(await screen.findByRole("region", { name: "Full room builder" })).toBeVisible();
    expectNamedRoomGuide();
  });

  it("reaches the guided interview", async () => {
    seedNamedRoom();
    renderDiscoveryPage("/wingman/discovery?resume=project&interview=1");

    expect(await screen.findByRole("navigation", { name: "Interview navigation" })).toBeVisible();
    expectNamedRoomGuide();
  });
});
