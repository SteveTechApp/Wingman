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

export const SPACE_EXPECTATIONS: Readonly<Record<string, SpaceExpectation>> = Object.freeze({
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
});

export const DESIGN_EXPECTATIONS: Readonly<Record<string, SpaceExpectation>> = Object.freeze({
  // A space's facts describe the reference design it starts from. A second
  // reference for the same space carries its own, because a laptop-first
  // boardroom has two screens, no room computer and one laptop source.
  "corporate-boardroom-laptop-first-matrix": {
    displays: 2,
    network: "local-switching",
    roles: ["participant"],
    sources: ["laptop"],
  },
});

export function designExpectation(templateId: string): SpaceExpectation | undefined {
  return DESIGN_EXPECTATIONS[templateId];
}

export function spaceExpectation(marketId: string, environmentId: string): SpaceExpectation | undefined {
  return SPACE_EXPECTATIONS[`${marketId}/${environmentId}`];
}

const transportNetwork: Record<RoomTransport, SpaceNetwork> = {
  apollo: "local-switching", studio: "local-switching", hdbt: "hdbaset", pods: "hdbaset",
  matrix4: "local-switching", matrix8: "local-switching", hybrid: "local-switching",
  nhd100: "av-over-ip", nhd500: "av-over-ip", nhd600: "av-over-ip", wall: "video-wall",
};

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
