/**
 * Exact Discovery counts, kept beside the fuzzy band labels.
 *
 * Discovery asks band questions (2-4, 5-8, 9+) and optional exact follow-ups.
 * Sizing must use the exact answer when one exists, fall back to the band floor
 * only when it does not, and never silently choose between two numbers that
 * disagree. Everything here is derived from question IDs and option values,
 * not from searching concatenated room prose.
 */
import type { StoredDiscoveryBrief } from "../data/projectStore";

export type DiscoveryCountKey = "sources" | "displays" | "microphones" | "seats";
export type DiscoveryCountSource = "exact" | "derived" | "band-floor" | "plus-floor" | "legacy" | "missing" | "conflict";

export type DiscoveryCount = {
  key: DiscoveryCountKey;
  questionId: string;
  /** Human-readable source answer, such as "5-8 sources" or "12". */
  label: string;
  exact?: number;
  min?: number;
  max?: number | null;
  /** Number to size the design with; null when missing or conflicting. */
  count: number | null;
  source: DiscoveryCountSource;
  /** True when the rep should confirm the number before it is treated as exact. */
  needsConfirmation: boolean;
  optionValue?: string;
};

export type DiscoveryExactCounts = Record<DiscoveryCountKey, DiscoveryCount>;
export type DiscoveryExactCountsResult = {
  counts: DiscoveryExactCounts;
  conflicts: string[];
};

type Band = { min: number; max: number | null; label: string };

type CountDefinition = {
  key: DiscoveryCountKey;
  questionId: string;
  exactQuestionId: string;
  fallbackKey: string;
  noun: string;
  options: Record<string, Band>;
  /** Some questions use a separate "none" option rather than a count band. */
  noneValues?: string[];
};

const COUNT_DEFINITIONS: Record<DiscoveryCountKey, CountDefinition> = {
  sources: {
    key: "sources",
    questionId: "sources",
    exactQuestionId: "source-count-exact",
    fallbackKey: "sourceCount",
    noun: "source count",
    options: {
      "one-source": { min: 1, max: 1, label: "1 source" },
      "two-four-sources": { min: 2, max: 4, label: "2-4 sources" },
      "five-eight-sources": { min: 5, max: 8, label: "5-8 sources" },
      "nine-plus-sources": { min: 9, max: null, label: "9+ sources" },
    },
  },
  displays: {
    key: "displays",
    questionId: "displays",
    exactQuestionId: "display-count-exact",
    fallbackKey: "displayCount",
    noun: "display count",
    options: {
      "one-display": { min: 1, max: 1, label: "1 display / output" },
      "two-displays": { min: 2, max: 2, label: "2 displays / outputs" },
      "three-eight-displays": { min: 3, max: 8, label: "3-8 displays / outputs" },
      "nine-plus-displays": { min: 9, max: null, label: "9+ displays / outputs" },
    },
  },
  microphones: {
    key: "microphones",
    questionId: "uc-microphone-count",
    exactQuestionId: "microphone-feed-count-exact",
    fallbackKey: "microphoneCount",
    noun: "microphone feed count",
    options: {
      "one-microphone-feed": { min: 1, max: 1, label: "One microphone feed or integrated device" },
      "two-four-microphone-feeds": { min: 2, max: 4, label: "2-4 feeds or pickup zones" },
      "five-eight-microphone-feeds": { min: 5, max: 8, label: "5-8 feeds or pickup zones" },
      "nine-plus-microphone-feeds": { min: 9, max: null, label: "9+ feeds or pickup zones" },
    },
    noneValues: ["no-microphones"],
  },
  seats: {
    key: "seats",
    questionId: "room-occupancy",
    exactQuestionId: "room-occupancy",
    fallbackKey: "roomOccupancy",
    noun: "seat count",
    options: {},
  },
};

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function answerValues(answers: Record<string, unknown>, id: string): string[] {
  const value = answers[id];
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  const single = text(value);
  return single ? [single] : [];
}

function answerText(answers: Record<string, unknown>, id: string): string {
  return answerValues(answers, id)[0] ?? "";
}

function parsePositiveInteger(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  const raw = text(value);
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseLooseCount(value: unknown): { count: number; min?: number; max?: number | null; label: string } | null {
  if (typeof value === "number") {
    const count = parsePositiveInteger(value);
    return count === null ? null : { count, label: String(count) };
  }
  const raw = text(value);
  if (!raw) return null;
  if (/\b(?:no|not|without|unknown|none|tbd|n\/a)\b/i.test(raw)) return null;
  if (/^\s*-\s*\d/.test(raw)) return null;
  if (/^one\b/i.test(raw)) return { count: 1, min: 1, max: 1, label: raw };
  const plus = raw.match(/(\d+)\s*\+/);
  if (plus) {
    const count = Number.parseInt(plus[1], 10);
    return count > 0 ? { count, min: count, max: null, label: raw } : null;
  }
  const band = raw.match(/(\d+)\s*(?:[-–—]|to)\s*(\d+)/i);
  if (band) {
    const min = Number.parseInt(band[1], 10);
    const max = Number.parseInt(band[2], 10);
    if (min > 0 && max >= min) return { count: min, min, max, label: raw };
  }
  const single = raw.match(/\b(\d+)\b/);
  if (single) {
    const count = Number.parseInt(single[1], 10);
    if (count > 0) return { count, min: count, max: count, label: raw };
  }
  return null;
}

/** Shared parser for loose count text ("3", "6-10 displays", "9+", "one"). */
export function parseDiscoveryCount(value: unknown): number | null {
  return parseLooseCount(value)?.count ?? null;
}

/**
 * A captured exact unit count, or null when it is not an integer in range.
 * Shared with the topology and the brief compiler so both accept the same
 * numbers instead of keeping two copies of the 1-256 rule.
 */
export function capturedExactCount(value: unknown, max = 256): number | null {
  const count = Number(value);
  return Number.isInteger(count) && count > 0 && count <= max ? count : null;
}

function missingCount(definition: CountDefinition, label = "Unknown"): DiscoveryCount {
  return {
    key: definition.key,
    questionId: definition.questionId,
    label,
    count: null,
    source: "missing",
    needsConfirmation: true,
  };
}

function resolveOne(
  definition: CountDefinition,
  answers: Record<string, unknown>,
  roomModel: Record<string, unknown>,
): { count: DiscoveryCount; conflict?: string } {
  const optionValue = answerText(answers, definition.questionId);
  const band = optionValue ? definition.options[optionValue] : undefined;
  const noneSelected = Boolean(definition.noneValues?.some((value) => answerValues(answers, definition.questionId).includes(value)));
  const audioByOthers = definition.key === "microphones" && answerValues(answers, "audio").includes("audio-by-others");
  const fallbackRaw = roomModel[definition.fallbackKey];
  const fallback = parseLooseCount(fallbackRaw);

  // A display-role plan is the authoritative structured feed count. The older
  // "displays" band can still sit in saved answers from before roles were
  // captured; it must not override the confirmed role quantities.
  const displayRoleSummary = roomModel.displayRoleSummary;
  const hasDisplayRoles = definition.key === "displays" && (
    (Array.isArray(displayRoleSummary) && displayRoleSummary.length > 0)
    || (typeof displayRoleSummary === "string" && displayRoleSummary.trim().length > 0)
    || (typeof roomModel.displayRoleDetails === "string" && roomModel.displayRoleDetails.trim().length > 0)
  );
  if (hasDisplayRoles) {
    if (fallback) {
      return {
        count: {
          key: definition.key,
          questionId: definition.questionId,
          label: band?.label ?? fallback.label,
          exact: fallback.count,
          ...(band ? { min: band.min, max: band.max } : {}),
          count: fallback.count,
          source: "derived",
          needsConfirmation: false,
          optionValue,
        },
      };
    }
    return { count: missingCount(definition, "Display role quantities pending") };
  }

  const exactRaw = definition.exactQuestionId === definition.questionId
    ? optionValue
    : answerText(answers, definition.exactQuestionId);
  const exact = parsePositiveInteger(exactRaw);

  if (noneSelected || audioByOthers) {
    const label = audioByOthers ? "Audio by others" : "No microphones";
    if (exact !== null && exact > 0) {
      return {
        count: {
          key: definition.key,
          questionId: definition.questionId,
          label,
          exact,
          count: null,
          source: "conflict",
          needsConfirmation: true,
          optionValue,
        },
        conflict: `${definition.noun}: exact ${exact} conflicts with "${label}". Ask the rep to confirm.`,
      };
    }
    return {
      count: {
        key: definition.key,
        questionId: definition.questionId,
        label,
        exact: 0,
        count: 0,
        source: "exact",
        needsConfirmation: false,
        ...(optionValue ? { optionValue } : {}),
      },
    };
  }

  // A band and an exact answer disagree: keep both visible and ask the rep.
  if (exact !== null && band && (exact < band.min || (band.max !== null && exact > band.max))) {
    return {
      count: {
        key: definition.key,
        questionId: definition.questionId,
        label: band.label,
        exact,
        min: band.min,
        max: band.max,
        count: null,
        source: "conflict",
        needsConfirmation: true,
        optionValue,
      },
      conflict: `${definition.noun}: exact ${exact} conflicts with the captured ${band.label} band. Ask the rep to confirm.`,
    };
  }

  // A legacy/derived numeric value that falls outside the captured band is also
  // a conflict, not a reason to silently pick one number.
  if (band && fallback && fallback.min !== undefined && fallback.max !== undefined
    && (fallback.count < band.min || (band.max !== null && fallback.count > band.max))) {
    return {
      count: {
        key: definition.key,
        questionId: definition.questionId,
        label: band.label,
        ...(exact !== null ? { exact } : {}),
        min: band.min,
        max: band.max,
        count: null,
        source: "conflict",
        needsConfirmation: true,
        optionValue,
      },
      conflict: `${definition.noun}: ${fallback.label} conflicts with the captured ${band.label} band. Ask the rep to confirm.`,
    };
  }

  if (exact !== null) {
    // For sources, a separately listed source count that disagrees with the
    // exact answer is a real conflict. Displays can legitimately differ from
    // derived feed counts, so only compare exact vs band there.
    if (definition.key === "sources" && fallback && fallback.min === fallback.max && fallback.count !== exact) {
      return {
        count: {
          key: definition.key,
          questionId: definition.questionId,
          label: band?.label ?? String(exact),
          exact,
          ...(band ? { min: band.min, max: band.max } : {}),
          count: null,
          source: "conflict",
          needsConfirmation: true,
          optionValue,
        },
        conflict: `${definition.noun}: exact ${exact} conflicts with the listed count ${fallback.count}. Ask the rep to confirm.`,
      };
    }
    return {
      count: {
        key: definition.key,
        questionId: definition.questionId,
        label: band?.label ?? String(exact),
        exact,
        ...(band ? { min: band.min, max: band.max } : {}),
        count: exact,
        source: "exact",
        needsConfirmation: false,
        optionValue,
      },
    };
  }

  if (band) {
    return {
      count: {
        key: definition.key,
        questionId: definition.questionId,
        label: band.label,
        min: band.min,
        max: band.max,
        count: band.min,
        source: band.max === null ? "plus-floor" : "band-floor",
        needsConfirmation: true,
        optionValue,
      },
    };
  }

  if (fallback) {
    return {
      count: {
        key: definition.key,
        questionId: definition.questionId,
        label: fallback.label,
        ...(fallback.min !== undefined ? { min: fallback.min } : {}),
        ...(fallback.max !== undefined ? { max: fallback.max } : {}),
        count: fallback.count,
        source: "legacy",
        needsConfirmation: true,
      },
    };
  }

  return { count: missingCount(definition, optionValue || text(fallbackRaw) || "Unknown") };
}

export function resolveDiscoveryExactCounts(input: {
  answers?: Record<string, unknown> | null;
  roomModel?: Record<string, unknown> | null;
}): DiscoveryExactCountsResult {
  const answers = input.answers ?? {};
  const roomModel = input.roomModel ?? {};
  const conflicts: string[] = [];
  const counts = {} as DiscoveryExactCounts;
  for (const definition of Object.values(COUNT_DEFINITIONS)) {
    const resolved = resolveOne(definition, answers, roomModel);
    counts[definition.key] = resolved.count;
    if (resolved.conflict) conflicts.push(resolved.conflict);
  }
  return { counts, conflicts };
}

export function discoveryExactCountsFromBrief(brief: StoredDiscoveryBrief | null | undefined): DiscoveryExactCountsResult {
  return resolveDiscoveryExactCounts({
    answers: brief?.discoveryAnswers,
    roomModel: brief?.roomModel,
  });
}

/** Sizing count: null when missing or conflicting, otherwise exact or safe floor. */
export function discoveryCountForSizing(count: DiscoveryCount | undefined): number | null {
  if (!count || count.source === "conflict") return null;
  return count.count;
}

/** Short display value for handoffs: exact when known, otherwise the band floor. */
export function discoveryCountLabel(count: DiscoveryCount | undefined): string {
  if (!count || count.count === null) return "Unknown";
  return String(count.count);
}
