import { getFullDiscoveryOptions } from "./discoveryQuestions";
import { buildDiscoveryRoomProfile, discoverySiteFactOptionFits, type DiscoveryRoomProfile } from "./discoveryQuestionResolver";
import { wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import { applyRecordedSiteCoverage } from "./discoveryMarketContext";
import { reconcileOperationalAnswer } from "./operationalDiscovery";
import {
  DISCOVERY_SITE_BY_OTHERS,
  DISCOVERY_SITE_BY_OTHERS_DETAILS,
  DISCOVERY_SITE_UNKNOWN,
} from "./discoverySiteFacts";
import type { DiscoveryAnswers } from "./discoveryTypes";

export {
  DISCOVERY_NO_EXISTING_AV,
  DISCOVERY_SITE_BY_OTHERS,
  DISCOVERY_SITE_BY_OTHERS_DETAILS,
  DISCOVERY_SITE_UNKNOWN,
} from "./discoverySiteFacts";

export const DISCOVERY_SITE_FIELDS = [
  { id: "site-owner-contacts", section: "coordination", label: "Site, facilities and AV/IT contacts", placeholder: "e.g. site address and floor; customer contact, facilities or maintenance lead, AV technician and network/IT contact" },
  { id: "site-design-coordination", section: "coordination", label: "Design coordination and responsibilities", placeholder: "e.g. architect/interior designer, structural engineer, electrical/mechanical contractors, IT/security, acoustician, life-safety lead, content or specialist system owner; record who will confirm each dependency" },
  { id: "site-room-use-layout", section: "room", label: "Room use, shape and seating layout", placeholder: "e.g. training room, rectangular with moveable tables; presenter at front; audience faces the main display; confirm the room suits the audience size and proposed equipment" },
  { id: "site-overall-construction", section: "construction", label: "Overall building construction", placeholder: "e.g. reinforced concrete frame, steel frame, timber frame, masonry or heritage construction" },
  { id: "site-room-structure", section: "construction", label: "Room structure and fixing support", placeholder: "e.g. structural walls, columns, beams or roof structure; load capacity to confirm" },
  { id: "site-floor-type", section: "construction", label: "Floor type", placeholder: "e.g. raised access floor, solid concrete slab, timber floor or suspended floor" },
  { id: "site-ceiling-type", section: "construction", label: "Ceiling type", placeholder: "e.g. suspended tile, plasterboard, exposed soffit or open structure" },
  { id: "site-wall-construction", section: "construction", label: "Walls and fixing surfaces", placeholder: "e.g. masonry front wall; confirm a safe display fixing point" },
  { id: "site-ceiling-construction", section: "construction", label: "Ceiling construction and overhead access", placeholder: "e.g. accessible tiles below concrete slab; access and fixing points to confirm" },
  { id: "site-containment-type", section: "infrastructure", label: "Containment types", placeholder: "e.g. cable tray, conduit, trunking or floor boxes; note what can be reused" },
  { id: "site-cable-route", section: "infrastructure", label: "Cable routes and route constraints", placeholder: "e.g. table to front wall via the floor void; add an estimated route length if known" },
  { id: "site-power-rack", section: "infrastructure", label: "Power and equipment space", placeholder: "e.g. power at display and a ventilated cupboard for the rack" },
  { id: "site-electrical-capacity", section: "infrastructure", label: "Electrical capacity and interference", placeholder: "e.g. available circuits, voltage/load to confirm, grounding requirements, nearby electrical or RF equipment that may interfere" },
  { id: "site-existing-av-audio", section: "infrastructure", label: "Existing AV and sound system", placeholder: "e.g. existing displays, speakers, microphones, DSP, cabling, racks or equipment the customer wants to keep" },
  { id: "site-lighting-daylight", section: "room", label: "Daylight and existing lighting", placeholder: "e.g. windows and blinds, whether daylight can be blocked, dimming or lighting zones, security lights and lighting controls" },
  { id: "site-acoustic-noise", section: "room", label: "Room acoustics and noise", placeholder: "e.g. echo, HVAC/mechanical noise, sound from adjacent spaces and any existing acoustic treatment" },
  { id: "site-view-obstructions", section: "room", label: "Sightline obstructions", placeholder: "e.g. columns, chandeliers, speakers, movable partitions or other equipment that could block a screen or camera view" },
  { id: "site-installation-logistics", section: "access", label: "Delivery and installation access", placeholder: "e.g. loading/parking rules, route from delivery point to room, lift dimensions, access hours, storage and security/key arrangements" },
  { id: "site-access-constraints", section: "access", label: "Other site and installation restrictions", placeholder: "e.g. no floor penetrations, restricted work periods, protected finishes, fire rules or permit requirements" },
] as const;

export type DiscoverySiteField = (typeof DISCOVERY_SITE_FIELDS)[number];
export type DiscoverySiteFieldId = DiscoverySiteField["id"];

export const DISCOVERY_SITE_CONDITION_COUNT = DISCOVERY_SITE_FIELDS.length;

export const DISCOVERY_SITE_SECTIONS = [
  { id: "coordination", label: "Contacts and responsibilities" },
  { id: "room", label: "Room layout, lighting and acoustics" },
  { id: "construction", label: "Building structure and fixings" },
  { id: "infrastructure", label: "Cabling, power and existing AV" },
  { id: "access", label: "Installation access and restrictions" },
] as const;

export const DISCOVERY_SITE_SURVEY_STATUS_OPTIONS = [
  { value: "site-details-recorded", label: "I have added the room details I know" },
  { value: "site-visit-needed", label: "These details need an onsite check" },
  { value: "site-visit-by-others", label: "The facilities or installation team will survey the site" },
] as const;

export type DiscoverySiteFieldApplicability = {
  field: DiscoverySiteField;
  applies: boolean;
  reason?: string;
};

export type DiscoverySiteSurveyApplicability = {
  profile: DiscoveryRoomProfile;
  roomTypeLabel: string;
  knownRoomType: boolean;
  fields: DiscoverySiteFieldApplicability[];
};

export function readDiscoverySiteValue(value: unknown): {
  raw: string;
  status: "empty" | "unknown" | "by-others" | "recorded";
  detail: string;
} {
  const raw = String(value ?? "");
  if (!raw.trim()) return { raw, status: "empty", detail: "" };
  if (raw === DISCOVERY_SITE_UNKNOWN) return { raw, status: "unknown", detail: "" };
  if (raw === DISCOVERY_SITE_BY_OTHERS || raw.startsWith(DISCOVERY_SITE_BY_OTHERS_DETAILS) || /^By others(?:[.:]|$)/i.test(raw)) {
    const detail = raw.startsWith(DISCOVERY_SITE_BY_OTHERS_DETAILS) ? raw.slice(DISCOVERY_SITE_BY_OTHERS_DETAILS.length) : "";
    return { raw, status: "by-others", detail };
  }
  return { raw, status: "recorded", detail: raw };
}

function siteRoomTypeLabel(profile: DiscoveryRoomProfile): string {
  if (profile.roomLabel) return profile.roomLabel;
  const application = profile.application && profile.application !== "not-sure" ? profile.application : "";
  return getFullDiscoveryOptions("opportunity").find(option => option.value === application)?.label ?? "";
}

/**
 * Site fields that do not apply to a room type stay out of the brief's open
 * items and the active survey sections. A named room type is required before a
 * field can be excluded; blank or custom rooms keep the full survey.
 */
export function discoverySiteSurveyApplicability(
  answers: DiscoveryAnswers,
  profileOverride?: DiscoveryRoomProfile,
): DiscoverySiteSurveyApplicability {
  const profile = profileOverride ?? buildDiscoveryRoomProfile(answers);
  const roomTypeLabel = siteRoomTypeLabel(profile);
  const customRoom = profile.environment === "custom-room" || profile.environment === "other";
  const knownRoomType = !customRoom
    && (profile.namedRoom || Boolean(profile.environmentKey) || Boolean(profile.application && profile.application !== "not-sure"));
  if (!knownRoomType) {
    return {
      profile, roomTypeLabel, knownRoomType: false,
      fields: DISCOVERY_SITE_FIELDS.map(field => ({ field, applies: true })),
    };
  }

  const simpleSmallRoom = profile.coverage === "single-small-room"
    || profile.environmentKey === "corporate/huddle"
    || profile.environmentKey === "residential/home-office";
  const complexProject = profile.site.multipleSpaces
    || profile.site.divisibleRoom
    || profile.site.tieredAudience
    || profile.site.performanceSpace
    || profile.site.cinemaSpace
    || profile.site.outdoorArea
    || profile.needs.videoWall
    || profile.needs.videoNetwork
    || profile.needs.distributedDisplays
    || profile.coverage === "multi-room"
    || profile.coverage === "building-wide"
    || profile.site.complexRoomType;
  const audioValues = wmDiscoveryNormaliseAnswerList(answers.audio);
  const explicitNoRoomAudio = audioValues.length > 0
    && audioValues.every(value => value === "no-room-audio" || value === "unknown-audio");
  const hasAudioScope = !explicitNoRoomAudio
    || profile.needs.microphones
    || profile.needs.call
    || profile.needs.recording
    || profile.needs.stream
    || profile.site.outdoorAcousticsRelevant
    || profile.site.performanceSpace
    || profile.site.cinemaSpace;

  const rules: Partial<Record<DiscoverySiteFieldId, { applies: boolean; reason?: string }>> = {
    "site-design-coordination": complexProject
      ? { applies: true }
      : { applies: false, reason: "A single-room local installation does not need separate design coordination." },
    "site-overall-construction": complexProject
      ? { applies: true }
      : { applies: false, reason: "A single-room installation does not need a whole-building construction check." },
    "site-ceiling-construction": complexProject || !simpleSmallRoom
      ? { applies: true }
      : { applies: false, reason: "A small single-room installation does not assume overhead access work." },
    "site-electrical-capacity": complexProject
      ? { applies: true }
      : { applies: false, reason: "A simple single-room installation does not need a separate electrical capacity check." },
    "site-floor-type": complexProject || !simpleSmallRoom
      ? { applies: true }
      : { applies: false, reason: "A small single-room installation assumes no floor-box or raised-floor work." },
    "site-acoustic-noise": profile.needs.audioByOthers
      ? { applies: false, reason: "Audio is provided by others." }
      : hasAudioScope
        ? { applies: true }
        : { applies: false, reason: "No room audio or microphone scope is recorded." },
  };

  return {
    profile, roomTypeLabel, knownRoomType: true,
    fields: DISCOVERY_SITE_FIELDS.map(field => ({
      field,
      applies: rules[field.id]?.applies ?? true,
      ...(rules[field.id]?.reason ? { reason: rules[field.id]!.reason } : {}),
    })),
  };
}

export function hasDiscoverySiteDetails(answers: DiscoveryAnswers, profileOverride?: DiscoveryRoomProfile): boolean {
  const spaceCount = String(answers["physical-space-count"] ?? "").trim();
  const spaceNotes = String(answers["physical-space-notes"] ?? "").trim();
  const spaceFeatures = wmDiscoveryNormaliseAnswerList(answers["physical-space-features"]).filter(Boolean);
  const occupancy = String(answers["room-occupancy"] ?? "").trim();
  const occupancyInferred = occupancy !== ""
    && String(answers["environment-inferred-room-occupancy"] ?? "").trim() === occupancy;
  if (spaceCount || spaceNotes || spaceFeatures.length || (occupancy && !occupancyInferred)) return true;
  if (["room-length", "room-width", "room-height", "room-layout", "room-dimensions"]
    .some(id => String(answers[id] ?? "").trim())) return true;
  const applicability = new Map(discoverySiteSurveyApplicability(answers, profileOverride).fields
    .map(item => [item.field.id as string, item.applies]));
  return DISCOVERY_SITE_FIELDS.some(field => applicability.get(field.id) !== false
    && readDiscoverySiteValue(answers[field.id]).status === "recorded");
}

/** Apply the shared status rules after any edit to spaces, dimensions or site fields. */
export function reconcileDiscoverySiteSurveyStatus(next: DiscoveryAnswers): DiscoveryAnswers {
  const status = String(next["site-survey"] ?? "");
  if (status === "site-visit-needed" || status === "site-visit-by-others") return next;
  if (hasDiscoverySiteDetails(next)) {
    return status === "site-details-recorded" ? next : { ...next, "site-survey": "site-details-recorded" };
  }
  if (status === "site-details-recorded") {
    const cleaned = { ...next };
    delete cleaned["site-survey"];
    return cleaned;
  }
  return next;
}

function pruneSiteFactAnswers(next: DiscoveryAnswers): DiscoveryAnswers {
  const profile = buildDiscoveryRoomProfile(next);
  let changed = false;
  const result: DiscoveryAnswers = { ...next };
  for (const [questionId, answer] of Object.entries(next)) {
    if (typeof answer !== "string" && !Array.isArray(answer)) continue;
    const values = wmDiscoveryNormaliseAnswerList(answer);
    const kept = values.filter(value => discoverySiteFactOptionFits(questionId, value, profile));
    if (kept.length === values.length) continue;
    changed = true;
    if (!kept.length) delete result[questionId];
    else result[questionId] = Array.isArray(answer) ? kept : kept[0];
  }
  return changed ? result : next;
}

export function reconcileDiscoverySiteAnswerUpdate(
  previous: DiscoveryAnswers,
  update: (previous: DiscoveryAnswers) => DiscoveryAnswers,
  changedId = "site-survey",
): DiscoveryAnswers {
  const updated = reconcileDiscoverySiteSurveyStatus(update(previous));
  const reconciled = reconcileOperationalAnswer(previous, applyRecordedSiteCoverage(updated), changedId, false);
  return pruneSiteFactAnswers(reconciled);
}

export function updateDiscoverySiteDetails(
  previous: DiscoveryAnswers,
  update: (previous: DiscoveryAnswers) => DiscoveryAnswers,
): DiscoveryAnswers {
  return reconcileDiscoverySiteAnswerUpdate(previous, update, "site-survey");
}

/** Apply a room-size choice through the same site reconciliation as other space edits. */
export function updateDiscoveryRoomSize(
  previous: DiscoveryAnswers,
  update: (previous: DiscoveryAnswers) => DiscoveryAnswers,
): DiscoveryAnswers {
  return reconcileDiscoverySiteAnswerUpdate(previous, update, "scale");
}

export function updateDiscoverySiteFieldAnswer(previous: DiscoveryAnswers, id: string, value: string): DiscoveryAnswers {
  return updateDiscoverySiteDetails(previous, current => ({ ...current, [id]: value }));
}

export function setDiscoverySiteSurveyStatus(previous: DiscoveryAnswers, value: string): DiscoveryAnswers {
  if (value === "site-details-recorded" && !hasDiscoverySiteDetails(previous)) {
    const cleaned = { ...previous };
    delete cleaned["site-survey"];
    return reconcileDiscoverySiteAnswerUpdate(previous, () => cleaned, "site-survey");
  }
  return reconcileDiscoverySiteAnswerUpdate(previous, current => ({ ...current, "site-survey": value }), "site-survey");
}
