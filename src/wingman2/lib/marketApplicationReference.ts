import type { StoredDiscoveryBrief } from "../data/projectStore";
import { discoveryNetworkDistributionExcluded, discoveryNetworkDistributionRequested } from "./discoveryNetworkScope";
import type { SystemArchitecture, SystemSlotKind } from "./discoverySystemDesign";
import { NETWORKHD_CONTROLLER_SKU } from "./networkHdAvoipEquivalence";
import { hdBaseTCheck } from "./avCableLimits";

export type MarketApplicationReference = {
  title: string;
  source: string;
  signalPath: string;
  checks: string[];
  preferred: Partial<Record<SystemSlotKind, string>>;
  networkSeries?: "100" | "500";
  displayMultiview?: boolean;
  networkKvm?: boolean;
  integratedMatrixInput?: boolean;
};

const networkHd500 = {
  "avoip-encoder": "NHD-500-E-TX",
  "avoip-decoder": "NHD-500-E-RX",
  "avoip-control": NETWORKHD_CONTROLLER_SKU,
};

const networkHd500Kvm = {
  ...networkHd500,
  "avoip-encoder": "NHD-500-TX-V2",
  "avoip-decoder": "NHD-500-RX-V2",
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

  if (has500Video && has("usb", "remote-kvm")) {
    return {
      title: "NetworkHD 500 keyboard and mouse KVM",
      source: "WyreStorm NetworkHD 500 V2 product specifications",
      signalPath: "Connect the computer to the NHD-500-TX V2 USB host port and the operator keyboard and mouse to the NHD-500-RX V2 HID ports.",
      checks: ["Confirm which source computers and display positions need KVM before finalising endpoint counts. Use Lite endpoints for HDMI-only positions. Verify how USB follows video switching and qualify cameras and microphones separately."],
      preferred: networkHd500Kvm,
      networkSeries: "500",
      networkKvm: true,
    };
  }

  if (has("market", "corporate") && has500Video && splitAndCombined) {
    return {
      title: "Divisible meeting room",
      source: "WyreStorm Corporate Solutions, PDF page 11",
      signalPath: "Use NHD-500-E-TX and NHD-500-E-RX for the HDMI video paths. The brochure illustrates a separate USB path. Verify the camera format and USB transport against each active host.",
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

  if (corporateMeeting && withinLocalRoutes && wirelessLaptopInput && directLaptopInput
    && architecture === "presentation" && displayCount === 1 && sourceCount === 2
    && has("uc-purpose", "no-uc")) {
    return {
      title: "Small meeting room with wired sharing and casting",
      source: "WyreStorm SW-220-TX-W huddle room application",
      signalPath: "Local sources connect at the switcher and the selected picture goes to the room display. Wireless guests cast to the switcher.",
      checks: ["Verify the required casting protocols and guest network access, the wired input mix and the display format."],
      preferred: { "presentation-core": "SW-220-TX-W" },
    };
  }

  const displayRuns = (brief?.topology?.connections ?? []).filter(route =>
    route.services.includes("video") && ["hdbaset-2", "hdbaset-3", "fibre-mm", "fibre-sm"].includes(route.transport));
  const remoteDisplayRun = displayRuns.length === 1 ? displayRuns[0] : undefined;
  const remoteLimit = hdBaseTCheck("hdbaset-3", remoteDisplayRun?.videoTiming, remoteDisplayRun?.cableCategory).limitMetres;
  if (corporateMeeting && withinLocalRoutes && architecture === "matrix"
    && displayCount === 3 && noMoreThanFourSources && directLaptopInput && !wirelessLaptopInput
    && laptopMethods.every(method => method === "byod-usbc-input" || method === "byod-hdmi-input")
    && has("display-behaviour", "independent-routing-per-display")
    && remoteDisplayRun?.transport === "hdbaset-3" && remoteDisplayRun.lengthMode === "confirmed"
    && remoteDisplayRun.services.every(service => service === "video")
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

  if (corporateMeeting && withinLocalRoutes && architecture === "matrix"
    && twoDisplays && noMoreThanFourSources && directLaptopInput
    && has("display-behaviour", "independent-routing-per-display")
    && !has("display-behaviour", "multiview-on-one-output")) {
    return {
      title: wirelessLaptopInput ? "Dual-display meeting room with wired and wireless sharing" : "Wired dual-display meeting room",
      source: `WyreStorm Corporate Solutions, PDF page ${wirelessLaptopInput ? 8 : 7}`,
      signalPath: wirelessLaptopInput
        ? "The SW-640L-TX-W accepts wired and wireless presenters. Verify its two display paths and how the selected host gets the room USB peripherals."
        : "The MX-0402-MST v2 takes local USB-C and HDMI sources and feeds two displays. A room PC or laptop can own conferencing where the USB path supports it.",
      checks: ["Check the physical input mix, the two display routes and the laptop’s dual-video mode if required. Verify which host owns each USB peripheral and how content reaches the call."],
      preferred: { matrix: wirelessLaptopInput ? "SW-640L-TX-W" : "MX-0402-MST-V2" },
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
      signalPath: "Use NHD-500-E-TX and NHD-500-E-RX for lectern and room PC HDMI video. Qualify the separate USB paths from the cameras and audio DSP to the conferencing host.",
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

  if (has500Video && has("usb", "no-usb")) {
    return {
      title: "NetworkHD 500 HDMI distribution",
      source: "WyreStorm NetworkHD 500 Series Lite product specifications",
      signalPath: "NHD-500-E-TX connects HDMI sources and NHD-500-E-RX drives HDMI displays over the managed AV network.",
      checks: ["Confirm the endpoint connections and switch capacity. Qualify any required fibre, Dante or other services before finalising the endpoints."],
      preferred: networkHd500,
      networkSeries: "500",
    };
  }
  return undefined;
}
