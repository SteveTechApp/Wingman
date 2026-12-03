import { projectDeviceLocationId, type ProjectConnection, type ProjectTopology } from "../../lib/projectTopology";

export function placeRoomDeviceUnit(topology: ProjectTopology, deviceId: string, unit: number, locationId: string): ProjectTopology {
  const device = topology.devices.find(item => item.id === deviceId);
  if (!device || unit < 1 || unit > device.quantity || !topology.locations.some(location => location.id === locationId)) return topology;
  const moved = projectDeviceLocationId(device, unit) !== locationId;
  return {
    ...topology,
    updatedAt: new Date().toISOString(),
    devices: topology.devices.map(item => item.id === deviceId ? {
      ...item, generatedByDiscovery: false,
      locationId: item.quantity === 1 ? locationId : item.locationId,
      unitLocationIds: { ...item.unitLocationIds, [unit]: locationId },
    } : item),
    connections: topology.connections.map(route => {
      const affected = (route.fromDeviceId === deviceId && (route.fromUnit ?? 1) === unit) ||
        (route.toDeviceId === deviceId && (route.toUnit ?? 1) === unit);
      if (!affected || (!moved && !(route.generatedByDiscovery && route.lengthMode === "estimated"))) return route;
      return {
        ...route, generatedByDiscovery: false, scope: undefined, status: "unknown",
        lengthMode: "unknown", lengthMetres: undefined,
        estimateReason: moved ? "Endpoint moved — confirm the new installed route" : undefined,
      };
    }),
  };
}

export function changeRouteLength(route: ProjectConnection, entered: string): Partial<ProjectConnection> {
  const length = entered === "" ? undefined : Number(entered);
  if (length === undefined || !Number.isFinite(length) || length < 0) {
    return { lengthMode: "unknown", lengthMetres: undefined, status: "unknown" };
  }
  if (route.lengthMetres === length && route.lengthMode !== "unknown") return {};
  return {
    lengthMode: route.lengthMetres === undefined && route.lengthMode === "confirmed" ? "confirmed" : "estimated",
    lengthMetres: length, status: "assumed",
    estimateReason: route.generatedByDiscovery ? undefined : route.estimateReason,
  };
}
