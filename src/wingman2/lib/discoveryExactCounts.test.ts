import { describe, expect, it } from "vitest";
import type { StoredDiscoveryBrief } from "../data/projectStore";
import {
  discoveryCountForSizing,
  discoveryCountLabel,
  discoveryExactCountsFromBrief,
  resolveDiscoveryExactCounts,
} from "./discoveryExactCounts";

describe("Discovery exact counts", () => {
  it("uses an exact answer beside the captured band", () => {
    const result = resolveDiscoveryExactCounts({
      answers: { sources: "two-four-sources", "source-count-exact": "3" },
    });
    expect(result.counts.sources).toMatchObject({
      count: 3,
      exact: 3,
      source: "exact",
      needsConfirmation: false,
      label: "2-4 sources",
    });
    expect(result.conflicts).toEqual([]);
  });

  it("keeps a band floor when no exact answer exists and asks for confirmation", () => {
    const result = resolveDiscoveryExactCounts({
      answers: { sources: "five-eight-sources" },
    });
    expect(result.counts.sources).toMatchObject({
      count: 5,
      source: "band-floor",
      needsConfirmation: true,
      label: "5-8 sources",
    });
    expect(discoveryCountForSizing(result.counts.sources)).toBe(5);
    expect(discoveryCountLabel(result.counts.sources)).toBe("5");
  });

  it("refuses to size from an exact answer that conflicts with the band", () => {
    const result = resolveDiscoveryExactCounts({
      answers: { displays: "two-displays", "display-count-exact": "7" },
    });
    expect(result.counts.displays).toMatchObject({
      count: null,
      exact: 7,
      source: "conflict",
      needsConfirmation: true,
    });
    expect(result.conflicts[0]).toContain("display count");
    expect(discoveryCountForSizing(result.counts.displays)).toBeNull();
    expect(discoveryCountLabel(result.counts.displays)).toBe("Unknown");
  });

  it("treats audio-by-others as no microphones and flags a conflicting exact count", () => {
    const none = resolveDiscoveryExactCounts({
      answers: { audio: "audio-by-others", "uc-microphone-count": "two-four-microphone-feeds" },
    });
    expect(none.counts.microphones).toMatchObject({
      count: 0,
      exact: 0,
      source: "exact",
      label: "Audio by others",
    });
    expect(none.conflicts).toEqual([]);

    const conflict = resolveDiscoveryExactCounts({
      answers: {
        audio: "audio-by-others",
        "uc-microphone-count": "two-four-microphone-feeds",
        "microphone-feed-count-exact": "4",
      },
    });
    expect(conflict.counts.microphones).toMatchObject({ count: null, source: "conflict" });
    expect(conflict.conflicts[0]).toContain("microphone feed count");
  });

  it("prefers confirmed display-role quantities over an older display band", () => {
    const result = resolveDiscoveryExactCounts({
      answers: { displays: "three-eight-displays" },
      roomModel: {
        displayRoleSummary: [{ role: "main", quantity: 11 }],
        displayCount: "11",
      },
    });
    expect(result.counts.displays).toMatchObject({
      count: 11,
      exact: 11,
      source: "derived",
      needsConfirmation: false,
    });
    expect(result.conflicts).toEqual([]);
  });

  it("reads counts from a stored brief without searching prose", () => {
    const brief = {
      discoveryAnswers: { "room-occupancy": "12", sources: "one-source", "source-count-exact": "1" },
      roomModel: { sourceCount: "1" },
    } as unknown as StoredDiscoveryBrief;
    const result = discoveryExactCountsFromBrief(brief);
    expect(result.counts.seats).toMatchObject({ count: 12, source: "exact" });
    expect(result.counts.sources).toMatchObject({ count: 1, source: "exact" });
  });
});
