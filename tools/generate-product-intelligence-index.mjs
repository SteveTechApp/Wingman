import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const canonicalSourceCandidate = "data/wingman-canonical-product-store.json";
// Lives under data/catalog because .gitignore excludes top-level data/*.json,
// and an escape hatch nobody can commit is not an escape hatch.
const classificationCorrectionsPath = "data/catalog/product-classification-corrections.json";

// Reviewed corrections to the generated taxonomy, keyed by SKU. See the
// `purpose` field in the JSON for why these exist and when they can be dropped.
let classificationCorrections = new Map();

async function loadClassificationCorrections() {
  if (!(await pathExists(path.join(projectRoot, classificationCorrectionsPath)))) {
    return new Map();
  }

  const payload = await readJsonFile(path.join(projectRoot, classificationCorrectionsPath));
  const entries = Array.isArray(payload?.corrections) ? payload.corrections : [];
  return new Map(
    entries
      .filter((entry) => entry?.sku && entry?.set && typeof entry.set === "object")
      .map((entry) => [String(entry.sku).toUpperCase(), entry]),
  );
}

function applyClassificationCorrection(sku, classification) {
  const correction = classificationCorrections.get(String(sku ?? "").toUpperCase());
  if (!correction) return classification;

  return {
    ...(classification && typeof classification === "object" ? classification : {}),
    ...correction.set,
    correctedBy: "data/catalog/product-classification-corrections.json",
    correctionReason: correction.reason ?? "",
  };
}

// The browser runtime reads product-intelligence-summary.json plus per-SKU
// detail records from product-intelligence-details/ (see
// src/wingman2/lib/productIntelligenceIndexCache.ts). The former single
// ~10MB public/product-intelligence-index.json duplicated summary + detail
// for the whole catalogue in one eager download and is no longer emitted.
const outputTargets = [];
const deferredDetailFields = new Set(["technicalProfile", "salesLanguage", "dataMaintenance", "sourceCatalog"]);

const generatedAt = "source-controlled";

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function readJsonFile(filePath) {
  const raw = await fs.readFile(filePath, "utf8");
  return JSON.parse(raw);
}

async function resolveSourceCandidates() {
  const canonicalPath = path.join(projectRoot, canonicalSourceCandidate);

  if (await pathExists(canonicalPath)) {
    return [canonicalSourceCandidate];
  }

  throw new Error(`Missing canonical product store: ${canonicalSourceCandidate}. Run npm run data:canonical-products.`);
}

function ensureArrayPayload(value) {
  if (Array.isArray(value)) return value;

  if (value && typeof value === "object") {
    if (Array.isArray(value.records)) return value.records;
    if (Array.isArray(value.products)) return value.products;
    if (Array.isArray(value.items)) return value.items;
    if (Array.isArray(value.catalog)) return value.catalog;
    if (Array.isArray(value.data)) return value.data;
  }

  return [];
}

function asString(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function asArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map(asString).filter(Boolean);
}

function unique(values) {
  return Array.from(new Set(values.map(asString).filter(Boolean)));
}

function collectTextValues(value, output = []) {
  if (typeof value === "string" || typeof value === "number") {
    const text = asString(value);
    if (text) output.push(text);
    return output;
  }

  if (Array.isArray(value)) {
    value.forEach((item) => collectTextValues(item, output));
    return output;
  }

  if (value && typeof value === "object") {
    Object.values(value).forEach((item) => collectTextValues(item, output));
  }

  return output;
}

function cleanText(value) {
  return asString(value)
    .replace(/&amp;/gi, "&")
    .replace(/&#x2122;|&#8482;|&trade;/gi, " TM ")
    .replace(/&#x00ae;|&#174;|&reg;/gi, " R ")
    .replace(/&#x2013;|&#8211;|&ndash;/gi, "-")
    .replace(/&#x2014;|&#8212;|&mdash;/gi, "-")
    .replace(/&#x2018;|&#8216;|&lsquo;/gi, "'")
    .replace(/&#x2019;|&#8217;|&rsquo;/gi, "'")
    .replace(/&#x201c;|&#8220;|&ldquo;/gi, '"')
    .replace(/&#x201d;|&#8221;|&rdquo;/gi, '"')
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normaliseText(value) {
  return cleanText(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function exactProtocolVersions(values, protocol) {
  const versions = new Set();
  for (const value of values) {
    const text = cleanText(value);
    const expression = protocol === "USB"
      ? /\bUSB\s*([23])\.([0-9])(?:\s*GEN\s*[12])?\b/gi
      : protocol === "HDMI"
        ? /\bHDMI(?:\s*\(\s*v?|\s+v?)([12])\.([0-9])(?:[a-z])?\b/gi
        : /\bHDBaseT\s*([123])\.0\b/gi;
    for (const match of text.matchAll(expression)) {
      if (protocol === "HDMI") {
        versions.add(`${match[1]}.${match[2]}`);
      } else if (protocol === "USB") {
        // The USB 3.x family is backward compatible; its 3.1/3.2 source
        // evidence satisfies the catalogue's USB 3.0 capability facet while
        // evidence strings below retain the exact cited protocol version.
        versions.add(match[1] === "2" ? "2.0" : "3.0");
      } else {
        versions.add(`${match[1]}.0`);
      }
    }
  }
  return [...versions].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
}

function profileTechnicalLines(profile) {
  return asArray(profile?.evidence?.technicalLines);
}

function profileUsbPorts(profile) {
  const ports = Array.isArray(profile?.io?.ports) ? profile.io.ports : [];
  return ports.filter((port) => {
    const text = [port?.connector, port?.category, port?.detail, port?.evidence].map(asString).join(" ");
    return /\busb\b/i.test(text)
      && !/power\s+(?:supply|cable)|charging|power-only/i.test(text)
      && !/\b(?:category\s*[:=]?\s*)power\b/i.test(text);
  });
}

/**
 * Emit only product capability facts supported by the governed technical
 * profile. Search tags and marketing summaries are intentionally excluded:
 * those can contain inferred taxonomy labels such as "KVM / USB extension".
 */
export function buildProductCapabilityEvidence(product) {
  const profile = product?.technicalProfile && typeof product.technicalProfile === "object"
    ? product.technicalProfile
    : {};
  const classification = product?.productClassification && typeof product.productClassification === "object"
    ? product.productClassification
    : {};
  const lines = profileTechnicalLines(profile);
  const ports = profileUsbPorts(profile);
  const usbProfile = profile.usb && typeof profile.usb === "object" ? profile.usb : {};
  const usbRoles = asArray(usbProfile.roles);
  const usbVersionSources = [
    ...asArray(usbProfile.versions),
    ...lines,
  ];
  const usbVersions = exactProtocolVersions(usbVersionSources, "USB");
  const usbVersionEvidence = unique(usbVersionSources
    .filter((value) => /\bUSB\s*[23]\.\d(?:\s*GEN\s*[12])?\b/i.test(value))
    .map((value) => `${value} (technical profile)`));
  const productName = asString(product?.name);
  const classificationText = [
    classification.category,
    classification.subCategory,
    classification.productType,
    ...(Array.isArray(classification.subClassifications) ? classification.subClassifications : []),
  ].map(asString).join(" ");
  const isCableOrUsbHub = /\bcable\b/i.test(classificationText)
    || /\b(?:usb[-\s]?hub|hub)\b/i.test(classificationText)
    || /\bcable\b/i.test(productName)
    || /\busb\s+(?:3(?:\.\d)?\s+)?hub\b/i.test(productName);
  const usbEvidence = unique([
    ...usbVersionEvidence,
    ...ports.map((port) => asString(port.evidence || port.detail || port.connector)),
    ...lines.filter((line) => /\bUSB(?=\s|[23]|\b)/i.test(line)
      && /\b(?:host|device|peripheral|hid|keyboard|mouse|touchscreen|pass.?through|rout(?:e|ing)|switch(?:ing)?)\b/i.test(line)
      && !/power\s+(?:supply|cable)|charging/i.test(line)),
    ...usbRoles.filter((role) => /\b(?:host|device|peripheral|hid|kvm)\b/i.test(role)),
  ]);
  const profileUsbTransport = asArray(profile.transports).some((transport) =>
    /\bUSB\s*(?:[23]\.0|3\.1|3\.2)\b|USB routing\s*\/\s*switching|USB-C video input/i.test(transport),
  );
  const usbCVideoInput = asArray(profile.transports).filter((transport) => /USB-C video input/i.test(transport));
  usbEvidence.push(...usbCVideoInput);
  const usbPresent = usbEvidence.length > 0 || (usbVersions.length > 0 && profileUsbTransport);

  const kvmEvidence = unique(isCableOrUsbHub ? [] : [
    ...lines.filter((line) => /\bKVM\b/i.test(line)
      && /\b(?:keyboard|mouse|touchscreen|hid|pass.?through|functionality|applications?|rout(?:e|ing)|switch(?:ing)?)\b/i.test(line)),
    ...lines.filter((line) => /\bUSB(?=\s|[23]|\b)/i.test(line)
      && /\b(?:HID|keyboard|mouse|touchscreen)\b/i.test(line)
      && /\b(?:pass.?through|extension|rout(?:e|ing)|switch(?:ing)?)\b/i.test(line)),
    ...lines.filter((line) => /\bUSB(?=\s|[23]|\b)/i.test(line)
      && /\b(?:bidirectional|pass.?through|extension|rout(?:e|ing)|switch(?:ing)?)\b/i.test(line)
      && /\b(?:webcams?|touchscreens?|microphones?|peripherals?|devices?)\b/i.test(line)),
    ...usbRoles.filter((role) => /\b(?:KVM|HID)\b/i.test(role))
      .map((role) => `${role} (technical profile USB role)`),
  ]);
  const identity = [product?.sku, product?.name].map(asString).filter(Boolean);
  const identityKvmEvidence = !isCableOrUsbHub && usbPresent && identity.some((value) => /\bKVM\b/i.test(value))
    ? identity.filter((value) => /\bKVM\b/i.test(value)).map((value) => `KVM product identity: ${value}`)
    : [];
  kvmEvidence.push(...identityKvmEvidence);
  const kvmSupported = usbPresent && kvmEvidence.length > 0;

  const hdmiSource = [
    ...asArray(profile.video?.standards),
    ...lines,
  ];
  const hdbasetSource = [
    ...asArray(profile.transports),
    ...lines,
  ];
  const ethernetSource = [
    ...asArray(profile.network?.linkSpeeds),
    ...lines,
  ];
  const ethernetSpeeds = unique(ethernetSource.flatMap((value) => {
    const found = [];
    if (/\b(?:1\s*GbE|1000\s*Base-T|1\s*Gigabit\s+Ethernet)\b/i.test(value)) found.push("1GbE");
    if (/\b(?:10\s*GbE|10GBase-T|10\s*Gigabit\s+Ethernet)\b/i.test(value)) found.push("10GbE");
    return found;
  }));

  // A structured USB classification is corroboration, not enough by itself:
  // several imported categories accidentally call non-USB extenders USB/KVM.
  const classifiedUsb = asArray(classification.transportClass).some((transport) =>
    /^USB(?:$|[-\s])/i.test(transport),
  );
  const corroboratedUsbPresent = usbPresent || (classifiedUsb && (usbVersions.length > 0 || ports.length > 0));

  return {
    usb: {
      present: corroboratedUsbPresent,
      versions: usbVersions,
      evidence: usbEvidence,
    },
    kvm: {
      supported: corroboratedUsbPresent && kvmSupported,
      evidence: kvmEvidence,
    },
    hdmiVersions: exactProtocolVersions(hdmiSource, "HDMI"),
    hdbasetVersions: exactProtocolVersions(hdbasetSource, "HDBaseT"),
    ethernetSpeeds,
  };
}

function textIncludesAny(text, terms) {
  const normalised = normaliseText(text);
  return terms.some((term) => normalised.includes(normaliseText(term)));
}

function buildTextBlob(product) {
  return [
    product.sku,
    product.name,
    product.title,
    product.description,
    product.summary,
    product.category,
    product.family,
    ...(Array.isArray(product.tags) ? product.tags : []),
    ...(Array.isArray(product.technologies) ? product.technologies : []),
    ...(Array.isArray(product.connectors) ? product.connectors : []),
    ...(Array.isArray(product.features) ? product.features : []),
    ...(Array.isArray(product.applications) ? product.applications : []),
  ].map(asString).join(" ");
}

// Range/family pages (e.g. SW-0X01-8K - the "0X" is a variable input-count
// placeholder shared by the 2x1 and 4x1 variants; SW-130-TX - the bare family
// reference for the -UK/-US regional variants) are NOT saleable products.
// They must never present variant-specific spec claims as their own: the
// SW-0X01-8K profile once carried a USB 3.x claim that was actually the HDMI
// 2.1 FRL line, and SW-130-TX carried an RX-500 receiver's camera facts.
// Detection is by SKU placeholder token and explicit family/range wording in
// the name or description, so it keeps working even if the source record's
// lifecycle/role fields regress to active. See also
// check-classification-consistency.mjs which hard-fails regeneration if a
// detected range page carries spec claims.
function isRangeFamilyPage(sku, name, description, summary) {
  const skuUpper = asString(sku).toUpperCase();
  // WyreStorm "0X" placeholder SKUs (0X = variable input count):
  if (/\b0X\d/i.test(skuUpper)) return true;
  const text = [name, description, summary].map(asString).join(" ");
  return /(\(family\)|family reference|range page|range reference|family page|not an orderable sku|shared family page|range placeholder|family\/range reference)/i.test(text);
}

// A range/family page carries no spec claims of its own: the stub keeps only
// provenance (sourceQuality) plus a review-required marker, and drops every
// I/O, video, USB, network, audio and control field the enrichment carried.
function rangeFamilyProfileStub(source) {
  const current = source && typeof source === "object" ? source : {};
  const stub = {
    profileVersion: asString(current.profileVersion) || "wyrestorm-product-manager-v1",
    sourceQuality: current.sourceQuality,
    governedSpecification: {
      status: "review-required",
      productClass: asString(current.governedSpecification?.productClass),
      note: "Range/family page - no single product spec of its own; quote the exact variant SKU.",
    },
  };
  return stub;
}

// Source-catalog carries captured spec lines (inputs/outputs/resolution). A
// range/family page keeps only the provenance and warning fields.
function rangeFamilySourceCatalog(source) {
  if (!source || typeof source !== "object") return undefined;
  const keep = [
    "quoteWarnings",
    "evidenceSource",
    "lastReviewed",
    "reviewer",
    "lifecycleReason",
  ];
  const output = {};
  for (const key of keep) {
    if (source[key] !== undefined && source[key] !== null && source[key] !== "") output[key] = source[key];
  }
  return Object.keys(output).length ? output : undefined;
}

// dataMaintenance carries readiness-gate claims ("21 features captured",
// "2 port/connector items captured") that are themselves spec claims on a
// range page. Keep the maintenance envelope but drop the captured-count
// gates and mark the page review-required.
function rangeFamilyDataMaintenance(source) {
  if (!source || typeof source !== "object") return undefined;
  const { readinessGates, ...rest } = source;
  const gates = readinessGates && typeof readinessGates === "object" ? { ...readinessGates } : {};
  delete gates.technicalProfile;
  delete gates.portsAndIo;
  return {
    ...rest,
    status: "review-required",
    readinessGates: {
      ...gates,
      rangePage: {
        status: "review-required",
        label: "Range/family page",
        detail: "Not a saleable SKU - quote the exact variant.",
      },
    },
  };
}

function classifyFamily(product, text) {
  const sku = asString(product.sku).toUpperCase();

  if (sku.startsWith("NHD-")) {
    if (sku.includes("600") || text.includes("networkhd 600")) return "NetworkHD 600";
    if (sku.includes("500") || sku.includes("510") || sku === "NHD-0401-MV" || text.includes("networkhd 500")) return "NetworkHD 500";
    if (sku.includes("120") || sku.includes("124") || sku.includes("128") || sku.includes("150") || text.includes("networkhd 100")) return "NetworkHD 100";
    return "NetworkHD";
  }

  if (sku.startsWith("SW-") || sku.startsWith("MX-")) return "Switching / Matrix";
  if (sku.startsWith("EX-") || sku.startsWith("RX-") || sku.startsWith("TX-") || sku.startsWith("SWX-")) return "Extension";
  if (sku.startsWith("APO-") || sku.startsWith("HALO-") || sku.startsWith("CAM-") || sku.startsWith("COM-")) return "UC / Conferencing";
  if (sku.startsWith("CAB-") || sku.startsWith("EXP-CAB") || sku.startsWith("EXP-8K") || sku.startsWith("EXP-4K")) return "Cables";
  if (sku.startsWith("SYN-")) return "Control";
  if (sku.startsWith("AMP-")) return "Audio";

  return asString(product.family) || asString(product.category) || "WyreStorm";
}

function classifyProductGranularity(product) {
  const sku = asString(product.sku).toUpperCase();
  const text = normaliseText(buildTextBlob(product));
  const rawCategory = asString(product.category);
  const primarySystemFamily = classifyFamily(product, text);
  const explicitProductRole = asString(product.productRole);
  const explicitCatalogVisibility = asString(product.catalogVisibility);
  const explicitClassification = product.productClassification && typeof product.productClassification === "object"
    ? product.productClassification
    : null;

  if (explicitProductRole && explicitCatalogVisibility) {
    const dependencyTypeByRole = {
      "primary-hardware": "primary-device",
      "endpoint-hardware": "endpoint",
      "system-controller": "control-interface",
      "workflow-endpoint": "workflow-endpoint",
      cable: "cable",
      accessory: "accessory",
      "rack-mount": "rack-mount",
      "power-accessory": "power-accessory",
      "software-app": "software-app",
      "cloud-service": "cloud-service",
    };
    const bomRoleByRole = {
      "primary-hardware": "primary-line-item",
      "endpoint-hardware": "required-endpoint",
      "system-controller": "required-or-optional-control",
      "workflow-endpoint": "optional-workflow-endpoint",
      cable: "optional-cable",
      accessory: "optional-accessory",
      "rack-mount": "dependency-accessory",
      "power-accessory": "dependency-accessory",
      "software-app": "optional-software",
      "cloud-service": "optional-service",
    };
    const requestedBy = unique([
      ...(Array.isArray(product.showWhenRequestedBy) ? product.showWhenRequestedBy : []),
      ...(Array.isArray(explicitClassification?.subClassifications) ? explicitClassification.subClassifications : []),
      ...(Array.isArray(product.subClassifications) ? product.subClassifications : []),
    ]);

    return {
      commercialRole: explicitProductRole,
      finderVisibility: explicitCatalogVisibility,
      bomRole: bomRoleByRole[explicitProductRole] || "primary-line-item",
      dependencyType: dependencyTypeByRole[explicitProductRole] || explicitProductRole,
      primarySystemFamily: asString(explicitClassification?.primaryCategory) || primarySystemFamily,
      showWhenRequestedBy: explicitCatalogVisibility === "default" ? [] : requestedBy,
    };
  }

  if (sku === "APO-DG2" || sku === "APO-DG2-PRO") {
    return {
      commercialRole: "workflow-endpoint",
      finderVisibility: "conditional-default",
      bomRole: "optional-workflow-endpoint",
      dependencyType: "wireless-collaboration-dongle",
      primarySystemFamily: "Apollo / Wireless Collaboration",
      showWhenRequestedBy: [
        "DG2",
        "APO-DG2",
        "wireless presentation",
        "wireless conferencing",
        "BYOD",
        "BYOM",
        "USB-C wireless",
        "Apollo",
        "SW-620",
        "SW-640",
      ],
    };
  }

  if (textIncludesAny(text, ["nhd touch", "companion control app", "visual control app", "control app", "software app", "ios app", "android app"])) {
    return {
      commercialRole: "software-app",
      finderVisibility: "request-only",
      bomRole: "optional-software",
      dependencyType: "software-app",
      primarySystemFamily,
      showWhenRequestedBy: ["software", "app", "NHD Touch", "Companion app", "control app"],
    };
  }

  if (textIncludesAny(text, ["sygma", "cloud management", "cloud based management"])) {
    return {
      commercialRole: "cloud-service",
      finderVisibility: "request-only",
      bomRole: "optional-service",
      dependencyType: "cloud-service",
      primarySystemFamily,
      showWhenRequestedBy: ["SYGMA", "cloud", "remote management", "device management"],
    };
  }

  if (textIncludesAny(text, ["rack", "rack mount", "rackmount", "rack kit", "rack ears", "1u", "6u", "12 slot", "slot rack"])) {
    return {
      commercialRole: "rack-mount",
      finderVisibility: "request-only",
      bomRole: "dependency-accessory",
      dependencyType: "rack-mount",
      primarySystemFamily,
      showWhenRequestedBy: ["rack", "rack mount", "rack kit", "1U", "6U"],
    };
  }

  if (textIncludesAny(text, ["psu", "power supply", "replacement power", "power adapter", "dc adapter"])) {
    return {
      commercialRole: "power-accessory",
      finderVisibility: "request-only",
      bomRole: "dependency-accessory",
      dependencyType: "power-accessory",
      primarySystemFamily,
      showWhenRequestedBy: ["PSU", "power supply", "power adapter", "spare power"],
    };
  }

  if (textIncludesAny(text, ["mount", "wall mount", "display mount", "camera mount", "bracket", "wall plate accessory"])) {
    return {
      commercialRole: "mounting-accessory",
      finderVisibility: "request-only",
      bomRole: "dependency-accessory",
      dependencyType: "mounting-accessory",
      primarySystemFamily,
      showWhenRequestedBy: ["mount", "wall mount", "bracket", "display mount", "camera mount"],
    };
  }

  if (textIncludesAny(text, ["dock", "docking station", "adapter", "adaptor", "dongle"]) || sku.includes("-DG-") || sku.endsWith("-DG1")) {
    return {
      commercialRole: "accessory",
      finderVisibility: "request-only",
      bomRole: "optional-accessory",
      dependencyType: "collaboration-accessory",
      primarySystemFamily,
      showWhenRequestedBy: ["dongle", "dock", "adapter", "adaptor", "wireless accessory", "Apollo accessory"],
    };
  }

  if (sku.startsWith("CAB-") || sku.startsWith("EXP-CAB") || textIncludesAny(text, ["cable", "aoc", "active optical", "hdmi cable", "usb c cable", "usb-c cable"])) {
    return {
      commercialRole: "cable",
      finderVisibility: "request-only",
      bomRole: "optional-cable",
      dependencyType: "cable",
      primarySystemFamily,
      showWhenRequestedBy: ["cable", "HDMI cable", "USB-C cable", "AOC", "active optical"],
    };
  }

  if (sku === "NHD-CTL-PRO" || sku === "NHD-CTL-PRO-V2" || sku === "SYN-TOUCH10" || sku === "SYN-KEY10" || sku === "SYN-CTL-HUB") {
    return {
      commercialRole: "system-controller",
      finderVisibility: "conditional-default",
      bomRole: "required-or-optional-control",
      dependencyType: "control-interface",
      primarySystemFamily,
      showWhenRequestedBy: ["control", "controller", "touch panel", "button panel", "NetworkHD control", "system control"],
    };
  }

  if (textIncludesAny(text, ["receiver", "decoder", "encoder", "transmitter", "transceiver", "extender", "usb extender", "kvm extender"])) {
    return {
      commercialRole: "endpoint-hardware",
      finderVisibility: "default",
      bomRole: "required-endpoint",
      dependencyType: "endpoint",
      primarySystemFamily,
      showWhenRequestedBy: [],
    };
  }

  if (textIncludesAny(text, ["switcher", "matrix", "processor", "video wall", "multiview", "amplifier", "camera", "speakerphone", "video bar", "microphone hub", "bridge", "mixer"])) {
    return {
      commercialRole: "primary-hardware",
      finderVisibility: "default",
      bomRole: "primary-line-item",
      dependencyType: "primary-device",
      primarySystemFamily,
      showWhenRequestedBy: [],
    };
  }

  return {
    commercialRole: "primary-hardware",
    finderVisibility: rawCategory ? "default" : "request-only",
    bomRole: "primary-line-item",
    dependencyType: "unknown",
    primarySystemFamily,
    showWhenRequestedBy: [],
  };
}

// Deliberately does NOT include a `raw: { ...item }` copy of the source
// record (removed - it was ~50% of this file's total size on disk, a near-
// exact duplicate of the fields already returned below, and no client page
// nor build tool reads it - the two dev-tooling scripts that briefly did
// (check-wyrestorm-product-updates.mjs, generate-product-media-index.mjs)
// only used it as a redundant fallback after already checking the same data
// at the top level).
function normalizeProduct(item, index, sourceFile) {
  const brand =
    asString(item?.brand) ||
    asString(item?.manufacturer) ||
    asString(item?.vendor) ||
    asString(item?.make);

  const vendorType =
    asString(item?.vendorType) ||
    (brand.toLowerCase() === "wyrestorm" ? "wyrestorm" : "");

  const sku =
    asString(item?.sku) ||
    asString(item?.SKU) ||
    asString(item?.partNumber) ||
    asString(item?.part_number) ||
    asString(item?.model) ||
    asString(item?.id);

  const name =
    cleanText(item?.name) ||
    cleanText(item?.title) ||
    cleanText(item?.productName) ||
    cleanText(item?.product_name) ||
    sku ||
    `Product ${index + 1}`;

  const description =
    cleanText(item?.description) ||
    cleanText(item?.summary) ||
    cleanText(item?.overview) ||
    cleanText(item?.notes);

  const category =
    cleanText(item?.category) ||
    cleanText(item?.family) ||
    cleanText(item?.productFamily) ||
    cleanText(item?.product_family);

  const summary =
    cleanText(item?.summary) ||
    description ||
    cleanText(item?.overview);

  // A range/family page is force-demoted to review-required with its spec
  // claims stripped, no matter what the source record says. Compute the flag
  // before any spec field is built so classification, tags and search terms
  // all derive from the stripped product.
  const rangeFamilyPage = isRangeFamilyPage(sku, name, description, summary);

  const technologies = rangeFamilyPage ? [] : asArray(item?.technologies);
  const connectors = rangeFamilyPage ? [] : asArray(item?.connectors);

  const features = rangeFamilyPage
    ? []
    : Array.isArray(item?.features)
      ? item.features
          .map((feature) =>
            typeof feature === "string"
              ? feature.trim()
              : asString(feature?.name || feature?.label || feature)
          )
          .filter(Boolean)
      : [];

  const applications = rangeFamilyPage ? [] : asArray(item?.applications);
  const rawProductClassification = item?.productClassification && typeof item.productClassification === "object"
    ? item.productClassification
    : null;
  const productClassification = applyClassificationCorrection(item?.sku, rawProductClassification);
  const technicalProfile = rangeFamilyPage
    ? rangeFamilyProfileStub(item?.technicalProfile)
    : item?.technicalProfile && typeof item.technicalProfile === "object"
      ? item.technicalProfile
      : null;
  const salesLanguage = rangeFamilyPage
    ? null
    : item?.salesLanguage && typeof item.salesLanguage === "object"
      ? item.salesLanguage
      : technicalProfile?.salesLanguage && typeof technicalProfile.salesLanguage === "object"
        ? technicalProfile.salesLanguage
        : null;
  const classificationPath = asArray(productClassification?.classificationPath ?? item?.classificationPath);
  const subClassifications = asArray(productClassification?.subClassifications ?? item?.subClassifications);
  const profileFeatureLabels = Array.isArray(technicalProfile?.features)
    ? technicalProfile.features.map((feature) => asString(feature?.label || feature)).filter(Boolean)
    : [];
  const profileTransports = asArray(technicalProfile?.transports);
  const profileApplications = asArray(technicalProfile?.applications);
  const salesLanguageTerms = collectTextValues(salesLanguage);
  const routedIo = {
    ...(item?.outputBehaviour === "mirrored" || item?.topologyType === "one-to-many-mirrored"
      ? {
          logicalInputs: item?.logicalInputs,
          logicalOutputs: item?.logicalOutputs,
          topologyType: item?.topologyType,
          outputBehaviour: item?.outputBehaviour,
          topologyEvidence: item?.topologyEvidence,
        }
      : {}),
    routedInputs: item?.routedInputs,
    routedOutputs: item?.routedOutputs,
    routedInputCount: item?.routedInputCount,
    routedOutputCount: item?.routedOutputCount,
    matrixInputs: item?.matrixInputs,
    matrixOutputs: item?.matrixOutputs,
    matrixSize: item?.matrixSize,
    matrixSizeEvidence: item?.matrixSizeEvidence,
    ioEvidenceStatus: item?.ioEvidenceStatus,
    quoteSafety: item?.quoteSafety,
    physicalInputs: item?.physicalInputs,
    physicalOutputs: item?.physicalOutputs,
    physicalInputCount: item?.physicalInputCount,
    physicalOutputCount: item?.physicalOutputCount,
    physicalVideoInputCount: item?.physicalVideoInputCount,
    physicalVideoOutputCount: item?.physicalVideoOutputCount,
    mirroredInputs: item?.mirroredInputs,
    mirroredOutputs: item?.mirroredOutputs,
    mirroredInputCount: item?.mirroredInputCount,
    mirroredOutputCount: item?.mirroredOutputCount,
  };
  // A range/family page must not carry routing/I-O claims either.
  const routedIoFields = rangeFamilyPage
    ? {}
    : Object.fromEntries(
        Object.entries(routedIo).filter(([, value]) => value !== undefined && value !== null && value !== ""),
      );
  const sourceCatalog = rangeFamilyPage ? rangeFamilySourceCatalog(item?.sourceCatalog) : item?.sourceCatalog;
  const dependencyEvidence = rangeFamilyPage
    ? []
    : unique([
        ...(Array.isArray(sourceCatalog?.dependencies)
          ? sourceCatalog.dependencies
          : asArray(sourceCatalog?.dependencies)),
      ]);
  const comparisonEvidence = rangeFamilyPage
    ? []
    : unique([
        routedIoFields.routedInputCount !== undefined ? "routed-inputs" : "",
        routedIoFields.routedOutputCount !== undefined ? "routed-outputs" : "",
        routedIoFields.physicalOutputCount !== undefined ? "physical-outputs" : "",
        asString(item?.quoteSafety) ? "quote-safety" : "",
        dependencyEvidence.length ? "dependency-evidence" : "",
      ]);

  const tags = rangeFamilyPage
    ? unique([...classificationPath, ...subClassifications, "review-required", "range-family-page"])
    : unique([
        ...(Array.isArray(item?.tags) ? item.tags : []),
        ...(Array.isArray(item?.featureTags) ? item.featureTags : []),
        ...(Array.isArray(item?.applicationTags) ? item.applicationTags : []),
        ...classificationPath,
        ...subClassifications,
        ...profileFeatureLabels,
      ]);

  const provisionalProduct = {
    id: sku || `generated-${index + 1}`,
    brand,
    vendorType,
    sku,
    name,
    title: name,
    description,
    summary,
    category,
    family: cleanText(item?.family) || category,
    technologies,
    connectors,
    features,
    applications,
    tags,
    productRole: asString(item?.productRole),
    catalogVisibility: asString(item?.catalogVisibility),
    productClassification,
    subClassifications,
    showWhenRequestedBy: asArray(item?.showWhenRequestedBy),
  };

  const granularity = classifyProductGranularity(provisionalProduct);

  // Range/family pages are forced to review-required regardless of what the
  // source record's productRole/catalogVisibility claimed.
  if (rangeFamilyPage) {
    granularity.commercialRole = "review-required";
    granularity.finderVisibility = "default";
    granularity.bomRole = "request-only";
    granularity.dependencyType = "review-required";
    granularity.showWhenRequestedBy = [];
  }

  const searchTerms = unique([
    brand,
    vendorType,
    sku,
    name,
    category,
    summary,
    granularity.commercialRole,
    granularity.finderVisibility,
    granularity.bomRole,
    granularity.dependencyType,
    granularity.primarySystemFamily,
    ...granularity.showWhenRequestedBy,
    ...technologies,
    ...profileTransports,
    ...connectors,
    ...features,
    ...profileFeatureLabels,
    ...applications,
    ...profileApplications,
    ...salesLanguageTerms,
    ...tags,
  ]).map((value) => value.toLowerCase());

  return {
    id: sku || `generated-${index + 1}`,
    brand,
    vendorType,
    sku,
    name,
    description,
    summary,
    category,
    technologies,
    connectors,
    features,
    applications: unique([...applications, ...profileApplications]),
    tags: unique([
      ...tags,
      granularity.commercialRole,
      granularity.dependencyType,
      granularity.primarySystemFamily,
    ]),
    searchTerms,
    commercialRole: granularity.commercialRole,
    finderVisibility: granularity.finderVisibility,
    bomRole: granularity.bomRole,
    dependencyType: granularity.dependencyType,
    primarySystemFamily: granularity.primarySystemFamily,
    showWhenRequestedBy: granularity.showWhenRequestedBy,
    productRole: rangeFamilyPage ? "review-required" : asString(item?.productRole),
    catalogVisibility: rangeFamilyPage ? "default" : asString(item?.catalogVisibility),
    lifecycleStatus: rangeFamilyPage && !(item?.doNotSpec === true && item?.lifecycleStatus === "do-not-spec") ? "review" : asString(item?.lifecycleStatus || item?.lifecycle || item?.productLifecycle),
    doNotSpec: item?.doNotSpec === true,
    dataMaintenance: rangeFamilyPage ? rangeFamilyDataMaintenance(item?.dataMaintenance) : item?.dataMaintenance,
    technologyType: asString(item?.technologyType),
    hardwareType: asString(item?.hardwareType),
    productClassification,
    technicalEvidence: buildProductCapabilityEvidence({ technicalProfile, productClassification }),
    ...(dependencyEvidence.length ? { dependencyEvidence } : {}),
    ...(comparisonEvidence.length ? { comparisonEvidence } : {}),
    classificationPath,
    subClassifications,
    ...routedIoFields,
    technicalProfile,
    sourceCatalog,
    salesLanguage,
    source: path.relative(projectRoot, sourceFile).replace(/\\/g, "/"),
  };
}

function dedupeProducts(products) {
  const seen = new Map();
  const results = [];

  for (const product of products) {
    const skuKey = product.sku?.toLowerCase() || "";
    const key = skuKey || [
      product.name?.toLowerCase() || "",
      product.source?.toLowerCase() || "",
    ].join("::");

    if (seen.has(key)) {
      const existing = seen.get(key);
      existing.tags = unique([...(existing.tags || []), ...(product.tags || [])]);
      existing.searchTerms = unique([...(existing.searchTerms || []), ...(product.searchTerms || [])]);
      existing.features = unique([...(existing.features || []), ...(product.features || [])]);
      existing.connectors = unique([...(existing.connectors || []), ...(product.connectors || [])]);
      existing.applications = unique([...(existing.applications || []), ...(product.applications || [])]);
      continue;
    }

    seen.set(key, product);
    results.push(product);
  }

  return results;
}

function buildRoleSummary(products) {
  const summary = {};

  for (const product of products) {
    const role = product.commercialRole || "unknown";
    const visibility = product.finderVisibility || "unknown";
    const key = `${role} / ${visibility}`;
    summary[key] = (summary[key] || 0) + 1;
  }

  return summary;
}

function buildIndex(products, discoveredSources) {
  const bySku = {};
  const byName = {};

  for (const product of products) {
    if (product.sku) bySku[product.sku] = product.id;
    if (product.name) byName[product.name] = product.id;
  }

  return {
    meta: {
      generatedAt,
      sourceFiles: discoveredSources.map((filePath) =>
        path.relative(projectRoot, filePath).replace(/\\/g, "/")
      ),
      count: products.length,
      generator: "tools/generate-product-intelligence-index.mjs",
      roleSummary: buildRoleSummary(products),
    },
    products,
    lookup: {
      bySku,
      byName,
    },
  };
}

function buildSplitIndexes(index) {
  const details = {};
  const normalizedSkuCounts = new Map();
  for (const product of index.products) {
    const normalized = String(product.sku || product.id).toUpperCase().replace(/[^A-Z0-9]+/g, "");
    normalizedSkuCounts.set(normalized, (normalizedSkuCounts.get(normalized) ?? 0) + 1);
  }
  const products = index.products.map((product) => {
    const summary = {};
    const detail = {};
    for (const [key, value] of Object.entries(product)) {
      (deferredDetailFields.has(key) ? detail : summary)[key] = deferredDetailFields.has(key) ? cleanDeferredValue(value) : value;
    }
    const presentSections = [...deferredDetailFields].filter((field) => detail[field] !== undefined);
    detail._quality = {
      completenessPercent: Math.round((presentSections.length / deferredDetailFields.size) * 100),
      presentSections,
      missingSections: [...deferredDetailFields].filter((field) => !presentSections.includes(field)),
    };
    const sku = String(product.sku || product.id).trim().toUpperCase();
    const normalized = sku.replace(/[^A-Z0-9]+/g, "");
    const key = normalizedSkuCounts.get(normalized) > 1
      ? `${normalized}__${sku.replace(/[^A-Z0-9]+/g, "_")}`
      : normalized;
    details[key] = key.includes("__") ? { ...detail, __manifestSku: sku } : detail;
    return summary;
  });
  return { summary: { ...index, products }, details };
}

function cleanDeferredValue(value) {
  if (typeof value === "string") return value.trim() || undefined;
  if (Array.isArray(value)) {
    const cleaned = value.map(cleanDeferredValue).filter((item) => item !== undefined);
    if (cleaned.every((item) => typeof item !== "object")) {
      return [...new Map(cleaned.map((item) => [String(item).toLowerCase(), item])).values()];
    }
    return cleaned.length ? cleaned : undefined;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .map(([key, child]) => [key, cleanDeferredValue(child)])
      .filter(([, child]) => child !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value ?? undefined;
}

async function writeFileEnsured(filePath, content) {
  const fsp = await import("node:fs/promises");
  const pathModule = await import("node:path");

  await fsp.mkdir(pathModule.dirname(filePath), { recursive: true });

  const lockErrorCodes = new Set(["EBUSY", "EPERM", "EACCES", "UNKNOWN"]);
  const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

  let existingContent = null;

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      existingContent = await fsp.readFile(filePath, "utf8");
      break;
    } catch (error) {
      if (error && error.code === "ENOENT") {
        break;
      }

      if (!error || !lockErrorCodes.has(error.code) || attempt === 5) {
        existingContent = null;
        break;
      }

      await wait(200 * attempt);
    }
  }

  if (existingContent === content) {
    console.log(`[product-intelligence-index] Unchanged ${filePath}`);
    return;
  }

  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;

  await fsp.writeFile(tempPath, content, "utf8");

  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      await fsp.rename(tempPath, filePath);
      return;
    } catch (error) {
      const isLockError = error && lockErrorCodes.has(error.code);

      if (!isLockError || attempt === 10) {
        try {
          await fsp.rm(tempPath, { force: true });
        } catch {
          // best-effort cleanup only
        }

        throw error;
      }

      await wait(250 * attempt);
    }
  }
}

function toTsModule(indexObject) {
  const serialized = JSON.stringify(indexObject, null, 2);
  return `export const productIntelligenceIndex = ${serialized} as const;\n\nexport default productIntelligenceIndex;\n`;
}

async function main() {
  classificationCorrections = await loadClassificationCorrections();
  console.log(`[product-intelligence-index] Classification corrections loaded: ${classificationCorrections.size}`);
  const discoveredSources = [];
  const normalizedProducts = [];
  const sourceCandidates = await resolveSourceCandidates();

  for (const relativePath of sourceCandidates) {
    const absolutePath = path.join(projectRoot, relativePath);

    if (!(await pathExists(absolutePath))) continue;

    try {
      const parsed = await readJsonFile(absolutePath);
      const items = ensureArrayPayload(parsed);

      if (items.length === 0) continue;

      discoveredSources.push(absolutePath);

      items.forEach((item, index) => {
        normalizedProducts.push(normalizeProduct(item, index, absolutePath));
      });
    } catch (error) {
      console.warn(`[product-intelligence-index] Skipping ${relativePath}: ${error.message}`);
    }
  }

  const products = dedupeProducts(normalizedProducts);
  const index = buildIndex(products, discoveredSources);
  const splitIndexes = buildSplitIndexes(index);

  for (const target of outputTargets) {
    const absoluteOutputPath = path.join(projectRoot, target.path);

    if (target.type === "json") {
      // Minified: this file is fetched by the browser (see
      // src/wingman2/lib/productIntelligenceIndexCache.ts) and nobody reads
      // it by eye - pretty-printing it was costing ~7MB (25%) of transfer
      // and parse weight for no benefit.
      await writeFileEnsured(absoluteOutputPath, `${JSON.stringify(index)}\n`);
    }

    if (target.type !== "json") {
      await writeFileEnsured(absoluteOutputPath, toTsModule(index));
    }

    console.log(`[product-intelligence-index] Wrote ${target.path}`);
  }

  await writeFileEnsured(path.join(projectRoot, "public/product-intelligence-summary.json"), `${JSON.stringify(splitIndexes.summary)}\n`);
  const detailDirectory = path.join(projectRoot, "public/product-intelligence-details");
  await fs.mkdir(detailDirectory, { recursive: true });
  const detailManifest = {};
  for (const [key, detail] of Object.entries(splitIndexes.details)) {
    if (!key || detail._quality.presentSections.length === 0) throw new Error(`Invalid deferred detail record: ${key || "missing key"}`);
    const fileName = `${key.toLowerCase()}.json`;
    const manifestSku = detail.__manifestSku;
    const { __manifestSku: _manifestSku, ...detailPayload } = detail;
    if (manifestSku) detailPayload.sku = manifestSku;
    const content = `${JSON.stringify(detailPayload)}\n`;
    const entry = { path: `/product-intelligence-details/${fileName}`, bytes: Buffer.byteLength(content) };
    if (manifestSku) entry.sku = manifestSku;
    detailManifest[key] = entry;
    await writeFileEnsured(path.join(detailDirectory, fileName), content);
  }
  const expectedFiles = new Set(Object.values(detailManifest).map((entry) => path.basename(entry.path)));
  for (const fileName of await fs.readdir(detailDirectory)) {
    if (fileName.endsWith(".json") && !expectedFiles.has(fileName)) await fs.unlink(path.join(detailDirectory, fileName));
  }
  await writeFileEnsured(path.join(projectRoot, "public/product-intelligence-details.json"), `${JSON.stringify({ meta: { generatedAt, count: Object.keys(detailManifest).length }, products: detailManifest })}\n`);

  if (products.length === 0) {
    console.log(
      "[product-intelligence-index] No source product JSON files were found. Generated an empty index so the build can continue."
    );
  }

  if (products.length > 0) {
    console.log(
      `[product-intelligence-index] Indexed ${products.length} product entries from ${discoveredSources.length} source file(s).`
    );
    console.log("[product-intelligence-index] Role summary:");
    console.log(JSON.stringify(index.meta.roleSummary, null, 2));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((error) => {
    console.error("[product-intelligence-index] Generation failed.");
    console.error(error);
    process.exit(1);
  });
}
