/**
 * Shared role, catalogue-category and transport classification for Compare.
 *
 * The spec engine, competitor decision classifier, governed decision snapshot
 * and decision copy helpers all classify the same competitor evidence. Keeping
 * the spec class, role, declared catalogue-category, endpoint-role and
 * transport-class rules here gives those callers one source instead of drifting
 * copies.
 */

import type { CompareEndpointRole, CompareTransportClass } from "./competitorMatchDecisionLedger";
import type { ProductTechnologyProfile } from "../types/technologyProfile";
import { normaliseProductTechnology } from "./technologyNormalizer";
import { detectProprietaryHdbasetLikeTransport } from "./compareTransportSimilarity";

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
  | "ptz-camera"
  | "camera"
  | "webcam"
  | "camera-bridge"
  | "video-bar"
  | "unknown";

export type ControlCategoryScope = "control-processor" | "avoip-controller" | "generic";

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function lower(value: unknown): string {
  return text(value).toLowerCase();
}

/* ------------------------------------------------ spec class and role text */

export function classFromText(t: string): SpecClass {
  const s = t.toLowerCase();
  // A NetworkHD/AVoIP system controller is CONTROL hardware, not an AVoIP
  // encoder or decoder, even though its classification path starts with the
  // NetworkHD product family.
  if (
    /\bcontroller\b/.test(s) &&
    /\b(?:networkhd|av.?over.?ip|avoip)\b/.test(s) &&
    !/\b(?:encoder|decoder|transceiver|matrix|switcher)\b/.test(s)
  ) return "CONTROL";
  // NDI workflow gateways/encoders are AVoIP, but NDI-capable PTZ cameras are
  // camera endpoints first. Check the workflow phrases before treating bare
  // NDI as AVoIP so CAM-210-NDI-PTZ is not pulled into the encoder class.
  if (/av.?o(ver)?.?ip|avoip|networkhd|sdvoe|nvx|zyper|mxnet|vinx|\bndi\s+(?:workflow|encoder|decoder|bridge|gateway)\b|\bndi\s+to\s+av\b/.test(s)) return "AVOIP";
  // Function outranks transport/capability keywords: an "8x8 HDBaseT matrix"
  // or a "matrix switching / multiview" product IS a matrix - its transport
  // (HDBaseT vs HDMI) is captured separately by transportFrom() and expressed
  // through the transport verdict, and multiview is a capability, not the
  // product class. Checking hdbaset/multiview first classified every real
  // matrix out of the MATRIX class, leaving mis-sized boxes as the only
  // candidates for matrix competitors.
  if (/matrix/.test(s)) return "MATRIX";
  if (/video[\s_-]*wall|videowall/.test(s)) return "VIDEO_WALL";
  // Splitter / distribution amplifier - after matrix, before the generic
  // audio/switcher rules so a "1x4 HDMI splitter with audio breakout" is
  // distribution, not audio.
  if (/splitter|distribution\s*amp|distribution\b|duplicator/.test(s)) return "DISTRIBUTION";
  // Product purpose outranks transport. A presentation switcher with an
  // HDBaseT input/output remains a PRESENTATION product, not an extender.
  if (/presentation|collab.*switch|room.*switch/.test(s)) return "PRESENTATION";
  if (/hdbaset|hdbt/.test(s)) return "HDBASET";
  if (/multi[\s_-]*view/.test(s)) return "MULTIVIEW";
  if (/switcher|switch\b/.test(s)) return "PRESENTATION";
  if (/usb.*ext|extender.*usb/.test(s)) return "USB_EXTENSION";
  if (/extender|extension/.test(s)) return "EXTENDER";
  if (/wireless|clickshare|airtame|casting|byod|solstice/.test(s)) return "WIRELESS_PRESENTATION";
  if (/camera|ptz|webcam|\bpov\b/.test(s)) return "CAMERA";
  if (/\bndi\b/.test(s)) return "AVOIP";
  if (/audio|amplifier|amp\b|dsp|dante/.test(s)) return "AUDIO";
  if (/control|automation/.test(s)) return "CONTROL";
  return "UNKNOWN";
}

function isWirelessHubText(value: string): boolean {
  return /\bhub\b/.test(value) && /wireless|conferencing|presentation/.test(value) && !/peripheral/.test(value);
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
  if (isWirelessHubText(s)) return "receiver";
  if (/encoder|transmitter|\btx\b/.test(s)) return "transmitter";
  if (/decoder|receiver|\brx\b/.test(s)) return "receiver";
  if (/switcher|switch\b/.test(s)) return "switcher";
  // Video wall / multiview processors outrank the generic word "controller"
  // in a product name such as "Display Controller".
  if (/video[\s_-]*wall(?:[\s_-]*processor)?|videowall(?:\s*processor)?/.test(s)) return "processor";
  if (/multiviewer|multi[\s_-]*view\s*processor/.test(s)) return "processor";
  // "Control processor" is a controller, not a generic signal processor.
  if (/controller|control processor/.test(s)) return "controller";
  if (/processor/.test(s)) return "processor";
  if (/amplifier|amp\b/.test(s)) return "amplifier";
  if (/dongle/.test(s)) return "dongle";
  // Camera hardware needs role-level separation. A bridge/mixer, all-in-one
  // video bar, USB webcam and PTZ camera are not interchangeable products.
  if (/\bmulti[- ]?camera\s+(?:video\s+)?bridge\b|\bcamera\s+bridge\b|\bcamera\s+mixer\b/.test(s)) return "camera-bridge";
  if (/\b(?:video|conference|conferencing)\s*bar\b|\ball-in-one\s+video\s+bar\b/.test(s)) return "video-bar";
  if (/\b(?:ptz|pan[\s-]*tilt[\s-]*zoom|visca)\b/.test(s)) return "ptz-camera";
  if (/\bwebcam\b|\busb\s+camera\b/.test(s)) return "webcam";
  if (/\bcamera\b|\bpov\b/.test(s)) return "camera";
  return "unknown";
}

/* ------------------------------------------ declared catalogue categories */

type DeclaredCategory = {
  specClass: SpecClass;
  controlCategoryScope?: ControlCategoryScope;
};

// Every category literal declared by the competitor catalogue and its source
// CSVs is listed here. The category alone decides the spec class; summary or
// technology prose must not reclassify a product with an unknown label.
const DECLARED_CATEGORIES: Record<string, DeclaredCategory> = {
  avoip: { specClass: "AVOIP" },
  "av-over-ip endpoint": { specClass: "AVOIP" },
  "encoder/decoder": { specClass: "AVOIP" },
  hdbaset: { specClass: "HDBASET" },
  matrix: { specClass: "MATRIX" },
  "matrix switcher": { specClass: "MATRIX" },
  "matrix input card": { specClass: "MATRIX" },
  "matrix output card": { specClass: "MATRIX" },
  "modular matrix chassis": { specClass: "MATRIX" },
  // The single declared "Processor" row is the SY APOLLO-42 seamless matrix.
  processor: { specClass: "MATRIX" },
  distribution: { specClass: "DISTRIBUTION" },
  "distribution amplifier": { specClass: "DISTRIBUTION" },
  switcher: { specClass: "PRESENTATION" },
  presentation: { specClass: "PRESENTATION" },
  "presentation switcher": { specClass: "PRESENTATION" },
  uc: { specClass: "PRESENTATION" },
  "video wall": { specClass: "VIDEO_WALL" },
  "video wall processor": { specClass: "VIDEO_WALL" },
  multiview: { specClass: "MULTIVIEW" },
  "multiview processor": { specClass: "MULTIVIEW" },
  "control processor": { specClass: "CONTROL", controlCategoryScope: "control-processor" },
  "avoip controller": { specClass: "CONTROL", controlCategoryScope: "avoip-controller" },
  extender: { specClass: "EXTENDER" },
  "extender kit": { specClass: "EXTENDER" },
  "fiber extender": { specClass: "EXTENDER" },
  "audio extender": { specClass: "EXTENDER" },
  "wireless presentation": { specClass: "WIRELESS_PRESENTATION" },
  wireless_presentation: { specClass: "WIRELESS_PRESENTATION" },
  // Declared Accessories rows are wireless casting buttons and dongles.
  accessories: { specClass: "WIRELESS_PRESENTATION" },
  // Retained legacy category key; it predates the current source feed union.
  audio: { specClass: "AUDIO" },
  control: { specClass: "CONTROL", controlCategoryScope: "generic" },
  // Software and cloud rows have no hardware transport lane. Keep them in the
  // unscoped control lane so they fail closed instead of matching AV hardware.
  software: { specClass: "CONTROL", controlCategoryScope: "generic" },
  "software platform": { specClass: "CONTROL", controlCategoryScope: "generic" },
  "software / cloud management": { specClass: "CONTROL", controlCategoryScope: "generic" },
  camera: { specClass: "CAMERA" },
};

export function classifyCatalogCategory(
  category: string,
): { specClass: SpecClass; controlCategoryScope?: ControlCategoryScope } {
  const declared = DECLARED_CATEGORIES[lower(category)];
  return declared ? { ...declared } : { specClass: "UNKNOWN" };
}

/* ------------------------------------------------------ spec compatibility */

export const CLASS_COMPATIBILITY: Record<SpecClass, SpecClass[]> = {
  AVOIP: ["AVOIP"],
  HDBASET: ["HDBASET", "EXTENDER"],
  MATRIX: ["MATRIX"],
  DISTRIBUTION: ["DISTRIBUTION"],
  // The WyreStorm wireless range (SW-* switchers, APO-* dongles) is classified
  // PRESENTATION, while wireless competitors (ClickShare, VIA, Solstice...) are
  // WIRELESS_PRESENTATION - the two must meet or the headline wireless lead
  // class can never produce a verified spec-engine decision. The compare page
  // already recommends SW-* for wireless competitors, so this mirrors the
  // product reality in both directions.
  WIRELESS_PRESENTATION: ["WIRELESS_PRESENTATION", "PRESENTATION"],
  PRESENTATION: ["PRESENTATION", "WIRELESS_PRESENTATION"],
  VIDEO_WALL: ["VIDEO_WALL", "AVOIP", "MULTIVIEW"],
  MULTIVIEW: ["MULTIVIEW", "VIDEO_WALL"],
  EXTENDER: ["EXTENDER", "HDBASET"],
  USB_EXTENSION: ["USB_EXTENSION"],
  AUDIO: ["AUDIO"],
  CONTROL: ["CONTROL"],
  CAMERA: ["CAMERA"],
  UNKNOWN: [],
};

export function classesCompatible(competitor: SpecClass, ws: SpecClass): boolean {
  if (competitor === "UNKNOWN" || ws === "UNKNOWN") return false;
  return (CLASS_COMPATIBILITY[competitor] ?? []).includes(ws);
}

/**
 * A WyreStorm matrix whose official family is Presentation / Room Core is a
 * dual-purpose room presentation matrix (for example MX-0402-MST-V2). Its
 * class stays MATRIX for matrix competitors, while a presentation-switcher
 * competitor with a matrix endpoint role may compare against it. Matrices from
 * other families remain a hard class mismatch.
 */
export function isPresentationRoomCoreMatrix(sheet: {
  specClass: SpecClass;
  role: SpecRole;
  family?: string;
}): boolean {
  return sheet.specClass === "MATRIX"
    && sheet.role === "matrix"
    && /\bpresentation\b|\broom\s*core\b/i.test(sheet.family ?? "");
}

// Domain labels used by competitor and WyreStorm compare profiles resolve to
// the same spec classes the main compare engine uses. Keeping the compatibility
// check here means both engines apply one class/role rule set.
const DOMAIN_SPEC_CLASS: Record<string, SpecClass> = {
  avoip: "AVOIP",
  hdbaset: "HDBASET",
  matrix: "MATRIX",
  distribution: "DISTRIBUTION",
  presentation: "PRESENTATION",
  uc: "PRESENTATION",
  uc_soundbar: "PRESENTATION",
  video_wall: "VIDEO_WALL",
  multiview: "MULTIVIEW",
  wireless_presentation: "WIRELESS_PRESENTATION",
  wireless_casting: "WIRELESS_PRESENTATION",
  extender: "EXTENDER",
  "kvm extender": "EXTENDER",
  audio_extension: "EXTENDER",
  usb_extension: "USB_EXTENSION",
  audio: "AUDIO",
  control: "CONTROL",
  camera: "CAMERA",
  ndi_camera: "CAMERA",
  ptz_camera: "CAMERA",
};

// Audio extension shares the legacy USB-extension peer lane; the other
// historical peers already resolve to compatible EXTENDER/HDBASET classes.
const AUDIO_EXTENSION_USB_PEER = "usb_extension";

export function compareDomainsCompatible(competitorDomain: unknown, wyrestormDomain: unknown): boolean {
  const a = lower(competitorDomain);
  const b = lower(wyrestormDomain);
  if (!a || !b || a === "unknown" || b === "unknown") return false;
  if (a === b) return true;
  if (
    (a === "audio_extension" && b === AUDIO_EXTENSION_USB_PEER) ||
    (b === "audio_extension" && a === AUDIO_EXTENSION_USB_PEER)
  ) return true;
  const left = DOMAIN_SPEC_CLASS[a];
  const right = DOMAIN_SPEC_CLASS[b];
  if (!left || !right) return false;
  return classesCompatible(left, right);
}

// Role labels used by competitor and WyreStorm compare profiles. Aliases are
// grouped so both compare engines treat the same jobs as compatible. The
// encoder and decoder entries are canonical for both TX/RX and codec labels.
const ROLE_EQUIVALENTS: Record<string, string[]> = {
  encoder: ["transmitter", "source endpoint", "tx", "hdbaset transmitter", "hdbt transmitter"],
  decoder: ["receiver", "display endpoint", "rx", "hdbaset receiver", "hdbt receiver"],
  "extender kit": ["extender", "tx/rx extender kit", "tx/rx extender", "tx rx extender kit", "tx/rx kit", "point-to-point extension", "point to point extension", "hdbt extender", "hdbaset extender", "kvm extender", "usb extender", "av extender", "audio extender"],
  transceiver: ["encoder", "decoder", "encoder/decoder", "trx"],
  matrix: ["matrix switcher"],
  "distribution amplifier": ["splitter", "hdmi splitter", "distribution amp"],
  controller: ["control processor", "control module"],
  // Wireless presentation products (Barco ClickShare, Extron ShareLink, Kramer
  // VIA, Blustream WMF...) resolve with a "wireless presentation" role while
  // WyreStorm's governed role for the SW-* family is "Room presentation and
  // source switching core". All of them describe the same room-presentation
  // job, so treat them as one role rather than blocking every wireless
  // comparison with a false role mismatch.
  "presentation switcher": [
    "presentation scaler",
    "room switcher",
    "collaboration switcher",
    "wireless presentation",
    "wireless collaboration",
    "wireless casting",
    // The Apollo casting dongle (APO-DG2) is the wireless-presentation
    // endpoint itself - a competitor described as a wireless casting dongle
    // (e.g. ClickShare Button, ScreenBeam) must not be blocked as a role
    // mismatch against the presentation-switcher lane.
    "wireless casting dongle",
    "wireless presentation dongle",
    "casting dongle",
    "room presentation and source switching core",
  ],
  "video bar": [
    "room appliance",
    "conferencing bar",
    "conference bar",
    "usb conferencing",
    "conference bar / usb conferencing",
    "uc soundbar",
    "uc room product",
    "uc room endpoint",
  ],
  "video wall processor": ["wall processor", "videowall processor"],
  "multiview processor": ["windowing processor", "multi-view processor"],
};

const ROLE_ALIASES = new Map<string, string>();
for (const [canonical, equivalents] of Object.entries(ROLE_EQUIVALENTS)) {
  if (!ROLE_ALIASES.has(canonical)) ROLE_ALIASES.set(canonical, canonical);
  for (const equivalent of equivalents) {
    if (!ROLE_ALIASES.has(equivalent)) ROLE_ALIASES.set(equivalent, canonical);
  }
}

export function normaliseRoleLabel(value: unknown): string {
  const role = lower(value);
  return ROLE_ALIASES.get(role) ?? role;
}

export function roleLabelsCompatible(a: unknown, b: unknown): boolean {
  const left = normaliseRoleLabel(a);
  const right = normaliseRoleLabel(b);

  if (!left || !right) return false;
  if (left === right) return true;

  const leftEquivalents = ROLE_EQUIVALENTS[left] ?? [];
  const rightEquivalents = ROLE_EQUIVALENTS[right] ?? [];

  return leftEquivalents.includes(right) || rightEquivalents.includes(left);
}

const SEGREGATED_CAMERA_ROLES = new Set<SpecRole>(["webcam", "camera-bridge", "video-bar"]);

export function rolesCompatible(
  competitor: SpecRole,
  ws: SpecRole,
): { ok: boolean; note?: string } {
  if (competitor === "unknown" || ws === "unknown") return { ok: false, note: "Role unverified" };
  if (competitor === ws) return { ok: true };
  if (competitor === "extender-kit" && ws === "transmitter") {
    return { ok: false, note: "Kit vs single endpoint" };
  }
  if (competitor === "switcher" && ws === "matrix") return { ok: true, note: "Matrix architecture covers switcher role" };
  if (competitor === "camera" && ws === "ptz-camera") {
    return { ok: true, note: "Fixed/POV camera compared against a PTZ camera path — confirm pan/tilt/zoom, lens and mount requirements." };
  }
  if (competitor === "ptz-camera" || ws === "ptz-camera") return { ok: false };
  if (SEGREGATED_CAMERA_ROLES.has(competitor) || SEGREGATED_CAMERA_ROLES.has(ws)) return { ok: false };
  if (!roleLabelsCompatible(competitor, ws)) return { ok: false };
  if (competitor === "transceiver" && (ws === "transmitter" || ws === "receiver")) {
    return { ok: true, note: "Competitor transceiver maps to a WyreStorm TX + RX pair — quote both directions." };
  }
  return { ok: true };
}

/* ----------------------------------------------------- endpoint role rules */

export type EndpointRoleEvidence = {
  role?: unknown;
  category?: unknown;
  productClass?: unknown;
  technology?: unknown;
  subcategory?: unknown;
  summary?: unknown;
};

type EndpointRoleContext = {
  blob: string;
  identity: string;
  category: string;
};

type EndpointRoleRule = {
  role: CompareEndpointRole;
  matches: (context: EndpointRoleContext) => boolean;
};

const CAMERA_IDENTITY_WORDS = /\b(?:camera|ptz|webcam|pov)\b/;
const CAMERA_CATEGORY_PREFIX = /^camera\b/;

// Each rule is defined once. Catalogue rows carry descriptive prose (summary,
// technology) that is often noisier than the identity fields of a typed
// competitor profile, so the two scopes use different evidence and priority
// order while sharing these predicates.
const ENDPOINT_ROLE_RULES = {
  transceiver: {
    role: "transceiver",
    matches: ({ blob, identity }) =>
      /transceiver|encoder\/decoder/.test(blob) || /\btrx\b/.test(blob) || /trx/.test(identity),
  },
  matrix: { role: "matrix", matches: ({ blob }) => /matrix/.test(blob) },
  hub: { role: "receiver", matches: ({ blob }) => isWirelessHubText(blob) },
  switcher: { role: "switcher", matches: ({ blob }) => /switcher|presentation/.test(blob) },
  transmitter: { role: "transmitter", matches: ({ blob }) => /encoder|transmitter|\btx\b/.test(blob) },
  receiver: { role: "receiver", matches: ({ blob }) => /decoder|receiver|\brx\b/.test(blob) },
  "extender-kit": {
    role: "extender-kit",
    matches: ({ blob }) => /extender|tx\/rx/.test(blob),
  },
  controller: {
    role: "controller",
    matches: ({ blob, identity }) =>
      /controller|control system/.test(blob) || /control/.test(identity),
  },
  processor: { role: "processor", matches: ({ blob }) => /processor|multiview|video wall/.test(blob) },
  camera: {
    role: "camera",
    matches: ({ category, identity }) =>
      CAMERA_CATEGORY_PREFIX.test(category) || CAMERA_IDENTITY_WORDS.test(identity),
  },
  accessory: {
    role: "accessory",
    matches: ({ blob }) => /accessory|cable|mount|power supply/.test(blob),
  },
} satisfies Record<string, EndpointRoleRule>;

type EndpointRoleRuleKey = keyof typeof ENDPOINT_ROLE_RULES;

const ENDPOINT_ROLE_ORDER: Record<TransportClassScope, EndpointRoleRuleKey[]> = {
  catalogue: [
    "transceiver",
    "matrix",
    "hub",
    "switcher",
    "transmitter",
    "receiver",
    "extender-kit",
    "controller",
    "processor",
    "camera",
    "accessory",
  ],
  profile: [
    "transceiver",
    "transmitter",
    "receiver",
    "matrix",
    "switcher",
    "extender-kit",
    "controller",
    "processor",
    "camera",
    "accessory",
  ],
};

/**
 * Classify one product into the governed endpoint role vocabulary. Catalogue
 * rows pass their structured source row; competitor profiles pass their typed
 * role and product class.
 */
export function classifyEndpointRole(
  evidence: EndpointRoleEvidence,
  scope: TransportClassScope,
): CompareEndpointRole {
  const category = lower(evidence.category);
  const identity =
    scope === "catalogue"
      ? lower(evidence.role)
      : lower([text(evidence.role), text(evidence.productClass)].join(" "));
  const blob =
    scope === "catalogue"
      ? [evidence.category, evidence.role, evidence.technology, evidence.subcategory, evidence.summary]
          .map(lower)
          .filter(Boolean)
          .join(" ")
      : identity;
  const context: EndpointRoleContext = { blob, identity, category };
  for (const key of ENDPOINT_ROLE_ORDER[scope]) {
    const rule = ENDPOINT_ROLE_RULES[key];
    if (rule.matches(context)) return rule.role;
  }
  return "unknown";
}

// The normalized competitor sheet uses the richer SpecRole vocabulary. The
// ledger keeps the coarse endpoint-role vocabulary, so camera-family roles
// share the camera bucket and unrepresented roles use the closest governed
// bucket instead of reclassifying from raw catalogue prose.
const ENDPOINT_ROLE_FOR_SPEC_ROLE: Record<SpecRole, CompareEndpointRole> = {
  transmitter: "transmitter",
  receiver: "receiver",
  transceiver: "transceiver",
  matrix: "matrix",
  switcher: "switcher",
  processor: "processor",
  "extender-kit": "extender-kit",
  controller: "controller",
  camera: "camera",
  "ptz-camera": "camera",
  webcam: "camera",
  "camera-bridge": "camera",
  "video-bar": "camera",
  amplifier: "processor",
  dongle: "accessory",
  unknown: "unknown",
};

export function endpointRoleFromSpecRole(role: SpecRole): CompareEndpointRole {
  return ENDPOINT_ROLE_FOR_SPEC_ROLE[role];
}

/* --------------------------------------------------- transport class rules */

export type TransportClassEvidence = {
  [key: string]: unknown;
  brand?: unknown;
  manufacturer?: unknown;
  sku?: unknown;
  model?: unknown;
  name?: unknown;
  family?: unknown;
  productClass?: unknown;
  category?: unknown;
  transport?: unknown;
  technology?: unknown;
  summary?: unknown;
  rawText?: unknown;
  features?: unknown;
  requestedTags?: unknown;
  specs?: unknown;
  resolvedSpec?: {
    transport?: unknown;
    technology?: ProductTechnologyProfile;
    specs?: { networkSpeed?: unknown };
    sourceUrl?: unknown;
  } | null;
};

// Catalogue rows and typed competitor profiles use the same two evidence
// scopes across role and transport classification.
export type ClassificationScope = "catalogue" | "profile";
export type TransportClassScope = ClassificationScope;

function transportTechnologyProfile(
  evidence: TransportClassEvidence,
  scope: TransportClassScope,
): ProductTechnologyProfile {
  if (scope === "profile") {
    if (evidence.resolvedSpec?.technology) return evidence.resolvedSpec.technology;
    return normaliseProductTechnology({
      manufacturer: text(evidence.brand),
      sku: text(evidence.sku),
      productClass: text(evidence.productClass),
      transport: text(evidence.transport),
      technology: text(evidence.transport),
      summary: [text(evidence.rawText), text(evidence.resolvedSpec?.transport)].filter(Boolean).join(" "),
      features: evidence.requestedTags,
      specs: evidence.resolvedSpec?.specs,
      sourceUrl: text(evidence.resolvedSpec?.sourceUrl) || undefined,
    });
  }
  return normaliseProductTechnology({
    manufacturer: text(evidence.brand) || text(evidence.manufacturer),
    sku: text(evidence.sku),
    model: text(evidence.model) || text(evidence.name),
    family: text(evidence.family),
    productClass: text(evidence.category),
    transport: text(evidence.transport),
    technology: text(evidence.technology),
    summary: text(evidence.summary),
    features: evidence.features,
    specs: evidence.specs,
  });
}

function transportRuleTexts(
  evidence: TransportClassEvidence,
  scope: TransportClassScope,
): { blob: string; transportBlob: string; declaredDtp: string } {
  if (scope === "profile") {
    const transport = [
      evidence.transport,
      evidence.resolvedSpec?.transport,
      evidence.resolvedSpec?.specs?.networkSpeed,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return {
      blob: transport,
      transportBlob: transport,
      declaredDtp: [
        evidence.brand,
        evidence.sku,
        evidence.productClass,
        evidence.transport,
        evidence.rawText,
      ]
        .filter(Boolean)
        .join(" "),
    };
  }
  return {
    blob: [evidence.technology, evidence.transport, evidence.category, evidence.summary]
      .map(text)
      .join(" ")
      .toLowerCase(),
    transportBlob: text(evidence.transport).toLowerCase(),
    declaredDtp: [
      evidence.transport,
      evidence.category,
      evidence.technology,
      evidence.sku,
      evidence.model,
      evidence.name,
    ]
      .map(text)
      .join(" "),
  };
}

function proprietaryTransportFor(
  evidence: TransportClassEvidence,
  scope: TransportClassScope,
) {
  if (scope === "catalogue") return detectProprietaryHdbasetLikeTransport(evidence);
  return detectProprietaryHdbasetLikeTransport({
    brand: evidence.brand,
    manufacturer: evidence.brand,
    sku: evidence.sku,
    model: evidence.sku,
    productClass: evidence.productClass,
    transport: evidence.transport,
    summary: evidence.rawText,
  });
}

/**
 * Classify a product into the governed transport-class vocabulary. Catalogue
 * rows pass their structured source row; competitor profiles pass their typed
 * profile and resolved spec. The scope only changes where the evidence text
 * comes from: both use the same proprietary-transport check, rule order and
 * transport patterns so snapshot fingerprints and decision copies agree.
 */
export function classifyCompareTransport(
  evidence: TransportClassEvidence,
  scope: TransportClassScope,
): CompareTransportClass {
  const technologyProfile = transportTechnologyProfile(evidence, scope);
  const similarTransport = proprietaryTransportFor(evidence, scope);
  if (similarTransport) return similarTransport.transportValue;

  const texts = transportRuleTexts(evidence, scope);
  if (technologyProfile.vendorTechnology === "Extron DTP") {
    if (
      technologyProfile.canonicalTransport === "HDBaseT" &&
      technologyProfile.standardRelationship !== "proprietary"
    ) {
      return "hdbaset";
    }
    if (
      technologyProfile.standardRelationship === "proprietary" &&
      /\bdtp[23]?\b/i.test(texts.declaredDtp)
    ) {
      return "dtp";
    }
  }
  if (
    /\b10\s*g(?:b(?:e|ps)?)?\b/.test(texts.transportBlob) ||
    /\b10\s*g(?:be|bps)?\b|\bsdvoe\b/.test(texts.blob) ||
    technologyProfile.networkClass === "10GbE"
  ) {
    return "avoip-10g";
  }
  if (/\b1\s*g(?:be|bps)?\b|\bavoip\b|networkhd|jpeg[\s-]?xs|h\.?26[45]|\bndi\b/.test(texts.blob)) {
    return "avoip-1g";
  }
  if (/hdbaset|hdbt|tps/.test(texts.blob)) return "hdbaset";
  if (/usb/.test(texts.blob) && /hdmi|video|hdbaset|wireless/.test(texts.blob)) return "hybrid";
  if (/usb/.test(texts.blob)) return "usb";
  if (/hdmi/.test(texts.blob)) return "hdmi";
  return "unknown";
}
