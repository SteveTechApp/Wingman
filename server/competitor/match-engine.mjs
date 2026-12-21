/**
 * Competitor Match Engine - Server-side implementation
 *
 * Provides intelligent product matching with optional LLM enrichment
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectProprietaryHdbasetLikeTransport } from "./proprietary-transport.mjs";
import {
  audioOnlySortRank,
  isAudioOnlyCompetitorProfile,
  isAudioOnlyExtender,
  isAudioOnlyProductProfile,
} from "./audio-only.mjs";
import { COMPETITOR_CATALOG_FILE } from "../catalog/files.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");

// Brand detection patterns
const BRAND_PATTERNS = [
  [/\b(crestron|dm-nvx|dmps|hd-md|hd-rx|hd-tx)\b/i, "Crestron"],
  [/\b(extron|dtp\d?|nav\s*[ed]|in1608|smp|xtp)\b/i, "Extron"],
  [/\b(atlona|at-|omni-|omega)\b/i, "Atlona"],
  [/\b(kramer|kds-|vp-|vs-|vm-)\b/i, "Kramer"],
  [/\b(lightware|ubex|vinx|taurus|mmx)\b/i, "Lightware"],
  [/\b(blustream|ip\d{3}uhd|hmx|acm|pla)\b/i, "Blustream"],
  [/\b(barco|clickshare|c-5|c-10|cx-|cse-)\b/i, "Barco"],
  [/\b(zeevee|zyper\d*k?)\b/i, "ZeeVee"],
  [/\b(amx|nmx-|dvx-|dxl-|dgx)\b/i, "AMX"],
  [/\b(avpro|ac-ex|ac-mx|mxnet)\b/i, "AVPro Edge"],
  [/\b(binary|b-\d{3})\b/i, "Binary"],
  [/\b(aten|ve\d{3,4}|uc\d{4})\b/i, "ATEN"],
  [/\b(logitech|rally|meetup|tap)\b/i, "Logitech"],
  [/\b(poly|studio\s*x|trio)\b/i, "Poly"],
  [/\b(biamp|tesira|devio)\b/i, "Biamp"],
  [/\b(shure|mxa|ani|ulxd)\b/i, "Shure"],
  [/\b(qsc|q-?sys|core\s*(?:nano|8\s*flex|110f)|nv-?\d+)\b/i, "Q-SYS"],
  [/\b(savant|sav-)\b/i, "Savant"],
  [/\b(control4|c4-)\b/i, "Control4"],
  [/\b(cyp|avx-?\d|pu-|clux-|au-)\b/i, "CYP"],
  [/\b(sy electronics|sy-|sy\s+electronics|xcalibur)\b/i, "SY Electronics"],
  [/\b(just add power|justaddpower|maxcolor|vbs-hd|vbs-hdmi)\b/i, "Just Add Power"],
  [/\b(hdanywhere|hd anywhere|mhub|xtnd)\b/i, "HDANYWHERE"],
  [/\b(turtle\s*av|tav-)\b/i, "Turtle AV"],
  [/\b(black\s*box|mcx|emerald\s+(?:pe|se|zero))\b/i, "Black Box"],
  [/\b(datapath|fx4|hx4|iqs4|wallcontrol)\b/i, "Datapath"],
  [/\b(matrox|convertip|monarch|extio)\b/i, "Matrox Video"],
  [/\b(aurora|ipx-|qdx-|vhub)\b/i, "Aurora"],
  [/\b(intelix|int-)\b/i, "Intelix"],
  [/\b(gefen|ext-|gtb-)\b/i, "Gefen"],
  [/\b(rgb\s*spectrum|quadview)\b/i, "RGB Spectrum"],
];

// Technology class detection
const TECH_CLASS_PATTERNS = [
  [[/\b(nvx|zyper|ip\d{2,3}uhd|kds|nav\s*[ed]|nmx|mxnet|vinx|ubex|networkhd|nhd|avoip|av.over.ip|sdn|ndi)\b/i], "AVOIP"],
  [[/\b(dtp\d?|hdbaset|hdb|hdbt|cat\s*ext|poe.?ext)\b/i], "HDBASET"],
  [[/\b(matrix|mtrx|mx-?\d|vs-?\d{2}h|mmx|dgx)\b/i], "MATRIX"],
  [[/\b(presentation|switcher|scaler|sw-|dmps|dvx|ps-|in1608)\b/i], "PRESENTATION"],
  [[/\b(video\s*wall|wall\s*proc|vw-|multiview)\b/i], "VIDEO_WALL"],
  [[/\b(extender|ext-|kit|tx.*rx|transmit|receiv)\b/i], "EXTENDER"],
  [[/\b(usb|byod|byom|uc\s*|conference|teams|zoom|huddle|collab)\b/i], "USB_CONFERENCE"],
  [[/\b(wireless|clickshare|airmedia|solstice|screenbeam|miracast)\b/i], "WIRELESS_PRESENTATION"],
  [[/\b(audio|amp|dsp|dante|aes67|speaker|microphone)\b/i], "AUDIO"],
  [[/\b(control|processor|automation|nx-|cp-|rms)\b/i], "CONTROL"],
];

// Role detection
const ROLE_PATTERNS = [
  [[/\b(enc|encoder|tx|transmit|-e\d{2,3}|send)\b/i], "encoder"],
  [[/\b(dec|decoder|rx|receiv|-d\d{2,3})\b/i], "decoder"],
  [[/\b(transceiver|tcvr|bidirect|two.?way)\b/i], "transceiver"],
  [[/\b(transmitter|tx-|sender)\b/i], "transmitter"],
  [[/\b(receiver|rx-)\b/i], "receiver"],
  [[/\b(matrix|mtrx|mx-?\d{2,4})\b/i], "matrix"],
  [[/\b(switch|sw-|selector)\b/i], "switcher"],
  [[/\b(scaler|scale)\b/i], "scaler"],
  [[/\b(processor|proc|dsp)\b/i], "processor"],
  [[/\b(amp|amplifier)\b/i], "amplifier"],
  [[/\b(control|automation|nx-|cp-)\b/i], "controller"],
];

// Capability keywords
const CAPABILITY_KEYWORDS = [
  [/\b4k60?\b/i, "4K"],
  [/\b4k60\s*4:4:4\b/i, "4K60 4:4:4"],
  [/\b1080p?\b/i, "1080p"],
  [/\bhdr\b/i, "HDR"],
  [/\bhdcp\s*2\.2\b/i, "HDCP 2.2"],
  [/\busb[- ]?c\b/i, "USB-C"],
  [/\busb\s*3\b/i, "USB 3.0"],
  [/\busb\s*2\b/i, "USB 2.0"],
  [/\bdante\b/i, "Dante"],
  [/\baes67\b/i, "AES67"],
  [/\bpoe\b/i, "PoE"],
  [/\bhdbaset?\b/i, "HDBaseT"],
  [/\b10g\b/i, "10G"],
  [/\b1g\b/i, "1G"],
  [/\brs-?232\b/i, "RS-232"],
  [/\bir\b/i, "IR"],
  [/\bcec\b/i, "CEC"],
  [/\bapi\b/i, "API"],
  [/\bweb\s*ui\b/i, "Web UI"],
  [/\barc\b/i, "ARC"],
  [/\bearc\b/i, "eARC"],
  [/\bkvm\b/i, "KVM"],
  [/\baudio\s*embed\b/i, "Audio Embed"],
  [/\baudio\s*de.?embed\b/i, "Audio De-embed"],
  [/\bmulticast\b/i, "Multicast"],
  [/\bunicast\b/i, "Unicast"],
  [/\bigmp\b/i, "IGMP"],
  [/\bwall\s*plate\b/i, "Wall Plate"],
  [/\brack\s*mount\b/i, "Rack Mount"],
  [/\bdownscale\b/i, "Downscaling"],
  [/\bedid\b/i, "EDID Management"],
  [/\bvideo\s*wall\b/i, "Video Wall"],
  [/\bmultiview\b/i, "Multiview"],
];

// Technology class compatibility
const TECH_CLASS_COMPATIBILITY = {
  AVOIP: ["AVOIP"],
  HDBASET: ["HDBASET", "EXTENDER"],
  MATRIX: ["MATRIX", "AVOIP"],
  PRESENTATION: ["PRESENTATION", "MATRIX"],
  VIDEO_WALL: ["VIDEO_WALL", "AVOIP", "MATRIX"],
  EXTENDER: ["EXTENDER", "HDBASET"],
  USB_CONFERENCE: ["USB_CONFERENCE", "PRESENTATION"],
  WIRELESS_PRESENTATION: ["WIRELESS_PRESENTATION", "PRESENTATION"],
  AUDIO: ["AUDIO"],
  CONTROL: ["CONTROL"],
  UNKNOWN: [],
};

// WyreStorm family to tech class mapping
const WYRESTORM_FAMILY_MAP = {
  "NetworkHD": "AVOIP",
  "NHD": "AVOIP",
  "Matrix": "MATRIX",
  "MX": "MATRIX",
  "SW": "PRESENTATION",
  "EX": "EXTENDER",
  "CON": "USB_CONFERENCE",
  "AMP": "AUDIO",
  "Amplifier": "AUDIO",
  "CPX": "CONTROL",
  "Dante": "AUDIO",
};

let cachedProducts = null;
let productsLoadedAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

async function loadProducts() {
  const now = Date.now();
  if (cachedProducts && (now - productsLoadedAt) < CACHE_TTL_MS) {
    return cachedProducts;
  }

  const paths = [
    path.join(repoRoot, "data", "wingman-canonical-product-store.json"),
  ];

  for (const filePath of paths) {
    try {
      const data = await fs.readFile(filePath, "utf8");
      const payload = JSON.parse(data);
      const sourceProducts = Array.isArray(payload) ? payload : Array.isArray(payload?.products) ? payload.products : [];
      const products = sourceProducts.filter((product) => product?.dataMaintenance?.approvedFor?.compare !== false);
      if (Array.isArray(products) && products.length > 0) {
        cachedProducts = products;
        productsLoadedAt = now;
        return products;
      }
    } catch {
      continue;
    }
  }

  return [];
}

function detectBrand(input) {
  const text = input.toLowerCase();
  for (const [pattern, brand] of BRAND_PATTERNS) {
    if (pattern.test(text)) {
      return brand;
    }
  }
  return "Unknown";
}

function detectTechClass(input, brand) {
  const text = `${input} ${brand}`.toLowerCase();
  for (const [patterns, techClass] of TECH_CLASS_PATTERNS) {
    if (patterns.some((p) => p.test(text))) {
      return techClass;
    }
  }
  return "UNKNOWN";
}

function detectRole(input) {
  const text = input.toLowerCase();
  const compact = text.replace(/[^a-z0-9]+/g, "");
  if (/\bdtp\d?\s*t\b/i.test(text) || /dtp\d?t\d/.test(compact)) return "transmitter";
  if (/\bdtp\d?\s*r\b/i.test(text) || /dtp\d?r\d/.test(compact)) return "receiver";
  for (const [patterns, role] of ROLE_PATTERNS) {
    if (patterns.some((p) => p.test(text))) {
      return role;
    }
  }
  return "unknown";
}

function spacedDtpInput(input) {
  return String(input ?? "").replace(/\b(DTP[23]?)[-_ ]?([TR])[-_ ]?(\d{2,3})\b/gi, "$1 $2 $3");
}

function detectProprietaryTransport(input, brand) {
  const spaced = spacedDtpInput(String(input ?? ""));
  return detectProprietaryHdbasetLikeTransport({
    manufacturer: brand && brand !== "Unknown" ? brand : "",
    sku: input,
    model: spaced,
    summary: `${spaced} ${input}`,
    originalInput: input,
  });
}

function extractCapabilities(input) {
  const caps = [];
  for (const [pattern, capability] of CAPABILITY_KEYWORDS) {
    if (pattern.test(input)) {
      caps.push(capability);
    }
  }
  return [...new Set(caps)];
}

function analyzeCompetitor(input, providedBrand) {
  const trimmed = input.trim();
  const brand = providedBrand || detectBrand(trimmed);
  const similar = detectProprietaryTransport(trimmed, brand);
  const proprietaryDtp = similar?.kind === "dtp";
  let technologyClass = proprietaryDtp ? "EXTENDER" : detectTechClass(trimmed, brand);
  if (similar && !proprietaryDtp && technologyClass === "UNKNOWN") {
    if (/\bxcalibur-(?:11u|12u|14)\b/i.test(trimmed)) technologyClass = "EXTENDER";
    else if (/\bxcalibur-(?:44|88)\b/i.test(trimmed)) technologyClass = "MATRIX";
  }
  const role = detectRole(trimmed);
  const capabilities = extractCapabilities(trimmed);
  const audioOnly = isAudioOnlyExtender([trimmed]);

  let confidence = "low";
  if (brand !== "Unknown" && technologyClass !== "UNKNOWN" && role !== "unknown") {
    confidence = "high";
  } else if (brand !== "Unknown" || technologyClass !== "UNKNOWN") {
    confidence = "medium";
  }

  return {
    originalInput: trimmed,
    brand,
    sku: trimmed.split(/\s+/)[0] || trimmed,
    technologyClass,
    role,
    ...(audioOnly ? { audioOnly: true } : {}),
    ...(similar
      ? {
          proprietaryTransport: similar.transportValue,
          proprietaryTransportVendor: similar.vendorTechnology,
          proprietaryTransportLabel: similar.label,
        }
      : {}),
    confidence,
    capabilities,
    evidence: [
      brand !== "Unknown" ? `Detected brand: ${brand}` : null,
      technologyClass !== "UNKNOWN" ? `Technology class: ${technologyClass.replace(/_/g, " ")}` : null,
      role !== "unknown" ? `Product role: ${role}` : null,
      similar ? `Proprietary transport: ${similar.vendorTechnology} (similar to HDBaseT; matched endpoints required)` : null,
    ].filter(Boolean),
  };
}

function getProductTechClass(product) {
  const taxonomy = [
    product.productClassification?.primaryCategory,
    product.productClassification?.category,
    product.productClassification?.subCategory,
  ].filter(Boolean).join(" ").toLowerCase();
  if (/\b(?:accessory|mount(?:ing)?|bracket|cable)\b/.test(taxonomy)) return "UNKNOWN";
  if (/\buc\b|conferenc|speakerphone|unified comms/.test(taxonomy)) return "USB_CONFERENCE";

  const searchText = [
    product.sku,
    product.name,
    product.family,
    product.role,
    ...(product.features || []),
    ...(product.tags || []),
  ].join(" ").toLowerCase();

  // Check family-based mappings first
  for (const [family, techClass] of Object.entries(WYRESTORM_FAMILY_MAP)) {
    if (product.family?.toLowerCase().includes(family.toLowerCase()) ||
        product.sku?.toLowerCase().startsWith(family.toLowerCase())) {
      return techClass;
    }
  }

  // Fall back to pattern detection
  for (const [patterns, techClass] of TECH_CLASS_PATTERNS) {
    if (patterns.some((p) => p.test(searchText))) {
      return techClass;
    }
  }

  return "UNKNOWN";
}

function getProductRole(product) {
  const kitIdentity = [
    product.sku,
    product.name,
    product.role,
    product.productClassification?.subCategory,
    product.productClassification?.category,
  ].filter(Boolean).join(" ").toLowerCase();
  if (
    /\b(?:extender|extension)\s+(?:kit|set)\b|\b(?:tx\s*[/+&]\s*rx|tx\+rx)\b/.test(kitIdentity) ||
    /\baudio(?:[- ]?only)?\s+extender\b/.test(kitIdentity)
  ) {
    return "extender-kit";
  }

  const searchText = [
    product.sku,
    product.name,
    product.role,
  ].join(" ").toLowerCase();

  for (const [patterns, role] of ROLE_PATTERNS) {
    if (patterns.some((p) => p.test(searchText))) {
      return role;
    }
  }

  return "unknown";
}

function extractProductCapabilities(product) {
  const searchText = [
    product.name,
    product.description,
    ...(product.features || []),
    ...(product.featureTags || []),
    ...(product.capabilities || []),
  ].join(" ");

  return extractCapabilities(searchText);
}

function scoreProduct(competitor, product) {
  const productTechClass = getProductTechClass(product);
  const productRole = getProductRole(product);
  const productCaps = extractProductCapabilities(product);
  const audioOnly = isAudioOnlyProductProfile(product) || isAudioOnlyProductProfile({
    name: product.name,
    title: product.title,
    summary: product.description,
    text: [product.name, product.description, product.summary].filter(Boolean).join(" "),
  });

  let score = 0;
  const matchReasons = [];
  const cautions = [];

  // Technology class match: proprietary twisted-pair transports that behave
  // like HDBaseT compare against HDBaseT candidates as similar technologies.
  let compatibleClasses = TECH_CLASS_COMPATIBILITY[competitor.technologyClass] || [];
  if (competitor.proprietaryTransport) {
    if (competitor.technologyClass === "EXTENDER" || competitor.technologyClass === "HDBASET") {
      compatibleClasses = ["EXTENDER", "HDBASET"];
    } else if (competitor.technologyClass === "PRESENTATION") {
      compatibleClasses = ["PRESENTATION", "MATRIX", "HDBASET"];
    } else if (competitor.technologyClass === "MATRIX") {
      compatibleClasses = ["MATRIX", "HDBASET"];
    }
  }
  if (compatibleClasses.includes(productTechClass)) {
    score += 40;
    matchReasons.push(`Same technology class: ${productTechClass.replace(/_/g, " ")}`);
  } else if (productTechClass !== "UNKNOWN" && competitor.technologyClass !== "UNKNOWN") {
    cautions.push(`Different technology: ${competitor.technologyClass} vs ${productTechClass}`);
  }

  if (competitor.proprietaryTransport) {
    const vendor = competitor.proprietaryTransportVendor || (competitor.proprietaryTransport === "dtp" ? "Extron DTP" : "Proprietary transport");
    const productHasHdbaseT = /hdbaset|hdbt/i.test([
      product.name,
      product.title,
      product.family,
      product.description,
      ...(product.features || []),
      ...(product.tags || []),
    ].filter(Boolean).join(" "));
    if (productHasHdbaseT) {
      matchReasons.push(`Similar transport: ${vendor} behaves like HDBaseT (proprietary; confirm compatibility mode or replace both ends)`);
    }
    cautions.push(`Proprietary transport: ${vendor} is similar to HDBaseT but requires matched endpoints; confirm compatibility mode or replace both link ends.`);
  }

  // Role match
  if (competitor.role !== "unknown" && productRole !== "unknown") {
    if (competitor.role === productRole) {
      score += 25;
      matchReasons.push(`Same role: ${productRole}`);
    } else if (
      (competitor.role === "encoder" && productRole === "transmitter") ||
      (competitor.role === "transmitter" && productRole === "encoder") ||
      (competitor.role === "decoder" && productRole === "receiver") ||
      (competitor.role === "receiver" && productRole === "decoder")
    ) {
      score += 20;
      matchReasons.push(`Compatible role: ${competitor.role} ↔ ${productRole}`);
    }
  }

  // Capability overlap
  const capabilityOverlap = [];
  const missingCapabilities = [];

  for (const cap of competitor.capabilities) {
    if (productCaps.includes(cap)) {
      capabilityOverlap.push(cap);
      score += 5;
    } else {
      missingCapabilities.push(cap);
    }
  }

  if (capabilityOverlap.length > 0) {
    matchReasons.push(`Shared capabilities: ${capabilityOverlap.join(", ")}`);
  }

  if (missingCapabilities.length > 0 && missingCapabilities.length <= 3) {
    cautions.push(`May not support: ${missingCapabilities.join(", ")}`);
  }

  // Match quality
  let matchQuality;
  if (score >= 60) matchQuality = "excellent";
  else if (score >= 45) matchQuality = "good";
  else if (score >= 25) matchQuality = "partial";
  else matchQuality = "weak";
  if (competitor.proprietaryTransport && matchQuality === "excellent") {
    matchQuality = "good";
  }

  return {
    sku: product.sku,
    name: product.name || product.title || product.sku,
    family: product.family || "Unknown",
    audioOnly,
    score,
    matchQuality,
    matchReasons,
    cautions,
    capabilityOverlap,
    missingCapabilities,
  };
}

function isRelevantToWyrestorm(competitor) {
  const relevantClasses = [
    "AVOIP", "HDBASET", "MATRIX", "PRESENTATION",
    "VIDEO_WALL", "EXTENDER", "USB_CONFERENCE", "AUDIO",
  ];

  if (competitor.technologyClass === "UNKNOWN") {
    return {
      relevant: true,
      reason: "Product type not fully identified - showing best matches based on available information",
    };
  }

  if (relevantClasses.includes(competitor.technologyClass)) {
    return {
      relevant: true,
      reason: `${competitor.technologyClass.replace(/_/g, " ")} products are within WyreStorm's product range`,
    };
  }

  if (competitor.technologyClass === "CONTROL") {
    return {
      relevant: false,
      reason: "WyreStorm does not manufacture dedicated control processors. Consider WyreStorm products that are controllable via third-party systems.",
    };
  }

  if (competitor.technologyClass === "WIRELESS_PRESENTATION") {
    return {
      relevant: true,
      reason: "While WyreStorm doesn't make wireless presentation devices, our NetworkHD and presentation switchers integrate with wireless systems",
    };
  }

  return {
    relevant: false,
    reason: `${competitor.technologyClass.replace(/_/g, " ")} is outside WyreStorm's core product range`,
  };
}

let cachedCompetitorCatalog = null;

async function loadCompetitorCatalog() {
  if (cachedCompetitorCatalog) return cachedCompetitorCatalog;
  try {
    const payload = JSON.parse(await fs.readFile(COMPETITOR_CATALOG_FILE, "utf8"));
    cachedCompetitorCatalog = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.products)
        ? payload.products
        : [];
  } catch {
    cachedCompetitorCatalog = [];
  }
  return cachedCompetitorCatalog;
}

function compactKey(value) {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function inputMentionsSku(input, sku) {
  const raw = String(sku ?? "").trim();
  if (!raw) return false;
  const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[-_ ]+/g, "[\\s_-]*");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i").test(input) || compactKey(input) === compactKey(raw);
}

function catalogRole(entry) {
  const core = [entry?.category, entry?.role].map((value) => String(value ?? "")).join(" ").toLowerCase();
  if (/\bkit\b/.test(core)) return "extender-kit";
  if (/matrix/.test(core)) return "matrix";
  if (/switcher|presentation/.test(core)) return "switcher";
  if (/transceiver/.test(core)) return "transceiver";
  if (/transmitter|\btx\b/.test(core)) return "transmitter";
  if (/receiver|decoder|\brx\b/.test(core)) return "receiver";
  if (/\bkit\b/.test(String(entry?.subcategory ?? "").toLowerCase())) return "extender-kit";
  return "unknown";
}

function catalogTechClass(entry) {
  const blob = [entry?.category, entry?.role, entry?.subcategory].map((value) => String(value ?? "")).join(" ").toLowerCase();
  if (/matrix/.test(blob)) return "MATRIX";
  if (/switcher|presentation/.test(blob)) return "PRESENTATION";
  if (/extender|hdbaset|kit/.test(blob)) return "EXTENDER";
  return "UNKNOWN";
}

async function enrichCompetitorFromCatalog(competitor, rawInput, providedBrand) {
  if (!competitor) return competitor;
  const input = String(rawInput ?? "");
  const catalog = await loadCompetitorCatalog();
  const brandKey = compactKey(
    competitor.brand && competitor.brand !== "Unknown" ? competitor.brand : providedBrand,
  );
  const entry = catalog.find((item) => {
    if (!item) return false;
    const itemBrand = compactKey(item.brand || item.manufacturer);
    if (brandKey && itemBrand && itemBrand !== brandKey && !itemBrand.includes(brandKey) && !brandKey.includes(itemBrand)) {
      return false;
    }
    const keys = [item.sku, item.model, ...(Array.isArray(item.aliases) ? item.aliases : [])]
      .map((value) => String(value ?? "").trim())
      .filter(Boolean);
    return keys.some((key) => inputMentionsSku(input, key));
  });
  if (!entry) return competitor;

  const next = { ...competitor };
  const detection =
    detectProprietaryHdbasetLikeTransport(entry) ??
    detectProprietaryTransport(input, competitor.brand || providedBrand);
  if (detection) {
    next.proprietaryTransport = detection.transportValue;
    next.proprietaryTransportVendor = detection.vendorTechnology;
    next.proprietaryTransportLabel = detection.label;
    const evidenceLine = `Proprietary transport: ${detection.vendorTechnology} (similar to HDBaseT; matched endpoints required)`;
    if (!(next.evidence || []).includes(evidenceLine)) {
      next.evidence = [...(next.evidence || []), evidenceLine];
    }
    const entryClass = catalogTechClass(entry);
    if (entryClass !== "UNKNOWN" && (next.technologyClass === "UNKNOWN" || detection.kind === "dtp")) {
      next.technologyClass = entryClass;
    }
    const entryRole = catalogRole(entry);
    if (entryRole !== "unknown" && (!next.role || next.role === "unknown")) {
      next.role = entryRole;
    }
  }

  if (!isAudioOnlyProductProfile(entry)) return next;

  const audioOnly = { ...next, audioOnly: true };
  if (!audioOnly.technologyClass || audioOnly.technologyClass === "UNKNOWN") audioOnly.technologyClass = "EXTENDER";
  if (!audioOnly.role || audioOnly.role === "unknown") audioOnly.role = "extender-kit";
  audioOnly.evidence = [...(Array.isArray(audioOnly.evidence) ? audioOnly.evidence : []), "Catalog: audio-only extender"];
  return audioOnly;
}

export async function compareCompetitor(input, providedBrand, maxResults = 5) {
  const competitor = await enrichCompetitorFromCatalog(analyzeCompetitor(input, providedBrand), input, providedBrand);
  const products = await loadProducts();
  const relevance = isRelevantToWyrestorm(competitor);
  const competitorAudioOnly = competitor.audioOnly === true || isAudioOnlyCompetitorProfile(competitor);

  // Score all products
  const scoredProducts = products
    .filter((product) => {
      if (!competitor.proprietaryTransport) return true;
      const productClass = getProductTechClass(product);
      const role = getProductRole(product);
      if (competitor.technologyClass === "EXTENDER" || competitor.technologyClass === "HDBASET") {
        if (productClass !== "EXTENDER" && productClass !== "HDBASET") return false;
        const competitorIsKit = competitor.role === "extender-kit";
        const isKit = role === "extender-kit" || role === "kit";
        if (competitorIsKit) return isKit;
        if (isKit) return false;
        if (competitor.role === "receiver") return role === "receiver" || role === "decoder";
        if (competitor.role === "transmitter") return role === "transmitter" || role === "encoder";
        return role !== "unknown";
      }
      if (competitor.technologyClass === "MATRIX" || competitor.technologyClass === "PRESENTATION") {
        if (!["MATRIX", "PRESENTATION", "HDBASET"].includes(productClass)) return false;
        return role !== "extender-kit" && role !== "kit";
      }
      return true;
    })
    .map((product) => scoreProduct(competitor, product))
    .filter((result) => result.score > 0)
    .sort((a, b) =>
      audioOnlySortRank(competitorAudioOnly, a.audioOnly === true) -
        audioOnlySortRank(competitorAudioOnly, b.audioOnly === true) ||
      b.score - a.score,
    )
    .slice(0, maxResults);

  // Build recommendation
  let recommendation;
  let nextSteps;

  if (!relevance.relevant) {
    recommendation = relevance.reason;
    nextSteps = [
      "Consider what the competitor product is being used for",
      "Look at WyreStorm products that could serve the same application",
    ];
  } else if (scoredProducts.length === 0) {
    recommendation = "No strong matches found. The competitor product may have unique specifications.";
    nextSteps = [
      "Verify the competitor product specifications",
      "Contact WyreStorm pre-sales for custom recommendations",
    ];
  } else if (scoredProducts[0].matchQuality === "excellent") {
    recommendation = `${scoredProducts[0].sku} is an excellent alternative to ${competitor.sku}`;
    nextSteps = [
      `Review ${scoredProducts[0].sku} datasheet for exact specifications`,
      "Compare pricing and availability",
      "Verify installation requirements match",
    ];
  } else if (scoredProducts[0].matchQuality === "good") {
    recommendation = `${scoredProducts[0].sku} is a good alternative, but verify specific requirements`;
    nextSteps = [
      "Confirm feature requirements with customer",
      "Review any capability gaps noted",
      "Consider alternatives listed below",
    ];
  } else {
    recommendation = "Partial matches found - customer requirements should be verified";
    nextSteps = [
      "Clarify the exact application requirements",
      "Review all alternatives with customer",
      "Contact pre-sales if unsure",
    ];
  }

  return {
    competitor,
    isRelevant: relevance.relevant,
    relevanceReason: relevance.reason,
    matches: scoredProducts,
    recommendation,
    nextSteps,
  };
}

