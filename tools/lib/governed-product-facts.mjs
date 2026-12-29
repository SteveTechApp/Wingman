/**
 * Shared governed product-fact extraction and projection.
 *
 * The governed technical profile is the source of truth for switch numeric and
 * feature facts (PoE support, PoE budget, port counts, SFP+ count, network
 * speed, PSU wattage and PoE standard). These helpers extract those facts from
 * a profile, extract explicit claims from a product surface, and project the
 * governed facts into enrichment/canonical records so every surface speaks the
 * same numbers.
 */
import { classifyTermClaims } from "./product-fact-terms.mjs";

export const POE_TERMS = Object.freeze(["poe", "poh", "poc", "power over ethernet", "power over hdbaset"]);
export const POE_MENTION = /\b(?:poe\+?|poh\+?|poc)\b|power over (?:ethernet|hdbaset)/i;

const PROJECTABLE_SPEC_KEYS = [
  "poe",
  "poh",
  "poc",
  "poePortCount",
  "nonPoePortCount",
  "sfpPlusPortCount",
  "poeBudgetWatts",
  "networkPorts",
  "networkSpeed",
  "networkSpeedGbps",
  "poeStandard",
  "psuWatts",
  "powerSupply",
];

const POE_BUDGET_PATTERNS = [
  String.raw`(?<![\w.])(\d{2,4})\s*w\s+(?:total\s+)?(?:poe\+?\s+)?budget\b`,
  String.raw`(?<![\w.])(\d{2,4})\s*w\s+total\s+poe\+?\s+(?:power|budget)\b`,
  String.raw`\bpoe\+?\s+(?:power\s+)?budget\s*(?:of|is|:|=)?\s*(\d{2,4})\s*w\b`,
  String.raw`\btotal\s+poe\+?\s+(?:power|budget)\s*(?:of|is|:|=)?\s*(\d{2,4})\s*w\b`,
  String.raw`\bpoe\+\s*(\d{2,4})\s*w\b(?!\s*(?:(?:per|each|/)\s*port|ports?)\b)`,
  String.raw`\bpoe\+?\s+power\s+up\s+to\s+(?:the\s+)?(\d{2,4})\s*w\b`,
  String.raw`\b(\d{2,4})\s*w\s+poe\+?\s+(?:power|budget)\b`,
];

const PSU_PATTERNS = [
  String.raw`\b(?:included\s+|internal\s+)?(\d{2,4})\s*w\s+(?:included\s+|internal\s+)?(?:psu|power\s+supply)\b`,
  String.raw`\b(?:included\s+|internal\s+)?(?:psu|power\s+supply)\s*(?:of|is|:|=)?\s*(\d{2,4})\s*w\b`,
];

const POE_COUNT_PATTERN = /\b(\d{1,3})(?:\s*[x×]\s*|\s+)(?:(\d[^,;:\n]{0,44}?)\s*)?PoE\+?\b/gi;
const POE_COUNT_QUALIFIER_PATTERN = /\b(\d{1,3})(?:\s*[x×]\s*|\s+)(?:(?:total|copper|access|front|rear|managed|network|ethernet|gigabit|ports?|rj45)\s+){1,3}PoE\+?\b/gi;
const NON_POE_COUNT_PATTERN = /\b(\d{1,3})(?:\s*[x×]\s*|\s+)(?:(\d[^,;:\n]{0,35}?)\s*)?non[-\s]?PoE\b/gi;
const NON_POE_COUNT_QUALIFIER_PATTERN = /\b(\d{1,3})(?:\s*[x×]\s*|\s+)(?:(?:total|copper|access|front|rear|managed|network|ethernet|gigabit|ports?|rj45)\s+){1,3}non[-\s]?PoE\b/gi;
const SFP_PLUS_COUNT_PATTERN = /\b(\d{1,2})(?:\s*[x×]\s*|\s+)SFP\s*\+/gi;
const NETWORK_PORT_PATTERN = /\b(\d{1,3})(?:\s*-\s*|\s+)ports?\b/gi;
const POE_STANDARD_PATTERN = /\b802\.3(af|at|bt)\b/gi;
const NETWORK_SPEED_PATTERNS = [
  /\b(1|10)\s*G(?:bE)?\b(?:\s+[a-z0-9+\-/]+){0,4}\s+switch\b/gi,
  /\b(1|10)\s*GbE\s+(?:copper|network|AV[- ]over[- ]IP|AV over IP)\b/gi,
  /\b(1|10)\s*G\s+AV[- ]over[- ]IP\b/gi,
];
const ZERO_SFP_PLUS_PATTERN = /\b(?:no\s+(?:dedicated\s+)?|without\s+(?:any\s+)?)SFP\s*\+/i;
const ZERO_SFP_PLUS_SUFFIX_PATTERN = /\bSFP\s*\+[^.;\n]{0,30}\b(?:not present|none|unavailable)\b/i;

function record(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function text(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function list(value) {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : text(value) ? [text(value)] : [];
}

function uniqueStrings(values) {
  const seen = new Set();
  const output = [];
  for (const value of values) {
    const item = text(value);
    if (!item || seen.has(item)) continue;
    seen.add(item);
    output.push(item);
  }
  return output;
}

function uniqueNumbers(values) {
  return Array.from(
    new Set(
      values
        .map((value) => Number(value))
        .filter((value) => Number.isInteger(value) && value > 0),
    ),
  ).sort((left, right) => left - right);
}

function numericOrNull(...values) {
  for (const value of values) {
    if (value === null || value === undefined || value === "") continue;
    const number = Number(value);
    if (Number.isFinite(number) && number >= 0) return number;
  }
  return null;
}

export function claimsPoe(value) {
  return classifyTermClaims(text(value), POE_TERMS, { relatedTerms: POE_TERMS }) === "positive";
}

export function poeClaimState(value) {
  return classifyTermClaims(text(value), POE_TERMS, { relatedTerms: POE_TERMS });
}

export function normaliseNetworkSpeed(value) {
  const valueText = text(value);
  if (!valueText) return null;
  const gbe = /\b(1|10)\s*GbE\b/i.exec(valueText);
  if (gbe) return `${gbe[1]}GbE`;
  const short = /(?:^|[^0-9A-Za-z])(1|10)\s*G(?:bps)?\b/i.exec(valueText);
  if (short) return `${short[1]}GbE`;
  return null;
}

export function extractPoeBudgetClaims(value) {
  const haystack = text(value);
  if (!haystack) return [];
  const found = [];
  for (const source of POE_BUDGET_PATTERNS) {
    const pattern = new RegExp(source, "gi");
    let match;
    while ((match = pattern.exec(haystack))) found.push(match[1]);
  }
  return uniqueNumbers(found);
}

export function extractPsuWatts(value) {
  const haystack = text(value);
  if (!haystack) return [];
  const found = [];
  for (const source of PSU_PATTERNS) {
    const pattern = new RegExp(source, "gi");
    let match;
    while ((match = pattern.exec(haystack))) found.push(match[1]);
  }
  return uniqueNumbers(found);
}

export function extractPoePortCounts(value) {
  const haystack = text(value);
  if (!haystack) return [];
  const found = [];
  const pattern = new RegExp(POE_COUNT_PATTERN.source, "gi");
  let match;
  while ((match = pattern.exec(haystack))) {
    const middle = text(match[2] ?? "");
    if (/\b(?:non|no|without|budget|total)\b/i.test(middle)) continue;
    if (/\b(?:up to|at least|more than|over)\b/i.test(middle)) continue;
    if (/\.\s/.test(middle)) continue;
    found.push(match[1]);
  }
  const qualifierPattern = new RegExp(POE_COUNT_QUALIFIER_PATTERN.source, "gi");
  while ((match = qualifierPattern.exec(haystack))) found.push(match[1]);
  return uniqueNumbers(found);
}

export function extractNonPoePortCounts(value) {
  const haystack = text(value);
  if (!haystack) return [];
  const found = [];
  const pattern = new RegExp(NON_POE_COUNT_PATTERN.source, "gi");
  let match;
  while ((match = pattern.exec(haystack))) {
    const middle = text(match[2] ?? "");
    if (/\b(?:budget|total|up to|at least)\b/i.test(middle)) continue;
    if (/\.\s/.test(middle)) continue;
    found.push(match[1]);
  }
  const qualifierPattern = new RegExp(NON_POE_COUNT_QUALIFIER_PATTERN.source, "gi");
  while ((match = qualifierPattern.exec(haystack))) found.push(match[1]);
  return uniqueNumbers(found);
}

export function extractSfpPlusPortCounts(value) {
  const haystack = text(value);
  if (!haystack) return [];
  const found = [];
  const pattern = new RegExp(SFP_PLUS_COUNT_PATTERN.source, "gi");
  let match;
  while ((match = pattern.exec(haystack))) found.push(match[1]);
  return uniqueNumbers(found);
}

export function hasZeroSfpPlusClaim(value) {
  const haystack = text(value);
  return ZERO_SFP_PLUS_PATTERN.test(haystack) || ZERO_SFP_PLUS_SUFFIX_PATTERN.test(haystack);
}

export function extractNetworkPortClaims(value) {
  const haystack = text(value);
  if (!haystack) return [];
  const found = [];
  const pattern = new RegExp(NETWORK_PORT_PATTERN.source, "gi");
  let match;
  while ((match = pattern.exec(haystack))) found.push(match[1]);
  return uniqueNumbers(found);
}

export function extractPoeStandards(value) {
  const haystack = text(value);
  if (!haystack) return [];
  const found = [];
  const pattern = new RegExp(POE_STANDARD_PATTERN.source, "gi");
  let match;
  while ((match = pattern.exec(haystack))) found.push(`802.3${match[1].toLowerCase()}`);
  return uniqueStrings(found);
}

export function extractNetworkSpeedClaims(value) {
  const haystack = text(value);
  if (!haystack) return [];
  const found = [];
  for (const source of NETWORK_SPEED_PATTERNS) {
    const pattern = new RegExp(source.source, "gi");
    let match;
    while ((match = pattern.exec(haystack))) found.push(`${match[1]}GbE`);
  }
  return uniqueStrings(found);
}

export function speedSwitchLabelClaim(value) {
  const valueText = text(value);
  if (!valueText) return null;
  const pattern = /\b(1|10)\s*G(?:bE)?\s+(?:network\s+)?switch\b/i;
  const match = pattern.exec(valueText);
  return match ? `${match[1]}GbE` : null;
}

export function speedSwitchTag(speed) {
  return normaliseNetworkSpeed(speed) === "1GbE" ? "1GbE switch" : "10G switch";
}

export function profilePoeState(profile) {
  const specs = record(profile?.specs);
  const features = record(profile?.features);
  const booleans = ["poe", "poh", "poc"].flatMap((key) =>
    [specs[key], features[key]].filter((value) => typeof value === "boolean"),
  );
  const hasTrue = booleans.includes(true);
  const hasFalse = booleans.includes(false);
  const textLines = uniqueStrings([
    ...list(profile?.power),
    ...list(profile?.network),
    ...(Array.isArray(profile?.ports)
      ? profile.ports.flatMap((port) => [port?.connector, port?.detail, port?.evidence, port?.category])
      : []),
  ]);
  const textPositive = textLines.some((line) => claimsPoe(line));
  const textMentions = textLines.some((line) => POE_MENTION.test(line));
  const evidence = [
    ...booleans.map((value) => `profile boolean poe=${value}`),
    ...textLines.filter((line) => POE_MENTION.test(line)).map((line) => `profile text: ${line}`),
  ];

  if (hasTrue) return { state: "positive", evidence };
  if (hasFalse) {
    if (!textPositive) return { state: "negative", evidence };
    const reviewNotes = [...list(profile?.checks), ...list(profile?.warnings)].join(" ");
    return {
      state: POE_MENTION.test(reviewNotes) ? "ambiguous" : "ambiguous-unflagged",
      evidence,
    };
  }
  if (textPositive) return { state: "positive", evidence };
  if (textMentions) return { state: "negative", evidence };
  return { state: "unknown", evidence: [] };
}

export function isSwitchProfile(profile, facts = null) {
  const profileFacts = facts ?? governedFactsFromProfile(profile);
  const identity = `${text(profile?.productType)} ${text(profile?.role)}`;
  if (/\bswitch(?:es)?\b/i.test(identity)) return true;
  return (
    profileFacts.poeBudgetWatts !== null ||
    profileFacts.poePortCount !== null ||
    profileFacts.nonPoePortCount !== null ||
    profileFacts.sfpPlusPortCount !== null
  );
}

export function governedFactsFromProfile(profile) {
  const specs = record(profile?.specs);
  const poeState = profilePoeState(profile).state;
  const portText = (Array.isArray(profile?.ports) ? profile.ports : [])
    .map((port) => [port?.detail, port?.connector].map(text).filter(Boolean).join(" "))
    .join(" ");
  const profileText = uniqueStrings([...list(profile?.transport), ...list(profile?.network), ...list(profile?.power), portText]).join(" ");
  const rawSpeed = specs.networkSpeed ?? specs.networkSpeedGbps;
  const networkSpeed = normaliseNetworkSpeed(
    typeof rawSpeed === "number" ? `${rawSpeed}GbE` : rawSpeed,
  );
  const sfpPlusPortCount = numericOrNull(specs.sfpPlusPortCount, specs.sfpPlusPorts);
  const standardValues = list(specs.poeStandard).flatMap((value) => extractPoeStandards(value));
  const uplinkSpeed = /\b10G\s+uplink\b/i.test(profileText) || /\b1G\/10G\s+SFP\+/i.test(portText)
    ? "10GbE"
    : null;
  return {
    sku: text(profile?.sku),
    poeState,
    poe: poeState === "positive" ? true : poeState === "negative" ? false : null,
    poeBudgetWatts: numericOrNull(specs.poeBudgetWatts, specs.poeBudgetW),
    poePortCount: numericOrNull(specs.poePortCount),
    nonPoePortCount: numericOrNull(specs.nonPoePortCount),
    sfpPlusPortCount,
    networkPorts: numericOrNull(specs.networkPorts),
    networkSpeed,
    uplinkSpeed,
    poeStandard: standardValues.length ? uniqueStrings(standardValues) : list(specs.poeStandard),
    psuWatts: numericOrNull(specs.psuWatts, specs.psuW),
  };
}

export function shouldProjectProfile(profile) {
  if (!profile || typeof profile !== "object") return false;
  const facts = governedFactsFromProfile(profile);
  if (isSwitchProfile(profile, facts)) return true;
  const specs = record(profile.specs);
  return Object.keys(specs).some((key) =>
    ["poeBudgetWatts", "poePortCount", "nonPoePortCount", "sfpPlusPortCount", "psuWatts", "poeStandard"].includes(key),
  );
}

function featureLabel(feature) {
  return text(typeof feature === "string" ? feature : feature?.label ?? feature?.name);
}

function alignTagArray(values, facts, { ensureSpeedTag = true, ensurePoeTag = true } = {}) {
  const state = facts.poeState;
  let output = list(values).filter((value) => {
    if (state === "positive" && poeClaimState(value) === "negative") return false;
    if (state === "negative" && poeClaimState(value) === "positive") return false;
    if (facts.sfpPlusPortCount === 0 && /^(?:SFP|fibre|fiber)(?:\s*\/\s*(?:fibre|fiber))?$/i.test(value)) return false;
    return true;
  });

  output = output.map((value) => {
    const claimedSpeed = speedSwitchLabelClaim(value);
    if (facts.networkSpeed && claimedSpeed && claimedSpeed !== facts.networkSpeed) {
      return speedSwitchTag(facts.networkSpeed);
    }
    if (facts.networkSpeed === "1GbE" && value === "10G") return "1GbE";
    return value;
  });

  if (ensurePoeTag && state === "positive" && !output.some((value) => claimsPoe(value))) {
    output.push("PoE / PoH / PoC");
  }
  if (facts.sfpPlusPortCount > 0 && !output.some((value) => /SFP\s*\/\s*fibre/i.test(value))) {
    output.push("SFP / fibre");
  }
  if (ensureSpeedTag && facts.networkSpeed && !output.some((value) => speedSwitchLabelClaim(value) === facts.networkSpeed)) {
    output.push(speedSwitchTag(facts.networkSpeed));
  }
  return uniqueStrings(output);
}

function alignTransportSpeeds(values, facts) {
  let output = uniqueStrings(values);
  if (!facts.networkSpeed) return output;
  const speedConflict = facts.networkSpeed === "1GbE"
    ? /^(?:10G|10GbE)$/i
    : /^(?:1G|1GbE)$/i;
  if (output.some((value) => speedConflict.test(value))) {
    output = output.map((value) => (speedConflict.test(value) ? facts.networkSpeed : value));
  }
  if (facts.networkSpeed === "1GbE") {
    if (!output.some((value) => /^(?:1G|1GbE)$/i.test(value))) output.push("1GbE");
    if (facts.uplinkSpeed && !output.some((value) => /10G\s+uplink/i.test(value))) output.push("10G uplink");
  }
  return uniqueStrings(output);
}

function alignSignalDomains(values, facts) {
  let output = list(values);
  if (facts.poeState === "positive") {
    if (!output.some((value) => value.toLowerCase() === "power")) output.push("Power");
  } else if (facts.poeState === "negative") {
    output = output.filter((value) => value.toLowerCase() !== "power");
  }
  return uniqueStrings(output);
}

function replaceSpeedClassLabel(value, facts) {
  const valueText = text(value);
  if (!valueText || !facts.networkSpeed) return value;
  const claimed = speedSwitchLabelClaim(valueText);
  if (claimed && claimed !== facts.networkSpeed) return speedSwitchTag(facts.networkSpeed);
  return value;
}

export function projectGovernedFacts(recordValue, profile) {
  if (!recordValue || typeof recordValue !== "object" || Array.isArray(recordValue)) return recordValue;
  if (!shouldProjectProfile(profile)) {
    // Non-projectable profiles (for example a fixed-port extender) still own
    // their port table. Copy it so an approval cannot leave stale ports in
    // generated data behind.
    if (!Array.isArray(profile?.ports) || profile.ports.length === 0) return recordValue;
    const next = JSON.parse(JSON.stringify(recordValue));
    const technicalProfile = record(next.technicalProfile);
    next.technicalProfile = technicalProfile;
    const io = record(technicalProfile.io);
    technicalProfile.io = io;
    io.ports = JSON.parse(JSON.stringify(profile.ports));
    return next;
  }
  const facts = governedFactsFromProfile(profile);
  const next = JSON.parse(JSON.stringify(recordValue));
  const specs = record(profile.specs);

  const projectedSpecs = {};
  for (const key of PROJECTABLE_SPEC_KEYS) {
    if (specs[key] !== undefined) projectedSpecs[key] = specs[key];
  }
  const derivedSpecs = {};
  if (facts.poe !== null) derivedSpecs.poe = facts.poe;
  if (facts.poeBudgetWatts !== null) derivedSpecs.poeBudgetWatts = facts.poeBudgetWatts;
  if (facts.poePortCount !== null) derivedSpecs.poePortCount = facts.poePortCount;
  if (facts.nonPoePortCount !== null) derivedSpecs.nonPoePortCount = facts.nonPoePortCount;
  if (facts.sfpPlusPortCount !== null) derivedSpecs.sfpPlusPortCount = facts.sfpPlusPortCount;
  if (facts.networkPorts !== null) derivedSpecs.networkPorts = facts.networkPorts;
  if (facts.networkSpeed) derivedSpecs.networkSpeed = facts.networkSpeed;
  if (facts.psuWatts !== null) derivedSpecs.psuWatts = facts.psuWatts;
  if (facts.poeStandard.length > 0) {
    derivedSpecs.poeStandard = facts.poeStandard.length === 1 ? facts.poeStandard[0] : facts.poeStandard;
  }
  Object.assign(projectedSpecs, derivedSpecs);
  if (Object.keys(projectedSpecs).length) {
    next.specs = { ...record(next.specs), ...projectedSpecs };
  }

  const tp = record(next.technicalProfile);
  next.technicalProfile = tp;
  if (Object.keys(projectedSpecs).length) {
    tp.specs = { ...record(tp.specs), ...projectedSpecs };
  }

  if (facts.poeState === "positive" || facts.poeState === "negative") {
    const positive = facts.poeState === "positive";
    const power = { ...record(tp.power), poe: positive };
    if (!positive && Array.isArray(power.evidence)) {
      power.evidence = power.evidence.filter((value) => !claimsPoe(value));
    }
    tp.power = power;

    const network = { ...record(tp.network) };
    if (positive) {
      network.present = true;
      network.powerOverNetwork = uniqueStrings([
        ...list(network.powerOverNetwork).filter((value) => poeClaimState(value) !== "negative"),
        "PoE",
      ]);
    } else {
      network.powerOverNetwork = list(network.powerOverNetwork).filter((value) => !claimsPoe(value));
    }
    if (facts.networkSpeed) {
      network.linkSpeeds = facts.networkSpeed === "1GbE" ? ["1GbE", "10GbE"] : ["10GbE", "10G"];
    }
    tp.network = network;

    tp.signalDomains = alignSignalDomains(tp.signalDomains, facts);

    const groups = { ...record(tp.featureGroups) };
    if (positive) {
      const powerFeatures = list(groups.Power).filter((value) => poeClaimState(value) !== "negative");
      if (!powerFeatures.some((value) => claimsPoe(value))) powerFeatures.push("PoE / PoH / PoC");
      groups.Power = uniqueStrings(powerFeatures);
    } else {
      for (const key of Object.keys(groups)) {
        groups[key] = list(groups[key]).filter((value) => !claimsPoe(value));
        if (groups[key].length === 0) delete groups[key];
      }
    }
    tp.featureGroups = groups;

    const existingFeatures = Array.isArray(tp.features) ? tp.features : [];
    const filteredFeatures = existingFeatures.filter((feature) => {
      const label = featureLabel(feature);
      if (positive) return poeClaimState(label) !== "negative";
      return !(record(feature).id === "poe" || claimsPoe(label));
    });
    if (positive && !filteredFeatures.some((feature) => claimsPoe(featureLabel(feature)))) {
      filteredFeatures.push({
        id: "poe",
        label: "PoE / PoH / PoC",
        group: "Power",
        evidence: "governed technical profile",
        confidence: 1,
      });
    }
    tp.features = filteredFeatures;

    const classification = record(next.productClassification);
    if (Object.keys(classification).length) {
      classification.signalDomains = alignSignalDomains(classification.signalDomains, facts);
      next.productClassification = classification;
    }
  }

  const alignTopTags = (key, options) => {
    if (Array.isArray(next[key])) next[key] = alignTagArray(next[key], facts, options);
  };
  alignTopTags("features");
  alignTopTags("featureTags");
  alignTopTags("tags");
  alignTopTags("searchTerms");
  alignTopTags("capabilities", { ensureSpeedTag: false });

  if (facts.networkSpeed) {
    tp.signalDomains = alignSignalDomains(tp.signalDomains, facts);
    tp.transports = alignTransportSpeeds(
      list(tp.transports).length ? tp.transports : profile.transport,
      facts,
    );
    if (facts.networkSpeed === "1GbE" && Array.isArray(next.searchTerms)) {
      const signalPathPrefix = "Check the practical signal path around ";
      const signalPathSuffix = " before finalising the design.";
      const signalTransports = list(profile.transport).filter((value) => !/network infrastructure/i.test(value));
      if (signalTransports.length) {
        next.searchTerms = next.searchTerms.map((term) => {
          const value = text(term);
          if (!value.startsWith(signalPathPrefix) || !value.endsWith(signalPathSuffix)) return term;
          return `${signalPathPrefix}${signalTransports.join(", ")}${signalPathSuffix}`;
        });
      }
    }

    const classification = record(next.productClassification);
    if (Object.keys(classification).length) {
      if (classification.productSubType !== undefined) {
        classification.productSubType = replaceSpeedClassLabel(classification.productSubType, facts);
      }
      if (Array.isArray(classification.classificationPath)) {
        classification.classificationPath = uniqueStrings(
          classification.classificationPath.map((value) => replaceSpeedClassLabel(value, facts)),
        );
      }
      if (Array.isArray(classification.transportClass)) {
        classification.transportClass = alignTransportSpeeds(classification.transportClass, facts);
      }
      next.productClassification = classification;
    }
    if (Array.isArray(next.classificationPath)) {
      next.classificationPath = uniqueStrings(
        next.classificationPath.map((value) => replaceSpeedClassLabel(value, facts)),
      );
    }
  }

  if (Array.isArray(profile.ports) && profile.ports.length > 0) {
    const ports = profile.ports.map((port) => ({
      ...port,
      evidence: port.evidence || port.detail || port.connector,
    }));
    const io = { ports };
    for (const category of ["video", "audio", "usb", "network", "control", "power", "storage", "other"]) {
      const categoryPorts = ports.filter((port) => (port.category || "other") === category);
      if (categoryPorts.length) io[category] = categoryPorts;
    }
    tp.io = io;
    next.connectors = uniqueStrings(ports.map((port) => port.connector));
    tp.network = {
      ...record(tp.network),
      present: record(tp.network).present ?? true,
    };
  }

  return next;
}
