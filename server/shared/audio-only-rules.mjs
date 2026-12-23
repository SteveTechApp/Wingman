const AUDIO_EXTENDER = /(?:^|[\s(,;:/])audio(?:[- ]?only)?\s+extenders?\b/i;
const MIXED_AUDIO_EXTENDER = /(?:^|[\s(,;:/])(?:video|hdmi|av|a\/v)\s*(?:[/&+,]|\band\b|\bor\b)\s*audio(?:[- ]?only)?\s+extenders?\b/gi;
const AUDIO_ONLY_PHRASE = /(?:^|[\s(,;:/])audio[- ]?only\b/gi;
const AUDIO_ONLY_FUNCTIONAL_SUFFIX = /^(?:de-?embed(?:ding|ded)?|extract(?:ion|or|ing)?|outputs?|inputs?|return|feeds?|streams?|channels?|modes?|paths?|signals?|monitors?|downmix(?:ing)?|breakouts?|pass-?through)\b/i;
const AUDIO_ONLY_SCOPE_PREFIX = /(?:source|extraction|extracted|return|embedded|de-?embedded|input|output|passthrough|pass-through|feed|stream|signal|audio)\s*$/i;
const AUDIO_ONLY_NEGATED_PREFIX = /(?:^|[\s(,;:/])(?:not|no|never|without|excluding|excludes?|unlike|non)[\s-]+(?:an?\s+)?$/i;
const AUDIO_ONLY_RELATED_PREFIX = /(?:^|[\s(,;:/])(?:separate|other|additional|another|alternative|related|similar|compatible|different|external|third[\s-]party)[\s-]+(?:\w+[\s-]+){0,2}$/i;
const AUDIO_EXTENDER_NON_PRODUCT_SUFFIX = /^(?:mode|function|feature|option|options|support|profile|setting|range|family|series|line|category|catalog|products?|solutions?)\b/i;
const AUDIO_EXTENDER_NEGATED_SUFFIX = /^(?:is\s+)?(?:not\s+(?:included|supported|required|provided)|excluded|optional)\b/i;

function text(value) {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(" ");
  if (typeof value === "object") return "";
  return String(value).replace(/\s+/g, " ").trim();
}

function leadingBoundary(matched) {
  return matched && /^[\s(,;:/]/.test(matched) ? matched[0] : "";
}

function hasAudioOnlyProductWording(value) {
  for (const match of value.matchAll(AUDIO_ONLY_PHRASE)) {
    const end = (match.index ?? 0) + match[0].length;
    const beforeRaw = value.slice(0, match.index ?? 0) + leadingBoundary(match[0]);
    const before = beforeRaw.trimEnd();
    const after = value.slice(end).trimStart();
    if (AUDIO_ONLY_SCOPE_PREFIX.test(before)) continue;
    if (AUDIO_ONLY_NEGATED_PREFIX.test(beforeRaw) || AUDIO_ONLY_RELATED_PREFIX.test(beforeRaw)) continue;
    if (AUDIO_EXTENDER_NON_PRODUCT_SUFFIX.test(after) || AUDIO_EXTENDER_NEGATED_SUFFIX.test(after)) continue;
    if (!AUDIO_ONLY_FUNCTIONAL_SUFFIX.test(after)) return true;
  }
  return false;
}

function isAudioExtenderContent(content) {
  // "Video and Audio Extender" describes a mixed AV product, not an audio-only
  // extender. Remove mixed phrases before checking for a clean audio-extender phrase.
  const cleaned = content.replace(MIXED_AUDIO_EXTENDER, " ");
  for (const match of cleaned.matchAll(new RegExp(AUDIO_EXTENDER.source, "gi"))) {
    const index = match.index ?? 0;
    const end = index + match[0].length;
    const beforeRaw = cleaned.slice(0, index) + leadingBoundary(match[0]);
    const after = cleaned.slice(end).trimStart();
    if (AUDIO_ONLY_NEGATED_PREFIX.test(beforeRaw) || AUDIO_ONLY_RELATED_PREFIX.test(beforeRaw)) continue;
    if (AUDIO_EXTENDER_NON_PRODUCT_SUFFIX.test(after) || AUDIO_EXTENDER_NEGATED_SUFFIX.test(after)) continue;
    return true;
  }
  return false;
}

/** Structured technology code used for audio-only extension products. */
export function isAudioOnlyTechnology(value) {
  return /^audio[\s_-]*extension$/i.test(text(value));
}

/** Resolution field that explicitly says the product carries no video. */
export function isAudioOnlyResolution(value) {
  return /^audio[\s_-]*only$/i.test(text(value));
}

export function isAudioExtenderText(value) {
  return isAudioExtenderContent(text(value));
}

export function isAudioOnlyExtender(values) {
  const list = Array.isArray(values) ? values : [values];
  return list.some((value) => {
    if (Array.isArray(value)) {
      if (isAudioOnlyExtender(value)) return true;
    }
    if (value && typeof value === "object") {
      for (const key of ["name", "title", "summary", "description", "text", "tags", "features"]) {
        if (key in value && isAudioOnlyExtender(value[key])) return true;
      }
      return false;
    }
    const content = text(value);
    return hasAudioOnlyProductWording(content) || isAudioExtenderContent(content);
  });
}

function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function scalarStrings(value) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(scalarStrings);
  return [];
}

function recordIsAudioOnly(record, depth = 0) {
  if (depth > 2) return false;
  if (record.audioOnly === true) return true;
  const structuredDomain = text(
    record.domain ?? record.comparisonDomain ?? record.technologyClass ?? record.productClass ?? record.category,
  ).toLowerCase();
  if (structuredDomain === "audio_extension" || structuredDomain === "audio extender" || structuredDomain === "audio extender kit") return true;

  if (
    isAudioOnlyTechnology(record.technologyType) ||
    isAudioOnlyTechnology(record.technology) ||
    isAudioOnlyTechnology(record.vendorTechnology) ||
    isAudioOnlyTechnology(record.hardwareType)
  ) {
    return true;
  }

  const technicalProfile = asRecord(record.technicalProfile);
  const productTruth = asRecord(record.productTruth);
  const video =
    asRecord(record.video) ||
    asRecord(record.videoCapability) ||
    asRecord(technicalProfile?.videoCapability) ||
    asRecord(technicalProfile?.video) ||
    asRecord(productTruth?.videoCapability);
  const maxResolution =
    video?.maxResolution ??
    record.maxResolution ??
    technicalProfile?.maxResolution ??
    productTruth?.maxResolution;
  if (isAudioOnlyResolution(maxResolution)) return true;

  const words = [
    record.name,
    record.sku,
    record.title,
    record.productName,
    record.model,
    record.summary,
    record.description,
    record.overview,
    record.rawText,
    record.blob,
    record.text,
    record.category,
    record.subcategory,
    record.subCategory,
    record.productClass,
    record.role,
    record.family,
    record.useCase,
    ...scalarStrings(record.tags),
    ...scalarStrings(record.features),
    ...scalarStrings(record.applications),
    ...scalarStrings(record.evidence),
    ...scalarStrings(record.notes),
  ];
  if (isAudioOnlyExtender(words)) return true;

  for (const key of ["resolvedSpec", "competitor", "wyrestorm", "product", "profile", "catalogProduct"]) {
    const nested = asRecord(record[key]);
    if (nested && recordIsAudioOnly(nested, depth + 1)) return true;
  }
  return false;
}

/** True when a product, candidate or competitor record describes an audio-only extender. */
export function isAudioOnlyProductRecord(value) {
  const record = asRecord(value);
  if (!record) return isAudioOnlyExtender([value]);
  return recordIsAudioOnly(record);
}

export function isAudioOnlyCompetitorRecord(value) {
  const record = asRecord(value);
  if (!record) return isAudioOnlyExtender([value]);
  if (recordIsAudioOnly(record)) return true;
  return isAudioOnlyExtender([
    record.rawText,
    record.query,
    record.inputText,
    ...scalarStrings(record.profileEvidence),
    ...scalarStrings(record.evidence),
  ]);
}

export const isAudioOnlyProductProfile = isAudioOnlyProductRecord;
export const isAudioOnlyCompetitorProfile = isAudioOnlyCompetitorRecord;

export function competitorProfileIsAudioOnly(profile) {
  const record = asRecord(profile);
  if (!record) return isAudioOnlyExtender([profile]);
  return (
    isAudioOnlyCompetitorRecord(record) ||
    isAudioOnlyResolution(record.maxResolution) ||
    isAudioOnlyExtender([record.title, record.role, record.domain, record.transport])
  );
}

export function wyrestormProfileIsAudioOnly(profile) {
  const record = asRecord(profile);
  if (!record) return isAudioOnlyExtender([profile]);
  return (
    record.audioOnly === true ||
    isAudioOnlyResolution(record.maxResolution) ||
    isAudioOnlyProductRecord(record)
  );
}

export function audioOnlyRelationshipNotes(
  competitorAudioOnly,
  wyrestormAudioOnly,
) {
  if (competitorAudioOnly && wyrestormAudioOnly) {
    return { matches: ["Both products are audio-only extenders (no video path)."], gaps: [], verify: [], blockers: [] };
  }
  if (competitorAudioOnly) {
    return {
      matches: [],
      gaps: ["Competitor is an audio-only extender, but the WyreStorm candidate is a video-capable extender. Keep the video candidate as a lower alternative, not an audio-only equivalent."],
      verify: ["Confirm whether a video-capable extender is acceptable for this audio-only link."],
      blockers: [],
    };
  }
  if (wyrestormAudioOnly) {
    return {
      matches: [],
      gaps: [],
      verify: [],
      blockers: ["Competitor needs video extension, but the WyreStorm candidate is an audio-only extender with no video path."],
    };
  }
  return { matches: [], gaps: [], verify: [], blockers: [] };
}

/** Sort rank that puts audio-only candidates ahead when the competitor is audio-only. */
export function audioOnlySortRank(competitorAudioOnly, candidateAudioOnly) {
  if (!competitorAudioOnly) return 0;
  return candidateAudioOnly ? 0 : 1;
}
