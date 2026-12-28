import { describe, expect, it } from "vitest";
import { compileDiscoveryBrief } from "../pages/discovery/discoveryBriefBuilder";
import { resolveDiscovery } from "../pages/discovery/discoveryQuestionResolver";
import { BASIC_MODE_REQUIRED_IDS, type DiscoveryMode } from "../pages/discovery/discoveryProgressiveDisclosure";
import type { DiscoveryAnswers } from "../pages/discovery/discoveryTypes";
import { normaliseProjectTopology } from "./projectTopology";
import {
  decisionForCapturedRoom,
  resolveRoomBrief,
  roomBriefAnswersFromDiscovery,
  type RoomDecision,
} from "./roomBrief";

const APPLICATION = "meeting-room";

/**
 * The room facts Discovery's walk can capture for this application: the
 * purpose comes from the application, the band from the seats, and the call,
 * screens and control answers from the survey. No ladder key travels with it.
 */
function simplifiedCapture(): DiscoveryAnswers {
  return {
    opportunity: APPLICATION,
    "room-occupancy": "12",
    // A live stream is a call direction without turning the purpose into
    // "present and meet", so the room stays the one-screen meeting room and
    // the unresolved all-hands room is what the expert's control answer can
    // remove.
    "uc-purpose": ["live-stream-out"],
    "uc-platform": ["microsoft-teams-room"],
    "display-behaviour": ["same-content-all-displays"],
    "network-path": "no-network-distribution",
  };
}

/** The expert's later answer, added to the same capture. */
function expertCapture(): DiscoveryAnswers {
  return { ...simplifiedCapture(), control: "anyone" };
}

/**
 * Compile the same answers at either depth. Both depths write the brief
 * through this function; `progressiveMode` is the only depth-specific input.
 */
function compileAtDepth(answers: DiscoveryAnswers, progressiveMode: DiscoveryMode) {
  const questions = resolveDiscovery(answers, { application: APPLICATION }).questions;
  return compileDiscoveryBrief({
    answers,
    notes: {},
    topology: normaliseProjectTopology({}),
    discoveryQuestions: questions,
    modeQuestions: questions,
    basicQuestionIds: new Set(BASIC_MODE_REQUIRED_IDS),
    progressiveMode,
    selectedApplication: APPLICATION,
    capturedSummary: [],
    opportunityDescription: "",
    clientName: "",
    contactName: "",
    siteName: "",
    budgetLevel: "",
    timeline: "",
    completionPercent: 50,
    confirmedSteps: {},
    confidenceByStep: {},
    confidenceScoresByStep: {},
    decisionIntegrity: { canProceedToRecommendation: true, issues: [] },
  });
}

function decisionOrFail(answers: DiscoveryAnswers): RoomDecision {
  const decision = decisionForCapturedRoom(answers);
  expect(decision, "the capture must decide a room").not.toBeNull();
  return decision!;
}

function decisionShape(decision: RoomDecision) {
  return {
    archetype: decision.archetype,
    roomType: decision.roomType,
    summary: decision.summary,
    requirements: decision.requirements,
    displayCount: decision.displayCount,
    verifyOnSite: decision.verifyOnSite,
    assumptions: decision.assumptions,
    changesIf: decision.changesIf,
  };
}

describe("P1 — both Discovery depths write one room decision", () => {
  it("writes the same decision from the same captured answers at either depth", () => {
    const answers = simplifiedCapture();
    const basic = compileAtDepth(answers, "basic");
    const expert = compileAtDepth(answers, "expert");

    expect(basic.roomDecision).toEqual(expert.roomDecision);
    expect(basic.roomDecision!.archetype).toBe(expert.roomDecision!.archetype);
    expect(basic.roomDecision!.roomType).toBe(expert.roomDecision!.roomType);
    expect(basic.roomDecision!.requirements).toEqual(expert.roomDecision!.requirements);
    expect(basic.roomDecision!.displayCount).toBe(expert.roomDecision!.displayCount);
    expect(basic.roomDecision).toEqual(decisionForCapturedRoom(answers));
    // The Discovery mapping feeds the ladder with the capture's own answers;
    // nothing else is consulted to produce the same room.
    expect(resolveRoomBrief(roomBriefAnswersFromDiscovery(answers))).toEqual(decisionOrFail(answers));
    expect(decisionShape(basic.roomDecision!)).toEqual(decisionShape(decisionOrFail(answers)));
  });

  it("narrows the room with a later expert answer without changing the simplified room's facts", () => {
    const simplifiedAnswers = simplifiedCapture();
    const expertAnswers = expertCapture();
    const simplified = decisionOrFail(simplifiedAnswers);
    const narrowed = decisionOrFail(expertAnswers);

    // The control answer is the only difference; the expert did not replace the
    // capture or carry a room in from another surface.
    expect(roomBriefAnswersFromDiscovery(expertAnswers)).toEqual({
      ...roomBriefAnswersFromDiscovery(simplifiedAnswers),
      operated: "anyone",
    });

    // Narrowing means a still-possible room is removed, not that the decided
    // room is silently rewritten. Every fact the rep already saw stays put.
    expect(simplified.unresolved).toContain("all-hands");
    expect(narrowed.unresolved).not.toContain("all-hands");
    expect(simplified.unresolved.length).toBeGreaterThan(narrowed.unresolved.length);
    expect(narrowed.unresolved.every((id) => simplified.unresolved.includes(id))).toBe(true);
    expect(narrowed.archetype).toBe(simplified.archetype);
    expect(narrowed.roomType).toBe(simplified.roomType);
    expect(narrowed.requirements).toEqual(simplified.requirements);
    expect(narrowed.displayCount).toBe(simplified.displayCount);
    expect(narrowed.summary).toBe(simplified.summary);
    expect(narrowed.verifyOnSite).toEqual(simplified.verifyOnSite);
    expect(narrowed.assumptions).toEqual(simplified.assumptions);
    expect(narrowed.changesIf).toEqual(simplified.changesIf);

    // The compiled record at the expert depth is the narrowed decision, so the
    // stored brief and the page cannot disagree about it.
    const compiled = compileAtDepth(expertAnswers, "expert");
    expect(compiled.roomDecision).toEqual(narrowed);
  });

  it("ignores retired handoff keys, so no carried room can participate", () => {
    const answers = simplifiedCapture();
    const poisoned: DiscoveryAnswers = {
      ...answers,
      "room-brief-archetype": "signage-wall",
      "room-brief-occupancy": "crowd",
      "room-brief-purpose": "signage",
      "room-brief-partition": "yes",
      "room-brief-far-end": "no",
    };

    expect(roomBriefAnswersFromDiscovery(poisoned)).toEqual(roomBriefAnswersFromDiscovery(answers));
    expect(decisionForCapturedRoom(poisoned)).toEqual(decisionForCapturedRoom(answers));
    expect(compileAtDepth(poisoned, "basic").roomDecision).toEqual(
      compileAtDepth(answers, "basic").roomDecision,
    );
    expect(Object.keys(roomBriefAnswersFromDiscovery(poisoned)).some((key) => key.startsWith("room-brief-"))).toBe(false);
  });
});
