import { describe, expect, it } from "vitest";
import { DISCOVERY_MARKETS } from "../pages/discovery/discoveryMarketContext";
import { roomTemplates } from "./roomTemplates";
import { TEMPLATE_MARKETS } from "./templateMarkets";
import { wallSamplesForRoom, type WallSourceSampleSet } from "./wallSourceSamples";

const discoverySampleSets: Record<string, WallSourceSampleSet | undefined> = {
  corporate: "corporate",
  education: "education",
  government: "corporate",
  emergency: "operations",
  energy: "operations",
  manufacturing: "operations",
  healthcare: "healthcare",
  hospitality: "hospitality",
  retail: "retail",
  transport: "traffic",
  venues: "events",
  broadcast: "events",
  residential: "hospitality",
  other: undefined,
};

const templateSampleSets: Record<string, WallSourceSampleSet> = {
  Corporate: "corporate",
  Education: "education",
  Government: "corporate",
  "Emergency Services": "operations",
  "Energy / Oil & Gas": "operations",
  "Manufacturing / Logistics": "operations",
  Healthcare: "healthcare",
  Hospitality: "hospitality",
  Retail: "retail",
  "Sports & Leisure": "sports",
  "House of Worship": "events",
  "Control Rooms": "operations",
  Transportation: "traffic",
  "Broadcast / Media": "events",
  Residential: "hospitality",
  Venue: "events",
  Transport: "traffic",
};

const discoveryRows = DISCOVERY_MARKETS.map(({ id }) => [id, discoverySampleSets[id]] as const);
const templateVerticals = [...new Set([...TEMPLATE_MARKETS, ...roomTemplates.map(({ vertical }) => vertical)])];
const templateRows = templateVerticals.map((vertical) => [vertical, templateSampleSets[vertical]] as const);

describe("wall sample sets by market", () => {
  it("has a decision for every Discovery market", () => {
    expect(Object.keys(discoverySampleSets).sort()).toEqual(DISCOVERY_MARKETS.map(({ id }) => id).sort());
  });

  it.each(discoveryRows)("maps Discovery market %s to %s", (market, expected) => {
    expect(wallSamplesForRoom(market, "")).toBe(expected);
  });

  it("has a decision for every template vertical", () => {
    expect(Object.keys(templateSampleSets).sort()).toEqual([...templateVerticals].sort());
  });

  it.each(templateRows)("maps template vertical %s to %s", (vertical, expected) => {
    expect(wallSamplesForRoom(vertical, "")).toBe(expected);
  });

  it("keeps named control rooms ahead of the government fallback", () => {
    expect(wallSamplesForRoom("government", "Government Control Suite — Ten-Feed Display Routing")).toBe("operations");
    expect(wallSamplesForRoom("government", "Situation Room — Twelve-Feed Operational Wall")).toBe("operations");
  });
});
