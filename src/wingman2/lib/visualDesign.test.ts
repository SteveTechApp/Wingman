import { describe, expect, it } from "vitest";
import { decodeStoredProject } from "../features/projects/persistence/projectCodecs";
import type { StoredProject } from "../features/projects";
import { decodeVisualDesign, designMountHeight, hasDrawnCablePath, worldPoint } from "./visualDesign";
import { furnitureFootprints, typicalFurniture } from "../pages/discovery/drawings/zoneFurniture";
import { discoveryDrawingDesign } from "../pages/discovery/drawings/discoveryDrawingDesign";
import { layoutSchematic, ZONE_WIDTH } from "../pages/discovery/drawings/schematicLayout";
import { normaliseProjectTopology } from "./projectTopology";

const now = "2026-11-28T06:00:00.000Z";
const project: StoredProject = {
  id: "visual-design-fixture", name: "Lecture and overflow", owner: "Wingman",
  status: "alternative", stage: "Discovery", updated: "Just now",
  resumeTo: "/wingman/discovery", createdAt: now, updatedAt: now,
};

describe("project visual design", () => {
  it("imports individual units, their room positions and cable runs to shared infrastructure", () => {
    const topology = {
      schemaVersion: 1, mode: "advanced" as const, generatedFromDiscovery: false, createdAt: now, updatedAt: now,
      locations: [{ id: "front", type: "display-wall" as const, name: "Front wall" }, { id: "rack", type: "central-rack" as const, name: "Building rack" }],
      devices: [
        { id: "switch", name: "Matrix", category: "matrix", locationId: "rack", quantity: 1, status: "confirmed" as const, thirdParty: false, sku: "MX-0402-MST-V2" },
        { id: "display", name: "Display", category: "display", signalRole: "destination" as const, locationId: "front", quantity: 2, status: "confirmed" as const, thirdParty: true },
      ],
      connections: [
        { id: "run", fromDeviceId: "switch", toDeviceId: "display", toUnit: 2,
          services: ["video" as const], transport: "hdmi" as const, status: "confirmed" as const, lengthMode: "confirmed" as const, lengthMetres: 22 },
      ],
      roomPlan: {
        dimensions: { width: 12, depth: 10, height: 4 },
        placements: [{ deviceId: "display", unit: 2, locationId: "front", x: 3, y: 5, z: 2 }],
        paths: [{ connectionId: "run", endpoints: '["switch",1,"display",2]', slackMetres: 0, waypoints: [{ x: 6, y: 5, z: 3, label: "Tray" }] }],
      },
    };
    const design = discoveryDrawingDesign({ ...project, discoveryBrief: { topology } });
    expect(design.zones).toMatchObject([{ width: 12, depth: 10, height: 4 }, { name: "Building rack", kind: "rack", x: 14 }]);
    expect(design.devices).toMatchObject([
      { id: "switch:1", sku: "MX-0402-MST-V2" }, { id: "display:1", schematicLocation: "Front wall", schematicRole: "output" },
      { id: "display:2", x: 3, z: 5, elevation: 2 },
    ]);
    expect(design.runs).toMatchObject([{
      from: "switch:1", to: "display:2", length: 22, measured: true,
      waypoints: [{ x: 6, z: 5, elevation: 3, label: "Tray" }],
    }]);
    expect(decodeStoredProject({ ...project, visualDesign: JSON.parse(JSON.stringify(design)) })?.visualDesign).toEqual(design);
  });

  it("derives furniture from the brief and keeps legacy records readable", () => {
    const lecture = { ...project, discoveryBrief: { roomModel: { application: "Lecture theatre", roomOccupancy: "45 seats" } } };
    const design = discoveryDrawingDesign(lecture);
    const room = design.zones[0];
    expect(room.furniture).toEqual({ preset: "theatre", seats: 45, lectern: true, rack: false });
    expect(furnitureFootprints(room).filter(({ kind }) => kind === "chair")).toHaveLength(45);

    const saved = decodeStoredProject({ ...lecture, visualDesign: { ...design, zones: [
      { ...room, furniture: typicalFurniture("empty") },
      { ...room, id: "overflow", kind: "overflow", furniture: typicalFurniture("classroom") },
      { ...room, id: "rack", kind: "rack", furniture: undefined },
    ] } })!;
    expect(saved.visualDesign!.zones[0].furniture?.preset).toBe("empty");
    expect(saved.visualDesign!.zones).toHaveLength(3);
    expect(discoveryDrawingDesign(saved).zones.map((zone) => zone.furniture?.preset)).toEqual(["theatre"]);
    const tabletop = discoveryDrawingDesign({ ...lecture, discoveryBrief: {
      ...lecture.discoveryBrief, discoveryAnswers: { "room-layout": "U-shaped tables" },
    } });
    expect(tabletop.zones[0].furniture).toMatchObject({ preset: "u-shape", seats: 45 });
  });

  it.each(["boardroom", "u-shape", "classroom", "theatre", "cabaret"] as const)("keeps %s furniture inside its room", (preset) => {
    const room = discoveryDrawingDesign(project).zones[0];
    const furniture = { ...typicalFurniture(preset), seats: 53, lectern: true, rack: true };
    const items = furnitureFootprints({ ...room, furniture });
    expect(items.filter(({ kind }) => kind === "chair")).toHaveLength(53);
    expect(items.every((item) => item.x >= 0 && item.x + item.width <= room.width &&
      item.z >= 0 && item.z + item.depth <= room.depth && item.height <= room.height)).toBe(true);
  });

  it("wraps equipment rotation and accepts older equipment without an angle", () => {
    const design = discoveryDrawingDesign(project);
    const device = { zoneId: "room", name: "Display", category: "display", x: 1, z: 2, elevation: 1 };
    const saved = decodeVisualDesign({ ...design, devices: [
      { ...device, id: "legacy" }, { ...device, id: "left", rotation: -45 },
      { ...device, id: "right", rotation: 390 },
    ] });
    expect(saved?.devices.map((item) => item.rotation)).toEqual([undefined, 315, 30]);
  });

  it("drops stranded routes and clears measured status while length is open", () => {
    const design = discoveryDrawingDesign(project);
    const room = design.zones[0];
    const device = { zoneId: room.id, name: "Display", category: "display", x: 20, z: 5, elevation: 2 };
    expect(decodeVisualDesign({ ...design, devices: [{ ...device, id: "a" }, { ...device, id: "b" }], runs: [
      { id: "valid", from: "a", to: "b", measured: true, transport: "unsupported" }, { id: "orphan", from: "a", to: "missing" },
    ] })).toMatchObject({ devices: [{ id: "a", x: 8 }, { id: "b", x: 8 }], runs: [{ id: "valid", transport: "unknown", measured: false }] });
  });

  it("draws location blocks in signal order and separates direct, parallel and cross-sheet cable tracks", () => {
    const design = decodeVisualDesign({
      ...discoveryDrawingDesign(project),
      devices: [
        { id: "screen", zoneId: "room", name: "Display", schematicLocation: "Wall" },
        { id: "matrix", zoneId: "room", name: "HDMI matrix", schematicLocation: "Rack" },
        { id: "pc", zoneId: "room", name: "Room PC", schematicLocation: "Table" },
        { id: "panel", zoneId: "room", name: "Control panel", schematicLocation: "Table", schematicRole: "input" },
      ],
      runs: [
        { id: "direct", from: "pc", to: "matrix", transport: "hdmi", fromPort: "HDMI OUT", toPort: "HDMI IN" },
        { id: "parallel", from: "pc", to: "matrix", transport: "usb-data" },
        { id: "cross", from: "pc", to: "screen", transport: "unknown" },
        { id: "reverse", from: "screen", to: "matrix", transport: "rs232" },
        { id: "local", from: "pc", to: "panel", transport: "hdmi" },
      ],
    })!;
    const sheet = layoutSchematic(design);
    expect(sheet.bands.map(({ blocks }) => blocks.map(({ name, nodes }) => [name, nodes.map(({ device }) => device.id)])))
      .toEqual([[["Table", ["pc", "panel"]]], [["Rack", ["matrix"]]], [["Wall", ["screen"]]]]);
    const [direct, parallel, cross, reverse, local] = sheet.routes;
    expect(direct.points[0]).toMatchObject({ tag: "C01", port: "HDMI OUT" });
    expect(direct.points.at(-1)).toMatchObject({ tag: "C01", port: "HDMI IN" });
    expect(direct.points[1].x).not.toBe(parallel.points[1].x);
    expect(direct.color).not.toBe(parallel.color);
    expect(reverse.targetSide).toBe("right");
    expect(local.points).toHaveLength(4);
    const lowestBlock = Math.max(...sheet.bands.flatMap(({ blocks }) => blocks.map(({ y, height }) => y + height)));
    expect(cross.points[2].y).toBeGreaterThan(lowestBlock);
    expect(cross.points[3].y).toBe(cross.points[2].y);
    expect(cross.points[1].x).toBeGreaterThan(sheet.bands[0].x + ZONE_WIDTH);
    for (const { points } of sheet.routes) {
      expect(points.slice(1).every((point, index) => point.x === points[index].x || point.y === points[index].y)).toBe(true);
    }
    expect(sheet.legend.map(({ label }) => label)).toEqual(["HDMI", "USB data cable", "Transport open", "RS-232"]);
    const edited = decodeVisualDesign({ ...design, runs: [
      design.runs[2], { id: "new", from: "matrix", to: "screen", transport: "hdmi" },
    ] })!;
    expect(layoutSchematic(edited).routes.map(({ tag }) => tag)).toEqual(["C03", "C06"]);
  });

  it("maps survey dimensions, named rack units and ordered room-planner geometry to the same drawing record", () => {
    const topology = normaliseProjectTopology({
      locations: [
        { id: "room-rack", name: "Lectern rack", type: "room-rack", rackUnits: 18 },
        { id: "wall", name: "Display wall", type: "display-wall", roomId: "lecture-hall" },
      ],
      devices: [
        { id: "matrix", locationId: "room-rack", name: "Matrix", quantity: 1,
          unitRackMounts: { 1: { unit: 7, height: 2, side: "left", locationId: "room-rack" } },
          ports: [{ id: "p1", direction: "output", name: "HDMI OUT 1" }] },
        { id: "panel", locationId: "wall", name: "Display", quantity: 2,
          ports: [{ id: "p2", direction: "input", name: "HDMI 2" }] },
      ],
      connections: [
        { id: "confirmed", fromDeviceId: "matrix", toDeviceId: "panel", toUnit: 1, fromPort: "p1", toPort: "p2", transport: "hdmi",
          lengthMode: "confirmed", lengthMetres: 19, estimateReason: "Surveyed through the ceiling tray" },
        { id: "open", fromDeviceId: "matrix", toDeviceId: "panel", toUnit: 2, transport: "hdmi", lengthMode: "unknown" },
      ],
      roomPlan: {
        dimensions: { width: 12, depth: 10, height: 4 },
        placements: [
          { deviceId: "matrix", unit: 1, locationId: "room-rack", x: 8, y: 2, z: 3.2 },
          { deviceId: "panel", unit: 1, locationId: "wall", x: 6, y: 0.5, z: 1.6 },
        ],
        paths: [{ connectionId: "confirmed", endpoints: '["matrix",1,"panel",1]', slackMetres: 2,
          waypoints: [{ x: 8, y: 4, z: 3.5, label: "Ceiling tray" }, { x: 6, y: 4, z: 3.5, label: "Tray bend" }] }],
      },
    });
    const design = discoveryDrawingDesign({ ...project, discoveryBrief: { savedAt: now, topology } });
    const [rackDevice, panel, unplaced] = design.devices;
    const rack = design.zones.find(({ id }) => id === rackDevice.zoneId)!;
    expect(rack).toMatchObject({ kind: "rack", rackUnits: 18, positionOpen: true });
    expect(rackDevice.rackMount).toEqual({ unit: 7, height: 2, side: "left" });
    expect(worldPoint(rackDevice, rack)).toMatchObject({ x: 8, z: 2 });
    expect(designMountHeight(rackDevice)).toBe(3.2);
    expect(panel).toMatchObject({ zoneId: "room", schematicLocation: "Display wall" });
    expect(unplaced.positionOpen).toBe(true);
    expect(design.runs[0]).toMatchObject({ fromPort: "HDMI OUT 1", toPort: "HDMI 2", length: 19, measured: true, slackMetres: 2,
      lengthBasis: "Surveyed through the ceiling tray", waypoints: [{ label: "Ceiling tray" }, { label: "Tray bend" }] });
    expect(design.runs.map(hasDrawnCablePath)).toEqual([true, false]);
    const cleared = normaliseProjectTopology({ ...topology,
      locations: topology.locations.map((item) => ({ ...item, rackUnits: undefined })),
      devices: topology.devices.map((item) => ({ ...item, unitRackMounts: undefined })), roomPlan: undefined,
    });
    const refreshed = discoveryDrawingDesign({ ...project, visualDesign: design, discoveryBrief: { topology: cleared } });
    expect(refreshed.zones.find(({ id }) => id === rack.id)?.rackUnits).toBeUndefined();
    expect(refreshed.devices[0].rackMount).toBeUndefined();
    expect(refreshed.devices[0].positionOpen).toBe(true);
    expect(hasDrawnCablePath(refreshed.runs[0])).toBe(false);
  });

  it("regenerates from the saved Discovery fields even when a legacy independent drawing exists", () => {
    const base = { ...project, discoveryBrief: { savedAt: now, discoveryAnswers: { "room-width": "10", "room-length": "14", "room-height": "3.5" } } };
    const original = discoveryDrawingDesign(base);
    expect(original.zones[0]).toMatchObject({ width: 10, depth: 14, height: 3.5, surveyDimensions: true });
    const visualDesign = decodeVisualDesign({ ...original, devices: [{ id: "legacy", zoneId: "room", name: "Legacy layout device" }] })!;
    const changed = { ...base, visualDesign, discoveryBrief: {
      roomModel: { roomDimensions: "Length: 15 m · Width: 9 m · Height: 4 m · Room notes: rows" },
    } };
    const revised = discoveryDrawingDesign(changed);
    expect(revised.zones[0]).toMatchObject({ width: 9, depth: 15, height: 4, surveyDimensions: true });
    expect(revised.devices).toEqual([]);
    expect(decodeStoredProject(changed)?.visualDesign?.devices[0]?.name).toBe("Legacy layout device");
  });
});
