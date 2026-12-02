import { describe, expect, it } from "vitest";
import {
  ROOM_BRIEF_HANDOFF_KEYS,
  ROOM_BRIEF_PURPOSES,
  ROOM_BRIEF_QUESTIONS,
  decisionForCapturedRoom,
  nextRoomBriefQuestion,
  resolveRoomBrief,
  roomBriefAnswersFromDiscovery,
  roomArchetypes,
  roomBriefDiscoveryAnswers,
  roomBriefNote,
  setupArchetypes,
  survivingArchetypes,
  type RoomBriefAnswers,
} from "./roomBrief";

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
    // The combined purpose keeps the small room and the two-screen room; the
    // boardroom is not in the list because its floor is the medium band, not
    // because the purpose ruled it out.
    expect(setupArchetypes(answers)).toEqual(["huddle-byod", "meeting-dual"]);
    expect(setupArchetypes({ ...answers, occupancy: "medium" })).toEqual(["meeting-dual", "divisible-boardroom"]);
    // The selected purpose already says a room camera and microphones are used,
    // so do not ask whether a far end joins a call a second time.
    expect(nextRoomBriefQuestion(answers)?.id).not.toBe("far-end");
    const decision = resolveRoomBrief(answers);
    expect(decision.requirements.some((requirement) => requirement.key === "uc")).toBe(true);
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

  it("does not let a partition answer buy the boardroom for a small room", () => {
    // The capture's own room-shape answer says one small room, and a partition
    // fact carried from an earlier pass does not turn it into two working halves.
    // The four-display split starts where each half is a meeting room of its own.
    const captured = {
      opportunity: "meeting-room",
      scale: "single-small-room",
      [ROOM_BRIEF_HANDOFF_KEYS.partition]: "yes",
    };
    expect(roomBriefAnswersFromDiscovery(captured).occupancy).toBe("small");
    const decision = decisionForCapturedRoom(captured);
    expect(decision?.archetype).not.toBe("divisible-boardroom");
    expect(decision?.requirements.find((requirement) => requirement.key === "display")?.quantity)
      .not.toContain("per side");
  });

  it("never awards the four-display room on a band it was not given", () => {
    // The floor names the bands that qualify, so a band written as a raw count, a
    // blank or a typo is not something the capture can stand on: a four-seat room
    // whose size arrived as "4" used to pass every check and collect four
    // displays, because only the literal small bands were withheld.
    for (const occupancy of ["4", "", "eight", "squad", "small"]) {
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
    for (const occupancy of ["squad", "small", "4", ""]) {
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

  it("keeps the boardroom out of every band below eleven seats", () => {
    for (const occupancy of ["squad", "small"]) {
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

describe("handing off", () => {
  it("writes discovery answers the capture steps already read", () => {
    const decision = resolveRoomBrief(answer({ purpose: "present", occupancy: "squad", "far-end": "sometimes", screens: "same" }));
    const answers = roomBriefDiscoveryAnswers(decision);
    expect(answers.opportunity).toBe("meeting-room");
    // The display step answers in bands, so the handoff carries the option it
    // offers — a bare "1" is no option's value and reads as unanswered — with
    // the exact count beside it for the brief's sizing.
    expect(answers.displays).toBe("one-display");
    expect(answers["display-count-exact"]).toBe("1");
  });

  it("carries a known market into Discovery so it is not requested again", () => {
    const decision = resolveRoomBrief(answer({ purpose: "meet", occupancy: "squad" }), "Corporate");
    expect(roomBriefDiscoveryAnswers(decision).market).toBe("corporate");
  });

  it("sends a signage wall to the video-wall application and a campus to distributed video", () => {
    expect(roomBriefDiscoveryAnswers(resolveRoomBrief(answer({ purpose: "signage", reach: "no", dwell: "pass" }))).opportunity)
      .toBe("video-wall");
    expect(roomBriefDiscoveryAnswers(resolveRoomBrief(answer({ purpose: "campus" }))).opportunity)
      .toBe("av-over-ip");
  });
});

/**
 * The handoff is a round trip, not a one-way copy: the room the wizard showed
 * has to be the room the compiled brief stores. Asserting `opportunity` alone
 * let the band and the decided archetype fall out without a failure.
 */
describe("the handoff round trip", () => {
  it("carries the occupancy band, which the application cannot rebuild", () => {
    const answers = answer({ purpose: "present", occupancy: "medium" });
    const handoff = roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers);
    expect(handoff[ROOM_BRIEF_HANDOFF_KEYS.occupancy]).toBe("medium");
    expect(roomBriefAnswersFromDiscovery({ ...handoff, opportunity: "" }).occupancy).toBe("medium");
  });

  it("stores the room the wizard decided, for every room type the ladder names", () => {
    for (const archetype of roomArchetypes()) {
      const answers = pathTo(archetype.id);
      const decided = resolveRoomBrief(answers);
      const handoff = roomBriefDiscoveryAnswers(decided, answers);
      expect(decisionForCapturedRoom(handoff)?.archetype, archetype.id).toBe(decided.archetype);
    }
  });

  it("gives a custom room its decision back when no application maps it", () => {
    const answers = pathTo("divisible-boardroom");
    const decided = resolveRoomBrief(answers);
    const handoff = { ...roomBriefDiscoveryAnswers(decided, answers), opportunity: "" };
    expect(decisionForCapturedRoom(handoff)?.archetype).toBe("divisible-boardroom");
  });

  it("lets a later capture answer outrank the carried band", () => {
    const answers = answer({ purpose: "present", occupancy: "medium" });
    const handoff = { ...roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers), "room-occupancy": "8" };
    expect(roomBriefAnswersFromDiscovery(handoff).occupancy).toBe("small");
  });

  it("drops a carried band the ladder does not know instead of answering with it", () => {
    const answers = answer({ purpose: "present", occupancy: "medium" });
    const handoff = roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers);
    const typo = { ...handoff, [ROOM_BRIEF_HANDOFF_KEYS.occupancy]: "mediumm" };
    // Nothing else in the record names a band, so an unknown one has to leave the
    // question open. Carrying it would answer the ladder with a value no room type
    // was written against, and the decision would come back looking like the
    // handoff that dropped the band instead of failing where it can be seen.
    expect(roomBriefAnswersFromDiscovery(typo).occupancy).toBeUndefined();
  });

  it("drops a carried answer its own question does not offer, for every fact it carries", () => {
    const answers = answer({
      purpose: "present-and-meet", occupancy: "medium", "far-end": "yes", partition: "yes",
      screens: "different", dwell: "stay", operated: "anyone", reach: "no", record: "no", audience: "no",
    });
    const handoff = roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers);
    const facts = Object.keys(ROOM_BRIEF_HANDOFF_KEYS) as Array<keyof typeof ROOM_BRIEF_HANDOFF_KEYS>;
    const carried = facts
      .filter((fact) => fact !== "archetype")
      .filter((fact) => handoff[ROOM_BRIEF_HANDOFF_KEYS[fact]] !== undefined);
    // The control: a fact written as one of its own options is read back, so a
    // failure below is the guard and not a fixture that never travelled.
    const readBack = roomBriefAnswersFromDiscovery(handoff);
    expect(carried.filter((fact) => readBack[fact] === undefined)).toEqual([]);
    expect(carried).toEqual(expect.arrayContaining(["purpose", "far-end", "partition", "screens", "dwell"]));
    for (const fact of carried) {
      const key = ROOM_BRIEF_HANDOFF_KEYS[fact];
      const value = String(handoff[key]);
      const typo = { ...handoff, [key]: `${value}x` };
      const missing = { ...handoff, [key]: undefined };
      // One character past an option is still not an option: the typo goes no
      // further than the fact being absent. Where the ladder can rebuild a fact
      // from the capture — the purpose, from the application — it rebuilds it,
      // which is why this compares against the missing answer rather than
      // demanding an empty one.
      expect(roomBriefAnswersFromDiscovery(typo), fact).toEqual(roomBriefAnswersFromDiscovery(missing));
      expect(decisionForCapturedRoom(typo)?.archetype, fact).toBe(decisionForCapturedRoom(missing)?.archetype);
    }
  });

  it("prefers the carried room among the ones the answers still allow", () => {
    // Two rooms survive here and the carried one is not the first the ladder
    // names, so the decision is the preference rather than the survivor order:
    // without it the brief stores meeting-dual, which is not the room the rep
    // decided. The round-trip test cannot see this, because it only walks paths
    // whose decided room is already first.
    const answers = answer({ purpose: "present-and-meet", occupancy: "medium", "far-end": "yes" });
    expect(survivingArchetypes(answers)).toEqual(["meeting-dual", "divisible-boardroom"]);
    const handoff = {
      [ROOM_BRIEF_HANDOFF_KEYS.archetype]: "divisible-boardroom",
      [ROOM_BRIEF_HANDOFF_KEYS.purpose]: "present-and-meet",
      [ROOM_BRIEF_HANDOFF_KEYS.occupancy]: "medium",
      [ROOM_BRIEF_HANDOFF_KEYS["far-end"]]: "yes",
    };
    expect(decisionForCapturedRoom(handoff)?.archetype).toBe("divisible-boardroom");
  });

  it("cannot keep a carried room the later answers have ruled out", () => {
    const answers = answer({ purpose: "present", occupancy: "medium", "far-end": "yes", partition: "yes" });
    const handoff = roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers);
    // The room is no longer a call, so a divisible boardroom — whose whole job is
    // two halves that can each take one — is gone from the ladder's survivors.
    // The carried preference may only choose among those, never add one back.
    const decided = decisionForCapturedRoom({ ...handoff, "uc-purpose": ["no-uc"] });
    expect(decided?.archetype).not.toBe("divisible-boardroom");
  });

  it("lets an application the rep picks after the handoff outrank the carried purpose", () => {
    const answers = answer({ purpose: "present", occupancy: "medium", "far-end": "yes", partition: "yes" });
    const handoff = roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers);
    // The handoff wrote meeting-room. The rep has since said this is a campus-wide
    // system, which is newer than the room it was captured as — so the new
    // application decides, and the boardroom it arrived as is gone.
    const changed = { ...handoff, opportunity: "av-over-ip" };
    expect(roomBriefAnswersFromDiscovery(changed).purpose).toBe("campus");
    expect(decisionForCapturedRoom(changed)?.archetype).toBe("campus-distribution");
  });

  it("takes the purpose of an application that can describe the carried room", () => {
    const answers = answer({ purpose: "present", occupancy: "medium", "far-end": "yes", partition: "yes" });
    const handoff = roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers);
    expect(handoff[ROOM_BRIEF_HANDOFF_KEYS.archetype]).toBe("divisible-boardroom");
    // The handoff wrote meeting-room; the rep has since called it a teaching
    // space. That purpose can describe a divided room, so it is adopted rather
    // than treated as the coarser bucket a control room meets — and the room is
    // re-decided from it, so the boardroom the handoff carried does not survive.
    const changed = { ...handoff, opportunity: "classroom" };
    expect(roomBriefAnswersFromDiscovery(changed).purpose).toBe("teach");
    expect(decisionForCapturedRoom(changed)?.archetype).toBe("classroom");
  });

  it("lets a rep's later application displace the room it arrived as", () => {
    const answers = answer({ purpose: "present", occupancy: "medium", "far-end": "yes", partition: "yes" });
    const handoff = roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers);
    // The handoff wrote meeting-room; the rep has since said this is a wall. A
    // wall cannot be described as a boardroom, and the room the new application
    // implies has to win rather than whatever the answers leave standing — the
    // carried preference used to fall back to the first surviving room, which
    // was the venue.
    const changed = { ...handoff, opportunity: "video-wall" };
    expect(roomBriefAnswersFromDiscovery(changed).purpose).toBe("signage");
    expect(decisionForCapturedRoom(changed)?.archetype).toBe("signage-wall");
  });

  it("keeps the room when the environment, not the rep, named the application", () => {
    const answers = answer({ purpose: "present", occupancy: "medium", "far-end": "yes", partition: "yes" });
    const handoff = roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers);
    // The market suggested av-over-ip as a starting point and nobody re-scoped
    // the room afterwards, so the boardroom the rep decided stands and the
    // suggestion yields — the same distinction the network check makes before
    // treating an inferred av-over-ip as a distributed design.
    const inferred = { ...handoff, opportunity: "av-over-ip", "environment-inferred-opportunity": "av-over-ip" };
    expect(roomBriefAnswersFromDiscovery(inferred).purpose).toBe("present");
    expect(decisionForCapturedRoom(inferred)?.archetype).toBe("divisible-boardroom");
  });

  it("keeps the carried purpose when the application is the one the handoff wrote", () => {
    // A control room starts its capture in av-over-ip. Nothing has changed since
    // the handoff, so the bucket is not newer than the room the rep decided and
    // cannot restate its purpose as campus.
    const answers = answer({ purpose: "show-many", occupancy: "medium", "far-end": "yes", partition: "no", reach: "yes" });
    const decided = resolveRoomBrief(answers);
    expect(decided.archetype).toBe("control-room");
    const handoff = roomBriefDiscoveryAnswers(decided, answers);
    expect(handoff.opportunity).toBe("av-over-ip");
    expect(decisionForCapturedRoom(handoff)?.archetype).toBe("control-room");
  });

  it("keeps the purpose the rep gave when the application is only its bucket", () => {
    // The handoff wrote meeting-room for a divided room the rep asked to teach
    // in. The bucket could also be called a presentation room, but the rep's own
    // answer is the narrower fact and has to survive the round trip.
    const answers = answer({ purpose: "teach", occupancy: "medium", "far-end": "yes", partition: "yes" });
    const decided = resolveRoomBrief(answers);
    expect(decided.archetype).toBe("divisible-boardroom");
    const handoff = roomBriefDiscoveryAnswers(decided, answers);
    expect(handoff.opportunity).toBe("meeting-room");
    expect(roomBriefAnswersFromDiscovery(handoff).purpose).toBe("teach");
    expect(decisionForCapturedRoom(handoff)?.archetype).toBe("divisible-boardroom");
  });

  it("rebuilds the purpose when a stored brief carried none, for every room type", () => {
    // A brief written before the purpose travelled carries only the bucket. The
    // room stays decidable, which needs every application the writer can emit to
    // name a purpose.
    for (const archetype of roomArchetypes()) {
      const answers = pathTo(archetype.id);
      const handoff = { ...roomBriefDiscoveryAnswers(resolveRoomBrief(answers), answers) };
      delete handoff[ROOM_BRIEF_HANDOFF_KEYS.purpose];
      expect(roomBriefAnswersFromDiscovery(handoff).purpose, archetype.id).toBeTruthy();
    }
  });

  it("keeps the key spelling the writer and its readers share", () => {
    // These literals are the wire format a stored brief is read back by, so
    // changing one is a migration rather than an edit.
    expect(ROOM_BRIEF_HANDOFF_KEYS).toEqual({
      archetype: "room-brief-archetype",
      purpose: "room-brief-purpose",
      occupancy: "room-brief-occupancy",
      "far-end": "room-brief-far-end",
      "stream-source": "room-brief-stream-source",
      "stream-destination": "room-brief-stream-destination",
      partition: "room-brief-partition",
      screens: "room-brief-screens",
      audience: "room-brief-audience",
      record: "room-brief-record",
      reach: "room-brief-reach",
      dwell: "room-brief-dwell",
      operated: "room-brief-operated",
    });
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

  it("writes one note, so the two depths cannot record the room differently", () => {
    const decision = resolveRoomBrief(answer({ purpose: "present", occupancy: "squad", "far-end": "sometimes", screens: "same" }));
    expect(roomBriefNote(decision)).toBe(`${decision.roomType}: ${decision.summary}`);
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
