import { defaultWallRequirements, type WallRequirements } from "./videowallOptions";
import { startingPointRequirements, wallStartingPointBrief } from "./wallStartingPoints";
import { wallWindowKeys } from "./wallWindowPlan";
import { wallSourceSamples } from "./wallSourceSamples";

/**
 * A builder address names the wall it shows. `?wall=<token>` carries the
 * answers, so a link pasted into a message opens that design on a machine that
 * has never seen it, instead of the recipient's own draft. The review pass
 * (`?pass=transport`) rides beside it, which is what makes a shared pass open
 * the pass *and* the wall it belongs to.
 *
 * The link is a brief, not a recording: `wallStartingPointBrief` strips the
 * survey (measured runs, install cells, the photo review, the surveyed blend),
 * so a link can never carry one room's measurements into another. Those stay on
 * the machine that took them and on the saved wall that quoted them.
 */
export const WALL_LINK_PARAM = "wall";

/** A token from a later build is ignored rather than half-read. */
const WALL_LINK_VERSION = "1";
// Version 1 links could omit the original LED canvas dimensions.
const wallLinkDefaults = { ...defaultWallRequirements, ledCanvasWidth: 3840, ledCanvasHeight: 1080 };
/** Bounds the decoded brief, including individually assigned windows on independent LCDs. */
const WALL_LINK_MAX_LENGTH = 16_000;
/** The fields the brief always strips, so they are never encoded. */
const SURVEY_KEYS = new Set<string>(["measuredRuns", "linkDetails", "displayMounts", "surveyReview", "blendOverlapMm"]);

const windowPlanDigits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const windowPlanRadices = [1024, 8, 128, 128, 128, 128];
const packedWindowSize = 7;
const unassignedWindowSource = 1023;
const sampleSlotsPerBlock = 6;
const sampleDigitsPerBlock = 5;
const unsetSourceSample = 31;

function encodePlanDigits(value: number, length: number): string {
  let digits = "";
  for (let i = 0; i < length; i++) {
    digits = windowPlanDigits[value % 64] + digits;
    value = Math.floor(value / 64);
  }
  return digits;
}

function decodePlanDigits(digits: string): number {
  return Array.from(digits).reduce((value, digit) => value * 64 + windowPlanDigits.indexOf(digit), 0);
}

/** Seven URL-safe characters per slot hold the source, layer and four integer percentages. */
function packFloatingWindowPlan(brief: WallRequirements): string | undefined {
  // Preserve authored positions even if the saved design no longer qualifies.
  if ((!brief.windowPositions && !brief.windowLayers) || brief.customMode !== "floating") return undefined;
  // Older and hand-authored positions may use fractional percentages.
  if (Object.values(brief.windowPositions ?? {}).some(position => !position.every(Number.isInteger))) return undefined;
  return Array.from(wallWindowKeys(brief), key => {
    const fields = [
      brief.windowSources?.[key] ?? unassignedWindowSource,
      brief.windowLayers?.[key] ?? 0,
      ...(brief.windowPositions?.[key] ?? [0, 0, 0, 0]),
    ];
    const value = fields.reduce((packed, field, index) => packed * windowPlanRadices[index] + field, 0);
    return encodePlanDigits(value, packedWindowSize);
  }).join("");
}

function unpackFloatingWindowPlan(packed: unknown, requirements: WallRequirements): boolean {
  if (typeof packed !== "string" || !/^[A-Za-z0-9_-]+$/.test(packed)) return false;
  const keys = Array.from(wallWindowKeys(requirements));
  if (packed.length !== keys.length * packedWindowSize) return false;
  requirements.windowSources = {};
  requirements.windowLayers = {};
  requirements.windowPositions = {};
  for (const [index, key] of keys.entries()) {
    const row = packed.slice(index * packedWindowSize, (index + 1) * packedWindowSize);
    let value = decodePlanDigits(row);
    const fields = new Array<number>(windowPlanRadices.length);
    for (let field = fields.length - 1; field >= 0; field--) {
      fields[field] = value % windowPlanRadices[field];
      value = Math.floor(value / windowPlanRadices[field]);
    }
    if (value) return false;
    const [source, layer, x, y, width, height] = fields;
    if (source !== unassignedWindowSource) requirements.windowSources[key] = source;
    if (layer) requirements.windowLayers[key] = layer;
    if (width && height) requirements.windowPositions[key] = [x, y, width, height];
  }
  return true;
}

function packSourceSamples(brief: WallRequirements): string {
  return Array.from({ length: Math.ceil(brief.sources / sampleSlotsPerBlock) }, (_, block) => {
    let value = 0;
    for (let index = 1; index <= sampleSlotsPerBlock; index++) {
      const sample = brief.sourceSamples?.[block * sampleSlotsPerBlock + index];
      value = value * 32 + (sample ? wallSourceSamples.indexOf(sample) : unsetSourceSample);
    }
    return encodePlanDigits(value, sampleDigitsPerBlock);
  }).join("");
}

function unpackSourceSamples(packed: unknown, requirements: WallRequirements): boolean {
  if (typeof packed !== "string" || !/^[A-Za-z0-9_-]+$/.test(packed) ||
    packed.length !== Math.ceil(requirements.sources / sampleSlotsPerBlock) * sampleDigitsPerBlock) return false;
  const samples: NonNullable<WallRequirements["sourceSamples"]> = {};
  for (let block = 0; block < packed.length / sampleDigitsPerBlock; block++) {
    let value = decodePlanDigits(packed.slice(block * sampleDigitsPerBlock, (block + 1) * sampleDigitsPerBlock));
    for (let index = sampleSlotsPerBlock; index > 0; index--) {
      const code = value % 32;
      value = Math.floor(value / 32);
      if (code === unsetSourceSample) continue;
      const sample = wallSourceSamples[code];
      if (!sample) return false;
      samples[block * sampleSlotsPerBlock + index] = sample;
    }
  }
  requirements.sourceSamples = samples;
  return true;
}

function base64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(token: string): string | null {
  try {
    const padded = token.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(token.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Only the answers that differ from the link defaults, so the common wall
 * stays short and the token is a statement about the design rather than a dump
 * of every field. Keys are sorted, so the same wall always encodes the same
 * way — the address is rewritten on every edit and a reordered object must not
 * look like a different wall.
 */
function briefDiff(requirements: WallRequirements): Record<string, unknown> {
  const brief = wallStartingPointBrief(requirements);
  const diff: Record<string, unknown> = {};
  for (const key of Object.keys(brief).sort()) {
    if (SURVEY_KEYS.has(key)) continue;
    const value = brief[key as keyof WallRequirements];
    if (JSON.stringify(value) !== JSON.stringify(wallLinkDefaults[key as keyof WallRequirements])) {
      diff[key] = value;
    }
  }
  if (brief.sourceSamples) {
    const packed = packSourceSamples(brief);
    if (packed.length + 21 < JSON.stringify(brief.sourceSamples).length) {
      delete diff.sourceSamples;
      diff.packedSourceSamples = packed;
    }
  }
  const packedPlan = packFloatingWindowPlan(brief);
  const { windowSources, windowPositions, windowLayers } = brief;
  if (packedPlan && packedPlan.length + 24 < JSON.stringify({ windowSources, windowPositions, windowLayers }).length) {
    delete diff.windowSources;
    delete diff.windowPositions;
    delete diff.windowLayers;
    diff.packedWindowPlan = packedPlan;
    return diff;
  }
  if (brief.windowSources) {
    // Two base-36 characters per slot keep a fully assigned array shareable.
    // Keep sparse assignments as an object when that produces a shorter URL.
    const packed = Array.from(wallWindowKeys(brief), key => brief.windowSources?.[key]?.toString(36).padStart(2, "0") ?? "__").join("");
    if (packed.length + 10 < JSON.stringify(brief.windowSources).length) {
      delete diff.windowSources;
      diff.packedWindowSources = packed;
    }
  }
  return diff;
}

/** The token that names this wall in a link. */
export function wallLinkToken(requirements: WallRequirements): string {
  return `${WALL_LINK_VERSION}.${base64Url(JSON.stringify(briefDiff(requirements)))}`;
}

/**
 * The wall a token names, or null when it names none this builder could show.
 * The payload is merged onto the link defaults and read through the same rule a
 * saved starting point uses, so a hand-edited token cannot open an impossible
 * design — and cannot carry survey fields the link never promised.
 */
export function wallLinkBrief(token: string | null | undefined): WallRequirements | null {
  if (!token || token.length > WALL_LINK_MAX_LENGTH) return null;
  const split = token.indexOf(".");
  if (split <= 0) return null;
  if (token.slice(0, split) !== WALL_LINK_VERSION) return null;
  const json = fromBase64Url(token.slice(split + 1));
  if (!json) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(json);
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const { packedWindowSources, packedWindowPlan, packedSourceSamples, ...answers } = payload as Partial<WallRequirements> & {
    packedWindowSources?: unknown; packedWindowPlan?: unknown; packedSourceSamples?: unknown;
  };
  const requirements = { ...wallLinkDefaults, ...answers };
  if (packedSourceSamples !== undefined && !unpackSourceSamples(packedSourceSamples, requirements)) return null;
  if (packedWindowPlan !== undefined && (packedWindowSources !== undefined || !unpackFloatingWindowPlan(packedWindowPlan, requirements))) return null;
  if (packedWindowSources !== undefined) {
    if (typeof packedWindowSources !== "string") return null;
    const keys = Array.from(wallWindowKeys(requirements));
    if (packedWindowSources.length !== keys.length * 2 || !/^(?:[0-9a-z]{2}|__)+$/.test(packedWindowSources)) return null;
    requirements.windowSources = {};
    keys.forEach((key, index) => {
      const source = packedWindowSources.slice(index * 2, index * 2 + 2);
      if (source !== "__") requirements.windowSources![key] = parseInt(source, 36);
    });
  }
  return startingPointRequirements(requirements);
}

/** The wall a link asks for; a value that names no wall is ignored. */
export function wallLinkFromSearch(search: URLSearchParams | string): WallRequirements | null {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  return wallLinkBrief(params.get(WALL_LINK_PARAM));
}

/**
 * The builder's search params with this wall on them. The wall is always
 * written — including the default one, which is the whole point: a link that
 * dropped it would open whatever the recipient happened to be working on. Every
 * other param, the pass included, is kept.
 */
export function wallLinkSearch(
  search: URLSearchParams | string,
  requirements: WallRequirements,
): URLSearchParams {
  const next = new URLSearchParams(search);
  next.set(WALL_LINK_PARAM, wallLinkToken(requirements));
  return next;
}
