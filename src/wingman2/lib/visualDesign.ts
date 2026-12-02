import { PROJECT_CONNECTION_SERVICE_OPTIONS, PROJECT_TRANSPORT_OPTIONS } from "./projectTopology";
import type { ProjectConnectionService, ProjectTransport } from "./projectTopology";
import { rackUnitNumber, readRackMount, type RackMount } from "./rackMounting";
export { MAX_RACK_UNITS, RACK_SIDES } from "./rackMounting";

export const ZONE_KINDS = {
  room: "Room",
  divisible: "Divisible room section",
  overflow: "Overflow room",
  zone: "AV zone",
  rack: "Central rack",
} as const;

export type ZoneKind = keyof typeof ZONE_KINDS;
export const SCHEMATIC_ROLES = { input: "Inputs and sources", processing: "Processing and control", output: "Outputs and destinations" } as const;
export type SchematicRole = keyof typeof SCHEMATIC_ROLES;
export type PlanPoint = { x: number; z: number };
export type DesignBend = PlanPoint & { elevation?: number; label?: string };
export const FURNITURE_PRESETS = ["empty", "boardroom", "u-shape", "classroom", "theatre", "cabaret"] as const;
export const MAX_FURNITURE_SEATS = 200;
export type FurniturePreset = (typeof FURNITURE_PRESETS)[number];
export type ZoneFurniture = { preset: FurniturePreset; seats: number; lectern: boolean; rack: boolean };
export type DesignZone = PlanPoint & {
  id: string; name: string; kind: ZoneKind; width: number; depth: number; height: number; relatedZoneId?: string; furniture?: ZoneFurniture;
  rackUnits?: number;
  rackCapacityFromDiscovery?: boolean;
  surveyDimensions?: boolean;
  positionOpen?: boolean;
};
export type DesignDevice = PlanPoint & {
  id: string; zoneId: string; name: string; category: string; sku?: string; elevation: number; rotation?: number;
  schematicLocation?: string; schematicRole?: SchematicRole;
  rackMount?: RackMount;
  rackMountFromDiscovery?: boolean;
  surveyPosition?: PlanPoint & { elevation: number };
  positionOpen?: boolean;
  discoveryOwned?: boolean;
};
export type DesignRun = {
  id: string; from: string; to: string; fromPort?: string; toPort?: string;
  reference?: number;
  lengthBasis?: string;
  slackMetres?: number;
  surveyPathOpen?: boolean;
  discoveryOwned?: boolean;
  transport: ProjectTransport; services: ProjectConnectionService[];
  length?: number; measured: boolean; waypoints: DesignBend[];
};
export type VisualDesign = { version: 1; updatedAt: string; zones: DesignZone[]; devices: DesignDevice[]; runs: DesignRun[];
  nextCableReference?: number; discoveryImportedAt?: string };

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const rows = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
const string = (value: unknown) => typeof value === "string" ? value.trim() : "";
const finite = (value: unknown, fallback: number) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
export const MAX_BENDS = 40;
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function decodeVisualDesign(value: unknown): VisualDesign | undefined {
  const raw = record(value);
  if (raw.version !== 1 || !string(raw.updatedAt)) return undefined;
  const zones = new Map<string, DesignZone>();
  for (const row of rows(raw.zones)) {
    const id = string(row.id);
    if (!id || zones.has(id)) continue;
    const kind = string(row.kind);
    const rackUnits = rackUnitNumber(row.rackUnits);
    const furniture = record(row.furniture);
    const preset = FURNITURE_PRESETS.find((item) => item === furniture.preset);
    zones.set(id, {
      id, name: string(row.name) || "Unnamed zone",
      kind: Object.hasOwn(ZONE_KINDS, kind) ? kind as ZoneKind : "room",
      x: clamp(finite(row.x, 0), -10000, 10000), z: clamp(finite(row.z, 0), -10000, 10000),
      width: clamp(finite(row.width, 8), 0.1, 1000), depth: clamp(finite(row.depth, 6), 0.1, 1000),
      height: clamp(finite(row.height, 3), 0.1, 1000), relatedZoneId: string(row.relatedZoneId) || undefined,
      furniture: preset ? { preset, seats: preset === "empty" ? 0 : clamp(Math.floor(finite(furniture.seats, 0)), 0, MAX_FURNITURE_SEATS),
        lectern: furniture.lectern === true, rack: furniture.rack === true } : undefined,
      ...(kind === "rack" && rackUnits && { rackUnits }),
      ...(kind === "rack" && rackUnits && row.rackCapacityFromDiscovery === true && { rackCapacityFromDiscovery: true }),
      ...(row.surveyDimensions === true && { surveyDimensions: true }),
      ...(row.positionOpen === true && { positionOpen: true }),
    });
  }
  for (const zone of zones.values()) {
    if (zone.relatedZoneId === zone.id || !zones.has(zone.relatedZoneId ?? "")) zone.relatedZoneId = undefined;
  }
  const devices = new Map<string, DesignDevice>();
  for (const row of rows(raw.devices)) {
    const id = string(row.id);
    const zone = zones.get(string(row.zoneId));
    if (!id || devices.has(id) || !zone) continue;
    const schematicLocation = string(row.schematicLocation).slice(0, 100);
    const schematicRole = string(row.schematicRole);
    const rackMount = zone.kind === "rack" ? readRackMount(row.rackMount) : undefined;
    const survey = record(row.surveyPosition);
    const sx = finite(survey.x, -1), sz = finite(survey.z, -1), sy = finite(survey.elevation, -1);
    const surveyPosition = [sx, sz, sy].every((coordinate) => coordinate >= 0 && coordinate <= 1000) ? { x: sx, z: sz, elevation: sy } : undefined;
    devices.set(id, {
      id, zoneId: zone.id, name: string(row.name) || "Equipment", category: string(row.category) || "Other",
      sku: string(row.sku) || undefined, x: clamp(finite(row.x, zone.width / 2), 0, zone.width),
      z: clamp(finite(row.z, zone.depth / 2), 0, zone.depth),
      elevation: clamp(finite(row.elevation, 0), 0, zone.height),
      rotation: ((finite(row.rotation, 0) % 360 + 360) % 360) || undefined,
      ...(schematicLocation && { schematicLocation }),
      ...(Object.hasOwn(SCHEMATIC_ROLES, schematicRole) && { schematicRole: schematicRole as SchematicRole }),
      ...(rackMount && { rackMount }),
      ...(rackMount && row.rackMountFromDiscovery === true && { rackMountFromDiscovery: true }),
      ...(surveyPosition && { surveyPosition }),
      ...(row.positionOpen === true && !surveyPosition && { positionOpen: true }),
      ...(row.discoveryOwned === true && { discoveryOwned: true }),
    });
  }
  const runs = new Map<string, DesignRun>();
  const usedReferences = new Set<number>();
  let nextCableReference = cableReference(raw.nextCableReference) ?? 1;
  for (const row of rows(raw.runs)) {
    const id = string(row.id);
    const from = string(row.from);
    const to = string(row.to);
    if (!id || runs.has(id) || from === to || !devices.has(from) || !devices.has(to)) continue;
    const length = finite(row.length, -1);
    const candidate = cableReference(row.reference);
    const reference = candidate && !usedReferences.has(candidate) ? candidate : undefined;
    if (reference) {
      usedReferences.add(reference);
      nextCableReference = Math.max(nextCableReference, reference + 1);
    }
    runs.set(id, {
      id, from, to, fromPort: string(row.fromPort) || undefined, toPort: string(row.toPort) || undefined,
      reference,
      ...(string(row.lengthBasis) && { lengthBasis: string(row.lengthBasis).slice(0, 400) }),
      ...(finite(row.slackMetres, -1) >= 0 && { slackMetres: clamp(finite(row.slackMetres, 0), 0, 1000) }),
      ...(row.surveyPathOpen === true && { surveyPathOpen: true }),
      ...(row.discoveryOwned === true && { discoveryOwned: true }),
      transport: PROJECT_TRANSPORT_OPTIONS.find((item) => item.value === row.transport)?.value ?? "unknown",
      services: PROJECT_CONNECTION_SERVICE_OPTIONS.filter(({ value }) => Array.isArray(row.services) && row.services.includes(value)).map(({ value }) => value),
      length: length > 0 ? length : undefined, measured: length > 0 && row.measured === true,
      waypoints: rows(row.waypoints).slice(0, MAX_BENDS).filter((point) => typeof point.x === "number" && typeof point.z === "number").map((point) => ({
        x: clamp(finite(point.x, 0), -10000, 10000), z: clamp(finite(point.z, 0), -10000, 10000),
        elevation: typeof point.elevation === "number" ? clamp(finite(point.elevation, 0), 0, 1000) : undefined,
        label: string(point.label) || undefined,
      })),
    });
  }
  for (const run of runs.values()) {
    if (!run.reference) run.reference = nextCableReference++;
  }
  return { version: 1, updatedAt: string(raw.updatedAt), zones: [...zones.values()], devices: [...devices.values()],
    runs: [...runs.values()], nextCableReference, ...(string(raw.discoveryImportedAt) && { discoveryImportedAt: string(raw.discoveryImportedAt) }) };
}

function cableReference(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function worldPoint(device: DesignDevice, zone: DesignZone): PlanPoint {
  return device.surveyPosition ?? { x: zone.x + device.x, z: zone.z + device.z };
}

export const designMountHeight = (device: DesignDevice) => device.surveyPosition?.elevation ?? device.elevation;
export const hasDrawnCablePath = (run: DesignRun) => run.waypoints.length > 0 && !run.surveyPathOpen;
