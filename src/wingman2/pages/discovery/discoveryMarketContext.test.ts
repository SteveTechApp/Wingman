import { describe, expect, it } from "vitest";
import { applyExpertDiscoveryRoomContext, applyRecordedSiteCoverage, DISCOVERY_MARKETS, getDiscoveryEnvironment, getDiscoveryMarket, photoForDiscoveryEnvironment, photoForDiscoveryMarket } from "./discoveryMarketContext";

describe("market-aware Discovery context", () => {
  it("seeds Expert with the suggested room use and the same starting coverage as Simplified without inventing occupancy", () => {
    expect(applyExpertDiscoveryRoomContext({}, "education", "lecture")).toEqual({
      opportunity: "classroom", "environment-inferred-opportunity": "classroom",
      scale: "single-large-room", "environment-inferred-scale": "single-large-room",
    });
    expect(applyExpertDiscoveryRoomContext({}, "energy", "control")).toEqual({
      opportunity: "av-over-ip", "environment-inferred-opportunity": "av-over-ip",
      scale: "single-room", "environment-inferred-scale": "single-room",
    });
    expect(applyExpertDiscoveryRoomContext({}, "corporate", "town-hall")).toMatchObject({
      opportunity: "av-over-ip", scale: "single-large-room", "environment-inferred-scale": "single-large-room",
    });
    expect(applyExpertDiscoveryRoomContext({}, "other", "other")).toEqual({});
    expect(applyExpertDiscoveryRoomContext({ opportunity: "meeting-room" }, "hospitality", "sports")).toMatchObject({
      opportunity: "meeting-room", scale: "single-venue-area", "environment-inferred-scale": "single-venue-area",
    });
    expect(applyExpertDiscoveryRoomContext({ scale: "multi-room" }, "education", "lecture").scale).toBe("multi-room");
    expect(applyExpertDiscoveryRoomContext({ "physical-space-count": "3" }, "education", "school-hall"))
      .toMatchObject({ scale: "multi-room", "environment-inferred-scale": "multi-room" });
  });

  it("derives physical coverage and preserves older compatible scope", () => {
    const site = applyRecordedSiteCoverage({ "physical-space-count": "3" });
    expect(site.scale).toBe("multi-room");
    expect(applyRecordedSiteCoverage({ ...site, "physical-space-count": "" }).scale).toBeUndefined();
    expect(applyRecordedSiteCoverage({ "physical-space-features": ["AV spans floors or buildings"] }).scale).toBe("building-wide");
    expect(applyRecordedSiteCoverage({ "physical-space-features": ["Overflow space"] }).scale).toBe("multi-room");
    expect(applyRecordedSiteCoverage({ scale: "single-large-room", "physical-space-count": "1" }).scale).toBe("single-large-room");
  });

  it("covers operational and established AV markets with specific environments", () => {
    for (const id of ["government", "emergency", "energy", "manufacturing", "education", "corporate"]) {
      expect(getDiscoveryMarket(id)?.environments.length).toBeGreaterThanOrEqual(4);
    }
    expect(getDiscoveryEnvironment("emergency", "incident")?.cue).toContain("fallback");
    expect(getDiscoveryEnvironment("education", "campus")?.cue).toContain("AV VLAN");
  });

  it("retains a discoverable other route and does not invent an application", () => {
    expect(DISCOVERY_MARKETS.at(-1)?.id).toBe("other");
    expect(getDiscoveryEnvironment("other", "other")?.suggestedApplication).toBeUndefined();
    expect(getDiscoveryEnvironment("missing", "missing")).toBeUndefined();
  });

  it("provides situational photo assets for market and environment choices", () => {
    expect(photoForDiscoveryMarket("emergency")).toContain("situation-room");
    expect(photoForDiscoveryEnvironment("education", "classroom")).toContain("classroom");
    expect(photoForDiscoveryMarket("unlisted")).toContain("not-sure");
  });
});
