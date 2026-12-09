/**
 * The two vocabularies the space check compares, beside display count and
 * network family. A role says what a display is for in the room; a source
 * family says what kind of thing feeds it. Both are deliberately small: a word
 * earns its place only when two room types would differ in their answer.
 */
export const DISPLAY_ROLES = [
  "audience",
  "overflow",
  "confidence",
  "preview",
  "programme",
  "operator",
  "signage",
  "dashboard",
  "teaching",
  "participant",
  "public",
] as const;

export type DisplayRole = (typeof DISPLAY_ROLES)[number];

export const SOURCE_FAMILIES = [
  "computer",
  "laptop",
  "camera",
  "media-player",
  "signage",
  "conferencing",
  "dashboard",
  "feed",
] as const;

export type SourceFamily = (typeof SOURCE_FAMILIES)[number];
