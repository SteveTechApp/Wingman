import fs from "node:fs/promises";
import { resolveCompetitorLiveLookup } from "./live-lookup.mjs";
import { writeJsonFileAtomic } from "../atomic-json-file.mjs";
import { normaliseProductTechnology } from "./technology-normalizer.mjs";
import { assertSyncFetchTarget } from "../security/safe-fetch-target.mjs";
import {
  COMPETITOR_CATALOG_FILE,
  COMPETITOR_DECISION_LEDGER_FILE,
  PRODUCT_INTELLIGENCE_DB_FILE,
  WYRESTORM_PAGE_CACHE_FILE,
  WYRESTORM_SEED_CATALOG_FILE,
  WYRESTORM_SKU_MASTER_FILE,
} from "../catalog/files.mjs";
import { readLedgerForApi } from "../governance/competitor-decision-ledger-store.mjs";
import { isApprovedDecision } from "../governance/competitor-decision-policy.mjs";
import {
  audioOnlySortRank,
  isAudioOnlyCompetitorProfile,
  isAudioOnlyProductProfile,
} from "./audio-only.mjs";

const MATCH_CACHE = new Map();
const WYRESTORM_PAGE_CACHE = new Map();

function tidy(value) {
  return String(value ?? "").trim();
}

function normalise(value) {
  return tidy(value).toLowerCase();
}

function squash(value) {
  return normalise(value).replace(/[^a-z0-9]+/g, "");
}

function nowIso() {
  return new Date().toISOString();
}

async function readJsonFile(filePath, fallback) {
  try {
    const text = await fs.readFile(filePath, "utf8");
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function flattenHtmlToText(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/ /g, " ")
    .replace(/&/g, "&")
    .replace(/"/g, '"')
    .replace(/'/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Sync pre-flight: the URL is built from a constant host, but an
    // attacker-chosen sku must never become an IP-literal host via string
    // interpolation — classify before the request.
    assertSyncFetchTarget(url);
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "WingmanResolveMatch/1.0",
        Accept: "text/html, text/plain, application/xhtml+xml",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function extractTitle(html, fallback = "") {
  const m = String(html || "").match(/<title>(.*?)<\/title>/i);
  return tidy(m?.[1] || fallback);
}

function extractSummary(text) {
  return tidy(String(text || "").replace(/\s+/g, " ").slice(0, 380));
}


function inferCompetitorProductUrl(manufacturer, model) {
  const m = normalise(manufacturer);
  const sku = tidy(model);

  if (!sku) return "";

  if (m === "atlona") return `https://atlona.com/product/${sku}`;
  if (m === "extron") return `https://www.extron.com/product/${sku.toLowerCase()}`;
  if (m === "kramer") return `https://www1.kramerav.com/Product/${sku}`;
  if (m === "crestron") return `https://www.crestron.com/Products/Model/${sku}`;
  if (m === "blustream") return `https://www.blustream.co.uk/product/${sku}`;

  return "";
}

function extractMetaDescription(html) {
  const source = String(html || "");
  const patterns = [
    /<meta\s+name=["']description["']\s+content=["']([^"']+)["'][^>]*>/i,
    /<meta\s+content=["']([^"']+)["']\s+name=["']description["'][^>]*>/i,
    /<meta\s+property=["']og:description["']\s+content=["']([^"']+)["'][^>]*>/i,
    /<meta\s+content=["']([^"']+)["']\s+property=["']og:description["'][^>]*>/i
  ];

  for (const rx of patterns) {
    const m = source.match(rx);
    if (m?.[1]) return tidy(m[1]);
  }

  return "";
}

function enhanceCompetitorProfile(profile) {
  const model = normalise(profile?.model);
  const title = normalise(profile?.title);
  const summary = normalise(profile?.summary);
  const blob = [model, title, summary].join(" ");

  const next = {
    ...profile,
    ports: { ...(profile?.ports || {}) },
    video: { ...(profile?.video || {}) },
    features: { ...(profile?.features || {}) },
  };

  if (blob.includes("wallplate")) {
    next.category = "Wallplate Transmitter";
  }

  if (blob.includes("transmitter") || /\btx\b/.test(model)) {
    next.role = "Encoder";
  }

  if (blob.includes("receiver") || blob.includes("decoder") || /\brx\b/.test(model)) {
    next.role = "Decoder";
  }

  if (blob.includes("presentation switcher")) {
    next.category = "Presentation Switcher";
  }

  if (blob.includes("hdbaset") && !profile?.technologyProfile?.canonicalTransport && !/\bdtp[23]?\b/.test(blob)) {
    next.transport = "HDBaseT";
  }

  if (model.includes("tx11") || model.includes("ome-tx11")) {
    next.role = "Encoder";
    next.category = "Wallplate Transmitter";
    next.transport = "HDBaseT";
    next.ports.hdmiIn = Math.max(1, Number(next.ports.hdmiIn || 0));
    next.ports.usbC = Math.max(1, Number(next.ports.usbC || 0));
    next.ports.hdbt = 1;
    next.formFactor = "wallplate";
    next.features.byod = true;
    next.features.usbRouting = true;
    next.features.collaboration = true;
  }

  if (model.includes("cs31") || blob.includes("omega")) {
    next.category = "Presentation Switcher";
  }

  return next;
}
function detectTransport(blob) {
  const b = normalise(blob);
  if (/\bdtp[23]?\b/.test(b)) return "Extron DTP";
  if (b.includes("hdbaset")) return "HDBaseT";
  if (b.includes("sdvoe")) return "AVoIP";
  if (b.includes("jpeg2000") || b.includes("j2k")) return "AVoIP";
  if (b.includes("h.264") || b.includes("h264") || b.includes("h.265") || b.includes("h265")) return "AVoIP";
  if (b.includes("av over ip") || b.includes("avoip") || b.includes("networkhd")) return "AVoIP";
  if (b.includes("usb extension") || b.includes("kvm extender")) return "USB Extension";
  if (b.includes("matrix") || b.includes("switcher") || b.includes("hdmi")) return "HDMI";
  return "Unknown";
}

function detectSubtype(blob) {
  const b = normalise(blob);
  if (b.includes("multiview") || b.includes("multi-view")) return "Multiview";
  if (b.includes("sdvoe")) return "SDVoE";
  if (b.includes("jpeg2000") || b.includes("j2k") || b.includes("networkhd")) return "JPEG2000";
  if (b.includes("h.264") || b.includes("h264") || b.includes("h.265") || b.includes("h265")) return "H.264/H.265";
  if (b.includes("proprietary") || b.includes("nvx") || b.includes("nav") || b.includes("omni")) return "Proprietary";
  return "Unknown";
}

function detectRole(blob) {
  const b = normalise(blob);
  if (b.includes("multiview")) return "Multiview Decoder";
  if (b.includes("matrix")) return "Matrix";
  if (b.includes("presentation switcher")) return "Presentation Switcher";
  if (b.includes("switcher")) return "Switcher";
  if (b.includes("encoder") || /\btx\b/.test(b) || b.includes("transmitter")) return "Encoder";
  if (b.includes("decoder") || /\brx\b/.test(b) || b.includes("receiver")) return "Decoder";
  if (b.includes("extender")) return "Extender";
  return "Unknown";
}

function detectCategory(blob) {
  const role = detectRole(blob);
  if (role !== "Unknown") return role;
  const b = normalise(blob);
  if (b.includes("camera")) return "Camera";
  if (b.includes("video wall")) return "Video Wall";
  return "Unknown";
}

function detectComparisonDomain(blobInput) {
  const blob = normalise(blobInput);

  if (/\bvideo wall\b|\bvideowall\b|\bwall processor\b|\bwall feed\b|\bmultiview\b|\bwindowing\b/.test(blob)) return "VIDEO_WALL";
  if (/\bmatrix\b|\bmodular matrix\b|\bmatrix switch\b|\bmatrix switching\b/.test(blob)) return "MATRIX";
  if (/\bextender\b|\btpx\b|\btps\b|\bdtp\b|\bhdbase t\b|\bhdbaset\b|\bpoint to point\b/.test(blob)) return "EXTENDER";
  if (/\bcontroller\b|\bmanagement\b|\bdirector\b|\bcontrol\b/.test(blob)) return "CONTROL";
  if (/\bnvx\b|\bnav\b|\bubex\b|\bvinx\b|\bnetworkhd\b|\bavoip\b|\bsdvoe\b|\bav over ip\b|\bencoder\b|\bdecoder\b/.test(blob)) return "AVOIP";
  if (/\bpresentation switcher\b|\bpresentation system\b|\bcollaboration\b|\bbyod\b|\bbyom\b|\bucx\b|\bdmps\b|\bhd-ps\b|\btaurus ucx\b|\bomega\b|\bome\b|\bomni\b|\bclickshare\b|\bairmedia\b|\bvia\b|\bsharelink\b/.test(blob)) return "PRESENTATION";

  return "UNKNOWN";
}

function detectComparisonUseCase(blobInput, domain) {
  const blob = normalise(blobInput);

  if (/\bmultiview\b|\bmulti-view\b|\bwindowing\b/.test(blob)) return "MULTIVIEW";
  if (/\bvideo wall\b|\bvideowall\b|\bwall processor\b|\bwall feed\b/.test(blob)) return "WALL_PROCESSING";
  if (domain === "MATRIX") return "ROUTING";
  if (domain === "EXTENDER") return "EXTENSION";
  if (domain === "VIDEO_WALL") return "WALL_PROCESSING";
  if (domain === "CONTROL") return "CONTROL";
  if (domain === "PRESENTATION") return "COLLABORATION";
  if (/\bcollaboration\b|\bbyod\b|\bbyom\b|\busb-c\b|\busb c\b|\bwireless presentation\b|\bhuddle\b|\bclickshare\b|\bairmedia\b|\bvia\b|\bsharelink\b/.test(blob)) return "COLLABORATION";
  if (/\bextension\b|\bextender\b|\bpoint to point\b|\blong reach\b/.test(blob)) return "EXTENSION";
  if (/\bcontrol\b|\bmanagement\b|\bdirector\b/.test(blob)) return "CONTROL";
  if (domain === "AVOIP") return "DISTRIBUTION";

  return "UNKNOWN";
}

function detectHdbtGeneration(blobInput) {
  const blob = normalise(blobInput);
  if (/3\.0|hdbaset 3|hdbt 3|tx3|rx3|dtp3/.test(blob)) return "HDBT_3_0";
  if (/hdbaset|hdbt|dtp2/.test(blob)) return "HDBT_2_0";
  return "UNKNOWN";
}

function detectVideo(blob) {
  const b = normalise(blob);

  const maxResolution =
    b.includes("8k") ? "8K" :
    b.includes("4k60") || b.includes("4k 60") || b.includes("2160p60") ? "4K60" :
    b.includes("4k") || b.includes("2160p") ? "4K30" :
    b.includes("1080") ? "1080p" :
    "Unknown";

  const chroma =
    b.includes("4:4:4") ? "4:4:4" :
    b.includes("4:2:0") ? "4:2:0" :
    "Unknown";

  const bandwidth =
    b.includes("48g") || b.includes("48gbps") ? "48G" :
    b.includes("18g") || b.includes("18gbps") || b.includes("600mhz") ? "18G" :
    b.includes("10g") || b.includes("10.2g") || b.includes("10gbps") || b.includes("340mhz") ? "10G" :
    "Unknown";

  return { maxResolution, chroma, bandwidth };
}

function detectPortCounts(blob) {
  const b = normalise(blob);

  function firstNumber(patterns, fallback = 0) {
    for (const p of patterns) {
      const rx = new RegExp(p, "i");
      const m = b.match(rx);
      if (m?.[1]) return Number(m[1]);
    }
    return fallback;
  }

  return {
    hdmiIn: firstNumber([
      "(?:inputs?|in)\\s*[:\\-]?\\s*(\\d{1,2})\\s*x\\s*hdmi",
      "(\\d{1,2})\\s*x\\s*hdmi\\s*inputs?",
      "hdmi\\s*inputs?\\s*[:\\-]?\\s*(\\d{1,2})"
    ], 0),
    hdmiOut: firstNumber([
      "(?:outputs?|out)\\s*[:\\-]?\\s*(\\d{1,2})\\s*x\\s*hdmi",
      "(\\d{1,2})\\s*x\\s*hdmi\\s*outputs?",
      "hdmi\\s*outputs?\\s*[:\\-]?\\s*(\\d{1,2})"
    ], 0),
    usbC: firstNumber([
      "(\\d{1,2})\\s*x\\s*usb-c",
      "usb-c\\s*[:\\-]?\\s*(\\d{1,2})"
    ], 0),
    usbHost: firstNumber([
      "(\\d{1,2})\\s*x\\s*usb\\s*host",
      "usb\\s*host\\s*[:\\-]?\\s*(\\d{1,2})"
    ], 0),
    usbDevice: firstNumber([
      "(\\d{1,2})\\s*x\\s*usb\\s*device",
      "usb\\s*device\\s*[:\\-]?\\s*(\\d{1,2})"
    ], 0),
    hdbt: firstNumber([
      "(\\d{1,2})\\s*x\\s*hdbaset",
      "hdbaset\\s*outputs?\\s*[:\\-]?\\s*(\\d{1,2})",
      "hdbaset\\s*in\\s*[:\\-]?\\s*(\\d{1,2})",
      "hdbaset\\s*out\\s*[:\\-]?\\s*(\\d{1,2})"
    ], 0),
    lan: firstNumber([
      "(\\d{1,2})\\s*x\\s*(?:lan|ethernet|rj-?45)",
      "(?:lan|ethernet|rj-?45)\\s*[:\\-]?\\s*(\\d{1,2})"
    ], 0),
  };
}


function detectFormFactor(blob, model = "") {
  const b = normalise(blob);
  const m = normalise(model);

  if (b.includes("wallplate") || b.includes("wall plate") || b.includes("1-gang") || b.includes("decora")) {
    return "wallplate";
  }

  if (b.includes("matrix kit")) return "matrix-kit";
  if (b.includes("matrix")) return "matrix";
  if (b.includes("receiver")) return "receiver";
  if (b.includes("transmitter") || /\btx\b/.test(m)) return "transmitter";
  if (b.includes("decoder") || /\brx\b/.test(m)) return "receiver";

  return "unknown";
}


function countByPatterns(blob, patterns, fallback = 0) {
  const b = normalise(blob);
  for (const pattern of patterns) {
    const rx = new RegExp(pattern, "i");
    const m = b.match(rx);
    if (m?.[1]) return Number(m[1]);
  }
  return fallback;
}

function detectDistances(blob) {
  const b = normalise(blob);
  const meters = countByPatterns(b, [
    "(\\d{1,3})\\s*m(?:eters?)?\\b",
    "up to\\s*(\\d{1,3})\\s*m\\b"
  ], 0);

  const feet = countByPatterns(b, [
    "(\\d{2,4})\\s*ft\\b",
    "(\\d{2,4})\\s*feet\\b"
  ], 0);

  return { meters, feet };
}

function detectHdcp(blob) {
  const b = normalise(blob);
  if (b.includes("hdcp 2.3")) return "2.3";
  if (b.includes("hdcp 2.2")) return "2.2";
  if (b.includes("hdcp 1.4")) return "1.4";
  return "Unknown";
}

function detectControl(blob) {
  const b = normalise(blob);
  return {
    rs232: b.includes("rs-232") || b.includes("rs232"),
    ir: b.includes(" ir ") || b.includes("ir passthrough") || b.includes("ir pass-through"),
    cec: b.includes(" cec ") || b.includes("cec pass"),
    relay: b.includes(" relay ") || b.includes("relays "),
    ethernetPassthrough: b.includes("ethernet passthrough") || b.includes("bidirectional ethernet"),
  };
}

function detectAudio(blob) {
  const b = normalise(blob);
  return {
    audioBreakout: b.includes("audio breakout"),
    audioDeEmbed: b.includes("de-embed") || b.includes("deembed"),
    analogAudioOut: b.includes("analog audio") || b.includes("line out") || b.includes("balanced audio"),
  };
}

function detectExactFormFactor(blob, model = "") {
  const b = normalise(blob);
  const m = normalise(model);

  if (b.includes("wallplate") || b.includes("wall plate") || b.includes("1-gang") || b.includes("decora")) return "wallplate";
  if (b.includes("rackmount") || b.includes("1u chassis") || b.includes("rack mount")) return "rackmount";
  if (b.includes("kit") || m.includes("-kit")) return "kit";
  if (b.includes("desktop")) return "desktop";
  return detectFormFactor(blob, model);
}

function detectDeviceClass(blob, model = "") {
  const b = normalise(blob);
  const m = normalise(model);

  if (b.includes("presentation switcher")) return "presentation-switcher";
  if (b.includes("matrix kit")) return "matrix-kit";
  if (b.includes("matrix")) return "matrix";
  if (b.includes("wallplate") && (b.includes("transmitter") || /\btx\b/.test(m))) return "wallplate-transmitter";
  if (b.includes("wallplate") && (b.includes("receiver") || /\brx\b/.test(m))) return "wallplate-receiver";
  if (b.includes("transmitter") || /\btx\b/.test(m)) return "transmitter";
  if (b.includes("receiver") || b.includes("decoder") || /\brx\b/.test(m)) return "receiver";
  if (b.includes("extender")) return "extender";
  if (b.includes("encoder")) return "encoder";
  if (b.includes("decoder")) return "decoder";
  return "unknown";
}

function extractStructuredSpecs(profile) {
  const blob = [
    profile.title,
    profile.summary,
    profile.rawText,
    ...truthyFeatureNames(profile.features),
  ].filter(Boolean).join(" ");

  return {
    formFactor: detectExactFormFactor(blob, profile.model),
    deviceClass: detectDeviceClass(blob, profile.model),
    distances: detectDistances(blob),
    hdcp: detectHdcp(blob),
    control: detectControl(blob),
    audio: detectAudio(blob),
  };
}

function enrichProfile(profile) {
  const structured = extractStructuredSpecs(profile);
  return {
    ...profile,
    formFactor: structured.formFactor || profile.formFactor,
    deviceClass: structured.deviceClass,
    distances: structured.distances,
    hdcp: structured.hdcp,
    control: structured.control,
    audio: {
      ...(profile.audio || {}),
      ...structured.audio,
    },
  };
}

function isCandidateClassCompatible(competitor, candidate) {
  const c = competitor.deviceClass || "unknown";
  const w = candidate.deviceClass || "unknown";

  if (c === "unknown" || w === "unknown") return true;
  if (c === w) return true;

  const compatiblePairs = new Set([
    "transmitter|encoder",
    "encoder|transmitter",
    "receiver|decoder",
    "decoder|receiver",
    "transmitter|extender",
    "receiver|extender",
    "extender|transmitter",
    "extender|receiver",
    "wallplate-transmitter|transmitter",
    "wallplate-transmitter|encoder",
    "wallplate-receiver|receiver",
    "wallplate-receiver|decoder",
  ]);

  return compatiblePairs.has(`${c}|${w}`);
}

function comparisonRow(label, competitorValue, wyrestormValue) {
  const a = String(competitorValue ?? "").trim();
  const b = String(wyrestormValue ?? "").trim();
  return {
    label,
    competitor: a || "--",
    wyrestorm: b || "--",
    matches: a !== "" && b !== "" && a === b,
  };
}

function buildComparisonRows(competitor, wyrestorm) {
  return [
    comparisonRow("Device class", competitor.deviceClass, wyrestorm.deviceClass),
    comparisonRow("Form factor", competitor.formFactor, wyrestorm.formFactor),
    comparisonRow("Transport", competitor.transport, wyrestorm.transport),
    comparisonRow("Vendor technology", competitor.technologyProfile?.vendorTechnology, wyrestorm.technologyProfile?.vendorTechnology),
    comparisonRow("Canonical transport", competitor.technologyProfile?.canonicalTransport, wyrestorm.technologyProfile?.canonicalTransport),
    comparisonRow("Network class", competitor.technologyProfile?.networkClass, wyrestorm.technologyProfile?.networkClass),
    comparisonRow("Codec / standard", competitor.technologyProfile?.codecStandard || competitor.technologyProfile?.codecName, wyrestorm.technologyProfile?.codecStandard || wyrestorm.technologyProfile?.codecName),
    comparisonRow("Role", competitor.role, wyrestorm.role),
    comparisonRow("HDMI inputs", competitor.ports?.hdmiIn, wyrestorm.ports?.hdmiIn),
    comparisonRow("HDMI outputs", competitor.ports?.hdmiOut, wyrestorm.ports?.hdmiOut),
    comparisonRow("USB-C", competitor.ports?.usbC, wyrestorm.ports?.usbC),
    comparisonRow("HDBaseT", competitor.ports?.hdbt, wyrestorm.ports?.hdbt),
    comparisonRow("LAN", competitor.ports?.lan, wyrestorm.ports?.lan),
    comparisonRow("Max resolution", competitor.video?.maxResolution, wyrestorm.video?.maxResolution),
    comparisonRow("Chroma", competitor.video?.chroma, wyrestorm.video?.chroma),
    comparisonRow("Bandwidth", competitor.video?.bandwidth, wyrestorm.video?.bandwidth),
    comparisonRow("HDCP", competitor.hdcp, wyrestorm.hdcp),
    comparisonRow("RS-232", competitor.control?.rs232, wyrestorm.control?.rs232),
    comparisonRow("IR", competitor.control?.ir, wyrestorm.control?.ir),
    comparisonRow("CEC", competitor.control?.cec, wyrestorm.control?.cec),
    comparisonRow("Relay", competitor.control?.relay, wyrestorm.control?.relay),
    comparisonRow("Audio de-embed", competitor.audio?.audioDeEmbed, wyrestorm.audio?.audioDeEmbed),
    comparisonRow("Audio breakout", competitor.audio?.audioBreakout, wyrestorm.audio?.audioBreakout),
  ];
}
function featurePenalty(candidate, competitor) {
  let penalty = 0;

  if (competitor.formFactor === "wallplate" && candidate.formFactor !== "wallplate") {
    penalty += 20;
  }

  if (competitor.role === "Encoder" && candidate.role !== "Encoder") {
    penalty += 18;
  }

  if (competitor.role === "Decoder" && candidate.role !== "Decoder") {
    penalty += 18;
  }

  if (competitor.category === "Wallplate Transmitter" && candidate.category === "Matrix") {
    penalty += 22;
  }

  return penalty;
}
function detectFeatures(blob) {
  const b = normalise(blob);
  return {
    scaling: b.includes(" scaler ") || b.includes(" scaling "),
    kvm: b.includes(" kvm "),
    videoWall: b.includes(" video wall "),
    audioBreakout: b.includes("audio breakout") || b.includes("de-embed") || b.includes("deembed"),
    multiview: b.includes("multiview") || b.includes("multi-view"),
    hdr: b.includes(" hdr ") || b.includes("hdr10") || b.includes("dolby vision") || b.includes("hlg"),
    byod: b.includes(" byod "),
    usbRouting: b.includes("usb routing") || b.includes("usb-c") || b.includes("usb c"),
    collaboration: b.includes(" collaboration ") || b.includes(" meeting room ") || b.includes(" conferencing "),
  };
}

function truthyFeatureNames(features) {
  if (Array.isArray(features)) return features;
  if (features && typeof features === "object") {
    return Object.entries(features)
      .filter(([, value]) => Boolean(value))
      .map(([key]) => key);
  }
  return [];
}

function numericPortCount(value) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.round(value));

  const text = tidy(value);
  if (!text) return null;

  const match = text.match(/\d{1,3}/);
  if (!match) return null;

  const parsed = Number(match[0]);
  if (!Number.isFinite(parsed)) return null;

  return Math.max(0, Math.round(parsed));
}

function firstNumericPortCount(values) {
  for (const value of values) {
    const count = numericPortCount(value);
    if (count !== null) return count;
  }

  return null;
}

function pushIoGroup(target, type, count, label, confidence = "inferred") {
  const numericCount = numericPortCount(count);

  if (numericCount === null || numericCount <= 0) {
    return;
  }

  target.push({
    type,
    count: numericCount,
    label: label || `${numericCount} ${type}`,
    confidence,
  });
}

function totalIoCount(groups) {
  const total = groups.reduce((sum, item) => {
    const count = numericPortCount(item?.count);
    if (count === null) return sum;
    return sum + count;
  }, 0);

  if (total > 0) return total;

  return null;
}

function buildNormalizedIoProfile(input = {}) {
  const ports = input.ports && typeof input.ports === "object" ? input.ports : {};
  const features = input.features && typeof input.features === "object" ? input.features : {};

  const blob = [
    input.manufacturer,
    input.model,
    input.sku,
    input.title,
    input.name,
    input.summary,
    input.category,
    input.transport,
    input.role,
    input.rawText,
    ...(Array.isArray(input.keySpecs) ? input.keySpecs : []),
  ].filter(Boolean).join(" ");

  const compactBlob = normalise(blob);
  const matrixMatch = compactBlob.match(/\b(\d{1,2})\s*[xX]\s*(\d{1,2})\b/);
  const matrixInputs = matrixMatch?.[1] ? Number(matrixMatch[1]) : null;
  const matrixOutputs = matrixMatch?.[2] ? Number(matrixMatch[2]) : null;

  const hdmiIn = firstNumericPortCount([ports.hdmiIn, ports.hdmiInputs, ports.hdmi_input, input.hdmiIn]);
  const hdmiOut = firstNumericPortCount([ports.hdmiOut, ports.hdmiOutputs, ports.hdmi_output, input.hdmiOut]);
  const usbC = firstNumericPortCount([ports.usbC, ports.usbc, input.usbC]);
  const displayPortIn = firstNumericPortCount([ports.displayPortIn, ports.dpIn, ports.displayportIn]);
  const vgaIn = firstNumericPortCount([ports.vgaIn, ports.vga]);
  const hdbt = firstNumericPortCount([ports.hdbt, ports.hdbtOut, ports.tps, ports.dtp]);
  const avoip = firstNumericPortCount([ports.avoip, ports.networkVideo, ports.ipVideo]);
  const sdiIn = firstNumericPortCount([ports.sdiIn, ports.sdi]);
  const usbHost = firstNumericPortCount([ports.usbHost, ports.usb_host]);
  const usbDevice = firstNumericPortCount([ports.usbDevice, ports.usb_device]);
  const lan = firstNumericPortCount([ports.lan, ports.ethernet, ports.rj45]);
  const rs232 = firstNumericPortCount([ports.rs232, ports.rs_232]);
  const ir = firstNumericPortCount([ports.ir]);
  const audioIn = firstNumericPortCount([ports.audioIn, ports.analogAudioIn, ports.lineIn]);
  const audioOut = firstNumericPortCount([ports.audioOut, ports.analogAudioOut, ports.lineOut]);

  const videoInputs = [];
  const videoOutputs = [];
  const usb = [];
  const audio = [];
  const networkControl = [];
  const notes = [];

  pushIoGroup(videoInputs, "HDMI input", hdmiIn, `${hdmiIn} HDMI in`, "explicit");
  pushIoGroup(videoInputs, "USB-C video input", usbC, `${usbC} USB-C video in`, "explicit");
  pushIoGroup(videoInputs, "DisplayPort input", displayPortIn, `${displayPortIn} DisplayPort in`, "explicit");
  pushIoGroup(videoInputs, "VGA input", vgaIn, `${vgaIn} VGA in`, "explicit");
  pushIoGroup(videoInputs, "SDI input", sdiIn, `${sdiIn} SDI in`, "explicit");

  pushIoGroup(videoOutputs, "HDMI output", hdmiOut, `${hdmiOut} HDMI out`, "explicit");
  pushIoGroup(videoOutputs, "HDBaseT/TPS/DTP output", hdbt, `${hdbt} HDBaseT/TPS/DTP path`, "explicit");
  pushIoGroup(videoOutputs, "AVoIP stream", avoip, `${avoip} AVoIP stream path`, "explicit");

  pushIoGroup(usb, "USB host", usbHost, `${usbHost} USB host`, "explicit");
  pushIoGroup(usb, "USB device", usbDevice, `${usbDevice} USB device`, "explicit");

  if (features.usbC && usbC === null) {
    usb.push({
      type: "USB-C",
      count: null,
      label: "USB-C present",
      confidence: "inferred",
    });
  }

  if (features.usbRouting) {
    usb.push({
      type: "USB routing",
      count: null,
      label: "USB routing / KVM behaviour",
      confidence: "inferred",
    });
  }

  pushIoGroup(audio, "audio input", audioIn, `${audioIn} audio in`, "explicit");
  pushIoGroup(audio, "audio output", audioOut, `${audioOut} audio out`, "explicit");

  if (features.dante || features.aes67) {
    audio.push({
      type: "network audio",
      count: null,
      label: features.dante && features.aes67 ? "Dante / AES67" : features.dante ? "Dante" : "AES67",
      confidence: "inferred",
    });
  }

  if (features.audioDeEmbed || features.audioBreakout) {
    audio.push({
      type: "audio breakout",
      count: null,
      label: "Audio embed/de-embed or breakout",
      confidence: "inferred",
    });
  }

  pushIoGroup(networkControl, "LAN", lan, `${lan} LAN / Ethernet`, "explicit");
  pushIoGroup(networkControl, "RS-232", rs232, `${rs232} RS-232`, "explicit");
  pushIoGroup(networkControl, "IR", ir, `${ir} IR`, "explicit");

  if (features.control) {
    networkControl.push({
      type: "control",
      count: null,
      label: "Control supported",
      confidence: "inferred",
    });
  }

  const directInputs = firstNumericPortCount([input.inputCount, input.inputs, input.input_count, matrixInputs]);
  const directOutputs = firstNumericPortCount([input.outputCount, input.outputs, input.output_count, matrixOutputs]);

  if (matrixInputs !== null && matrixOutputs !== null) {
    notes.push(`SKU/text suggests ${matrixInputs}x${matrixOutputs} headline switching.`);
  }

  const inferredInputs = directInputs !== null ? directInputs : totalIoCount(videoInputs);
  const inferredOutputs = directOutputs !== null ? directOutputs : totalIoCount(videoOutputs);

  if (videoInputs.length < 1 && inferredInputs !== null) {
    videoInputs.push({
      type: "video input",
      count: inferredInputs,
      label: `${inferredInputs} video input${inferredInputs === 1 ? "" : "s"}`,
      confidence: "inferred",
    });
  }

  if (videoOutputs.length < 1 && inferredOutputs !== null) {
    videoOutputs.push({
      type: "video output",
      count: inferredOutputs,
      label: `${inferredOutputs} video output${inferredOutputs === 1 ? "" : "s"}`,
      confidence: "inferred",
    });
  }

  if (inferredInputs === null || inferredOutputs === null) {
    notes.push("Exact headline I/O needs datasheet verification.");
  }

  const headlineLabel = `${inferredInputs ?? "?"} in / ${inferredOutputs ?? "?"} out`;
  const headlineConfidence = inferredInputs !== null && inferredOutputs !== null
    ? (directInputs !== null || directOutputs !== null ? "explicit" : "inferred")
    : "unknown";

  return {
    version: 1,
    headline: {
      inputs: inferredInputs,
      outputs: inferredOutputs,
      label: headlineLabel,
      confidence: headlineConfidence,
    },
    videoInputs,
    videoOutputs,
    usb,
    audio,
    networkControl,
    notes,
    rawPorts: ports,
  };
}
function toStructuredProfile(input) {
  const blob = [
    input.manufacturer,
    input.model,
    input.title,
    input.summary,
    input.category,
    input.transport,
    input.subtype,
    input.role,
    ...(input.keySpecs || []),
    ...truthyFeatureNames(input.features),
    input.rawText,
  ].filter(Boolean).join(" ");

  const ports = input.ports && typeof input.ports === "object"
    ? {
        hdmiIn: Number(input.ports.hdmiIn || input.ports.inputs || 0),
        hdmiOut: Number(input.ports.hdmiOut || input.ports.outputs || 0),
        usbC: Number(input.ports.usbC || 0),
        usbHost: Number(input.ports.usbHost || 0),
        usbDevice: Number(input.ports.usbDevice || 0),
        hdbt: Number(input.ports.hdbt || 0),
        lan: Number(input.ports.lan || 0),
      }
    : detectPortCounts(blob);

  const detectedTransport = tidy(input.transport || detectTransport(blob));
  const technologyProfile =
    input.technologyProfile && typeof input.technologyProfile === "object"
      ? input.technologyProfile
      : normaliseProductTechnology({
          manufacturer: input.manufacturer,
          sku: input.model || input.sku,
          model: input.model,
          family: input.family,
          productClass: input.category,
          transport: detectedTransport,
          technology: input.technology || input.subtype,
          summary: input.summary,
          description: input.rawText,
          features: input.features,
          specs: {
            video: input.video,
            ports,
          },
          sourceUrl: input.sourceUrl || input.resolvedUrl,
          rawText: blob,
        });

  const transport = tidy(technologyProfile?.canonicalTransport || detectedTransport);

  return {
    manufacturer: tidy(input.manufacturer),
    model: tidy(input.model),
    title: tidy(input.title || input.model),
    summary: tidy(input.summary),
    category: tidy(input.category || detectCategory(blob)),
    transport,
    technologyProfile,
    subtype: tidy(input.subtype || technologyProfile?.codecName || detectSubtype(blob)),
    role: tidy(input.role || detectRole(blob)),
    video: input.video || detectVideo(blob),
    ports,
    ioProfile: buildNormalizedIoProfile({ ...input, ports, transport, rawText: blob }),
    features: input.features && typeof input.features === "object"
      ? input.features
      : detectFeatures(blob),
    keySpecs: Array.isArray(input.keySpecs) ? input.keySpecs : [],
    formFactor: tidy(input.formFactor || detectFormFactor(blob, input.model)),
    comparisonDomain: input.comparisonDomain || detectComparisonDomain(blob),
    comparisonUseCase: detectComparisonUseCase(blob, input.comparisonDomain || detectComparisonDomain(blob)),
    hdbtGeneration: transport === "HDBaseT" ? detectHdbtGeneration(blob) : "UNKNOWN",
    sourceUrl: tidy(input.sourceUrl || input.resolvedUrl),
    rawText: tidy(input.rawText || blob),
  };
}
function extractCompetitorProfileFromLivePayload(payload, manufacturer, model) {
  const html = String(payload?.html || "");
  const text = String(payload?.text || "");
  const title = tidy(payload?.title || extractTitle(html, model));
  const summary = tidy(
    payload?.summary ||
    extractMetaDescription(html) ||
    extractSummary(text)
  );

  const base = toStructuredProfile({
    manufacturer,
    model,
    title,
    summary,
    keySpecs: Array.isArray(payload?.keySpecs) ? payload.keySpecs : [],
    sourceUrl: payload?.resolvedUrl,
    technologyProfile: payload?.technologyProfile,
    rawText: text,
  });

  return enhanceCompetitorProfile(base);
}

async function getWyreStormCatalog() {
  const primary = await readJsonFile(WYRESTORM_SKU_MASTER_FILE, null);
  const primaryRows = Array.isArray(primary) ? primary : Array.isArray(primary?.products) ? primary.products : [];
  if (primaryRows.length) {
    return primaryRows.filter((product) => product?.dataMaintenance?.approvedFor?.compare !== false);
  }

  const fallback = await readJsonFile(WYRESTORM_SEED_CATALOG_FILE, []);
  const fallbackRows = Array.isArray(fallback) ? fallback : Array.isArray(fallback?.products) ? fallback.products : [];
  return fallbackRows.filter((product) => product?.dataMaintenance?.approvedFor?.compare !== false);
}

function pickSku(row) {
  return tidy(
    row?.sku ||
    row?.SKU ||
    row?.model ||
    row?.Model ||
    row?.name ||
    row?.Name
  );
}

function pickName(row) {
  return tidy(
    row?.name ||
    row?.Name ||
    row?.title ||
    row?.Title ||
    row?.sku ||
    row?.SKU
  );
}

function pickBlob(row) {
  const parts = [];
  for (const key of Object.keys(row || {})) {
    const value = row[key];
    if (typeof value === "string") parts.push(value);
    if (Array.isArray(value)) parts.push(...value.filter((v) => typeof v === "string"));
  }
  return parts.join(" ");
}

function buildCandidateFromCatalog(row) {
  const sku = pickSku(row);
  const name = pickName(row);
  const blob = pickBlob(row);

  // Prefer the canonical store's own curated classification
  // (productClassification.*, hardwareType, technologyType) over blob
  // keyword-matching when it's present. The blob concatenates every string
  // field on the row, including broad "applications"/"tags" marketing copy
  // (e.g. an AVoIP encoder's applications text mentioning it can feed a
  // video wall) that previously got mistaken for the product's own type.
  const classification = row?.productClassification && typeof row.productClassification === "object" ? row.productClassification : {};
  const structuredFields = {
    primaryCategory: classification.primaryCategory,
    category: classification.category,
    subCategory: classification.subCategory,
    productType: classification.productType,
    systemRole: classification.systemRole,
    hardwareType: row?.hardwareType,
    technologyType: row?.technologyType,
    transportClass: classification.transportClass,
  };
  const comparisonDomain = domainFromStructuredCategory(structuredFields);
  const role = roleFromStructuredCategory(structuredFields);

  const base = toStructuredProfile({
    manufacturer: "WyreStorm",
    model: sku,
    title: name,
    summary: blob,
    rawText: blob,
    comparisonDomain,
    role,
  });
  const structuredDeviceClass = deviceClassFromStructuredCategory(structuredFields);
  const audioOnly = isAudioOnlyProductProfile(row) || isAudioOnlyProductProfile({ name, blob, summary: row?.summary });

  return {
    sku,
    name,
    comparisonDomain: base.comparisonDomain,
    comparisonUseCase: base.comparisonUseCase,
    hdbtGeneration: base.hdbtGeneration,
    deviceClass: structuredDeviceClass || detectDeviceClass(blob, sku),
    transport: base.transport,
    technologyProfile: base.technologyProfile,
    subtype: base.subtype,
    role: base.role,
    category: base.role !== "Unknown" ? base.role : detectCategory(blob),
    video: detectVideo(blob),
    ports: detectPortCounts(blob),
    ioProfile: buildNormalizedIoProfile({ manufacturer: "WyreStorm", model: sku, title: name, ports: detectPortCounts(blob), rawText: blob }),
    features: detectFeatures(blob),
    formFactor: detectExactFormFactor(blob, sku),
    audioOnly,
    blob,
  };
}

function shortlistWyreStormCandidates(competitorProfile, rows, limit = 5) {
  const candidates = rows
    .map(buildCandidateFromCatalog)
    .filter((item) => item.sku);
  const competitorAudioOnly = competitorProfile.audioOnly === true || isAudioOnlyCompetitorProfile(competitorProfile);

  const scored = candidates.map((candidate) => {
    let score = 0;

    if (candidate.comparisonDomain === competitorProfile.comparisonDomain && competitorProfile.comparisonDomain !== "UNKNOWN") score += 24;
    if (candidate.comparisonUseCase === competitorProfile.comparisonUseCase && competitorProfile.comparisonUseCase !== "UNKNOWN") score += 18;
    if (candidate.transport === competitorProfile.transport) score += 30;
    if (candidate.role === competitorProfile.role) score += 25;
    if (candidate.category === competitorProfile.category) score += 15;
    if (candidate.subtype === competitorProfile.subtype && competitorProfile.subtype !== "Unknown") score += 12;
    if (candidate.hdbtGeneration === competitorProfile.hdbtGeneration && competitorProfile.hdbtGeneration !== "UNKNOWN") score += 8;

    if (candidate.video.maxResolution === competitorProfile.video.maxResolution) score += 8;
    if (candidate.video.bandwidth === competitorProfile.video.bandwidth) score += 5;
    if (candidate.video.chroma === competitorProfile.video.chroma) score += 5;

    const ioFields = ["hdmiIn", "hdmiOut", "usbC", "usbHost", "usbDevice", "hdbt", "lan"];
    for (const key of ioFields) {
      const a = Number(candidate.ports[key] || 0);
      const b = Number(competitorProfile.ports[key] || 0);
      if (a > 0 && b > 0) {
        if (a === b) score += 2;
        else score += Math.max(0, 2 - Math.abs(a - b));
      }
    }

    const featureKeys = ["scaling", "kvm", "videoWall", "audioBreakout", "multiview", "hdr", "byod", "usbRouting", "collaboration"];
    for (const key of featureKeys) {
      if (candidate.features[key] === competitorProfile.features[key]) score += 2;
    }

    score -= featurePenalty(candidate, competitorProfile);
    if (!isCandidateClassCompatible(competitorProfile, candidate)) score -= 30;
    return { ...candidate, shortlistScore: score };
  });

  return scored
    .sort((a, b) =>
      audioOnlySortRank(competitorAudioOnly, a.audioOnly === true) -
        audioOnlySortRank(competitorAudioOnly, b.audioOnly === true) ||
      b.shortlistScore - a.shortlistScore ||
      a.sku.localeCompare(b.sku),
    )
    .slice(0, limit);
}

function buildWyreStormProductUrl(sku) {
  return `https://www.wyrestorm.com/product/${encodeURIComponent(String(sku || "").trim())}`;
}

async function loadWyreStormPersistentCache() {
  const rows = await readJsonFile(WYRESTORM_PAGE_CACHE_FILE, {});
  if (!rows || typeof rows !== "object") return {};
  return rows;
}

async function saveWyreStormPersistentCache(cache) {
  await writeJsonFileAtomic(WYRESTORM_PAGE_CACHE_FILE, cache);
}

async function fetchWyreStormPage(sku) {
  const cacheKey = squash(sku);
  const memory = WYRESTORM_PAGE_CACHE.get(cacheKey);
  if (memory) return { ...memory, cacheHit: true };

  const persistentCache = await loadWyreStormPersistentCache();
  const disk = persistentCache[cacheKey];
  if (disk) {
    WYRESTORM_PAGE_CACHE.set(cacheKey, disk);
    return { ...disk, cacheHit: true };
  }

  const url = buildWyreStormProductUrl(sku);
  const response = await fetchWithTimeout(url, {}, 12000);

  if (!response.ok) {
    return {
      ok: false,
      sku,
      url,
      error: `WyreStorm page fetch failed: ${response.status}`,
      cacheHit: false,
    };
  }

  const html = await response.text();
  const text = flattenHtmlToText(html);

  const result = {
    ok: true,
    sku,
    url,
    html,
    text,
    title: extractTitle(html, sku),
    cacheHit: false,
    fetchedAt: nowIso(),
  };

  WYRESTORM_PAGE_CACHE.set(cacheKey, result);
  persistentCache[cacheKey] = result;
  await saveWyreStormPersistentCache(persistentCache);

  return result;
}

function buildWyreStormProfile(page, fallbackCandidate) {
  return enrichProfile(toStructuredProfile({
    manufacturer: "WyreStorm",
    model: fallbackCandidate.sku,
    title: page.title || fallbackCandidate.name || fallbackCandidate.sku,
    summary: extractSummary(page.text),
    keySpecs: [],
    rawText: page.text,
    category: fallbackCandidate.category,
    transport: fallbackCandidate.transport,
    subtype: fallbackCandidate.subtype,
    role: fallbackCandidate.role,
    video: fallbackCandidate.video,
    ports: fallbackCandidate.ports,
    features: fallbackCandidate.features,
    sourceUrl: page.url,
  }));
}

function buildRankedCandidate(competitorProfile, candidate, page, competitorLookupMode) {
  const liveSpecExtracted = page?.ok === true;
  const resolvedUrl = liveSpecExtracted
    ? page.url
    : buildWyreStormProductUrl(candidate.sku);
  const profile = buildWyreStormProfile(
    liveSpecExtracted
      ? page
      : {
          title: candidate.name,
          text: candidate.blob,
          url: resolvedUrl,
        },
    candidate,
  );
  const scored = scoreProfiles(competitorProfile, profile, {
    competitorLookupMode,
  });
  const audioOnly = candidate.audioOnly === true || isAudioOnlyProductProfile(profile);

  return {
    sku: candidate.sku,
    audioOnly,
    name: profile.title,
    match_score: scored.matchScore,
    match_type: scored.matchType,
    confidence: scored.confidence,
    confidence_score: scored.confidenceScore,
    io_coverage: scored.ioCoverage,
    feature_coverage: scored.featureCoverage,
    resolvedUrl,
    summary: scored.readiness.summary || profile.summary,
    profile,
    comparison_rows: buildComparisonRows(competitorProfile, profile),
    breakdown: scored.breakdown,
    quality: scored.quality,
    readiness: scored.readiness,
    verified_catalog_sku: true,
    live_spec_extracted: liveSpecExtracted,
  };
}

function buildApprovedDecisionRankedCandidate({
  approvedDecision,
  competitorProfile,
  wyrestormRows,
  competitorLookupMode,
}) {
  const targetSku = tidy(approvedDecision?.wyrestormSku);
  if (!targetSku) return null;
  const row = (Array.isArray(wyrestormRows) ? wyrestormRows : []).find(
    (item) => tidy(pickSku(item)).toUpperCase() === targetSku.toUpperCase(),
  );
  const candidate = row
    ? buildCandidateFromCatalog(row)
    : {
        sku: targetSku,
        name: targetSku,
        blob: targetSku,
        comparisonDomain: "UNKNOWN",
        comparisonUseCase: "UNKNOWN",
        hdbtGeneration: "UNKNOWN",
        deviceClass: "UNKNOWN",
        transport: "",
        role: "Unknown",
        category: "Unknown",
        video: {},
        ports: {},
        features: {},
        audioOnly: false,
      };
  const page = {
    ok: false,
    sku: candidate.sku,
    url: buildWyreStormProductUrl(candidate.sku),
    error: "Resolved from approved decision ledger.",
  };
  const ranked = buildRankedCandidate(
    competitorProfile,
    candidate,
    page,
    competitorLookupMode,
  );
  const decisionType = tidy(approvedDecision?.decisionType) || "closest-technical-match";
  const confirmed = decisionType === "confirmed-equivalent";
  const summary = `Approved decision ledger target: ${decisionType}.`;

  return {
    ...ranked,
    match_score: Math.max(ranked.match_score ?? 0, confirmed ? 100 : 95),
    confidence_score: Math.max(ranked.confidence_score ?? 0, confirmed ? 100 : 95),
    confidence: "High",
    match_type: confirmed
      ? "DIRECT MATCH"
      : decisionType === "architecture-alternative"
        ? "ALTERNATIVE"
        : "CLOSE MATCH",
    summary,
    readiness: {
      ...(ranked.readiness || {}),
      status: confirmed ? "ready" : "review",
      summary,
      reviewRequired: !confirmed,
      blockers: [],
    },
  };
}

function coveragePercent(total, matched) {
  if (total <= 0) return 0;
  return Math.round((matched / total) * 100);
}

function isKnownValue(value) {
  const text = normalise(value);
  return Boolean(text) && text !== "unknown";
}

function resolutionRank(value) {
  const text = normalise(value);
  if (text === "1080p") return 1;
  if (text === "4k30") return 2;
  if (text === "4k60") return 3;
  if (text === "8k") return 4;
  return 0;
}

function chromaRank(value) {
  const text = normalise(value);
  if (text === "4:2:0") return 1;
  if (text === "4:4:4") return 2;
  return 0;
}

function bandwidthRank(value) {
  const text = normalise(value);
  if (text === "10g") return 1;
  if (text === "18g") return 2;
  if (text === "48g") return 3;
  return 0;
}

function roleKey(value) {
  const text = normalise(value);
  if (text === "presentation switcher" || text === "switcher") return "switcher";
  if (text === "multiview decoder") return "multiview-decoder";
  if (text === "matrix") return "matrix";
  if (text === "encoder") return "encoder";
  if (text === "decoder") return "decoder";
  if (text === "extender") return "extender";
  return text || "unknown";
}

function areRolesCompatible(competitor, wyrestorm) {
  const a = roleKey(competitor?.role);
  const b = roleKey(wyrestorm?.role);

  if (a === "unknown" || b === "unknown") return true;
  if (a === b) return true;
  if (a === "switcher" && b === "matrix") return true;
  if (a === "matrix" && b === "switcher") return true;
  if (a === "decoder" && b === "multiview-decoder") return true;
  if (a === "multiview-decoder" && b === "decoder") return true;

  return false;
}

function computeIoCoverage(a, b) {
  const keys = ["hdmiIn", "hdmiOut", "usbC", "usbHost", "usbDevice", "hdbt", "lan"];
  let comparable = 0;
  let matched = 0;

  for (const key of keys) {
    const av = Number(a.ports[key] || 0);
    const bv = Number(b.ports[key] || 0);
    if (av > 0 || bv > 0) {
      comparable += 1;
      if (av === bv) matched += 1;
    }
  }

  return coveragePercent(comparable, matched);
}

function computeFeatureCoverage(a, b) {
  const keys = ["scaling", "kvm", "videoWall", "audioBreakout", "multiview", "hdr", "byod", "usbRouting", "collaboration"];
  let comparable = 0;
  let matched = 0;

  for (const key of keys) {
    if (typeof a.features[key] === "boolean" || typeof b.features[key] === "boolean") {
      comparable += 1;
      if (Boolean(a.features[key]) === Boolean(b.features[key])) matched += 1;
    }
  }

  return coveragePercent(comparable, matched);
}

function computeProfileCompleteness(profile) {
  const checks = [
    Boolean(tidy(profile?.title)),
    Boolean(tidy(profile?.summary)),
    isKnownValue(profile?.category),
    isKnownValue(profile?.transport),
    isKnownValue(profile?.role),
    isKnownValue(profile?.comparisonDomain),
    isKnownValue(profile?.comparisonUseCase),
    isKnownValue(profile?.sourceUrl),
    Object.values(profile?.ports || {}).some((value) => Number(value || 0) > 0),
    resolutionRank(profile?.video?.maxResolution) > 0 || bandwidthRank(profile?.video?.bandwidth) > 0,
    truthyFeatureNames(profile?.features).length > 0,
  ];

  const present = checks.filter(Boolean).length;
  return coveragePercent(checks.length, present);
}

// I/O families are scored PER CONNECTOR, never summed. Summing different
// connector classes (e.g. HDMI-in + USB-C-in as a single "input" count) let a
// USB-C BYOD wallplate match an HDMI-only box as long as the totals agreed - a
// functional gap dressed up as a port-count match. Each family present on at
// least one side is scored on its own counts, and a family the competitor has
// but the candidate lacks is a connector gap, never a "counts align" strength.
const IO_FAMILIES = [
  { key: "hdmiIn", label: "HDMI input" },
  { key: "usbC", label: "USB-C input" },
  { key: "hdmiOut", label: "HDMI output" },
  { key: "hdbt", label: "HDBaseT path" },
  { key: "usbHost", label: "USB host" },
  { key: "usbDevice", label: "USB device" },
  { key: "lan", label: "LAN" },
];

function scoreIoFamilies(competitor, wyrestorm, warnings, strengths) {
  const connectorGaps = [];
  let comparable = 0;
  let total = 0;

  for (const family of IO_FAMILIES) {
    const left = Number(competitor?.ports?.[family.key] || 0);
    const right = Number(wyrestorm?.ports?.[family.key] || 0);

    if (left <= 0 && right <= 0) continue;

    comparable += 1;

    if (left <= 0 || right <= 0) {
      if (left <= 0) {
        // The candidate adds a connector class the competitor lacks - a
        // potential advantage for the customer, not a gap.
        strengths.push(
          `WyreStorm adds ${family.label.toLowerCase()} the competitor lacks (${left} vs ${right}) - potential advantage; confirm the customer needs it.`,
        );
        total += 80;
      } else {
        // The competitor has this connector class; the candidate does not.
        // This is a real functional difference, so it scores 0, surfaces as a
        // warning, and caps the verdict below DIRECT MATCH / High.
        connectorGaps.push({
          key: family.key,
          label: family.label,
          competitor: left,
          wyrestorm: right,
        });
        warnings.push(
          `${family.label} counts are a connector-level gap: ${left} on the competitor vs ${right} on the WyreStorm candidate. A missing connector type is not a port-count match.`,
        );
        total += 0;
      }
      continue;
    }

    const delta = Math.abs(left - right);
    if (delta === 0) {
      strengths.push(`${family.label} counts align exactly.`);
      total += 100;
    } else if (delta === 1) {
      warnings.push(`${family.label} counts differ by one port (${left} vs ${right}).`);
      total += 70;
    } else {
      warnings.push(`${family.label} counts diverge materially (${left} vs ${right}).`);
      total += Math.max(0, 100 - delta * 30);
    }
  }

  return {
    ioScore: comparable > 0 ? Math.round(total / comparable) : 0,
    comparable,
    connectorGaps,
  };
}

function scoreVideoDimension(competitorValue, wyrestormValue, label, rankFn, warnings, strengths) {
  const leftRank = rankFn(competitorValue);
  const rightRank = rankFn(wyrestormValue);

  if (leftRank === 0 && rightRank === 0) {
    warnings.push(`${label} was not captured clearly for either product.`);
    return 0;
  }

  if (leftRank === 0 || rightRank === 0) {
    warnings.push(`${label} is only partially captured, so this dimension stays in review.`);
    return 35;
  }

  if (rightRank === leftRank) {
    strengths.push(`${label} aligns exactly.`);
    return 100;
  }

  if (rightRank > leftRank) {
    strengths.push(`WyreStorm ${label.toLowerCase()} meets or exceeds the competitor spec.`);
    return 82;
  }

  warnings.push(`WyreStorm ${label.toLowerCase()} appears lower than the competitor spec.`);
  return 10;
}

function buildNextActions(blockers, warnings, competitor, wyrestorm) {
  const actions = [];

  if (!isKnownValue(competitor?.sourceUrl)) {
    actions.push("Capture a direct competitor product URL or datasheet before trusting this compare.");
  }

  if (blockers.some((item) => item.toLowerCase().includes("transport"))) {
    actions.push("Re-check the competitor transport class. A transport mismatch usually means this is the wrong WyreStorm family.");
  }

  if (blockers.some((item) => item.toLowerCase().includes("role"))) {
    actions.push("Confirm whether the competitor device is an encoder, decoder, switcher, or matrix endpoint.");
  }

  if (warnings.some((item) => item.toLowerCase().includes("counts"))) {
    actions.push("Verify input and output counts from the source page before saving this fit downstream.");
  }

  if (warnings.some((item) => item.toLowerCase().includes("connector-level gap"))) {
    actions.push("Confirm whether the missing connector type is required by the customer before treating this as an equivalent - a connector gap is not a port-count match.");
  }

  if (warnings.some((item) => item.toLowerCase().includes("captured"))) {
    actions.push("Add evidence in Product Intelligence so future compares can rely on approved stored data instead of partial live extraction.");
  }

  if (!actions.length && isKnownValue(wyrestorm?.sourceUrl)) {
    actions.push("Open the matched WyreStorm product page and confirm the workflow assumptions before saving.");
  }

  return actions.slice(0, 4);
}

function scoreProfiles(competitor, wyrestorm, options = {}) {
  const blockers = [];
  const warnings = [];
  const strengths = [];
  const reasons = [];

  let comparisonDomainScore = 0;
  let useCaseScore = 0;
  let transportScore = 0;
  let roleScore = 0;
  let subtypeScore = 100;
  let generationScore = 100;

  const competitorDomain = String(competitor?.comparisonDomain || "UNKNOWN");
  const wyrestormDomain = String(wyrestorm?.comparisonDomain || "UNKNOWN");
  if (competitorDomain === wyrestormDomain && competitorDomain !== "UNKNOWN") {
    comparisonDomainScore = 100;
    strengths.push(`Comparison domain aligned (${competitorDomain}).`);
  } else if (competitorDomain === "UNKNOWN" || wyrestormDomain === "UNKNOWN") {
    comparisonDomainScore = 45;
    warnings.push("Comparison domain could not be fully classified.");
  } else if (competitorDomain === "CONTROL" || wyrestormDomain === "CONTROL") {
    comparisonDomainScore = 0;
    blockers.push(`Comparison domain mismatch (${competitorDomain} vs ${wyrestormDomain}).`);
  } else if (
    (competitorDomain === "PRESENTATION" && wyrestormDomain === "MATRIX") ||
    (competitorDomain === "MATRIX" && wyrestormDomain === "PRESENTATION")
  ) {
    comparisonDomainScore = 40;
    warnings.push(`Domain alignment is partial (${competitorDomain} vs ${wyrestormDomain}).`);
  } else {
    comparisonDomainScore = 15;
    warnings.push(`Domain alignment is weak (${competitorDomain} vs ${wyrestormDomain}).`);
  }

  const competitorUseCase = String(competitor?.comparisonUseCase || "UNKNOWN");
  const wyrestormUseCase = String(wyrestorm?.comparisonUseCase || "UNKNOWN");
  if (competitorUseCase === wyrestormUseCase && competitorUseCase !== "UNKNOWN") {
    useCaseScore = 100;
    strengths.push(`Use case aligned (${competitorUseCase}).`);
  } else if (competitorUseCase === "UNKNOWN" || wyrestormUseCase === "UNKNOWN") {
    useCaseScore = 40;
    warnings.push("Use case could not be fully classified.");
  } else if (
    (competitorUseCase === "COLLABORATION" && wyrestormUseCase === "ROUTING") ||
    (competitorUseCase === "ROUTING" && wyrestormUseCase === "COLLABORATION")
  ) {
    useCaseScore = 55;
    warnings.push(`Use case is adjacent rather than exact (${competitorUseCase} vs ${wyrestormUseCase}).`);
  } else {
    useCaseScore = 20;
    warnings.push(`Use case differs (${competitorUseCase} vs ${wyrestormUseCase}).`);
  }

  const competitorTechnology = competitor?.technologyProfile || {};
  const wyrestormTechnology = wyrestorm?.technologyProfile || {};
  const competitorCanonicalTransport = String(
    competitorTechnology.canonicalTransport || competitor.transport || "",
  );
  const wyrestormCanonicalTransport = String(
    wyrestormTechnology.canonicalTransport || wyrestorm.transport || "",
  );
  const competitorNetworkClass = String(competitorTechnology.networkClass || "");
  const wyrestormNetworkClass = String(wyrestormTechnology.networkClass || "");

  if (
    competitorCanonicalTransport === wyrestormCanonicalTransport &&
    isKnownValue(competitorCanonicalTransport)
  ) {
    if (
      competitorCanonicalTransport === "AV-over-IP" &&
      competitorNetworkClass &&
      wyrestormNetworkClass &&
      competitorNetworkClass !== wyrestormNetworkClass
    ) {
      transportScore = 0;
      blockers.push(
        `AV-over-IP network architecture mismatch (${competitorNetworkClass} vs ${wyrestormNetworkClass}).`,
      );
    } else {
      transportScore = 100;
      strengths.push(`Canonical transport aligned (${competitorCanonicalTransport}).`);

      if (
        competitorCanonicalTransport === "AV-over-IP" &&
        competitorNetworkClass &&
        wyrestormNetworkClass
      ) {
        strengths.push(`AV-over-IP network class aligned (${competitorNetworkClass}).`);
      }
    }
  } else if (
    !isKnownValue(competitorCanonicalTransport) ||
    !isKnownValue(wyrestormCanonicalTransport)
  ) {
    transportScore = 35;
    warnings.push("Canonical transport classification is incomplete.");
  } else {
    transportScore = 0;
    blockers.push(
      `Canonical transport mismatch (${competitorCanonicalTransport} vs ${wyrestormCanonicalTransport}).`,
    );
  }
  if (areRolesCompatible(competitor, wyrestorm)) {
    roleScore =
      roleKey(competitor.role) === roleKey(wyrestorm.role) && roleKey(competitor.role) !== "unknown"
        ? 100
        : 65;
    if (roleScore === 100) strengths.push(`Device role aligned (${competitor.role}).`);
    else warnings.push(`Device role is adjacent rather than exact (${competitor.role} vs ${wyrestorm.role}).`);
  } else {
    roleScore = 0;
    blockers.push(`Device role mismatch (${competitor.role} vs ${wyrestorm.role}).`);
  }

  const isAvoipComparison =
    competitorCanonicalTransport === "AV-over-IP" ||
    wyrestormCanonicalTransport === "AV-over-IP";

  if (isAvoipComparison) {
    const competitorCodec = String(
      competitorTechnology.codecStandard || competitorTechnology.codecName || competitor.subtype || "",
    );
    const wyrestormCodec = String(
      wyrestormTechnology.codecStandard || wyrestormTechnology.codecName || wyrestorm.subtype || "",
    );

    if (
      competitorNetworkClass &&
      wyrestormNetworkClass &&
      competitorNetworkClass !== wyrestormNetworkClass
    ) {
      subtypeScore = 20;
      warnings.push(
        `AV-over-IP codec comparison is secondary because the network classes differ (${competitorNetworkClass} vs ${wyrestormNetworkClass}).`,
      );
    } else if (
      competitorCodec &&
      wyrestormCodec &&
      normalise(competitorCodec) === normalise(wyrestormCodec)
    ) {
      subtypeScore = 100;
      strengths.push(`AV-over-IP codec / standard aligned (${competitorCodec}).`);
    } else if (
      competitorCanonicalTransport === "AV-over-IP" &&
      wyrestormCanonicalTransport === "AV-over-IP" &&
      (!competitorNetworkClass || !wyrestormNetworkClass || competitorNetworkClass === wyrestormNetworkClass)
    ) {
      subtypeScore = 70;
      warnings.push(
        `AV-over-IP codec differs or is proprietary (${competitorCodec || "unknown"} vs ${wyrestormCodec || "unknown"}), but the application/network architecture remains comparable.`,
      );
    } else {
      subtypeScore = 45;
      warnings.push("AV-over-IP codec / compression evidence is incomplete.");
    }
  }
  if (competitor.transport === "HDBaseT" || wyrestorm.transport === "HDBaseT") {
    if (competitor.hdbtGeneration === wyrestorm.hdbtGeneration && competitor.hdbtGeneration !== "UNKNOWN") {
      generationScore = 100;
      strengths.push(`HDBaseT generation aligned (${competitor.hdbtGeneration}).`);
    } else if (competitor.hdbtGeneration === "UNKNOWN" || wyrestorm.hdbtGeneration === "UNKNOWN") {
      generationScore = 40;
      warnings.push("HDBaseT generation is not fully captured.");
    } else if (competitor.hdbtGeneration === "HDBT_2_0" && wyrestorm.hdbtGeneration === "HDBT_3_0") {
      generationScore = 70;
      strengths.push("WyreStorm HDBaseT generation meets or exceeds the competitor tier.");
    } else {
      generationScore = 20;
      warnings.push(`HDBaseT generation differs (${competitor.hdbtGeneration} vs ${wyrestorm.hdbtGeneration}).`);
    }
  }

  const ioFamilyResult = scoreIoFamilies(competitor, wyrestorm, warnings, strengths);
  const ioScore = ioFamilyResult.ioScore;
  const connectorGaps = ioFamilyResult.connectorGaps;

  const resolutionScore = scoreVideoDimension(
    competitor.video?.maxResolution,
    wyrestorm.video?.maxResolution,
    "Max resolution",
    resolutionRank,
    warnings,
    strengths,
  );
  const chromaScore = scoreVideoDimension(
    competitor.video?.chroma,
    wyrestorm.video?.chroma,
    "Chroma",
    chromaRank,
    warnings,
    strengths,
  );
  const bandwidthScore = scoreVideoDimension(
    competitor.video?.bandwidth,
    wyrestorm.video?.bandwidth,
    "Bandwidth",
    bandwidthRank,
    warnings,
    strengths,
  );
  const videoScore = Math.round((resolutionScore + chromaScore + bandwidthScore) / 3);

  const ioCoverage = computeIoCoverage(competitor, wyrestorm);
  const featureCoverage = computeFeatureCoverage(competitor, wyrestorm);
  const featureScore = featureCoverage > 0 ? featureCoverage : 25;
  if (featureCoverage >= 70) strengths.push("Feature flags aligned across the captured spec set.");
  else if (featureCoverage === 0) warnings.push("Feature alignment is weak or not captured clearly enough.");
  else warnings.push(`Feature alignment is partial (${featureCoverage}% coverage).`);

  const competitorCompleteness = computeProfileCompleteness(competitor);
  const wyrestormCompleteness = computeProfileCompleteness(wyrestorm);
  const profileCompleteness = Math.round((competitorCompleteness * 0.6) + (wyrestormCompleteness * 0.4));
  let evidenceCoverage = Math.round(profileCompleteness * 0.6 + ioCoverage * 0.2 + featureCoverage * 0.2);

  if (options.competitorLookupMode === "stored-intelligence") evidenceCoverage = Math.min(100, evidenceCoverage + 5);
  if (!isKnownValue(competitor?.sourceUrl)) evidenceCoverage = Math.max(0, evidenceCoverage - 15);
  if (!isKnownValue(wyrestorm?.sourceUrl)) evidenceCoverage = Math.max(0, evidenceCoverage - 10);

  const total = Math.round(
    comparisonDomainScore * 0.14 +
    useCaseScore * 0.12 +
    transportScore * 0.16 +
    roleScore * 0.14 +
    subtypeScore * 0.08 +
    generationScore * 0.06 +
    ioScore * 0.12 +
    videoScore * 0.10 +
    featureScore * 0.08
  );

  let confidenceScore = Math.round(
    Math.min(100, total * 0.55 + evidenceCoverage * 0.25 + profileCompleteness * 0.20)
  );

  if (blockers.length > 0) confidenceScore = Math.min(confidenceScore, 45);
  // A connector the competitor has but the candidate lacks is a functional
  // difference the rep must explain - it caps confidence below High so the
  // verdict cannot read as a confirmed direct equivalent.
  if (connectorGaps.length > 0) confidenceScore = Math.min(confidenceScore, 79);

  const confidence =
    confidenceScore >= 82 ? "High" :
    confidenceScore >= 62 ? "Medium" :
    "Low";

  const readinessStatus =
    blockers.length > 0 ? "blocked" :
    connectorGaps.length > 0 ? "review" :
    confidenceScore >= 78 && evidenceCoverage >= 70 && profileCompleteness >= 65 && ioCoverage >= 35 ? "ready" :
    "review";

  const reviewRequired = readinessStatus !== "ready";
  const matchType =
    readinessStatus === "blocked" ? "INCOMPATIBLE" :
    total >= 85 && confidenceScore >= 80 && connectorGaps.length === 0 ? "DIRECT MATCH" :
    total >= 70 ? "CLOSE MATCH" :
    total >= 55 ? "ALTERNATIVE" :
    "REVIEW REQUIRED";

  reasons.push(`Comparison domain: ${competitorDomain} vs ${wyrestormDomain}`);
  reasons.push(`Use case: ${competitorUseCase} vs ${wyrestormUseCase}`);
  reasons.push(`Transport: ${competitor.transport || "Unknown"} vs ${wyrestorm.transport || "Unknown"}`);
  reasons.push(`Role: ${competitor.role || "Unknown"} vs ${wyrestorm.role || "Unknown"}`);
  if (competitor.transport === "AVoIP" || wyrestorm.transport === "AVoIP") {
    reasons.push(`AVoIP subtype: ${competitor.subtype || "Unknown"} vs ${wyrestorm.subtype || "Unknown"}`);
  }
  if (competitor.transport === "HDBaseT" || wyrestorm.transport === "HDBaseT") {
    reasons.push(`HDBaseT generation: ${competitor.hdbtGeneration || "UNKNOWN"} vs ${wyrestorm.hdbtGeneration || "UNKNOWN"}`);
  }
  reasons.push(`Profile completeness: ${profileCompleteness}%`);
  reasons.push(`Evidence coverage: ${evidenceCoverage}%`);
  reasons.push(`I/O coverage: ${ioCoverage}%`);
  reasons.push(`Feature coverage: ${featureCoverage}%`);
  if (connectorGaps.length > 0) {
    reasons.push(`Connector gaps: ${connectorGaps.map((gap) => `${gap.label} missing on the WyreStorm candidate`).join(", ")}`);
  }

  const nextActions = buildNextActions(blockers, warnings, competitor, wyrestorm);
  const readinessSummary =
    readinessStatus === "blocked"
      ? blockers[0] || "Critical mismatches block this compare."
      : readinessStatus === "ready"
        ? "Evidence and classification support this match for downstream use."
        : warnings[0] || "Manual review is recommended before downstream use.";

  return {
    matchScore: Math.max(0, Math.min(100, total)),
    breakdown: {
      comparisonDomainScore,
      useCaseScore,
      transportScore,
      roleScore,
      subtypeScore,
      generationScore,
      ioScore,
      videoScore,
      featureScore,
      evidenceCoverage,
      profileCompleteness,
      ioCoverage,
      featureCoverage,
      connectorGapCount: connectorGaps.length,
      total: Math.max(0, Math.min(100, total)),
      reasons,
    },
    quality: {
      evidenceCoverage,
      profileCompleteness,
      ioCoverage,
      featureCoverage,
      competitorLookupMode: options.competitorLookupMode || "live",
    },
    readiness: {
      status: readinessStatus,
      summary: readinessSummary,
      reviewRequired,
      blockers,
      warnings,
      strengths,
      nextActions,
      evidenceCoverage,
      profileCompleteness,
      ioCoverage,
      featureCoverage,
    },
    ioCoverage,
    featureCoverage,
    confidence,
    confidenceScore,
    matchType,
  };
}

function sumPortsByType(entries, patterns) {
  if (!Array.isArray(entries) || entries.length === 0) return 0;

  let total = 0;

  for (const entry of entries) {
    const type = normalise(entry?.type);
    if (!type) continue;

    const matched = patterns.some((pattern) => type.includes(pattern));
    if (!matched) continue;

    const count = Number(entry?.count || 0);
    if (!Number.isFinite(count) || count <= 0) continue;

    total += Math.round(count);
  }

  return total;
}

function firstSourceUrl(record) {
  const urls = Array.isArray(record?.sourceUrls) ? record.sourceUrls : [];
  const firstListUrl = urls.find((value) => tidy(value));
  return tidy(firstListUrl || record?.sourceUrl);
}

function buildBlobFromCompetitorIntelligence(record) {
  const parts = [];

  parts.push(tidy(record?.brand));
  parts.push(tidy(record?.sku));
  parts.push(tidy(record?.name));
  parts.push(tidy(record?.family));
  parts.push(tidy(record?.category));
  parts.push(tidy(record?.summary));
  parts.push(...(Array.isArray(record?.features) ? record.features : []));
  parts.push(...(Array.isArray(record?.control) ? record.control : []));
  parts.push(...(Array.isArray(record?.audio) ? record.audio : []));

  const inputs = Array.isArray(record?.inputs) ? record.inputs : [];
  const outputs = Array.isArray(record?.outputs) ? record.outputs : [];

  for (const input of inputs) {
    const count = Number(input?.count || 0);
    const type = tidy(input?.type);
    if (!Number.isFinite(count) || count <= 0 || !type) continue;
    parts.push(`${count} ${type} inputs`);
  }

  for (const output of outputs) {
    const count = Number(output?.count || 0);
    const type = tidy(output?.type);
    if (!Number.isFinite(count) || count <= 0 || !type) continue;
    parts.push(`${count} ${type} outputs`);
  }

  const video = record?.video && typeof record.video === "object" ? record.video : null;
  if (video) {
    parts.push(tidy(video.maxResolution));
    parts.push(tidy(video.chroma));
    parts.push(tidy(video.hdmi));
    parts.push(tidy(video.hdcpVersion));
    if (video.hdr === true) parts.push("HDR");
    if (video.multiview === true) parts.push("Multiview");
    if (video.scaling === true) parts.push("Scaling");
    const bandwidth = Number(video.bandwidthGbps || 0);
    if (Number.isFinite(bandwidth) && bandwidth > 0) {
      parts.push(`${bandwidth}Gbps`);
    }
  }

  const distanceMeters = Number(record?.distanceMeters || 0);
  if (Number.isFinite(distanceMeters) && distanceMeters > 0) {
    parts.push(`${distanceMeters}m`);
  }

  return parts.filter(Boolean).join(" ");
}

async function loadApprovedDecision(manufacturer, model) {
  const brandKey = normalise(manufacturer);
  const skuKey = normalise(model);
  if (!brandKey || !skuKey) return null;
  try {
    const { ledger } = await readLedgerForApi(COMPETITOR_DECISION_LEDGER_FILE);
    const decisions = Array.isArray(ledger?.decisions) ? ledger.decisions : [];
    return (
      decisions.find((decision) => {
        if (!isApprovedDecision(decision)) return false;
        if (normalise(decision?.competitorManufacturer) !== brandKey) return false;
        if (normalise(decision?.competitorSku) !== skuKey) return false;
        return true;
      }) || null
    );
  } catch {
    // Ledger read failure is non-fatal — fall through to live lookup
    return null;
  }
}

function buildDecisionLedgerIntelligenceRecord(approvedDecision) {
  return {
    brand: tidy(approvedDecision?.competitorManufacturer),
    sku: tidy(approvedDecision?.competitorSku),
    name: tidy(approvedDecision?.competitorSku),
    status: "approved",
    vendorType: "competitor",
    source: "decision-ledger",
    approvedBy: approvedDecision?.reviewer || "unknown",
    approvedAt: approvedDecision?.reviewedAt || approvedDecision?.updatedAt,
    decisionType: approvedDecision?.decisionType || "closest-technical-match",
    wyrestormSku: tidy(approvedDecision?.wyrestormSku) || null,
    _approvedDecision: approvedDecision || null,
    _fromDecisionLedger: true,
  };
}

async function loadCompetitorIntelligenceRecord(manufacturer, model) {
  const db = await readJsonFile(PRODUCT_INTELLIGENCE_DB_FILE, null);
  const operationalRecords = Array.isArray(db?.records) ? db.records : [];
  const catalog = await readJsonFile(COMPETITOR_CATALOG_FILE, []);
  const records = [
    ...operationalRecords,
    ...(Array.isArray(catalog) ? catalog : []),
  ];

  const brandKey = normalise(manufacturer);
  const skuKey = normalise(model);

  // Check file-based intelligence store first. An approved ledger row still
  // governs the WyreStorm target even when rich competitor facts exist.
  if (records.length > 0) {
    const exact = records.find((record) => {
      if (!isApprovedCompetitorIntelligenceRecord(record)) return false;
      if (normalise(record?.brand) !== brandKey) return false;
      if (normalise(record?.sku) !== skuKey) return false;
      return true;
    });
    if (exact) {
      if (exact._fromDecisionLedger) return exact;
      const approvedDecision = await loadApprovedDecision(manufacturer, model);
      return approvedDecision ? { ...exact, _approvedDecision: approvedDecision } : exact;
    }
  }

  // Fallback: check the Supabase-synced decision ledger for approved decisions
  // This enables cross-machine visibility — an approval made on machine A
  // is visible to machine B via the ledger's Supabase mirror.
  const approvedDecision = await loadApprovedDecision(manufacturer, model);
  if (approvedDecision) return buildDecisionLedgerIntelligenceRecord(approvedDecision);

  return null;
}

function isApprovedCompetitorIntelligenceRecord(record) {
  // vendorType only exists on records from product-intelligence-store.mjs's
  // schema (data/product-intelligence-state.json). Records merged in from
  // COMPETITOR_CATALOG_FILE (data/catalog/competitor-products.generated.json,
  // the CSV-driven canonical competitor catalogue) never carry this field -
  // that file is competitor-only by construction, so its absence shouldn't
  // disqualify a record. Requiring it unconditionally silently rejected every
  // record from that catalogue, forcing every lookup through the live-scrape
  // path even when high-confidence structured data already existed.
  if (record?.vendorType !== undefined && normalise(record.vendorType) !== "competitor") return false;
  if (Boolean(record?.archived)) return false;
  if (normalise(record?.status) !== "approved") return false;
  return true;
}

// Domains resolved from a small set of curated, structurally-trustworthy
// category/type fields, NOT from a free-text blob. Kept deliberately
// separate from detectComparisonDomain()'s blob-based fallback: broad
// marketing/application text (e.g. an AVoIP encoder's "applications" copy
// mentioning it can feed a video wall) previously caused confident
// misclassification when treated as if it described the product's own type.
// Checked in priority order; first match wins.
const STRUCTURED_DOMAIN_RULES = [
  { domain: "AVOIP", pattern: /\bavoip\b|\bav[\s-]?over[\s-]?ip\b|\bnetworkhd\b|\bnvx\b|\bjpeg2000\b|\bsdvoe\b|\bndi\b/i },
  // MATRIX checked before EXTENDER: an HDBaseT matrix (primaryCategory
  // "Matrix / Routing" with transportClass including "HDBaseT") is primarily
  // a matrix - HDBaseT is just its extension transport, not its identity.
  // Same precedence bug already fixed once this session for the same product
  // class in competitorSpecRegistry.ts's catalogDomain().
  { domain: "MATRIX", pattern: /\bmatrix\b|\brouting core\b/i },
  { domain: "EXTENDER", pattern: /\bextension\b|\bextender\b|\bhdbaset\b|\bhdbt\b|\bpoint-to-point\b/i },
  { domain: "DISTRIBUTION", pattern: /\bdistribution\b|\bsplitter\b|\bdistribution amplifier\b/i },
  { domain: "VIDEO_WALL", pattern: /\bvideo\s*wall\b|\bwall processor\b/i },
  { domain: "PRESENTATION", pattern: /\bpresentation\b|\bcollaboration\b|\bbyod\b|\bwireless\b/i },
  { domain: "CONTROL", pattern: /\bcontroller\b|\bmanagement platform\b|\bdirector\b|\bcontrol\b/i },
];

/**
 * Resolve a comparisonDomain from curated category/type text only (never
 * free-text features/applications/tags, which is where false positives like
 * an "EDID management" feature line wrongly triggering CONTROL came from).
 * Returns undefined (falls back to blob detection) if nothing matches.
 */
function domainFromStructuredCategory(fields) {
  const text = Object.values(fields || {})
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .filter((value) => typeof value === "string" && value.trim())
    .join(" ");
  if (!text) return undefined;

  const rule = STRUCTURED_DOMAIN_RULES.find((entry) => entry.pattern.test(text));
  return rule?.domain;
}

// Same rationale as domainFromStructuredCategory(): curated fields only, so a
// "splitter" role is never lost to a "matrix" mention buried in unrelated
// marketing copy. "Distribution Amplifier" is a new bucket - detectRole()'s
// blob-based vocabulary had none, so every splitter/DA fell through to
// "Unknown" (or worse, matched a later rule on unrelated blob text).
const STRUCTURED_ROLE_RULES = [
  { role: "Distribution Amplifier", pattern: /\bsplitter\b|\bdistribution amplifier\b|\bdistribution\b/i },
  { role: "Multiview Decoder", pattern: /\bmultiview\b|\bmulti-view\b/i },
  { role: "Matrix", pattern: /\bmatrix\b/i },
  { role: "Presentation Switcher", pattern: /\bpresentation switcher\b/i },
  { role: "Switcher", pattern: /\bswitcher\b/i },
  { role: "Controller", pattern: /\bcontroller\b|\bmanagement platform\b|\bdirector\b/i },
  // Complete TX/RX kits must be identified before single-endpoint roles.
  { role: "Extender kit", pattern: /\b(?:extender|extension)\s+(?:kit|set)\b|\b(?:tx\s*[/+&]\s*rx|tx\+rx)\b/i },
  // Encoder/Decoder checked before the generic Extender catch-all: an
  // HDBaseT "receiver" is more precisely a Decoder than a bare "Extender",
  // matching detectRole()'s original decoder-before-extender ordering.
  { role: "Encoder", pattern: /\bencoder\b|\btransmitter\b|\btx\b/i },
  { role: "Decoder", pattern: /\bdecoder\b|\breceiver\b|\brx\b/i },
  { role: "Extender", pattern: /\bextender\b|\bextension\b/i },
];

function roleFromStructuredCategory(fields) {
  const text = Object.values(fields || {})
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .filter((value) => typeof value === "string" && value.trim())
    .join(" ");
  if (!text) return undefined;

  const rule = STRUCTURED_ROLE_RULES.find((entry) => entry.pattern.test(text));
  return rule?.role;
}

function deviceClassFromStructuredCategory(fields) {
  const text = Object.values(fields || {})
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .filter((value) => typeof value === "string" && value.trim())
    .join(" ");
  if (!text) return undefined;

  if (/\b(?:extender|extension)\s+(?:kit|set)\b|\b(?:tx\s*[/+&]\s*rx|tx\+rx)\b/i.test(text)) return "extender-kit";
  if (/\bwallplate\b/i.test(text) && /\b(?:transmitter|encoder)\b/i.test(text)) return "wallplate-transmitter";
  if (/\bwallplate\b/i.test(text) && /\b(?:receiver|decoder)\b/i.test(text)) return "wallplate-receiver";
  if (/\bpresentation switcher\b/i.test(text)) return "presentation-switcher";
  if (/\bmatrix\b/i.test(text)) return "matrix";
  if (/\b(?:encoder|transmitter)\b/i.test(text)) return "transmitter";
  if (/\b(?:decoder|receiver)\b/i.test(text)) return "receiver";
  if (/\bextender\b|\bextension\b/i.test(text)) return "extender";
  return undefined;
}

function buildCompetitorProfileFromIntelligenceRecord(record) {
  const blob = buildBlobFromCompetitorIntelligence(record);

  const ports = {
    hdmiIn: sumPortsByType(record?.inputs, ["hdmi"]),
    hdmiOut: sumPortsByType(record?.outputs, ["hdmi"]),
    usbC: sumPortsByType(record?.inputs, ["usb-c", "usbc"]),
    usbHost: sumPortsByType(record?.inputs, ["usbhost", "usb host"]),
    usbDevice: sumPortsByType(record?.outputs, ["usbdevice", "usb device"]),
    hdbt: sumPortsByType([...(Array.isArray(record?.inputs) ? record.inputs : []), ...(Array.isArray(record?.outputs) ? record.outputs : [])], ["hdbaset", "hdbt"]),
    lan: sumPortsByType([...(Array.isArray(record?.inputs) ? record.inputs : []), ...(Array.isArray(record?.outputs) ? record.outputs : [])], ["rj45", "lan", "ethernet"]),
  };

  const productTruth =
    record?.productTruth && typeof record.productTruth === "object"
      ? record.productTruth
      : {};
  const technologyProfile =
    productTruth?.technology && typeof productTruth.technology === "object"
      ? productTruth.technology
      : undefined;
  const truthVideo =
    productTruth?.videoCapability && typeof productTruth.videoCapability === "object"
      ? productTruth.videoCapability
      : {};
  const storedVideo =
    record?.video && typeof record.video === "object"
      ? record.video
      : {};

  const structuredFields = {
    category: record?.category,
    technology: technologyProfile?.vendorTechnology,
    transport: record?.transport || technologyProfile?.canonicalTransport,
    role: productTruth?.identity?.role || record?.role,
  };
  const comparisonDomain = domainFromStructuredCategory(structuredFields);
  const role =
    tidy(productTruth?.identity?.role) ||
    roleFromStructuredCategory(structuredFields);

  const profile = enrichProfile(toStructuredProfile({
    manufacturer: tidy(record?.brand),
    model: tidy(record?.sku),
    title: tidy(record?.name || record?.sku),
    summary: tidy(record?.summary),
    category: tidy(record?.category),
    transport: tidy(record?.transport || technologyProfile?.canonicalTransport),
    technologyProfile,
    comparisonDomain,
    role,
    keySpecs: [
      ...(Array.isArray(record?.features) ? record.features : []),
      ...(Array.isArray(record?.control) ? record.control : []),
      ...(Array.isArray(record?.audio) ? record.audio : []),
    ],
    rawText: blob,
    sourceUrl: firstSourceUrl(record),
    ports,
    video: {
      ...storedVideo,
      maxResolution:
        tidy(storedVideo?.maxResolution) ||
        tidy(truthVideo?.maximumResolution) ||
        undefined,
      chroma:
        tidy(storedVideo?.chroma) ||
        tidy(truthVideo?.chroma) ||
        undefined,
      hdr:
        typeof storedVideo?.hdr === "boolean"
          ? storedVideo.hdr
          : typeof truthVideo?.hdr === "boolean"
            ? truthVideo.hdr
            : undefined,
    },
  }));
  const audioOnly =
    isAudioOnlyCompetitorProfile(record) ||
    isAudioOnlyCompetitorProfile(profile) ||
    isAudioOnlyProductProfile({ name: record?.name, summary: record?.summary, blob, video: storedVideo, technologyType: record?.technologyType });
  return audioOnly ? { ...profile, audioOnly: true } : profile;
}

export async function resolveCompetitorMatch(payload) {
  const manufacturer = tidy(payload?.manufacturer);
  const model = tidy(payload?.model);
  const productUrl = tidy(payload?.productUrl);
  const preferLive = payload?.preferLive === true;

  const cacheKey = JSON.stringify({
    manufacturer: normalise(manufacturer),
    model: normalise(model),
    productUrl,
  });

  const cached = preferLive ? undefined : MATCH_CACHE.get(cacheKey);
  if (cached) {
    if (cached.competitor_lookup_mode === "live") {
      // A live result may have been approved in Data Manager since this cache
      // entry was created. Re-check the governed runtime store before serving
      // stale live evidence so promotion takes effect immediately.
      const promotedRecord = await loadCompetitorIntelligenceRecord(
        manufacturer,
        model,
      );

      if (!promotedRecord) {
        return {
          ...cached,
          cacheHit: true,
        };
      }

      MATCH_CACHE.delete(cacheKey);
    } else {
      return {
        ...cached,
        cacheHit: true,
      };
    }
  }

  const storedCompetitorRecord = preferLive ? null : await loadCompetitorIntelligenceRecord(manufacturer, model);

  let competitorProfile = null;
  let competitorResolvedUrl = "";
  let competitorSourceUrls = [];
  let competitorLookupMode = "live";
  let decisionLedgerSource = null;

  const approvedDecision = storedCompetitorRecord?._approvedDecision ?? null;
  if (storedCompetitorRecord) {
    competitorProfile = buildCompetitorProfileFromIntelligenceRecord(storedCompetitorRecord);
    competitorResolvedUrl = firstSourceUrl(storedCompetitorRecord);
    competitorSourceUrls = Array.isArray(storedCompetitorRecord.sourceUrls)
      ? storedCompetitorRecord.sourceUrls.filter(Boolean)
      : competitorResolvedUrl
        ? [competitorResolvedUrl]
        : [];
    // Detect whether the approved decision ledger governs this lookup.
    if (storedCompetitorRecord._fromDecisionLedger || approvedDecision) {
      competitorLookupMode = "decision-ledger-approved";
      decisionLedgerSource = {
        approvedBy: approvedDecision?.reviewer || storedCompetitorRecord.approvedBy,
        approvedAt:
          approvedDecision?.reviewedAt ||
          approvedDecision?.updatedAt ||
          storedCompetitorRecord.approvedAt,
        decisionType: approvedDecision?.decisionType || storedCompetitorRecord.decisionType,
      };
    } else {
      competitorLookupMode = "stored-intelligence";
    }
  }

  if (!competitorProfile) {
    const competitorLive = await resolveCompetitorLiveLookup({
      manufacturer,
      model,
      productUrl,
    });

    if (!competitorLive?.ok) {
      return {
        ok: false,
        error: competitorLive?.error || "Competitor live lookup failed.",
        cacheHit: false,
      };
    }

    competitorProfile = enrichProfile(extractCompetitorProfileFromLivePayload(competitorLive, manufacturer, model));
    competitorResolvedUrl = competitorLive.resolvedUrl || competitorLive.discoveryUrl || productUrl || inferCompetitorProductUrl(manufacturer, model);
    competitorSourceUrls = Array.isArray(competitorLive.sourceUrls)
      ? competitorLive.sourceUrls.filter(Boolean)
      : competitorResolvedUrl
        ? [competitorResolvedUrl]
        : [];
  }

  const wyrestormRows = await getWyreStormCatalog();
  const approvedNoMatch = approvedDecision?.decisionType === "no-suitable-match";
  const approvedTargetSku =
    approvedDecision && !approvedNoMatch ? tidy(approvedDecision.wyrestormSku) : "";
  const shortlist =
    approvedNoMatch || approvedTargetSku
      ? []
      : shortlistWyreStormCandidates(competitorProfile, wyrestormRows, 5);

  const ranked = [];
  for (const candidate of shortlist) {
    let page;
    try {
      page = await fetchWyreStormPage(candidate.sku);
    } catch (error) {
      page = {
        ok: false,
        sku: candidate.sku,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    ranked.push(buildRankedCandidate(
      competitorProfile,
      candidate,
      page,
      competitorLookupMode,
    ));
  }

  if (approvedTargetSku) {
    const approvedCandidate = buildApprovedDecisionRankedCandidate({
      approvedDecision,
      competitorProfile,
      wyrestormRows,
      competitorLookupMode,
    });
    if (approvedCandidate) ranked.push(approvedCandidate);
  }

  const competitorAudioOnly =
    competitorProfile.audioOnly === true || isAudioOnlyCompetitorProfile(competitorProfile);
  ranked.sort((a, b) =>
    audioOnlySortRank(competitorAudioOnly, a.audioOnly === true) -
      audioOnlySortRank(competitorAudioOnly, b.audioOnly === true) ||
    b.match_score - a.match_score ||
    b.confidence_score - a.confidence_score ||
    a.sku.localeCompare(b.sku),
  );

  const best = ranked[0] || null;
  const alternatives = best ? ranked.filter((item) => item.sku !== best.sku) : [];

  const result = {
    ok: true,
    cacheHit: false,
    fetchedAt: nowIso(),
    competitor_lookup_mode: competitorLookupMode,
    competitor_product: {
      manufacturer: competitorProfile.manufacturer,
      model: competitorProfile.model,
      title: competitorProfile.title,
      category: competitorProfile.category,
      comparisonDomain: competitorProfile.comparisonDomain,
      comparisonUseCase: competitorProfile.comparisonUseCase,
      transport: competitorProfile.transport,
      role: competitorProfile.role,
      audioOnly: competitorAudioOnly,
      subtype: competitorProfile.subtype,
      hdbtGeneration: competitorProfile.hdbtGeneration,
      summary: competitorProfile.summary,
      resolvedUrl: competitorResolvedUrl,
      sourceUrls: competitorSourceUrls,
      ports: competitorProfile.ports,
      ioProfile: competitorProfile.ioProfile,
      video: competitorProfile.video,
      features: competitorProfile.features,
      technologyProfile: competitorProfile.technologyProfile,
    },
    best_match: best,
    alternatives,
    shortlist_count: Math.max(shortlist.length, ranked.length),
    resolved_competitor_url: competitorResolvedUrl,
    compare_quality: best?.quality || null,
    compare_readiness: best?.readiness || null,
    confidence_source: {
      mode: competitorLookupMode,
      approvedBy: decisionLedgerSource?.approvedBy || null,
      approvedAt: decisionLedgerSource?.approvedAt || null,
      decisionType: decisionLedgerSource?.decisionType || null,
      note: competitorLookupMode === "live"
        ? "Live web lookup — no governed decision found for this competitor product."
        : competitorLookupMode === "stored-intelligence"
          ? "Matched from the governed intelligence store."
          : competitorLookupMode === "decision-ledger-approved"
            ? `Approved by ${decisionLedgerSource?.approvedBy || "unknown"} on ${decisionLedgerSource?.approvedAt || "unknown date"} — this decision is backed by the governed decision ledger.`
          : "Matched from the curated competitor catalog.",
    },
  };

  if (!preferLive) MATCH_CACHE.set(cacheKey, result);
  return result;
}

export const compareInternals = {
  toStructuredProfile,
  enrichProfile,
  scoreProfiles,
  domainFromStructuredCategory,
  roleFromStructuredCategory,
  isApprovedCompetitorIntelligenceRecord,
  buildDecisionLedgerIntelligenceRecord,
  buildApprovedDecisionRankedCandidate,
  buildCandidateFromCatalog,
  shortlistWyreStormCandidates,
  buildRankedCandidate,
  buildCompetitorProfileFromIntelligenceRecord,
};
