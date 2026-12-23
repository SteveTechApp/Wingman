/**
 * Shared spec sheet types and normalizer helpers for the Compare engines.
 *
 * Both compareSpecEngine and compareGovernedBattleCard build SpecSheet values
 * from different source formats. Keeping these helpers in a neutral module
 * gives both normalisers the same classification, capability and port logic
 * without a circular dependency between them.
 */

import type { ControlCategoryScope, SpecClass, SpecRole } from "./compareRoleClassification";

export type { ControlCategoryScope, SpecClass, SpecRole };

/* ------------------------------------------------------------------ types */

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
  | "hdbaset-like"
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
  /** Classification of a CONTROL sheet's catalogue category, when one exists. */
  controlCategoryScope?: ControlCategoryScope;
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

export {
  isAudioExtenderText,
  isAudioOnlyExtender,
  isAudioOnlyResolution,
  isAudioOnlyTechnology,
} from "../../../server/shared/audio-only-rules.mjs";

export { classFromText, roleFromText } from "./compareRoleClassification";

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
  if (
    classGuess === "AVOIP" ||
    /av.?over.?ip|avoip/.test(s) ||
    ((classGuess === "MULTIVIEW" || classGuess === "VIDEO_WALL") && /dante\s*av|\bav-a\b/.test(s))
  ) {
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
  // Wi-Fi on a control processor is a management interface, not a wireless
  // presentation/AV transport.
  if (classGuess !== "CONTROL" && /wireless|wi-?fi|casting/.test(s)) return { transport: "wireless", label: "Wireless" };
  if (/\busb\b/.test(s) && classGuess === "USB_EXTENSION") return { transport: "usb", label: "USB extension" };
  // Cameras commonly expose SDI, HDMI and IP simultaneously; HDMI is the
  // shared interface on the WyreStorm PTZ range, so prefer it when present.
  if (classGuess === "CAMERA") {
    if (/hdmi/.test(s)) return { transport: "hdmi", label: "HDMI" };
    if (/sdi/.test(s)) return { transport: "sdi", label: "SDI" };
  }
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
  const similar = comparable.filter((verdict) => verdict.verdict === "similar");
  const matched = comparable.filter(
    (verdict) => verdict.verdict === "match" || verdict.verdict === "exceeds" || verdict.verdict === "similar",
  );
  const exceeded = matched.filter((verdict) => verdict.verdict === "exceeds");
  const gaps = comparable.filter((verdict) => verdict.verdict === "gap");
  const unverified = verdicts.filter((verdict) => verdict.verdict === "unverified");
  return {
    comparable,
    similar,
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

const UMBRELLA_MULTIVIEW_LABEL = /\bvideo\s*wall\s*\/\s*multi-?view\b/i;
const EXPLICIT_MULTIVIEW_LAYOUT = /\b(?:multi[\s-]*view(?:er)?|picture[\s-]*in[\s-]*picture|pip|pbp|quad[\s-]*view|multi[\s-]*window|multiple sources on one output)\b/i;

function hasStructuredMultiviewFeatureList(product: Record<string, any>): boolean {
  return Array.isArray(product.features) ||
    Array.isArray(product.technicalProfile?.features) ||
    Array.isArray(product.technicalProfile?.video?.processing);
}

/**
 * True only when the WyreStorm product has explicit multiview evidence: a
 * standalone multiview feature, PIP/quad/multi-window layout support, or a
 * built profile marker. Marketing umbrella labels such as "Video Wall /
 * Multiview" and derived search tags do not count: plain video-wall matrices
 * share them without composing several sources on one output.
 */
export function hasExplicitMultiviewEvidence(product: unknown, fallbackText = ""): boolean {
  if (product && typeof product === "object" && !Array.isArray(product)) {
    const record = product as Record<string, any>;
    if (record.features && !Array.isArray(record.features) && typeof record.features === "object") {
      return record.features.explicitMultiview === true;
    }

    const labels: string[] = [];
    const collect = (value: unknown) => {
      if (typeof value === "string") {
        labels.push(value);
      } else if (Array.isArray(value)) {
        for (const item of value) collect(item);
      } else if (value && typeof value === "object" && !Array.isArray(value)) {
        const entry = value as Record<string, unknown>;
        for (const field of [entry.label, entry.id, entry.evidence]) {
          if (typeof field === "string") labels.push(field);
        }
      }
    };
    collect(record.features);
    collect(record.technicalProfile?.features);
    collect(record.technicalProfile?.video?.processing);
    collect(record.technicalProfile?.governedSpecification?.features);

    if (labels.length > 0) {
      for (const raw of labels) {
        const label = raw.trim();
        if (!label || UMBRELLA_MULTIVIEW_LABEL.test(label)) continue;
        if (EXPLICIT_MULTIVIEW_LAYOUT.test(label)) return true;
      }
      if (hasStructuredMultiviewFeatureList(record)) return false;
    }
  }

  const cleaned = String(fallbackText ?? "").replace(/\bvideo\s*wall\s*\/\s*multi-?view\b/gi, " ");
  return EXPLICIT_MULTIVIEW_LAYOUT.test(cleaned);
}
