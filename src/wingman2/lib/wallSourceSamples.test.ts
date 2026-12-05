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
  residential: "events",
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
  Residential: "events",
  Venue: "events",
  Transport: "traffic",
};

// Every authored Government and Residential room, not just the vertical
// default. Control, situation and incident rooms deliberately depart from the
// Government fallback, as does the home office from the Residential one.
const authoredRoomSets: Record<string, WallSourceSampleSet> = {
  "government-control-room-networkhd600": "operations",
  "government-security-command-nhd100-bridge": "operations",
  "government-situation-control-room-nhd600": "operations",
  "government-council-chamber-hybrid-streaming": "corporate",
  "government-courtroom-hearing-room-matrix": "corporate",
  "government-emergency-briefing-room-networkhd500": "operations",
  "residential-media-matrix": "events",
  "residential-multiroom-entertainment-matrix": "events",
  "residential-home-office-byod": "corporate",
};

const discoveryRows = DISCOVERY_MARKETS.map(({ id }) => [id, discoverySampleSets[id]] as const);
const templateVerticals = [...new Set([...TEMPLATE_MARKETS, ...roomTemplates.map(({ vertical }) => vertical)])];
const templateRows = templateVerticals.map((vertical) => [vertical, templateSampleSets[vertical]] as const);
const authoredRooms = roomTemplates.filter(({ vertical }) => vertical === "Government" || vertical === "Residential");
const authoredRoomRows = authoredRooms.map((template) => [template.id, authoredRoomSets[template.id]] as const);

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

  it("has a decision for every authored Government and Residential room", () => {
    expect(authoredRooms.map(({ id }) => id).sort()).toEqual(Object.keys(authoredRoomSets).sort());
  });

  it.each(authoredRoomRows)("maps authored room %s to %s", (id, expected) => {
    const template = authoredRooms.find((room) => room.id === id)!;
    expect(wallSamplesForRoom(template.vertical, template.name)).toBe(expected);
  });

  it("keeps named control, situation and incident rooms ahead of the government fallback", () => {
    expect(wallSamplesForRoom("government", "Government Control Suite — Ten-Feed Display Routing")).toBe("operations");
    expect(wallSamplesForRoom("government", "Security Command Room — Approved VMS Display Feeds")).toBe("operations");
    expect(wallSamplesForRoom("government", "Situation Room — Twelve-Feed Operational Wall")).toBe("operations");
    expect(wallSamplesForRoom("government", "Incident Briefing Room — Five-Feed Local Matrix")).toBe("operations");
  });

  it("keeps civic presentation rooms on the corporate set", () => {
    expect(wallSamplesForRoom("government", "Council Chamber — Local Presentation and Public Record")).toBe("corporate");
    expect(wallSamplesForRoom("government", "Courtroom — Controlled Evidence Presentation")).toBe("corporate");
  });

  it("recognises home entertainment and home office rooms without a market fallback", () => {
    expect(wallSamplesForRoom("", "Residential Media Room — Local Source Selection")).toBe("events");
    expect(wallSamplesForRoom("", "Multiroom Home — Four Entertainment Destinations")).toBe("events");
    expect(wallSamplesForRoom("", "Home cinema")).toBe("events");
    expect(wallSamplesForRoom("", "Home Office — Single-Screen Video Meetings")).toBe("corporate");
  });
});
