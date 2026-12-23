import { describe, expect, it } from "vitest";
import { DISCOVERY_MARKETS } from "../pages/discovery/discoveryMarketContext";
import { getDiscoveryRoomGuide } from "../pages/discovery/discoveryRoomGuide";
import { designNetwork, hintNamesAReach, hintNamesOneRoom, hintNetworkConflict } from "./spaceExpectations";

// `hintNetworkConflict` reads two directions: a reach named on a local design,
// and one room named on a distributed design. A hint that names neither is not
// judged, so a single-room space on a distributed design passes on its wording
// alone. These are the six it leaves silent; the spec fails when a seventh
// appears, and when one of these gains a direction the check can read. Only a space
// whose coverage is one room is listed: a venue area or a wider site is not
// judged here, because its hint does not have to name a reach.
const SILENT_ON_A_DISTRIBUTED_DESIGN = [
  "corporate/operations",
  "education/lecture",
  "education/esports",
  "government/control",
  "healthcare/observation",
  "venues/auditorium",
] as const;

const singleRoomCoverage = ["single-room", "single-large-room"] as const;
const neutralHint = "Check displays and sources.";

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

  it("cannot judge a hint that names neither a reach nor one room", () => {
    expect(hintNamesAReach(neutralHint)).toBe(false);
    expect(hintNamesOneRoom(neutralHint, "single-room")).toBe(false);
    expect(hintNetworkConflict(neutralHint, "single-room", "av-over-ip")).toBeUndefined();
    expect(hintNetworkConflict(neutralHint, "single-room", "local-switching")).toBeUndefined();
  });

  it("still fails a hint that names both a reach and one room", () => {
    const both = "Check the one room and the screens across the building.";
    expect(hintNamesAReach(both)).toBe(true);
    expect(hintNamesOneRoom(both, "single-room")).toBe(true);
    expect(hintNetworkConflict(both, "single-room", "av-over-ip")).toBeTruthy();
  });

  it("names every single-room space the hint check leaves silent", () => {
    const silent: string[] = [];
    for (const market of DISCOVERY_MARKETS) {
      for (const environment of market.environments) {
        const guide = getDiscoveryRoomGuide(market.id, environment.id);
        if (!guide) continue;
        const network = designNetwork(guide.template);
        if (network !== "av-over-ip") continue;
        if (!singleRoomCoverage.includes(environment.startingCoverage as (typeof singleRoomCoverage)[number])) continue;
        if (hintNamesAReach(environment.cue) || hintNamesOneRoom(environment.cue, environment.startingCoverage)) continue;
        silent.push(`${market.id}/${environment.id}`);
      }
    }
    expect(silent.sort()).toEqual([...SILENT_ON_A_DISTRIBUTED_DESIGN].sort());
  });
});
