import { describe, expect, it } from "vitest";
import { normaliseProjectTopology } from "../../lib/projectTopology";
import { DISCOVERY_MARKETS } from "./discoveryMarketContext";
import { compileDiscoveryBrief } from "./discoveryBriefBuilder";
import { buildDiscoveryRoomProfile, discoverySiteFactOptionFits, resolveDiscovery } from "./discoveryQuestionResolver";
import { discoveryAnswerChanges } from "./DiscoveryAnswerReview";
import {
  DISCOVERY_SITE_BY_OTHERS,
  DISCOVERY_SITE_FIELDS,
  DISCOVERY_SITE_UNKNOWN,
  discoverySiteSurveyApplicability,
  hasDiscoverySiteDetails,
  reconcileDiscoverySiteSurveyStatus,
  setDiscoverySiteSurveyStatus,
  updateDiscoverySiteDetails,
  updateDiscoverySiteFieldAnswer,
} from "./discoverySiteSurveyRules";
import type { DiscoveryAnswers } from "./discoveryTypes";

function notApplicableIds(answers: DiscoveryAnswers): string[] {
  return discoverySiteSurveyApplicability(answers).fields
    .filter(item => !item.applies)
    .map(item => item.field.id);
}

function compile(answers: DiscoveryAnswers) {
  const application = String(answers.opportunity ?? "");
  const { questions } = resolveDiscovery(answers, { application });
  return compileDiscoveryBrief({
    answers, topology: normaliseProjectTopology({}), notes: {},
    discoveryQuestions: questions, modeQuestions: questions,
    basicQuestionIds: new Set(), progressiveMode: "expert", expertSurvey: true,
    selectedApplication: application, capturedSummary: [], opportunityDescription: "",
    clientName: "", contactName: "", siteName: "", budgetLevel: "", timeline: "",
    completionPercent: 50, confirmedSteps: {}, confidenceByStep: {}, confidenceScoresByStep: {},
    decisionIntegrity: { canProceedToRecommendation: true, issues: [] },
  });
}

describe("shared site survey rules", () => {
  it("keeps the full survey for a room with no named type", () => {
    const applicability = discoverySiteSurveyApplicability({});
    expect(applicability.knownRoomType).toBe(false);
    expect(applicability.fields).toHaveLength(DISCOVERY_SITE_FIELDS.length);
    expect(applicability.fields.every(item => item.applies)).toBe(true);
  });

  it("classifies every environment as simple or complex from the shared room-type fact", () => {
    const simpleEnvironments = new Set([
      "corporate/huddle", "corporate/meeting", "corporate/training",
      "education/classroom", "emergency/station", "energy/engineering", "energy/training",
      "manufacturing/quality", "transport/training", "residential/living", "residential/home-office",
    ]);
    for (const market of DISCOVERY_MARKETS) {
      for (const environment of market.environments) {
        const key = `${market.id}/${environment.id}`;
        if (key === "other/other") {
          expect(environment.complexRoomType).toBe(false);
          continue;
        }
        const expectedComplex = !simpleEnvironments.has(key);
        expect(environment.complexRoomType, key).toBe(expectedComplex);
        const fields = discoverySiteSurveyApplicability({ market: market.id, environment: environment.id }).fields;
        for (const field of ["site-design-coordination", "site-overall-construction", "site-electrical-capacity"]) {
          expect(fields.find(item => item.field.id === field)?.applies, `${key} ${field}`).toBe(expectedComplex);
        }
      }
    }
  });

  it("keeps the full survey for a custom or other room type", () => {
    for (const environment of ["custom-room", "other"]) {
      const applicability = discoverySiteSurveyApplicability({
        market: "corporate", environment, opportunity: "meeting-room", scale: "single-small-room",
      });
      expect(applicability.knownRoomType).toBe(false);
      expect(applicability.fields.every(item => item.applies)).toBe(true);
    }
  });

  it("marks complex, acoustic and visual fields not applicable for a huddle room", () => {
    const answers: DiscoveryAnswers = { market: "corporate", environment: "huddle", opportunity: "meeting-room" };
    const applicability = discoverySiteSurveyApplicability(answers);
    expect(applicability.roomTypeLabel).toBe("Huddle room or small meeting room");
    expect(notApplicableIds(answers)).toEqual([
      "site-design-coordination",
      "site-overall-construction",
      "site-floor-type",
      "site-ceiling-construction",
      "site-electrical-capacity",
    ]);
    expect(applicability.fields.find(item => item.field.id === "site-existing-av-audio")).toMatchObject({ applies: true });
    expect(applicability.fields.find(item => item.field.id === "site-acoustic-noise")).toMatchObject({ applies: true });
    expect(applicability.fields.find(item => item.field.id === "site-lighting-daylight")).toMatchObject({ applies: true });
    expect(applicability.fields.find(item => item.field.id === "site-design-coordination")?.reason).toMatch(/single-room/i);
  });

  it("uses room-type scope so fresh rooms do not hide relevant fields", () => {
    const classroom: DiscoveryAnswers = { market: "education", environment: "classroom", opportunity: "classroom" };
    expect(notApplicableIds(classroom)).toEqual([
      "site-design-coordination", "site-overall-construction", "site-electrical-capacity",
    ]);
    for (const field of ["site-acoustic-noise", "site-lighting-daylight", "site-view-obstructions", "site-floor-type"]) {
      expect(notApplicableIds(classroom)).not.toContain(field);
    }

    const podcast: DiscoveryAnswers = { market: "broadcast", environment: "podcast", opportunity: "av-over-ip" };
    for (const field of ["site-acoustic-noise", "site-lighting-daylight", "site-view-obstructions"]) {
      expect(notApplicableIds(podcast)).not.toContain(field);
    }

    for (const fresh of [
      { market: "hospitality", environment: "sports", opportunity: "hospitality" },
      { market: "retail", environment: "experience", opportunity: "video-wall" },
      { market: "healthcare", environment: "imaging", opportunity: "meeting-room" },
      { market: "residential", environment: "living", opportunity: "meeting-room" },
    ]) {
      const ids = notApplicableIds(fresh);
      expect(ids).not.toContain("site-lighting-daylight");
      expect(ids).not.toContain("site-view-obstructions");
      expect(ids).not.toContain("site-acoustic-noise");
    }
    for (const complex of [
      { market: "hospitality", environment: "sports", opportunity: "hospitality" },
      { market: "retail", environment: "experience", opportunity: "video-wall" },
    ]) {
      expect(notApplicableIds(complex)).not.toContain("site-design-coordination");
      expect(notApplicableIds(complex)).not.toContain("site-overall-construction");
      expect(notApplicableIds(complex)).not.toContain("site-electrical-capacity");
    }
  });

  it("keeps complexity fields for a divisible room and handles audio scope without answer churn", () => {
    const divisible: DiscoveryAnswers = {
      market: "corporate", environment: "divisible", opportunity: "meeting-room",
      "physical-space-features": ["Divisible room"],
    };
    expect(notApplicableIds(divisible)).not.toContain("site-design-coordination");
    expect(notApplicableIds(divisible)).not.toContain("site-overall-construction");
    expect(notApplicableIds(divisible)).not.toContain("site-acoustic-noise");

    const audioByOthers: DiscoveryAnswers = {
      market: "education", environment: "classroom", opportunity: "classroom",
      audio: "audio-by-others",
    };
    const acoustic = discoverySiteSurveyApplicability(audioByOthers).fields
      .find(item => item.field.id === "site-acoustic-noise");
    expect(acoustic).toMatchObject({ applies: false, reason: "Audio is provided by others." });
    expect(notApplicableIds(audioByOthers)).not.toContain("site-lighting-daylight");

    const noAudio: DiscoveryAnswers = {
      market: "education", environment: "classroom", opportunity: "classroom",
      audio: "no-room-audio",
    };
    expect(notApplicableIds(noAudio)).toContain("site-acoustic-noise");
  });

  it("uses one set of status rules for fields, spaces, dimensions and explicit visit choices", () => {
    let answers: DiscoveryAnswers = {};
    answers = updateDiscoverySiteDetails(answers, previous => ({ ...previous, "room-length": "8" }));
    expect(answers["site-survey"]).toBe("site-details-recorded");
    expect(hasDiscoverySiteDetails(answers)).toBe(true);

    answers = { ...answers, "site-wall-construction": DISCOVERY_SITE_UNKNOWN, "site-floor-type": DISCOVERY_SITE_BY_OTHERS };
    answers = updateDiscoverySiteDetails(answers, previous => ({ ...previous, "site-wall-construction": "" }));
    expect(answers["site-survey"]).toBe("site-details-recorded");

    answers = setDiscoverySiteSurveyStatus(answers, "site-visit-needed");
    answers = updateDiscoverySiteDetails(answers, previous => ({ ...previous, "room-width": "6" }));
    expect(answers["site-survey"]).toBe("site-visit-needed");

    answers = setDiscoverySiteSurveyStatus(answers, "site-visit-by-others");
    answers = updateDiscoverySiteDetails(answers, previous => ({ ...previous, "site-acoustic-noise": "Quiet room." }));
    expect(answers["site-survey"]).toBe("site-visit-by-others");

    expect(setDiscoverySiteSurveyStatus({}, "site-details-recorded")).toEqual({});
    expect(reconcileDiscoverySiteSurveyStatus({ "site-survey": "site-details-recorded" })).toEqual({});
    const marks: DiscoveryAnswers = {
      "site-wall-construction": DISCOVERY_SITE_UNKNOWN,
      "site-floor-type": DISCOVERY_SITE_BY_OTHERS,
    };
    expect(hasDiscoverySiteDetails(marks)).toBe(false);
    expect(updateDiscoverySiteDetails(marks, previous => ({ ...previous, "room-length": "4" }))["site-survey"])
      .toBe("site-details-recorded");
    const inferred: DiscoveryAnswers = {
      "room-occupancy": "100",
      "environment-inferred-room-occupancy": "100",
    };
    expect(hasDiscoverySiteDetails(inferred)).toBe(false);
    expect(hasDiscoverySiteDetails({ "room-occupancy": "100" })).toBe(true);
    expect(updateDiscoverySiteDetails(inferred, previous => ({ ...previous, "physical-space-count": "1" }))["site-survey"])
      .toBe("site-details-recorded");

    const divisibleRecord: DiscoveryAnswers = updateDiscoverySiteDetails(
      { market: "corporate", environment: "divisible", opportunity: "meeting-room" },
      previous => ({ ...previous, "site-design-coordination": "Facilities lead confirmed." }),
    );
    expect(divisibleRecord["site-survey"]).toBe("site-details-recorded");
    const changedToHuddle: DiscoveryAnswers = reconcileDiscoverySiteSurveyStatus({
      ...divisibleRecord, market: "corporate", environment: "huddle", scale: "single-small-room",
    });
    expect(changedToHuddle["site-survey"]).toBeUndefined();
    expect(changedToHuddle["site-design-coordination"]).toBe("Facilities lead confirmed.");
    const visitPreserved = reconcileDiscoverySiteSurveyStatus({
      ...divisibleRecord, "site-survey": "site-visit-needed", environment: "huddle", scale: "single-small-room",
    });
    expect(visitPreserved["site-survey"]).toBe("site-visit-needed");
  });

  it("reconciles site-fact edits against filtered answers and names them for review", () => {
    const before: DiscoveryAnswers = {
      market: "corporate", environment: "meeting", opportunity: "meeting-room", scale: "single-room",
      "site-existing-av-audio": "Keep the existing screen and speakers",
      "source-device-workflows": ["customer-existing-source"],
      control: ["touch-panel"], "control-operation": ["control-existing-av"],
      audio: ["room-audio"], "uc-purpose": ["microphones-only"],
      "uc-microphones": ["existing-microphone-system"],
    };
    const resolvedBefore = resolveDiscovery(before, { application: "meeting-room" }).questions;
    const after = updateDiscoverySiteFieldAnswer(before, "site-existing-av-audio", "No existing AV to keep");
    expect(after["site-survey"]).toBe("site-details-recorded");
    expect(after["source-device-workflows"]).toBeUndefined();
    expect(after["control-operation"]).toBeUndefined();
    expect(after["uc-microphones"]).toBeUndefined();
    expect(after.control).toEqual(["touch-panel"]);

    const impact = discoveryAnswerChanges(before, after, resolvedBefore, "site-survey");
    expect(impact.questionIds).toEqual(expect.arrayContaining([
      "source-device-workflows", "control-operation", "uc-microphones",
    ]));
    expect(impact.advice.join(" ")).toMatch(/need review/i);
  });

  it("prunes options and names them for review when a site feature is removed", () => {
    const before: DiscoveryAnswers = {
      market: "corporate", environment: "meeting", opportunity: "meeting-room", scale: "single-room",
      "physical-space-features": ["Divisible room", "Outdoor area"],
      control: ["touch-panel"], "control-operation": ["control-room-modes", "control-start-stop"],
      audio: ["room-audio"], "audio-zones": ["combinable-audio-zones"], "room-acoustics": ["outdoor-exposed"],
    };
    const resolvedBefore = resolveDiscovery(before, { application: "meeting-room" }).questions;
    const after = updateDiscoverySiteDetails(before, previous => ({ ...previous, "physical-space-features": [] }));
    expect(after["control-operation"]).toEqual(["control-start-stop"]);
    expect(after["audio-zones"]).toBeUndefined();
    expect(after["room-acoustics"]).toBeUndefined();
    const impact = discoveryAnswerChanges(before, after, resolvedBefore, "site-survey");
    expect(impact.questionIds).toEqual(expect.arrayContaining(["control-operation", "audio-zones", "room-acoustics"]));
    expect(impact.advice.join(" ")).toMatch(/Recall layouts or combine rooms/);
    expect(impact.advice.join(" ")).toMatch(/Divisible or combinable rooms/);
    expect(impact.advice.join(" ")).toMatch(/Outdoor or environmentally exposed areas/);
  });

  it("prunes a lighting control action when the last site fact that needed it is removed", () => {
    const before: DiscoveryAnswers = {
      market: "corporate", environment: "huddle", opportunity: "meeting-room", scale: "single-small-room",
      "physical-space-features": ["Outdoor area"], control: ["touch-panel"],
      "control-operation": ["control-lighting", "control-start-stop"],
    };
    expect(discoverySiteFactOptionFits("control-operation", "control-lighting", buildDiscoveryRoomProfile(before))).toBe(true);
    const after = updateDiscoverySiteDetails(before, previous => ({ ...previous, "physical-space-features": [] }));
    expect(after["control-operation"]).toEqual(["control-start-stop"]);
  });

  it("leaves non-applicable fields out of open brief items while keeping recorded values", () => {
    const answers: DiscoveryAnswers = {
      market: "corporate", environment: "huddle", opportunity: "meeting-room",
      "site-design-coordination": "Facilities confirmed the building lead.",
    };
    const brief = compile(answers);
    const missing = (brief.missingInformation ?? []).join(" ");
    expect(missing).not.toMatch(/design coordination/i);
    expect(missing).not.toMatch(/overall building construction/i);
    expect(missing).not.toMatch(/confirm floor type/i);
    expect(missing).not.toMatch(/ceiling construction and overhead access/i);
    expect(missing).not.toMatch(/electrical capacity and interference/i);
    expect(missing).toMatch(/site, facilities and av\/it contacts/i);
    expect(missing).toMatch(/daylight and existing lighting/i);
    const siteConditions = brief.roomModel?.siteConditions as Record<string, string> | undefined;
    expect(siteConditions?.["site-design-coordination"]).toBe("Facilities confirmed the building lead.");
  });
});
