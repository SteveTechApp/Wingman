import { roomTemplates, type RoomTemplate, type TemplateBomRow } from "./roomTemplates";
import { normalizeTemplateMarket } from "./templateMarkets";

export type TemplateArchitectureFamily = "Local UC" | "HDBaseT" | "Matrix" | "Presentation" | "AV over IP" | "Video wall" | "Hybrid";
export type TemplateCapability = "video" | "audio" | "microphones" | "uc" | "control" | "network" | "recording" | "signage" | "resilience" | "accessibility";
export type TemplateReviewStatus = "reviewed" | "needs-review";
// The site validation items a profile could restate are rendered from the room
// template itself, and a review note would only repeat `reviewStatus` in prose,
// so neither is carried here: the profile holds what the preview draws.
export type TemplateApplicationProfile = { templateId: string; canonicalMarket: string; architectureFamily: TemplateArchitectureFamily; imageKey: string; userJourney: string; sizingBasis: string[]; capabilities: TemplateCapability[]; inclusions: string[]; exclusions: string[]; reviewStatus: TemplateReviewStatus };
export type TemplateDesignFacts = { requiredSkuCount: number; sourceEndpointCount: number; outputEndpointCount: number; architectureFamily: TemplateArchitectureFamily };

/** Reviewed, exact application-image assignment. Published templates never use keyword matching. */
export const TEMPLATE_IMAGE_KEYS: Readonly<Record<string, string>> = Object.freeze({
  "corporate-huddle-apollo": "scene-corporate-huddle-apollo.jpg",
  "corporate-boardroom-networkhd500": "scene-corporate-boardroom-networkhd500-2.jpg",
  "corporate-boardroom-laptop-first-matrix": "scene-corporate-boardroom-laptop-first-matrix-2.jpg",
  "education-classroom-hdbaset": "scene-education-classroom-hdbaset.jpg",
  "education-lecture-capture-networkhd": "scene-education-lecture-capture-networkhd.jpg",
  "retail-signage-networkhd100": "scene-retail-signage-networkhd100.jpg",
  "retail-lcd-wall-processor": "scene-retail-lcd-wall-processor.jpg",
  "hospitality-sports-bar-networkhd": "scene-hospitality-sports-bar-networkhd-2.jpg",
  "hospitality-ballroom-hybrid": "scene-hospitality-ballroom-hybrid.jpg",
  "healthcare-simulation-lab": "scene-healthcare-simulation-lab.jpg",
  "government-control-room-networkhd600": "scene-government-control-room-networkhd600-3.jpg",
  "venue-auditorium-presentation-overflow-networkhd500": "scene-venue-auditorium-presentation-overflow-networkhd500.jpg",
  "transport-operations-signage": "scene-transport-operations-signage-2.jpg",
  "residential-media-matrix": "scene-residential-media-matrix.jpg",
  "corporate-multi-camera-meeting-bridge": "scene-corporate-multi-camera-meeting-bridge.jpg",
  "education-school-hall-hdbaset-projector": "scene-education-school-hall-hdbaset-projector.jpg",
  "education-flexible-learning-networkhd500": "scene-education-flexible-learning-networkhd500.jpg",
  "education-hybrid-collaboration-nhd500-dante": "scene-education-hybrid-collaboration-nhd500-dante.jpg",
  "education-active-learning-nhd600-local-inputs": "scene-education-active-learning-nhd600-local-inputs.jpg",
  "hospitality-large-sportsbar-nhd500": "scene-hospitality-large-sportsbar-nhd500-2.jpg",
  "hospitality-local-pub-8x8-matrix": "scene-hospitality-local-pub-8x8-matrix-4.jpg",
  "hospitality-large-casino-nhd500": "scene-hospitality-large-casino-nhd500-8.jpg",
  "hospitality-bingo-club-nhd100-led-wall": "scene-hospitality-bingo-club-nhd100-led-wall-2.jpg",
  "hospitality-stadium-concourse-vip-nhd500": "scene-hospitality-stadium-concourse-vip-nhd500-5.jpg",
  "government-security-command-nhd100-bridge": "scene-government-security-command-nhd100-bridge-2.jpg",
  "government-situation-control-room-nhd600": "scene-government-situation-control-room-nhd600-2.jpg",
  "corporate-teams-room-medium-apollo": "scene-corporate-teams-room-medium-apollo.jpg",
  "corporate-experience-centre-networkhd600": "scene-corporate-experience-centre-networkhd600.jpg",
  "corporate-agile-collaboration-zone-networkhd500": "scene-corporate-agile-collaboration-zone-networkhd500.jpg",
  "education-primary-classroom-interactive-panel": "scene-education-primary-classroom-interactive-panel.jpg",
  "education-university-lecture-theatre-networkhd500": "scene-education-university-lecture-theatre-networkhd500.jpg",
  "education-simulation-suite-networkhd100": "scene-education-simulation-suite-networkhd100-6.jpg",
  "control-room-security-operations-networkhd600": "scene-control-room-security-operations-networkhd600.jpg",
  "control-room-network-operations-centre-networkhd600": "scene-control-room-network-operations-centre-networkhd600-3.jpg",
  "control-room-traffic-management-networkhd500": "scene-control-room-traffic-management-networkhd500-2.jpg",
  "government-council-chamber-hybrid-streaming": "scene-government-council-chamber-hybrid-streaming.jpg",
  "healthcare-mdt-imaging-review-networkhd500": "scene-healthcare-mdt-imaging-review-networkhd500.jpg",
  "healthcare-clinic-waiting-patient-calling-networkhd100": "scene-healthcare-clinic-waiting-patient-calling-networkhd100.jpg",
  "leisure-gym-fitness-club-networkhd100": "scene-leisure-gym-fitness-club-networkhd100.jpg",
  "hospitality-private-cinema-screening-room-matrix": "scene-hospitality-private-cinema-screening-room-matrix.jpg",
  "transport-airport-lounge-fids-networkhd500": "scene-transport-airport-lounge-fids-networkhd500-2.jpg",
  "broadcast-podcast-content-studio-ndi-networkhd500": "scene-broadcast-podcast-content-studio-ndi-networkhd500-2.jpg",
  "retail-bank-branch-networkhd100": "scene-retail-bank-branch-networkhd100-2.jpg",
  "worship-large-auditorium-imag-networkhd600": "scene-worship-large-auditorium-imag-networkhd600.jpg",
  "corporate-townhall-audience-screen-networkhd100": "scene-corporate-townhall-audience-screen-networkhd100-3.jpg",
  "corporate-training-suite-matrix-uc": "scene-corporate-training-suite-matrix-uc.jpg",
  "education-library-learning-commons-networkhd100": "scene-education-library-learning-commons-networkhd100-2.jpg",
  "education-esports-media-lab-networkhd500": "scene-education-esports-media-lab-networkhd500.jpg",
  "hospitality-hotel-meeting-room-apollo-hdbaset": "scene-hospitality-hotel-meeting-room-apollo-hdbaset.jpg",
  "hospitality-restaurant-bar-matrix": "scene-hospitality-restaurant-bar-matrix-3.jpg",
  "retail-qsr-menu-boards-networkhd100": "scene-retail-qsr-menu-boards-networkhd100.jpg",
  "retail-car-showroom-customer-experience-networkhd500": "scene-retail-car-showroom-customer-experience-networkhd500-2.jpg",
  "government-courtroom-hearing-room-matrix": "scene-government-courtroom-hearing-room-matrix-4.jpg",
  "government-emergency-briefing-room-networkhd500": "scene-government-emergency-briefing-room-networkhd500.jpg",
  "healthcare-telemedicine-consult-room-apollo": "scene-healthcare-telemedicine-consult-room-apollo.jpg",
  "healthcare-theatre-observation-networkhd500": "scene-healthcare-theatre-observation-networkhd500.jpg",
  "emergency-station-briefing-hdbaset": "scene-emergency-station-briefing-hdbaset.jpg",
  "emergency-tactical-coordination-hybrid": "scene-emergency-tactical-coordination-hybrid.jpg",
  "emergency-dispatch-control-networkhd600": "scene-emergency-dispatch-control-networkhd600-3.jpg",
  "emergency-shared-status-networkhd100": "emergency-shared-status-v1.png",
  "energy-operations-dashboard-matrix": "scene-energy-operations-dashboard-matrix-2.jpg",
  "engineering-collaboration-hdbaset": "scene-engineering-collaboration-hdbaset.jpg",
  "energy-training-review-matrix": "scene-energy-training-review-matrix.jpg",
  "energy-visitor-information-matrix": "scene-energy-visitor-information-matrix.jpg",
  "manufacturing-production-status-matrix": "scene-manufacturing-production-status-matrix.jpg",
  "manufacturing-shift-training-hdbaset": "scene-manufacturing-shift-training-hdbaset.jpg",
  "manufacturing-quality-review-matrix": "scene-manufacturing-quality-review-matrix.jpg",
  "logistics-dispatch-information-matrix": "scene-logistics-dispatch-information-matrix-3.jpg",
  "sports-coaching-analysis-matrix": "scene-sports-coaching-analysis-matrix.jpg",
  "sports-esports-review-matrix": "scene-sports-esports-review-matrix.jpg",
  "worship-small-sanctuary-hdbaset": "scene-worship-small-sanctuary-hdbaset.jpg",
  "transport-passenger-information-matrix": "scene-transport-passenger-information-matrix.jpg",
  "broadcast-interview-production-studio": "scene-broadcast-interview-production-studio-2.jpg",
  "broadcast-production-gallery-networkhd600": "scene-broadcast-production-gallery-networkhd600-2.jpg",
  "broadcast-newsroom-networkhd500": "scene-broadcast-newsroom-networkhd500-2.jpg",
  "corporate-campus-distribution-networkhd500": "scene-corporate-campus-distribution-networkhd500-2.jpg",
  "energy-remote-site-monitoring-networkhd500": "scene-energy-remote-site-monitoring-networkhd500-2.jpg",
  "retail-estate-networkhd500": "scene-retail-estate-networkhd500-3.jpg",
  "corporate-reception-welcome-matrix": "scene-corporate-reception-welcome-matrix.jpg",
  "education-campus-distribution-networkhd500": "scene-education-campus-distribution-networkhd500.jpg",
  "manufacturing-control-room-operator-matrix": "scene-manufacturing-control-room-operator-matrix-4.jpg",
  "healthcare-coordination-capacity-matrix": "scene-healthcare-coordination-capacity-matrix-5.jpg",
  "hospitality-guest-areas-signage-matrix": "scene-hospitality-guest-areas-signage-matrix.jpg",
  "broadcast-edit-review-matrix": "scene-broadcast-edit-review-matrix-2.jpg",
  "residential-multiroom-entertainment-matrix": "scene-residential-multiroom-entertainment-matrix.jpg",
  "residential-home-office-byod": "scene-residential-home-office-byod.jpg",
});

function imageFor(template: RoomTemplate): string {
  const imageKey = TEMPLATE_IMAGE_KEYS[template.id];
  if (!imageKey) throw new Error(`Published template "${template.id}" does not have a reviewed image assignment.`);
  return imageKey;
}

function architectureFor(template: RoomTemplate): TemplateArchitectureFamily {
  if (template.concept) return template.concept.architectureFamily;
  const text = `${template.name} ${template.architecture}`.toLowerCase();
  if (/video wall|led wall|lcd wall/.test(text)) return "Video wall";
  if (/hybrid matrix/.test(text)) return "Hybrid";
  if (/av-over-ip|networkhd/.test(text)) return "AV over IP";
  if (/mx-0402-mst|presentation switcher|presentation core/.test(text)) return "Presentation";
  if (/hybrid matrix|matrix/.test(text)) return "Matrix";
  if (/hdbaset/.test(text)) return "HDBaseT";
  if (/apollo|local uc|video bar/.test(text)) return "Local UC";
  return "Hybrid";
}

function capabilitiesFor(template: RoomTemplate): TemplateCapability[] {
  if (template.concept) return template.concept.capabilities;
  const text = `${template.application} ${template.architecture} ${template.bom.map((row) => `${row.role} ${row.description}`).join(" ")}`.toLowerCase();
  const values = new Set<TemplateCapability>(["video"]);
  if (/audio|speaker|amplifier|dsp|dante|sound/.test(text)) values.add("audio");
  if (/microphone|camera|uc |conferen|teams|zoom|remote attendance|hybrid meeting/.test(text)) values.add("microphones");
  if (/uc |conferen|teams|zoom|byod|collaboration|telemedicine/.test(text)) values.add("uc");
  if (/control|controller|matrix|preset|touch/.test(text)) values.add("control");
  if (/networkhd|av-over-ip|managed network|vlan|network switch/.test(text)) values.add("network");
  if (/record|capture|stream|broadcast|transcription/.test(text)) values.add("recording");
  if (/signage|menu|fids|wayfinding|patient calling|rate board|queue/.test(text)) values.add("signage");
  if (/control room|command|operations centre|incident|emergency|failover|redundan/.test(text)) values.add("resilience");
  if (/assistive|accessibility|hearing loop|caption/.test(text)) values.add("accessibility");
  return [...values];
}

function governedRows(template: RoomTemplate) {
  return template.bom.filter((row) => !row.sku.startsWith("BY-OTHERS") && !/^CUSTOM(?:-|$)/.test(row.sku));
}

function sizingBasisFor(template: RoomTemplate): string[] {
  if (template.concept) return [template.concept.environment, `Occupancy: ${template.concept.occupancy}.`, `${template.concept.sourceCount} scheduled source positions; ${template.concept.outputCount} routed physical outputs.`, template.concept.rationale];
  const rows = governedRows(template);
  const relevant = rows.filter((row) => /core|controller|matrix|switcher|routing|processor|video bar|source|encoder|transmitter|input|display|decoder|receiver|output|camera/i.test(`${row.role} ${row.description}`));
  const concrete = relevant.filter((row, index) => relevant.findIndex((candidate) => candidate.id === row.id) === index).slice(0, 8);
  return [`Room basis: ${template.scale}.`, ...(concrete.length ? concrete.map((row) => `${row.qty} × ${row.description} (${row.role}).`) : [`${rows.reduce((sum, row) => sum + row.qty, 0)} governed units across ${rows.length} selected SKU roles.`])];
}

function buildPublishedProfile(template: RoomTemplate, imageKey = imageFor(template)): TemplateApplicationProfile {
  const architectureFamily = architectureFor(template);
  return {
    templateId: template.id,
    canonicalMarket: normalizeTemplateMarket(template.vertical),
    architectureFamily,
    imageKey,
    userJourney: template.story ? `${template.story.requirement} ${template.story.situation}` : template.customerNarrative,
    sizingBasis: sizingBasisFor(template),
    capabilities: capabilitiesFor(template),
    inclusions: governedRows(template).filter((row) => row.type === "Required").map((row) => `${row.qty} × ${row.sku}: ${row.role}`),
    exclusions: template.bom.filter((row) => row.sku.startsWith("BY-OTHERS")).map((row) => row.description),
    reviewStatus: "reviewed",
  };
}

// Build after route modules finish loading: production chunks can share catalogue dependencies.
let publishedProfiles: Readonly<Record<string, TemplateApplicationProfile>> | undefined;
export function getTemplateApplicationProfiles(): Readonly<Record<string, TemplateApplicationProfile>> {
  return publishedProfiles ??= Object.freeze(Object.fromEntries(roomTemplates.map((template) => [template.id, buildPublishedProfile(template)])));
}

function customProfile(template: RoomTemplate): TemplateApplicationProfile {
  return { ...buildPublishedProfile(template, "photo-boardroom.jpg"), canonicalMarket: normalizeTemplateMarket(template.vertical) || "Custom", reviewStatus: "needs-review" };
}

export function getTemplateApplicationProfile(template: RoomTemplate): TemplateApplicationProfile {
  if (template.applicationProfile) return template.applicationProfile;
  const profile = getTemplateApplicationProfiles()[template.id];
  if (profile) return profile;
  if (template.customTemplate) return customProfile(template);
  throw new Error(`Published template "${template.id}" does not have a governed application profile.`);
}

function quantityForRoles(rows: TemplateBomRow[], pattern: RegExp) {
  return rows.filter((row) => pattern.test(`${row.role} ${row.description}`)).reduce((sum, row) => sum + row.qty, 0);
}

export function templateDesignFacts(template: RoomTemplate): TemplateDesignFacts {
  const rows = governedRows(template);
  if (template.concept) return { requiredSkuCount: rows.filter((row) => row.type === "Required").length, sourceEndpointCount: template.concept.sourceCount, outputEndpointCount: template.concept.outputCount, architectureFamily: template.concept.architectureFamily };
  return { requiredSkuCount: rows.filter((row) => row.type === "Required").length, sourceEndpointCount: quantityForRoles(rows, /source|encoder|transmitter|input/i), outputEndpointCount: quantityForRoles(rows, /display|decoder|receiver|output|projector/i), architectureFamily: getTemplateApplicationProfile(template).architectureFamily };
}
