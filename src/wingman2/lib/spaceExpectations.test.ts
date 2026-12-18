import { describe, expect, it } from "vitest";
import { DISCOVERY_MARKETS } from "../pages/discovery/discoveryMarketContext";
import { designWorkflows, getDiscoveryRoomGuide, getDiscoveryRoomGuideAlternatives } from "../pages/discovery/discoveryRoomGuide";
import { DISPLAY_ROLES, SOURCE_FAMILIES } from "./roomRoleVocabulary";
import { roomTemplates } from "./roomTemplates";
import { DESIGNS_WITHOUT_SPACE, ROOM_FACTS, SPACE_CAPABILITIES, spaceExpectation, spaceExpectationFit } from "./spaceExpectations";

const spaceKeys = Object.keys(ROOM_FACTS).filter((key) => key.includes("/"));
const designKeys = Object.keys(ROOM_FACTS).filter((key) => !key.includes("/"));

const referenced = DISCOVERY_MARKETS.flatMap((market) => market.environments
  .filter((environment) => getDiscoveryRoomGuide(market.id, environment.id))
  .map((environment) => `${market.id}/${environment.id}`));

const fitFor = (key: string) => {
  const [marketId, environmentId] = key.split("/") as [string, string];
  const guide = getDiscoveryRoomGuide(marketId, environmentId)!;
  return spaceExpectationFit(spaceExpectation(marketId, environmentId)!, guide.template);
};

describe("space expectations", () => {
  it("states a count, a network, display roles and source families for every space", () => {
    const missing = referenced.filter((key) => !spaceExpectation(...(key.split("/") as [string, string])));
    const extra = spaceKeys.filter((key) => !referenced.includes(key));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
    for (const key of spaceKeys) {
      const expectation = ROOM_FACTS[key];
      expect(Object.keys(expectation).sort(), key).toEqual(
        expect.arrayContaining(["displays", "network", "roles", "sources"]),
      );
      expect(Object.keys(expectation).sort().filter((field) => !["displays", "network", "roles", "sources", "capabilities"].includes(field)), key).toEqual([]);
      expect(expectation.displays, key).toBeGreaterThan(0);
      expect(["local-switching", "hdbaset", "av-over-ip", "video-wall"], key).toContain(expectation.network);
      expect(expectation.roles.length, key).toBeGreaterThan(0);
      expect(expectation.sources.length, key).toBeGreaterThan(0);
      for (const role of expectation.roles) expect(DISPLAY_ROLES, key).toContain(role);
      for (const family of expectation.sources) expect(SOURCE_FAMILIES, key).toContain(family);
      for (const capability of expectation.capabilities ?? []) {
        expect(SPACE_CAPABILITIES, key).toContain(capability);
      }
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
      if (fit.missingCapabilities.length) mismatches.push(`${key}: design does not do ${fit.missingCapabilities.join(", ")} the space asks for`);
    }
    expect(mismatches).toEqual([]);
  });

  it("checks each second reference design against its own facts", () => {
    const problems: string[] = [];
    for (const templateId of designKeys) {
      const expectation = ROOM_FACTS[templateId];
      const template = roomTemplates.find(item => item.id === templateId);
      if (!template) { problems.push(`${templateId}: no such design`); continue; }
      const fit = spaceExpectationFit(expectation, template);
      if (fit.displaysDiffer) problems.push(`${templateId}: ${fit.referenceDisplays} displays, ${fit.displays} declared`);
      if (fit.networkDiffers) problems.push(`${templateId}: ${fit.referenceNetwork} design, ${fit.network} declared`);
      if (fit.missingRoles.length) problems.push(`${templateId}: no ${fit.missingRoles.join(", ")} display`);
      if (fit.missingSources.length) problems.push(`${templateId}: no ${fit.missingSources.join(", ")} source`);
    }
    expect(problems).toEqual([]);
  });

  it("fails a design that meets the count and network but serves another room", () => {
    const living = roomTemplates.find((template) => template.id === "residential-media-matrix")!;
    const fit = spaceExpectationFit(spaceExpectation("corporate", "huddle")!, living);
    expect(fit.displaysDiffer).toBe(false);
    expect(fit.networkDiffers).toBe(false);
    expect(fit.missingRoles).toEqual(["participant"]);
    expect(fit.extraRoles).toEqual(["audience"]);
    expect(fit.missingSources).toEqual(["laptop"]);
    expect(fit.extraSources).toEqual(["media-player"]);
  });

  it("fails a design that lacks the capability the space's own words settle", () => {
    const store = spaceExpectation("retail", "store")!;
    const podcast = roomTemplates.find((template) => template.id === "broadcast-podcast-content-studio-ndi-networkhd500")!;
    const fit = spaceExpectationFit(store, podcast);
    expect(fit.missingCapabilities).toEqual(["signage"]);
  });

  it("declares the roles and source families on every design it compares", () => {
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

  it("names every reference design no space reaches", () => {
    const reachable = new Set<string>();
    for (const market of DISCOVERY_MARKETS) {
      for (const environment of market.environments) {
        const guide = getDiscoveryRoomGuide(market.id, environment.id);
        if (guide) reachable.add(guide.template.id);
        for (const alternative of getDiscoveryRoomGuideAlternatives(market.id, environment.id)) reachable.add(alternative.template.id);
      }
    }
    const unidentified = roomTemplates
      .filter((template) => !reachable.has(template.id) && !DESIGNS_WITHOUT_SPACE.includes(template.id))
      .map((template) => template.id);
    const stale = DESIGNS_WITHOUT_SPACE.filter((id) => reachable.has(id) || !roomTemplates.some((template) => template.id === id));
    expect({ unidentified, stale }).toEqual({ unidentified: [], stale: [] });
  });

  it("starts the meeting walk from the second design once a rep picks it", () => {
    const primary = getDiscoveryRoomGuide("corporate", "meeting")!;
    const chosen = getDiscoveryRoomGuide("corporate", "meeting", "corporate-boardroom-laptop-first-matrix")!;
    expect(chosen.template.id).toBe("corporate-boardroom-laptop-first-matrix");
    expect(chosen.template.id).not.toBe(primary.template.id);
    const outputs = chosen.template.concept?.outputs ?? [];
    expect(outputs.reduce((total, output) => total + output[1], 0)).toBe(2);
  });

  it("changes the meeting questions once a rep picks the laptop-first design", () => {
    const primary = getDiscoveryRoomGuide("corporate", "meeting")!;
    const chosen = getDiscoveryRoomGuide("corporate", "meeting", "corporate-boardroom-laptop-first-matrix")!;
    const key = "source-device-workflows";
    expect(chosen.questions[key]?.typical).not.toBe(primary.questions[key]?.typical);
    expect(chosen.questions[key]?.typical).toMatch(/no room computer/i);
    expect(chosen.questions[key]?.options).toEqual(["user-laptops"]);
    expect(primary.questions[key]?.options).toContain("room-pc-uc-source");
  });

  // A switched USB host can serve two laptops, so only a named room computer
  // makes the answer one the schedule has to carry.
  const roomComputerOptions = /^(room-pc-uc-source|room-pc-uc)$/;
  const namesComputer = /comput|room pc|\bpc\b|uc appliance/i;
  const saysNoRoomComputer = /no room computer/i;

  it("offers no room computer on a design whose schedule lists none", () => {
    const problems: string[] = [];
    for (const key of spaceKeys) {
      const [marketId, environmentId] = key.split("/") as [string, string];
      const primary = getDiscoveryRoomGuide(marketId, environmentId);
      const guides = [...(primary ? [primary] : []), ...getDiscoveryRoomGuideAlternatives(marketId, environmentId)];
      for (const guide of guides) {
        const { template } = guide;
        const hasComputer = (template.concept?.sources ?? []).some((source) => namesComputer.test(String(source[0])))
          || template.bom.some((row) => namesComputer.test(row.description));
        if (hasComputer) continue;
        const offered = [
          ...(guide.questions["source-device-workflows"]?.options ?? []),
          ...(guide.questions.usb?.options ?? []),
        ].filter((option) => roomComputerOptions.test(option));
        if (offered.length) problems.push(`${template.id}: offers ${offered.join(", ")} but lists no computer`);
        const guidance = designWorkflows[template.id];
        if (guidance && !Object.values(guidance).some((entry) => saysNoRoomComputer.test(entry.typical))) {
          problems.push(`${template.id}: the guidance does not say the design has no room computer`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
