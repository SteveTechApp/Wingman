import { describe, expect, it } from "vitest";
import { DISCOVERY_MARKETS } from "../pages/discovery/discoveryMarketContext";
import { getDiscoveryRoomGuide } from "../pages/discovery/discoveryRoomGuide";
import { SPACE_EXPECTATIONS, spaceExpectation, spaceExpectationFit } from "./spaceExpectations";

const referenced = DISCOVERY_MARKETS.flatMap((market) => market.environments
  .filter((environment) => getDiscoveryRoomGuide(market.id, environment.id))
  .map((environment) => `${market.id}/${environment.id}`));

const fitFor = (key: string) => {
  const [marketId, environmentId] = key.split("/") as [string, string];
  const guide = getDiscoveryRoomGuide(marketId, environmentId)!;
  return spaceExpectationFit(spaceExpectation(marketId, environmentId)!, guide.template);
};

describe("space expectations", () => {
  it("states a display count and network for every space, and nothing else", () => {
    const missing = referenced.filter((key) => !spaceExpectation(...(key.split("/") as [string, string])));
    const extra = Object.keys(SPACE_EXPECTATIONS).filter((key) => !referenced.includes(key));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
    for (const [key, expectation] of Object.entries(SPACE_EXPECTATIONS)) {
      expect(expectation.displays, key).toBeGreaterThan(0);
      expect(["local-switching", "hdbaset", "av-over-ip", "video-wall"], key).toContain(expectation.network);
    }
  });

  it("explains a display count the reference design does not meet, and only then", () => {
    const unexplained: string[] = [];
    const stale: string[] = [];
    for (const key of referenced) {
      const fit = fitFor(key);
      const stated = Boolean(spaceExpectation(...(key.split("/") as [string, string]))!.countNote);
      if (fit.displaysDiffer && !stated) unexplained.push(`${key}: ${fit.referenceDisplays} in the design, ${fit.displays} expected`);
      if (!fit.displaysDiffer && stated) stale.push(key);
    }
    expect({ unexplained, stale }).toEqual({ unexplained: [], stale: [] });
  });

  it("explains a network the reference design does not use, and only then", () => {
    const unexplained: string[] = [];
    const stale: string[] = [];
    for (const key of referenced) {
      const fit = fitFor(key);
      const stated = Boolean(spaceExpectation(...(key.split("/") as [string, string]))!.networkNote);
      if (fit.networkDiffers && !stated) unexplained.push(`${key}: ${fit.referenceNetwork} in the design, ${fit.network} expected`);
      if (!fit.networkDiffers && stated) stale.push(key);
    }
    expect({ unexplained, stale }).toEqual({ unexplained: [], stale: [] });
  });
});
