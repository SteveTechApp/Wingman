import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import index from "../../../public/product-intelligence-summary.json";
import { DISCOVERY_BRIEF_KEY, DISCOVERY_SNAPSHOT_KEY } from "../data/workflowHandoff";
import { RecommendationsPage } from "./RecommendationsPage";

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
}));

const storedContradiction =
  "“Divisible boardroom” came with the capture but fits none of the room types the rest of this capture allows (Meeting room), so it did not decide the room.";

// The saved decision is the meeting room the capture settled on after the
// carried boardroom did not fit. The answers beside it are the later
// small-room capture whose carried partition the shared engine drops, so the
// two contradiction sources differ.
const brief = {
  savedAt: "2026-12-02T08:00:00.000Z",
  roomModel: { roomType: "Meeting room, single screen", application: "meeting-room", scale: "single-small-room" },
  capturedPercent: 60,
  quoteSafetyStatus: "do-not-quote-yet",
  discoveryAnswers: {
    opportunity: "meeting-room",
    scale: "single-small-room",
    partition: "yes",
  },
  roomDecision: {
    archetype: "meeting-single",
    roomType: "Meeting room, single screen",
    summary: "A larger meeting room with one shared display, a joined call, room audio and managed source selection.",
    requirements: [],
    verifyOnSite: [],
    assumptions: [],
    changesIf: [],
    market: "Corporate",
    questionsAsked: 3,
    unresolved: [],
    displayCount: 1,
    contradictions: [storedContradiction],
  },
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.localStorage.setItem(DISCOVERY_BRIEF_KEY, JSON.stringify(brief));
  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
    activeStepIndex: 0,
    state: { answers: brief.discoveryAnswers, appliedDefaults: {}, notes: {}, confirmed: {}, confidence: {} },
    brief,
    savedAt: brief.savedAt,
  }));
});

describe("recommendations room decision contradictions", () => {
  it("prints stored and derived contradictions together under Does not fit", async () => {
    render(<MemoryRouter><RecommendationsPage /></MemoryRouter>);

    const heading = await screen.findByRole("heading", { name: "Does not fit" }, { timeout: 5000 });
    const list = heading.parentElement?.querySelector("ul");
    expect(list).not.toBeNull();
    expect(within(list as HTMLElement).getByText(storedContradiction)).toBeVisible();
    expect(within(list as HTMLElement).getByText(/carried partition did not change the room/)).toBeVisible();
  });
});
