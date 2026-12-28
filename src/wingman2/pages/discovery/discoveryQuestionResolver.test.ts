import { describe, expect, it } from "vitest";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import { getExpertSurveySections } from "./expertDiscoverySurvey";
import { presentDiscoveryOptions } from "./discoveryOptionPresentation";
import { buildDiscoveryRoomProfile, resolveCapturePresentationQuestions, resolveDiscovery, resolveDiscoveryQuestions, resolveShortCapture } from "./discoveryQuestionResolver";
import { operationalQuestion, updateOperationalAnswer } from "./operationalDiscovery";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";

const values = (questions: DiscoveryQuestion[], id: string) =>
  questions.find(question => question.id === id)?.options.map(option => option.value) ?? [];

const ids = (questions: DiscoveryQuestion[]) => questions.map(question => question.id);

const huddleAnswers: DiscoveryAnswers = {
  opportunity: "meeting-room",
  market: "corporate",
  environment: "huddle",
  scale: "single-small-room",
  control: ["simple-auto"],
  audio: ["room-audio"],
  "uc-purpose": ["no-uc"],
};

const divisibleAnswers: DiscoveryAnswers = {
  opportunity: "meeting-room",
  market: "corporate",
  environment: "divisible",
  scale: "single-room",
  "physical-space-count": "2",
  "physical-space-features": ["Divisible room"],
  control: ["touch-panel"],
  audio: ["room-audio"],
  "uc-purpose": ["video-conferencing"],
  "uc-platform": ["microsoft-teams-room"],
  "uc-camera": ["fixed-usb-camera"],
};

const sportsBarAnswers: DiscoveryAnswers = {
  opportunity: "hospitality",
  market: "hospitality",
  environment: "sports",
  scale: "single-venue-area",
  "physical-space-features": ["Outdoor area"],
  "source-device-workflows": ["broadcast-tv-feeds"],
  audio: ["room-audio"],
  control: ["touch-panel"],
  "uc-purpose": ["no-uc"],
};

const lectureAnswers: DiscoveryAnswers = {
  opportunity: "classroom",
  market: "education",
  environment: "lecture",
  scale: "single-large-room",
  "room-occupancy": "120",
  audio: ["room-audio"],
  control: ["touch-panel"],
  "uc-purpose": ["no-uc"],
};

const cinemaAnswers: DiscoveryAnswers = {
  opportunity: "hospitality",
  market: "hospitality",
  environment: "cinema",
  scale: "single-room",
  "source-device-workflows": ["signage-media-players"],
  audio: ["room-audio"],
  "uc-purpose": ["no-uc"],
};

const classroomAnswers: DiscoveryAnswers = {
  opportunity: "classroom",
  market: "education",
  environment: "classroom",
  "source-device-workflows": ["user-laptops"],
  "byod-connection-points": ["byod-hdmi-input"],
  "uc-purpose": ["no-uc"],
};

const roomFixtures = [
  { name: "corporate huddle room", answers: huddleAnswers, guide: getDiscoveryRoomGuide("corporate", "huddle")! },
  { name: "corporate divisible room", answers: divisibleAnswers, guide: getDiscoveryRoomGuide("corporate", "divisible")! },
  { name: "hospitality sports bar", answers: sportsBarAnswers, guide: getDiscoveryRoomGuide("hospitality", "sports")! },
  { name: "education lecture theatre", answers: lectureAnswers, guide: getDiscoveryRoomGuide("education", "lecture")! },
  { name: "hospitality cinema", answers: cinemaAnswers, guide: getDiscoveryRoomGuide("hospitality", "cinema")! },
  { name: "education classroom", answers: classroomAnswers, guide: getDiscoveryRoomGuide("education", "classroom")! },
];

describe("shared Discovery question resolver", () => {
  it("derives one room profile from room context, site facts and recorded needs", () => {
    const huddle = buildDiscoveryRoomProfile(huddleAnswers);
    expect(huddle).toMatchObject({
      application: "meeting-room",
      market: "corporate",
      environment: "huddle",
      namedRoom: true,
      coverage: "single-small-room",
      coverageSource: "answer",
      site: {
        multipleSpaces: false,
        divisibleRoom: false,
        combinableSpaces: false,
        outdoorArea: false,
        lightingControlRelevant: false,
        tieredAudience: false,
        cinemaSpace: false,
        performanceSpace: false,
      },
      needs: {
        call: false,
        cameras: false,
        audio: true,
        controlActions: true,
        networkPath: false,
      },
    });

    const divisible = buildDiscoveryRoomProfile(divisibleAnswers);
    expect(divisible.site).toMatchObject({
      spaces: 2,
      multipleSpaces: true,
      divisibleRoom: true,
      combinableSpaces: true,
      lightingControlRelevant: true,
    });
    expect(divisible.needs).toMatchObject({ networkPath: true, cameras: true, call: true });

    const sportsBar = buildDiscoveryRoomProfile(sportsBarAnswers);
    expect(sportsBar).toMatchObject({ application: "hospitality", namedRoom: true });
    expect(sportsBar.site).toMatchObject({ outdoorArea: true, divisibleRoom: false, combinableSpaces: false });
    expect(sportsBar.needs).toMatchObject({ networkPath: true, audio: true, controlActions: true });

    const lecture = buildDiscoveryRoomProfile(lectureAnswers);
    expect(lecture.site).toMatchObject({ tieredAudience: true, outdoorArea: false, cinemaSpace: false });
    expect(lecture.coverage).toBe("single-large-room");

    const cinema = buildDiscoveryRoomProfile(cinemaAnswers);
    expect(cinema.site).toMatchObject({ cinemaSpace: true, performanceSpace: false });
    expect(cinema.needs.audio).toBe(true);

    expect(buildDiscoveryRoomProfile({ opportunity: "not-sure" })).toMatchObject({
      namedRoom: false,
      coverageSource: "none",
      needs: { networkPath: false },
    });
  });

  it("uses environment starting coverage in the room profile when no scale is recorded", () => {
    const freshHuddle = buildDiscoveryRoomProfile({ opportunity: "meeting-room", market: "corporate", environment: "huddle" });
    expect(freshHuddle.coverage).toBe("single-small-room");
    expect(freshHuddle.coverageSource).toBe("environment");
    expect(freshHuddle.needs.networkPath).toBe(false);
    expect(ids(resolveDiscoveryQuestions(freshHuddle, { opportunity: "meeting-room", market: "corporate", environment: "huddle" })))
      .not.toContain("network-path");
  });

  it.each(roomFixtures)("returns one applicable set and one option order for $name in every view", ({ answers, guide }) => {
    const application = String(answers.opportunity ?? "");
    const resolved = resolveDiscovery(answers, { application, roomGuide: guide });
    const resolvedIds = ids(resolved.questions);
    expect(resolvedIds).not.toContain("source-connection");

    for (const question of resolved.questions) {
      const expected = question.options.map(option => option.value);
      expect(operationalQuestion(question).options.map(option => option.value), `${question.id} operational order`).toEqual(expected);
      const presentation = presentDiscoveryOptions(question, resolved.profile, answers, guide);
      const shown = [...presentation.primary, ...presentation.disclosures.flatMap(group => group.options)]
        .map(option => option.value);
      // The USB-C charging detail stays hidden until a USB-C laptop connection is chosen.
      const presentationExpected = question.id === "byod-connection-points"
        ? expected.filter(value => value !== "byod-usbc-power") : expected;
      expect(new Set(shown), `${question.id} presented options`).toEqual(new Set(presentationExpected));
      expect(shown.length, `${question.id} presented option count`).toBe(presentationExpected.length);
    }

    const filed = getExpertSurveySections(resolved.questions).flatMap(section => section.rows.map(question => question.id));
    expect(new Set(filed)).toEqual(new Set(resolvedIds.filter(id => !["opportunity", "scale"].includes(id))));

    const short = resolveShortCapture(resolved.questions, resolved.profile, answers, {});
    const shortById = new Map(short.questions.map(question => [question.id, question]));
    const shortHiddenIds = new Set(["opportunity", "scale", "sources", "primary-display", "repeater-displays", "displays", "avoip-profile"]);
    expect(resolvedIds.filter(id => !shortById.has(id)).every(id => shortHiddenIds.has(id))).toBe(true);
    for (const [id, shortQuestion] of shortById) {
      expect(shortQuestion.options.map(option => option.value), `${id} short-capture options`).toEqual(values(resolved.questions, id));
    }
  });

  it("hides the legacy source-profile question while keeping its saved answer", () => {
    const answers: DiscoveryAnswers = {
      ...huddleAnswers,
      "source-connection": ["fixed-hdmi-sources"],
    };
    const resolved = resolveDiscovery(answers, { application: "meeting-room" });
    expect(ids(resolved.questions)).not.toContain("source-connection");
    const short = resolveShortCapture(resolved.questions, resolved.profile, answers, {});
    expect(ids(short.questions)).not.toContain("source-connection");
    const expert = getExpertSurveySections(resolved.questions).flatMap(section => section.rows.map(question => question.id));
    expect(expert).not.toContain("source-connection");

    const control = resolved.questions.find(question => question.id === "control")!;
    const updated = updateOperationalAnswer(answers, control, "touch-panel");
    expect(updated.control).toEqual(["simple-auto", "touch-panel"]);
    expect(updated["source-connection"]).toEqual(["fixed-hdmi-sources"]);
  });

  it("removes control, audio and acoustic choices that do not fit a small local room", () => {
    const resolved = resolveDiscovery(huddleAnswers, { roomGuide: getDiscoveryRoomGuide("corporate", "huddle") });
    const questions = resolved.questions;

    expect(values(questions, "control-operation")).toEqual(expect.arrayContaining([
      "control-start-stop", "control-source-display", "control-volume-mute", "unknown-control-operation",
    ]));
    expect(values(questions, "control-operation")).not.toEqual(expect.arrayContaining([
      "control-lighting", "control-camera-presets", "control-room-modes",
    ]));
    expect(values(questions, "audio-zones")).toContain("one-audio-zone");
    expect(values(questions, "audio-zones")).not.toContain("combinable-audio-zones");
    expect(values(questions, "room-acoustics")).not.toEqual(expect.arrayContaining(["deep-tiered-room", "outdoor-exposed"]));
    expect(values(questions, "audio-programme")).not.toEqual(expect.arrayContaining(["surround-cinema", "live-performance"]));
    expect(ids(questions)).not.toContain("network-path");
  });

  it("opens divisible-room and camera choices when the room profile calls for them", () => {
    const questions = resolveDiscovery(divisibleAnswers, {
      roomGuide: getDiscoveryRoomGuide("corporate", "divisible"),
    }).questions;

    expect(ids(questions)).toEqual(expect.arrayContaining(["network-path", "control-operation", "audio-zones"]));
    expect(values(questions, "control-operation")).toEqual(expect.arrayContaining([
      "control-room-modes", "control-camera-presets", "control-lighting", "unknown-control-operation",
    ]));
    expect(values(questions, "audio-zones")[0]).toBe("combinable-audio-zones");
  });

  it("uses divisible, outdoor, multiple-space and existing-AV site facts to open questions and filter options", () => {
    const base: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "meeting", scale: "single-room",
    };
    const baseQuestions = resolveDiscovery(base, { application: "meeting-room" }).questions;
    expect(ids(baseQuestions)).not.toEqual(expect.arrayContaining([
      "control-operation", "audio-zones", "audio-programme", "room-acoustics", "network-path",
    ]));

    const overflow = resolveDiscovery({
      ...base, "physical-space-features": ["Overflow space"],
    }, { application: "meeting-room" });
    expect(overflow.profile.site).toMatchObject({ multipleSpaces: true, combinableSpaces: true });
    expect(ids(overflow.questions)).toEqual(expect.arrayContaining([
      "control-operation", "audio-zones", "room-acoustics", "network-path",
    ]));
    expect(values(overflow.questions, "control-operation")).toContain("control-room-modes");
    expect(values(overflow.questions, "audio-zones")).toContain("combinable-audio-zones");

    const divisible = resolveDiscovery({ ...base, "physical-space-features": ["Divisible room"] }, { application: "meeting-room" });
    expect(ids(divisible.questions)).toEqual(expect.arrayContaining([
      "control-operation", "audio-zones", "room-acoustics", "network-path",
    ]));
    expect(values(divisible.questions, "control-operation")).toContain("control-room-modes");
    expect(values(divisible.questions, "control-operation")).toContain("control-lighting");
    expect(values(divisible.questions, "audio-zones")).toContain("combinable-audio-zones");
    expect(values(divisible.questions, "control-operation")).not.toContain("control-existing-av");

    const outdoor = resolveDiscovery({ ...base, "physical-space-features": ["Outdoor area"] }, { application: "meeting-room" });
    expect(ids(outdoor.questions)).toEqual(expect.arrayContaining([
      "control-operation", "audio-zones", "audio-programme", "room-acoustics",
    ]));
    expect(values(outdoor.questions, "room-acoustics")).toContain("outdoor-exposed");
    expect(values(outdoor.questions, "control-operation")).toContain("control-lighting");
    expect(values(outdoor.questions, "control-operation")).not.toContain("control-room-modes");
    expect(values(outdoor.questions, "audio-zones")).not.toContain("combinable-audio-zones");

    const multiple = resolveDiscovery({
      ...base, scale: "multi-room", "physical-space-count": "3", "physical-space-features": ["Multiple rooms or zones"],
    }, { application: "meeting-room" });
    expect(multiple.profile.site).toMatchObject({ multipleSpaces: true, spaces: 3 });
    expect(ids(multiple.questions)).toEqual(expect.arrayContaining([
      "control-operation", "audio-zones", "room-acoustics", "network-path",
    ]));
    expect(values(multiple.questions, "control-operation")).toContain("control-room-modes");
    expect(values(multiple.questions, "audio-zones")).toContain("combinable-audio-zones");

    const existing = resolveDiscovery({
      ...base, "site-existing-av-audio": "Keep the existing wall screen and speakers",
    }, { application: "meeting-room" });
    expect(existing.profile.site).toMatchObject({
      existingAv: true, existingAvAudio: true, existingAvKnownNone: false,
    });
    expect(ids(existing.questions)).toEqual(expect.arrayContaining([
      "control-operation", "network-path", "audio-zones", "audio-programme", "room-acoustics",
    ]));
    expect(values(existing.questions, "control-operation")).toContain("control-existing-av");
    expect(values(existing.questions, "source-device-workflows")).toContain("customer-existing-source");

    const existingScreenOnly = resolveDiscovery({
      ...base, "site-existing-av-audio": "Keep the existing wall display",
    }, { application: "meeting-room" });
    expect(existingScreenOnly.profile.site).toMatchObject({
      existingAv: true, existingAvAudio: false, existingAvKnownNone: false,
    });
    expect(ids(existingScreenOnly.questions)).toEqual(expect.arrayContaining([
      "control-operation", "network-path",
    ]));
    expect(values(existingScreenOnly.questions, "control-operation")).toContain("control-existing-av");
    expect(ids(existingScreenOnly.questions)).not.toEqual(expect.arrayContaining([
      "audio-zones", "audio-programme", "room-acoustics",
    ]));

    const noExisting = resolveDiscovery({
      ...base, "site-existing-av-audio": "No existing AV to keep",
      control: ["touch-panel"], audio: ["room-audio"], "uc-purpose": ["microphones-only"],
    }, { application: "meeting-room" });
    expect(noExisting.profile.site).toMatchObject({ existingAv: false, existingAvKnownNone: true });
    expect(ids(noExisting.questions)).toContain("control-operation");
    expect(values(noExisting.questions, "control-operation")).not.toContain("control-existing-av");
    expect(values(noExisting.questions, "source-device-workflows")).not.toContain("customer-existing-source");
    expect(values(noExisting.questions, "uc-microphones")).not.toContain("existing-microphone-system");

    for (const wording of [
      "No existing speakers", "No existing AV equipment, all new", "None known",
      "There is no existing AV to keep.", "The room has no AV to keep.", "There is no equipment to keep.",
    ]) {
      const profile = buildDiscoveryRoomProfile({ ...base, "site-existing-av-audio": wording }).site;
      expect(profile, wording).toMatchObject({ existingAv: false, existingAvKnownNone: true });
    }

    for (const wording of ["To confirm during the site survey.", "By others."]) {
      const neutral = resolveDiscovery({
        ...base, "site-existing-av-audio": wording,
        control: ["touch-panel"], audio: ["room-audio"], "uc-purpose": ["microphones-only"],
      }, { application: "meeting-room" });
      expect(neutral.profile.site, wording).toMatchObject({
        existingAv: false, existingAvAudio: false, existingAvKnownNone: false,
      });
      expect(ids(neutral.questions), wording).not.toContain("network-path");
      expect(ids(neutral.questions), wording).toContain("control-operation");
      expect(values(neutral.questions, "control-operation"), wording).not.toContain("control-existing-av");
      expect(values(neutral.questions, "source-device-workflows"), wording).toContain("customer-existing-source");
      expect(values(neutral.questions, "uc-microphones"), wording).toContain("existing-microphone-system");
    }
  });

  it("keeps room-mode control tied to combinable spaces rather than several screens alone", () => {
    const base: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "meeting", scale: "single-room",
      "display-behaviour": ["independent-routing-per-display"], control: ["touch-panel"], audio: ["room-audio"],
    };
    const multiScreen = resolveDiscovery(base, { application: "meeting-room" });
    expect(multiScreen.profile.needs.multipleScreens).toBe(true);
    expect(ids(multiScreen.questions)).toContain("control-operation");
    expect(values(multiScreen.questions, "control-operation")).not.toContain("control-room-modes");

    const withSpaces = resolveDiscovery({
      ...base, "physical-space-features": ["Multiple rooms or zones"],
    }, { application: "meeting-room" });
    expect(values(withSpaces.questions, "control-operation")).toContain("control-room-modes");
    expect(values(withSpaces.questions, "audio-zones")).toContain("combinable-audio-zones");
  });

  it("keeps control actions closed when the room explicitly needs no user control", () => {
    const base: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "meeting", scale: "single-room",
      control: ["no-user-control"], "physical-space-features": ["Outdoor area"],
    };
    expect(ids(resolveDiscovery(base, { application: "meeting-room" }).questions)).not.toContain("control-operation");
  });

  it("matches acoustic options to the venue and site features", () => {
    const sportsBar = resolveDiscovery(sportsBarAnswers, {
      roomGuide: getDiscoveryRoomGuide("hospitality", "sports"),
    }).questions;
    expect(values(sportsBar, "room-acoustics")).toContain("outdoor-exposed");
    expect(values(sportsBar, "room-acoustics")).not.toContain("deep-tiered-room");
    expect(values(sportsBar, "audio-programme")).not.toEqual(expect.arrayContaining(["surround-cinema", "live-performance"]));
    expect(values(sportsBar, "audio-zones")).not.toContain("combinable-audio-zones");
    expect(values(sportsBar, "network-path")).toContain("no-network-distribution");

    const lecture = resolveDiscovery(lectureAnswers, {
      roomGuide: getDiscoveryRoomGuide("education", "lecture"),
    }).questions;
    expect(values(lecture, "room-acoustics")).toContain("deep-tiered-room");
    expect(values(lecture, "room-acoustics")).not.toContain("outdoor-exposed");
    expect(values(lecture, "audio-programme")).not.toContain("surround-cinema");

    const cinema = resolveDiscovery(cinemaAnswers, {
      roomGuide: getDiscoveryRoomGuide("hospitality", "cinema"),
    }).questions;
    expect(values(cinema, "audio-programme")).toContain("surround-cinema");
    expect(values(cinema, "audio-programme")).not.toContain("live-performance");
    expect(ids(cinema)).not.toContain("network-path");
  });

  it("hides remote support when the room has no control or network requirement, unless an answer is already recorded", () => {
    const localRoom: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "huddle", scale: "single-small-room",
      audio: ["display-audio"], "uc-purpose": ["no-uc"], control: ["no-user-control"],
    };
    expect(ids(resolveDiscoveryQuestions(buildDiscoveryRoomProfile(localRoom), localRoom))).not.toContain("remote-management");

    const withoutControl: DiscoveryAnswers = {
      opportunity: "meeting-room", market: "corporate", environment: "huddle", scale: "single-small-room",
    };
    expect(ids(resolveDiscoveryQuestions(buildDiscoveryRoomProfile(withoutControl), withoutControl))).not.toContain("remote-management");
    expect(ids(resolveDiscoveryQuestions(buildDiscoveryRoomProfile(huddleAnswers), huddleAnswers))).toContain("remote-management");

    const savedSupport = { ...withoutControl, "remote-management": ["no-remote-management"] };
    expect(ids(resolveDiscoveryQuestions(buildDiscoveryRoomProfile(savedSupport), savedSupport))).toContain("remote-management");
  });

  it("keeps every recorded option available so a room change never strands an earlier answer", () => {
    const saved: DiscoveryAnswers = {
      ...huddleAnswers,
      "control-operation": ["control-lighting", "control-start-stop"],
      "audio-zones": "combinable-audio-zones",
      "room-acoustics": ["outdoor-exposed", "unknown-room-acoustics"],
      "audio-programme": ["surround-cinema"],
      "network-path": "dedicated-av-lan",
    };
    const questions = resolveDiscoveryQuestions(buildDiscoveryRoomProfile(saved), saved);

    expect(ids(questions)).toContain("network-path");
    expect(values(questions, "control-operation")).toEqual(expect.arrayContaining(["control-lighting", "control-start-stop"]));
    expect(values(questions, "audio-zones")).toContain("combinable-audio-zones");
    expect(values(questions, "room-acoustics")).toContain("outdoor-exposed");
    expect(values(questions, "audio-programme")).toContain("surround-cinema");
  });

  it("keeps the short-walk set as a presentation over the same resolved questions", () => {
    const guide = getDiscoveryRoomGuide("corporate", "divisible")!;
    const resolved = resolveDiscovery(divisibleAnswers, { application: "meeting-room", roomGuide: guide });
    const short = resolveShortCapture(resolved.questions, resolved.profile, divisibleAnswers, {});
    expect(ids(short.questions)).toEqual(ids(resolved.questions).filter(id => id !== "opportunity"));
    expect(ids(short.questions)).toContain("network-path");

    const inferredAnswers: DiscoveryAnswers = {
      ...huddleAnswers, scale: "single-small-room", "environment-inferred-scale": "single-small-room",
    };
    const inferred = resolveDiscovery(inferredAnswers, { application: "meeting-room" });
    const inferredShort = resolveShortCapture(inferred.questions, inferred.profile, inferredAnswers, {});
    expect(ids(inferredShort.questions)).not.toContain("scale");
    expect(ids(inferred.questions)).toContain("scale");
    expect(ids(inferredShort.questions)).not.toContain("opportunity");
    const resolvedIds = ids(inferred.questions);
    expect(inferredShort.questions.every(question => resolvedIds.includes(question.id))).toBe(true);
    const inferredEdit = resolveShortCapture(inferred.questions, inferred.profile, inferredAnswers, { editScale: true });
    expect(ids(inferredEdit.questions)).toContain("scale");

    expect(ids(resolveCapturePresentationQuestions(inferred.questions, inferredAnswers))).not.toContain("scale");
    expect(ids(resolveCapturePresentationQuestions(inferred.questions, inferredAnswers, { showInferredScale: true }))).toContain("scale");
    expect(ids(resolveCapturePresentationQuestions(inferred.questions, huddleAnswers))).toContain("scale");

    const sportsResolved = resolveDiscovery(sportsBarAnswers, {
      application: "hospitality", roomGuide: getDiscoveryRoomGuide("hospitality", "sports")!,
    });
    const sportsShort = resolveShortCapture(sportsResolved.questions, sportsResolved.profile, sportsBarAnswers, {});
    expect(ids(sportsResolved.questions)).toContain("primary-display");
    expect(ids(sportsShort.questions)).not.toEqual(expect.arrayContaining(["primary-display", "repeater-displays"]));
    expect(ids(sportsShort.questions)).toContain("displays");

    const inferredAvoip: DiscoveryAnswers = {
      opportunity: "av-over-ip", market: "energy", environment: "control", scale: "single-large-room",
      "environment-inferred-opportunity": "av-over-ip",
    };
    const avoipResolved = resolveDiscovery(inferredAvoip, { application: "av-over-ip" });
    const avoipShort = resolveShortCapture(avoipResolved.questions, avoipResolved.profile, inferredAvoip, {});
    expect(ids(avoipResolved.questions)).toContain("avoip-profile");
    expect(ids(avoipShort.questions)).not.toContain("avoip-profile");
  });

  it("applies the shared room-guide typical option order for both views", () => {
    const classroom = resolveDiscovery(classroomAnswers, {
      application: "classroom", roomGuide: getDiscoveryRoomGuide("education", "classroom"),
    }).questions;
    expect(values(classroom, "source-device-workflows").slice(0, 3))
      .toEqual(["room-pc-uc-source", "user-laptops", "teaching-visualisers"]);
    expect(classroom.find(question => question.id === "source-device-workflows")?.options[0]?.value).toBe("room-pc-uc-source");

    const cinema = resolveDiscovery(cinemaAnswers, {
      application: "hospitality", roomGuide: getDiscoveryRoomGuide("hospitality", "cinema"),
    }).questions;
    expect(values(cinema, "signal-standard").slice(0, 3)).toEqual([
      "4k60-hdr-hdcp", "4k60-standard", "1080p-standard-hdmi",
    ]);
  });
});
