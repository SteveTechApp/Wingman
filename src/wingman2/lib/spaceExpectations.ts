import type { RoomTemplate } from "./roomTemplates";
import type { RoomTransport } from "./roomTemplateDeployment";
import type { DisplayRole, SourceFamily } from "./roomRoleVocabulary";

/**
 * What a room type has to state for its reference design to be checked. The
 * count and the network family are declared for every space. The display roles
 * and the source families are declared only where the room type's own
 * description makes the answer clear; where they are declared, the design must
 * meet them.
 *
 * Everything else about the room — its size, audio, control and layout — is
 * already written in the design, so restating it here would be a second copy
 * that can drift.
 */
export type SpaceNetwork = "local-switching" | "hdbaset" | "av-over-ip" | "video-wall";

export type SpaceExpectation = {
  /** Displays a typical room of this type needs. */
  displays: number;
  /** The network family a typical room of this type uses. */
  network: SpaceNetwork;
  /** What the displays are for, where that is not in doubt. */
  roles?: readonly DisplayRole[];
  /** What feeds the room, where that is not in doubt. */
  sources?: readonly SourceFamily[];
};

const local: SpaceExpectation = { displays: 1, network: "local-switching" };

export const SPACE_EXPECTATIONS: Readonly<Record<string, SpaceExpectation>> = Object.freeze({
  "corporate/huddle": local,
  "corporate/meeting": local,
  "corporate/divisible": { displays: 2, network: "local-switching" },
  "corporate/training": { displays: 3, network: "local-switching" },
  "corporate/town-hall": {
    displays: 2,
    network: "av-over-ip",
    roles: ["audience", "overflow"],
    sources: ["computer", "media-player", "signage"],
  },
  "corporate/reception": {
    displays: 2,
    network: "local-switching",
    roles: ["signage"],
    sources: ["feed", "signage"],
  },
  "corporate/operations": { displays: 20, network: "av-over-ip" },
  "corporate/campus": { displays: 12, network: "av-over-ip" },

  "education/classroom": {
    displays: 1,
    network: "hdbaset",
    roles: ["teaching"],
    sources: ["computer", "laptop"],
  },
  "education/lecture": { displays: 5, network: "av-over-ip" },
  "education/school-hall": { displays: 1, network: "hdbaset" },
  "education/simulation": { displays: 8, network: "local-switching" },
  "education/esports": { displays: 6, network: "av-over-ip" },
  "education/campus": {
    displays: 7,
    network: "av-over-ip",
    roles: ["signage"],
    sources: ["feed", "signage"],
  },

  "government/chamber": { displays: 4, network: "local-switching" },
  "government/courtroom": { displays: 5, network: "local-switching" },
  "government/briefing": { displays: 5, network: "local-switching" },
  "government/control": { displays: 10, network: "av-over-ip" },

  "emergency/incident": { displays: 2, network: "local-switching" },
  "emergency/dispatch": { displays: 3, network: "local-switching" },
  "emergency/training": { displays: 3, network: "local-switching" },
  "emergency/station": { displays: 1, network: "hdbaset" },

  "energy/control": { displays: 4, network: "local-switching" },
  "energy/remote": { displays: 8, network: "av-over-ip" },
  "energy/engineering": { displays: 1, network: "hdbaset" },
  "energy/training": { displays: 3, network: "local-switching" },

  "manufacturing/production": { displays: 4, network: "local-switching" },
  "manufacturing/operations": {
    displays: 4,
    network: "local-switching",
    roles: ["operator", "signage"],
    sources: ["dashboard", "signage"],
  },
  "manufacturing/quality": { displays: 3, network: "local-switching" },
  "manufacturing/warehouse": { displays: 6, network: "local-switching" },

  "healthcare/teaching": { displays: 3, network: "local-switching" },
  "healthcare/imaging": { displays: 3, network: "local-switching" },
  "healthcare/observation": { displays: 5, network: "av-over-ip" },
  "healthcare/consultation": local,
  "healthcare/coordination": {
    displays: 6,
    network: "local-switching",
    roles: ["dashboard", "operator"],
    sources: ["dashboard", "feed"],
  },
  "healthcare/public": { displays: 6, network: "local-switching" },

  "hospitality/sports": { displays: 12, network: "av-over-ip" },
  "hospitality/restaurant": { displays: 6, network: "local-switching" },
  "hospitality/hotel": { displays: 4, network: "local-switching" },
  "hospitality/cinema": local,
  "hospitality/guest": {
    displays: 6,
    network: "local-switching",
    roles: ["signage"],
    sources: ["media-player", "signage"],
  },

  "retail/store": { displays: 8, network: "local-switching" },
  "retail/menu-boards": { displays: 8, network: "local-switching" },
  "retail/experience": { displays: 8, network: "local-switching" },
  "retail/estate": { displays: 24, network: "av-over-ip" },

  "transport/operations": { displays: 6, network: "local-switching" },
  "transport/passenger": { displays: 6, network: "local-switching" },
  "transport/training": { displays: 3, network: "local-switching" },

  "venues/arena": { displays: 64, network: "av-over-ip" },
  "venues/auditorium": { displays: 5, network: "av-over-ip" },
  "venues/worship": { displays: 1, network: "hdbaset" },
  "venues/event": { displays: 4, network: "local-switching" },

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
  },
  "broadcast/gallery": { displays: 6, network: "local-switching" },
  "broadcast/newsroom": { displays: 8, network: "local-switching" },
  "broadcast/edit-review": { displays: 2, network: "local-switching" },

  "residential/living": local,
  "residential/whole-home": { displays: 4, network: "local-switching" },
  "residential/home-office": local,
});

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
};

const absent = <T extends string>(declared: readonly T[] | undefined, design: readonly T[] | undefined) =>
  (declared ?? []).filter((item) => !(design ?? []).includes(item));

/** How the reference design compares with the facts the space states. */
export function spaceExpectationFit(expectation: SpaceExpectation, template: RoomTemplate): SpaceExpectationFit {
  const referenceDisplays = template.concept?.outputCount ?? 0;
  const referenceNetwork = transportNetwork[template.concept?.transport ?? "matrix4"];
  const designRoles = template.concept?.roles;
  const designSources = template.concept?.sourceFamilies;
  return {
    displays: expectation.displays,
    referenceDisplays,
    network: expectation.network,
    referenceNetwork,
    displaysDiffer: referenceDisplays !== expectation.displays,
    networkDiffers: referenceNetwork !== expectation.network,
    // A space that states no roles or families is not compared on them.
    missingRoles: absent(expectation.roles, designRoles),
    extraRoles: expectation.roles?.length ? absent(designRoles, expectation.roles) : [],
    missingSources: absent(expectation.sources, designSources),
    extraSources: expectation.sources?.length ? absent(designSources, expectation.sources) : [],
  };
}
