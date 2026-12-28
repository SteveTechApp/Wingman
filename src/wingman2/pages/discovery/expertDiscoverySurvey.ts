import { DISPLAY_ROLES_QUESTION } from "../../lib/discoveryDisplayRoles";
import { isUnknownDiscoveryValue, wmDiscoveryAnswerToText, wmDiscoveryHasAnswer } from "./discoveryAnswerUtils";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";

// Order the visible governed questions by the evidence each design decision
// needs. The interview has its own conversational order over the same IDs.
export const expertSurveySections = [
  { id: "site", title: "Site conditions", description: "Existing equipment, dimensions, structure, access and services", questions: ["site-survey", "site-lighting-provision", "site-lighting-acoustics"] },
  { id: "inputs", title: "Sources & inputs", description: "Installed devices, guest connections and incoming feeds", questions: ["source-device-workflows", "sources", "byod-connection-points", "wireless-presentation-operation"] },
  { id: "outputs", title: "Displays & viewing", description: "Viewing surfaces, video feeds, routing and formats", questions: ["display-roles", "primary-display", "video-wall-technology", "video-wall-purpose", "repeater-displays", "displays", "display-behaviour", "signal-standard"] },
  { id: "capture", title: "Calls & capture", description: "Meeting hosts, outbound streams, cameras and picture destinations", questions: ["uc-purpose", "stream-feed", "stream-audience", "uc-platform", "mtr-av-integration", "uc-camera", "uc-camera-count", "uc-multi-camera-path", "uc-camera-bridge-views", "uc-camera-routing"] },
  { id: "audio", title: "Audio", description: "Playback, microphone pickup, processing and listening zones", questions: ["audio", "audio-programme", "audio-zones", "audio-route", "uc-microphones", "uc-microphone-count", "uc-microphone-connection", "uc-audio-processing", "room-acoustics"] },
  { id: "routing", title: "Signal paths & infrastructure", description: "USB hosts, network provision, endpoints and installed cable routes", questions: ["usb", "usb-kvm-operation", "usb-touch-operation", "usb-peripheral-operation", "network-path", "avoip-profile", "multiview-destination", "multiview-operation", "locations-connections"] },
  { id: "control", title: "Control & operation", description: "Interfaces, room actions and remote support", questions: ["control", "control-operation", "remote-management"] },
  { id: "equipment", title: "Equipment schedule", description: "Role placeholders, products and quantities", questions: [] },
  { id: "commissioning", title: "Verification & handover", description: "Acceptance tests, responsible parties, records and training", questions: ["commissioning"] },
  { id: "review", title: "Review & validation", description: "Room decision, assumptions and open checks", questions: [] },
] as const;

const filedQuestionIds = new Set<string>(expertSurveySections.flatMap(section => [...section.questions]));

/**
 * The shared resolver decides applicability for both views. Expert only moves
 * two shared facts to their dedicated controls: `opportunity` is captured by
 * Room context and `scale` by the People and spaces site block. Nothing else
 * is filtered by view.
 */
export function isExpertSurveyQuestion(question: DiscoveryQuestion): boolean {
  return !["opportunity", "scale"].includes(question.id);
}

export function hasExpertSurveySystemEvidence(answers: DiscoveryAnswers): boolean {
  return [
    "sources", "source-device-workflows", "physical-source-inputs", "primary-display", "displays",
    DISPLAY_ROLES_QUESTION, "display-behaviour", "network-path", "locations-connections",
  ].some(id => wmDiscoveryHasAnswer(answers[id]) && !isUnknownDiscoveryValue(wmDiscoveryAnswerToText(answers[id])));
}

export function getExpertSurveySections(questions: DiscoveryQuestion[]) {
  const surveyQuestions = questions.filter(isExpertSurveyQuestion);
  const byId = new Map(surveyQuestions.map(question => [question.id, question]));
  return expertSurveySections.map(section => {
    const rows = section.questions.flatMap(id => {
      const question = byId.get(id);
      return question ? [question] : [];
    });
    // Keep newly governed questions reachable while their place in the
    // survey is being decided.
    if (section.id === "site") rows.push(...surveyQuestions.filter(question => !filedQuestionIds.has(question.id)));
    return { ...section, rows };
  }).filter(section => section.rows.length > 0 || section.id === "site" || section.id === "equipment" || section.id === "review");
}

export type ExpertSurveySectionId = (typeof expertSurveySections)[number]["id"];
