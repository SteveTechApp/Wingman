import type { ProjectConnection, ProjectDevice, ProjectTopology } from "./projectTopology";

export type RoomPoint = { x: number; y: number; z: number };
export type RoomDimensions = { width: number; depth: number; height: number };
export type RoomPlacement = RoomPoint & { deviceId: string; unit: number; locationId: string };
export type RoomWaypoint = RoomPoint & { label: string };
export type RoomCablePath = {
  connectionId: string;
  endpoints: string;
  waypoints: RoomWaypoint[];
  slackMetres: number;
  appliedMetres?: number;
};
export type ProjectRoomPlan = {
  dimensions: RoomDimensions;
  placements: RoomPlacement[];
  paths: RoomCablePath[];
};

export const ROOM_PLAN_MAX_METRES = 1000;
export const ROOM_PLAN_MAX_WAYPOINTS = 40;
const ESTIMATE_PREFIX = "Room plan estimate · ";

type RoomUnitDevice = Pick<ProjectDevice, "locationId"> & { unitLocationIds?: Record<number, string> };
const unitLocation = (device: RoomUnitDevice, unit: number) => device.unitLocationIds?.[unit] ?? device.locationId;
const endpointKey = (route: ProjectConnection) => JSON.stringify([
  route.fromDeviceId, route.fromUnit ?? 1, route.toDeviceId, route.toUnit ?? 1,
]);

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function metres(value: unknown, min = 0, max = ROOM_PLAN_MAX_METRES): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

export function roomDimensions(value: unknown): RoomDimensions | undefined {
  const row = record(value);
  if (!row || !metres(row.width, 0.1) || !metres(row.depth, 0.1) || !metres(row.height, 0.1)) return undefined;
  return { width: row.width, depth: row.depth, height: row.height };
}

function readPoint(row: Record<string, unknown> | undefined): RoomPoint | undefined {
  if (!row || !metres(row.x) || !metres(row.y) || !metres(row.z)) return undefined;
  return { x: row.x, y: row.y, z: row.z };
}

export function pointInRoom(point: RoomPoint, dimensions: RoomDimensions): boolean {
  return metres(point.x, 0, dimensions.width) && metres(point.y, 0, dimensions.depth) && metres(point.z, 0, dimensions.height);
}

export function normaliseProjectRoomPlan(value: unknown, devices: ProjectDevice[], connections: ProjectConnection[]): ProjectRoomPlan | undefined {
  const row = record(value);
  const dimensions = roomDimensions(row?.dimensions);
  if (!row || !dimensions) return undefined;
  const deviceById = new Map(devices.map((device) => [device.id, device]));
  const routeById = new Map(connections.map((route) => [route.id, route]));
  const placements = new Map<string, RoomPlacement>();
  for (const raw of Array.isArray(row.placements) ? row.placements : []) {
    const item = record(raw);
    const point = readPoint(item);
    if (!item || !point || typeof item.deviceId !== "string" || typeof item.unit !== "number" || !Number.isInteger(item.unit)) continue;
    const device = deviceById.get(item.deviceId);
    if (!device || item.unit < 1 || item.unit > device.quantity || item.locationId !== unitLocation(device, item.unit)) continue;
    placements.set(JSON.stringify([device.id, item.unit]), { ...point, deviceId: device.id, unit: item.unit, locationId: item.locationId });
  }
  const paths = new Map<string, RoomCablePath>();
  for (const raw of Array.isArray(row.paths) ? row.paths : []) {
    const item = record(raw);
    if (!item || typeof item.connectionId !== "string" || !metres(item.slackMetres)) continue;
    const route = routeById.get(item.connectionId);
    if (!route || item.endpoints !== endpointKey(route)) continue;
    const waypoints = (Array.isArray(item.waypoints) ? item.waypoints.slice(0, ROOM_PLAN_MAX_WAYPOINTS) : []).flatMap((rawWaypoint, i) => {
      const waypoint = record(rawWaypoint);
      const point = readPoint(waypoint);
      return point ? [{ ...point, label: typeof waypoint?.label === "string" && waypoint.label.trim() ? waypoint.label.trim().slice(0, 80) : `Waypoint ${i + 1}` }] : [];
    });
    paths.set(route.id, {
      connectionId: route.id, endpoints: item.endpoints, waypoints, slackMetres: item.slackMetres,
      ...(metres(item.appliedMetres, 0, Infinity) && { appliedMetres: item.appliedMetres }),
    });
  }
  return { dimensions, placements: [...placements.values()], paths: [...paths.values()] };
}

export function roomCablePath(plan: ProjectRoomPlan, route: ProjectConnection): RoomCablePath {
  return plan.paths.find((path) => path.connectionId === route.id && path.endpoints === endpointKey(route))
    ?? { connectionId: route.id, endpoints: endpointKey(route), waypoints: [], slackMetres: 0 };
}

export function roomDevicePoint(plan: ProjectRoomPlan, deviceId: string, unit: number): RoomPlacement | undefined {
  return plan.placements.find((placement) => placement.deviceId === deviceId && placement.unit === unit);
}

export function roomPathPoints(plan: ProjectRoomPlan, route: ProjectConnection): RoomPoint[] | undefined {
  const from = roomDevicePoint(plan, route.fromDeviceId, route.fromUnit ?? 1);
  const to = roomDevicePoint(plan, route.toDeviceId, route.toUnit ?? 1);
  if (!from || !to) return undefined;
  const points = [from, ...roomCablePath(plan, route).waypoints, to];
  if (points.some((point) => !pointInRoom(point, plan.dimensions))) return undefined;
  return roomAxisPoints(points);
}

export function roomAxisPoints(points: RoomPoint[]): RoomPoint[] {
  if (!points.length) return [];
  // Each leg travels parallel to the room axes. The visible path uses the
  // same individual segments as the estimate.
  return [points[0], ...points.slice(1).flatMap((point, index) => {
    const previous = points[index];
    return [{ x: point.x, y: previous.y, z: previous.z }, { ...point, z: previous.z }, point];
  })];
}

export function roomCableEstimate(plan: ProjectRoomPlan, route: ProjectConnection) {
  const points = roomPathPoints(plan, route);
  if (!points) return undefined;
  const path = roomCablePath(plan, route);
  const run = points.slice(1).reduce((sum, point, index) => {
    const previous = points[index];
    return sum + Math.abs(point.x - previous.x) + Math.abs(point.y - previous.y) + Math.abs(point.z - previous.z);
  }, 0);
  // Round the total up to the next tenth to avoid underestimating the run.
  const totalMetres = Math.ceil((run + path.slackMetres - 1e-9) * 10) / 10;
  if (totalMetres <= 0) return undefined;
  return { runMetres: Math.round(run * 100) / 100, slackMetres: path.slackMetres, totalMetres };
}

function isAppliedEstimate(route: ProjectConnection, path?: RoomCablePath): boolean {
  return route.lengthMode === "estimated" && route.lengthMetres !== undefined && Boolean(route.estimateReason?.startsWith(ESTIMATE_PREFIX))
    && (!path || route.lengthMetres === path.appliedMetres);
}

/** Keep a previously applied estimate in sync with the geometry. A measured
 * run, or a manual edit to a length or its basis, takes precedence. */
export function reconcileRoomPlanLengths(plan: ProjectRoomPlan, connections: ProjectConnection[]): ProjectConnection[] {
  const byId = new Map(plan.paths.map((path) => [path.connectionId, path]));
  return connections.map((route) => {
    const path = byId.get(route.id);
    if (!isAppliedEstimate(route, path)) {
      if (path) delete path.appliedMetres;
      return route.estimateReason?.startsWith(ESTIMATE_PREFIX) ? { ...route, estimateReason: undefined } : route;
    }
    const estimate = path ? roomCableEstimate(plan, route) : undefined;
    if (!estimate || !path) {
      if (path) delete path.appliedMetres;
      return { ...route, lengthMode: "unknown", lengthMetres: undefined, status: "unknown", estimateReason: "Room plan changed. Confirm the new cable route." };
    }
    path.appliedMetres = estimate.totalMetres;
    return { ...route, lengthMetres: estimate.totalMetres, estimateReason: estimateBasis(estimate, path) };
  });
}

function estimateBasis(estimate: NonNullable<ReturnType<typeof roomCableEstimate>>, path: RoomCablePath) {
  const via = path.waypoints.map((waypoint) => waypoint.label).join(", ");
  return `${ESTIMATE_PREFIX}${estimate.runMetres} m routed + ${estimate.slackMetres} m slack${via ? ` via ${via}` : ""}`;
}

export function updateRoomPlan(topology: ProjectTopology, next: ProjectRoomPlan): ProjectTopology {
  const roomPlan = normaliseProjectRoomPlan(next, topology.devices, topology.connections);
  if (!roomPlan) return topology;
  return { ...topology, roomPlan, connections: reconcileRoomPlanLengths(roomPlan, topology.connections), updatedAt: new Date().toISOString() };
}

export function placeRoomUnit(topology: ProjectTopology, device: ProjectDevice, unit: number, point: RoomPoint): ProjectTopology {
  const plan = topology.roomPlan;
  if (!plan || !pointInRoom(point, plan.dimensions)) return topology;
  return updateRoomPlan(topology, {
    ...plan,
    placements: [...plan.placements.filter((entry) => entry.deviceId !== device.id || entry.unit !== unit),
      { ...point, deviceId: device.id, unit, locationId: unitLocation(device, unit) }],
  });
}

export function updateRoomCablePath(topology: ProjectTopology, route: ProjectConnection, patch: Partial<Pick<RoomCablePath, "waypoints" | "slackMetres">>): ProjectTopology {
  const plan = topology.roomPlan;
  if (!plan) return topology;
  const path = { ...roomCablePath(plan, route), ...patch };
  const connections = topology.connections.map((entry) => entry.id === route.id ? { ...entry, generatedByDiscovery: false } : entry);
  return updateRoomPlan({ ...topology, connections }, { ...plan, paths: [...plan.paths.filter((entry) => entry.connectionId !== route.id), path] });
}

export function applyRoomCableEstimate(topology: ProjectTopology, route: ProjectConnection): ProjectTopology {
  const plan = topology.roomPlan;
  if (!plan || route.lengthMode === "confirmed") return topology;
  const estimate = roomCableEstimate(plan, route);
  if (!estimate) return topology;
  const path = { ...roomCablePath(plan, route), appliedMetres: estimate.totalMetres };
  const connections = topology.connections.map((entry): ProjectConnection => entry.id === route.id ? {
    ...entry,
    lengthMetres: estimate.totalMetres,
    lengthMode: "estimated",
    status: "assumed",
    estimateReason: estimateBasis(estimate, path),
    generatedByDiscovery: false,
  } : entry);
  return updateRoomPlan({ ...topology, connections }, { ...plan, paths: [...plan.paths.filter((entry) => entry.connectionId !== route.id), path] });
}
