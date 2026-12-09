import { describe, expect, it } from "vitest";
import { DISCOVERY_MARKETS } from "../pages/discovery/discoveryMarketContext";
import { getDiscoveryRoomGuide } from "../pages/discovery/discoveryRoomGuide";
import { DISPLAY_ROLES, SOURCE_FAMILIES } from "./roomRoleVocabulary";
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
  it("states a count and network for every space, and roles or sources only in the shared words", () => {
    const missing = referenced.filter((key) => !spaceExpectation(...(key.split("/") as [string, string])));
    const extra = Object.keys(SPACE_EXPECTATIONS).filter((key) => !referenced.includes(key));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
    for (const [key, expectation] of Object.entries(SPACE_EXPECTATIONS)) {
      expect(Object.keys(expectation).sort(), key).toEqual(
        expect.arrayContaining(["displays", "network"]),
      );
      expect(Object.keys(expectation).sort().filter((field) => !["displays", "network", "roles", "sources"].includes(field)), key).toEqual([]);
      expect(expectation.displays, key).toBeGreaterThan(0);
      expect(["local-switching", "hdbaset", "av-over-ip", "video-wall"], key).toContain(expectation.network);
      for (const role of expectation.roles ?? []) expect(DISPLAY_ROLES, key).toContain(role);
      for (const family of expectation.sources ?? []) expect(SOURCE_FAMILIES, key).toContain(family);
    }
  });

  it("meets the count, network, roles and sources it states", () => {
    const mismatches: string[] = [];
    for (const key of referenced) {
      const fit = fitFor(key);
      if (fit.displaysDiffer) {
        mismatches.push(`${key}: ${fit.referenceDisplays} displays in the design, ${fit.displays} expected`);
      }
      if (fit.networkDiffers) {
        mismatches.push(`${key}: ${fit.referenceNetwork} in the design, ${fit.network} expected`);
      }
      if (fit.missingRoles.length) mismatches.push(`${key}: design has no ${fit.missingRoles.join(", ")} display`);
      if (fit.extraRoles.length) mismatches.push(`${key}: design adds ${fit.extraRoles.join(", ")} display the space does not name`);
      if (fit.missingSources.length) mismatches.push(`${key}: design has no ${fit.missingSources.join(", ")} source`);
      if (fit.extraSources.length) mismatches.push(`${key}: design adds a ${fit.extraSources.join(", ")} source the space does not name`);
    }
    expect(mismatches).toEqual([]);
  });

  it("declares the roles and sources on the design whenever the space states them", () => {
    const undeclared: string[] = [];
    for (const key of referenced) {
      const [marketId, environmentId] = key.split("/") as [string, string];
      const expectation = spaceExpectation(marketId, environmentId)!;
      const template = getDiscoveryRoomGuide(marketId, environmentId)!.template;
      if (expectation.roles?.length && !template.concept?.roles?.length) undeclared.push(`${key}: no roles on the design`);
      if (expectation.sources?.length && !template.concept?.sourceFamilies?.length) undeclared.push(`${key}: no source families on the design`);
    }
    expect(undeclared).toEqual([]);
  });
});
