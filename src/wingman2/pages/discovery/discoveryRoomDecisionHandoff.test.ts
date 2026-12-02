import { describe, expect, it } from "vitest";
import { compileDiscoveryBrief } from "./discoveryBriefBuilder";
import { getVisibleDiscoveryQuestions } from "./discoveryQuestions";
import { BASIC_MODE_REQUIRED_IDS } from "./discoveryProgressiveDisclosure";
import { normaliseProjectTopology } from "../../lib/projectTopology";
import { ROOM_BRIEF_HANDOFF_KEYS, resolveRoomBrief, roomBriefDiscoveryAnswers } from "../../lib/roomBrief";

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

  it("decides the room the wizard showed, through the compiler", () => {
    expect(decided.archetype).toBe("divisible-boardroom");
    const brief = compile(handoff, String(handoff.opportunity ?? ""));
    expect(brief.roomDecision?.archetype).toBe("divisible-boardroom");
    // The band travelled, so the requirements are sized for that room.
    expect(brief.roomDecision?.questionsAsked).toBeGreaterThan(0);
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

  it("keeps the decision for a custom room with no application", () => {
    const custom = { ...handoff };
    delete custom.opportunity;
    const brief = compile(custom, "");
    expect(brief.roomDecision?.archetype).toBe("divisible-boardroom");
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
