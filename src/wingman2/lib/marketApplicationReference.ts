import type { StoredDiscoveryBrief } from "../data/projectStore";
import { discoveryNetworkDistributionExcluded, discoveryNetworkDistributionRequested } from "./discoveryNetworkScope";
import type { SystemArchitecture, SystemSlotKind } from "./discoverySystemDesign";
import { NETWORKHD_CONTROLLER_SKU } from "./networkHdAvoipEquivalence";
import { hdBaseTCheck } from "./avCableLimits";
import { guestLaptopsUseRoomUsb, wirelessDongleRequested, wirelessPresentationWorkflow } from "./discoveryLaptopConnections";
import { hasSeparateAndCombinedModes, isMultiWayDivisible } from "./discoveryDivisibleRooms";
import type { ProjectConnection, ProjectDevice, ProjectTopology } from "./projectTopology";

const DISPLAY_RUN_TRANSPORTS = new Set(["hdbaset-2", "hdbaset-3", "fibre-mm", "fibre-sm"]);
const DISPLAY_RUN_SERVICES = new Set(["video", "embedded-audio"]);
const APO_DG2_DISCLAIMER = "APO-DG2 is a dongle accessory, not a standalone receiver.";
const APO_DG2_DONGLE_OPTION = "APO-DG2 dongles only for the confirmed button workflow";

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
  networkKvm?: boolean;
  integratedMatrixInput?: boolean;
  coversMirroredOutputs?: boolean;
};

const networkHd500 = {
  "avoip-encoder": "NHD-500-E-TX",
  "avoip-decoder": "NHD-500-E-RX",
  "avoip-control": NETWORKHD_CONTROLLER_SKU,
};

const networkHd500Divisible = {
  "avoip-encoder": "NHD-510-TX",
  "avoip-decoder": "NHD-500-RX-V2",
  "avoip-control": NETWORKHD_CONTROLLER_SKU,
};

const networkHd500Kvm = {
  "avoip-encoder": "NHD-500-TX-V2",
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
  const splitAndCombined = hasSeparateAndCombinedModes(recordedModes);
  const threeWayDivisible = isMultiWayDivisible(recordedModes);
  const has500Video = architecture === "avoip" && has("avoip-profile", "networkhd-500")
    && !has("display-behaviour", "multiview-on-one-output");
  const wirelessWorkflow = wirelessPresentationWorkflow(room);
  const wirelessLaptopInput = wirelessWorkflow !== "none";
  const guestUsbShared = guestLaptopsUseRoomUsb(room);
  const wirelessDongle = wirelessDongleRequested(room);
  const wirelessUc = wirelessWorkflow === "uc";
  const wirelessUnconfirmed = wirelessWorkflow === "unconfirmed";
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

  const divisibleMarket = has("market", "corporate") ? "corporate"
    : has("market", "education") ? "education"
      : has("market", "hospitality") ? "hospitality"
        : undefined;
  if (has500Video && splitAndCombined && divisibleMarket) {
    const educationDivisible = divisibleMarket === "education";
    const hospitalityDivisible = divisibleMarket === "hospitality";
    const divisibleRoomKind = educationDivisible ? "teaching room" : hospitalityDivisible ? "conferencing room" : "meeting room";
    return {
      title: `${threeWayDivisible ? "3-way divisible" : "Divisible"} ${divisibleRoomKind}`,
      source: educationDivisible
        ? "WyreStorm Education Solutions, PDF page 12"
        : hospitalityDivisible
          ? "WyreStorm Hospitality & Retail Solutions, PDF page 13"
          : "WyreStorm Corporate Solutions, PDF page 11",
      signalPath: educationDivisible
        ? "NHD-510-TX brings each classroom’s USB-C/HDMI laptop sources onto NetworkHD; NHD-500-TX-V2 handles room PC and document-camera inputs where required. NHD-500-RX v2 drives each partition’s display or projector, and CAM-210-PTZ cameras use NHD-USB-TRX in Device Mode."
        : hospitalityDivisible
          ? "NHD-510-TX, NHD-500-TX-V2 and NHD-500-IW-TX-V2 bring laptop, room PC and wall-plate sources onto NetworkHD. NHD-500-RX v2 drives each partition’s displays. Use the NetworkHD Touch App with NHD-CTL-PRO-V2 to switch separated and combined modes; keep Dante/audio zones on their own scheduled path."
          : "NHD-510-TX brings each room’s sources onto NetworkHD (use IDB-300 table connections where required). NHD-500-RX v2 drives each partition’s displays. USB devices such as the CAM-210-PTZ use NHD-USB-TRX in Device Mode.",
      checks: [
        `Operating modes recorded: ${recordedModes.map(mode => `${mode.name || mode.id} (${mode.partitionState || "state unknown"})`).join(", ")}. Verify which sources, displays, USB hosts and audio zones are active in each separate partition mode and in every combined mode${threeWayDivisible ? ", including each partition individually for this multi-way room" : ""}.`,
        "Confirm how the operator changes modes and how partition-state sensing/interlock prevents invalid routes. Choose one control route — free NetworkHD Touch App/NHD-CTL-PRO-V2 for routing, Synergy Flow SYN-CTL-FL10 + SYN-TP10-B for presets and logic, or a named third-party controller — and keep video, USB and audio isolated when partitions are closed.",
      ],
      preferred: networkHd500Divisible,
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

  if (corporateMeeting && withinLocalRoutes && directLaptopInput && !wirelessLaptopInput
    && architecture === "presentation" && displayCount !== undefined && displayCount <= 2
    && (has("uc-purpose", "no-uc") || guestUsbShared || laptopMethods.includes("byod-usbc-mst"))) {
    return {
      title: "Laptop-first meeting room with a presentation switcher",
      source: "WyreStorm MX-0402-MST-V2 product application",
      signalPath: "The MX-0402-MST-V2 presentation switcher takes the scheduled HDMI and USB-C visitor inputs, feeds the room display and switches USB host data independently from video. Use USB-C MST for two extended desktops only where the laptop and displays support it, and add extension only where the installed HDMI route needs it. If wireless presentation or wireless UC/BYOM is required, make SW-640L-TX-W the core instead of adding a separate wireless box.",
      checks: [
        "Confirm the HDMI/USB-C connector mix, USB-C MST and charging support, installed display route reach and the physical display count. Verify fixed room USB devices (camera, microphone, touch or capture) and host takeover/return; with none, the visiting laptop uses its own devices. USB-C MST is display routing, not USB device switching.",
        `Confirm whether wireless sharing is presentation-only or wireless UC/BYOM. ${APO_DG2_DISCLAIMER} Pair APO-DG2 with a compatible wireless core such as SW-640L-TX-W.`,
      ],
      preferred: { "presentation-core": "MX-0402-MST-V2" },
    };
  }

  if (corporateMeeting && withinLocalRoutes && wirelessLaptopInput && directLaptopInput
    && architecture === "presentation" && displayCount === 1 && sourceCount === 2
    && has("uc-purpose", "no-uc") && !guestUsbShared && !wirelessUnconfirmed && !wirelessDongle) {
    return {
      title: "Small meeting room with wired sharing and casting",
      source: "WyreStorm SW-220-TX-W huddle room application",
      signalPath: "Local sources connect at the switcher and the selected picture goes to the room display. Wireless guests cast to the switcher. No fixed room USB peripherals are assumed to be shared with visiting laptops.",
      checks: ["Verify the required casting protocols and guest network access, the wired input mix, the display format and that wireless sharing is presentation-only; wireless UC/BYOM or fixed room USB devices need a different wireless host core."],
      preferred: { "presentation-core": "SW-220-TX-W" },
    };
  }

  if (corporateMeeting && withinLocalRoutes && wirelessLaptopInput && directLaptopInput
    && ((architecture === "presentation" && displayCount !== undefined && displayCount <= 2)
      || (architecture === "distribution" && twoDisplays))) {
    const mirroredOutputs = architecture === "distribution";
    const displayTarget = mirroredOutputs ? "both displays in mirrored mode" : "the room display";
    return {
      title: wirelessUc
        ? "Meeting room with wireless UC (BYOM) and wired sharing"
        : wirelessUnconfirmed
          ? "Meeting room with wired and wireless sharing (confirm UC/BYOM)"
          : "Meeting room with wired and wireless presentation",
      source: "WyreStorm SW-640L-TX-W product application",
      signalPath: wirelessUc
        ? `SW-640L-TX-W accepts wired presenters and is the wireless host core for room USB peripherals${wirelessDongle ? `; add ${APO_DG2_DONGLE_OPTION}` : ""}. It drives ${displayTarget} and switches the room camera, microphone or speakers to the selected host. ${APO_DG2_DISCLAIMER}`
        : wirelessUnconfirmed
          ? `SW-640L-TX-W accepts wired and wireless presenters and drives ${displayTarget}. Confirm whether wireless sharing is presentation-only or wireless UC/BYOM (visitor laptop uses room camera, microphone or speakers) before fixing the USB path and dongle choice; ${APO_DG2_DISCLAIMER}`
          : `SW-640L-TX-W accepts wired and wireless presenters and drives ${displayTarget}${wirelessDongle ? `; add ${APO_DG2_DONGLE_OPTION}` : ""}. No fixed room USB devices are assumed unless Discovery confirms the visitor laptop uses them.`,
      checks: [
        wirelessUc
          ? `Confirm which fixed room USB devices the visiting laptop uses, USB 3.x bandwidth and host takeover/return, and verify APO-DG2 compatibility with SW-640L-TX-W where dongles are requested. ${APO_DG2_DISCLAIMER}`
          : wirelessUnconfirmed
            ? "Confirm wireless sharing is presentation-only or wireless UC/BYOM using room camera, microphone or speakers, then design the switched USB/BYOM path and APO-DG2 dongle compatibility with SW-640L-TX-W where required."
            : "Confirm wireless sharing is presentation-only; if the visitor laptop must use room camera, microphone or speakers, design the switched USB/BYOM path and APO-DG2 dongle compatibility with SW-640L-TX-W.",
        "Verify the wired input mix, display format/count and whether the outputs feed separate displays or mirror the same picture.",
      ],
      preferred: { "presentation-core": "SW-640L-TX-W" },
      ...(mirroredOutputs ? { coversMirroredOutputs: true } : {}),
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

  if (corporateMeeting && withinLocalRoutes && architecture === "matrix"
    && twoDisplays && noMoreThanFourSources && directLaptopInput
    && has("display-behaviour", "independent-routing-per-display")
    && !has("display-behaviour", "multiview-on-one-output")) {
    return {
      title: wirelessLaptopInput ? "Dual-display meeting room with wired and wireless sharing" : "Wired dual-display meeting room",
      source: `WyreStorm Corporate Solutions, PDF page ${wirelessLaptopInput ? 8 : 7}`,
      signalPath: wirelessLaptopInput
        ? `SW-640L-TX-W accepts wired and wireless presenters${wirelessUc ? " and is the wireless host core for room USB peripherals, switching the room camera, microphone or speakers to the selected host" : ""}${wirelessDongle ? `; add ${APO_DG2_DONGLE_OPTION}` : ""}. Verify its two display paths and how the selected host gets the room USB peripherals. ${APO_DG2_DISCLAIMER}`
        : "The MX-0402-MST v2 takes local USB-C and HDMI sources (2 HDMI + 2 USB-C) and feeds two displays, with separate USB host switching and USB-C MST for two extended desktops where the laptop and displays support it. A room host or visiting laptop can own conferencing only where the switched USB path supports it.",
      checks: [
        "Check the physical input mix, the two display routes and the laptop’s USB-C MST/dual-video mode and charging if required. Verify which host owns each USB peripheral, whether fixed room USB devices are shared, and how content reaches the call. USB-C MST is display routing, not USB device switching.",
      ],
      preferred: { matrix: wirelessLaptopInput ? "SW-640L-TX-W" : "MX-0402-MST-V2" },
      integratedMatrixInput: true,
    };
  }

  if (has("market", "education") && has("environment", "classroom") && withinLocalRoutes
    && wirelessLaptopInput && directLaptopInput) {
    const classroomTitle = wirelessUc
      ? "Classroom with wireless UC and wired sharing"
      : wirelessUnconfirmed
        ? "Classroom with wired and wireless sharing (confirm UC/BYOM)"
        : "Classroom with wired and wireless presentation";
    const classroomSignalPath = wirelessUc
      ? `SW-640L-TX-W accepts wired HDMI/USB-C and wireless presenters${wirelessDongle ? `, with ${APO_DG2_DONGLE_OPTION}` : ""}; it supports up to four-source multiview on one screen, dual display outputs and USB 3.0 device/host switching so the selected host gets the room camera and speakerphone. ${APO_DG2_DISCLAIMER}`
      : wirelessUnconfirmed
        ? `SW-640L-TX-W accepts wired HDMI/USB-C and wireless presenters and supports up to four-source multiview, dual display outputs and USB 3.0 device switching. Confirm whether wireless sharing is presentation-only or wireless UC/BYOM using the room camera or speakerphone before fixing the USB path and dongle choice; ${APO_DG2_DISCLAIMER}`
        : `SW-640L-TX-W accepts wired HDMI/USB-C and wireless presenters${wirelessDongle ? `, with ${APO_DG2_DONGLE_OPTION}` : ""}; it supports up to four-source multiview, dual display outputs and USB 3.0 device switching. ${APO_DG2_DISCLAIMER}`;
    const classroomChecks = [
      `Confirm the 2 HDMI + 2 USB-C input mix, USB 3.x camera/speakerphone bandwidth and host takeover/return${architecture === "matrix" || architecture === "distribution" ? ", and whether the two displays mirror or route independently" : " and the display route"}.`,
      `Confirm AirPlay/Miracast/dongle policy, guest network access and whether wireless sharing is presentation-only or wireless UC/BYOM using room camera, microphone or speakers; ${APO_DG2_DISCLAIMER}`,
    ];
    if (architecture === "matrix" && twoDisplays && noMoreThanFourSources
      && has("display-behaviour", "independent-routing-per-display")) {
      return {
        title: classroomTitle,
        source: "WyreStorm Education Solutions, PDF page 9",
        signalPath: classroomSignalPath,
        checks: classroomChecks,
        preferred: { matrix: "SW-640L-TX-W" },
        integratedMatrixInput: true,
      };
    }
    if (architecture === "distribution" && twoDisplays) {
      return {
        title: classroomTitle,
        source: "WyreStorm Education Solutions, PDF page 9",
        signalPath: `${classroomSignalPath} Both displays show the same selected picture from the dual HDMI outputs, so no separate splitter is required.`,
        checks: classroomChecks,
        preferred: { "presentation-core": "SW-640L-TX-W" },
        coversMirroredOutputs: true,
      };
    }
    if (architecture === "presentation" && displayCount === 1 && (sourceCount === undefined || sourceCount <= 4)) {
      return {
        title: classroomTitle,
        source: "WyreStorm Education Solutions, PDF page 9",
        signalPath: classroomSignalPath,
        checks: classroomChecks,
        preferred: { "presentation-core": "SW-640L-TX-W" },
      };
    }
  }

  if (has("market", "education") && has("environment", "classroom") && architecture === "matrix"
    && withinLocalRoutes && twoDisplays && noMoreThanFourSources
    && directLaptopInput && !wirelessLaptopInput && has("uc-platform", "microsoft-teams-room") && has("mtr-av-integration", "mtr-feed-to-av-only")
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
