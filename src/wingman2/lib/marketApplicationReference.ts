import type { StoredDiscoveryBrief } from "../data/projectStore";
import { discoveryNetworkDistributionExcluded, discoveryNetworkDistributionRequested } from "./discoveryNetworkScope";
import type { SystemArchitecture, SystemSlotKind } from "./discoverySystemDesign";
import { NETWORKHD_CONTROLLER_SKU } from "./networkHdAvoipEquivalence";
import { hdBaseTCheck } from "./avCableLimits";
import type { ProjectConnection, ProjectDevice, ProjectTopology } from "./projectTopology";

const DISPLAY_RUN_TRANSPORTS = new Set(["hdbaset-2", "hdbaset-3", "fibre-mm", "fibre-sm"]);
const DISPLAY_RUN_SERVICES = new Set(["video", "embedded-audio"]);

function carriesOnlyVideo(route: ProjectConnection): boolean {
  return route.services.includes("video")
    && route.services.every(service => DISPLAY_RUN_SERVICES.has(service));
}

function isRoutingDevice(device: ProjectDevice | undefined): boolean {
  if (!device || /receiver|decoder/i.test(device.category)) return false;
  if (device.signalRole === "processor") return true;
  if (device.signalRole && device.signalRole !== "other") return false;
  return /switching-core|avoip-core|matrix|switcher|presentation|processor|transmitter|splitter|distribution/i.test(device.category);
}

function isDisplayDevice(device: ProjectDevice | undefined): boolean {
  if (!device) return false;
  if (device.signalRole && ["source", "processor", "infrastructure"].includes(device.signalRole)) return false;
  return device.signalRole === "destination"
    || /display|projector|video[\s-]*wall|led[\s-]*wall|screen|monitor/i.test(device.category);
}

function isDisplayRun(route: ProjectConnection, topology: ProjectTopology, deviceById: Map<string, ProjectDevice>): boolean {
  if (!DISPLAY_RUN_TRANSPORTS.has(route.transport) || !carriesOnlyVideo(route)) return false;
  if (!isRoutingDevice(deviceById.get(route.fromDeviceId))) return false;
  const destination = deviceById.get(route.toDeviceId);
  if (isDisplayDevice(destination)) return true;
  return destination?.category === "hdbaset-receiver" && topology.connections.some((next) =>
    next.id !== route.id
    && next.fromDeviceId === destination.id
    && carriesOnlyVideo(next)
    && isDisplayDevice(deviceById.get(next.toDeviceId)));
}

export type MarketApplicationReference = {
  title: string;
  source: string;
  signalPath: string;
  checks: string[];
  preferred: Partial<Record<SystemSlotKind, string>>;
  networkSeries?: "100" | "500";
  displayMultiview?: boolean;
  integratedMatrixInput?: boolean;
};

const networkHd500 = {
  "avoip-encoder": "NHD-510-TX",
  "avoip-decoder": "NHD-500-RX-V2",
  "avoip-control": NETWORKHD_CONTROLLER_SKU,
};

function values(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value];
}

function exactCount(value: unknown): number | undefined {
  return /^\d+$/.test(String(value ?? "")) ? Number(value) : undefined;
}

export function marketApplicationReference(
  brief: StoredDiscoveryBrief | null,
  architecture: SystemArchitecture,
): MarketApplicationReference | undefined {
  const room = brief?.roomModel ?? {};
  const answers = brief?.discoveryAnswers ?? {};
  const has = (id: string, value: string) => values(answers[id]).includes(value);
  const distributedSources = has("source-connection", "network-video-sources")
    || has("source-device-workflows", "avoip-feed-in")
    || ["source-position-network", "source-position-other-room", "source-position-other-building"]
      .some(location => has("locations-connections", location));
  const withinLocalRoutes = discoveryNetworkDistributionExcluded(room)
    || (!discoveryNetworkDistributionRequested(room) && !distributedSources
      && !has("scale", "multi-room") && !has("scale", "building-wide"));
  const sourceCount = exactCount(room.sourceCount);
  const displayCount = exactCount(room.displayCount);
  const noMoreThanFourSources = sourceCount === undefined ? has("sources", "two-four-sources") : sourceCount >= 2 && sourceCount <= 4;
  const twoDisplays = displayCount === 2 || (displayCount === undefined && /^2\s/.test(String(room.displayCount ?? ""))
    && has("displays", "two-displays"));
  const laptopMethods = values(room.laptopConnectionMethods);
  const directLaptopInput = laptopMethods.includes("byod-usbc-input") || laptopMethods.includes("byod-hdmi-input");
  const isTraining = has("environment", "training") || /training/i.test(String(room.physicalRoomType ?? ""));
  const recordedModes = brief?.topology?.operatingModes ?? [];
  const splitAndCombined = recordedModes.some(mode => mode.partitionState === "open")
    && recordedModes.some(mode => mode.partitionState === "closed");
  const has500Video = architecture === "avoip" && has("avoip-profile", "networkhd-500")
    && !has("display-behaviour", "multiview-on-one-output");
  const wirelessLaptopInput = laptopMethods.includes("byod-wireless-receiver");
  const corporateMeeting = has("market", "corporate")
    && ["huddle", "meeting", "boardroom", "executive"].some(environment => has("environment", environment))
    && recordedModes.length === 0 && !has("scale", "divisible-room");

  if (has("market", "corporate") && has500Video && splitAndCombined) {
    return {
      title: "Divisible meeting room",
      source: "WyreStorm Corporate Solutions, PDF page 11",
      signalPath: "NHD-510-TX brings each room’s sources onto NetworkHD. NHD-500-RX v2 drives the displays. USB devices such as the CAM-210-PTZ use NHD-USB-TRX in Device Mode.",
      checks: ["Verify which sources, displays and USB hosts are active in each partition mode. Confirm how the operator changes modes and how audio stays isolated with the partition closed."],
      preferred: networkHd500,
      networkSeries: "500",
    };
  }

  if (has("market", "corporate") && isTraining && architecture === "matrix" && withinLocalRoutes
    && directLaptopInput && has("uc-camera", "usb-ptz-camera") && has("uc-platform", "room-pc-conferencing")) {
    return {
      title: "Local hybrid training room",
      source: "WyreStorm Corporate Solutions, PDF page 13",
      signalPath: "The MX-0804-EDC routes presenter sources to local displays and connects the CAM-210-PTZ to the room PC over USB. The example routes amplified room audio separately.",
      checks: ["Verify the PC’s USB assignment and content-share path, the installed display routes and which device handles echo cancellation if the room has a separate audio system."],
      preferred: { matrix: "MX-0804-EDC", camera: "CAM-210-PTZ" },
      integratedMatrixInput: true,
    };
  }

  const topology = brief?.topology;
  const deviceById = new Map((topology?.devices ?? []).map(device => [device.id, device]));
  const displayRuns = topology ? topology.connections.filter(route => isDisplayRun(route, topology, deviceById)) : [];
  const remoteDisplayRun = displayRuns.length === 1 ? displayRuns[0] : undefined;
  const remoteLimit = hdBaseTCheck("hdbaset-3", remoteDisplayRun?.videoTiming, remoteDisplayRun?.cableCategory).limitMetres;
  if (corporateMeeting && withinLocalRoutes && architecture === "matrix"
    && displayCount === 3 && noMoreThanFourSources && directLaptopInput && !wirelessLaptopInput
    && laptopMethods.every(method => method === "byod-usbc-input" || method === "byod-hdmi-input")
    && has("display-behaviour", "independent-routing-per-display")
    && remoteDisplayRun?.transport === "hdbaset-3" && remoteDisplayRun.status === "confirmed"
    && remoteDisplayRun.lengthMode === "confirmed"
    && remoteLimit !== null
    && (remoteDisplayRun.lengthMetres ?? 0) > 0 && (remoteDisplayRun.lengthMetres ?? Infinity) <= remoteLimit) {
    return {
      title: "Meeting room with two local displays and one extended display",
      source: "WyreStorm MX-0403-H3-MST Quickstart Guide, wiring diagram",
      signalPath: "Two HDMI outputs feed the local displays. The third output uses HDBaseT 3.0 to an RX3-100, then HDMI to the remote display.",
      checks: ["Verify the installed cable grade, resolution, remote display route and peripheral bandwidth. Confirm the output assignments and required independent routing before issue."],
      preferred: { matrix: "MX-0403-H3-MST", extension: "RX3-100" },
      integratedMatrixInput: true,
    };
  }

  if (has("market", "education") && has("environment", "classroom") && architecture === "matrix"
    && withinLocalRoutes && twoDisplays && noMoreThanFourSources
    && directLaptopInput && has("uc-platform", "microsoft-teams-room") && has("mtr-av-integration", "mtr-feed-to-av-only")
    && has("uc-camera", "fixed-usb-camera") && values(answers["uc-camera"]).length === 1
    && (exactCount(room.cameraCount) === 1 || has("uc-camera-count", "one-camera"))) {
    return {
      title: "Dual-display Teams classroom",
      source: "WyreStorm Education Solutions, PDF page 10",
      signalPath: "The small-room example uses a local matrix for the two display feeds and a HALO-VX10-V2 for USB conferencing. The Teams Room appliance remains the call host. Wingman checks the current MX-0402-MST v2 against the captured ports and formats.",
      checks: ["Verify the Teams appliance’s HDMI outputs and USB peripheral ownership. Check camera coverage and speech pickup before using an all-in-one video bar."],
      preferred: { matrix: "MX-0402-MST-V2" },
      integratedMatrixInput: true,
    };
  }

  if (has("market", "education") && has("environment", "lecture") && has500Video) {
    return {
      title: "Distributed lecture theatre",
      source: "WyreStorm Education Solutions, PDF page 15",
      signalPath: "NHD-510-TX and NHD-500-RX v2 distribute lectern and room PC video to teaching displays. The example puts the USB cameras and audio DSP on separate paths through NHD-USB-TRX.",
      checks: ["Confirm which displays repeat the teaching image and which need their own feed. Verify camera and DSP USB destinations and the record or stream feed if required."],
      preferred: networkHd500,
      networkSeries: "500",
    };
  }

  const standardVenueMultiview = (has("avoip-profile", "multiview-avoip") || has("avoip-profile", "networkhd-100"))
    && has("display-behaviour", "multiview-on-one-output");
  if (has("market", "hospitality") && has("environment", "sports") && architecture === "avoip"
    && standardVenueMultiview && sourceCount !== undefined && sourceCount >= 2) {
    const dedicatedSingleDisplay = displayCount === 1 && has("multiview-destination", "multiview-single-display")
      && values(answers["multiview-destination"]).length === 1 && has("multiview-operation", "two-four-simultaneous")
      && !has("multiview-operation", "independent-compositions");
    return {
      title: "Sports venue with zoned video and multiview",
      source: "WyreStorm Hospitality & Retail Solutions, PDF page 7",
      signalPath: "The example groups rack sources on NHD-124-TX, uses NHD-120-RX for ordinary screens and sends composed views through NHD-150-RX. Audio zones have their own signal paths.",
      checks: ["Confirm which screens need independent content or a combined view, where sources are located, and which programme audio each zone should hear."],
      preferred: dedicatedSingleDisplay ? {
        "avoip-encoder": "NHD-120-TX",
        multiview: "NHD-150-RX",
        "avoip-control": NETWORKHD_CONTROLLER_SKU,
      } : {},
      networkSeries: dedicatedSingleDisplay ? "100" : undefined,
      displayMultiview: dedicatedSingleDisplay,
    };
  }

  if (has("market", "retail") && architecture === "video-wall" && withinLocalRoutes
    && has("video-wall-technology", "lcd-array")
    && (has("video-wall-purpose", "single-canvas") || has("video-wall-purpose", "signage-presets"))) {
    return {
      title: "Local retail LCD signage wall",
      source: "WyreStorm Hospitality & Retail Solutions, PDF page 21",
      signalPath: "A local signage player sends HDMI to the SW-0206-VW, which drives the individual LCD panels. The control network manages the processor.",
      checks: ["Count the physical panels and any separate screen, then verify the rotation, bezel settings, HDMI routes and the relationship between the player and the scheduled layouts."],
      preferred: {},
    };
  }

  return undefined;
}
