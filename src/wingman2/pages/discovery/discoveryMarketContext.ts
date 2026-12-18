import type { DiscoveryAnswers } from "./discoveryTypes";

const coverageDescriptions = {
  "single-room": "one room",
  "single-small-room": "one small room",
  "single-large-room": "one large room",
  "single-venue-area": "one viewing area",
  "multi-room": "several rooms or zones",
  "building-wide": "coverage across floors or buildings",
};
type StartingCoverage = keyof typeof coverageDescriptions;

export type DiscoveryEnvironment = {
  id: string;
  label: string;
  cue: string;
  suggestedApplication?: string;
  startingCoverage?: StartingCoverage;
};

export type DiscoveryMarket = {
  id: string;
  label: string;
  environments: readonly DiscoveryEnvironment[];
};

export type DiscoveryEnvironmentInference = {
  answers: Partial<DiscoveryAnswers>;
  note?: string;
  scaleNote?: string;
};

const environmentInferredFields = ["opportunity", "scale", "room-occupancy"] as const;
const inferenceKey = (field: string) => `environment-inferred-${field}`;
const venueScaleAssumption = "Starting room-scale assumption: one viewing area for the bar or sports venue. Check whether the AV also covers other areas.";

export function applyDiscoveryPurposeScale(answers: DiscoveryAnswers): DiscoveryAnswers {
  const useVenueDefault = answers.opportunity === "hospitality" &&
    (!answers.environment || answers.environment === "custom-room");
  if (useVenueDefault && !answers.scale) {
    return { ...answers, scale: "single-venue-area", "environment-inferred-scale": "single-venue-area", "venue-scale-from-purpose": "yes" };
  }
  if (!answers["venue-scale-from-purpose"] || (useVenueDefault && discoveryScaleIsInferred(answers))) return answers;
  const next = { ...answers };
  delete next["venue-scale-from-purpose"];
  if (!useVenueDefault && discoveryScaleIsInferred(answers)) {
    delete next.scale;
    delete next["environment-inferred-scale"];
  }
  return next;
}

export function discoveryScaleIsInferred(answers: DiscoveryAnswers): boolean {
  return Boolean(answers.scale && answers.scale === answers[inferenceKey("scale")]);
}

export function discoveryCoverageDescription(scale: DiscoveryAnswers["scale"]): string | undefined {
  if (typeof scale === "string" && Object.hasOwn(coverageDescriptions, scale)) {
    return coverageDescriptions[scale as StartingCoverage];
  }
}

export function keepExplicitDiscoveryAnswer(answers: DiscoveryAnswers, field: string): DiscoveryAnswers {
  const key = inferenceKey(field);
  const siteCoverage = field === "scale" && Object.hasOwn(answers, "site-derived-scale");
  if (!Object.hasOwn(answers, key) && !siteCoverage) return answers;
  const next = { ...answers };
  delete next[key];
  if (siteCoverage) delete next["site-derived-scale"];
  return next;
}

export function applyExpertDiscoveryRoomContext(answers: DiscoveryAnswers, marketId: string, environmentId: string): DiscoveryAnswers {
  const purpose = getDiscoveryEnvironment(marketId, environmentId)?.suggestedApplication;
  const knownUse = answers.opportunity && answers.opportunity !== "not-sure";
  if (knownUse || !purpose || !["meeting-room", "classroom", "hospitality"].includes(purpose)) return answers;
  return { ...answers, opportunity: purpose, [inferenceKey("opportunity")]: purpose };
}

export function applyRecordedSiteCoverage(answers: DiscoveryAnswers): DiscoveryAnswers {
  const count = Number(answers["physical-space-count"]);
  const validCount = Number.isInteger(count) && count > 0;
  const features = [answers["physical-space-features"]].flat();
  const existingSingle = !discoveryScaleIsInferred(answers) && typeof answers.scale === "string"
    && ["single-room", "single-small-room", "single-large-room", "single-venue-area"].includes(answers.scale);
  const scale = features.includes("AV spans floors or buildings") ? "building-wide"
    : (validCount && count > 1) || features.includes("Multiple rooms or zones") ? "multi-room"
      : validCount ? existingSingle ? String(answers.scale) : "single-room" : undefined;
  if (!scale && (!answers["site-derived-scale"] || answers.scale !== answers["site-derived-scale"])) return answers;
  if (existingSingle && scale === answers.scale) return answers;
  const next = { ...keepExplicitDiscoveryAnswer(answers, "scale") };
  delete next["venue-scale-from-purpose"];
  if (scale) {
    next.scale = scale;
    next["site-derived-scale"] = scale;
  } else delete next.scale;
  return next;
}

/**
 * Starting assumptions for environments whose typical room shape is strong
 * enough to help the rep begin. Exact dimensions remain unfilled until measured.
 */
export function inferDiscoveryEnvironment(marketId: string, environmentId: string): DiscoveryEnvironmentInference {
  const environment = getDiscoveryEnvironment(marketId, environmentId);
  const scale = environment?.startingCoverage;
  if (!environment || !scale) return { answers: {} };

  if (marketId === "hospitality" && environmentId === "sports") {
    return { answers: { scale }, scaleNote: venueScaleAssumption };
  }
  if (marketId === "education" && environmentId === "classroom") {
    return {
      answers: { scale },
      scaleNote: "Starting room-scale assumption: one teaching space. Record occupancy and dimensions during the site survey.",
    };
  }
  if (marketId === "education" && environmentId === "lecture") {
    return {
      answers: { scale, "room-occupancy": "100" },
      note: "Starting estimate from Education · Lecture theatre: the capacity is approximate. Confirm the actual number of seats and record measured length, width and height during the site survey.",
      scaleNote: "Starting room-scale assumption: one lecture theatre. Confirm actual capacity and dimensions during the site survey.",
    };
  }
  return {
    answers: { scale },
    scaleNote: `Starting room-scale assumption for ${environment.label} is ${coverageDescriptions[scale]}. Confirm the areas the AV needs to serve.`,
  };
}

export function applyDiscoveryEnvironmentInference(
  answers: DiscoveryAnswers,
  notes: Record<string, string>,
  marketId: string,
  environmentId: string,
): { answers: DiscoveryAnswers; notes: Record<string, string> } {
  const inference = inferDiscoveryEnvironment(marketId, environmentId);
  const siteScale = inference.answers.scale && !answers.scale ? applyRecordedSiteCoverage(answers).scale : undefined;
  const widerSiteCoverage = siteScale === "building-wide" || siteScale === "multi-room";
  const suggestedApplication = getDiscoveryEnvironment(marketId, environmentId)?.suggestedApplication;
  const candidates: Partial<DiscoveryAnswers> = {
    ...inference.answers, ...(widerSiteCoverage && { scale: siteScale }), opportunity: suggestedApplication,
  };
  const nextAnswers: DiscoveryAnswers = { ...answers };
  const inferredFields = new Set<string>();
  for (const field of environmentInferredFields) {
    const value = candidates[field];
    if (!value || String(answers[field] ?? "").trim()) continue;
    nextAnswers[field] = value;
    nextAnswers[inferenceKey(field)] = value;
    inferredFields.add(field);
  }
  const nextNotes = { ...notes };
  if (inference.note && inferredFields.has("room-occupancy") && !notes["room-occupancy"]) nextNotes["room-occupancy"] = inference.note;
  if (inferredFields.has("scale") && !notes.scale) {
    const scaleNote = widerSiteCoverage ? "Starting room-scale assumption from the areas recorded for the site. Confirm how they share AV."
      : inference.scaleNote;
    if (scaleNote) nextNotes.scale = scaleNote;
  }
  return { answers: nextAnswers, notes: nextNotes };
}

export function clearUnchangedDiscoveryEnvironmentInference(
  answers: DiscoveryAnswers,
  notes: Record<string, string>,
  confirmed: Record<string, boolean> = {},
): { answers: DiscoveryAnswers; notes: Record<string, string> } {
  const inferredCapacity = /^(Starting estimate)/.test(notes["room-occupancy"] ?? "");
  const inferredScale = /^(Starting room-scale assumption)/.test(notes.scale ?? "");
  const nextAnswers = { ...answers };
  for (const field of environmentInferredFields) {
    const key = inferenceKey(field);
    if (!confirmed[field] && answers[key] !== undefined && answers[field] === answers[key]) delete nextAnswers[field];
    delete nextAnswers[key];
  }
  // A legacy capacity note proves where the estimate came from. It does not
  // establish whether the rep had already selected the same scale.
  if (!confirmed["room-occupancy"] && inferredCapacity && nextAnswers["room-occupancy"] === "100") delete nextAnswers["room-occupancy"];
  const nextNotes = { ...notes };
  if (inferredScale) delete nextNotes.scale;
  if (inferredCapacity) delete nextNotes["room-occupancy"];
  return { answers: nextAnswers, notes: nextNotes };
}

const space = (id: string, label: string, cue: string, suggestedApplication?: string, startingCoverage?: StartingCoverage): DiscoveryEnvironment =>
  ({ id, label, cue, suggestedApplication, startingCoverage });

export const DISCOVERY_MARKETS: readonly DiscoveryMarket[] = [
  { id: "corporate", label: "Corporate & enterprise", environments: [
    space("huddle", "Huddle room or small meeting room", "Quick meetings, screen sharing and calls from laptops or a room system.", "meeting-room", "single-small-room"),
    space("meeting", "Meeting or boardroom", "Check collaboration, laptop access and room control.", "meeting-room", "single-room"),
    space("divisible", "Divisible meeting room", "Check separate and combined operation, AV routes and conferencing host ownership.", "meeting-room", "single-room"),
    space("training", "Training or presentation room", "Check instructor inputs, hybrid participation and display feeds.", "meeting-room", "single-room"),
    space("town-hall", "Town hall or auditorium", "Check presentation, overflow and live-stream destinations.", "av-over-ip", "single-large-room"),
    space("reception", "Reception or office lobby", "Visitor information, welcome screens and shared announcements.", "hospitality", "single-room"),
    space("operations", "Operations or security centre", "Check operator sources, shared displays and availability.", "av-over-ip", "single-room"),
    space("campus", "Multi-floor or campus distribution", "Check source sharing, network ownership and local control.", "av-over-ip", "building-wide"),
  ] },
  { id: "education", label: "Education & higher education", environments: [
    space("classroom", "Classroom or teaching space", "Check lectern sources, student visibility and room audio.", "classroom", "single-room"),
    space("lecture", "Lecture theatre", "Check capture, overflow, confidence displays and accessibility.", "classroom", "single-large-room"),
    space("school-hall", "School assembly or multipurpose hall", "Assemblies, presentations, microphones and a main audience screen.", "classroom", "single-large-room"),
    space("simulation", "Simulation or specialist lab", "Check multiple workstations, live feeds and observation.", "av-over-ip", "single-room"),
    space("esports", "Esports or gaming lab", "Player stations, spectator screens and optional live production.", "av-over-ip", "single-room"),
    space("campus", "Campus-wide distribution", "Check shared sources, AV VLAN and IT ownership.", "av-over-ip", "building-wide"),
    space("library", "Library or learning commons", "Check information screens, bookable rooms and event content across floors.", "av-over-ip", "building-wide"),
  ] },
  { id: "government", label: "Government & public sector", environments: [
    space("chamber", "Council or committee chamber", "Check speaker visibility, public feeds and recording.", "meeting-room", "single-room"),
    space("courtroom", "Courtroom or hearing room", "Check evidence sources, controlled display and recording.", "meeting-room", "single-room"),
    space("briefing", "Public briefing or training room", "Check presentation, hybrid participation and overflow.", "meeting-room", "single-room"),
    space("control", "Security or operations centre", "Check operator routing, shared displays and resilience.", "av-over-ip", "single-room"),
  ] },
  { id: "emergency", label: "Emergency services / blue light", environments: [
    space("incident", "Incident command room", "Check live feeds, decision displays and fallback workflows.", "av-over-ip", "single-room"),
    space("dispatch", "Dispatch or control centre", "Check operator workstations, shared views and availability.", "av-over-ip", "single-room"),
    space("training", "Training or simulation suite", "Check replay, instructor routing and observation.", "av-over-ip"),
    space("station", "Station briefing room", "Check rapid briefing, local sources and simple control.", "meeting-room", "single-room"),
  ] },
  { id: "energy", label: "Energy, oil & gas", environments: [
    space("control", "Plant or grid control room", "Check live operational sources, operator views and uptime.", "av-over-ip", "single-room"),
    space("remote", "Remote-site monitoring", "Check feed transport, network boundaries and availability.", "av-over-ip"),
    space("engineering", "Engineering collaboration room", "Check high-detail sources, sharing and conferencing.", "meeting-room", "single-room"),
    space("training", "Safety or technical training", "Check instructor sources, replay and participant views.", "classroom", "single-room"),
  ] },
  { id: "manufacturing", label: "Manufacturing & logistics", environments: [
    space("production", "Production-floor visualisation", "Check operational data, viewing distance and zones.", "av-over-ip"),
    space("operations", "Operations or control centre", "Check workstation routing and shared situational views.", "hospitality", "single-room"),
    space("quality", "Quality or engineering room", "Check inspection sources and detailed display needs.", "meeting-room", "single-room"),
    space("warehouse", "Warehouse information displays", "Check content zones, schedules and source ownership.", "hospitality"),
  ] },
  { id: "healthcare", label: "Healthcare", environments: [
    space("teaching", "Clinical teaching or simulation", "Check demonstration sources, observation and recording.", "classroom"),
    space("imaging", "Clinical imaging or case review room", "Share detailed images and agree who can see them.", "meeting-room", "single-room"),
    space("observation", "Clinical observation room", "Agree which live procedure feeds observers can view and where.", "av-over-ip", "single-room"),
    space("consultation", "Consultation or meeting room", "Check collaboration, privacy and device ownership.", "meeting-room", "single-room"),
    space("coordination", "Coordination or command room", "Check shared operational views and availability.", "hospitality", "single-room"),
    space("public", "Waiting-area information", "Check content zones and scheduling.", "hospitality", "single-venue-area"),
  ] },
  { id: "hospitality", label: "Hospitality & leisure", environments: [
    space("sports", "Bar or sports venue", "Check simultaneous feeds, zones and staff control.", "hospitality", "single-venue-area"),
    space("restaurant", "Restaurant or dining area", "Guest screens, background music and staff control.", "hospitality", "single-venue-area"),
    space("hotel", "Hotel or conference venue", "Check room changes, event sources and staff reset.", "hospitality"),
    space("cinema", "Private cinema or screening room", "Film playback, the main screen and the cinema sound system.", "hospitality", "single-room"),
    space("guest", "Guest or public areas", "Check signage, entertainment and audio zones.", "hospitality"),
  ] },
  { id: "retail", label: "Retail", environments: [
    space("store", "Store displays and signage", "Check content scheduling and display zones.", "hospitality", "single-venue-area"),
    space("menu-boards", "Quick-service restaurant or digital menu boards", "Menu players, counter screens and changes by time of day.", "hospitality", "single-venue-area"),
    space("experience", "Experience or demonstration area", "Check interactive sources and staff control.", "video-wall", "single-venue-area"),
    space("estate", "Multi-site retail estate", "Check content ownership and local versus central control.", "av-over-ip", "multi-room"),
  ] },
  { id: "transport", label: "Transport & infrastructure", environments: [
    space("operations", "Transport operations centre", "Check live feeds, operator views and resilience.", "av-over-ip", "single-room"),
    space("passenger", "Passenger information area", "Check content zones and live updates.", "hospitality", "single-venue-area"),
    space("training", "Training or briefing room", "Check presentation, simulation and recording.", "classroom", "single-room"),
  ] },
  { id: "venues", label: "Venues, sport & worship", environments: [
    space("arena", "Arena or stadium", "Check many display zones and live sources.", "av-over-ip", "multi-room"),
    space("auditorium", "Auditorium or worship space", "Check live presentation, overflow and recording.", "av-over-ip", "single-large-room"),
    space("worship", "Chapel or sanctuary", "Lyrics, readings and service audio, with overflow or livestreaming if required.", "classroom", "single-room"),
    space("event", "Event or performance space", "Check changing sources, operator control and displays.", "video-wall", "single-room"),
  ] },
  { id: "broadcast", label: "Broadcast & media", environments: [
    space("studio", "Studio or production suite", "Check live source routing and monitoring.", "av-over-ip", "single-room"),
    space("podcast", "Podcast or content studio", "Microphones, cameras, playback, recording and optional livestreaming.", "av-over-ip", "single-room"),
    space("gallery", "Production gallery", "Check operator views, multiview and latency.", "hospitality", "single-room"),
    space("newsroom", "Newsroom display environment", "Check live feeds and content control.", "hospitality", "single-room"),
    space("edit-review", "Edit suite or client review room", "Choose which edit stations and media players feed the review screen.", "meeting-room", "single-room"),
  ] },
  { id: "residential", label: "Residential", environments: [
    space("living", "Living or entertainment room", "Check source sharing and simple control.", "meeting-room", "single-room"),
    space("whole-home", "Whole-home distribution", "Check zones, source sharing and infrastructure.", "av-over-ip", "multi-room"),
    space("home-office", "Home office or study", "Work laptop sharing, a local display and calls when needed.", "meeting-room", "single-small-room"),
  ] },
  { id: "other", label: "Other / not sure", environments: [
    space("other", "Describe the environment", "Capture the customer's words; Wingman will work from the technical needs."),
  ] },
];

export function getDiscoveryMarket(id: string): DiscoveryMarket | undefined {
  return DISCOVERY_MARKETS.find((market) => market.id === id);
}

export function getDiscoveryEnvironment(marketId: string, environmentId: string): DiscoveryEnvironment | undefined {
  return getDiscoveryMarket(marketId)?.environments.find((environment) => environment.id === environmentId);
}

export const DISCOVERY_TEMPLATE_MARKET: Record<string, string> = {
  corporate: "Corporate", education: "Education", government: "Government",
  emergency: "Emergency Services", energy: "Energy / Oil & Gas", manufacturing: "Manufacturing / Logistics",
  healthcare: "Healthcare", hospitality: "Hospitality", retail: "Retail",
  transport: "Transportation", venues: "Sports & Leisure", broadcast: "Broadcast / Media",
  residential: "Residential",
};
export const RELATED_TEMPLATE_MARKETS: Record<string, readonly string[]> = {
  emergency: ["Government", "Control Rooms"],
  energy: ["Control Rooms"],
  manufacturing: ["Control Rooms", "Corporate"],
  venues: ["Sports & Leisure", "House of Worship"],
};

const MARKET_PHOTOS: Record<string, string> = {
  corporate: "photo-boardroom.jpg", education: "discovery-classroom-v2.jpg",
  government: "photo-control-room.jpg", emergency: "photo-situation-room.jpg",
  energy: "discovery-energy-market-v1.png", manufacturing: "discovery-manufacturing-market-v1.png",
  healthcare: "photo-multicamera-meeting.jpg", hospitality: "discovery-hospitality-v2.jpg",
  retail: "discovery-retail-market-v1.png", transport: "discovery-transport-market-v1.png",
  venues: "photo-stadium.jpg", broadcast: "photo-led-wall.jpg",
  residential: "photo-huddle-room.jpg", other: "discovery-not-sure-v2.jpg",
};

export function photoForDiscoveryMarket(marketId: string): string {
  return `/template-photos/${MARKET_PHOTOS[marketId] ?? MARKET_PHOTOS.other}`;
}

// Use the corresponding reference scene where there is no dedicated space photo.
const ENVIRONMENT_PHOTO_FALLBACKS: Record<string, string> = {
  "corporate/huddle": "scene-corporate-huddle-apollo.jpg",
  "corporate/divisible": "discovery-boardroom-v2.jpg",
  "corporate/training": "photo-flexible-learning.jpg",
  "corporate/reception": "scene-corporate-reception-welcome-matrix.jpg",
  "education/school-hall": "scene-education-school-hall-hdbaset-projector.jpg",
  "education/esports": "scene-education-esports-media-lab-networkhd500.jpg",
  "healthcare/imaging": "scene-healthcare-mdt-imaging-review-networkhd500.jpg",
  "healthcare/observation": "scene-healthcare-theatre-observation-networkhd500.jpg",
  "hospitality/restaurant": "scene-hospitality-restaurant-bar-matrix-3.jpg",
  "hospitality/cinema": "scene-hospitality-private-cinema-screening-room-matrix.jpg",
  "retail/menu-boards": "scene-retail-qsr-menu-boards-networkhd100.jpg",
  "venues/worship": "scene-worship-small-sanctuary-hdbaset.jpg",
  "broadcast/podcast": "scene-broadcast-podcast-content-studio-ndi-networkhd500-2.jpg",
  "broadcast/edit-review": "scene-broadcast-edit-review-matrix-2.jpg",
  "residential/home-office": "scene-residential-home-office-byod.jpg",
};

export function photoForDiscoveryEnvironment(marketId: string, environmentId: string): string {
  const fallback = ENVIRONMENT_PHOTO_FALLBACKS[`${marketId}/${environmentId}`];
  if (fallback) return `/template-photos/${fallback}`;
  const spacePhoto = `space-${marketId}-${environmentId}.jpg`;
  if (getDiscoveryEnvironment(marketId, environmentId)) return `/template-photos/${spacePhoto}`;
  return photoForDiscoveryMarket(marketId);
}
