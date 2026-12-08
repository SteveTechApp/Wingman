import type { DiscoveryAnswers } from "./discoveryTypes";

export type DiscoveryEnvironment = {
  id: string;
  label: string;
  cue: string;
  suggestedApplication?: string;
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
  if (marketId === "hospitality" && environmentId === "sports") {
    return { answers: { scale: "single-venue-area" }, scaleNote: venueScaleAssumption };
  }
  if ((marketId === "corporate" || marketId === "education") && environmentId === "campus") {
    return { answers: { scale: "building-wide" }, scaleNote: "Starting room-scale assumption: campus-wide coverage. Confirm which buildings and floors are included." };
  }
  if (marketId === "residential" && environmentId === "whole-home") {
    return { answers: { scale: "multi-room" }, scaleNote: "Starting room-scale assumption: several rooms. Confirm which rooms are included." };
  }
  if (marketId === "education" && environmentId === "classroom") {
    return {
      answers: { scale: "single-room" },
      scaleNote: "Starting room-scale assumption: one teaching space. Record occupancy and dimensions during the site survey.",
    };
  }
  if (marketId === "education" && environmentId === "lecture") {
    return {
      answers: { scale: "single-large-room", "room-occupancy": "100" },
      note: "Starting estimate from Education · Lecture theatre: the capacity is approximate. Confirm the actual number of seats and record measured length, width and height during the site survey.",
    };
  }
  return { answers: {} };
}

export function applyDiscoveryEnvironmentInference(
  answers: DiscoveryAnswers,
  notes: Record<string, string>,
  marketId: string,
  environmentId: string,
): { answers: DiscoveryAnswers; notes: Record<string, string> } {
  const inference = inferDiscoveryEnvironment(marketId, environmentId);
  const spaceCount = Number(answers["physical-space-count"]);
  const countedClassrooms = inference.answers.scale === "single-room" && Number.isInteger(spaceCount) && spaceCount > 1;
  const suggestedApplication = getDiscoveryEnvironment(marketId, environmentId)?.suggestedApplication;
  const candidates: Partial<DiscoveryAnswers> = {
    ...inference.answers, ...(countedClassrooms && { scale: "multi-room" }), opportunity: suggestedApplication,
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
  if (inference.note && inferredFields.has("room-occupancy") && !notes["room-occupancy"]) {
    return { answers: nextAnswers, notes: { ...notes, "room-occupancy": inference.note } };
  }
  if (inferredFields.has("scale") && !notes.scale) {
    return {
      answers: nextAnswers,
      notes: {
        ...notes,
        scale: countedClassrooms ? "Starting room-scale assumption from the recorded number of spaces. Confirm how the rooms share AV."
          : inference.scaleNote ?? "Starting room-scale assumption from Education · Lecture theatre: large teaching space. Confirm actual capacity and record measured length, width and height during the site survey.",
      },
    };
  }
  return { answers: nextAnswers, notes };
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

const space = (id: string, label: string, cue: string, suggestedApplication?: string): DiscoveryEnvironment =>
  ({ id, label, cue, suggestedApplication });

export const DISCOVERY_MARKETS: readonly DiscoveryMarket[] = [
  { id: "corporate", label: "Corporate & enterprise", environments: [
    space("huddle", "Huddle room or small meeting room", "Quick meetings, screen sharing and calls from laptops or a room system.", "meeting-room"),
    space("meeting", "Meeting or boardroom", "Check collaboration, laptop access and room control.", "meeting-room"),
    space("divisible", "Divisible meeting room", "Check separate and combined operation, AV routes and conferencing host ownership.", "meeting-room"),
    space("training", "Training or presentation room", "Check instructor inputs, hybrid participation and display feeds.", "meeting-room"),
    space("town-hall", "Town hall or auditorium", "Check presentation, overflow and live-stream destinations.", "av-over-ip"),
    space("reception", "Reception or office lobby", "Visitor information, welcome screens and shared announcements.", "hospitality"),
    space("operations", "Operations or security centre", "Check operator sources, shared displays and availability.", "av-over-ip"),
    space("campus", "Multi-floor or campus distribution", "Check source sharing, network ownership and local control.", "av-over-ip"),
  ] },
  { id: "education", label: "Education & higher education", environments: [
    space("classroom", "Classroom or teaching space", "Check lectern sources, student visibility and room audio.", "classroom"),
    space("lecture", "Lecture theatre", "Check capture, overflow, confidence displays and accessibility.", "classroom"),
    space("school-hall", "School assembly or multipurpose hall", "Assemblies, presentations, microphones and a main audience screen.", "classroom"),
    space("simulation", "Simulation or specialist lab", "Check multiple workstations, live feeds and observation.", "av-over-ip"),
    space("esports", "Esports or gaming lab", "Player stations, spectator screens and optional live production.", "av-over-ip"),
    space("campus", "Campus-wide distribution", "Check shared sources, AV VLAN and IT ownership.", "av-over-ip"),
  ] },
  { id: "government", label: "Government & public sector", environments: [
    space("chamber", "Council or committee chamber", "Check speaker visibility, public feeds and recording.", "meeting-room"),
    space("courtroom", "Courtroom or hearing room", "Check evidence sources, controlled display and recording.", "av-over-ip"),
    space("briefing", "Public briefing or training room", "Check presentation, hybrid participation and overflow.", "meeting-room"),
    space("control", "Security or operations centre", "Check operator routing, shared displays and resilience.", "av-over-ip"),
  ] },
  { id: "emergency", label: "Emergency services / blue light", environments: [
    space("incident", "Incident command room", "Check live feeds, decision displays and fallback workflows.", "av-over-ip"),
    space("dispatch", "Dispatch or control centre", "Check operator workstations, shared views and availability.", "av-over-ip"),
    space("training", "Training or simulation suite", "Check replay, instructor routing and observation.", "av-over-ip"),
    space("station", "Station briefing room", "Check rapid briefing, local sources and simple control.", "meeting-room"),
  ] },
  { id: "energy", label: "Energy, oil & gas", environments: [
    space("control", "Plant or grid control room", "Check live operational sources, operator views and uptime.", "av-over-ip"),
    space("remote", "Remote-site monitoring", "Check feed transport, network boundaries and availability.", "av-over-ip"),
    space("engineering", "Engineering collaboration room", "Check high-detail sources, sharing and conferencing.", "meeting-room"),
    space("training", "Safety or technical training", "Check instructor sources, replay and participant views.", "classroom"),
  ] },
  { id: "manufacturing", label: "Manufacturing & logistics", environments: [
    space("production", "Production-floor visualisation", "Check operational data, viewing distance and zones.", "av-over-ip"),
    space("operations", "Operations or control centre", "Check workstation routing and shared situational views.", "av-over-ip"),
    space("quality", "Quality or engineering room", "Check inspection sources and detailed display needs.", "meeting-room"),
    space("warehouse", "Warehouse information displays", "Check content zones, schedules and source ownership.", "hospitality"),
  ] },
  { id: "healthcare", label: "Healthcare", environments: [
    space("teaching", "Clinical teaching or simulation", "Check demonstration sources, observation and recording.", "classroom"),
    space("imaging", "Clinical imaging or case review room", "Share detailed images and agree who can see them.", "meeting-room"),
    space("observation", "Clinical observation room", "Agree which live procedure feeds observers can view and where.", "av-over-ip"),
    space("consultation", "Consultation or meeting room", "Check collaboration, privacy and device ownership.", "meeting-room"),
    space("coordination", "Coordination or command room", "Check shared operational views and availability.", "av-over-ip"),
    space("public", "Waiting-area information", "Check content zones and scheduling.", "hospitality"),
  ] },
  { id: "hospitality", label: "Hospitality & leisure", environments: [
    space("sports", "Bar or sports venue", "Check simultaneous feeds, zones and staff control.", "hospitality"),
    space("restaurant", "Restaurant or dining area", "Guest screens, background music and staff control.", "hospitality"),
    space("hotel", "Hotel or conference venue", "Check room changes, event sources and distribution.", "hospitality"),
    space("cinema", "Private cinema or screening room", "Film playback, the main screen and the cinema sound system.", "hospitality"),
    space("guest", "Guest or public areas", "Check signage, entertainment and audio zones.", "hospitality"),
  ] },
  { id: "retail", label: "Retail", environments: [
    space("store", "Store displays and signage", "Check content scheduling and display zones.", "hospitality"),
    space("menu-boards", "Quick-service restaurant or digital menu boards", "Menu players, counter screens and changes by time of day.", "hospitality"),
    space("experience", "Experience or demonstration area", "Check interactive sources and staff control.", "video-wall"),
    space("estate", "Multi-site retail estate", "Check content ownership and local versus central control.", "av-over-ip"),
  ] },
  { id: "transport", label: "Transport & infrastructure", environments: [
    space("operations", "Transport operations centre", "Check live feeds, operator views and resilience.", "av-over-ip"),
    space("passenger", "Passenger information area", "Check content zones and live updates.", "hospitality"),
    space("training", "Training or briefing room", "Check presentation, simulation and recording.", "classroom"),
  ] },
  { id: "venues", label: "Venues, sport & worship", environments: [
    space("arena", "Arena or stadium", "Check many display zones and live sources.", "av-over-ip"),
    space("auditorium", "Auditorium or worship space", "Check live presentation, overflow and recording.", "av-over-ip"),
    space("worship", "Chapel or sanctuary", "Lyrics, readings and service audio, with overflow or livestreaming if required.", "classroom"),
    space("event", "Event or performance space", "Check changing sources, operator control and displays.", "video-wall"),
  ] },
  { id: "broadcast", label: "Broadcast & media", environments: [
    space("studio", "Studio or production suite", "Check live source routing and monitoring.", "av-over-ip"),
    space("podcast", "Podcast or content studio", "Microphones, cameras, playback, recording and optional livestreaming.", "av-over-ip"),
    space("gallery", "Production gallery", "Check operator views, multiview and latency.", "av-over-ip"),
    space("newsroom", "Newsroom display environment", "Check live feeds and content control.", "video-wall"),
    space("edit-review", "Edit suite or client review room", "Choose which edit stations and media players feed the review screen.", "meeting-room"),
  ] },
  { id: "residential", label: "Residential", environments: [
    space("living", "Living or entertainment room", "Check source sharing and simple control.", "meeting-room"),
    space("whole-home", "Whole-home distribution", "Check zones, source sharing and infrastructure.", "av-over-ip"),
    space("home-office", "Home office or study", "Work laptop sharing, a local display and calls when needed.", "meeting-room"),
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
  "corporate/reception": "scene-corporate-reception-townhall-networkhd100.jpg",
  "education/school-hall": "scene-education-school-hall-hdbaset-projector.jpg",
  "education/esports": "scene-education-esports-media-lab-networkhd500.jpg",
  "healthcare/imaging": "scene-healthcare-mdt-imaging-review-networkhd500.jpg",
  "healthcare/observation": "scene-healthcare-theatre-observation-networkhd500.jpg",
  "hospitality/restaurant": "scene-hospitality-restaurant-bar-matrix.jpg",
  "hospitality/cinema": "scene-hospitality-private-cinema-screening-room-matrix.jpg",
  "retail/menu-boards": "scene-retail-qsr-menu-boards-networkhd100.jpg",
  "venues/worship": "scene-worship-small-sanctuary-hdbaset.jpg",
  "broadcast/podcast": "scene-broadcast-podcast-content-studio-ndi-networkhd500.jpg",
  "broadcast/edit-review": "scene-broadcast-edit-review-matrix.jpg",
  "residential/home-office": "scene-residential-home-office-byod.jpg",
};

export function photoForDiscoveryEnvironment(marketId: string, environmentId: string): string {
  const fallback = ENVIRONMENT_PHOTO_FALLBACKS[`${marketId}/${environmentId}`];
  if (fallback) return `/template-photos/${fallback}`;
  const spacePhoto = `space-${marketId}-${environmentId}.jpg`;
  if (getDiscoveryEnvironment(marketId, environmentId)) return `/template-photos/${spacePhoto}`;
  return photoForDiscoveryMarket(marketId);
}
