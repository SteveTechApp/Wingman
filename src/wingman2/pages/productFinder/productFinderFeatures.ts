import { findUsbProductRule } from "../../data/usbTierRules";
import type { WingmanProductLike } from "../../lib/productClassification";
import type { FinderNeed } from "./productFinderRanking";
import { confirmedHdcpVersions, confirmedVideoModes } from "./productFinderSplitter";
import { finderUsbStandards, type FinderUsbStandard } from "./productFinderWorkflows";

export type FinderFeatureOption = { value: string; label: string };
export type FinderFeatureQuestion = { id: string; label: string; options: FinderFeatureOption[]; selection?: "single" | "checkboxes" };
export type FinderFeatureAnswers = Record<string, string[]>;

type Evidence = {
  sku: string;
  headline: string[];
  classification: string[];
  connectors: string[];
  res: string[];
  video: string[];
  processing: string[];
  audio: string[];
  usb: string[];
  usbSpeed: string[];
  network: string[];
  extensionCabling: string[];
  control: string[];
  power: string[];
  mechanics: string[];
  ports: Array<Record<string, unknown>>;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function strings(...values: unknown[]): string[] {
  return values.flatMap((value) => Array.isArray(value) ? value : [value])
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0);
}

function productEvidence(product: WingmanProductLike): Evidence {
  const row = record(product);
  const headline = strings(row.name, row.title, row.summary || row.description);
  const profile = record(row.technicalProfile);
  const { io, video, audio, usb, network, power, control, mechanical } = Object.fromEntries(
    ["io", "video", "audio", "usb", "network", "power", "control", "mechanical"].map((key) => [key, record(profile[key])]),
  );
  const taxonomy = record(row.productClassification);
  const capabilities = record(row.technicalEvidence);
  const usbCapabilities = record(capabilities.usb);
  const ports = [io.ports, io.video, io.audio, io.usb, io.network, io.control]
    .flatMap((value) => Array.isArray(value) ? value : []);
  return {
    sku: String(product.sku ?? "").toUpperCase(),
    headline,
    classification: strings(taxonomy.primaryCategory, taxonomy.category, taxonomy.subCategory, taxonomy.productType),
    connectors: strings(row.connectors),
    res: strings(video.maxResolutions, headline),
    video: strings(video.standards, video.evidence, headline),
    processing: strings(video.processing, profile.processing, video.evidence, headline),
    audio: strings(audio.networkAudio, audio.amplifierPower, audio.microphone, audio.speaker, audio.processing, headline),
    usb: strings(usb.roles, usb.connectors, headline),
    usbSpeed: [
      ...strings(usbCapabilities.versions).map((version) => `USB ${version}`),
      ...((usbCapabilities.present === true || strings(usb.roles).some((role) => /\b(?:USB host|USB device|KVM)\b/i.test(role)))
        ? strings(usb.versions, usb.bandwidth) : []),
      ...headline.flatMap((line) => line.split(/[|;]/).filter((clause) => /\bUSB\b/i.test(clause))),
    ],
    network: strings(network.protocols, network.interfaces, network.linkSpeeds, headline),
    extensionCabling: strings(headline, network.interfaces, video.distance, usb.distances, record(profile.evidence).technicalLines),
    control: strings(control.protocols, control.evidence, headline),
    power: strings(network.powerOverNetwork, power.evidence, headline),
    mechanics: strings(mechanical.mounting, mechanical.evidence, headline),
    ports: ports.map(record),
  };
}

type OptionPattern = readonly [label: string, pattern: RegExp];

const usbStandardPatterns: Record<FinderUsbStandard, RegExp> = {
  "usb-two": /\bUSB\s*2\.0\b|\b480\s*(?:mbps|mb\/s)\b/i,
  "usb-three": /\bUSB\s*3\.(?:0|[12]\s+gen\s+1)\b|\b5\s*(?:gbps|gb\/s)\b/i,
  "usb-ten": /\bUSB\s*3\.[12]\s+gen\s+2\b|\b10\s*(?:gbps|gb\/s)\b/i,
};

function confirmedUsbStandards(lines: string[]) {
  return finderUsbStandards.filter(({ id }) => lines.some((line) => usbStandardPatterns[id].test(line)));
}

function matchingOptions(lines: string[], choices: readonly OptionPattern[]): FinderFeatureOption[] {
  return choices.filter(([, pattern]) => lines.some((line) => pattern.test(line)))
    .map(([label]) => ({ value: label, label }));
}

function supportedThresholds(max: number, choices: number[], label: (count: number) => string): FinderFeatureOption[] {
  return choices.filter((count) => max >= count).map((count) => ({ value: String(count), label: label(count) }));
}

function highestNumber(lines: string[], pattern: RegExp): number {
  return Math.max(0, ...lines.flatMap((line) => Array.from(line.matchAll(pattern), ([, number]) => Number(number))));
}

function portEvidence(evidence: Evidence, direction: "input" | "output", videoOnly = false): string[] {
  return evidence.ports.filter((port) => (port.direction === direction || port.direction === "bidirectional")
    && (!videoOnly || port.category === "video" || strings(port.connector).some((connector) => /HDMI|DisplayPort|HDBaseT|SDI/i.test(connector))))
    .flatMap((port) => strings(port.connector, port.evidence));
}

function maximumPortCount(evidence: Evidence, pattern: RegExp, direction?: "input" | "output"): number {
  const counts = evidence.ports.filter((port) => (!direction || port.direction === direction || port.direction === "bidirectional")
    && strings(port.connector).some((line) => pattern.test(line)))
    .map((port) => Number(port.count) || 0);
  return Math.max(0, ...counts);
}

const extensionCableOptions = ["CAT5a", "CAT6", "CAT6a", "CAT7", "Multimode Fiber"]
  .map((label) => ({ value: label, label }));

function confirmedExtensionCableOptions(lines: string[]): FinderFeatureOption[] {
  const supported = new Set<string>();
  for (const line of lines.flatMap((text) => text.split(/[|;]|\.(?=\s|$)/))) {
    if (/\b(?:unsupported|incompatible|not\s+(?:support\w*|compatib\w*|recommend\w*))\b/i.test(line)) continue;
    // A slash list such as Cat5e/6/6a/7 names each cable. A generic connector
    // or transport does not specify the installed medium.
    const cableSeries = line.matchAll(/\bcat(?:egory)?[ -]*(?:5[ae]?|6a?|[78])\b(?:\s*\/\s*(?:cat(?:egory)?[ -]*)?(?:5[ae]?|6a?|[78])\b)*/gi);
    for (const [series] of cableSeries) {
      for (const entry of series.split("/")) {
        const grade = entry.trim().replace(/^cat(?:egory)?[ -]*/i, "").toLowerCase();
        supported.add(`CAT${grade}`);
      }
    }
    if (/\b(?:multi[- ]?mode|MMF|OM[1-5])\b/i.test(line)) supported.add("Multimode Fiber");
  }
  return extensionCableOptions.filter(({ value }) => supported.has(value));
}

type Question = { label: string; read: (evidence: Evidence) => FinderFeatureOption[]; selection?: FinderFeatureQuestion["selection"] };

const patternQuestion = (
  label: string,
  source: (evidence: Evidence) => string[],
  choices: readonly OptionPattern[],
): Question => ({ label, read: (evidence) => matchingOptions(source(evidence), choices) });

const questions = {
  "video-mode": { label: "What video mode needs to work?", read: (evidence) => confirmedVideoModes(evidence.res) },
  hdcp: { label: "Which HDCP version does the source require?", read: (evidence) => confirmedHdcpVersions(evidence.video) },
  "video-processing": patternQuestion("What must the product do to the picture?", (e) => e.processing, [
    ["Video wall composition", /\bvideo[- ]?wall\b/i],
    ["Multiview", /\b(?:multi[- ]?view|quad view|picture[- ]in[- ]picture)\b/i],
    ["Seamless switching", /\bseamless switching\b/i],
    ["Output scaling", /\b(?:scaling|scaler)\b/i],
    ["Scaling on every output", /\bscal\w*\b.{0,45}\b(?:each|all|every)\b.{0,20}\boutputs?\b|\b(?:each|all|every)\b.{0,20}\boutputs?\b.{0,45}\bscal\w*\b/i],
    ["EDID management", /\bedid management\b/i],
  ]),
  hdr: patternQuestion("Which HDR format needs to pass through?", (e) => e.video, [
    ["HDR10", /\bHDR10\b/i], ["HDR10+", /\bHDR10\+/i], ["Dolby Vision", /\bdolby vision\b/i], ["HLG", /\bHLG\b/],
  ]),
  "video-input": patternQuestion("Which input does the source need?", (e) => [...portEvidence(e, "input", true), ...e.headline], [
    ["USB-C video", /^(?:USB-C|USB type C)$|\bUSB[- ]C (?:video|in(?:put)?)\b/i],
    ["HDMI", /^HDMI(?:\s+[12]\.\d\w?)?$|\bHDMI (?:in(?:put)?|matrix|presentation)\b/i],
    ["DisplayPort", /\bDisplayPort\b/i],
    ["HDBaseT", /^(?:RJ45\s*\/\s*)?HDBaseT$|\b(?:HDBaseT|HDBT) in(?:put)?\b/i],
  ]),
  "video-output": patternQuestion("Which output does the display need?", (e) => [...portEvidence(e, "output", true), ...e.headline], [
    ["HDMI", /^HDMI(?:\s+[12]\.\d\w?)?$|\bHDMI (?:out(?:put)?|video wall)\b/i],
    ["HDBaseT", /^(?:RJ45\s*\/\s*)?HDBaseT$|\b(?:HDBaseT|HDBT) out(?:put)?\b/i],
    ["Local HDMI loop", /\bHDMI (?:loop|loop-through)\b/i],
    ["Mirrored HDMI output", /\bmirrored HDMI\b/i],
  ]),
  "hdmi-input-count": {
    label: "How many direct HDMI inputs are needed?",
    read: (e) => supportedThresholds(maximumPortCount(e, /^HDMI\b/i, "input"),
      [1, 2, 3, 4, 6, 8, 12, 16], (count) => `At least ${count} HDMI input${count === 1 ? "" : "s"}`),
  },
  "wall-output-count": {
    label: "How many displays must connect directly to one unit?",
    read: (e) => {
      const ports = maximumPortCount(e, /^HDMI\b|DisplayPort|HDBaseT/i, "output");
      const declared = highestNumber(e.headline, /\b(\d{1,2})[- ]outputs?\b/gi);
      return supportedThresholds(Math.max(ports, declared),
        [1, 2, 3, 4, 5, 6, 8, 12, 16], (count) => `At least ${count} direct display output${count === 1 ? "" : "s"}`);
    },
  },
  "presentation-wireless": patternQuestion("How do presenters share wirelessly?", (e) => [...e.headline, ...e.network], [
    ["AirPlay", /\bairplay\b/i], ["Miracast", /\bmiracast\b/i], ["Google Cast", /\b(?:chromecast|google cast)\b/i],
    ["WyreStorm presentation dongle", /\bAPO[- ]DG\d|\bpresentation dongle\b/i],
  ]),
  "presentation-workflow": patternQuestion("What needs to work when a laptop connects?", (e) => [...e.processing, ...e.video, ...e.network], [
    ["Extended desktop / MST", /\bMST\b|\bmulti[- ]stream transport\b/i],
    ["Several presenters on screen", /\bmulti[- ]?view\b|\bquad view\b/i],
    ["Wireless access to room camera and microphones", /\bwireless conferencing\b|\bwireless BYOM\b/i],
  ]),
  "laptop-charging": {
    label: "How much USB-C charging does the laptop need?",
    read: (e) => {
      // The model page lists both 60 W and 100 W. Require the revision
      // documentation before making a numeric charging recommendation.
      if (e.sku === "MX-0402-MST-V2") return [];
      const lines = [...e.headline, ...e.power, ...e.network].filter((line) => /\bUSB[- ]C\b/i.test(line));
      const watts = Math.max(
        highestNumber(lines, /\b(\d{2,3})\s*(?:watts?|w)\s*(?:PD\b|power delivery\b|charg\w*\b)/gi),
        highestNumber(lines, /\b(?:PD[23]?(?:\.0)?|power delivery|charg\w*)\b[^.\d|;]{0,22}(\d{2,3})\s*(?:watts?|w)\b/gi),
      );
      return supportedThresholds(watts, [30, 45, 60, 65, 90, 100], (count) => `At least ${count} W charging`);
    },
  },
  "extension-media": {
    label: "What cable or link is available for the run?",
    read: (evidence) => confirmedExtensionCableOptions(evidence.extensionCabling),
    selection: "single",
  },
  "extension-package": patternQuestion("Which part of the link do you need?", (e) => e.headline, [
    ["Transmitter and receiver kit", /\b(?:extender (?:kit|set)|transmitter and receiver|transmitter\s*\+\s*receiver)\b/i],
    ["Wall-plate endpoint", /\b(?:wall[- ]?plate|in[- ]wall|single gang|double gang)\b/i],
  ]),
  "audio-return": patternQuestion("Does audio need to return from the display?", (e) => e.video, [
    ["ARC", /\bARC\b|\baudio return channel\b/i], ["eARC", /\beARC\b/i],
  ]),
  "audio-output": patternQuestion("How should audio leave the product?", (e) => [...e.audio, ...portEvidence(e, "output")], [
    ["HDMI audio extraction", /\b(?:de[- ]?embed|extract(?:ion|or))\b/i],
    ["Balanced analogue output", /\bbalanced\b.{0,28}\b(?:out(?:put)?|analog(?:ue)?)\b|\b(?:out(?:put)?|analog(?:ue)?)\b.{0,28}\bbalanced\b|\bline out \(balanced\)/i],
    ["S/PDIF", /\bS\/?PDIF\b|\btoslink\b/i],
    ["Dante", /\bDante\b/i], ["AES67", /\bAES67\b/i],
  ]),
  "network-series": patternQuestion("Which NetworkHD series must this join?", (e) => e.classification, [
    ["NetworkHD 100", /^NetworkHD 100$/i], ["NetworkHD 500", /^NetworkHD 500$/i], ["NetworkHD 600", /^NetworkHD 600$/i],
  ]),
  "network-endpoint": patternQuestion("Which end of the AV-over-IP system do you need?", (e) => e.classification, [
    ["Encoder at the source", /^encoder$/i], ["Decoder at the display", /^decoder$/i],
    ["Configurable transceiver", /^(?:transceiver|encoder\/decoder)$/i],
  ]),
  "network-media": patternQuestion("What does the AV switch port provide?", (e) => e.network.filter((line) =>
    !/\b(?:auxiliary|pass[- ]?through|control|management)\b/i.test(line)), [
    ["Ethernet RJ45", /\bRJ[- ]?45\b/i],
    ["Fibre SFP / SFP+", /\bSFP\b|\bfib(?:re|er) (?:transceiver|decoder|encoder)\b/i],
    ["1 Gb AV link", /\b1\s*(?:GbE|GBase-T|G(?:b\/s)?\s+(?:RJ[- ]?45|SFP|Ethernet))\b/i],
    ["10 Gb AV link", /\b10\s*(?:GbE|GBase-T|G(?:b\/s)?\s+(?:RJ[- ]?45|SFP|Ethernet))\b/i],
  ]),
  "network-power": patternQuestion("How will the equipment be powered?", (e) => e.power, [
    ["Power over Ethernet", /\bPoE\b|\b802\.3a[ft]\b/i],
    ["PoE (802.3af)", /\b802\.3af\b/i],
    ["PoE+ (802.3at)", /\b802\.3at\b|\bPoE\+/i],
    ["IEEE 802.3bt PoE", /\b802\.3bt\b/i],
    ["HDBaseT remote power (PoH)", /\bPoH\b/i],
  ]),
  "network-video": patternQuestion("Which network video technology is required?", (e) => [...e.network, ...e.video], [
    ["SDVoE", /\bSDVoE\b/i], ["JPEG 2000", /\bJPEG[- ]?2000\b/i], ["H.264", /\bH\.?264\b/i],
    ["H.265 / HEVC", /\b(?:H\.?265|HEVC)\b/i], ["Uncompressed video", /\buncompressed\s+(?:[48]k\s+)?video\b/i],
  ]),
  "camera-network": patternQuestion("Which camera streaming protocol is required?", (e) => [...e.network, ...e.headline], [
    ["NDI", /\bNDI\b/i], ["NDI HX", /\bNDI[- ]?HX\b/i],
    ["RTSP", /\bRTSP\b/i], ["RTMP", /\bRTMP\b/i],
  ]),
  "camera-framing": patternQuestion("How should the camera frame the room?", (e) => e.headline, [
    ["Pan, tilt and zoom", /\bPTZ\b/i], ["Auto-framing", /\bauto[- ]?framing\b/i],
    ["Presenter tracking", /\b(?:presenter tracking|auto[- ]?tracking|AI tracking)\b/i],
  ]),
  "optical-zoom": {
    label: "How much optical zoom is needed?",
    read: (e) => supportedThresholds(highestNumber(e.headline, /\b(\d{1,2})\s*[x×]\s+optical zoom\b/gi),
      [3, 5, 10, 12, 20, 30], (zoom) => `At least ${zoom}× optical zoom`),
  },
  "speaker-load": patternQuestion("Which type of loudspeakers will this drive?", (e) => e.audio, [
    ["Low impedance (4 Ω / 8 Ω)", /\blow[- ]impedance\b|\b[48]\s*(?:ohms?|Ω)/i],
    ["70 V distributed loudspeakers", /\b70\s*V\b/i],
    ["100 V distributed loudspeakers", /\b100\s*V\b/i],
  ]),
  "speaker-outputs": {
    label: "How many loudspeaker channels are required?",
    read: (e) => {
      const channels = Math.max(maximumPortCount(e, /speaker/i, "output"),
        highestNumber(e.audio, /\b(\d{1,2})\s*[x×]\s*\d{1,3}\s*w(?:atts?)?\b/gi));
      return supportedThresholds(channels, [2, 4, 8], (count) => `At least ${count} speaker channels`);
    },
  },
  "amplifier-rating": {
    label: "Which channel power rating is required?",
    read: (e) => {
      const ratings = new Map<string, FinderFeatureOption>();
      for (const line of e.audio.filter((text) => /\b(?:output|mono|stereo|amplifi\w*)\b/i.test(text))) {
        for (const [, channels, watts] of line.matchAll(/\b(\d{1,2})\s*[x×]\s*(\d{2,4})\s*(?:w|watts?)\b/gi)) {
          const label = `${channels} × ${watts} W`;
          ratings.set(label, { value: label, label });
        }
      }
      return [...ratings.values()];
    },
  },
  "audio-processing": patternQuestion("What audio processing must be built in?", (e) => e.audio, [
    ["Acoustic echo cancellation (AEC)", /\bAEC\b|\bacoustic echo cancellation\b/i],
    ["Equalisation (EQ)", /\bEQ\b|\bequali[sz]ation\b/i],
    ["Signal delay", /\bdelay\b/i], ["Matrix mixing", /\bmatrix mix(?:er|ing)?\b/i],
  ]),
  "microphone-input": patternQuestion("What does the microphone input need?", (e) => [...e.audio, ...e.power, ...portEvidence(e, "input")], [
    ["48 V phantom power", /\bphantom power\b|\b48\s*v\s*phantom\b/i],
    ["Balanced microphone input", /\bbalanced mic(?:rophone)?\b|\bmic(?:rophone)? input \(balanced\)/i],
  ]),
  "usb-rate": {
    label: "Which USB standard must the product carry?",
    read: (e) => {
      const networkUsb = /^NHD-/.test(e.sku) ? findUsbProductRule(e.sku) : undefined;
      const evidence = networkUsb ? networkUsb.tierRules.map(rule => rule.usbStandard) : e.usbSpeed;
      return confirmedUsbStandards(evidence).map(({ id, label }) => ({ value: id, label }));
    },
  },
  "usb-ports": patternQuestion("Which physical USB ports must be available?", (e) => [...e.usb, ...e.ports.flatMap((port) => strings(port.connector))], [
    ["USB-A", /\bUSB[- ]?(?:type\s*)?A\b/i], ["USB-B", /\bUSB[- ]?(?:type\s*)?B\b/i], ["USB-C", /\bUSB[- ]?(?:type\s*)?C\b/i],
  ]),
  "usb-operation": patternQuestion("How do the computer and peripherals connect?", (e) => e.headline, [
    ["Remote USB peripherals", /\bUSB\b.{0,30}\bextend(?:er|s|ing|ed|sion)\b|\bUSB extender\b/i],
    ["Switch peripherals between computers", /\b(?:USB|KVM) switch(?:er)?\b|\b(?:USB|host) switching\b/i],
    ["Video and keyboard/mouse extension", /\bKVM\b.{0,30}\bextend(?:er|ed|ing|sion)\b|\bHDMI KVM\b/i],
  ]),
  "control-form": patternQuestion("Where will people or automations operate the system?", (e) => e.headline, [
    ["Central controller", /\bcentral controller\b|\bcontrol flow system\b/i],
    ["Touchscreen", /\btouch[- ]?(?:screen|panel)\b/i], ["Physical keypad", /\bkeypad\b|\bbutton panel\b/i],
    ["Protocol bridge or I/O expansion", /\bprotocol (?:converter|bridge)\b|\bcontrol hub\b/i],
  ]),
  "control-io": patternQuestion("Which control signal must the equipment accept?", (e) => e.control, [
    ["RS-232", /\bRS[- ]?232\b/i], ["RS-422", /\b(?:RS[- ]?)?422\b/i], ["RS-485", /\b(?:RS[- ]?)?485\b/i],
    ["IR", /\bIR\b|\binfrared\b/i], ["Relay", /\brelays?\b|\bcontact closure\b/i],
    ["GPIO", /\bGPIO\b/i], ["CEC", /\bCEC\b/i], ["IP API / Telnet", /\b(?:API|telnet)\b/i],
  ]),
  "serial-count": {
    label: "How many serial ports are needed?",
    read: (e) => {
      const count = Math.max(maximumPortCount(e, /RS[- ]?232|serial/i), highestNumber(e.control, /\b(\d{1,2})\s*[x×]\s*(?:configurable\s*)?RS[- ]?232\b/gi));
      return supportedThresholds(count, [1, 2, 4, 8], (ports) => `At least ${ports} serial ports`);
    },
  },
  mounting: patternQuestion("Where must the unit fit?", (e) => e.mechanics, [
    ["Rack", /\brack[- ]?mount|\b1U (?:rack|chassis)\b/i], ["Wall plate", /\b(?:wall[- ]?plate|in[- ]wall|gang wall)\b/i],
    ["Tabletop", /\btable[- ]?top\b/i],
  ]),
} satisfies Record<string, Question>;

export type FinderFeatureId = keyof typeof questions;

export function supportsFinderFeature(product: WingmanProductLike, { id, value }: { id: FinderFeatureId; value: string }) {
  return questions[id].read(productEvidence(product)).some((option) => option.value === value);
}

const groupQuestions: Record<FinderNeed, FinderFeatureId[]> = {
  present: ["video-input", "presentation-wireless", "presentation-workflow", "laptop-charging", "hdmi-input-count", "video-mode", "hdcp", "usb-ports", "audio-output", "mounting"],
  extend: ["extension-media", "extension-package", "video-input", "usb-ports", "video-mode", "usb-rate", "audio-return", "network-power", "hdcp", "hdr", "control-io"],
  duplicate: ["hdr", "audio-output", "control-io", "mounting"],
  matrix: ["video-input", "video-output", "video-processing", "hdmi-input-count", "video-mode", "laptop-charging", "hdcp", "hdr", "audio-output", "control-io", "mounting"],
  network: ["network-endpoint", "network-series", "video-mode", "network-media", "video-processing", "video-input", "video-output", "audio-output", "usb-rate", "control-io", "mounting", "hdmi-input-count", "network-video", "network-power", "hdr", "hdcp"],
  camera: ["camera-network", "camera-framing", "optical-zoom", "video-mode", "usb-ports", "network-power", "control-io"],
  wall: ["wall-output-count", "video-processing", "video-input", "video-mode", "hdcp", "hdr", "audio-output", "control-io", "mounting"],
  sound: ["speaker-load", "speaker-outputs", "amplifier-rating", "audio-output", "audio-processing", "microphone-input", "network-power", "control-io", "mounting"],
  usb: ["usb-rate", "usb-ports", "usb-operation", "extension-media", "extension-package", "network-power", "video-mode"],
  control: ["control-form", "control-io", "serial-count", "network-power", "mounting"],
  "not-sure": [],
};

export function readFinderFeatureFacts(need: FinderNeed, product: WingmanProductLike): FinderFeatureQuestion[] {
  if (!groupQuestions[need].length) return [];
  const evidence = productEvidence(product);
  return groupQuestions[need].map((id) => {
    const question: Question = questions[id];
    return { id, label: question.label, options: question.read(evidence), selection: question.selection };
  });
}

export function meetsFinderFeatureAnswers(facts: FinderFeatureQuestion[], answers: FinderFeatureAnswers): boolean {
  return Object.entries(answers).every(([id, values]) => {
    const options = facts.find((field) => field.id === id)?.options ?? [];
    return values.every((value) => options.some((option) => option.value === value));
  });
}

export function finderFeatureQuestions(products: FinderFeatureQuestion[][], answers: FinderFeatureAnswers): FinderFeatureQuestion[] {
  if (!products.length) return [];
  const current = products.filter((facts) => meetsFinderFeatureAnswers(facts, answers));
  const meaningful = current.length > 1 ? current : products;
  return products[0].flatMap(({ id, label, selection }) => {
    if (id === "extension-media") return [{ id, label, options: extensionCableOptions, selection }];
    const allOptions = new Map<string, FinderFeatureOption>();
    for (const facts of products) {
      for (const option of facts.find((field) => field.id === id)?.options ?? []) allOptions.set(option.value, option);
    }
    const options = [...allOptions.values()];
    if (answers[id]?.length) return [{ id, label, options }];
    const dividesCandidates = options.some(({ value }) => {
      const count = meaningful.filter((facts) => facts.find((field) => field.id === id)?.options.some((option) => option.value === value)).length;
      return count > 0 && count < meaningful.length;
    });
    return dividesCandidates ? [{ id, label, options }] : [];
  });
}
