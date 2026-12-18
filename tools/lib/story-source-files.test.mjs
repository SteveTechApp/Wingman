import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STORY_SOURCE_FILES, readStorySourceText, storySourcePaths } from "./story-source-files.mjs";

const repoRoot = process.cwd();

describe("story source files", () => {
  it("lists each governed story source once and every path exists", () => {
    expect(STORY_SOURCE_FILES).toContain("src/wingman2/data/productStories.ts");
    expect(STORY_SOURCE_FILES).toContain("src/wingman2/data/productStoriesRoster2026.ts");
    expect(new Set(STORY_SOURCE_FILES).size).toBe(STORY_SOURCE_FILES.length);
    for (const file of STORY_SOURCE_FILES) {
      expect(fs.existsSync(path.resolve(repoRoot, file))).toBe(true);
    }
  });

  it("reads the listed story sources together", () => {
    const text = readStorySourceText(repoRoot);
    for (const file of storySourcePaths(repoRoot)) {
      expect(text).toContain(fs.readFileSync(file, "utf8"));
    }
  });

  it("keeps the coverage, lifecycle and manual-decision tools on the shared list", () => {
    const tools = [
      "audit-product-story-coverage.mjs",
      "reconcile-wyrestorm-lifecycle.mjs",
      "check-wyrestorm-lifecycle-manual-decisions.mjs",
    ];
    for (const tool of tools) {
      const source = fs.readFileSync(path.join(repoRoot, "tools", tool), "utf8");
      expect(source).toContain("./lib/story-source-files.mjs");
      expect(source).not.toContain("productStoriesRoster2026");
      expect(source).not.toContain("src/wingman2/data/productStories.ts");
      expect(source).not.toMatch(/const\s+(?:storiesPath|rosterStoriesPath|productStoriesPath|productStoriesRosterPath)\b/);
    }
  });
});
