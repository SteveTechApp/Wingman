import { describe, expect, it } from "vitest";
import { applyExpertDiscoveryRoomContext, applyRecordedSiteCoverage, DISCOVERY_MARKETS, getDiscoveryEnvironment, getDiscoveryMarket, photoForDiscoveryEnvironment, photoForDiscoveryMarket } from "./discoveryMarketContext";

describe("market-aware Discovery context", () => {
  it("carries a known room use into Expert without assuming capacity or system type", () => {
    expect(applyExpertDiscoveryRoomContext({}, "education", "lecture")).toEqual({
      opportunity: "classroom", "environment-inferred-opportunity": "classroom",
    });
    expect(applyExpertDiscoveryRoomContext({}, "energy", "control")).toEqual({});
    expect(applyExpertDiscoveryRoomContext({ opportunity: "meeting-room" }, "hospitality", "sports")).toEqual({
      opportunity: "meeting-room",
    });
  });

  it("derives physical coverage and preserves older compatible scope", () => {
    const site = applyRecordedSiteCoverage({ "physical-space-count": "3" });
    expect(site.scale).toBe("multi-room");
    expect(applyRecordedSiteCoverage({ ...site, "physical-space-count": "" }).scale).toBeUndefined();
    expect(applyRecordedSiteCoverage({ "physical-space-features": ["AV spans floors or buildings"] }).scale).toBe("building-wide");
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
