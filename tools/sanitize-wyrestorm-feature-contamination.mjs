import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const targets = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      "data-sources/wyrestorm/enrichment.json",
      "data/wingman-canonical-product-store.json",
      "public/product-intelligence-summary.json",
    ];

const suspectFeatures = [
  { label: "NDI", evidence: /\bNDI(?:\|HX\d?)?\b/i },
  { label: "USB-C power delivery", evidence: /\b(?:USB-C\s+)?power delivery\b|\bUSB-C\s+charging\b|\bPD\s*\d{2,3}\s*W\b/i },
  { label: "DSP audio processing", evidence: /\bDSP\b|\bdigital signal process(?:or|ing)\b/i },
  { label: "Seamless Switching", evidence: /\bseamless\s+(?:matrix\s+)?switch(?:ing|er)\b|\bfast switching\b/i },
];

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function sourceEvidence(record) {
  const profile = record?.technicalProfile ?? {};
  const governed = profile.governedSpecification ?? {};
  return [
    record.sku,
    record.name,
    record.title,
    record.description,
    record.summary,
    ...(profile.evidence?.technicalLines ?? []),
    ...(profile.evidence?.featureLines ?? []),
    ...(governed.transport ?? []),
    ...(governed.video ?? []),
    ...(governed.audio ?? []),
    ...(governed.usb ?? []),
    ...(governed.network ?? []),
    ...(governed.control ?? []),
  ].map(text).filter(Boolean).join("\n");
}

function removeUnsupportedLabels(value, unsupported) {
  if (!Array.isArray(value)) return value;
  return value.filter((item) => {
    const label = typeof item === "string" ? item : text(item?.label);
    return ![...unsupported].some((feature) =>
      label.toLowerCase() === feature.label.toLowerCase() || feature.evidence.test(label),
    );
  });
}

// The manufacturer's EX-100-USB3 page metadata mentions HDMI, but its model-specific
// I/O table documents a USB-only kit. Keep the false source claim out of search
// text and derived profile fields during every catalogue build.
function correctUsbExtenderRecord(record) {
  if (record.sku !== "EX-100-USB3") return;
  const description = "USB 3.2 Gen 1 extender kit for remote USB peripherals. Up to 5 Gb/s and 100 m over shielded Cat6A or Cat7 (F/FTP or U/FTP).";
  for (const key of ["description", "summary"]) if (record[key]) record[key] = description;
  const unsupported = /\b(?:hdmi|4k|video|audio|seamless switching)\b/i;
  const profile = record.technicalProfile;
  const scrub = owner => {
    for (const key of ["features", "technologies", "featureTags", "tags", "capabilities", "searchTerms", "transports", "signalDomains", "processing"]) {
      if (Array.isArray(owner?.[key])) owner[key] = owner[key].filter(item => !unsupported.test(typeof item === "string" ? item : item?.label));
    }
  };
  scrub(record);
  scrub(profile);
  if (profile) {
    profile.video = { present: false };
    profile.audio = { present: false };
    if (profile.io) {
      profile.io.ports = (profile.io.ports ?? []).filter(port => port.category !== "video" && port.category !== "audio");
      profile.io.video = [];
      profile.io.audio = [];
    }
    delete profile.featureGroups?.Video;
    delete profile.featureGroups?.Audio;
  }
}

// EXF-300-H2 is a 300 m OM3 multimode fiber HDMI extender set with no USB
// path and no HDBaseT. Page metadata and generic taxonomy generation had
// attached HDBaseT and USB 3.x labels to the source record; keep those false
// claims out of every catalogue build and verify the fiber record stays clean.
const FIBER_EXTENDER_PHRASES = [
  [
    "Check the practical signal path around HDBaseT, Fiber, HDMI, USB 3.x before finalising the design.",
    "Check the practical signal path around OM3 multimode fiber and HDMI before finalising the design.",
  ],
  [
    "Long-distance video, USB, control and network transport",
    "Long-distance video, audio and control transport",
  ],
  [
    "Use this when the source, display, USB device or control point is too far away for a simple local cable.",
    "Use this when the source, display or control point is too far away for a simple local cable.",
  ],
  ["Start with distance and what has to travel: video only, video plus USB, audio, control or network.", "Start with distance and what has to travel: video, audio and control."],
  [
    "If USB is included, it can support cameras, touch displays, keyboards, mice or conferencing peripherals.",
    "The fiber link carries HDMI video, embedded audio and bidirectional IR or RS-232 control.",
  ],
  ["How far is the source from the display or USB device?", "How far is the source from the display?"],
  [
    "Use this view when the installer needs to prove the point-to-point route, cable distance, signal direction, power method and USB behaviour if USB is involved.",
    "Use this view when the installer needs to prove the point-to-point route, fiber type, cable distance, signal direction and power method.",
  ],
  [
    "Check USB class, power method, control path and firmware notes before treating the product as a like-for-like substitute.",
    "Check fiber type, power method, control path and cable distance before treating the product as a like-for-like substitute.",
  ],
  [
    "Which products, receivers, USB devices, controllers or network switches must be present for this to work?",
    "Which products, transmitters, receivers or controllers must be present for this to work?",
  ],
  [
    "Call out install risk early when the product depends on USB bandwidth, network design, endpoint pairing or control integration.",
    "Call out install risk early when the product depends on fiber type, endpoint pairing or control integration.",
  ],
  [
    "Do not imply it is plug-and-play where cable distance, USB class, endpoint compatibility, network design or control programming still needs validation.",
    "Do not imply it is plug-and-play where fiber type, cable distance, endpoint compatibility or control programming still needs validation.",
  ],
  [
    "Is this requirement driven by user experience, source/display routing, distance, USB, collaboration, network distribution, processing or control?",
    "Is this requirement driven by user experience, source/display routing, distance, collaboration, processing or control?",
  ],
];

function rewriteFiberExtenderString(value) {
  if (typeof value !== "string") return value;
  if (/^(?:USB(?:[\s._-]?3(?:\.x|\.\d+)?|-?30)?|USB workflow)$/i.test(value.trim())) return "";
  let next = value;
  for (const [from, to] of FIBER_EXTENDER_PHRASES) next = next.split(from).join(to);
  if (!/hdbaset|hdbt|\busb\b/i.test(next)) return next;
  next = next
    .replace(/\bHDBaseT\b/gi, "Fiber")
    .replace(/\bHDBT\b/gi, "Fiber")
    .replace(/\bUSB\s*3(?:\.x|\.\d+)?\b/gi, "")
    .replace(/\bUSB\b/gi, "");
  return next.replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
}

function rewriteFiberExtenderStringsInPlace(value) {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (typeof value[index] === "string") value[index] = rewriteFiberExtenderString(value[index]);
      else rewriteFiberExtenderStringsInPlace(value[index]);
    }
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === "string") value[key] = rewriteFiberExtenderString(child);
    else rewriteFiberExtenderStringsInPlace(child);
  }
}

function cleanFiberStringArray(value) {
  if (!Array.isArray(value)) return;
  const filtered = value.filter((item) => {
    if (typeof item !== "string") return true;
    const trimmed = item.trim();
    return trimmed.length > 0 && !/^-\d+$/.test(trimmed) && !/^(?:av over ip|compatibility)$/i.test(trimmed) && !/\b(?:hdbaset|hdbt|usb)\b/i.test(item);
  });
  value.splice(0, value.length, ...Array.from(new Set(filtered)));
}

function correctFiberExtenderRecord(record) {
  if (String(record?.sku ?? "").toUpperCase() !== "EXF-300-H2") return [];
  const before = JSON.stringify(record).replace(/"usb"\s*:/gi, '":');
  const removed = [];
  if (/hdbaset|hdbt/i.test(before)) removed.push("HDBaseT");
  if (/\busb\b/i.test(before)) removed.push("USB 3.x");

  for (const key of ["family", "technologyType", "hardwareType"]) {
    if (typeof record[key] === "string") record[key] = "Extender / Fiber";
  }

  const profile = record.technicalProfile;
  if (profile && typeof profile === "object" && Array.isArray(profile.features)) {
    let hasFiberFeature = false;
    const features = [];
    for (const feature of profile.features) {
      const featureId = text(feature?.id).trim();
      const featureLabel = text(feature?.label).trim();
      const blob = [featureId, featureLabel, text(feature?.group), text(feature?.evidence)].join(" ").trim();
      if (!blob || /^-\d+$/.test(featureId) || /^-\d+$/.test(featureLabel)) continue;
      if (/^(?:fiber|fibre)$/i.test(featureId) || /^(?:fiber|fibre)$/i.test(featureLabel)) {
        const evidence = text(feature?.evidence);
        features.push({
          ...feature,
          id: "fiber",
          label: "Fiber",
          group: "Video",
          evidence: !evidence || /^(?:fiber|fibre|hdbaset|hdbt)$/i.test(evidence) ? "1x OM3: SFP+ Fiber LC Connection" : evidence,
          confidence: 0.94,
        });
        hasFiberFeature = true;
        continue;
      }
      if (/hdbaset|hdbt/i.test(blob)) {
        features.push({
          ...feature,
          id: "fiber",
          label: "Fiber",
          group: "Video",
          evidence: "1x OM3: SFP+ Fiber LC Connection",
          confidence: 0.94,
        });
        hasFiberFeature = true;
        continue;
      }
      if (/\busb\b/i.test(blob)) continue;
      features.push(feature);
      if (/fiber|fibre|sfp/i.test(featureLabel || featureId)) hasFiberFeature = true;
    }
    if (!hasFiberFeature) {
      features.push({
        id: "fiber",
        label: "Fiber",
        group: "Video",
        evidence: "1x OM3: SFP+ Fiber LC Connection",
        confidence: 0.94,
      });
    }
    profile.features = features;
  }

  rewriteFiberExtenderStringsInPlace(record);

  if (profile && typeof profile === "object") {
    profile.transports = ["Fiber", "HDMI"];
    profile.signalDomains = (Array.isArray(profile.signalDomains) ? profile.signalDomains : [])
      .filter((domain) => !/^(?:usb|network)$/i.test(String(domain).trim()) && !/hdbaset|hdbt/i.test(String(domain)));
    profile.usb = {
      present: false,
      versions: [],
      connectors: [],
      roles: [],
      bandwidth: [],
      powerDelivery: false,
    };
    if (profile.network && typeof profile.network === "object") {
      profile.network.powerOverNetwork = [];
    }
    if (profile.featureGroups && typeof profile.featureGroups === "object") {
      for (const group of Object.keys(profile.featureGroups)) {
        if (/\busb\b/i.test(group)) {
          delete profile.featureGroups[group];
          continue;
        }
        cleanFiberStringArray(profile.featureGroups[group]);
        if (!profile.featureGroups[group].length) delete profile.featureGroups[group];
      }
      if (!Array.isArray(profile.featureGroups.Video) || !profile.featureGroups.Video.some((item) => /fiber|fibre/i.test(String(item)))) {
        profile.featureGroups.Video = ["Fiber", ...(profile.featureGroups.Video ?? [])];
      }
    }
    for (const key of ["signalDomains", "transports", "features", "processing"]) cleanFiberStringArray(profile[key]);
    for (const key of ["applications"]) cleanFiberStringArray(profile[key]);
  }

  for (const key of ["features", "featureTags", "tags", "capabilities", "searchTerms", "technologies", "applications", "connectors", "subClassifications"]) {
    cleanFiberStringArray(record[key]);
  }
  if (Array.isArray(record.brochureEvidence)) {
    for (const entry of record.brochureEvidence) {
      if (entry && typeof entry === "object") cleanFiberStringArray(entry.contexts);
    }
  }
  if (record.productClassification && typeof record.productClassification === "object") {
    const classification = record.productClassification;
    classification.category = "Fiber extender";
    classification.applicationRole = "Long-distance video, audio and control transport";
    classification.transportClass = ["Fiber"];
    classification.signalDomains = (Array.isArray(classification.signalDomains) ? classification.signalDomains : ["Video", "Control"])
      .filter((domain) => !/^(?:usb|network)$/i.test(String(domain).trim()) && !/hdbaset|hdbt/i.test(String(domain)));
    classification.classificationPath = [
      classification.primaryCategory || "Extension",
      "Fiber extender",
      classification.subCategory || "Receiver",
      classification.productType || "Signal extension endpoint",
    ];
    if (Array.isArray(record.classificationPath)) record.classificationPath = [...classification.classificationPath];
    if (Array.isArray(record.subClassifications)) {
      cleanFiberStringArray(record.subClassifications);
      classification.subClassifications = [...record.subClassifications];
    }
    cleanFiberStringArray(classification.transportClass);
    cleanFiberStringArray(classification.signalDomains);
    cleanFiberStringArray(classification.subClassifications);
  }
  if (record.sourceCatalog && typeof record.sourceCatalog === "object") {
    if (typeof record.sourceCatalog.usb === "string") record.sourceCatalog.usb = "";
    if (typeof record.sourceCatalog.networkRequirement === "string") {
      record.sourceCatalog.networkRequirement = record.sourceCatalog.networkRequirement
        .replace(/;\s*PoH\b/gi, "")
        .trim();
    }
  }

  const residual = JSON.stringify(record).replace(/"usb"\s*:/gi, '":').match(/hdbaset|hdbt|\busb\b/gi);
  if (residual?.length) {
    throw new Error(`[feature-integrity] EXF-300-H2 still carries false fiber facts: ${[...new Set(residual)].join(", ")}`);
  }
  return removed;
}

function sanitizeRecord(record) {
  const fiberRemoved = correctFiberExtenderRecord(record);
  correctUsbExtenderRecord(record);
  const evidence = sourceEvidence(record);
  const unsupported = new Set(suspectFeatures.filter((feature) => !feature.evidence.test(evidence)));
  if (!unsupported.size) return fiberRemoved;

  const removed = [];
  const clean = (owner, key) => {
    if (!owner || !Array.isArray(owner[key])) return;
    const before = owner[key];
    owner[key] = removeUnsupportedLabels(before, unsupported);
    for (const item of before) {
      const label = typeof item === "string" ? item : text(item?.label);
      if ([...unsupported].some((feature) =>
        label.toLowerCase() === feature.label.toLowerCase() || feature.evidence.test(label),
      )) removed.push(label);
    }
  };

  for (const key of ["technologies", "features", "featureTags", "tags", "capabilities", "searchTerms"]) clean(record, key);
  const profile = record.technicalProfile;
  if (profile) {
    for (const key of ["transports", "features", "processing"]) clean(profile, key);
    for (const values of Object.values(profile.featureGroups ?? {})) {
      if (!Array.isArray(values)) continue;
      const filtered = removeUnsupportedLabels(values, unsupported);
      values.splice(0, values.length, ...filtered);
    }
    clean(profile.network, "protocols");
    clean(profile.audio, "processing");
  }

  return [...new Set([...fiberRemoved, ...removed])];
}

for (const relative of targets) {
  const file = path.resolve(root, relative);
  const payload = JSON.parse(await fs.readFile(file, "utf8"));
  const records = Array.isArray(payload) ? payload : payload.products;
  if (!Array.isArray(records)) throw new Error(`${relative} does not contain a product array`);

  const changes = [];
  for (const record of records) {
    const removed = sanitizeRecord(record);
    if (removed.length) changes.push({ sku: record.sku, removed });
  }

  await fs.writeFile(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`[feature-integrity] ${relative}: cleaned ${changes.length} records`);
  for (const change of changes) console.log(`  ${change.sku}: ${change.removed.join(", ")}`);
}
