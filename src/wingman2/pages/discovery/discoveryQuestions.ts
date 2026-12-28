import { DISPLAY_ROLES_QUESTION } from "../../lib/discoveryDisplayRoles";
import { CAMERA_BRIDGE_VIEWS } from "../../lib/discoveryCameraBridges";
// Discovery question definitions, focused order, and per-step guidance. The
// applicable-question set and option filtering live in the shared resolver
// (`discoveryQuestionResolver.ts`); this module keeps the catalog helpers and
// the short-walk ordering used by Simplified capture.
//
// Guard note: check-discovery-topology, workflow-integration-check and
// production-readiness-check assert on the question ids and on
// baseQuestionStrategyByStep / getQuestionStrategy, which live in this file.

import type { DiscoveryQuestion } from "./discoveryTypes";
import { canonicalDiscoveryQuestions } from "./discoveryQuestionCatalog";
export { baseDiscoveryQuestions, canonicalDiscoveryQuestions } from "./discoveryQuestionCatalog";

/** Legacy room-feature profile hidden from capture views; saved answers stay readable. */
export function isLegacyHiddenQuestion(questionId: string): boolean {
  return questionId === "source-connection";
}



const fullQuestionOptions = new Map<string, ReadonlyArray<{ value: string; label: string }>>();
const fullQuestionShortLabels = new Map<string, string>();
for (const questionObject of canonicalDiscoveryQuestions) {
  fullQuestionOptions.set(questionObject.id, questionObject.options);
  fullQuestionShortLabels.set(questionObject.id, questionObject.shortLabel);
}

export function getFullDiscoveryOptions(questionId: string): ReadonlyArray<{ value: string; label: string }> {
  return fullQuestionOptions.get(questionId) ?? [];
}

export function getDiscoveryQuestionLabel(questionId: string): string {
  return fullQuestionShortLabels.get(questionId) ?? questionId;
}

// The guided interview follows the order a customer can reason about: what
// needs connecting, camera and call use, what viewers see, then audio, control
// and the site/network details needed to validate the signal paths. The Expert
// builder keeps its governed section order and exposes every technical field.
const focusedQuestionOrder = [
  "opportunity", "scale", "source-device-workflows", "sources", "byod-connection-points", "wireless-presentation-operation",
  "uc-purpose", "stream-feed", "stream-audience", "uc-platform", "mtr-av-integration", "uc-camera", "uc-camera-count",
  "uc-multi-camera-path", CAMERA_BRIDGE_VIEWS, "uc-camera-routing", "usb", "usb-kvm-operation", "usb-touch-operation", "usb-peripheral-operation",
  DISPLAY_ROLES_QUESTION, "primary-display", "repeater-displays", "displays", "display-behaviour", "signal-standard",
  "multiview-destination", "multiview-operation", "audio", "audio-route",
  "audio-zones", "audio-programme", "uc-microphones", "uc-microphone-connection",
  "uc-microphone-count", "uc-audio-processing", "room-acoustics", "control", "control-operation", "remote-management", "network-path",
  "site-survey", "locations-connections", "avoip-profile", "video-wall-technology", "video-wall-purpose",
  "commissioning",
];
const focusedQuestionRank = new Map(focusedQuestionOrder.map((id, index) => [id, index]));

export function orderFocusedDiscoveryQuestions(questions: DiscoveryQuestion[]): DiscoveryQuestion[] {
  return questions
    // Source origin (installed, user-provided or network) is covered by the
    // more concrete device/feed choices in the preceding question. Keep the
    // legacy profile available to existing room records, but do not ask
    // users to answer the same thing twice. The legacy profile is hidden from
    // capture in both views; the question set itself is shared.
    .filter((question) => !isLegacyHiddenQuestion(question.id))
    .map((question, sourceIndex) => ({ question, sourceIndex }))
    .sort((left, right) =>
      (focusedQuestionRank.get(left.question.id) ?? focusedQuestionOrder.length + left.sourceIndex)
      - (focusedQuestionRank.get(right.question.id) ?? focusedQuestionOrder.length + right.sourceIndex),
    )
    .map(({ question }) => question);
}

export type DiscoveryRouteInsight = {
  label: string;
  summary: string;
  decisions: string[];
};

type ApplicationSpecificDiscoveryQuestionGuidance = {
  likelyDirection: string;
  askNext: string;
  checkBeforeProduct: string[];
};

const applicationSpecificDiscoveryQuestionGuidance: Record<string, ApplicationSpecificDiscoveryQuestionGuidance> = {
  "meeting-room": {
    likelyDirection: "Presentation switcher, UC/BYOD workflow, USB ownership and room audio need checking before product selection.",
    askNext: "Will users bring their own laptop for Teams/Zoom, or is there a fixed room PC or UC appliance?",
    checkBeforeProduct: [
      "USB camera and speakerphone ownership",
      "USB-C, HDMI and wireless input needs",
      "Single display, dual display or confidence display behaviour",
    ],
  },
  classroom: {
    likelyDirection: "Lectern switching, display/projector transport, teacher control and audio path should be defined first.",
    askNext: "Where are the teacher inputs located, and does the room need a projector, display, confidence monitor or capture output?",
    checkBeforeProduct: [
      "Lectern source count",
      "Projector or display distance",
      "Room audio, microphone and control needs",
    ],
  },
  hospitality: {
    likelyDirection: "Matrix or NetworkHD direction depends on number of displays, source locations, staff control and expansion need.",
    askNext: "How many TVs/zones need different content, and who needs to control them day-to-day?",
    checkBeforeProduct: [
      "TV/output count",
      "Sky/media/signage source count",
      "Staff control simplicity",
      "Contained matrix vs. an expandable networked system",
    ],
  },
  "video-wall": {
    likelyDirection: "Clarify LCD vs LED, full-canvas vs multiview vs signage before choosing a networked system or a dedicated wall processor.",
    askNext: "Is the wall showing one full image, different content per screen, signage presets, or multiple sources at the same time?",
    checkBeforeProduct: [
      "LCD wall or LED processor feed",
      "Wall layout",
      "Full canvas, per-display routing or multiview",
      "Dedicated processor vs. networked-system trade-off",
    ],
  },
  "av-over-ip": {
    likelyDirection: "Use one extra question to separate the NetworkHD 100, 500, and 600 product families before Finder recommends one.",
    askNext: "Will IT allow this to run on the customer's existing network, or should we plan for a separate dedicated network while we confirm the performance level needed?",
    checkBeforeProduct: [
      "Network ownership",
      "Standard vs. highest-performance network requirement",
      "Cost vs. speed-of-response priority",
      "Multiview requirement",
      "Encoder and decoder count",
      "Device connections, room-to-room sound, and control requirements",
      "Needs one system controller",
    ],
  },
  "not-sure": {
    likelyDirection: "Keep the conversation application-led. Capture customer wording and identify video, USB, audio, control and distance paths.",
    askNext: "What is the customer trying to achieve in plain terms, and what devices need to connect to what displays?",
    checkBeforeProduct: [
      "Application type",
      "Source and display count",
      "USB/conferencing need",
      "Audio and control need",
      "Cable distance or network availability",
    ],
  },
};

// Readiness-required application-specific discovery question guidance.
// production-readiness-check.mjs verifies baseQuestionStrategyByStep and getQuestionStrategy are present.
const baseQuestionStrategyByStep: Record<string, ApplicationSpecificDiscoveryQuestionGuidance> = {
  opportunity: {
    likelyDirection: "Start with the customer application before choosing a product family.",
    askNext: "What is the customer trying to achieve, and what type of space or system is this?",
    checkBeforeProduct: [
      "Application type",
      "Customer wording",
      "Likely room or system category",
    ],
  },
  scale: {
    likelyDirection: "Scale helps decide between a simple local switcher, a bigger matrix switcher, a signal booster/extender, or a networked system.",
    askNext: "Is this one room, several rooms, or a wider building/campus requirement?",
    checkBeforeProduct: [
      "Room count",
      "Approximate distance",
      "Local rack or distributed locations",
    ],
  },
  sources: {
    likelyDirection: "Source quantity and location drive input count, encoder count and switching method.",
    askNext: "What needs to connect: laptops, PCs, signage players, media players, cameras or wireless devices?",
    checkBeforeProduct: [
      "Source count",
      "Source type",
      "Source location",
    ],
  },
  "source-connection": {
    likelyDirection: "The source workflow separates installed equipment, devices people bring and feeds arriving over the network; the next answers capture device type, position and how users select content.",
    askNext: "Which room equipment, customer devices and network feeds must be supported, and where are they located?",
    checkBeforeProduct: [
      "Device family, quantity and customer ownership",
      "Connector or network-video format",
      "Central rack, room rack, lectern, table, display or remote source position",
      "Who chooses sources, where they do so and whether screens route independently",
    ],
  },
  "primary-display": {
    likelyDirection: "Primary display technology and arrangement determine the screen, projection or wall-processing approach.",
    askNext: "Is the main viewing surface a flat panel, projector, LCD video wall or LED video wall?",
    checkBeforeProduct: ["Primary display type and count", "Projection blend or separate-screen behaviour", "Video wall processor feed"],
  },
  displays: {
    likelyDirection: "Total feed endpoint count is one of the main dividers between switcher, matrix and networked-system design.",
    askNext: "How many video feeds are needed across primary displays and repeaters?",
    checkBeforeProduct: [
      "Total output/feed endpoint count",
      "Independent versus mirrored outputs",
      "Video wall or LED processor requirement",
    ],
  },
  "repeater-displays": {
    likelyDirection: "Repeater screens add outputs and routes beyond the room's primary viewing surface.",
    askNext: "How many extra screens serve overflow seating or improve sightlines around the room?",
    checkBeforeProduct: ["Repeater screen quantity", "Overflow and viewing coverage", "Additional signal routes"],
  },
  "display-behaviour": {
    likelyDirection: "Display behaviour separates mirrored distribution, routed outputs, multiview, and wall-processing conversations.",
    askNext: "Do the displays all show the same source, route independently, feed a wall processor, or need several sources on one output?",
    checkBeforeProduct: [
      "Mirrored versus independent routing",
      "Wall processor or video wall behaviour",
      "Multiview requirement",
    ],
  },
  "signal-standard": {
    likelyDirection: "Signal standard makes resolution, HDR, HDCP, and EDID compatibility visible before a product is named.",
    askNext: "Is the project standard 1080p, standard 4K60, HDR/HDCP-sensitive 4K, or a mixed EDID-risk environment?",
    checkBeforeProduct: [
      "Resolution",
      "HDR and HDCP requirement",
      "EDID or mixed-display compatibility risk",
    ],
  },
  usb: {
    likelyDirection: "USB and conferencing requirements define host ownership, peripheral location and whether USB 2.0 or USB 3.x transport is required.",
    askNext: "Which device owns the USB session, which peripherals are required, where are they located, and is USB 2.0 or USB 3.x bandwidth needed?",
    checkBeforeProduct: [
      "USB host ownership",
      "Camera, microphone, speakerphone, touch or other peripherals",
      "Peripheral location",
      "BYOD, BYOM, room PC or UC appliance workflow",
      "USB 2.0 versus USB 3.x bandwidth",
    ],
  },
  audio: {
    likelyDirection: "Audio requirements affect product dependencies, amplifier needs and conferencing design.",
    askNext: "Where should sound be heard, and are microphones or conferencing audio required?",
    checkBeforeProduct: [
      "Display audio versus room audio",
      "Microphone requirement",
      "Amplifier requirement, or whether sound needs to reach other rooms",
    ],
  },
  "locations-connections": {
    likelyDirection: "Device locations and connection paths determine whether native HDMI or USB remains practical, or whether HDBaseT, fibre, USB extension or AV-over-IP is required.",
    askNext: "Where is each primary device, what does it connect to, which services cross that path, and is the route length estimated, confirmed or unknown?",
    checkBeforeProduct: [
      "Known source, switching, network and destination devices",
      "Room, rack, ceiling, wall or building location for each device",
      "HDMI, USB-C, HDBaseT, fibre, IP, USB, audio and control paths",
      "Estimated versus confirmed installed cable lengths",
    ],
  },
  control: {
    likelyDirection: "Control defines whether the system is practical for the people who will operate it.",
    askNext: "Who will operate the system day-to-day, and how simple does that control need to be?",
    checkBeforeProduct: [
      "User control method",
      "Touch panel or third-party control",
      "Staff usability requirement",
    ],
  },
  "avoip-profile": {
    likelyDirection: "This choice shapes whether Wingman steers toward the NetworkHD 100, 500, or 600 family, and whether showing several sources on one screen must be part of the conversation.",
    askNext: "Is the driver cost, better quality and device connections, latency-sensitive operation, or showing several sources on one screen?",
    checkBeforeProduct: [
      "Cost versus speed-of-response priority",
      "Standard versus highest-performance network availability",
      "USB and audio integration need",
      "Multiview requirement",
    ],
  },
};

export function getQuestionStrategy(stepId: string, selectedApplication: string): ApplicationSpecificDiscoveryQuestionGuidance {
  const baseStrategy = baseQuestionStrategyByStep[stepId] ?? baseQuestionStrategyByStep.opportunity;
  const applicationStrategy = applicationSpecificDiscoveryQuestionGuidance[selectedApplication];

  if (!applicationStrategy) {
    return baseStrategy;
  }

  if (stepId === "opportunity") {
    return applicationStrategy;
  }

  if (stepId === "avoip-profile" && selectedApplication === "av-over-ip") {
    return {
      likelyDirection:
        "Use this single step to separate the standard (NetworkHD 100), premium (NetworkHD 500), and highest-performance (NetworkHD 600) conversations, while keeping the several-sources-on-one-screen option visible.",
      askNext:
        "Is the priority cost, premium quality and device connections, or latency-sensitive operation — and does the customer need several sources shown on one screen?",
      checkBeforeProduct: [
        "Standard, most economical path",
        "Premium quality, stronger device connections, or room-to-room sound path",
        "Verify the required end-to-end latency",
        "Multiview or composed-output requirement",
      ],
    };
  }

  return baseStrategy;
}
