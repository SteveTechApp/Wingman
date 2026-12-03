import { describe, expect, it } from "vitest";
import type { StoredProject } from "../data/projectStore";
import { compileDesignProposal } from "./designProposal";
import {
  applyRoomCableEstimate, placeRoomUnit, roomCableEstimate, roomDevicePoint, updateRoomCablePath, updateRoomPlan,
} from "./projectRoomGeometry";
import { createBlankProjectTopology, normaliseProjectTopology, type ProjectTopology } from "./projectTopology";

function room(): ProjectTopology {
  const topology = createBlankProjectTopology();
  topology.locations = [{ id: "inside", name: "Room", type: "room-rack" }];
  topology.devices = ["Rack", "Display"].map((name) => ({
    id: name, name, category: name, quantity: name === "Display" ? 2 : 1,
    locationId: "inside", status: "assumed", thirdParty: true,
  }));
  topology.connections = [{ id: "run", fromDeviceId: "Rack", toDeviceId: "Display", toUnit: 2,
    services: ["video"], transport: "hdmi", lengthMode: "unknown", status: "unknown" }];
  let planned = updateRoomPlan(topology, { dimensions: { width: 8, depth: 6, height: 3 }, placements: [], paths: [] });
  planned = placeRoomUnit(planned, planned.devices[0], 1, { x: 1, y: 2, z: 0.5 });
  planned = placeRoomUnit(planned, planned.devices[1], 1, { x: 2, y: 3, z: 1 });
  planned = placeRoomUnit(planned, planned.devices[1], 2, { x: 7, y: 4, z: 1.5 });
  return updateRoomCablePath(planned, planned.connections[0], {
    waypoints: [{ x: 1, y: 2, z: 3, label: "Riser" }, { x: 7, y: 4, z: 3, label: "Ceiling tray" }],
    slackMetres: 1.5,
  });
}

describe("room geometry", () => {
  it("counts the horizontal, vertical and slack lengths for the actual cabled unit", () => {
    const topology = room();
    expect(roomCableEstimate(topology.roomPlan!, topology.connections[0])).toEqual({ runMetres: 12, slackMetres: 1.5, totalMetres: 13.5 });
    const applied = applyRoomCableEstimate(topology, topology.connections[0]);
    const reopened = normaliseProjectTopology(JSON.parse(JSON.stringify(applied)));
    expect(roomDevicePoint(reopened.roomPlan!, "Display", 2)).toMatchObject({ x: 7, y: 4, z: 1.5 });
    expect(reopened.connections[0]).toMatchObject({ lengthMetres: 13.5, lengthMode: "estimated", generatedByDiscovery: false });

    const project: StoredProject = {
      id: "project", name: "Room", owner: "Rep", stage: "Discovery", status: "recommended",
      updated: "Just now", resumeTo: "/wingman/discovery", createdAt: topology.createdAt, updatedAt: topology.updatedAt,
      discoveryBrief: { topology: reopened },
    };
    expect(compileDesignProposal(project).recordedCableRoutes?.join(" ")).toMatch(/Rack.*Display · unit 2.*13\.5 m estimated.*Ceiling tray/);
  });

  it("updates an applied estimate on placement changes and keeps the site survey length", () => {
    const topology = room();
    const applied = applyRoomCableEstimate(topology, topology.connections[0]);
    const moved = placeRoomUnit(applied, applied.devices[0], 1, { x: 0, y: 2, z: 0.5 });
    expect(moved.connections[0].lengthMetres).toBe(14.5);

    const measured = normaliseProjectTopology({ ...moved, connections: [{ ...moved.connections[0], lengthMode: "confirmed", lengthMetres: 16 }] });
    const movedAfterSurvey = placeRoomUnit(measured, measured.devices[0], 1, { x: 2, y: 2, z: 0.5 });
    expect(movedAfterSurvey.connections[0]).toMatchObject({ lengthMode: "confirmed", lengthMetres: 16 });
    expect(applyRoomCableEstimate(movedAfterSurvey, movedAfterSurvey.connections[0])).toBe(movedAfterSurvey);
  });

  it("clears an applied length when an endpoint leaves the room or the cable is rerouted to a different unit", () => {
    const topology = room();
    const applied = applyRoomCableEstimate(topology, topology.connections[0]);
    const resized = updateRoomPlan(applied, { ...applied.roomPlan!, dimensions: { width: 5, depth: 5, height: 3 } });
    expect(resized.connections[0]).toMatchObject({ lengthMode: "unknown", lengthMetres: undefined });
    const unitChanged = normaliseProjectTopology({ ...applied, connections: [{ ...applied.connections[0], toUnit: 1 }] });
    expect(unitChanged.roomPlan?.paths).toEqual([]);
    expect(unitChanged.connections[0]).toMatchObject({ lengthMode: "unknown", lengthMetres: undefined });
  });

  it("retains a manual estimate when a placed device changes", () => {
    const topology = room();
    const applied = applyRoomCableEstimate(topology, topology.connections[0]);
    const manual = normaliseProjectTopology({ ...applied, connections: [{ ...applied.connections[0], lengthMetres: 19 }] });
    const moved = placeRoomUnit(manual, manual.devices[0], 1, { x: 2, y: 2, z: 0.5 });
    expect(moved.connections[0]).toMatchObject({ lengthMode: "estimated", lengthMetres: 19 });
    expect(moved.roomPlan?.paths[0].appliedMetres).toBeUndefined();
  });
});
