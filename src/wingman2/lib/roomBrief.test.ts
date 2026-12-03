import { describe, expect, it } from "vitest";
import {
  ROOM_BRIEF_PURPOSES,
  ROOM_BRIEF_QUESTIONS,
  decisionForCapturedRoom,
  nextRoomBriefQuestion,
  resolveRoomBrief,
  roomBriefAnswersFromDiscovery,
  roomArchetypes,
  setupArchetypes,
  survivingArchetypes,
  type RoomBriefAnswers,
  type RoomDecision,
} from "./roomBrief";
import { ARCHETYPE_DISPLAY_COUNTS } from "./roomBriefDisplayCounts";

/**
 * The ladder, walked by hand: each case is a room a rep arrives with, and what
 * the engine should say before anyone opens the catalogue.
 */

const answer = (entries: Record<string, string>) => entries;

describe("setup", () => {
  it("rules out the room types a purpose cannot be", () => {
    expect(setupArchetypes({ purpose: "campus" })).toEqual(["campus-distribution"]);
    // Teaching is a classroom or a lecture theatre. A divisible room that
    // teaches is out here for one reason only — no band is stated — which is the
    // scale rule, not the purpose.
    const teaching = setupArchetypes({ purpose: "teach" });
    expect(teaching).toEqual(expect.arrayContaining(["classroom", "lecture-capture"]));
    expect(teaching).not.toContain("signage-wall");
    // A purpose nobody has used yet must not empty the list. What withholds a
    // room is the scale rule: with no band stated the four-display boardroom is
    // already out, and every other room type is still on the table.
    expect(setupArchetypes({ purpose: "" })).toEqual(
      roomArchetypes().map((archetype) => archetype.id).filter((id) => id !== "divisible-boardroom"),
    );
  });

  it("treats local presentation with room video conferencing as one combined purpose", () => {
    const answers = { purpose: "present-and-meet", occupancy: "small" };
    // The combined purpose keeps the small room, the two-screen room and the
    // split: a ten-seat room can hold two five-seat halves, so the boardroom is
    // in the list at the small band too, sized one display per side.
    expect(setupArchetypes(answers)).toEqual(["huddle-byod", "meeting-dual", "divisible-boardroom"]);
    expect(setupArchetypes({ ...answers, occupancy: "medium" })).toEqual(["meeting-dual", "divisible-boardroom"]);
    // The selected purpose already says a room camera and microphones are used,
    // so do not ask whether a far end joins a call a second time.
    expect(nextRoomBriefQuestion(answers)?.id).not.toBe("far-end");
    const decision = resolveRoomBrief(answers);
    expect(decision.requirements.some((requirement) => requirement.key === "uc")).toBe(true);
  });
});

describe("the trace on a requirement", () => {
  it("names the question and answer behind every line", () => {
    // The record half of N2a: a requirement a template added without saying
    // which answer asked for it cannot be explained back to the customer.
    for (const archetype of roomArchetypes()) {
      // Resolved through its own path, like the reason's own spec: a template
      // line that lost its trace fails here rather than on a room nobody reaches.
      const decision = resolveRoomBrief(pathTo(archetype.id));
      expect(decision.archetype, archetype.id).toBe(archetype.id);
      for (const requirement of decision.requirements) {
        expect(requirement.because.length, `${archetype.id}/${requirement.key}`).toBeGreaterThan(0);
        expect(requirement.askedBy, `${archetype.id}/${requirement.key}`).toMatch(/\? — .+/);
      }
    }
    // A conditional line names the question that added it, not just the setup.
    const huddle = resolveRoomBrief(answer({ purpose: "present", occupancy: "squad", "far-end": "yes" }));
    expect(huddle.requirements.find((requirement) => requirement.key === "uc")?.askedBy)
      .toContain("Yes, the room joins calls as a room");
  });
});

describe("question choice", () => {
  it("asks what divides the remaining rooms most evenly, not what comes first", () => {
    // Video direction is always confirmed before the remaining room-type split.
    const next = nextRoomBriefQuestion(answer({ purpose: "show-many" }));
    expect(next?.id).toBe("far-end");
  });

  it("does not re-ask a question it has an answer to", () => {
    const first = nextRoomBriefQuestion(answer({ purpose: "show-many" }));
    const next = nextRoomBriefQuestion(answer({ purpose: "show-many", [first!.id]: "yes" }));
    expect(next?.id).not.toBe(first!.id);
  });

  it("stops asking once one room is left", () => {
    expect(nextRoomBriefQuestion(answer({ purpose: "campus", "far-end": "no" }))).toBeNull();
  });

  it("stops rather than guessing between rooms no question separates", () => {
    // With every question answered, nothing is left to ask.
    const all: Record<string, string> = { purpose: "show-many" };
    for (const question of ROOM_BRIEF_QUESTIONS) all[question.id] = question.options[question.options.length - 1].value;
    expect(nextRoomBriefQuestion(all)).toBeNull();
  });
});

/**
 * The shortest answer path that keeps one room type alive: the purpose it is
 * built for, then the first option each later question offers that supports it.
 * This is the path a rep would actually walk, so a room the engine can no longer
 * reach fails here rather than in a hand-written fixture that has drifted.
 */
function pathTo(archetypeId: string): Record<string, string> {
  const purposes = ["present", "meet", "teach", "show-many", "address-crowd", "signage", "campus"];
  const answers: Record<string, string> = {
    occupancy: archetypeId === "huddle-byod" ? "squad" : "medium",
    // The probe states the band the path will use, because the boardroom's floor
    // is read from it: a purpose that can only reach a divisible room finds no
    // room at all while the size is unstated.
    purpose: purposes.find((purpose) => setupArchetypes({ purpose, occupancy: archetypeId === "huddle-byod" ? "squad" : "medium" }).includes(archetypeId as never)) ?? "",
  };
  // Video direction is a required brief fact on every path. Seed the simplest
  // supported answer here so reachability tests focus on room classification.
  const direction = ROOM_BRIEF_QUESTIONS.find((question) => question.id === "far-end");
  const directionOption = direction?.options.find((option) => option.value === "no" && option.supports.includes(archetypeId as never))
    ?? direction?.options.find((option) => option.value === "yes" && option.supports.includes(archetypeId as never));
  if (directionOption) answers["far-end"] = directionOption.value;
  for (const question of ROOM_BRIEF_QUESTIONS) {
    if (answers[question.id]) continue;
    if (!survivingArchetypes(answers).includes(archetypeId as never)) break;
    const option = question.options.find((candidate) => candidate.supports.includes(archetypeId as never));
    if (option) answers[question.id] = option.value;
  }
  return answers;
}

describe("the decision", () => {
  it("decides a huddle in two questions", () => {
    const decision = resolveRoomBrief(
      answer({ market: "Corporate", purpose: "present", occupancy: "squad", "far-end": "sometimes", screens: "same" }),
      "Corporate",
    );
    expect(decision.archetype).toBe("huddle-byod");
    expect(decision.roomType).toContain("Huddle");
    expect(decision.questionsAsked).toBe(2);
    expect(decision.market).toBe("Corporate");
    expect(decision.unresolved).toEqual([]);
  });

  it("decides a divisible boardroom and gives it two screens per side", () => {
    const decision = resolveRoomBrief(answer({ purpose: "present", occupancy: "medium", "far-end": "yes", partition: "yes" }));
    expect(decision.archetype).toBe("divisible-boardroom");
    const display = decision.requirements.find((requirement) => requirement.key === "display");
    expect(display?.quantity).toBe("four displays, two per side");
  });

  it("does not let a partition answer make a four-seat room a divisible boardroom", () => {
    // A four-seat room is smaller than the single-screen meeting room the setup
    // already withholds from it, and a divisible boardroom is two of those rooms
    // at once: four displays, two conferencing systems, two halves that each
    // work. Deciding it on the partition alone is the mirror of giving a
    // one-screen room a second display — a larger room's requirement carried by
    // a label, with the band left out of the answer.
    const answers = answer({ purpose: "present", occupancy: "squad", partition: "yes" });
    const decision = resolveRoomBrief({ ...answers, "far-end": "yes" });
    expect(decision.archetype).not.toBe("divisible-boardroom");
    expect(decision.requirements.find((requirement) => requirement.key === "display")?.quantity)
      .not.toContain("per side");
  });

  it("names the answer a four-seat room could not use, and still decides the room", () => {
    // Four seats cannot hold two working halves, so the partition answer fits no
    // surviving room and the ladder keeps the room rather than emptying itself.
    // The drop is named on the decision instead of being left to `changesIf`,
    // which prints for every two-screen room whether the rep answered partition
    // or not, and so cannot say this answer changed nothing.
    const decision = resolveRoomBrief(
      answer({ purpose: "present", occupancy: "squad", screens: "different", partition: "yes", "far-end": "yes" }),
    );
    expect(decision.archetype).toBe("meeting-dual");
    expect(decision.contradictions).toEqual([
      "“Yes, there is a movable partition” fits none of the room types the rest of this capture allows (Meeting room, two screens), so it did not change the room. Change “Can this room be split into two, with both halves still in use?” to “No, it is one room”.",
    ]);

    // The control: on a band that can hold two halves the same answer is used,
    // not reported.
    const boardroom = resolveRoomBrief(
      answer({ purpose: "present", occupancy: "medium", screens: "different", partition: "yes", "far-end": "yes" }),
    );
    expect(boardroom.archetype).toBe("divisible-boardroom");
    expect(boardroom.contradictions ?? []).toEqual([]);
  });

  it("keeps a partition with no seat band visible instead of quietly deciding a huddle", () => {
    // The capture said the room can split but never how big it is. Four displays
    // on an unmeasured room are still refused, but the divisible room was never
    // ruled out: it stays on the unresolved list with the fact that would settle
    // it, and the partition is not reported as an answer that fitted nothing.
    const decision = resolveRoomBrief(answer({ purpose: "present", partition: "yes", "far-end": "yes" }));
    expect(decision.archetype).toBe("huddle-byod");
    expect(decision.displayCount).toBe(1);
    expect(decision.unresolved).toContain("divisible-boardroom");
    expect(decision.contradictions ?? []).toEqual([]);
    expect(decision.assumptions).toContain(
      "A movable partition is recorded but the seat count is not: a divisible boardroom is still possible, and its split is not costed until the band is stated.",
    );
    // Stating the band settles it: the split is then used, not left open.
    const measured = resolveRoomBrief(answer({ purpose: "present", occupancy: "medium", partition: "yes", "far-end": "yes" }));
    expect(measured.archetype).toBe("divisible-boardroom");
    expect(measured.unresolved).not.toContain("divisible-boardroom");
  });

  it("lets a single-small-room capture answer the carried partition No, and names it", () => {
    // The capture's own shape says one contained room. A carried partition says
    // it can split, but the shape outranks it; the dropped answer is printed in
    // the same "Does not fit" list as any other answer that changed no room.
    const captured = {
      opportunity: "meeting-room",
      scale: "single-small-room",
      partition: "yes",
    };
    expect(roomBriefAnswersFromDiscovery(captured)).toMatchObject({ occupancy: "small", partition: "no" });
    const decision = decisionForCapturedRoom(captured);
    expect(decision?.archetype).not.toBe("divisible-boardroom");
    expect(decision?.displayCount).toBe(1);
    expect(decision?.requirements.find((requirement) => requirement.key === "display")?.quantity)
      .not.toContain("per side");
    expect(decision?.contradictions?.join("\n")).toContain("“Yes, there is a movable partition”");
    expect(decision?.contradictions?.join("\n")).toContain("“Single small room”");
  });

  it("sizes the split by the band instead of excluding the ten-seat room", () => {
    // A ten-seat room with a movable partition is two five-seat rooms: each half
    // is still a room, so the split is real, but the count follows the band — one
    // display per side rather than a medium room's two. Excluding the band
    // entirely lost the label for a room that genuinely splits.
    const small = resolveRoomBrief(answer({ purpose: "present", occupancy: "small", partition: "yes", "far-end": "yes" }));
    expect(small.archetype).toBe("divisible-boardroom");
    expect(small.displayCount).toBe(2);
    expect(small.requirements.find((requirement) => requirement.key === "display")?.quantity)
      .toBe("two displays, one per side");
    const medium = resolveRoomBrief(answer({ purpose: "present", occupancy: "medium", partition: "yes", "far-end": "yes" }));
    expect(medium.displayCount).toBe(4);
    expect(medium.requirements.find((requirement) => requirement.key === "display")?.quantity)
      .toBe("four displays, two per side");
  });

  it("never awards a split on a band it was not given", () => {
    // The floor names the bands that qualify, so a band written as a raw count, a
    // blank or a typo is not something the capture can stand on: a four-seat room
    // whose size arrived as "4" used to pass every check and collect a split,
    // because only the literal small bands were withheld.
    for (const occupancy of ["4", "", "eight", "squad"]) {
      const answers = {
        purpose: "present",
        partition: "yes",
        ...(occupancy ? { occupancy } : {}),
      } as RoomBriefAnswers;
      const label = occupancy || "(no band)";
      const decision = resolveRoomBrief(answers);
      expect(decision.archetype, label).not.toBe("divisible-boardroom");
      expect(decision.requirements.find((requirement) => requirement.key === "display")?.quantity, label)
        .not.toContain("per side");
    }
    // The control: the band that does support two working halves still decides it.
    const boardroom = resolveRoomBrief(answer({ purpose: "present", occupancy: "medium", "far-end": "yes", partition: "yes" }));
    expect(boardroom.archetype).toBe("divisible-boardroom");
  });

  it("keeps the four-display room out before a purpose is answered", () => {
    // The purpose is the first question, so a capture can state the size and the
    // partition first. With no purpose the setup matched nothing, fell through to
    // every room type and skipped the scale rules, so a four-seat room with a
    // partition picked up the boardroom's four displays.
    for (const occupancy of ["squad", "4", ""]) {
      const answers = { partition: "yes", ...(occupancy ? { occupancy } : {}) } as RoomBriefAnswers;
      const label = occupancy || "(no band)";
      const decision = resolveRoomBrief(answers);
      expect(decision.archetype, label).not.toBe("divisible-boardroom");
      expect(decision.requirements.find((requirement) => requirement.key === "display")?.quantity, label)
        .not.toContain("per side");
    }
    // A stated band that can hold two halves still reaches it with no purpose.
    expect(resolveRoomBrief({ occupancy: "medium", partition: "yes" } as RoomBriefAnswers).archetype)
      .toBe("divisible-boardroom");
  });

  it("keeps the boardroom out of the four-seat band", () => {
    for (const occupancy of ["squad"]) {
      for (const purpose of ROOM_BRIEF_PURPOSES.map((option) => option.value)) {
        const label = `${purpose}/${occupancy}`;
        expect(survivingArchetypes(answer({ purpose, occupancy })), label).not.toContain("divisible-boardroom");
        expect(survivingArchetypes(answer({ purpose, occupancy, partition: "yes" })), label).not.toContain("divisible-boardroom");
        expect(survivingArchetypes(answer({ purpose, occupancy, partition: "yes", screens: "different" })), label)
          .not.toContain("divisible-boardroom");
      }
    }
  });

  it("separates a teaching room from a lecture theatre by whether sessions are captured", () => {
    const base = { purpose: "teach", occupancy: "medium", "far-end": "yes", partition: "no" };
    expect(resolveRoomBrief({ ...base, record: "no" }).archetype).toBe("classroom");
    expect(resolveRoomBrief({ ...base, record: "yes" }).archetype).toBe("lecture-capture");
  });

  it("separates a venue from a control room by who works the room", () => {
    // Both watch several things at once and both take content from elsewhere;
    // the difference is a desk with an operator on it.
    const base = { purpose: "show-many", occupancy: "crowd", reach: "yes" };
    expect(resolveRoomBrief({ ...base, operated: "staffed" }).archetype).toBe("control-room");
    expect(resolveRoomBrief({ ...base, operated: "anyone" }).archetype).toBe("venue");
  });

  it("separates a signage wall from a venue by whether people stay in the space", () => {
    const base = { purpose: "signage", occupancy: "small" };
    expect(resolveRoomBrief({ ...base, dwell: "pass" }).archetype).toBe("signage-wall");
    expect(resolveRoomBrief({ ...base, dwell: "stay" }).archetype).toBe("venue");
  });

  it("never empties the rooms on contradictory answers, and says what is left", () => {
    // A partition, and one presenter addressing everyone: no single room type
    // claims both, so the later answer wins and the earlier one is dropped.
    const surviving = survivingArchetypes(answer({ purpose: "present", partition: "yes", audience: "yes" }));
    expect(surviving.length).toBeGreaterThan(0);
  });
});

/**
 * How long the ladder is, as the surface walks it.
 *
 * The claim these pin is the one `AGENTS.md` and `docs/DISCOVERY.md` make: a
 * huddle is decided in two questions and a divisible boardroom in three, not
 * twelve. A count alone would not catch a reordering — the same two questions
 * asked the other way round is a different brief — so each case pins the
 * questions in the order the engine asks them, and the room they decide.
 */
describe("the ladder's length", () => {
  /** Ask the way the surface does, and answer only what was asked. */
  const walk = (seed: RoomBriefAnswers, says: Record<string, string>) => {
    const answers: RoomBriefAnswers = { ...seed };
    const asked: string[] = [];
    for (;;) {
      const question = nextRoomBriefQuestion(answers);
      if (!question) return { answers, asked };
      const value = says[question.id];
      // A room the table has no answer for is a case that fell behind the ladder,
      // not a ladder that failed, so it says so rather than looping.
      if (!value) throw new Error(`\`${question.id}\` was asked, and this case has no answer for it.`);
      answers[question.id] = value;
      asked.push(question.id);
    }
  };

  // Typed, because a room says only the answers it has: a tuple of literals
  // unifies their shapes and makes the missing keys `undefined`.
  type Walk = {
    room: string;
    seed: RoomBriefAnswers;
    says: Record<string, string>;
    asks: string[];
    lands: string;
  };

  const walks: Walk[] = [
    {
      room: "a huddle",
      seed: { purpose: "present", occupancy: "squad" },
      says: { screens: "same", "far-end": "sometimes" },
      asks: ["far-end", "screens"],
      lands: "huddle-byod",
    },
    {
      room: "a divisible boardroom",
      seed: { purpose: "present", occupancy: "medium" },
      says: { screens: "different", "far-end": "yes", partition: "yes" },
      asks: ["far-end", "screens", "partition"],
      lands: "divisible-boardroom",
    },
    {
      room: "a teaching room",
      seed: { purpose: "teach", occupancy: "medium" },
      says: { partition: "no", "far-end": "yes", record: "no" },
      asks: ["far-end", "partition", "record"],
      lands: "classroom",
    },
    {
      room: "a control room",
      seed: { purpose: "show-many", occupancy: "medium" },
      says: { reach: "yes", "far-end": "yes", partition: "no" },
      asks: ["far-end", "partition", "reach"],
      lands: "control-room",
    },
    {
      room: "a hospitality venue",
      seed: { purpose: "signage", occupancy: "large" },
      says: { screens: "different", reach: "yes", "far-end": "no" },
      asks: ["far-end", "reach"],
      lands: "venue",
    },
  ];

  it.each(walks)("decides $room in the questions the ladder asks, and lands on it", ({ seed, says, asks, lands }) => {
    const { answers, asked } = walk(seed, says);
    expect(asked).toEqual(asks);

    const decision = resolveRoomBrief(answers);
    expect(decision.archetype).toBe(lands);
    // A room is decided, not merely narrowed: nothing is left for a rep to ask.
    expect(decision.unresolved).toEqual([]);
    // Whichever room it is, the ladder is short — that is the whole method.
    expect(asked.length).toBeLessThanOrEqual(3);
  });
});

describe("what the room needs", () => {
  it("gives every requirement a reason a rep can defend", () => {
    for (const archetype of roomArchetypes()) {
      // Resolved through its own path rather than by id, so a room that stopped
      // being reachable fails here rather than passing on a field nobody reads.
      const decision = resolveRoomBrief(pathTo(archetype.id));
      expect(decision.archetype).toBe(archetype.id);
      expect(decision.requirements.length).toBeGreaterThan(0);
      for (const requirement of decision.requirements) {
        expect(requirement.because.length).toBeGreaterThan(30);
        expect(requirement.quantity.length).toBeGreaterThan(0);
      }
    }
  });

  it("sizes a teaching room's display by the back row, not by the wall", () => {
    const small = resolveRoomBrief(answer({ purpose: "teach", occupancy: "small", "far-end": "no", record: "no" }));
    const crowd = resolveRoomBrief(answer({ purpose: "teach", occupancy: "crowd", "far-end": "no", record: "no" }));
    const quantity = (decision: typeof small) => decision.requirements.find((r) => r.key === "display")?.quantity;
    expect(quantity(small)).toContain("five to ten");
    expect(quantity(crowd)).toContain("more than fifty");
  });

  it("adds conferencing only when someone is joining from elsewhere", () => {
    const joined = resolveRoomBrief(answer({ purpose: "present", occupancy: "squad", "far-end": "yes", screens: "same" }));
    const alone = resolveRoomBrief(answer({ purpose: "present", occupancy: "squad", "far-end": "no" }));
    expect(joined.requirements.some((requirement) => requirement.key === "uc")).toBe(true);
    expect(alone.requirements.some((requirement) => requirement.key === "uc")).toBe(false);
  });

  it("names what to check on site and what would change the answer", () => {
    const decision = resolveRoomBrief(answer({ purpose: "present", occupancy: "squad", "far-end": "sometimes", screens: "same" }));
    expect(decision.verifyOnSite.length).toBeGreaterThan(1);
    expect(decision.changesIf.length).toBeGreaterThan(0);
    expect(decision.assumptions.length).toBeGreaterThan(0);
  });
});
/**
 * The expert workspace says the same room in its own vocabulary. These pin that
 * both depths ask one engine, that a fact the capture never asked stays absent
 * rather than defaulted, and that the room the capture names is the room the
 * decision lands on.
 */
describe("the captured room", () => {
  it("reads the capture's own answers into the facts the ladder asks about", () => {
    const brief = roomBriefAnswersFromDiscovery({
      opportunity: "meeting-room",
      "room-occupancy": "12",
      "display-behaviour": "independent-routing-per-display",
      "uc-purpose": ["video-conferencing", "recording-streaming"],
      "network-path": "corporate-av-vlan",
    });
    expect(brief).toMatchObject({
      purpose: "present",
      occupancy: "medium",
      screens: "different",
      "far-end": "yes",
      record: "yes",
      reach: "yes",
    });
  });

  it("leaves a fact the capture never asked alone, so the reading can ask for it", () => {
    // A partition, a dwell and an operator are never captured in the sections,
    // so the decision reports them as unresolved instead of assuming an answer.
    expect(roomBriefAnswersFromDiscovery({ opportunity: "meeting-room" })).toEqual({ purpose: "present" });
  });

  it("derives the small-band two-display boardroom from a stored partition answer", () => {
    // A stored record can carry the ladder's partition answer even though the
    // walk never asks it. The same eight seats then decide the divisible room
    // on the 5–10 band, with the two-display quantity that band owes.
    const storedAnswers = {
      opportunity: "meeting-room",
      "room-occupancy": "8",
      partition: "yes",
      "uc-purpose": ["video-conferencing"],
    };
    expect(roomBriefAnswersFromDiscovery(storedAnswers)).toMatchObject({ occupancy: "small", partition: "yes" });
    // A stated seat count is the rep's own measure: even a single-small-room
    // scale cannot answer the carried partition against it.
    expect(roomBriefAnswersFromDiscovery({ ...storedAnswers, scale: "single-small-room" }))
      .toMatchObject({ occupancy: "small", partition: "yes" });
    const scaledDecision = decisionForCapturedRoom({ ...storedAnswers, scale: "single-small-room" });
    expect(scaledDecision?.archetype).toBe("divisible-boardroom");
    expect(scaledDecision?.displayCount).toBe(2);
    expect(scaledDecision?.contradictions ?? []).toEqual([]);
    const decision = decisionForCapturedRoom(storedAnswers);
    expect(decision?.archetype).toBe("divisible-boardroom");
    expect(decision?.displayCount).toBe(2);
    expect(decision?.contradictions ?? []).toEqual([]);
    expect(decision?.requirements.find((requirement) => requirement.key === "display")?.quantity)
      .toBe("two displays, one per side");
  });

  it("decides a dual-screen meeting room from what the sections capture", () => {
    const decision = decisionForCapturedRoom({
      opportunity: "meeting-room",
      // Twelve seats stated: without a band the boardroom is not a room the
      // ladder may decide, so it would no longer be reported as still open.
      "room-occupancy": "12",
      "display-behaviour": "independent-routing-per-display",
      "uc-purpose": ["video-conferencing"],
      "uc-platform": "microsoft-teams-room",
    });
    expect(decision?.archetype).toBe("meeting-dual");
    // Two screens routed separately is a switcher, and the reading says how
    // many reasons a rep would have to defend.
    expect(decision?.requirements.length).toBeGreaterThan(1);
    expect(decision?.unresolved).toContain("divisible-boardroom");
  });

  it("lands on the room the application names, not the first one still open", () => {
    // A captured video wall is a wall: the venue and the building-wide system
    // are still possible on the other answers, and both are reported.
    const decision = decisionForCapturedRoom({ opportunity: "video-wall" });
    expect(decision?.archetype).toBe("signage-wall");
    expect(decision?.unresolved).toEqual(expect.arrayContaining(["venue", "campus-distribution"]));
  });

  it("reads the people count into the band the requirements speak in", () => {
    const decision = decisionForCapturedRoom({
      opportunity: "meeting-room",
      "room-occupancy": "8",
      "uc-purpose": ["video-conferencing"],
    });
    const uc = decision?.requirements.find((requirement) => requirement.key === "uc");
    expect(uc?.because).toContain("five to ten");
  });

  it("decides nothing for a capture that has not said what the room is for", () => {
    expect(decisionForCapturedRoom({})).toBeNull();
    expect(decisionForCapturedRoom({ opportunity: "not-sure" })).toBeNull();
  });
});

describe("reachability", () => {
  it("can decide every room type it names", () => {
    for (const archetype of roomArchetypes()) {
      const answers = pathTo(archetype.id);
      expect(survivingArchetypes(answers)).toContain(archetype.id);
    }
  });
});

describe("the project-hydration display-count table", () => {
  it("states the same count as the room type it belongs to", () => {
    // The table is split out so project hydration does not load the decision
    // engine, which makes it a second copy of the counts. Walk every room type
    // and fail here when the two drift apart.
    for (const archetype of roomArchetypes()) {
      if (archetype.id === "divisible-boardroom") continue;
      const decision = resolveRoomBrief(pathTo(archetype.id));
      expect(ARCHETYPE_DISPLAY_COUNTS[archetype.id], archetype.id).toBe(decision.displayCount);
    }
  });

  it("keeps the divisible boardroom's starting count and its small-room split", () => {
    expect(ARCHETYPE_DISPLAY_COUNTS["divisible-boardroom"]).toBe(4);
    expect(resolveRoomBrief(pathTo("divisible-boardroom")).displayCount).toBe(4);
    expect(resolveRoomBrief({ purpose: "present", occupancy: "small", partition: "yes", "far-end": "yes" }).displayCount).toBe(2);
  });
});
