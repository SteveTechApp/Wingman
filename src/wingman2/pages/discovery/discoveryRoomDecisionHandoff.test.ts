import { describe, expect, it } from "vitest";
import { compileDiscoveryBrief } from "./discoveryBriefBuilder";
import { getVisibleDiscoveryQuestions } from "./discoveryQuestions";
import { BASIC_MODE_REQUIRED_IDS } from "./discoveryProgressiveDisclosure";
import { normaliseProjectTopology } from "../../lib/projectTopology";
import {
  ROOM_BRIEF_HANDOFF_KEYS,
  resolveRoomBrief,
  roomBriefAnswersFromDiscovery,
  roomBriefDiscoveryAnswers,
} from "../../lib/roomBrief";

/**
 * The wizard shows a room and Discovery stores one. These pin the join between
 * them at the boundary that actually produces `StoredDiscoveryBrief.roomDecision`,
 * because the two helper functions can agree with each other while the compiled
 * brief still lands somewhere else.
 */

const ANSWERS = { purpose: "present", occupancy: "medium", "far-end": "yes", partition: "yes" };

function compile(answers: Record<string, string | string[]>, application: string) {
  const visible = getVisibleDiscoveryQuestions(application, answers);
  return compileDiscoveryBrief({
    answers,
    notes: {},
    topology: normaliseProjectTopology({}),
    discoveryQuestions: visible,
    modeQuestions: visible,
    basicQuestionIds: new Set(BASIC_MODE_REQUIRED_IDS),
    progressiveMode: "expert",
    selectedApplication: application,
    capturedSummary: [],
    opportunityDescription: "",
    clientName: "",
    contactName: "",
    siteName: "",
    budgetLevel: "",
    timeline: "",
    completionPercent: 60,
    confirmedSteps: {},
    confidenceByStep: {},
    confidenceScoresByStep: {},
    decisionIntegrity: { canProceedToRecommendation: true, issues: [] },
  });
}

describe("the wizard's room becomes the brief's room", () => {
  const decided = resolveRoomBrief(ANSWERS);
  const handoff = roomBriefDiscoveryAnswers(decided, ANSWERS);
  // The band is the brief's own answer, so the capture is what states the seats:
  // the handoff carries the room and its direction, not a second headcount.
  const withSeats: Record<string, string | string[]> = { ...handoff, "room-occupancy": "12" };

  it("decides the room the wizard showed, through the compiler", () => {
    expect(decided.archetype).toBe("divisible-boardroom");
    const brief = compile(withSeats, String(withSeats.opportunity ?? ""));
    expect(brief.roomDecision?.archetype).toBe("divisible-boardroom");
    expect(brief.roomDecision?.questionsAsked).toBeGreaterThan(0);
    // Without the seats the same handoff arrives as the smaller room rather than
    // as four displays, which is the band being the capture's fact.
    expect(compile(handoff, String(handoff.opportunity ?? "")).roomDecision?.archetype)
      .not.toBe("divisible-boardroom");
  });

  it("writes the display count as the option the survey offers, not a bare number", () => {
    // A count written as "4" matches none of the display question's options, so
    // the survey prints no label for it and the answer reads as never captured.
    // The band is what the question offers; the exact count travels beside it so
    // the brief still sizes on the number.
    const question = getVisibleDiscoveryQuestions(String(handoff.opportunity ?? ""), handoff)
      .find((candidate) => candidate.id === "displays");
    expect(question?.options.map((option) => option.value)).toContain(String(handoff.displays));
    expect(handoff["display-count-exact"]).toBe("4");
    expect(compile(handoff, String(handoff.opportunity ?? "")).roomModel?.displays).toBe("4");
  });

  it("keeps the display option when the exact count is outside the capture range", () => {
    const fallback = getVisibleDiscoveryQuestions(String(handoff.opportunity ?? ""), handoff)
      .find((candidate) => candidate.id === "displays")
      ?.options.find((option) => option.value === String(handoff.displays))?.label;
    expect(fallback).toBeTruthy();
    for (const exact of ["0", "257"]) {
      const answers: Record<string, string | string[]> = { ...handoff, "display-count-exact": exact };
      expect(compile(answers, String(answers.opportunity ?? "")).roomModel?.displays).toBe(fallback);
    }
  });

  it("lets a newer Discovery answer decide the room over the carried ladder answers", () => {
    // The handoff carried the call: this room joins video, and that is what makes
    // it the boardroom with a conferencing system per side. The rep then answers
    // the call question in Discovery and says the room needs no cameras or
    // microphones. The newer answer is the one the room is re-decided from — the
    // carried far-end is not kept as a second opinion that outvotes it — so the
    // compiled brief holds a room decided without a call, not the boardroom it
    // arrived as.
    expect(compile(withSeats, "meeting-room").roomDecision?.archetype).toBe("divisible-boardroom");
    const withoutCalls: Record<string, string | string[]> = { ...withSeats, "uc-purpose": ["no-uc"] };
    // The newer answer is the one the ladder reads: the carried far-end is not
    // consulted beside it.
    expect(roomBriefAnswersFromDiscovery(withoutCalls)["far-end"]).toBe("no");
    const brief = compile(withoutCalls, "meeting-room");
    expect(brief.roomDecision?.archetype).not.toBe("divisible-boardroom");
    expect(brief.roomDecision?.requirements.some((requirement) => requirement.key === "uc")).toBe(false);
  });

  it("keeps the decision for a custom room with no application", () => {
    const custom = { ...withSeats };
    delete custom.opportunity;
    const brief = compile(custom, "");
    expect(brief.roomDecision?.archetype).toBe("divisible-boardroom");
  });

  it("keeps a room the capture decided for teaching without a purpose key", () => {
    // Purpose is not a ladder fact, so it has no handoff key: the room the
    // decision decided is what carries it. A space decided for teaching under
    // the meeting-room bucket comes back as that room because the archetype
    // travelled, not because a second copy of its purpose did.
    const teaching = { purpose: "address-crowd", occupancy: "crowd", partition: "yes", "far-end": "no" };
    const decidedTeaching = resolveRoomBrief(teaching);
    expect(decidedTeaching.archetype).toBe("all-hands");
    const teachingHandoff = roomBriefDiscoveryAnswers(decidedTeaching, teaching);
    expect(Object.keys(teachingHandoff)).not.toContain("room-brief-purpose");
    expect(teachingHandoff[ROOM_BRIEF_HANDOFF_KEYS.archetype]).toBe("all-hands");

    const brief = compile(
      { ...teachingHandoff, "room-occupancy": "12" },
      String(teachingHandoff.opportunity ?? ""),
    );
    expect(brief.roomDecision?.archetype).toBe("all-hands");
  });

  it("falls back to the application's own purpose only when no room travelled", () => {
    // The accepted loss: a capture with no decided room has only its bucket, so
    // it is re-decided as the room that bucket names. Nothing carries a purpose
    // separately, because that would be a second answer that can disagree with
    // the room the rep actually saw.
    const teaching = { purpose: "teach", occupancy: "medium", "far-end": "yes" };
    const decidedTeaching = resolveRoomBrief(teaching);
    expect(decidedTeaching.archetype).toBe("divisible-boardroom");
    const teachingHandoff = roomBriefDiscoveryAnswers(decidedTeaching, teaching);
    const withRoom: Record<string, string | string[]> = {
      ...teachingHandoff,
      "room-occupancy": "12",
    };
    expect(compile(withRoom, "meeting-room").roomDecision?.archetype).toBe("divisible-boardroom");

    const withoutRoom = { ...withRoom };
    delete withoutRoom[ROOM_BRIEF_HANDOFF_KEYS.archetype];
    expect(compile(withoutRoom, "meeting-room").roomDecision?.archetype).not.toBe("divisible-boardroom");
  });

  it("loses the decision without the carried keys, which is what the test is for", () => {
    const carriedKeys = new Set<string>(Object.values(ROOM_BRIEF_HANDOFF_KEYS));
    const stripped = Object.fromEntries(
      Object.entries(handoff).filter(([key]) => !carriedKeys.has(key)),
    );
    delete stripped.opportunity;
    expect(compile(stripped, "").roomDecision).toBeUndefined();
  });
});
