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
  it("states a display count and a network for every space, and nothing else", () => {
    const missing = referenced.filter((key) => !spaceExpectation(...(key.split("/") as [string, string])));
    const extra = Object.keys(SPACE_EXPECTATIONS).filter((key) => !referenced.includes(key));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
    for (const [key, expectation] of Object.entries(SPACE_EXPECTATIONS)) {
      expect(Object.keys(expectation).sort(), key).toEqual(["displays", "network"]);
      expect(expectation.displays, key).toBeGreaterThan(0);
      expect(["local-switching", "hdbaset", "av-over-ip", "video-wall"], key).toContain(expectation.network);
    }
  });

  it("meets both stated facts in the design that starts every space", () => {
    const mismatches: string[] = [];
    for (const key of referenced) {
      const fit = fitFor(key);
      if (fit.displaysDiffer) {
        mismatches.push(`${key}: ${fit.referenceDisplays} displays in the design, ${fit.displays} expected`);
      }
      if (fit.networkDiffers) {
        mismatches.push(`${key}: ${fit.referenceNetwork} in the design, ${fit.network} expected`);
      }
    }
    expect(mismatches).toEqual([]);
  });
});
