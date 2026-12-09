import type { RoomTemplate } from "./roomTemplates";
import type { RoomTransport } from "./roomTemplateDeployment";

/**
 * The two facts a room type has to state for its reference design to be
 * checked: how many displays such a space needs, and which network family it
 * uses. Everything else about the room — its size, sources, audio, control and
 * layout — is already written in the design itself, so restating it here would
 * be a second copy that can drift.
 *
 * One entry per discovery environment, keyed `<market>/<environment>`. A
 * difference between the entry and the design is declared with the reason it is
 * allowed; the spec fails on a difference with no reason, and on a reason left
 * on a design that now matches.
 */
export type SpaceNetwork = "local-switching" | "hdbaset" | "av-over-ip" | "video-wall";

export type SpaceExpectation = {
  /** Displays a typical room of this type needs. */
  displays: number;
  /** The network family a typical room of this type uses. */
  network: SpaceNetwork;
  /** Why the reference design schedules a different number of displays. */
  countNote?: string;
  /** Why the reference design uses a different network. */
  networkNote?: string;
};

const local: SpaceExpectation = { displays: 1, network: "local-switching" };
const note = (entry: SpaceExpectation, text: string): SpaceExpectation => ({ ...entry, countNote: text });

export const SPACE_EXPECTATIONS: Readonly<Record<string, SpaceExpectation>> = Object.freeze({
  "corporate/huddle": local,
  "corporate/meeting": local,
  "corporate/divisible": note({ displays: 2, network: "local-switching" },
    "The reference design schedules three displays: the two halves and a shared front screen. A typical divisible room has one per half, and the third only where the halves also work together."),
  "corporate/training": { displays: 3, network: "local-switching" },
  "corporate/town-hall": {
    displays: 1,
    network: "av-over-ip",
    countNote: "The reference design is a reception-and-town-hall area with six displays; a town hall normally has one screen sized for the audience and repeats only at overflow.",
    networkNote: "The reference design routes its displays from one local matrix; a larger town hall with overflow spaces shares the source over the network.",
  },
  "corporate/reception": { displays: 2, network: "local-switching" },
  "corporate/operations": { displays: 20, network: "av-over-ip" },
  "corporate/campus": { displays: 12, network: "av-over-ip" },

  "education/classroom": { displays: 1, network: "hdbaset" },
  "education/lecture": { displays: 5, network: "av-over-ip" },
  "education/school-hall": { displays: 1, network: "hdbaset" },
  "education/simulation": { displays: 8, network: "local-switching" },
  "education/esports": { displays: 6, network: "av-over-ip" },
  "education/campus": {
    displays: 7,
    network: "av-over-ip",
    networkNote: "A building-wide learning commons shares content between floors over the network; the reference design is a single-floor matrix of seven zones.",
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
  "manufacturing/operations": { displays: 4, network: "local-switching" },
  "manufacturing/quality": { displays: 3, network: "local-switching" },
  "manufacturing/warehouse": { displays: 6, network: "local-switching" },

  "healthcare/teaching": { displays: 3, network: "local-switching" },
  "healthcare/imaging": { displays: 3, network: "local-switching" },
  "healthcare/observation": { displays: 5, network: "av-over-ip" },
  "healthcare/consultation": local,
  "healthcare/coordination": { displays: 6, network: "local-switching" },
  "healthcare/public": { displays: 6, network: "local-switching" },

  "hospitality/sports": { displays: 12, network: "av-over-ip" },
  "hospitality/restaurant": { displays: 6, network: "local-switching" },
  "hospitality/hotel": { displays: 4, network: "local-switching" },
  "hospitality/cinema": local,
  "hospitality/guest": { displays: 6, network: "local-switching" },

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

  "broadcast/studio": note({ displays: 2, network: "local-switching" },
    "The reference design schedules one programme confidence display; a studio normally adds a preview view at the production desk so the operator sees the next shot as well as the live one."),
  "broadcast/podcast": note({ displays: 2, network: "local-switching" },
    "The reference design schedules one confidence monitor; a content studio normally adds a contributor or preview screen at the control position."),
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
};

/** How the reference design compares with the two facts the space states. */
export function spaceExpectationFit(expectation: SpaceExpectation, template: RoomTemplate): SpaceExpectationFit {
  const referenceDisplays = template.concept?.outputCount ?? 0;
  const referenceNetwork = transportNetwork[template.concept?.transport ?? "matrix4"];
  return {
    displays: expectation.displays,
    referenceDisplays,
    network: expectation.network,
    referenceNetwork,
    displaysDiffer: referenceDisplays !== expectation.displays,
    networkDiffers: referenceNetwork !== expectation.network,
  };
}
