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

// A historical stored brief: the project already carries the divisible-room
// decision from a richer expert capture, so Recommendations must read it rather
// than infer a different room from the simplified answer set beside it.
const brief = {
  savedAt: "2026-12-02T08:00:00.000Z",
  roomModel: { roomType: "Divisible boardroom", application: "meeting-room", scale: "single-large-room" },
  capturedPercent: 60,
  quoteSafetyStatus: "do-not-quote-yet",
  discoveryAnswers: {
    opportunity: "meeting-room",
    scale: "single-large-room",
    "room-occupancy": "12",
    "uc-purpose": ["live-stream-out"],
    "stream-feed": "stream-camera",
    "stream-audience": "stream-private",
  },
  roomDecision: {
    archetype: "divisible-boardroom",
    roomType: "Divisible boardroom",
    summary: "One large room that becomes two, each half a working room on its own.",
    requirements: [
      {
        key: "display",
        label: "Two displays",
        quantity: "two same-size screens, side by side or one per end",
        because: "the room shows people and content at once, and one screen forces the room to choose.",
        askedBy: "Does video need to travel into or out of this room? — Yes, the room joins calls as a room",
      },
      {
        key: "live-stream",
        label: "Live stream output",
        quantity: "one camera and room-audio feed to a private network audience",
        because: "the customer needs people outside the room to watch the session as it happens.",
        askedBy: "What does this room have to do? — Meet",
      },
    ],
    liveStreamOut: true,
    liveStreamSource: "camera-and-audio",
    liveStreamDestination: "private-network",
    verifyOnSite: [],
    assumptions: [],
    changesIf: [],
    market: "Corporate",
    questionsAsked: 3,
    unresolved: [],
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

describe("recommendations room decision", () => {
  it("reads the room back from the brief's answers when the saved decision is missing", async () => {
    // A brief saved before a build wrote `roomDecision` still recommends a room;
    // the page must not turn that into a recommendation with no room named.
    const { roomDecision: _dropped, ...withoutDecision } = brief;
    window.localStorage.setItem(DISCOVERY_BRIEF_KEY, JSON.stringify(withoutDecision));
    window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
      activeStepIndex: 0,
      state: { answers: brief.discoveryAnswers, appliedDefaults: {}, notes: {}, confirmed: {}, confidence: {} },
      brief: withoutDecision,
      savedAt: brief.savedAt,
    }));

    render(<MemoryRouter><RecommendationsPage /></MemoryRouter>);

    const panel = await screen.findByRole("region", { name: "Carried from the room decision" });
    // The answers decide a two-screen meeting room: the call plus the seats are
    // what the ladder reads, not a room remembered from somewhere else.
    expect(panel.textContent).toContain("Meeting room, two screens");
  });

  it("reads the room the saved brief decided back from its type, band and direction", async () => {
    render(<MemoryRouter><RecommendationsPage /></MemoryRouter>);

    const panel = await screen.findByRole("region", { name: "Carried from the room decision" });
    expect(panel.textContent).toContain("Divisible boardroom");
    expect(panel.textContent).toContain("11–20 people");
    expect(panel.textContent).toContain("The room needs to send a live stream out");
    // N2a's surfaced half: Recommendations prints each requirement's reason and
    // the answer trace, not only the room's four facts.
    expect(screen.getByText("the room shows people and content at once, and one screen forces the room to choose.")).toBeVisible();
    expect(screen.getByText(/Asked by: Does video need to travel into or out of this room\?/)).toBeVisible();
    expect(screen.getByText(/one camera and room-audio feed to a private network audience/)).toBeVisible();
    // The summary belongs to the decision section above, not to this reading:
    // repeating it here made two near-identical sections.
    expect(panel.textContent).not.toContain("One large room that becomes two");
  });

  it("keeps a carried partition contradiction beside a decision saved before the fix", async () => {
    const answers = { opportunity: "meeting-room", scale: "single-small-room", partition: "yes" };
    const saved = { ...brief, discoveryAnswers: answers };
    window.localStorage.setItem(DISCOVERY_BRIEF_KEY, JSON.stringify(saved));
    window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
      activeStepIndex: 0,
      state: { answers, appliedDefaults: {}, notes: {}, confirmed: {}, confidence: {} },
      brief: saved,
      savedAt: saved.savedAt,
    }));

    render(<MemoryRouter><RecommendationsPage /></MemoryRouter>);

    expect(await screen.findByText("Does not fit")).toBeVisible();
  });

  // The saved decision carries one contradiction while the answers beside it
  // derive another. The page must merge both sources into one "Does not fit"
  // list rather than letting the newer derivation replace the saved line.
  it("prints a stored and a derived contradiction together under Does not fit", async () => {
    const storedContradiction =
      "“Divisible boardroom” came with the capture but fits none of the room types the rest of this capture allows (Meeting room), so it did not decide the room.";
    const answers = { opportunity: "meeting-room", scale: "single-small-room", partition: "yes" };
    const saved = {
      ...brief,
      roomModel: { roomType: "Meeting room, single screen", application: "meeting-room", scale: "single-small-room" },
      discoveryAnswers: answers,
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
    window.localStorage.setItem(DISCOVERY_BRIEF_KEY, JSON.stringify(saved));
    window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
      activeStepIndex: 0,
      state: { answers, appliedDefaults: {}, notes: {}, confirmed: {}, confidence: {} },
      brief: saved,
      savedAt: saved.savedAt,
    }));

    render(<MemoryRouter><RecommendationsPage /></MemoryRouter>);

    const label = await screen.findByText("Does not fit");
    expect(label).toBeVisible();
    const list = label.parentElement?.querySelector("ul");
    expect(list).not.toBeNull();
    expect(within(list as HTMLElement).getByText(storedContradiction)).toBeVisible();
    expect(within(list as HTMLElement).getByText(/carried partition did not change the room/)).toBeVisible();
  });
});
