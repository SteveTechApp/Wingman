import { presentationWorkflowQuestions } from "./productFinderPresentation";
import type { FinderConnection, FinderNeed } from "./productFinderRanking";
import type { FinderFeatureId } from "./productFinderFeatures";
import { readMatrixCount } from "./productFinderMatrix";

export const finderUsbStandards = [
  { id: "usb-two", label: "USB 2.0 · 480 Mb/s", detail: "For keyboards, mice and USB 2.0 devices." },
  { id: "usb-three", label: "USB 3.x · 5 Gb/s", detail: "USB 3.0, 3.1 Gen 1 or 3.2 Gen 1." },
  { id: "usb-ten", label: "USB 3.x · 10 Gb/s", detail: "USB 3.1 Gen 2 or 3.2 Gen 2." },
] as const;

export type FinderUsbStandard = (typeof finderUsbStandards)[number]["id"];

export type FinderWorkflowOption = {
  id: string;
  label: string;
  detail: string;
  matchTerms?: string[];
  cableReach?: { metres: number; exclusive?: true };
  requiredProductTerms?: string[];
  requiredFeature?: { id: FinderFeatureId; value: string };
  requiredRoutedTransport?: true;
  capacity?: {
    inputs?: { min?: number; max?: number };
    outputs?: { min?: number; max?: number };
    mode?: "all" | "any";
  };
};

export type FinderWorkflowQuestion = {
  id: string;
  prompt: string;
  help: string;
  options: FinderWorkflowOption[];
  counts?: Array<{ id: string; label: string; max?: number }>;
};

export function isFinderStrictWorkflowOption(option: FinderWorkflowOption) {
  return Boolean(option.cableReach || option.capacity || option.requiredProductTerms?.length || option.requiredFeature || option.requiredRoutedTransport);
}

export function isSplitterWorkflow(need: FinderNeed | null, answers: Record<string, string>): boolean {
  return need === "duplicate" && !["duplicate-different", "duplicate-some"].includes(answers["duplicate-behaviour"]);
}

const usbStandardQuestion: FinderWorkflowQuestion = {
  id: "usb-standard",
  prompt: "Which USB standard must the product carry?",
  help: "Use the data rate the device needs. A USB-C connector can carry several different speeds.",
  options: [
    ...finderUsbStandards.map((option) => ({ ...option, requiredFeature: { id: "usb-rate" as const, value: option.id } })),
    { id: "usb-standard-unknown", label: "Not confirmed yet", detail: "Check the USB standard on the device." },
  ],
};

const extenderUsbQuestion: FinderWorkflowQuestion = {
  ...usbStandardQuestion,
  options: [
    { id: "usb-hid", label: "Keyboard and mouse only", detail: "For basic keyboard and mouse control." },
    ...usbStandardQuestion.options.map(option => option.id === "usb-two"
      ? { ...option, label: "USB 2.0 data", detail: "For USB 2.0 peripherals. The data rate varies by extender." }
      : option),
  ],
};

function extendsUsb(answers: Record<string, string>) {
  return answers["extend-signal"] === "extend-usb" || answers["extend-signal"] === "extend-av-usb";
}

export function getFinderWorkflowQuestions(need: FinderNeed, answers: Record<string, string>): FinderWorkflowQuestion[] {
  if (need === "present") return presentationWorkflowQuestions(answers);
  const questions = finderWorkflows[need];
  if (need === "matrix" && answers["matrix-transport"] === "matrix-transport-mixed") {
    const displays = readMatrixCount(answers["matrix-display-count"]);
    const counts = [
      { id: "matrix-hdmi-count", label: "Displays wired directly by HDMI", max: displays ? displays - 1 : undefined },
      ...(displays ? [] : [{ id: "matrix-hdbaset-count", label: "Displays served by HDBaseT" }]),
    ];
    return [questions[0], { ...questions[1], counts }];
  }
  return need === "extend" && (extendsUsb(answers) || answers["extend-signal"] === "extend-other-video")
    ? [questions[0], extenderUsbQuestion, questions[1]] : questions;
}

const additionalConnectionPriorities: Record<Exclude<FinderNeed, "not-sure">, FinderConnection[]> = {
  extend: [],
  usb: ["hdmi"],
  duplicate: ["hdmi"],
  present: ["hdbaset", "network", "poe"],
  matrix: ["poe"],
  wall: ["fibre", "network", "poe"],
  network: ["usb-kvm", "control"],
  camera: [],
  sound: ["hdmi", "network"],
  control: [],
};

export function isFinderConnectionPriority(group: FinderNeed, answers: Record<string, string>, connection: FinderConnection) {
  if (group === "not-sure") return true;
  if (group === "extend") return answers["extend-signal"] === "extend-other" && connection === "dante";
  if (group === "usb" && answers["usb-topology"] === "usb-one-host") return false;
  if (group === "sound" && answers["audio-transport"] === "audio-hdmi" && connection === "hdmi") return false;
  return additionalConnectionPriorities[group].includes(connection);
}

export function isFinderRefinement(
  group: FinderNeed,
  answers: Record<string, string>,
  id: string,
  value: string,
) {
  const extensionSignal = answers["extend-signal"];
  if (group === "extend") {
    if (id === "usb-ports") return !extensionSignal || extendsUsb(answers);
    if (id === "video-input") return !extensionSignal || extensionSignal === "extend-other-video";
    if (["video-mode", "hdcp", "hdr", "audio-return"].includes(id) && extensionSignal === "extend-usb") return false;
  }
  switch (id) {
    case "usb-rate": return group !== "extend" && group !== "usb";
    case "usb-operation": return group !== "usb";
    case "presentation-workflow": return value !== "Several presenters on screen";
    case "video-input":
      return !(group === "present" && (
        (answers["presentation-connection"] === "presentation-usbc" && value === "USB-C video")
        || (answers["presentation-connection"] === "presentation-hdmi" && value === "HDMI")
      ));
    case "video-output":
      return !(group === "matrix" && answers["wall-layout"] !== "independent-displays" && ["HDMI", "HDBaseT"].includes(value));
    case "camera-framing":
      return !(answers["camera-operation"] === "camera-ptz" && value === "Pan, tilt and zoom");
    case "video-processing":
      return !((answers["wall-layout"] === "single-canvas" && value === "Video wall composition")
        || (answers["wall-layout"] === "multiview" && value === "Multiview"));
    case "network-media":
      return !(answers["network-performance"] === "network-ten-gig" && value === "10 Gb AV link");
    case "control-io":
      return !(answers["control-interface"] === "control-serial" && value === "RS-232");
    default: return true;
  }
}

export const finderWorkflows: Record<FinderNeed, FinderWorkflowQuestion[]> = {
  wall: [
    {
      id: "wall-layout",
      prompt: "How should the displays present content?",
      help: "This decides whether to look for a wall processor, multiview system or straightforward display routing.",
      options: [
        { id: "single-canvas", label: "One image across the wall", detail: "Join displays into one large canvas.", matchTerms: ["video wall", "videowall", "wall processor", "scaling"] },
        { id: "independent-displays", label: "Separate content on each display", detail: "Route different sources to individual screens.", matchTerms: ["matrix", "routed", "independent outputs"] },
        { id: "multiview", label: "Several sources in windows", detail: "Compose multiple live feeds on one canvas.", matchTerms: ["multiview", "multi-view", "windowing", "video wall"] },
        { id: "led-canvas", label: "Direct-view LED canvas", detail: "Find a processor for a direct-view LED wall.", requiredProductTerms: ["direct-view led processor", "led processor", "led wall processor"] },
      ],
    },
    {
      id: "wall-size",
      prompt: "How many display outputs does the layout need?",
      help: "Use the number of separately connected panels or processor outputs; confirm the exact mapping during system design.",
      options: [
        { id: "wall-up-to-four", label: "Up to 4 outputs", detail: "Compact wall or small multi-display layout.", capacity: { outputs: { min: 1, max: 4 } } },
        { id: "wall-five-to-eight", label: "5–8 outputs", detail: "Larger display group with more output paths.", capacity: { outputs: { min: 5, max: 8 } } },
        { id: "wall-more-than-eight", label: "More than 8", detail: "Large or expandable display canvas.", capacity: { outputs: { min: 9 } } },
        { id: "wall-size-unknown", label: "Not confirmed yet", detail: "Keep output scale open until the screen plan is known." },
      ],
    },
  ],
  matrix: [
    {
      id: "matrix-capacity",
      prompt: "How many sources and displays must the matrix connect?",
      help: "Count each source and each display that needs its own route. Leave any count you do not know blank.",
      counts: [
        { id: "matrix-source-count", label: "Sources" },
        { id: "matrix-display-count", label: "Independently routed displays" },
      ],
      options: [
        { id: "matrix-small", label: "Up to 4 × 4", detail: "A few sources and displays.", capacity: { inputs: { min: 1, max: 4 }, outputs: { min: 1, max: 4 } } },
        { id: "matrix-medium", label: "5–8 inputs or outputs", detail: "A mid-size matrix with multiple routes.", capacity: { inputs: { min: 5, max: 8 }, outputs: { min: 5, max: 8 }, mode: "any" } },
        { id: "matrix-large", label: "More than 8", detail: "Large I/O count or room to grow.", capacity: { inputs: { min: 9 }, outputs: { min: 9 }, mode: "any" } },
        { id: "matrix-capacity-unknown", label: "Not confirmed yet", detail: "Keep the size open until the source and display count is known." },
      ],
    },
    {
      id: "matrix-transport",
      prompt: "How will the matrix connect to the displays?",
      help: "Choose the connections the matrix must provide for the routed displays.",
      options: [
        { id: "matrix-transport-hdmi", label: "Direct HDMI", detail: "Run HDMI from the matrix to each display.", requiredRoutedTransport: true },
        { id: "matrix-transport-hdbaset", label: "HDBaseT receivers", detail: "Use category cabling to a receiver at each display.", requiredRoutedTransport: true },
        { id: "matrix-transport-mixed", label: "A mix of HDMI and HDBaseT", detail: "Use direct HDMI for some displays and receivers for others.", requiredRoutedTransport: true },
        { id: "matrix-transport-networkhd", label: "NetworkHD", detail: "Use the matrix’s native AV-over-IP output.", requiredRoutedTransport: true },
        { id: "matrix-transport-unknown", label: "Not confirmed yet", detail: "Keep display connections open." },
      ],
    },
  ],
  extend: [
    {
      id: "extend-signal",
      prompt: "What needs to reach the other end?",
      help: "Think about what plugs in at each end. Picture and USB can travel together if the job needs both.",
      options: [
        { id: "extend-video", label: "HDMI video only", detail: "Connect an HDMI source to a remote display.", matchTerms: ["hdmi extender"] },
        { id: "extend-av-usb", label: "HDMI and USB together", detail: "Carry the picture and connect remote peripherals.", matchTerms: ["kvm extender", "usb kvm"] },
        { id: "extend-usb", label: "USB data only", detail: "Reach a camera, touch display or other USB device.", matchTerms: ["usb extender", "usb extension", "usb host", "usb device"] },
        { id: "extend-other-video", label: "Other video signal", detail: "Carry DisplayPort, USB-C video or SDI.", matchTerms: ["displayport", "usb-c video", "sdi"] },
        { id: "extend-other", label: "Audio or control", detail: "Carry an audio or control connection to another location.", matchTerms: ["audio extension", "rs-232", "ir passthrough", "control"] },
      ],
    },
    {
      id: "extend-distance",
      prompt: "How far does the cable need to run?",
      help: "Choose an approximate range or enter the cable length if you know it.",
      counts: [{ id: "extend-run-metres", label: "Cable length in metres (optional)" }],
      options: [
        { id: "extend-40", label: "Up to 40 m", detail: "Filter for a run of up to 40 metres.", cableReach: { metres: 40 } },
        { id: "extend-70", label: "Up to 70 m", detail: "Filter for a run of up to 70 metres.", cableReach: { metres: 70 } },
        { id: "extend-100", label: "Up to 100 m", detail: "Filter for a run of up to 100 metres.", cableReach: { metres: 100 } },
        { id: "extend-long", label: "More than 100 m", detail: "Enter the cable length if you know it.", cableReach: { metres: 100, exclusive: true } },
      ],
    },
  ],
  duplicate: [
    {
      id: "duplicate-outputs",
      prompt: "How many displays need the same source?",
      help: "Output count helps distinguish a small distribution amplifier from a larger distribution system.",
      options: [
        { id: "duplicate-two", label: "2 displays", detail: "One source sent to two screens.", capacity: { outputs: { min: 2 } } },
        { id: "duplicate-three-four", label: "3–4 displays", detail: "Small multi-screen distribution.", capacity: { outputs: { min: 3, max: 4 } } },
        { id: "duplicate-five-plus", label: "5 or more", detail: "Larger distribution or a networked approach.", capacity: { outputs: { min: 5 } } },
        { id: "duplicate-count-unknown", label: "Not confirmed yet", detail: "Keep output quantity open until the display count is known." },
      ],
    },
  ],
  network: [
    {
      id: "network-topology",
      prompt: "How should AV travel across the network?",
      help: "This narrows the job to a point-to-point link, distributed endpoints or a composed display system.",
      options: [
        { id: "network-point-to-point", label: "One source to one destination", detail: "A simple encoder-to-decoder path.", matchTerms: ["encoder", "decoder", "networkhd", "av over ip"] },
        { id: "network-many-endpoints", label: "Sources and displays across spaces", detail: "Route streams among multiple network endpoints.", matchTerms: ["networkhd", "av over ip", "ip video", "encoder", "decoder"] },
        { id: "network-wall", label: "Video wall or multiview over IP", detail: "Compose network sources on a display canvas.", matchTerms: ["video wall", "multiview", "networkhd", "decoder"] },
        { id: "network-topology-unknown", label: "Not confirmed yet", detail: "Map the source and destination endpoints first." },
      ],
    },
    {
      id: "network-performance",
      prompt: "Is there a network performance requirement?",
      help: "Confirm bandwidth, latency and switch requirements with the customer’s IT team.",
      options: [
        { id: "network-one-gig", label: "Standard 1 Gb network", detail: "Use a system designed for the available network capacity.", matchTerms: ["1gb", "1 gb", "gigabit", "networkhd 100"] },
        { id: "network-ten-gig", label: "Use a 10 Gb AV network", detail: "Screen for equipment with a 10GbE AV link.", matchTerms: ["10gb", "10 gb", "10-gigabit", "networkhd 600"] },
        { id: "network-latency", label: "Very low latency is essential", detail: "Prioritize latency and image performance.", matchTerms: ["zero delay", "zero latency", "uncompressed", "10gb"] },
        { id: "network-performance-unknown", label: "Not confirmed yet", detail: "Ask IT to confirm switch and bandwidth capability." },
      ],
    },
  ],
  camera: [
    {
      id: "camera-interface",
      prompt: "How does the camera connect to the system?",
      help: "Choose the camera interface; this determines whether to look for USB, HDMI or network video products.",
      options: [
        { id: "camera-usb", label: "USB to a computer or room system", detail: "Typical for conferencing cameras and video bars.", matchTerms: ["usb camera", "usb", "webcam", "video bar"] },
        { id: "camera-hdmi", label: "HDMI video", detail: "Camera or production feed enters as a local video source.", matchTerms: ["hdmi", "camera", "video input"] },
        { id: "camera-ndi", label: "IP / NDI stream", detail: "Camera video arrives over the network.", matchTerms: ["ndi", "ip camera", "network camera", "networkhd"] },
        { id: "camera-interface-unknown", label: "Not confirmed yet", detail: "Check the camera’s available outputs and destination." },
      ],
    },
    {
      id: "camera-operation",
      prompt: "What camera operation is needed?",
      help: "Control, tracking and conferencing requirements can change the product choice.",
      options: [
        { id: "camera-fixed", label: "Fixed view", detail: "A stationary camera feed with no remote movement.", matchTerms: ["fixed camera", "camera", "hdmi"] },
        { id: "camera-ptz", label: "Remote pan, tilt and zoom", detail: "Operators need to move and zoom the camera remotely.", matchTerms: ["ptz", "camera control", "rs-232", "ip control"] },
        { id: "camera-conference", label: "Conferencing or auto-tracking", detail: "Camera must work with a room or UC workflow.", matchTerms: ["conference camera", "auto-tracking", "tracking", "usb camera"] },
        { id: "camera-operation-unknown", label: "Not confirmed yet", detail: "Confirm camera control and conferencing needs." },
      ],
    },
  ],
  present: presentationWorkflowQuestions({}),
  sound: [
    {
      id: "audio-function",
      prompt: "What does the audio product need to do?",
      help: "Separate amplification, processing and distribution so the shortlist fits the signal path.",
      options: [
        { id: "audio-amplify", label: "Power passive loudspeakers", detail: "Drive speakers directly from an amplifier.", matchTerms: ["amplifier", "amplification", "watt", "speaker"] },
        { id: "audio-process", label: "Mix or process audio", detail: "Manage sources, microphones, EQ or DSP.", matchTerms: ["audio dsp", "processor", "mixing", "microphone"] },
        { id: "audio-distribute", label: "Distribute audio to zones", detail: "Send audio to several rooms or listening areas.", matchTerms: ["dante", "aes67", "zone", "distribution"] },
        { id: "audio-deembed", label: "Extract audio from video", detail: "Break out audio from HDMI or a video switcher.", matchTerms: ["audio de-embed", "de-embed", "audio breakout", "hdmi audio"] },
      ],
    },
    {
      id: "audio-transport",
      prompt: "Which audio connection is required?",
      help: "Choose the connection that must be present on the product.",
      options: [
        { id: "audio-analog", label: "Analogue audio", detail: "Balanced or unbalanced line-level connections.", matchTerms: ["analogue audio", "analog audio", "balanced", "line level"] },
        { id: "audio-dante", label: "Dante / AES67 network audio", detail: "Audio travels over a managed network.", matchTerms: ["dante", "aes67", "network audio"] },
        { id: "audio-hdmi", label: "HDMI embedded audio", detail: "Audio stays with the HDMI video signal or is extracted from it.", matchTerms: ["hdmi audio", "audio de-embed", "embedded audio"] },
        { id: "audio-transport-unknown", label: "Not confirmed yet", detail: "Confirm the source, speaker and transport connections." },
      ],
    },
  ],
  usb: [
    usbStandardQuestion,
    {
      id: "usb-topology",
      prompt: "How should hosts and USB devices connect?",
      help: "This separates a simple extender pair from KVM switching and multi-host sharing.",
      options: [
        { id: "usb-one-host", label: "Extend one host to remote devices", detail: "One computer connects to a remote camera or peripherals.", matchTerms: ["usb extender", "usb extension", "usb host", "usb device"] },
        { id: "usb-switch-hosts", label: "Switch devices between computers", detail: "A keyboard, camera or other USB device changes host.", matchTerms: ["kvm", "usb switching", "usb switch", "host switching"] },
        { id: "usb-many-hosts", label: "Share across several rooms or hosts", detail: "Multiple endpoints or systems need access to USB devices.", matchTerms: ["usb over ip", "network usb", "multiple host", "kvm"] },
        { id: "usb-topology-unknown", label: "Not confirmed yet", detail: "Map the computer, device and switching points first." },
      ],
    },
  ],
  control: [
    {
      id: "control-targets",
      prompt: "What equipment needs to be controlled?",
      help: "Start with the controlled devices; the interface determines which controller or gateway fits.",
      options: [
        { id: "control-display", label: "Displays or projectors", detail: "Power, input selection, lift or screen commands.", matchTerms: ["display control", "projector", "rs-232", "ir control"] },
        { id: "control-av", label: "AV switchers or processors", detail: "Select sources, routes, presets or signal processing.", matchTerms: ["matrix control", "switcher control", "rs-232", "telnet"] },
        { id: "control-room", label: "A complete room system", detail: "Coordinate displays, audio and AV actions together.", matchTerms: ["control system", "controller", "touchscreen", "automation"] },
        { id: "control-targets-unknown", label: "Not confirmed yet", detail: "List the devices and actions the customer needs." },
      ],
    },
    {
      id: "control-interface",
      prompt: "Which control interface is required?",
      help: "Check the exact interface on both the controller and the equipment being operated.",
      options: [
        { id: "control-serial", label: "RS-232 serial", detail: "Direct serial commands between products.", requiredFeature: { id: "control-io", value: "RS-232" } },
        { id: "control-ir", label: "IR or relay", detail: "Infrared commands, contact closure or GPIO.", matchTerms: ["ir control", "infrared", "relay", "gpio"] },
        { id: "control-ip", label: "IP / Ethernet", detail: "Commands travel over the network.", matchTerms: ["telnet", "ip control", "ethernet control", "web ui"] },
        { id: "control-interface-unknown", label: "Not confirmed yet", detail: "Confirm available control ports and protocols." },
      ],
    },
  ],
  "not-sure": [
    {
      id: "unsure-system-job",
      prompt: "Which part of the product job is clearest?",
      help: "Choose a starting point; the matches remain broad until the exact signal path is known.",
      options: [
        { id: "unsure-connect", label: "Connect a source to a display", detail: "Focus on signal format and the physical connections.", matchTerms: ["hdmi", "usb-c", "switcher"] },
        { id: "unsure-distance", label: "Carry a signal farther", detail: "Focus on cable type and distance.", matchTerms: ["extender", "hdbaset", "fibre", "fiber"] },
        { id: "unsure-routing", label: "Choose or share sources", detail: "Focus on switching, routing or distribution.", matchTerms: ["matrix", "switcher", "splitter", "distribution"] },
        { id: "unsure-display", label: "Shape what appears on screens", detail: "Focus on video wall, scaling or multiview processing.", matchTerms: ["video wall", "multiview", "scaling", "processor"] },
      ],
    },
    {
      id: "unsure-next-fact",
      prompt: "What can you confirm about the product connection?",
      help: "This helps narrow the range without asking for a room type or market.",
      options: [
        { id: "unsure-video", label: "Video connection", detail: "HDMI, USB-C video, HDBaseT or fibre.", matchTerms: ["hdmi", "usb-c", "hdbaset", "fibre", "fiber"] },
        { id: "unsure-network", label: "Network connection", detail: "AV over IP or network-based audio/video.", matchTerms: ["networkhd", "av over ip", "dante", "aes67"] },
        { id: "unsure-usb", label: "USB or KVM connection", detail: "USB extension, switching or host/device sharing.", matchTerms: ["usb", "kvm", "usb host", "usb device"] },
        { id: "unsure-no-detail", label: "Nothing confirmed yet", detail: "Show the broad eligible product range.", matchTerms: [] },
      ],
    },
  ],
};
