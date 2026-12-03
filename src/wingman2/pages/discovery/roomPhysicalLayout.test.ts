import { describe, expect, it } from "vitest";
import { buildSystemDesign } from "../../lib/discoverySystemDesign";
import { normaliseProjectTopology, suggestProjectRouteTransport } from "../../lib/projectTopology";
import { projectTopologyEvidenceLines, projectTopologyLongestRun } from "../../lib/projectTopologyReview";
import { changeRouteLength, placeRoomDeviceUnit } from "./roomPhysicalLayout";

const topology = normaliseProjectTopology({
  locations: [
    { id: "rack", name: "Equipment rack", type: "room-rack" },
    { id: "front", name: "Front wall", type: "display-wall" },
    { id: "rear", name: "Rear wall", type: "display-wall" },
  ],
  devices: [
    { id: "source", name: "Room PC", locationId: "rack" },
    { id: "display", name: "Display", quantity: 2, locationId: "front" },
  ],
  connections: [
    { id: "front-feed", fromDeviceId: "source", toDeviceId: "display", services: ["video"],
      transport: "hdmi", lengthMetres: 4, lengthMode: "confirmed", status: "confirmed" },
    { id: "second-feed", fromDeviceId: "source", toDeviceId: "display", toUnit: 2, services: ["video"],
      transport: "hdmi", lengthMetres: 5, lengthMode: "confirmed", status: "confirmed" },
  ],
});

describe("physical positions and cable estimates", () => {
  it("reopens only the routes that reach the moved unit and carries its position into the route evidence", () => {
    const moved = normaliseProjectTopology(placeRoomDeviceUnit(topology, "display", 2, "rear"));
    expect(moved.devices[1].unitLocationIds).toEqual({ 2: "rear" });
    expect(moved.connections[0]).toEqual(topology.connections[0]);
    expect(moved.connections[1]).toMatchObject({ lengthMode: "unknown", status: "unknown", generatedByDiscovery: false });
    expect(moved.connections[1].lengthMetres).toBeUndefined();
    expect(projectTopologyLongestRun(moved)).toBe(4);
    expect(projectTopologyEvidenceLines(moved)[1]).toContain("Display · unit 2 · input to confirm (Rear wall)");
  });

  it("preserves a legacy measurement when the existing placement is confirmed", () => {
    expect(placeRoomDeviceUnit(topology, "display", 1, "front").connections[0]).toEqual(topology.connections[0]);
  });

  it("sizes video extension from the installed video routes and counts only segments that need it", () => {
    const [shortVideo, other] = topology.connections;
    const usb = { ...other, transport: "usb-extender" as const, services: ["usb-3" as const], lengthMetres: 80 };
    const brief = { savedAt: "", roomModel: { sourceCount: "2", displayCount: "2", longestRun: "80 m" },
      topology: { ...topology, connections: [shortVideo, usb] } };
    expect(buildSystemDesign(brief).slots.some(slot => slot.kind === "extension")).toBe(false);
    const extended = { ...shortVideo, transport: "hdbaset-3" as const, lengthMetres: 24 };
    const design = buildSystemDesign({ ...brief, topology: { ...topology, connections: [extended, usb] } });
    expect(design.slots.find(slot => slot.kind === "extension")).toMatchObject({
      quantity: 1, cableRoute: { transport: "hdbaset-3", reach: 24 },
    });
  });

  it("offers a provisional transport for the new estimate and keeps ambiguous or unmeasured paths open", () => {
    const route = topology.connections[0];
    const edited = { ...route, ...changeRouteLength(route, "24") };
    expect(edited).toMatchObject({ lengthMode: "estimated", status: "assumed", lengthMetres: 24 });
    expect(suggestProjectRouteTransport(edited)).toBe("hdbaset-3");
    expect(suggestProjectRouteTransport({ ...edited, services: ["video", "usb-3"] })).toBe("unknown");
    expect(suggestProjectRouteTransport({ ...edited, ...changeRouteLength(edited, "") })).toBe("unknown");
  });
});
