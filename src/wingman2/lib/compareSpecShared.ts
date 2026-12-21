/**
 * Shared spec sheet types and normalizer helpers for the Compare engines.
 *
 * Both compareSpecEngine and compareGovernedBattleCard build SpecSheet values
 * from different source formats. Keeping these helpers in a neutral module
 * gives both normalisers the same classification, capability and port logic
 * without a circular dependency between them.
 */

/* ------------------------------------------------------------------ types */

export type SpecClass =
  | "AVOIP"
  | "HDBASET"
  | "MATRIX"
  | "DISTRIBUTION"
  | "PRESENTATION"
  | "VIDEO_WALL"
  | "MULTIVIEW"
  | "EXTENDER"
  | "USB_EXTENSION"
  | "WIRELESS_PRESENTATION"
  | "AUDIO"
  | "CONTROL"
  | "CAMERA"
  | "UNKNOWN";

export type SpecRole =
  | "transmitter"
  | "receiver"
  | "transceiver"
  | "matrix"
  | "switcher"
  | "processor"
  | "extender-kit"
  | "controller"
  | "amplifier"
  | "dongle"
  | "camera"
  | "unknown";

export type SpecTransport =
  | "hdmi"
  | "hdbaset"
  | "fiber"
  | "avoip-1g"
  | "avoip-10g"
  | "usb"
  | "wireless"
  | "sdi"
  | "dtp"
  | "hybrid"
  | "unknown";

export type Citation = {
  label: string;
  url?: string;
  detail?: string;
};

/**
 * The human reviewer trail behind a `verified` WyreStorm sheet: who confirmed
 * the spec-critical fields, when, and the official source they confirmed
 * against. Only present when the governed profile is human-verified
 * (`status: "verified"` + an evidence entry with a source URL).
 */
export type ReviewerEvidence = {
  url: string;
  reviewer: string;
  reviewedOn: string;
};

export type ConnectionItem = {
  type: string;
  count: number;
  detail?: string;
};

export type SpecConnections = {
  videoInputs: ConnectionItem[];
  videoOutputs: ConnectionItem[];
  usb: ConnectionItem[];
  network: ConnectionItem[];
  audioInputs: ConnectionItem[];
  audioOutputs: ConnectionItem[];
  control: ConnectionItem[];
};

/** null = not verified; false = explicitly unsupported; string = irrelevant to this product. */
export type CapabilityState = true | false | null | "not-applicable";

export type SpecCapabilities = {
  wirelessCasting: CapabilityState;
  byom: CapabilityState;
  multiview: CapabilityState;
  scaling: CapabilityState;
  videoWall: CapabilityState;
  kvm: CapabilityState;
};

export type AudioReturnSupport = "ARC" | "eARC" | null;

/** One documented extender operating mode, normalised into comparison fields. */
export type ExtenderOperatingModeSpec = {
  metres: number;
  maxResolutionLabel: string;
  resolutionRank: number;
  chroma: string;
  chromaRank: number;
  bandwidthGbps: number | null;
  usbVersion: string;
  usbRank: number;
  audioOptions: string[];
  audioReturn: AudioReturnSupport;
};

export type SpecSheet = {
  sku: string;
  brand: string;
  name: string;
  family: string;
  summary: string;
  specClass: SpecClass;
  role: SpecRole;
  transport: SpecTransport;
  transportLabel: string;
  maxResolutionLabel: string;
  resolutionRank: number; // 0 = unknown
  chroma: string;
  chromaRank: number; // 0 = unknown
  hdr: boolean | null;
  bandwidthGbps: number | null;
  /** Documented operating modes when the product has a mode table. */
  operatingModes?: ExtenderOperatingModeSpec[];
  hdmiIn: number | null;
  hdmiOut: number | null;
  routedIn: number | null;
  routedOut: number | null;
  physicalOut?: number | null;
  mirroredOut?: number | null;
  usbVersion: string;
  usbRank: number; // 0 unknown, 2 = USB2, 3 = USB3
  /** USB truth from generated technicalEvidence, when that evidence exists. */
  evidenceUsbVersion?: string;
  audioOptions: string[];
  controlOptions: string[];
  audioReturn?: AudioReturnSupport;
  audioOnly?: boolean;
  distanceM: number | null;
  poe: string;
  connections?: SpecConnections;
  capabilities?: SpecCapabilities;
  inputSummary?: string;
  routedOutputSummary?: string;
  mirroredOutputSummary?: string;
  loopOutputSummary?: string;
  audioSummary?: string;
  controlSummary?: string;
  matrixSize?: string;
  verificationStatus?: "verified" | "verified-with-warning" | "inferred" | "missing" | "conflicting";
  citations: Citation[];
  /** Reviewer trail when this sheet is backed by a human-verified governed profile. */
  reviewerEvidence?: ReviewerEvidence;
  imageUrl?: string;
};

export type SpecPort = {
  count?: unknown;
  connector?: unknown;
  direction?: unknown;
  category?: unknown;
  detail?: unknown;
};

/* ---------------------------------------------------------------- helpers */

export function key(value: unknown): string {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function text(value: unknown): string {
  return String(value ?? "").trim();
}

export function num(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function anyTextMatch(values: unknown[], pattern: RegExp): boolean {
  return values.some((value) => pattern.test(text(value)));
}

/** Audio-return capability evidenced in the product name, summary or spec lists. */
export function detectAudioReturn(values: unknown[]): AudioReturnSupport {
  if (anyTextMatch(values, /\bearc\b/i)) return "eARC";
  return anyTextMatch(values, /\barc\b/i) ? "ARC" : null;
}

const AUDIO_EXTENDER = /(?:^|\s)audio(?:[- ]?only)?\s+extenders?\b/i;
const AUDIO_ONLY = /(?:^|\s)audio[- ]?only\b/i;

export function isAudioExtenderText(value: unknown): boolean {
  return AUDIO_EXTENDER.test(text(value));
}

/** Structured technology code used for audio-only extension products. */
export function isAudioOnlyTechnology(value: unknown): boolean {
  return /^audio[\s_-]*extension$/i.test(text(value));
}

/** Resolution field that explicitly says the product carries no video. */
export function isAudioOnlyResolution(value: unknown): boolean {
  return /^audio[\s_-]*only$/i.test(text(value));
}

export function isAudioOnlyExtender(values: unknown[]): boolean {
  return anyTextMatch(values, AUDIO_ONLY) || values.some(isAudioExtenderText);
}

export function classFromText(t: string): SpecClass {
  const s = t.toLowerCase();
  if (/av.?o(ver)?.?ip|avoip|networkhd|sdvoe|nvx|zyper|mxnet|vinx|ndi/.test(s)) return "AVOIP";
  if (/video\s*wall/.test(s)) return "VIDEO_WALL";
  // Function outranks transport/capability keywords: an "8x8 HDBaseT matrix"
  // or a "matrix switching / multiview" product IS a matrix - its transport
  // (HDBaseT vs HDMI) is captured separately by transportFrom() and expressed
  // through the transport verdict, and multiview is a capability, not the
  // product class. Checking hdbaset/multiview first classified every real
  // matrix out of the MATRIX class, leaving mis-sized boxes as the only
  // candidates for matrix competitors.
  if (/matrix/.test(s)) return "MATRIX";
  // Splitter / distribution amplifier - after matrix, before the generic
  // audio/switcher rules so a "1x4 HDMI splitter with audio breakout" is
  // distribution, not audio.
  if (/splitter|distribution\s*amp|distribution\b|duplicator/.test(s)) return "DISTRIBUTION";
  // Product purpose outranks transport. A presentation switcher with an
  // HDBaseT input/output remains a PRESENTATION product, not an extender.
  if (/presentation|collab.*switch|room.*switch/.test(s)) return "PRESENTATION";
  if (/hdbaset|hdbt/.test(s)) return "HDBASET";
  if (/multiview|multi-view/.test(s)) return "MULTIVIEW";
  if (/switcher|switch\b/.test(s)) return "PRESENTATION";
  if (/usb.*ext|extender.*usb/.test(s)) return "USB_EXTENSION";
  if (/extender|extension/.test(s)) return "EXTENDER";
  if (/wireless|clickshare|airtame|casting|byod|solstice/.test(s)) return "WIRELESS_PRESENTATION";
  if (/camera|ptz/.test(s)) return "CAMERA";
  if (/audio|amplifier|amp\b|dsp|dante/.test(s)) return "AUDIO";
  if (/control|automation/.test(s)) return "CONTROL";
  return "UNKNOWN";
}

export function roleFromText(t: string): SpecRole {
  const s = t.toLowerCase();
  if (/transceiver/.test(s)) return "transceiver";
  // A "matrix kit" (matrix bundled with receivers) is a matrix, not an
  // extender kit - check matrix before the kit/pair patterns.
  if (/matrix/.test(s)) return "matrix";
  if (/kit|tx\s*\/\s*rx|tx\+rx|pair/.test(s)) return "extender-kit";
  // A wireless conferencing / presentation hub is the room-side receiving unit
  // of the casting system (ClickShare hub vs the laptop-side button/dongle),
  // mirroring the base catalogue rows that label the same products
  // "receiver / hub". Without this, the CLICKSHARE-* prefixed SKUs reps type
  // classify as role "unknown" and can never produce a verified decision.
  if (/\bhub\b/.test(s) && /wireless|conferencing|presentation/.test(s) && !/peripheral/.test(s)) return "receiver";
  if (/encoder|transmitter|\btx\b/.test(s)) return "transmitter";
  if (/decoder|receiver|\brx\b/.test(s)) return "receiver";
  if (/switcher|switch\b/.test(s)) return "switcher";
  if (/processor/.test(s)) return "processor";
  if (/controller|control processor/.test(s)) return "controller";
  if (/amplifier|amp\b/.test(s)) return "amplifier";
  if (/dongle/.test(s)) return "dongle";
  if (/camera|ptz/.test(s)) return "camera";
  return "unknown";
}

export function hasFiberTransportEvidence(value: string): boolean {
  return /\bfiber\b|\bfibre\b|\bom[1-4]\b|\bsfp\b|optical\s+(?:fiber|fibre|link|transport|network|sfp|output|input)/.test(value.toLowerCase());
}

// USB extenders sometimes list an optional fiber link. Only suppress a fiber
// transport read when the product is primarily a USB extender, not when a
// genuine fiber video/KVM extender also carries a USB control path.
export function isUsbPrimaryExtenderText(value: string): boolean {
  const s = value.toLowerCase();
  return (
    /\busb(?:\s*[23](?:\.\d|x)?)?\s+(?:extender|extension|encoder(?:\/decoder)?|decoder|kit|host-to-peripheral)\b/.test(s) ||
    /\bextend(?:s|ing)?\s+usb\b/.test(s) ||
    /\busb(?:\s*[23](?:\.\d|x)?)?\s+(?:over|via)\b/.test(s)
  );
}

export function transportFrom(classGuess: SpecClass, sources: string[]): {
  transport: SpecTransport;
  label: string;
} {
  const s = sources.join(" ").toLowerCase();
  if (classGuess === "AVOIP" || /av.?over.?ip|avoip/.test(s)) {
    if (/10g|10\s*gbe|10gbe|sdvoe/.test(s)) return { transport: "avoip-10g", label: "AVoIP (10GbE)" };
    return { transport: "avoip-1g", label: "AVoIP (1GbE)" };
  }
  if (/hdbaset|hdbt/.test(s)) return { transport: "hdbaset", label: "HDBaseT" };
  // Fiber extenders are a distinct signal architecture. Without this gate the
  // word "HDMI" in a fiber product's title/summary would classify it as a
  // direct HDMI extender and let it lead a copper/HDBaseT comparison as an
  // equivalent instead of an architecture alternative. Restrict this to
  // extension products: matrices with optional fiber I/O cards and USB-first
  // extenders with an optional fiber link must keep their existing transport
  // classification.
  if (
    (classGuess === "EXTENDER" || classGuess === "HDBASET" || classGuess === "USB_EXTENSION") &&
    !isUsbPrimaryExtenderText(s) &&
    hasFiberTransportEvidence(s)
  ) {
    return { transport: "fiber", label: "Fiber" };
  }
  if (/wireless|wi-?fi|casting/.test(s)) return { transport: "wireless", label: "Wireless" };
  if (/\busb\b/.test(s) && classGuess === "USB_EXTENSION") return { transport: "usb", label: "USB extension" };
  if (/sdi/.test(s)) return { transport: "sdi", label: "SDI" };
  if (/hdmi/.test(s)) return { transport: "hdmi", label: "HDMI" };
  return { transport: "unknown", label: "Unverified" };
}

export const emptyConnections = (): SpecConnections => ({
  videoInputs: [], videoOutputs: [], usb: [], network: [],
  audioInputs: [], audioOutputs: [], control: [],
});

export const emptyCapabilities = (): SpecCapabilities => ({
  wirelessCasting: null, byom: null, multiview: null,
  scaling: null, videoWall: null, kvm: null,
});

export function uniq(list: string[]): string[] {
  return Array.from(new Set(list.map((item) => item.trim()).filter(Boolean)));
}

export function rankUsb(label: string): number {
  const t = label.toLowerCase();
  if (/usb\s*3|3\.[012x]|usb\s*10\s*gbps/.test(t)) return 3;
  if (/usb\s*2|2\.0/.test(t)) return 2;
  if (/usb/.test(t)) return 1;
  return 0;
}

export type VerdictSummaryInput = { verdict: string };

/** Count comparable, matched, exceeded, gap and unverified field verdicts once. */
export function summariseVerdicts<T extends VerdictSummaryInput>(verdicts: T[]) {
  const comparable = verdicts.filter((verdict) => verdict.verdict !== "unverified");
  const matched = comparable.filter((verdict) => verdict.verdict === "match" || verdict.verdict === "exceeds");
  const exceeded = matched.filter((verdict) => verdict.verdict === "exceeds");
  const gaps = comparable.filter((verdict) => verdict.verdict === "gap");
  const unverified = verdicts.filter((verdict) => verdict.verdict === "unverified");
  return {
    comparable,
    matched,
    exceeded,
    gaps,
    unverified,
    comparableFields: comparable.length,
    matchedFields: matched.length,
    gapFields: gaps.length,
    rating: comparable.length === 0 ? 0 : Math.round((matched.length / comparable.length) * 100),
  };
}

export function parseDistanceM(label: string): number | null {
  const m = /(\d{2,4})\s*m\b/i.exec(label);
  return m ? Number(m[1]) : null;
}

function explicitCapability(source: string, positive: RegExp, negative: RegExp): CapabilityState {
  if (negative.test(source)) return false;
  if (positive.test(source)) return true;
  return null;
}

export function capabilitiesFromEvidence(values: unknown[]): SpecCapabilities {
  const source = values.map(text).filter(Boolean).join(" ");
  return {
    wirelessCasting: explicitCapability(source, /wireless (?:screen )?(?:casting|presentation)|airplay|miracast|google cast/i, /no (?:wireless )?(?:casting|presentation)|without wireless/i),
    byom: explicitCapability(source, /\bbyom\b|bring your own meeting/i, /no \bbyom\b|without \bbyom\b/i),
    multiview: explicitCapability(source, /multi[- ]?view|multiple (?:sources|windows).*(?:screen|display)/i, /no multi[- ]?view|without multi[- ]?view/i),
    scaling: explicitCapability(source, /\bscal(?:er|ing)\b/i, /no (?:video )?scal(?:er|ing)|without (?:video )?scal(?:er|ing)/i),
    videoWall: explicitCapability(source, /video wall/i, /no video wall|without video wall/i),
    kvm: explicitCapability(source, /\bkvm\b|keyboard.*mouse/i, /no \bkvm\b|without \bkvm\b/i),
  };
}

export function connectionItems(list: unknown): ConnectionItem[] {
  if (!Array.isArray(list)) return [];
  return (list as Array<Record<string, unknown>>)
    .map((port) => ({
      type: text(port.type || port.connector),
      count: num(port.count) ?? 0,
      detail: text(port.detail) || undefined,
    }))
    .filter((port) => port.type && port.count > 0);
}

export function connectionsFromPorts(ports: SpecPort[]): SpecConnections {
  const result = emptyConnections();
  for (const port of ports) {
    const item = connectionItems([port])[0];
    if (!item) continue;
    const direction = text(port.direction).toLowerCase();
    const category = text(port.category).toLowerCase();
    if (category === "video" && direction === "input") result.videoInputs.push(item);
    else if (category === "video" && direction === "output") result.videoOutputs.push(item);
    else if (category === "usb") result.usb.push(item);
    else if (category === "network") result.network.push(item);
    else if (category === "audio" && direction === "input") result.audioInputs.push(item);
    else if (category === "audio" && direction === "output") result.audioOutputs.push(item);
    else if (category === "control") result.control.push(item);
  }
  return result;
}

export function capabilitiesFromFeatureRecord(record: Record<string, unknown>): SpecCapabilities {
  const result = emptyCapabilities();
  const aliases: Record<keyof SpecCapabilities, string[]> = {
    wirelessCasting: ["wirelessCasting", "wirelessPresentation"], byom: ["byom"],
    multiview: ["multiview", "multiView"], scaling: ["scaling", "scaler"],
    videoWall: ["videoWall", "videoWallProcessing"], kvm: ["kvm", "usbKvm"],
  };
  for (const [capability, names] of Object.entries(aliases) as Array<[keyof SpecCapabilities, string[]]>) {
    const value = names.map((name) => record[name]).find((candidate) => typeof candidate === "boolean");
    if (typeof value === "boolean") result[capability] = value;
  }
  return result;
}
