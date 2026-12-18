import type { RoomTemplate } from "./roomTemplates";
import type { RoomTransport } from "./roomTemplateDeployment";
import type { DisplayRole, SourceFamily } from "./roomRoleVocabulary";
import type { TemplateCapability } from "./templateApplicationProfiles";

/**
 * What a room type has to state for its reference design to be checked. Every
 * space states four facts and no more: how many displays it needs, which
 * network family carries them, what those displays are for, and what feeds the
 * room. The count and the network family catch a design built at the wrong
 * scale; the roles and the source families catch one built at the right scale
 * for a different room, which is the failure a count alone cannot see.
 *
 * A fifth fact is stated only where the space's own words settle it: the label
 * and cue are the rep's question, so a space that says "signage", "recording",
 * "hybrid" or "microphones" owes that capability in its design, and one that
 * says nothing of the kind is not compared on it. That keeps the check to what
 * the rep was shown, instead of inventing a feature list for a room.
 *
 * The design must meet every stated fact, and may not add a role, a source
 * family or a capability the space did not name. Everything else about the
 * room — its size, audio, control and layout — is already written in the
 * design, so restating it here would be a second copy that can drift.
 */
export type SpaceNetwork = "local-switching" | "hdbaset" | "av-over-ip" | "video-wall";

export type SpaceExpectation = {
  /** Displays a typical room of this type needs. */
  displays: number;
  /** The network family a typical room of this type uses. */
  network: SpaceNetwork;
  /** What the displays are for. */
  roles: readonly DisplayRole[];
  /** What feeds the room. */
  sources: readonly SourceFamily[];
  /** What the space's wording asks the room to do, where it settles that. */
  capabilities?: readonly TemplateCapability[];
};

export const SPACE_CAPABILITIES: readonly TemplateCapability[] = ["signage", "recording", "uc", "microphones"];

const local = (roles: DisplayRole[], sources: SourceFamily[]): SpaceExpectation =>
  ({ displays: 1, network: "local-switching", roles, sources });

/**
 * One map for every room the check compares. A space key (`market/environment`)
 * states the facts its starting design must meet; a design id states the facts
 * for a second design of the same space, which answers a different room and so
 * carries its own count, roles and sources. A room is described once, under one
 * key, and `spaceExpectationFit` compares those facts with the design's own
 * declared roles, sources, count and transport.
 */
export const ROOM_FACTS: Readonly<Record<string, SpaceExpectation>> = Object.freeze({
  "corporate/huddle": local(["participant"], ["laptop"]),
  "corporate/meeting": {
    displays: 1,
    network: "local-switching",
    roles: ["participant"],
    sources: ["computer", "laptop"],
  },
  "corporate/divisible": {
    displays: 2,
    network: "local-switching",
    roles: ["participant"],
    sources: ["computer", "conferencing", "feed", "laptop"],
    capabilities: ["uc"],
  },
  "corporate/training": {
    displays: 3,
    network: "local-switching",
    roles: ["confidence", "teaching"],
    sources: ["camera", "computer", "conferencing", "laptop"],
    capabilities: ["uc"],
  },
  "corporate/town-hall": {
    displays: 1,
    network: "local-switching",
    roles: ["audience"],
    sources: ["computer", "media-player", "signage"],
  },
  "corporate/reception": {
    displays: 2,
    network: "local-switching",
    roles: ["signage"],
    sources: ["feed", "signage"],
    capabilities: ["signage"],
  },
  "corporate/operations": {
    displays: 20,
    network: "av-over-ip",
    roles: ["dashboard", "operator"],
    sources: ["dashboard", "feed"],
  },
  "corporate/campus": {
    displays: 12,
    network: "av-over-ip",
    roles: ["audience", "signage"],
    sources: ["computer", "feed", "media-player"],
  },

  "education/classroom": {
    displays: 1,
    network: "hdbaset",
    roles: ["teaching"],
    sources: ["computer", "laptop"],
  },
  "education/lecture": {
    displays: 5,
    network: "av-over-ip",
    roles: ["audience", "confidence", "overflow"],
    sources: ["camera", "computer", "feed", "laptop"],
    capabilities: ["recording"],
  },
  "education/school-hall": {
    displays: 1,
    network: "hdbaset",
    roles: ["audience"],
    sources: ["computer", "laptop"],
    capabilities: ["microphones"],
  },
  "education/simulation": {
    displays: 8,
    network: "local-switching",
    roles: ["participant", "teaching"],
    sources: ["camera", "computer", "dashboard"],
  },
  "education/esports": {
    displays: 6,
    network: "av-over-ip",
    roles: ["audience"],
    sources: ["computer"],
  },
  "education/library": {
    displays: 7,
    network: "av-over-ip",
    roles: ["signage"],
    sources: ["feed", "media-player", "signage"],
    capabilities: ["signage"],
  },
  "education/campus": {
    displays: 7,
    network: "av-over-ip",
    roles: ["audience", "signage"],
    sources: ["computer", "feed", "signage"],
  },

  "government/chamber": {
    displays: 4,
    network: "local-switching",
    roles: ["participant", "public"],
    sources: ["camera", "computer", "conferencing"],
    capabilities: ["recording"],
  },
  "government/courtroom": {
    displays: 5,
    network: "local-switching",
    roles: ["operator", "public"],
    sources: ["computer", "conferencing", "feed"],
    capabilities: ["recording"],
  },
  "government/briefing": {
    displays: 5,
    network: "local-switching",
    roles: ["overflow", "participant"],
    sources: ["computer", "conferencing", "feed"],
    capabilities: ["uc"],
  },
  "government/control": {
    displays: 10,
    network: "av-over-ip",
    roles: ["dashboard", "operator"],
    sources: ["computer", "dashboard"],
  },

  "emergency/incident": {
    displays: 2,
    network: "local-switching",
    roles: ["dashboard", "operator"],
    sources: ["camera", "conferencing", "dashboard"],
  },
  "emergency/dispatch": {
    displays: 3,
    network: "local-switching",
    roles: ["dashboard", "operator"],
    sources: ["dashboard", "feed"],
  },
  "emergency/training": {
    displays: 3,
    network: "local-switching",
    roles: ["confidence", "teaching"],
    sources: ["camera", "computer", "conferencing", "laptop"],
  },
  "emergency/station": {
    displays: 1,
    network: "hdbaset",
    roles: ["participant"],
    sources: ["computer", "laptop"],
  },

  "energy/control": {
    displays: 4,
    network: "local-switching",
    roles: ["dashboard"],
    sources: ["dashboard", "media-player"],
  },
  "energy/remote": {
    displays: 8,
    network: "av-over-ip",
    roles: ["dashboard", "operator"],
    sources: ["camera", "dashboard", "feed"],
  },
  "energy/engineering": {
    displays: 1,
    network: "hdbaset",
    roles: ["participant"],
    sources: ["computer", "conferencing", "laptop"],
    capabilities: ["uc"],
  },
  "energy/training": {
    displays: 3,
    network: "local-switching",
    roles: ["confidence", "teaching"],
    sources: ["computer"],
  },

  "manufacturing/production": {
    displays: 4,
    network: "local-switching",
    roles: ["dashboard", "signage"],
    sources: ["dashboard"],
  },
  "manufacturing/operations": {
    displays: 4,
    network: "local-switching",
    roles: ["dashboard", "operator"],
    sources: ["camera", "computer", "dashboard"],
  },
  "manufacturing/quality": {
    displays: 3,
    network: "local-switching",
    roles: ["participant"],
    sources: ["computer"],
  },
  "manufacturing/warehouse": {
    displays: 6,
    network: "local-switching",
    roles: ["signage"],
    sources: ["computer", "dashboard", "signage"],
    capabilities: ["signage"],
  },

  "healthcare/teaching": {
    displays: 3,
    network: "local-switching",
    roles: ["participant", "teaching"],
    sources: ["camera", "computer"],
    capabilities: ["recording"],
  },
  "healthcare/imaging": {
    displays: 3,
    network: "local-switching",
    roles: ["participant"],
    sources: ["computer", "laptop"],
  },
  "healthcare/observation": {
    displays: 5,
    network: "av-over-ip",
    roles: ["audience", "teaching"],
    sources: ["camera", "computer"],
  },
  "healthcare/consultation": local(["participant"], ["laptop"]),
  "healthcare/coordination": {
    displays: 6,
    network: "local-switching",
    roles: ["dashboard", "operator"],
    sources: ["camera", "dashboard", "feed"],
  },
  "healthcare/public": {
    displays: 6,
    network: "local-switching",
    roles: ["public", "signage"],
    sources: ["feed", "signage"],
    capabilities: ["signage"],
  },

  "hospitality/sports": {
    displays: 12,
    network: "av-over-ip",
    roles: ["audience", "signage"],
    sources: ["media-player"],
  },
  "hospitality/restaurant": {
    displays: 6,
    network: "local-switching",
    roles: ["audience", "signage"],
    sources: ["media-player", "signage"],
  },
  "hospitality/hotel": {
    displays: 4,
    network: "local-switching",
    roles: ["audience", "participant"],
    sources: ["computer", "media-player"],
  },
  "hospitality/cinema": local(["audience"], ["media-player"]),
  "hospitality/guest": {
    displays: 6,
    network: "local-switching",
    roles: ["audience", "signage"],
    sources: ["media-player", "signage"],
    capabilities: ["signage"],
  },

  "retail/store": {
    displays: 8,
    network: "local-switching",
    roles: ["signage"],
    sources: ["media-player"],
    capabilities: ["signage"],
  },
  "retail/menu-boards": {
    displays: 8,
    network: "local-switching",
    roles: ["signage"],
    sources: ["media-player"],
    capabilities: ["signage"],
  },
  "retail/experience": {
    displays: 8,
    network: "local-switching",
    roles: ["audience", "signage"],
    sources: ["computer", "media-player"],
  },
  "retail/estate": {
    displays: 24,
    network: "av-over-ip",
    roles: ["signage"],
    sources: ["media-player"],
    capabilities: ["signage"],
  },

  "transport/operations": {
    displays: 6,
    network: "local-switching",
    roles: ["operator", "signage"],
    sources: ["computer", "dashboard", "feed"],
  },
  "transport/passenger": {
    displays: 6,
    network: "local-switching",
    roles: ["public", "signage"],
    sources: ["media-player"],
    capabilities: ["signage"],
  },
  "transport/training": {
    displays: 3,
    network: "local-switching",
    roles: ["confidence", "teaching"],
    sources: ["camera", "computer", "conferencing", "laptop"],
    capabilities: ["recording"],
  },

  "venues/arena": {
    displays: 64,
    network: "av-over-ip",
    roles: ["audience", "signage"],
    sources: ["feed", "signage"],
  },
  "venues/auditorium": {
    displays: 5,
    network: "av-over-ip",
    roles: ["audience", "confidence", "overflow"],
    sources: ["camera", "computer", "media-player"],
    capabilities: ["recording"],
  },
  "venues/worship": {
    displays: 1,
    network: "hdbaset",
    roles: ["audience", "programme"],
    sources: ["computer", "laptop"],
  },
  "venues/event": {
    displays: 4,
    network: "local-switching",
    roles: ["audience", "participant"],
    sources: ["computer", "media-player"],
  },

  "broadcast/studio": {
    displays: 2,
    network: "local-switching",
    roles: ["preview", "programme"],
    sources: ["camera"],
  },
  "broadcast/podcast": {
    displays: 2,
    network: "local-switching",
    roles: ["preview", "programme"],
    sources: ["camera"],
    capabilities: ["microphones", "recording"],
  },
  "broadcast/gallery": {
    displays: 6,
    network: "local-switching",
    roles: ["operator", "preview"],
    sources: ["camera", "computer", "feed"],
  },
  "broadcast/newsroom": {
    displays: 8,
    network: "local-switching",
    roles: ["operator", "programme"],
    sources: ["computer", "feed"],
  },
  "broadcast/edit-review": {
    displays: 2,
    network: "local-switching",
    roles: ["preview", "programme"],
    sources: ["computer", "laptop", "media-player"],
  },

  "residential/living": local(["audience"], ["media-player"]),
  "residential/whole-home": {
    displays: 4,
    network: "local-switching",
    roles: ["audience"],
    sources: ["feed", "media-player"],
  },
  "residential/home-office": local(["participant"], ["laptop"]),

  // A second design for the meeting space: two screens, no room computer and
  // one laptop source, so it is described here rather than in a second map.
  "corporate-boardroom-laptop-first-matrix": {
    displays: 2,
    network: "local-switching",
    roles: ["participant"],
    sources: ["laptop"],
  },
});

/**
 * Reference designs the template library offers before Discovery has an
 * environment for them. They are named here so a new design cannot arrive
 * unnoticed: the spec fails when a design is neither reachable from a space
 * nor listed, and when a listed design gains a space. No fact is written for
 * them, because a design-id key describes a second design of one space, and
 * these answer no space yet.
 */
export const DESIGNS_WITHOUT_SPACE: readonly string[] = Object.freeze([
  "education-lecture-capture-networkhd",
  "retail-lcd-wall-processor",
  "corporate-multi-camera-meeting-bridge",
  "education-flexible-learning-networkhd500",
  "education-hybrid-collaboration-nhd500-dante",
  "education-active-learning-nhd600-local-inputs",
  "hospitality-large-sportsbar-nhd500",
  "hospitality-local-pub-8x8-matrix",
  "hospitality-large-casino-nhd500",
  "hospitality-bingo-club-nhd100-led-wall",
  "government-security-command-nhd100-bridge",
  "government-situation-control-room-nhd600",
  "corporate-experience-centre-networkhd600",
  "corporate-agile-collaboration-zone-networkhd500",
  "education-primary-classroom-interactive-panel",
  "control-room-network-operations-centre-networkhd600",
  "control-room-traffic-management-networkhd500",
  "leisure-gym-fitness-club-networkhd100",
  "transport-airport-lounge-fids-networkhd500",
  "retail-bank-branch-networkhd100",
  "worship-large-auditorium-imag-networkhd600",
  "hospitality-hotel-meeting-room-apollo-hdbaset",
  "emergency-shared-status-networkhd100",
  "energy-visitor-information-matrix",
  "manufacturing-shift-training-hdbaset",
  "sports-coaching-analysis-matrix",
  "sports-esports-review-matrix",
]);

export function designExpectation(templateId: string): SpaceExpectation | undefined {
  return ROOM_FACTS[templateId];
}

export function spaceExpectation(marketId: string, environmentId: string): SpaceExpectation | undefined {
  return ROOM_FACTS[`${marketId}/${environmentId}`];
}

export const transportNetwork: Record<RoomTransport, SpaceNetwork> = {
  apollo: "local-switching", studio: "local-switching", hdbt: "hdbaset", pods: "hdbaset",
  matrix4: "local-switching", matrix8: "local-switching", hybrid: "local-switching",
  nhd100: "av-over-ip", nhd500: "av-over-ip", nhd600: "av-over-ip", wall: "video-wall",
};

/** The network family a design's transport gives it. */
export function designNetwork(template: RoomTemplate): SpaceNetwork {
  return transportNetwork[template.concept?.transport ?? "matrix4"];
}

const distributedHint = /across floors|building-wide|whole building|across the (site|campus|building)|multiple buildings|network boundaries|AV VLAN|central control|distribut/i;
const localHint = /\bone room\b|\bsingle room\b|\bthis room\b|\bin the room\b/i;

/** Whether a hint names a reach across more than one room. */
export function hintNamesAReach(cue: string): boolean {
  return distributedHint.test(cue);
}

/** Whether a hint names one room, by its wording or by the space's own coverage. */
export function hintNamesOneRoom(cue: string, coverage: string | undefined): boolean {
  return localHint.test(cue) || coverage === "single-small-room";
}

/**
 * The purpose hint a rep reads and the network family of the design offered for
 * it must agree. A hint that names a reach across a building cannot sit on a
 * local switcher, and a hint that names one small room cannot sit on a
 * distributed network.
 */
export function hintNetworkConflict(cue: string, coverage: string | undefined, network: SpaceNetwork): string | undefined {
  if (hintNamesAReach(cue) && network !== "av-over-ip") {
    return `hint names a distributed reach but the design is ${network}`;
  }
  if (hintNamesOneRoom(cue, coverage) && network === "av-over-ip") {
    return `hint names one small room but the design is ${network}`;
  }
  return undefined;
}

export type SpaceExpectationFit = {
  displays: number;
  referenceDisplays: number;
  network: SpaceNetwork;
  referenceNetwork: SpaceNetwork;
  displaysDiffer: boolean;
  networkDiffers: boolean;
  missingRoles: DisplayRole[];
  extraRoles: DisplayRole[];
  missingSources: SourceFamily[];
  extraSources: SourceFamily[];
  missingCapabilities: TemplateCapability[];
};

const absent = <T extends string>(declared: readonly T[], design: readonly T[] | undefined) =>
  declared.filter((item) => !(design ?? []).includes(item));

/** How the reference design compares with the four facts the space states. */
export function spaceExpectationFit(expectation: SpaceExpectation, template: RoomTemplate): SpaceExpectationFit {
  const referenceDisplays = template.concept?.outputCount ?? 0;
  const referenceNetwork = transportNetwork[template.concept?.transport ?? "matrix4"];
  const designRoles = template.concept?.roles;
  const designSources = template.concept?.sourceFamilies;
  const declaredCapabilities = expectation.capabilities;
  const designCapabilities = (template.concept?.capabilities ?? [])
    .filter((capability) => SPACE_CAPABILITIES.includes(capability));
  return {
    displays: expectation.displays,
    referenceDisplays,
    network: expectation.network,
    referenceNetwork,
    displaysDiffer: referenceDisplays !== expectation.displays,
    networkDiffers: referenceNetwork !== expectation.network,
    missingRoles: absent(expectation.roles, designRoles),
    extraRoles: absent(designRoles ?? [], expectation.roles),
    missingSources: absent(expectation.sources, designSources),
    extraSources: absent(designSources ?? [], expectation.sources),
    missingCapabilities: absent(declaredCapabilities ?? [], designCapabilities),
  };
}
