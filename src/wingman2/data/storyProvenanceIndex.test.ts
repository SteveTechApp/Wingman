import { describe, expect, it } from "vitest";
import { PRODUCT_STORIES, getProductStory } from "./productStories";
import { getProductStoryProvenance } from "./storyProvenanceIndex";

describe("storyProvenanceIndex", () => {
  it("matches every authored story's provenance", () => {
    for (const story of PRODUCT_STORIES) {
      expect(getProductStoryProvenance(story.sku)).toBe(story.provenance ?? "reviewed");
    }
  });

  it("resolves alias SKUs the same way as the full story lookup", () => {
    for (const sku of ["NHD-610-TX", "NHD-610-TX-V2", "APO-VX20-UC"]) {
      const story = getProductStory(sku);
      expect(story, sku).toBeDefined();
      expect(getProductStoryProvenance(sku)).toBe(story?.provenance ?? "reviewed");
    }
  });
});
