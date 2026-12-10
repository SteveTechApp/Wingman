import { describe, expect, it } from "vitest";
import { DISCOVERY_MARKETS } from "../pages/discovery/discoveryMarketContext";
import { getDiscoveryRoomGuide } from "../pages/discovery/discoveryRoomGuide";
import { designNetwork, hintNetworkConflict } from "./spaceExpectations";

describe("space hint and design network", () => {
  it("keeps every space's purpose hint in step with its design's network", () => {
    const problems: string[] = [];
    for (const market of DISCOVERY_MARKETS) {
      for (const environment of market.environments) {
        const guide = getDiscoveryRoomGuide(market.id, environment.id);
        if (!guide) continue;
        const conflict = hintNetworkConflict(environment.cue, environment.startingCoverage, designNetwork(guide.template));
        if (conflict) problems.push(`${market.id}/${environment.id}: ${conflict}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("fails a hint that names one small room on a distributed design", () => {
    expect(hintNetworkConflict("Check the one room and its display.", "single-room", "av-over-ip")).toBeTruthy();
    expect(hintNetworkConflict("Check the display and its source.", "single-small-room", "av-over-ip")).toBeTruthy();
    expect(hintNetworkConflict("Check the one room and its display.", "single-room", "local-switching")).toBeUndefined();
  });

  it("fails a hint that names a reach across a building on a local design", () => {
    expect(hintNetworkConflict("Check screens across floors.", "building-wide", "local-switching")).toBeTruthy();
    expect(hintNetworkConflict("Check distribution to every room.", "multi-room", "local-switching")).toBeTruthy();
    expect(hintNetworkConflict("Check screens across floors.", "building-wide", "av-over-ip")).toBeUndefined();
  });
});
