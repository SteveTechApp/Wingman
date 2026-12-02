import type { DiscoveryQuestion } from "./discoveryTypes";

// Order the visible governed questions by the evidence each design decision
// needs. The interview has its own conversational order over the same IDs.
export const expertSurveySections = [
  { id: "brief", title: "Room requirements", description: "Purpose, people and operational scope", questions: ["opportunity", "scale"] },
  { id: "site", title: "Site conditions", description: "Existing equipment, dimensions, structure, access and services", questions: ["site-survey", "site-lighting-provision", "site-lighting-acoustics"] },
  { id: "inputs", title: "Sources & inputs", description: "Installed devices, guest connections and incoming feeds", questions: ["source-device-workflows", "source-connection", "sources", "byod-connection-points", "wireless-presentation-operation"] },
  { id: "outputs", title: "Displays & viewing", description: "Viewing surfaces, video feeds, routing and formats", questions: ["primary-display", "video-wall-technology", "video-wall-purpose", "repeater-displays", "displays", "display-behaviour", "signal-standard"] },
  { id: "capture", title: "Calls & capture", description: "Meeting hosts, outbound streams, cameras and picture destinations", questions: ["uc-purpose", "stream-feed", "stream-audience", "uc-platform", "mtr-av-integration", "uc-camera", "uc-camera-count", "uc-multi-camera-path", "uc-camera-bridge-views", "uc-camera-routing"] },
  { id: "audio", title: "Audio", description: "Playback, microphone pickup, processing and listening zones", questions: ["audio", "audio-programme", "audio-zones", "audio-route", "uc-microphones", "uc-microphone-count", "uc-microphone-connection", "uc-audio-processing", "room-acoustics"] },
  { id: "routing", title: "Signal paths & infrastructure", description: "USB hosts, network provision, endpoints and installed cable routes", questions: ["usb", "usb-kvm-operation", "usb-touch-operation", "usb-peripheral-operation", "network-path", "avoip-profile", "multiview-destination", "multiview-operation", "locations-connections"] },
  { id: "control", title: "Control & operation", description: "Interfaces, room actions and remote support", questions: ["control", "control-operation", "remote-management"] },
  { id: "equipment", title: "Equipment schedule", description: "Role placeholders, products and quantities", questions: [] },
  { id: "commissioning", title: "Verification & handover", description: "Acceptance tests, responsible parties, records and training", questions: ["commissioning"] },
  { id: "review", title: "Review & validation", description: "Room decision, assumptions and open checks", questions: [] },
] as const;

const filedQuestionIds = new Set<string>(expertSurveySections.flatMap(section => [...section.questions]));

export function getExpertSurveySections(questions: DiscoveryQuestion[]) {
  const byId = new Map(questions.map(question => [question.id, question]));
  return expertSurveySections.map(section => {
    const rows = section.questions.flatMap(id => {
      const question = byId.get(id);
      return question ? [question] : [];
    });
    // Keep newly governed questions reachable while their place in the
    // survey is being decided.
    if (section.id === "brief") rows.push(...questions.filter(question => !filedQuestionIds.has(question.id)));
    return { ...section, rows };
  }).filter(section => section.rows.length > 0 || section.id === "equipment" || section.id === "review");
}

export type ExpertSurveySectionId = (typeof expertSurveySections)[number]["id"];
