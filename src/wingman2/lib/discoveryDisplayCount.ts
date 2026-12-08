import { readDiscoveryDisplayRoles } from "./discoveryDisplayRoles";

const PRIMARY_FEED_MINIMUM: Record<string, number> = {
  "dual-large-flat-panels": 2,
  "three-large-flat-panels": 3,
};

const REPEATER_FEED_MINIMUM: Record<string, number> = {
  "one-two-repeater-displays": 1,
  "three-four-repeater-displays": 3,
  "five-eight-repeater-displays": 5,
  "nine-plus-repeater-displays": 9,
};

export const DISPLAY_FEED_MAXIMUM: Record<string, number> = {
  "one-display": 1,
  "two-displays": 2,
  "three-eight-displays": 8,
  "nine-plus-displays": Number.POSITIVE_INFINITY,
  "video-wall-output": 1,
};

export function isStandalonePrimaryDisplay(value: unknown): boolean {
  return ["single-large-flat-panel", "dual-large-flat-panels", "three-large-flat-panels", "single-projector", "dual-projectors"]
    .includes(String(value));
}
export function minimumDiscoveryDisplayFeeds(answers: Record<string, unknown>): number {
  const roles = readDiscoveryDisplayRoles(answers);
  if (roles.length) return roles.reduce((sum, role) => sum + (role.feeds ?? 1), 0);
  return (PRIMARY_FEED_MINIMUM[String(answers["primary-display"])] ?? 1)
    + (REPEATER_FEED_MINIMUM[String(answers["repeater-displays"])] ?? 0);
}

const REPEATER_FEED_MAXIMUM: Record<string, number> = {
  "no-repeater-displays": 0,
  "one-two-repeater-displays": 2,
  "three-four-repeater-displays": 4,
  "five-eight-repeater-displays": 8,
  "nine-plus-repeater-displays": Infinity,
};

function selectedValue(value: unknown): string {
  return String((Array.isArray(value) ? value[0] : value) ?? "");
}

export function derivedDiscoveryDisplayFeeds(answers: Record<string, unknown>) {
  const roles = readDiscoveryDisplayRoles(answers);
  if (roles.length) {
    if (roles.some(role => role.feeds === undefined)) return undefined;
    const count = roles.reduce((sum, role) => sum + (role.feeds ?? 0), 0);
    return count <= 256 ? { min: count, max: count } : undefined;
  }
  const primary = selectedValue(answers["primary-display"]);
  const repeater = selectedValue(answers["repeater-displays"]);
  // A pair of projectors may share a blended canvas, and a wall's upstream
  // feed count depends on how it is driven.
  if (!isStandalonePrimaryDisplay(primary) || primary === "dual-projectors" || !Object.hasOwn(REPEATER_FEED_MAXIMUM, repeater)) return undefined;
  const primaryFeeds = PRIMARY_FEED_MINIMUM[primary] ?? 1;
  const min = primaryFeeds + (REPEATER_FEED_MINIMUM[repeater] ?? 0);
  const max = primaryFeeds + REPEATER_FEED_MAXIMUM[repeater];
  const exact = Number(answers["display-count-exact"]);
  if (Number.isInteger(exact) && exact >= min && exact <= max && exact <= 256) return { min: exact, max: exact };
  return { min, max };
}

export function discoveryDisplayFeedLabel(feeds: { min: number; max: number }): string {
  if (feeds.min === feeds.max) return String(feeds.min);
  return Number.isFinite(feeds.max) ? `${feeds.min}–${feeds.max}` : `${feeds.min}+`;
}
