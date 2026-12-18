import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { UiModeProvider } from "@/wingman2/data/uiMode";
import { DISCOVERY_SNAPSHOT_KEY } from "@/wingman2/data/workflowHandoff";
import { readDiscoveryHandoff, writeDiscoveryHandoff, type DiscoveryHandoff } from "@/wingman2/lib/discoveryTemplateHandoff";
import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";

const namedRoom = {
  market: "education",
  environment: "lecture",
  opportunity: "classroom",
  scale: "single-large-room",
};

const legacyHandoff: DiscoveryHandoff = {
  mode: "template-create",
  answers: {
    opportunity: "classroom",
    "usb-path": ["user-laptop-host"],
    "source-connection": ["cameras-ndi-network-streams"],
    audio: ["mic-conferencing"],
  },
  notes: { distance: "12 m", infrastructure: "ceiling void" },
  startAtQuestionId: "usb",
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

  it("leads a fresh guided interview entry with room questions and keeps templates available", async () => {
    renderDiscoveryPage("/wingman/discovery?interview=1", { roomBuilder: true });

    expect(await screen.findByRole("heading", { name: "Not sure where to start?" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Start with room questions" }).className).toContain("wm-ui-button-primary");
    expect(screen.queryByTestId("discovery-market-hospitality")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Browse room templates" }));
    expect(screen.getByTestId("discovery-market-hospitality")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Start with room questions" }));
    expect(await screen.findByRole("navigation", { name: "Interview navigation" })).toBeVisible();
  });

  it("previews a template from a fresh guided interview and starts the interview from it", async () => {
    renderDiscoveryPage("/wingman/discovery?interview=1", { roomBuilder: true });

    fireEvent.click(await screen.findByRole("button", { name: "Browse room templates" }));
    fireEvent.click(screen.getByTestId("discovery-market-hospitality"));
    fireEvent.click(screen.getByTestId("discovery-environment-sports"));

    const preview = await screen.findByTestId("discovery-template-match");
    expect(within(preview).getByRole("link", { name: "Use this template" })).toBeVisible();
    fireEvent.click(within(preview).getByRole("button", { name: "Answer room questions" }));
    expect(await screen.findByRole("navigation", { name: "Interview navigation" })).toBeVisible();
  });

  it("adopts legacy handoff answers and opens its requested question", async () => {
    // The handoff's start index is resolved in visible-question order, which
    // this builder reads directly rather than the guided walk's focus order.
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    renderDiscoveryPage("/wingman/discovery", {
      roomBuilder: true,
      templateHandoff: legacyHandoff,
    });

    expect(await screen.findByRole("region", { name: "Full room builder" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "What needs a USB connection, and who owns it?" })).toHaveAttribute(
      "data-discovery-question-id",
      "usb",
    );
    expect(screen.getByRole("button", { name: /Guest laptops use room devices/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const roomSoFar = screen.getByRole("complementary", { name: "Your room so far" });
    expect(roomSoFar).toHaveTextContent("USB host & transport");
    expect(roomSoFar).toHaveTextContent("Guest laptops use room devices");
  });

  it("consumes and clears a handoff stored by the previous screen", async () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    writeDiscoveryHandoff(legacyHandoff);
    renderDiscoveryPage("/wingman/discovery", { roomBuilder: true });

    expect(await screen.findByRole("region", { name: "Full room builder" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "What needs a USB connection, and who owns it?" })).toHaveAttribute(
      "data-discovery-question-id",
      "usb",
    );
    expect(screen.getByRole("button", { name: /Guest laptops use room devices/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(readDiscoveryHandoff()).toBeNull();
  });
});
