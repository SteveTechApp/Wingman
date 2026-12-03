
import type { StoredProject } from "../../../features/projects";
import { discoverySurveyDimensions } from "../../../lib/discoverySurveyDimensions";
import { pointInRoom, roomCablePath, roomDevicePoint, roomPathPoints } from "../../../lib/projectRoomGeometry";
import { projectDeviceLocationId, type ProjectDeviceSignalRole } from "../../../lib/projectTopology";
import { isRackLocation } from "../../../lib/rackMounting";
import { decodeVisualDesign, type DesignDevice, type DesignRun, type DesignZone, type SchematicRole, type VisualDesign } from "../../../lib/visualDesign";
import { startingFurniture } from "./zoneFurniture";

const ROLES: Partial<Record<ProjectDeviceSignalRole, SchematicRole>> = {
  source: "input", destination: "output", processor: "processing", infrastructure: "processing",
};

function newZone(index: number, id: string): DesignZone {
  return { id, name: `Room ${index + 1}`, kind: "room", x: index * 10, z: 0, width: 8, depth: 6, height: 3 };
}

export function discoveryDrawingDesign(project: StoredProject): VisualDesign {
  const topology = project.discoveryBrief?.topology;
  const plan = topology?.roomPlan;
  const brief = project.discoveryBrief;
  const dimensions = plan?.dimensions ?? discoverySurveyDimensions(brief?.discoveryAnswers, brief?.roomModel?.roomDimensions);
  const room = { ...newZone(0, "room"), ...dimensions, surveyDimensions: Boolean(dimensions) };
  const zones: DesignZone[] = [room];
  const devices: DesignDevice[] = [];
  const runs: DesignRun[] = [];
  const locationZones = new Map<string, DesignZone>();
  const locations = new Map(topology?.locations.map((location) => [location.id, location]));
  for (const location of topology?.locations ?? []) {
    const isRack = isRackLocation(location.type);
    const isRemote = ["other-room", "other-floor", "other-building"].includes(location.type);
    if (!isRack && !isRemote) continue;
    const key = isRack ? location.id : location.roomId || location.id;
    const existing = locationZones.get(key);
    const zone: DesignZone = existing ?? {
      ...newZone(zones.length, `location-${key}`),
      x: Math.max(...zones.map((item) => item.x + item.width)) + 2,
      name: location.name, kind: isRack ? "rack" : "room", rackUnits: location.rackUnits,
      rackCapacityFromDiscovery: Boolean(isRack && location.rackUnits), positionOpen: true,
    };
    if (!existing) zones.push(zone);
    locationZones.set(key, zone);
    locationZones.set(location.id, zone);
  }

  function place(id: string, zone: DesignZone, name: string, category: string, sku?: string) {
    const index = devices.filter((device) => device.zoneId === zone.id).length;
    const column = index % 4;
    const row = Math.floor(index / 4);
    const entry: DesignDevice = { id, zoneId: zone.id, name, category, sku, x: zone.width * (column + 1) / 5,
      z: zone.depth * (1 - 1 / (row + 2)), elevation: 1 };
    devices.push(entry);
    return entry;
  }

  for (const device of topology?.devices ?? []) {
    for (let unit = 1; unit <= device.quantity; unit += 1) {
      const locationId = projectDeviceLocationId(device, unit);
      const location = locations.get(locationId);
      const zone = locationZones.get(locationId) ?? locationZones.get(location?.roomId ?? "") ?? room;
      const entry = place(`${device.id}:${unit}`, zone, device.quantity > 1 ? `${device.name} ${unit}` : device.name, device.category, device.sku);
      entry.discoveryOwned = true;
      if (location && location.name !== zone.name) entry.schematicLocation = location.name;
      if (device.signalRole) entry.schematicRole = ROLES[device.signalRole];
      const rackMount = device.unitRackMounts?.[unit];
      if (rackMount?.locationId === locationId && zone.kind === "rack") {
        entry.rackMount = { unit: rackMount.unit, height: rackMount.height, side: rackMount.side };
        entry.rackMountFromDiscovery = true;
      }
      const placement = plan && roomDevicePoint(plan, device.id, unit);
      if (plan && placement && placement.locationId === locationId && pointInRoom(placement, plan.dimensions)) {
        entry.surveyPosition = { x: placement.x, z: placement.y, elevation: placement.z };
        if (zone === room) Object.assign(entry, entry.surveyPosition);
      } else {
        entry.positionOpen = true;
      }
    }
  }

  for (const run of topology?.connections ?? []) {
    const fromDevice = topology?.devices.find((device) => device.id === run.fromDeviceId);
    const toDevice = topology?.devices.find((device) => device.id === run.toDeviceId);
    const path = plan ? roomCablePath(plan, run) : undefined;
    runs.push({
      id: run.id, from: `${run.fromDeviceId}:${run.fromUnit ?? 1}`, to: `${run.toDeviceId}:${run.toUnit ?? 1}`,
      fromPort: fromDevice?.ports?.find((port) => port.id === run.fromPort)?.name ?? run.fromPort,
      toPort: toDevice?.ports?.find((port) => port.id === run.toPort)?.name ?? run.toPort,
      transport: run.transport, services: run.services, length: run.lengthMode !== "unknown" ? run.lengthMetres : undefined,
      measured: run.lengthMode === "confirmed", lengthBasis: run.estimateReason, slackMetres: path?.slackMetres,
      discoveryOwned: true, surveyPathOpen: !plan || !path?.waypoints.length || !roomPathPoints(plan, run),
      waypoints: (path?.waypoints ?? []).map((point) => ({ x: point.x, z: point.y, elevation: point.z, label: point.label })),
    });
  }
  if (!room.surveyDimensions && zones.length > 1 && !devices.some((device) => device.zoneId === room.id)) zones.shift();
  const design = decodeVisualDesign({ version: 1, updatedAt: project.updatedAt, zones, devices, runs })!;
  return { ...design, zones: design.zones.map((zone) => ({ ...zone, furniture: startingFurniture(zone, project.discoveryBrief) })) };
}
