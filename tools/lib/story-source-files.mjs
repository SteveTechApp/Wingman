import fs from "node:fs";
import path from "node:path";

/**
 * Single source of truth for the governed product story files.
 *
 * The story coverage audit, lifecycle reconciliation and manual-decisions check
 * all scan the same story set. Keeping the list here means a story file is
 * added or renamed once, and every tool reads the same paths.
 */
export const STORY_SOURCE_FILES = Object.freeze([
  "src/wingman2/data/productStories.ts",
  "src/wingman2/data/productStoriesRoster2026.ts",
]);

export function storySourcePaths(repoRoot = process.cwd()) {
  return STORY_SOURCE_FILES.map((file) => path.resolve(repoRoot, file));
}

export function readStorySourceText(repoRoot = process.cwd()) {
  return storySourcePaths(repoRoot)
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
}
