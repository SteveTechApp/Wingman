import { readDiscoveryDisplayRoles } from "./discoveryDisplayRoles";
import { guestLaptopsUseRoomUsb, laptopConnectionMethods, needsLaptopInputStage, usbOwnershipKnown, wirelessDongleRequested, wirelessPresentationWorkflow } from "./discoveryLaptopConnections";
import { isDivisibleRoom, isMultiWayDivisible } from "./discoveryDivisibleRooms";
import { AVOIP_DISPLAY_THRESHOLD } from "./avoipSizing";
// Discovery system design.
//
// A Discovery brief describes a whole room, and a room almost never resolves to
// a single product: an AV-over-IP design needs encoders, decoders and a
// controller; a matrix design needs the matrix and a receiver at each remote
// display; a UC room needs a room core plus a camera and microphones.
//
// The recommendation path previously collapsed the entire brief into one
// `FinderNeedDraft` and asked the selector for candidates. That returns a
// ranked list of ALTERNATIVES for a single slot - twelve products that could
// each be "the" answer - when what the brief actually described was a system
// made of several different products. The multi-product result the user
// expected had nowhere to come from.
//
// This module decomposes the brief into the slots the system needs, so each
// slot can be resolved to its own product. Slots are matched against the
// governed taxonomy (`subClassifications`, `primaryCategory`) rather than
// product prose, for the same reason role resolution is: an application
// mention on a datasheet is not a capability.

import type { StoredDiscoveryBrief } from "../data/projectStore";
import { discoveryNetworkDistributionExcluded, discoveryNetworkDistributionRequested } from "./discoveryNetworkScope";
import { resolveDiscoveryExactCounts, type DiscoveryCount, type DiscoveryExactCounts } from "./discoveryExactCounts";
import { normaliseProjectTopology, type ProjectTransport } from "./projectTopology";
import type { ProductClassificationFacts } from "./productRoleResolution";

export type SystemSlotKind =
  | "avoip-encoder"
  | "avoip-decoder"
  | "avoip-control"
  | "wall-processor"
  | "multiview"
  | "matrix"
  | "presentation-core"
  | "splitter"
  | "extension"
  | "camera"
  | "microphone"
  | "room-audio"
  | "control"
  | "wireless";

export type SystemSlot = {
  kind: SystemSlotKind;
  label: string;
  /** Why this slot exists, in language a non-expert rep can repeat. */
  purpose: string;
  quantity: number;
  /** Which Discovery answers produced this slot - shown as evidence. */
  derivedFrom: string[];
  /** False for slots worth offering but not required by the brief. */
  required: boolean;
  /** Some mandatory system parts are supplied outside the WyreStorm catalogue. */
  supply: "wyrestorm" | "external";
  /** Taxonomy match, not text match. */
  cableRoute?: { transport: ProjectTransport; reach: number };
  minimumInputs?: number;
  match: {
    tokens?: string[];
    primaryCategory?: string[];
    excludeTokens?: string[];
  };
};

export type SystemDesign = {
  architecture: SystemArchitecture;
  architectureReason: string;
  slots: SystemSlot[];
  /** Parts of the design the brief did not answer well enough to size. */
  openQuestions: string[];
};

export type SystemArchitecture =
  | "avoip"
  | "video-wall"
  | "matrix"
  | "presentation"
  | "distribution"
  | "extension"
  | "undetermined";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function lower(value: unknown): string {
  return text(value).toLowerCase();
}

function listText(value: unknown): string {
  if (Array.isArray(value)) return value.map((item) => text(item)).join(" ").toLowerCase();
  return lower(value);
}

/**
 * Counts in a brief arrive as free text ("4", "4 displays", "6-10"). Parse the
 * first integer and treat an unparseable value as unknown rather than 1, so a
 * missing answer becomes an open question instead of a silently undersized
 * system.
 */
export function parseCount(value: unknown): number | null {
  const raw = text(value);
  if (!raw) return null;
  const match = raw.match(/\d+/);
  if (!match) return null;
  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Microphone feeds (or pickup zones) the room has to serve, from the band
 * Discovery captured. A band is a ceiling, so the design sizes for its floor:
 * a 5–8 answer is five feeds until a survey says otherwise.
 */
export function microphoneFeedCount(value: unknown): number | null {
  const raw = text(value).toLowerCase();
  if (!raw || /not yet confirmed|unknown/.test(raw)) return null;
  if (/^one\b/.test(raw)) return 1;
  const plus = raw.match(/(\d+)\s*\+/);
  if (plus) return Number.parseInt(plus[1], 10) || null;
  const band = raw.match(/(\d+)\s*(?:[-–—]|to)\s*\d+/);
  if (band) return Number.parseInt(band[1], 10) || null;
  return parseCount(raw);
}

export function discoveryUsesMirroredDisplays(room: Record<string, unknown>): boolean {
  const behaviour = `${listText(room.displayBehaviourSelection)} ${listText(room.displayBehaviour)}`;
  return /same.content|same picture|repeat the primary picture|room.wide.visibility|overflow.viewing|repeater screens|\bmirror/.test(behaviour) &&
    !/independent.routing|different content|multiview|several sources on one output/.test(behaviour);
}

export function discoveryUsesIndependentDisplays(room: Record<string, unknown>): boolean {
  return /independent.routing|different content by display|any source to any display/.test(
    `${listText(room.displayBehaviourSelection)} ${listText(room.displayBehaviour)}`,
  );
}

/**
 * A network sentence that explicitly keeps video local.
 *
 * The higher-education case reads distribution out of the free-text network
 * answer, but that same answer can say the opposite: "No dedicated AV network;
 * all HDMI local" used to match the dedicated-network cue and quote an AVoIP
 * system for a local room. A negation without an all-local cue is not enough
 * ("no dedicated network, but share the corporate LAN" can still distribute),
 * so only an all/only-local statement suppresses the narrative cue.
 */
const DISTRIBUTION_CUE = /networkhd|av[ -]over[ -]ip|avoip|distributed (?:av|video|sources|routing|endpoints|feeds)|dedicated (?:managed )?av (?:lan|network)|corporate av (?:vlan|network)|campus[^.]{0,30}\bdistribut/;

function networkNarrativeIsLocal(room: Record<string, unknown>): boolean {
  const narrative = lower(room.network);
  if (!narrative) return false;
  const allLocal = /\b(?:all|entirely|only)\b[^.;]{0,30}\b(?:hdmi|local)\b/.test(narrative)
    && !/\bnot\s+(?:all|entirely)\b/.test(narrative);
  const noNetworkAndLocal = /\b(?:no|not|without)\b[^.;]{0,30}\b(?:dedicated\s+)?(?:av|a\/v)\b[^.;]{0,25}\b(?:network|lan|vlan)\b[^.;]{0,30}\b(?:local|hdmi)\b/.test(narrative);
  return allLocal || noNetworkAndLocal;
}

function countForSizing(entry: DiscoveryCount | undefined, fallbackRaw: unknown): number | null {
  if (entry) {
    if (entry.source === "conflict") return null;
    if (entry.count !== null) return entry.count;
  }
  return parseCount(fallbackRaw);
}

function decideArchitecture(room: Record<string, unknown>, wallIsMainSystem?: boolean, counts?: DiscoveryExactCounts): { architecture: SystemArchitecture; reason: string } {
  const blob = [
    lower(room.application),
    lower(room.outcome),
    lower(room.displayBehaviour),
    lower(room.primaryDisplayArrangement),
    listText(room.devices),
  ].join(" ");
  const networkBlob = lower(room.network);

  const displays = countForSizing(counts?.displays, room.displayCount);
  const sources = countForSizing(counts?.sources, room.sourceCount);

  if (wallIsMainSystem ?? /video[ -]?wall|led wall/.test(blob)) {
    return { architecture: "video-wall", reason: "The brief describes a video wall or LED wall." };
  }

  const networkRequestsDistribution = !networkNarrativeIsLocal(room) && DISTRIBUTION_CUE.test(networkBlob);
  if (!discoveryNetworkDistributionExcluded(room) &&
      (discoveryNetworkDistributionRequested(room) ||
        DISTRIBUTION_CUE.test(blob) ||
        networkRequestsDistribution ||
        [room.avoipProfile, room.avoipSeriesHint].some(value => text(value) && !/unknown|not agreed/.test(lower(value))))) {
    return {
      architecture: "avoip",
      reason: "The brief describes distributed or AV-over-IP routing.",
    };
  }

  if (displays !== null && displays > 1 &&
    (discoveryUsesMirroredDisplays(room) || (sources === 1 && !discoveryUsesIndependentDisplays(room)))) {
    return { architecture: "distribution", reason: `One shared picture feeds ${displays} displays.` };
  }

  if (displays !== null && displays > 1 && ((sources ?? 0) > 1 || discoveryUsesIndependentDisplays(room))) {
    return {
      architecture: "matrix",
      reason: discoveryUsesIndependentDisplays(room)
        ? `The brief calls for independent routing to ${displays} displays.`
        : `The brief captures ${sources} sources to ${displays} displays. Confirm how they should route.`,
    };
  }

  if (sources !== null && sources > 1) {
    return {
      architecture: "presentation",
      reason: `The brief captures ${sources} sources sharing one display, which needs switching at the room.`,
    };
  }

  if (sources === 1 && displays === 1) {
    return {
      architecture: "extension",
      reason: "The brief describes a single source and display, so the requirement is getting the signal there.",
    };
  }

  return {
    architecture: "undetermined",
    reason: "The brief does not yet capture enough about sources and displays to fix the system shape.",
  };
}

function needsExtension(room: Record<string, unknown>): boolean {
  const run = `${lower(room.cableRun)} ${lower(room.longestRun)}`;
  if (!run.trim()) return false;
  // Anything expressed in metres beyond a short in-room run, or described in
  // words as a long run, means the signal cannot go direct on HDMI.
  const metres = run.match(/(\d+)\s*m/);
  if (metres && Number.parseInt(metres[1], 10) > 10) return true;
  return /long|remote|another room|floor|building|100m|70m|50m/.test(run);
}

/**
 * Decompose a Discovery brief into the set of products the described system
 * actually needs. Pure and deterministic so it can be tested against briefs
 * directly.
 */
export function buildSystemDesign(brief: StoredDiscoveryBrief | null): SystemDesign {
  const room = asRecord(brief?.roomModel);
  const noNetworkDistribution = discoveryNetworkDistributionExcluded(room);
  const configuredVideowall = asRecord(room.configuredVideowall);
  const configuredLedAnswers = asRecord(configuredVideowall.ledAnswers);
  const displayRoles = readDiscoveryDisplayRoles(brief?.discoveryAnswers ?? {});
  const roleWalls = displayRoles.filter(role => role.wall);
  const wallIsMainSystem = displayRoles.length ? roleWalls.length === 1 && displayRoles.length === 1 : undefined;
  const exactCountsResult = resolveDiscoveryExactCounts({
    answers: brief?.discoveryAnswers as Record<string, unknown> | undefined,
    roomModel: room,
  });
  const exactCounts = exactCountsResult.counts;
  const { architecture, reason } = decideArchitecture(room, wallIsMainSystem, exactCounts);

  const slots: SystemSlot[] = [];
  const openQuestions: string[] = [...exactCountsResult.conflicts];
  if (architecture === "avoip" && [brief?.discoveryAnswers?.usb].flat().includes("usb3-high-bandwidth-path")) {
    openQuestions.push("Qualify a separate USB 3.x path from each high-bandwidth peripheral to its host. Confirm device format, data rate, transfer type, power and installed distance before specifying transport.");
  }

  const sources = countForSizing(exactCounts.sources, room.sourceCount);
  const displays = countForSizing(exactCounts.displays, room.displayCount);
  const primaryDisplayArrangement = lower(room.primaryDisplayArrangement);
  const inferredWallType = /\bled\b|direct[- ]view/.test(primaryDisplayArrangement)
    ? "led"
    : /\blcd\b/.test(primaryDisplayArrangement) ? "lcd" : "";
  const wallTechnology = brief?.discoveryAnswers?.["video-wall-technology"];
  const governedWallType = wallTechnology === "direct-view-led" ? "led" : wallTechnology === "lcd-array" ? "lcd" : "";
  const wallType = lower(room.wallType || configuredVideowall.wallType || governedWallType || inferredWallType);
  const audioDesign = asRecord(room.audioDesign);
  const switcherAudioFeed = text(audioDesign.audioFeed);
  const switcherAudioHandoff = text(audioDesign.signalPath);
  const audioByOthers = /by others|separate audio system/.test([
    lower(room.audioPath),
    lower(room.audioNeeds),
    lower(audioDesign.direction),
    lower(audioDesign.zoning),
  ].join(" "));
  const wallBehaviour = `${lower(room.displayBehaviour)} ${lower(configuredLedAnswers.behaviour)}`;
  const sourceLocation = `${lower(room.sourceLocation)} ${lower(configuredLedAnswers.sourceLocation)} ${listText(room.devices)} ${listText(room.sourceTypes)}`;

  const sourceEvidence = sources !== null ? `Sources captured: ${sources}` : "Source count not captured";
  const displayEvidence = displays !== null ? `Displays captured: ${displays}` : "Display count not captured";

  for (const wall of roleWalls) {
    if (!wallIsMainSystem) openQuestions.push(`Confirm the ${wall.label} processor, input formats and canvas layout as part of the room design.`);
  }
  if (sources === null) openQuestions.push("How many sources need to reach the screens?");
  if (displays === null) openQuestions.push("How many displays does the room have?");
  if (!noNetworkDistribution && architecture !== "avoip" && displays !== null && displays > AVOIP_DISPLAY_THRESHOLD) {
    openQuestions.push(`Evaluate AV over IP for ${displays} displays if distance, routing or expansion warrants it.`);
  }
  if (audioByOthers && (!switcherAudioFeed || switcherAudioFeed === "switcher-feed-unknown")) {
    openQuestions.push("Confirm which audio feed video switching must provide to the separate audio system.");
  }

  const laptopMethods = laptopConnectionMethods(room);
  const laptopInputRequired = needsLaptopInputStage(laptopMethods);
  if (laptopMethods.mst) {
    openQuestions.push("Confirm laptop and display MST support, then map each independent desktop output to its destination. If sent over AV-over-IP, each independently routed HDMI feed needs its own encoder input. USB-C MST is display routing, not USB device switching.");
  }
  const fixedRoomDevices = (Array.isArray(room.fixedRoomDevices) ? room.fixedRoomDevices : []).map(text).filter(Boolean);
  const visitorByodDevices = (Array.isArray(room.visitorByodDevices) ? room.visitorByodDevices : []).map(text).filter(Boolean);
  const wirelessWorkflow = wirelessPresentationWorkflow(room);
  const wirelessDongle = wirelessDongleRequested(room);
  const hasUsbOwnership = usbOwnershipKnown(room);
  if (wirelessWorkflow === "uc") {
    openQuestions.push("Wireless UC/BYOM: confirm a compatible wireless host core (for example SW-640L-TX-W or SW-620-TX-W), which fixed room USB devices the visiting laptop uses, USB bandwidth and host takeover/return, and whether a dongle workflow such as APO-DG2 is required. APO-DG2 is a dongle accessory, not a standalone receiver.");
  } else if (wirelessWorkflow === "unconfirmed") {
    openQuestions.push("Confirm whether wireless sharing is presentation-only or wireless UC/BYOM (visitor laptop uses the room camera, microphone or speakers), and whether a compatible dongle workflow such as APO-DG2 is required.");
  }
  if (laptopInputRequired && fixedRoomDevices.length && !hasUsbOwnership) {
    openQuestions.push("Confirm which fixed room USB devices the visiting laptop uses, who owns them, and how the host takes over and returns them on disconnect. USB-C MST is display routing, not USB device switching.");
  }
  if (visitorByodDevices.length && fixedRoomDevices.length && !hasUsbOwnership && architecture !== "presentation" && architecture !== "distribution") {
    openQuestions.push("Fixed room devices and visitor BYOD devices are both recorded. Confirm their connections, whether visitor laptops use fixed room USB peripherals, and what additional hardware or control logic is required.");
  }
  if (laptopInputRequired && architecture !== "presentation" && architecture !== "distribution") {
    slots.push({
      kind: "presentation-core",
      label: "Laptop input stage",
      purpose: "Handles the selected laptop connections and supplies the downstream system with video.",
      quantity: 1,
      derivedFrom: ["Laptop connection choices captured in Discovery"],
      required: true,
      supply: "wyrestorm",
      match: { tokens: ["presentation-switcher", "source-switcher", "switcher", "matrix", "wireless-presentation"] },
    });
  }

  switch (architecture) {
    case "avoip":
      slots.push({
        kind: "avoip-encoder",
        label: "Source encoder",
        purpose: "Puts each source onto the AV network so any display can show it.",
        quantity: sources ?? 1,
        derivedFrom: [sourceEvidence, reason],
        required: true,
        supply: "wyrestorm",
        match: { tokens: ["encoder", "transceiver"], excludeTokens: ["decoder"] },
      });
      slots.push({
        kind: "avoip-decoder",
        label: "Display decoder",
        purpose: "Takes the chosen source off the network and drives one screen.",
        quantity: displays ?? 1,
        derivedFrom: [displayEvidence, reason],
        required: true,
        supply: "wyrestorm",
        match: { tokens: ["decoder"], excludeTokens: ["encoder"] },
      });
      slots.push({
        kind: "avoip-control",
        label: "AV-over-IP controller",
        purpose: "Runs the routing: without it the encoders and decoders have nothing telling them what to show.",
        quantity: 1,
        derivedFrom: ["Every NetworkHD system needs a controller"],
        required: true,
        supply: "wyrestorm",
        // A managed AV switch is network infrastructure, not the NetworkHD
        // system controller. Keep it out of this mandatory controller slot.
        match: { tokens: ["networkhd-control", "controller"], excludeTokens: ["avoip-infrastructure", "network-switch"] },
      });
      break;

    case "video-wall":
      if (wallType === "led" || /direct-view led/.test(lower(room.wallTechnology))) {
        const usesDistributedSources = !noNetworkDistribution && /distributed|remote|network/.test(sourceLocation);
        const needsComposition = /multiview|multi.view|multi.source.canvas|custom.windows|several (?:live )?sources|simultaneous|multiple (?:live )?(?:sources|windows)/.test(wallBehaviour);

        if (usesDistributedSources) {
          slots.push({
            kind: "avoip-encoder",
            label: "Source encoders",
            purpose: "Put each remote or networked source onto the AV network so it can reach the wall.",
            quantity: sources ?? 1,
            derivedFrom: [sourceEvidence, "Sources are distributed or include remote-room feeds"],
            required: true,
            supply: "wyrestorm",
            match: { tokens: ["encoder", "transceiver"], excludeTokens: ["decoder"] },
          });
          slots.push({
            kind: needsComposition ? "multiview" : "avoip-decoder",
            label: needsComposition ? "Multiview decoder" : "Wall-feed decoder",
            purpose: needsComposition
              ? "Receives the selected network sources and composes the operator's layout into one wall feed."
              : "Takes the selected source off the AV network and provides the feed for the LED processor.",
            quantity: 1,
            derivedFrom: [wallBehaviour || "One composed feed is required at the wall"],
            required: true,
            supply: "wyrestorm",
            match: needsComposition
              ? { tokens: ["multiview-processor", "decoder"] }
              : { tokens: ["decoder"], excludeTokens: ["encoder"] },
          });
          slots.push({
            kind: "avoip-control",
            label: "AV-over-IP controller",
            purpose: "Discovers the endpoints and runs source routing; the networked system cannot operate without it.",
            quantity: 1,
            derivedFrom: ["Every NetworkHD system needs a controller"],
            required: true,
            supply: "wyrestorm",
            match: { tokens: ["networkhd-control", "controller"], excludeTokens: ["avoip-infrastructure", "network-switch"] },
          });
        } else if (needsComposition) {
          slots.push({
            kind: "multiview",
            label: "Source composition / multiview",
            purpose: "Combines the required live sources into one composed feed before the LED processor.",
            quantity: 1,
            derivedFrom: [wallBehaviour || sourceEvidence],
            required: true,
            supply: "wyrestorm",
            match: { tokens: ["multiview-processor"], primaryCategory: ["Video Processing"] },
          });
        } else if ((sources ?? 0) > 1 && !laptopInputRequired) {
          slots.push({
            kind: "presentation-core", label: "Wall source switcher",
            purpose: "Selects one source at a time for the LED processor.",
            quantity: 1, required: true, supply: "wyrestorm", derivedFrom: [sourceEvidence],
            minimumInputs: sources ?? undefined,
            match: { tokens: ["source-switcher", "switcher", "matrix"] },
          });
        }

        slots.push({
          kind: "wall-processor",
          label: "LED processor / controller",
          purpose: "Maps the incoming canvas to the LED cabinets and performs the final wall processing.",
          quantity: 1,
          derivedFrom: ["Mandatory for every direct-view LED wall"],
          required: true,
          supply: "external",
          match: { tokens: ["external-led-processor"] },
        });
      } else {
        slots.push({
          kind: "wall-processor",
          label: "Video wall processor",
          purpose: "Spreads one picture across the group of screens and holds the layout.",
          quantity: 1,
          derivedFrom: [reason],
          required: true,
          supply: "wyrestorm",
          match: { tokens: ["video-wall", "multiview-processor"], primaryCategory: ["Video Processing"] },
        });
      }
      break;

    case "matrix":
      slots.push({
        kind: "matrix",
        label: "Matrix switcher",
        purpose: "Routes any source to any display, which is what having several of both requires.",
        quantity: 1,
        derivedFrom: [sourceEvidence, displayEvidence, reason],
        required: true,
        supply: "wyrestorm",
        match: { tokens: ["matrix"] },
      });
      break;

    case "distribution":
      if (laptopInputRequired || (sources ?? 0) > 1) {
        slots.push({
          kind: "presentation-core", label: "Source switcher",
          purpose: "Selects one source to show on all displays.",
          quantity: 1, required: true, supply: "wyrestorm", derivedFrom: [sourceEvidence],
          minimumInputs: sources !== null && sources > 1 ? sources : undefined,
          match: { tokens: ["presentation-switcher", "source-switcher", "switcher", "matrix", "wireless-presentation"] },
        });
      }
      slots.push({
        kind: "splitter", label: "Video distribution amplifier",
        purpose: "Sends the same selected picture to each display.",
        quantity: 1, required: true, supply: "wyrestorm", derivedFrom: [displayEvidence, reason],
        match: { tokens: ["splitter", "distribution-amplifier"] },
      });
      break;

    case "presentation":
      slots.push({
        kind: "presentation-core",
        label: "Presentation switcher",
        purpose: "Gives the room one place to connect and puts the chosen source on the screen.",
        quantity: 1,
        minimumInputs: sources ?? undefined,
        derivedFrom: [sourceEvidence, reason],
        required: true,
        supply: "wyrestorm",
        match: { tokens: laptopInputRequired
          ? ["presentation-switcher", "source-switcher", "switcher", "matrix", "wireless-presentation"]
          : ["presentation-switcher", "source-switcher", "switcher"] },
      });
      break;

    case "extension":
    case "undetermined":
      break;
  }

  // Extension is additive, not exclusive: a matrix or presentation system still
  // needs a receiver at each display that is too far for a direct cable. This
  // is the most commonly forgotten line on a quote.
  const topology = normaliseProjectTopology(brief?.topology ?? room.topology);
  const operatingModes = topology.operatingModes ?? [];
  const closedModes = operatingModes.filter(mode => mode.partitionState === "closed");
  const openModes = operatingModes.filter(mode => mode.partitionState === "open");
  const environmentAnswers = Array.isArray(brief?.discoveryAnswers?.environment)
    ? (brief?.discoveryAnswers?.environment as unknown[])
    : [brief?.discoveryAnswers?.environment];
  const divisibleRoom = isDivisibleRoom({
    environment: environmentAnswers,
    roomText: [
      lower(room.physicalRoomType), lower(room.spaceFeatures), lower(room.spaceNotes), lower(room.roomDecisionSummary), lower(room.application),
    ].join(" "),
    operatingModes,
  });
  if (divisibleRoom) {
    if (!openModes.length || !closedModes.length) {
      openQuestions.push("Record every operating mode for the divisible room — each separate partition (partition closed) and the combined room (partition open) — and confirm which sources, displays, USB hosts and audio zones are active in each mode.");
    } else {
      const multiWay = isMultiWayDivisible(operatingModes);
      openQuestions.push(multiWay
        ? "Multi-way divisible room: map video, USB, audio and control for every individual partition and every combined state; each partition needs its own source/display/USB path and isolation, with one partition-state interlock and control preset per mode."
        : "Divisible room modes are recorded: verify source, display, USB and audio isolation in each separated mode and shared routing in combined mode; include a control preset and partition-state interlock for every mode.");
    }
  }
  const switchingSlot = slots.find(slot => slot.kind === "matrix")
    ?? [...slots].reverse().find(slot => slot.kind === "presentation-core");
  if (switchingSlot) {
    if (fixedRoomDevices.length || visitorByodDevices.length) {
      switchingSlot.derivedFrom.push(`Device scope: fixed room devices [${fixedRoomDevices.join(", ") || "none listed"}]; visitor BYOD devices [${visitorByodDevices.join(", ") || "none listed"}]`);
    }
    if (wirelessWorkflow !== "none") {
      const workflow = wirelessWorkflow === "uc"
        ? "wireless UC/BYOM using room USB peripherals"
        : wirelessWorkflow === "presentation"
          ? "presentation-only wireless sharing"
          : "wireless sharing with UC/BYOM not yet confirmed";
      switchingSlot.derivedFrom.push(`Wireless workflow: ${workflow}${wirelessDongle ? "; plug-in dongle requested (APO-DG2 is a dongle accessory, not a standalone receiver)" : ""}`);
    }
    if (guestLaptopsUseRoomUsb(room)) switchingSlot.derivedFrom.push("Visitor laptops use fixed room USB devices; select a core with switched USB host/device ports separate from video routing");
  }
  const possibleExtensionRoutes = topology.connections.filter(route => route.services.includes("video") &&
    !route.services.includes("av-over-ip") && ["hdbaset-2", "hdbaset-3", "fibre-mm", "fibre-sm"].includes(route.transport));
  const extensionRoutes = possibleExtensionRoutes.filter(route => route.generatedByDiscovery !== true || route.lengthMode === "confirmed");
  if (possibleExtensionRoutes.length > extensionRoutes.length) {
    openQuestions.push("Place the video endpoints and estimate the installed routes to size extension equipment.");
  }
  const transports = new Set(extensionRoutes.map(route => route.transport));
  const routeTransport = extensionRoutes[0]?.transport;
  const routeReach = Math.max(0, ...extensionRoutes.map(route => route.lengthMetres ?? 0));
  const allLengthsCaptured = extensionRoutes.every(route => route.lengthMode !== "unknown" && route.lengthMetres !== undefined);
  const legacyExtension = !topology.connections.length && needsExtension(room);
  if (transports.size > 1 || !allLengthsCaptured || routeTransport?.startsWith("fibre")) {
    openQuestions.push("Verify each extension route’s length, transport and equipment before selecting hardware.");
  } else if (legacyExtension || (routeTransport && routeReach > 0)) {
    slots.push({
      kind: "extension",
      label: "Video route extension",
      purpose: "Provide the selected extension for each planned physical video segment.",
      quantity: legacyExtension && (architecture === "matrix" || architecture === "presentation" || architecture === "distribution") ? displays ?? 1 : extensionRoutes.length || 1,
      derivedFrom: [legacyExtension
        ? `Cable run captured: ${text(room.cableRun) || text(room.longestRun)}`
        : `${extensionRoutes.length} video routes, longest installed estimate ${routeReach} m`],
      required: true,
      supply: "wyrestorm",
      cableRoute: routeTransport ? { transport: routeTransport, reach: routeReach } : undefined,
      match: { tokens: ["extender", "hdbaset"], excludeTokens: ["matrix"] },
    });
  } else if (architecture === "extension") {
    openQuestions.push("Confirm the installed video route length and transport between the two equipment positions.");
  }

  const ucRequirement = `${lower(room.unifiedCommunicationsRequirement)} ${lower(room.ucPurpose)} ${lower(room.conferencingPlatform)}`;
  const isUc = /yes|teams|zoom|meet|video call|conferenc|hybrid|byom/.test(ucRequirement);

  if ((isUc || text(room.cameraNeeds)) && !/no camera/.test(lower(room.cameraNeeds))) {
    slots.push({
      kind: "camera",
      label: "Room camera",
      purpose: isUc ? "Shows the people in the room to the far end of the call." : "Captures the room for the selected video workflow.",
      quantity: parseCount(room.cameraCount) ?? 1,
      derivedFrom: [
        text(room.cameraNeeds) ? `Camera requirement: ${text(room.cameraNeeds)}` : "Room is used for calls",
        ...(Array.isArray(room.cameraRouting) ? room.cameraRouting.map(text).filter(Boolean) : []),
      ],
      required: Boolean(text(room.cameraNeeds)) || isUc,
      supply: "wyrestorm",
      match: { tokens: ["camera", "ptz"], primaryCategory: ["Camera / Capture"] },
    });
  }

  if (Array.isArray(room.cameraTypes) && room.cameraTypes.some(value => value !== "no-camera-source")) {
    openQuestions.push("Verify camera formats, positions and bridge capacity for every intended destination.");
  }
  const microphoneFeeds = exactCounts.microphones.source === "conflict"
    ? null
    : exactCounts.microphones.count !== null
      ? exactCounts.microphones.count
      : microphoneFeedCount(room.microphoneCount);
  if (!audioByOthers && (isUc || text(room.microphoneNeeds)) && !/no microphones/.test(lower(room.microphoneNeeds))) {
    slots.push({
      kind: "microphone",
      label: "Room microphone",
      purpose: "Picks up people in the room clearly - the most common complaint on a call is not being heard.",
      // One device per microphone role. The captured feed count is a
      // requirement on that device, not a device count: the catalogue's pickup
      // units are all-in-ones and arrays, so multiplying one per feed would
      // quote five speakerphones for a room with five pickup zones.
      quantity: 1,
      derivedFrom: [
        text(room.microphoneNeeds) ? `Microphone requirement: ${text(room.microphoneNeeds)}` : "Room is used for calls",
        microphoneFeeds ? `Microphone feeds captured: ${exactCounts.microphones.exact !== undefined ? exactCounts.microphones.exact : text(room.microphoneCount) || exactCounts.microphones.count}` : "",
      ].filter((line): line is string => Boolean(line)),
      required: Boolean(text(room.microphoneNeeds)) || isUc,
      supply: "wyrestorm",
      match: { tokens: ["microphone", "speakerphone"] },
    });
    if (microphoneFeeds == null) {
      openQuestions.push("How many microphone feeds or pickup zones does the room need?");
    }
  }

  const audioNeed = `${lower(room.audioNeeds)} ${lower(room.audioPath)}`.replace(/the screens[’'] own speakers/g, "");
  if (!audioByOthers && /amplif|speaker|reinforc|ceiling|dsp|dante|program audio|room audio/.test(audioNeed)) {
    slots.push({
      kind: "room-audio",
      label: "Room audio",
      purpose: "Drives the room's speakers so everyone can hear the source and the far end.",
      quantity: 1,
      // The route is what makes the room-audio slot specific: which feed the
      // amplifier or DSP is being asked to play, in the rep's own words.
      derivedFrom: [
        `Audio requirement: ${text(room.audioNeeds) || text(room.audioPath)}`,
        ...(text(room.audioRoute) ? [`Programme audio route: ${text(room.audioRoute)}`] : []),
      ],
      required: true,
      supply: "wyrestorm",
      match: { tokens: ["amplifier", "dsp"], primaryCategory: ["Audio"], excludeTokens: ["microphone", "speakerphone"] },
    });
  }

  const controlNeed = listText(room.controlNeeds);
  const thirdPartyNegated = /\b(?:no|not|without)\b[^.;]{0,30}\bthird[- ]party\b/i.test(controlNeed);
  const controlByOthers = (!thirdPartyNegated && /third[- ]party/.test(controlNeed))
    || /supplied by others|by others|owner[- ]supplied|customer[- ]supplied|not in scope|out of scope|excluded/.test(controlNeed);
  // A named physical interface is a product requirement; "room control" or
  // "lectern control" is not. Those generic phrases are already satisfied by
  // the matrix/AV-over-IP control role, and treating them as a separate keypad
  // double-counts control in otherwise complete BOMs. Only an explicit touch,
  // keypad, button or panel request earns a control slot here.
  const modeControlNeeded = divisibleRoom
    && /presets|modes|layout|routing|touch|keypad|control panel|button/i.test(`${controlNeed} ${listText(room.controlOperations)}`);
  const needsControlSurface = !controlByOthers &&
    (/touch|keypad|button panel|control panel/.test(controlNeed) || modeControlNeeded) &&
    !/\bnone\b|not required|without control|\bno (?:room |separate |dedicated |physical )?(?:control|touch panel|keypad)\b/i.test(controlNeed);
  if (needsControlSurface) {
    slots.push({
      kind: "control",
      label: "Room control interface",
      purpose: "Gives the presenter or staff one fixed way to select sources and start the room, so the system is usable without a laptop.",
      quantity: 1,
      derivedFrom: [
        `Control requirement: ${text(room.controlNeeds)}`,
        ...(divisibleRoom ? ["Divisible room: one control preset and partition-state interlock per separate and combined operating mode"] : []),
      ],
      required: true,
      supply: "wyrestorm",
      match: { tokens: ["control", "keypad"], excludeTokens: ["networkhd-control", "controller", "avoip-infrastructure"] },
    });
  }
  if (controlByOthers) {
    openQuestions.push("Verify the room control interface, integration ownership and controlled devices before selecting equipment.");
  }

  // Audio by others still leaves a video-side handoff. Carry the selected feed
  // with the switching role so it remains visible without creating a separate
  // audio-system product requirement.
  if (audioByOthers && switcherAudioFeed && switcherAudioFeed !== "switcher-feed-unknown") {
    const switchingSlot = slots.find((slot) => ["matrix", "presentation-core", "wall-processor", "multiview"].includes(slot.kind))
      ?? slots.find((slot) => ["avoip-encoder", "avoip-decoder", "extension"].includes(slot.kind));
    if (switchingSlot) {
      switchingSlot.derivedFrom.push(`Switcher audio handoff: ${switcherAudioHandoff || switcherAudioFeed}`);
    } else {
      openQuestions.push("Carry the confirmed audio feed into the video-switching product selection.");
    }
  }

  return { architecture, architectureReason: reason, slots, openQuestions };
}

/**
 * Does a product satisfy this slot? Answered from the governed taxonomy only.
 * A product with no classification cannot be silently accepted into a BoM.
 */
export function productMatchesSlot(
  classification: ProductClassificationFacts | undefined,
  slot: SystemSlot,
): boolean {
  if (!classification) return false;

  const tokens = new Set((classification.subClassifications ?? []).map((token) => token.trim().toLowerCase()));

  if (slot.match.excludeTokens?.some((token) => tokens.has(token))) return false;

  if (slot.match.tokens?.some((token) => tokens.has(token))) return true;

  const primary = classification.primaryCategory?.trim() ?? "";
  return Boolean(slot.match.primaryCategory?.includes(primary));
}

/**
 * Detect UC all-in-one products that cover multiple system roles (camera,
 * microphone, speaker) in a single device.  When a product's classification
 * signals it is a complete UC room endpoint — a video bar or speakerphone
 * with built-in camera, microphone and speaker — assigning it to one slot
 * should suppress the separate camera, microphone and room-audio slots to
 * avoid recommending redundant equipment.
 *
 * Detection uses three governed signals:
 *  1. subClassifications include both "camera" and "video-bar" (video bar),
 *     OR both "speakerphone" and a UC primary category (speakerphone)
 *  2. primaryCategory is "Unified Communications"
 *  3. systemRole contains UC-oriented phrasing
 */
export function ucAllInOneCoverage(
  classification: ProductClassificationFacts | undefined,
): Set<string> | null {
  if (!classification) return null;

  const tokens = new Set((classification.subClassifications ?? []).map((t) => t.trim().toLowerCase()));
  const primary = (classification.primaryCategory ?? "").toLowerCase();
  const systemRole = (classification.systemRole ?? "").toLowerCase();
  const isUc = primary.includes("unified communications") || /\buc\b/.test(systemRole);

  if (!isUc) return null;

  // A video bar (camera + video-bar tokens) covers camera, microphone and audio.
  if (tokens.has("camera") && tokens.has("video-bar")) {
    return new Set(["camera", "microphone", "room-audio"]);
  }

  // A speakerphone covers microphone and audio.  It does NOT cover camera.
  if (tokens.has("speakerphone") || tokens.has("uc-peripheral-hub")) {
    return new Set(["microphone", "room-audio"]);
  }

  return null;
}
