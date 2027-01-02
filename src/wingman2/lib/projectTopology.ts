import { readBandwidth } from "./networkBandwidth";
import { readSubstitution } from "./equipmentSubstitution";
import { readDiscoveryDisplayRoles } from "./discoveryDisplayRoles";
import { buildDiscoveryDisplayDestinations, type DiscoveryDisplayDestination } from "./projectTopologyDisplayPlan";
import { derivedDiscoveryDisplayFeeds } from "./discoveryDisplayCount";
import { capturedExactCount } from "./discoveryExactCounts";
import { avCopperCategory, avVideoTiming } from "./avCableLimits";
import { HDMI_WITH_USB_HOST, USB_C_MST, withLaptopUsbHost } from "./discoveryLaptopConnections";
import { discoveryUsbDataService, readDiscoverySourceInputs, roomAvOutputTypes, sourceInputConnectors, sourceInputUsesHdmiUsbHost, uniqueSourceInputId } from "./discoverySourceInputs";
import { discoveryNetworkDistributionRequested, isNetworkDistributionExcluded } from "./discoveryNetworkScope";
import { isWyreStormSkuCompareLeadAllowed } from "./wyrestormSkuBusinessStatus";
import { CAMERA_BRIDGE, CAMERA_BRIDGE_VIEWS, TEAMS_BRIDGE_SETUP } from "./discoveryCameraBridges";
import { discoveryCameraDestinations } from "./discoveryCameraRouting";
import { buildDiscoverySourcePlan, connectSourceUsbHost, connectUsbSwitchHosts } from "./projectTopologySourcePlan";
import { normaliseProjectRoomPlan, reconcileRoomPlanLengths } from "./projectRoomGeometry";
import { isRackLocation, rackUnitNumber, readRackMount } from "./rackMounting";

import { PROJECT_TOPOLOGY_SCHEMA_VERSION, createBlankProjectTopology } from "./projectTopologyTypes";

export * from "./projectTopologyTypes";
import type {
  ProjectLocationType,
  ProjectDeviceStatus,
  ProjectLengthMode,
  ProjectConnectionScope,
  ProjectDeviceSignalRole,
  ProjectPortDirection,
  ProjectDeviceOwnership,
  ProjectPartitionState,
  ProjectOperatingMode,
  ProjectConnectionService,
  ProjectTransport,
  ProjectLocation,
  ProjectDevice,
  ProjectConnection,
  ProjectSignalRequirement,
  ProjectSignalExclusion,
  ProjectTechnicalCheckRecord,
  ProjectTopology,
  DiscoveryTopologySeed,
} from "./projectTopologyTypes";
export const PROJECT_LOCATION_OPTIONS: Array<{ value: ProjectLocationType; label: string }> = [
  { value: "table", label: "Table" },
  { value: "lectern", label: "Lectern" },
  { value: "floor-box", label: "Floor box" },
  { value: "display-wall", label: "Display wall" },
  { value: "ceiling", label: "Ceiling" },
  { value: "projector-position", label: "Projector position" },
  { value: "room-rack", label: "Room rack" },
  { value: "local-cupboard", label: "Local equipment cupboard" },
  { value: "central-rack", label: "Central communications room" },
  { value: "other-room", label: "Another room" },
  { value: "other-floor", label: "Another floor" },
  { value: "other-building", label: "Another building" },
  { value: "network", label: "Customer network / AV VLAN" },
  { value: "custom", label: "Custom location" },
  { value: "unknown", label: "Unknown" },
];

export const PROJECT_CONNECTION_SERVICE_OPTIONS: Array<{ value: ProjectConnectionService; label: string }> = [
  { value: "video", label: "Video" },
  { value: "embedded-audio", label: "Embedded audio" },
  { value: "analogue-audio", label: "Analogue audio" },
  { value: "usb-2", label: "USB 2.0 data" },
  { value: "usb-3", label: "USB 3.x data" },
  { value: "usb-kvm", label: "USB KVM" },
  { value: "ethernet", label: "Ethernet" },
  { value: "av-over-ip", label: "AV-over-IP" },
  { value: "rs232", label: "RS-232 control" },
  { value: "ir", label: "IR control" },
  { value: "gpio-relay", label: "GPIO / relay" },
  { value: "dante-aes67", label: "Dante / AES67" },
  { value: "power", label: "Power / PoH / PoE" },
];

export const PROJECT_TRANSPORT_OPTIONS: Array<{ value: ProjectTransport; label: string }> = [
  { value: "hdmi", label: "HDMI" },
  { value: "usb-c", label: "USB-C" },
  { value: "displayport", label: "DisplayPort" },
  { value: "hdbaset-2", label: "HDBaseT 2.0" },
  { value: "hdbaset-3", label: "HDBaseT 3.0" },
  { value: "fibre-mm", label: "Fibre - multimode" },
  { value: "fibre-sm", label: "Fibre - single-mode" },
  { value: "ip-av-vlan", label: "IP AV-VLAN" },
  { value: "shared-ip-network", label: "Shared customer IP network" },
  { value: "point-to-point-network", label: "Dedicated point-to-point network" },
  { value: "usb-data", label: "USB data cable" },
  { value: "usb-extender", label: "USB extender path" },
  { value: "rs232", label: "RS-232" },
  { value: "ir", label: "IR" },
  { value: "analogue-audio", label: "Analogue audio" },
  { value: "dante-aes67", label: "Dante / AES67" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

const LOCATION_TYPES = new Set<ProjectLocationType>(PROJECT_LOCATION_OPTIONS.map((item) => item.value));
const SERVICE_TYPES = new Set<ProjectConnectionService>(PROJECT_CONNECTION_SERVICE_OPTIONS.map((item) => item.value));
const TRANSPORT_TYPES = new Set<ProjectTransport>(PROJECT_TRANSPORT_OPTIONS.map((item) => item.value));
const DEVICE_STATUSES = new Set<ProjectDeviceStatus>(["confirmed", "assumed", "unknown"]);
const SIGNAL_ROLES = new Set<ProjectDeviceSignalRole>(["source", "processor", "destination", "infrastructure", "other"]);
const PORT_DIRECTIONS = new Set<ProjectPortDirection>(["input", "output"]);
const DEVICE_OWNERSHIP = new Set<ProjectDeviceOwnership>(["wyrestorm", "third-party", "unassigned"]);
const LENGTH_MODES = new Set<ProjectLengthMode>(["estimated", "confirmed", "unknown"]);
const CONNECTION_SCOPES = new Set<ProjectConnectionScope>(["local-patch", "endpoint-route", "infrastructure"]);
const PARTITION_STATES = new Set<ProjectPartitionState>(["open", "closed", "not-applicable", "unknown"]);

export function projectDeviceLocationId(device: ProjectDevice | undefined, unit = 1): string {
  return device?.unitLocationIds?.[unit] ?? device?.locationId ?? "";
}

function inferConnectionScope(
  connection: Pick<ProjectConnection, "fromDeviceId" | "fromUnit" | "toDeviceId" | "toUnit" | "services" | "transport">,
  devices: ProjectDevice[],
  locations: ProjectLocation[],
): ProjectConnectionScope {
  const deviceById = new Map(devices.map((item) => [item.id, item]));
  const locationById = new Map(locations.map((item) => [item.id, item]));
  const fromLocation = locationById.get(projectDeviceLocationId(deviceById.get(connection.fromDeviceId), connection.fromUnit));
  const toLocation = locationById.get(projectDeviceLocationId(deviceById.get(connection.toDeviceId), connection.toUnit));
  if (fromLocation && fromLocation.type !== "unknown" && fromLocation.id === toLocation?.id) return "local-patch";

  const isNetworkTransport = ["ip-av-vlan", "shared-ip-network"].includes(connection.transport);
  const isBuildingLocation = (location?: ProjectLocation) => Boolean(location && [
    "network", "central-rack", "other-room", "other-floor", "other-building",
  ].includes(location.type));
  const isInfrastructureFibre = ["fibre-mm", "fibre-sm"].includes(connection.transport)
    && (isBuildingLocation(fromLocation) || isBuildingLocation(toLocation));
  if (isNetworkTransport || connection.services.includes("av-over-ip") || isInfrastructureFibre) return "infrastructure";
  return "endpoint-route";
}

function nowIso(): string {
  return new Date().toISOString();
}

function cleanText(value: unknown, fallback = ""): string {
  const output = String(value ?? "").trim();
  return output || fallback;
}

function cleanNumber(value: unknown, fallback?: number): number | undefined {
  const output = Number(value);
  return Number.isFinite(output) && output >= 0 ? output : fallback;
}

function list(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => cleanText(item)).filter(Boolean);
  }
  const output = cleanText(value);
  return output ? [output] : [];
}

function hasAnswer(answers: Record<string, unknown>, key: string, expected: string): boolean {
  return list(answers[key]).includes(expected);
}

function textBlob(answers: Record<string, unknown>, notes: Record<string, string>, application: string): string {
  return [application, ...Object.values(answers).flatMap(list), ...Object.values(notes)]
    .join(" ")
    .toLowerCase();
}

function uniqueId(prefix: string, existing: Set<string>): string {
  let index = existing.size + 1;
  let candidate = `${prefix}-${index}`;
  while (existing.has(candidate)) {
    index += 1;
    candidate = `${prefix}-${index}`;
  }
  existing.add(candidate);
  return candidate;
}

function displayCountFrom(value: unknown): number {
  const display = list(value).join(" ");
  if (display.includes("nine-plus")) return 9;
  if (display.includes("three-eight")) return 3;
  if (display.includes("two-displays")) return 2;
  return 1;
}

function legacyDistanceMetres(value: unknown): number | undefined {
  const distance = list(value).join(" ");
  if (distance.includes("under-5m")) return 5;
  if (distance.includes("5-10m")) return 10;
  if (distance.includes("10-35m")) return 25;
  if (distance.includes("35-70m")) return 50;
  if (distance.includes("70-100m-plus")) return 100;
  return undefined;
}

function estimateBetween(
  from: ProjectLocation,
  to: ProjectLocation,
  scale: string,
): Pick<ProjectConnection, "lengthMode" | "lengthMetres" | "estimateReason"> {
  if (from.id === to.id) {
    return { lengthMode: "estimated", lengthMetres: 1, estimateReason: "Devices share the same location" };
  }

  const types = new Set([from.type, to.type]);
  const isSmall = scale.includes("single-small-room");
  const isLarge = scale.includes("single-large-room");

  if (types.has("other-building")) {
    return { lengthMode: "unknown", estimateReason: "Route between buildings must be confirmed" };
  }
  if (types.has("central-rack") && (types.has("other-room") || types.has("display-wall") || types.has("room-rack"))) {
    return { lengthMode: "estimated", lengthMetres: 50, estimateReason: "Central building rack to room endpoint" };
  }
  if (types.has("room-rack") && (types.has("display-wall") || types.has("projector-position") || types.has("ceiling"))) {
    return { lengthMode: "estimated", lengthMetres: isLarge ? 25 : 15, estimateReason: "Room rack to display, projector or ceiling endpoint" };
  }
  if ((types.has("table") || types.has("lectern")) && (types.has("display-wall") || types.has("projector-position"))) {
    return { lengthMode: "estimated", lengthMetres: isSmall ? 5 : isLarge ? 15 : 10, estimateReason: "Presentation position to front-of-room display" };
  }
  if (types.has("local-cupboard")) {
    return { lengthMode: "estimated", lengthMetres: 30, estimateReason: "Room endpoint to local equipment cupboard" };
  }
  if (types.has("network")) {
    return { lengthMode: "estimated", lengthMetres: 3, estimateReason: "Endpoint patch lead to network access" };
  }

  return { lengthMode: "estimated", lengthMetres: 10, estimateReason: "Typical same-room planning allowance" };
}

function chooseTransport(
  services: ProjectConnectionService[],
  estimate: Pick<ProjectConnection, "lengthMode" | "lengthMetres">,
  networked: boolean,
): ProjectTransport {
  if (services.includes("av-over-ip")) return networked ? "ip-av-vlan" : "shared-ip-network";
  if (services.includes("dante-aes67")) return "dante-aes67";
  if (services.includes("rs232") && services.length === 1) return "rs232";
  if (services.includes("ir") && services.length === 1) return "ir";
  if (services.includes("analogue-audio") && services.length === 1) return "analogue-audio";
  if (services.includes("usb-3")) return (estimate.lengthMetres ?? 0) > 3 ? "usb-extender" : "usb-data";
  if (services.includes("usb-2") || services.includes("usb-kvm")) return (estimate.lengthMetres ?? 0) > 5 ? "usb-extender" : "usb-data";
  if (estimate.lengthMode === "unknown") return "unknown";
  if ((estimate.lengthMetres ?? 0) > 100) return "fibre-sm";
  if ((estimate.lengthMetres ?? 0) > 70) return "fibre-mm";
  if ((estimate.lengthMetres ?? 0) > 10) return "hdbaset-3";
  return "hdmi";
}

/** A cable planning candidate. Product and installation limits still require verification. */
export function suggestProjectRouteTransport(route: ProjectConnection): ProjectTransport {
  if (route.lengthMode === "unknown" || route.lengthMetres === undefined || route.services.length === 0) return "unknown";
  const hasUsb = route.services.some(service => ["usb-2", "usb-3", "usb-kvm"].includes(service));
  const hasVideo = route.services.some(service => ["video", "embedded-audio", "av-over-ip"].includes(service));
  if (hasUsb && hasVideo) return "unknown";
  if (route.services.includes("ethernet") && !hasVideo && !hasUsb && route.services.length === 1) return "shared-ip-network";
  return chooseTransport(route.services, route, route.transport === "ip-av-vlan");
}

export function normaliseProjectTopology(value: unknown): ProjectTopology {
  const blank = createBlankProjectTopology();
  if (!value || typeof value !== "object" || Array.isArray(value)) return blank;
  const record = value as Record<string, unknown>;
  const locationsRaw = Array.isArray(record.locations) ? record.locations : [];
  const devicesRaw = Array.isArray(record.devices) ? record.devices : [];
  const connectionsRaw = Array.isArray(record.connections) ? record.connections : [];
  const signalRequirementsRaw = Array.isArray(record.signalRequirements) ? record.signalRequirements : [];
  const operatingModesRaw = Array.isArray(record.operatingModes) ? record.operatingModes : [];
  const signalExclusionsRaw = Array.isArray(record.signalExclusions) ? record.signalExclusions : [];
  const technicalCheckRecordsRaw = Array.isArray(record.technicalCheckRecords) ? record.technicalCheckRecords : [];

  const operatingModes: ProjectOperatingMode[] = operatingModesRaw.flatMap((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    const partitionState = cleanText(row.partitionState) as ProjectPartitionState;
    return [{
      id: cleanText(row.id, `operating-mode-${index + 1}`),
      name: cleanText(row.name, `Operating mode ${index + 1}`),
      partitionState: PARTITION_STATES.has(partitionState) ? partitionState : "unknown",
      notes: cleanText(row.notes) || undefined,
    }];
  });

  const locations: ProjectLocation[] = locationsRaw.flatMap((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    const typeValue = cleanText(row.type) as ProjectLocationType;
    const rackUnits = isRackLocation(typeValue) ? rackUnitNumber(row.rackUnits) : undefined;
    return [{
      id: cleanText(row.id, `location-${index + 1}`),
      name: cleanText(row.name, `Location ${index + 1}`),
      type: LOCATION_TYPES.has(typeValue) ? typeValue : "unknown",
      roomId: cleanText(row.roomId) || undefined,
      buildingId: cleanText(row.buildingId) || undefined,
      notes: cleanText(row.notes) || undefined,
      ...(rackUnits && { rackUnits }),
    }];
  });

  const locationIds = new Set(locations.map((item) => item.id));
  const rackIds = new Set(locations.filter(({ type }) => isRackLocation(type)).map(({ id }) => id));
  const fallbackLocation = locations[0]?.id ?? "";
  const devices: ProjectDevice[] = devicesRaw.flatMap((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    const statusValue = cleanText(row.status) as ProjectDeviceStatus;
    const capturedLocation = cleanText(row.locationId, fallbackLocation);
    const locationId = locationIds.has(capturedLocation) ? capturedLocation : fallbackLocation;
    const quantity = Math.max(1, Math.round(cleanNumber(row.quantity, 1) ?? 1));
    const unitLocationIds = row.unitLocationIds && typeof row.unitLocationIds === "object"
      ? Object.fromEntries(Object.entries(row.unitLocationIds).filter(([unit, id]) =>
        Number.isInteger(Number(unit)) && Number(unit) >= 1 && Number(unit) <= quantity &&
        typeof id === "string" && locationIds.has(id)))
      : undefined;
    const unitRackMounts = Object.fromEntries(row.unitRackMounts && typeof row.unitRackMounts === "object"
      ? Object.entries(row.unitRackMounts).flatMap(([key, value]) => {
        const unit = Number(key);
        const mount = readRackMount(value);
        if (!mount || !Number.isInteger(unit) || unit < 1 || unit > quantity) return [];
        const target = (unitLocationIds?.[unit] as string | undefined) ?? locationId;
        return value.locationId === target && rackIds.has(target) ? [[unit, { ...mount, locationId: target }]] : [];
      }) : []);
    const power = row.networkPower as ProjectDevice["networkPower"];
    const sku = cleanText(row.sku) || undefined;
    const networkPower: ProjectDevice["networkPower"] = sku && power?.sku === sku &&
      (power.source === "local" || power.source === "poe")
      ? { sku, source: power.source, allocatedWatts: power.source === "poe" && Number.isFinite(power.allocatedWatts) ? power.allocatedWatts : undefined }
      : undefined;
    return [{
      id: cleanText(row.id, `device-${index + 1}`),
      name: cleanText(row.name, `Device ${index + 1}`),
      category: cleanText(row.category, "other"),
      signalRole: SIGNAL_ROLES.has(cleanText(row.signalRole) as ProjectDeviceSignalRole)
        ? cleanText(row.signalRole) as ProjectDeviceSignalRole
        : undefined,
      locationId,
      unitLocationIds,
      ...(Object.keys(unitRackMounts).length && { unitRackMounts }),
      manufacturer: cleanText(row.manufacturer) || undefined,
      substitution: readSubstitution(row.substitution),
      sku,
      networkPower,
      ownership: DEVICE_OWNERSHIP.has(cleanText(row.ownership) as ProjectDeviceOwnership)
        ? cleanText(row.ownership) as ProjectDeviceOwnership
        : undefined,
      productRelationship: row.productRelationship === "competitor" ? "competitor" : row.productRelationship === "complementary" ? "complementary" : undefined,
      quantity,
      thirdParty: Boolean(row.thirdParty),
      status: DEVICE_STATUSES.has(statusValue) ? statusValue : "assumed",
      notes: cleanText(row.notes) || undefined,
      ports: Array.isArray(row.ports) ? row.ports.flatMap((port, portIndex) => {
        if (!port || typeof port !== "object" || Array.isArray(port)) return [];
        const portRow = port as Record<string, unknown>;
        const direction = cleanText(portRow.direction) as ProjectPortDirection;
        const portStatus = cleanText(portRow.status) as ProjectDeviceStatus;
        const services = list(portRow.services)
          .map((item) => item as ProjectConnectionService)
          .filter((item) => SERVICE_TYPES.has(item));
        const name = cleanText(portRow.name);
        if (!PORT_DIRECTIONS.has(direction) || !name) return [];
        return [{
          id: cleanText(portRow.id, `device-${index + 1}-port-${portIndex + 1}`),
          direction,
          name,
          connector: cleanText(portRow.connector) || undefined,
          services,
          status: DEVICE_STATUSES.has(portStatus) ? portStatus : "unknown",
        }];
      }) : undefined,
      generatedByDiscovery: Boolean(row.generatedByDiscovery),
    }];
  });

  const deviceIds = new Set(devices.map((item) => item.id));
  const normaliseUnit = (value: unknown) => {
    if (value === undefined || value === null || (typeof value === "string" && !value.trim())) return 1;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const connections: ProjectConnection[] = connectionsRaw.flatMap((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    const fromDeviceId = cleanText(row.fromDeviceId);
    const toDeviceId = cleanText(row.toDeviceId);
    if (!deviceIds.has(fromDeviceId) || !deviceIds.has(toDeviceId) || fromDeviceId === toDeviceId) return [];
    const transportValue = cleanText(row.transport) as ProjectTransport;
    const lengthModeValue = cleanText(row.lengthMode) as ProjectLengthMode;
    const statusValue = cleanText(row.status) as ProjectDeviceStatus;
    const services = list(row.services)
      .map((item) => item as ProjectConnectionService)
      .filter((item) => SERVICE_TYPES.has(item));
    const connection = {
      id: cleanText(row.id, `connection-${index + 1}`),
      fromDeviceId,
      fromUnit: normaliseUnit(row.fromUnit),
      toDeviceId,
      toUnit: normaliseUnit(row.toUnit),
      generatedByDiscovery: typeof row.generatedByDiscovery === "boolean" ? row.generatedByDiscovery : undefined,
      fromPort: cleanText(row.fromPort) || undefined,
      ...(Array.isArray(row.fromInputPortIds) && list(row.fromInputPortIds).length
        ? { fromInputPortIds: list(row.fromInputPortIds) } : {}),
      toPort: cleanText(row.toPort) || undefined,
      services,
      transport: TRANSPORT_TYPES.has(transportValue) ? transportValue : "unknown",
      ...(avVideoTiming(row.videoTiming) ? { videoTiming: avVideoTiming(row.videoTiming) } : {}),
      ...(avCopperCategory(row.cableCategory) ? { cableCategory: avCopperCategory(row.cableCategory) } : {}),
      scope: CONNECTION_SCOPES.has(cleanText(row.scope) as ProjectConnectionScope)
        ? cleanText(row.scope) as ProjectConnectionScope
        : undefined,
      lengthMode: LENGTH_MODES.has(lengthModeValue) ? lengthModeValue : "unknown",
      lengthMetres: cleanNumber(row.lengthMetres),
      estimateReason: cleanText(row.estimateReason) || undefined,
      networkSegmentId: cleanText(row.networkSegmentId) || undefined,
      ...(row.bandwidth ? { bandwidth: readBandwidth(row.bandwidth) } : {}),
      operatingModeIds: list(row.operatingModeIds),
      status: DEVICE_STATUSES.has(statusValue) ? statusValue : "assumed",
      notes: cleanText(row.notes) || undefined,
    } satisfies ProjectConnection;
    connection.scope ??= inferConnectionScope(connection, devices, locations);
    return [connection];
  });

  const signalRequirements: ProjectSignalRequirement[] = signalRequirementsRaw.flatMap((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    const fromDeviceId = cleanText(row.fromDeviceId);
    const toDeviceId = cleanText(row.toDeviceId);
    if (!fromDeviceId || !toDeviceId) return [];
    const services = list(row.services)
      .map((service) => service as ProjectConnectionService)
      .filter((service) => SERVICE_TYPES.has(service));
    return [{
      id: cleanText(row.id, `signal-requirement-${index + 1}`),
      fromDeviceId,
      fromUnit: normaliseUnit(row.fromUnit),
      toDeviceId,
      toUnit: normaliseUnit(row.toUnit),
      services,
      operatingModeIds: list(row.operatingModeIds),
      notes: cleanText(row.notes) || undefined,
    }];
  });

  const signalExclusions: ProjectSignalExclusion[] = signalExclusionsRaw.flatMap((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    const fromDeviceId = cleanText(row.fromDeviceId);
    const toDeviceId = cleanText(row.toDeviceId);
    if (!fromDeviceId || !toDeviceId) return [];
    return [{
      id: cleanText(row.id, `signal-exclusion-${index + 1}`),
      fromDeviceId,
      fromUnit: normaliseUnit(row.fromUnit),
      toDeviceId,
      toUnit: normaliseUnit(row.toUnit),
      services: list(row.services).map((service) => service as ProjectConnectionService).filter((service) => SERVICE_TYPES.has(service)),
      operatingModeIds: list(row.operatingModeIds),
      notes: cleanText(row.notes) || undefined,
    }];
  });

  const technicalCheckRecords: ProjectTechnicalCheckRecord[] = technicalCheckRecordsRaw.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    const checkId = cleanText(row.checkId);
    const evidence = cleanText(row.evidence);
    if (!checkId || !evidence) return [];
    return [{ checkId, evidence, evidenceFingerprint: cleanText(row.evidenceFingerprint), reviewedAt: cleanText(row.reviewedAt) || nowIso() }];
  });

  const roomPlan = normaliseProjectRoomPlan(record.roomPlan, devices, connections);
  return {
    schemaVersion: PROJECT_TOPOLOGY_SCHEMA_VERSION,
    mode: record.mode === "advanced" ? "advanced" : "simple",
    locations,
    devices,
    connections: roomPlan ? reconcileRoomPlanLengths(roomPlan, connections) : connections,
    ...(roomPlan && { roomPlan }),
    signalRequirements,
    operatingModes,
    signalExclusions,
    technicalCheckRecords,
    generatedFromDiscovery: Boolean(record.generatedFromDiscovery),
    createdAt: cleanText(record.createdAt, blank.createdAt),
    updatedAt: cleanText(record.updatedAt, blank.updatedAt),
  };
}

export function generateProjectTopologyFromDiscovery(seed: DiscoveryTopologySeed): ProjectTopology {
  const existing = normaliseProjectTopology(seed.existing);
  if (existing.devices.length > 0 || existing.connections.length > 0) return existing;
  const answers = seed.answers ?? {};
  const notes = seed.notes ?? {};
  const application = cleanText(seed.application, list(answers.opportunity).join(" "));
  const blob = textBlob(answers, notes, application);
  const scale = list(answers.scale).join(" ");
  const chosenCameraPath = list(answers["uc-multi-camera-path"])[0];
  const networkDistribution = discoveryNetworkDistributionRequested({ networkPathSelection: answers["network-path"] });
  const networked = (networkDistribution || /av-over-ip|distributed|building-wide|campus|managed-network|av vlan|networkhd|network-video-sources|cameras-ndi-network-streams/.test(blob)
    || ["source-position-network", "source-position-other-room", "source-position-other-building"].some((value) => list(answers["locations-connections"]).includes(value))
    || list(answers["uc-purpose"]).includes("live-stream-out")
    || list(answers["uc-camera"]).includes("ndi-network-camera")
    || chosenCameraPath === CAMERA_BRIDGE.networkHd || chosenCameraPath === CAMERA_BRIDGE.ndiUc) && !isNetworkDistributionExcluded(answers["network-path"]);
  const avOverIpVideo = networked && (networkDistribution || chosenCameraPath === CAMERA_BRIDGE.networkHd || /av-over-ip|networkhd|av vlan|network-video-sources|cameras-ndi-network-streams/.test(blob));
  const timestamp = nowIso();
  const locationIds = new Set<string>();
  const deviceIds = new Set<string>();
  const connectionIds = new Set<string>();
  const locations: ProjectLocation[] = [];
  const devices: ProjectDevice[] = [];
  const connections: ProjectConnection[] = [];

  const addLocation = (id: string, name: string, type: ProjectLocationType): ProjectLocation => {
    const existingLocation = locations.find((item) => item.id === id);
    if (existingLocation) return existingLocation;
    locationIds.add(id);
    const location = { id, name, type };
    locations.push(location);
    return location;
  };

  const table = addLocation("location-table", /classroom|lecture|teaching/.test(blob) ? "Lectern / teaching position" : "Table / presenter position", /classroom|lecture|teaching/.test(blob) ? "lectern" : "table");
  const front = addLocation("location-front", /projector/.test(blob) ? "Projector / front-of-room" : "Display wall", /projector/.test(blob) ? "projector-position" : "display-wall");
  const rack = addLocation("location-room-rack", "Room rack / local equipment", "room-rack");
  const ceiling = /camera|microphone|ceiling|video-conferencing|conferencing|recording|streaming|camera-distribution/.test(blob) ? addLocation("location-ceiling", "Ceiling / camera position", "ceiling") : null;
  const central = /building-wide|campus|multi-room|central/.test(blob) ? addLocation("location-central-rack", "Central communications room", "central-rack") : null;
  const localCupboard = list(answers["locations-connections"]).includes("source-position-local-cupboard")
    ? addLocation("location-local-cupboard", "Local equipment cupboard", "local-cupboard") : null;
  const remoteRoom = list(answers["locations-connections"]).includes("source-position-other-room")
    ? addLocation("location-other-room", "Another room on this site", "other-room") : null;
  const remoteBuilding = list(answers["locations-connections"]).includes("source-position-other-building")
    ? addLocation("location-other-building", "Another building / remote site", "other-building") : null;
  const network = networked ? addLocation("location-av-network", "AV network / VLAN", "network") : null;

  const addDevice = (input: Omit<ProjectDevice, "id"> & { id?: string }): ProjectDevice => {
    const id = input.id || uniqueId("device", deviceIds);
    deviceIds.add(id);
    const device = { ...input, generatedByDiscovery: input.generatedByDiscovery ?? true, id };
    devices.push(device);
    return device;
  };

  const core = addDevice({
    id: "device-system-core",
    name: networked ? "WyreStorm encoder / switching path TBC" : "WyreStorm switcher / transport path TBC",
    category: networked ? "avoip-core" : "switching-core",
    locationId: central?.id ?? rack.id,
    quantity: 1,
    thirdParty: false,
    status: "assumed",
    notes: "Placeholder until product selection confirms the WyreStorm architecture.",
  });

  const networkDevice = network ? addDevice({
      id: "device-av-network",
      name: "Managed AV network / VLAN",
      category: "network",
      locationId: network.id,
      quantity: 1,
      thirdParty: true,
      status: hasAnswer(answers, "infrastructure", "managed-network") ? "confirmed" : "assumed",
      notes: "Confirm switch class, multicast/IGMP, bandwidth, ownership and controller dependencies.",
    }) : null;
  const videoNetwork = avOverIpVideo ? networkDevice : null;

  const sourcePlan = buildDiscoverySourcePlan({
    answers, notes, blob, rack, table, front, ceiling, central, localCupboard, remoteRoom, remoteBuilding, network,
    addLocation, addDevice,
  });
  const {
    sourceDevices, conferencingRequired, recordingRequired,
    liveStreamRequired, cameraDistributionRequired, microphonesOnlyRequired,
    multiCameraRequired, ndiMultiCamera, cameraBridge, explicitNoCamera,
  } = sourcePlan;

  const explicitDisplayCount = capturedExactCount(answers["display-count-exact"]);
  const outputCount = derivedDiscoveryDisplayFeeds(answers)?.min ?? explicitDisplayCount ?? displayCountFrom(answers.displays);
  const displayRoles = readDiscoveryDisplayRoles(answers);
  const displayDestinations: DiscoveryDisplayDestination[] = [];
  const wallOutput = hasAnswer(answers, "displays", "video-wall-output") || /video wall|led wall/.test(blob);
  if (displayRoles.length) {
    displayDestinations.push(...buildDiscoveryDisplayDestinations(answers, addLocation, addDevice));
  } else if (wallOutput) {
    const device = addDevice({
      id: "device-wall-processor",
      name: /led wall/.test(blob) ? "LED processor / display canvas" : "Video wall / wall processor",
      category: "display",
      locationId: front.id,
      quantity: 1,
      thirdParty: true,
      status: "assumed",
    });
    displayDestinations.push({ device, key: device.id });
  } else {
    for (let index = 0; index < outputCount; index += 1) {
      const device = addDevice({
        id: `device-display-${index + 1}`,
        name: outputCount > 1 ? `Display / output ${index + 1}` : "Main display / projector",
        category: "display",
        locationId: front.id,
        quantity: 1,
        thirdParty: true,
        status: "assumed",
      });
      displayDestinations.push({ device, key: device.id });
    }
  }

  // WINGMAN_DISCOVERY_UC_DEVICE_DEPENDENCIES_START
  const usbValues = withLaptopUsbHost([
    ...list(answers.usb),
    ...list(answers["usb-path"]),
  ], answers["byod-connection-points"]);
  const audioByOthers = list(answers.audio).includes("audio-by-others");
  const usbEnabled = !usbValues.some(value => ["no-usb", "no-usb-path-needed"].includes(value));
  const usbHostSwitchNeeded = usbEnabled && usbValues.includes("switchable-host-usb");
  const touchNeeded = usbEnabled && usbValues.includes("interactive-usb");
  const touchOperation = list(answers["usb-touch-operation"])[0];
  const kvmNeeded = usbEnabled && usbValues.includes("remote-kvm");
  const kvmComputerNames = [...new Set([
    cleanText(answers["kvm-computer"]),
    ...cleanText(answers["kvm-other-computers"]).split("\n").map(name => name.trim()),
  ].filter(Boolean))];
  const meetingPlatforms = list(answers["uc-platform"]);
  const dedicatedMeetingHost = meetingPlatforms.some(value =>
    ["microsoft-teams-room", "zoom-room", "room-pc-conferencing", "hardware-codec"].includes(value));
  const needsFixedHost = usbEnabled && (usbHostSwitchNeeded || (kvmNeeded && !kvmComputerNames.length) ||
    usbValues.includes("room-pc-uc") || dedicatedMeetingHost || touchOperation === "touch-fixed-host" || touchOperation === "touch-follows-video");
  const needsGuestHost = usbEnabled && (usbHostSwitchNeeded || usbValues.includes("byod-byom") ||
    usbValues.includes("user-laptop-host") || meetingPlatforms.includes("byom-user-laptop") ||
    touchOperation === "touch-guest-host" || touchOperation === "touch-follows-video");
  const addUsbEndpoint = (id: string, name: string, category: string, locationId: string) =>
    addDevice({ id, name, category, locationId, quantity: 1, thirdParty: true, status: "unknown" });
  const physicalInputs = readDiscoverySourceInputs(answers["physical-source-inputs"]);
  const sourceForType = (type: string) => sourceDevices.find(device => device.id === uniqueSourceInputId(physicalInputs, type));
  const roomHost = needsFixedHost
    ? sourceForType("room-pc-uc-source") ?? sourceDevices.find(device => device.id === "device-workflow-room-pc-uc-source") ??
        addUsbEndpoint("device-room-host", "Room PC / UC appliance", "usb-host", rack.id)
    : null;
  const userLaptop = sourceForType("user-laptops") ?? sourceDevices.find(device => device.id === "device-user-laptop") ??
    (needsGuestHost ? addUsbEndpoint("device-guest-usb-host", "Guest laptop", "usb-host", table.id) : null);
  const selectedCameraTypes = list(answers["uc-camera"]);
  const cameraUsb = usbEnabled && (selectedCameraTypes.some(value => ["fixed-usb-camera", "usb-ptz-camera"].includes(value)) ||
    (selectedCameraTypes.length === 0 && usbValues.includes("usb-camera-audio")));
  const conferencingUsb = usbEnabled && conferencingRequired && !usbValues.includes("unknown-usb");
  const host = needsGuestHost && !usbHostSwitchNeeded ? userLaptop : roomHost ?? userLaptop ??
    (conferencingUsb || cameraUsb || touchNeeded
      ? addUsbEndpoint("device-uc-host-tbc", "Computer for room devices — confirm host", "usb-host", rack.id)
      : null);
  const usbSwitch = usbHostSwitchNeeded || (touchNeeded && touchOperation === "touch-follows-video")
    ? addUsbEndpoint("device-usb-host-switch", "Room and guest USB switching — verify compatibility", "usb-switch", table.id)
    : null;

  const microphoneRequired = !audioByOthers && !list(answers["uc-microphones"]).includes("no-microphones") && (
    conferencingRequired || recordingRequired || microphonesOnlyRequired
  );
  const microphoneQuantity = 1; // A pickup-zone count describes coverage, not hardware quantities.
  const audioProcessingValues = list(answers["uc-audio-processing"]);
  const microphoneConnectionValues = list(answers["uc-microphone-connection"]);
  const microphoneServices: ProjectConnectionService[] = [
    ...(microphoneConnectionValues.some((value) => value.includes("analogue") || value.includes("phantom")) ? ["analogue-audio" as const] : []),
    ...(microphoneConnectionValues.some((value) => value.includes("dante") || value.includes("network")) ? ["ethernet" as const] : []),
    ...(microphoneConnectionValues.some((value) => value.includes("usb")) ? ["usb-2" as const] : []),
    ...(microphoneConnectionValues.some((value) => value.includes("digital-audio")) ? ["embedded-audio" as const] : []),
  ];

  const microphoneInterfaceNote = microphoneConnectionValues.length > 0
    ? `Specified microphone interfaces: ${microphoneConnectionValues.join(", ")}. Confirm channel count, gain, phantom power, clocking and conversion.`
    : "Confirm microphone transport, channel count, gain, phantom power and DSP input allocation.";

  const roomMicrophone = microphoneRequired
    ? addDevice({
        id: "device-room-microphone",
        name: microphonesOnlyRequired
          ? "Room microphone system"
          : "Room microphone / conferencing audio",
        category: "microphone",
        locationId: ceiling?.id ?? table.id,
        quantity: microphoneQuantity,
        thirdParty: true,
        status: "assumed",
        notes:
          "Confirm microphone type, count, USB/analogue/Dante connection, DSP and echo-cancellation requirements.",
      })
    : null;

  const roomAudioDsp = microphoneRequired && (
    audioProcessingValues.some((value) => value !== "direct-integrated-audio" && value !== "unknown-audio-processing")
  ) ? addDevice({
    id: "device-room-audio-dsp",
    name: "Room audio DSP / mixer / bridge",
    category: "audio-processor",
    locationId: rack.id,
    quantity: 1,
    thirdParty: true,
    status: audioProcessingValues.includes("unknown-audio-processing") ? "unknown" : "assumed",
    notes: "Confirm I/O count, DSP/AEC/automix, USB-Dante-analogue bridging, reinforcement, recording mixes, zones, control and commissioning responsibility.",
  }) : null;

  const recordingCapture = recordingRequired
    ? addDevice({
        id: "device-recording-capture",
        name: "Recording / streaming capture path TBC",
        category: "capture",
        locationId: rack.id,
        quantity: 1,
        thirdParty: true,
        status: "unknown",
        notes:
          "Confirm recording platform, capture inputs, audio mix, programme output and streaming destination.",
      })
    : null;

  const liveStreamEncoder = liveStreamRequired
    ? addDevice({
        id: "device-live-stream-encoder",
        name: "Live-stream encoder TBC",
        category: "encoder",
        locationId: rack.id,
        quantity: 1,
        thirdParty: true,
        status: "unknown",
        notes: "Confirm an available live-stream encoder for the programme feed, audio mix, platform, wired network and upload capacity.",
      })
    : null;

  const ucCameraBridge = cameraBridge.kind === "wired" || cameraBridge.kind === "ndiUc";
  const bridgeViews = list(answers[CAMERA_BRIDGE_VIEWS]);
  const cameraRoutingBridge = !explicitNoCamera && (cameraDistributionRequired || multiCameraRequired)
    ? addDevice({
        id: "device-camera-routing-bridge",
        name: ndiMultiCamera
          ? "NHD-128-NDI-TRX NDI / NetworkHD bridge"
          : ucCameraBridge
            ? `${cameraBridge.sku} multi-camera bridge`
            : "Camera routing / bridge path TBC",
        category: "camera-bridge",
        locationId: rack.id,
        manufacturer: cameraBridge.sku ? "WyreStorm" : undefined,
        sku: cameraBridge.sku,
        quantity: 1,
        thirdParty: false,
        status: cameraBridge.sku ? "assumed" : "unknown",
        ports: ucCameraBridge ? [
          ...[1, 2].flatMap(number => [
            { id: `camera-hdmi-in-${number}`, name: `HDMI input ${number}`, connector: "HDMI", direction: "input" as const, services: ["video" as const, "embedded-audio" as const], status: "assumed" as const },
            { id: `camera-usb-in-${number}`, name: `USB camera input ${number}`, connector: "USB-A", direction: "input" as const, services: ["usb-3" as const], status: "assumed" as const },
          ]),
          ...(cameraBridge.kind === "ndiUc" ? [1, 2, 3, 4].map(number => ({
            id: `camera-ndi-in-${number}`, name: `NDI input ${number}`, connector: "Ethernet",
            direction: "input" as const, services: ["av-over-ip" as const, "ethernet" as const], status: "assumed" as const,
          })) : []),
          ...(cameraBridge.kind === "ndiUc" ? [{
            id: "camera-ndi-out", name: "NDI programme output", connector: "Ethernet",
            direction: "output" as const, services: ["av-over-ip" as const, "ethernet" as const], status: "assumed" as const,
          }] : []),
          { id: "camera-usb-host", name: "USB HOST / UVC camera feed", connector: "USB-C", direction: "output", services: ["usb-3"], status: "assumed" },
          { id: "camera-hdmi-out", name: "HDMI OUT / camera programme", connector: "HDMI", direction: "output", services: ["video", "embedded-audio"], status: "assumed" },
        ] : undefined,
        notes:
          ndiMultiCamera
            ? "Up to eight NDI HX inputs become NetworkHD soft sources. One NetworkHD channel can return to NDI. Confirm camera NDI format, firmware, PoE, managed network and call-host ingest."
            : ucCameraBridge
              ? [
                cameraBridge.kind === "ndiUc" ? "Allocate up to two HDMI, two USB and four NDI inputs. USB, HDMI and NDI carry the selected or composed feed."
                  : "Allocate up to two HDMI and two USB inputs. USB and HDMI carry the selected or composed feed.",
                bridgeViews.includes("bridge-single-view") ? "Require switching between individual cameras." : "",
                bridgeViews.includes("bridge-multiview") ? "Require a composed view. Confirm layouts and the maximum of four on-screen sources." : "",
                bridgeViews.includes("bridge-teams-app") ? TEAMS_BRIDGE_SETUP : "",
              ].filter(Boolean).join(" ")
              : "Confirm camera interfaces, exact quantity, per-input limits, simultaneous views and the required bridge or routing architecture.",
      })
    : null;

  const decoderAvailable = ndiMultiCamera && isWyreStormSkuCompareLeadAllowed("NHD-150-RX");
  const ndiMainDisplayDecoder = ndiMultiCamera
    ? addDevice({
        id: "device-ndi-main-display-decoder",
        name: decoderAvailable ? "NHD-150-RX main display decoder" : "NetworkHD main display decoder TBC",
        category: "decoder",
        locationId: front.id,
        manufacturer: decoderAvailable ? "WyreStorm" : undefined,
        sku: decoderAvailable ? "NHD-150-RX" : undefined,
        quantity: 1,
        thirdParty: false,
        status: decoderAvailable ? "assumed" : "unknown",
        notes: "Use as the main display decoder for the NetworkHD/NDI multi-camera workflow.",
      })
    : null;
  // WINGMAN_DISCOVERY_UC_DEVICE_DEPENDENCIES_END

  const controlValues = list(answers.control);
  const controlInterfaceValues = [
    "wall-keypad", "touch-panel", "custom-touch-panel", "software-app-control",
    "staff-mobile-control", "third-party-control", "central-operator-control",
    "source-selection-at-display", "independent-display-routing", "presets-schedules",
  ];
  if (controlValues.some((value) => controlInterfaceValues.includes(value))) {
    addDevice({
      id: "device-control-panel",
      name: controlValues.includes("central-operator-control") ? "Central operator source-routing control" : "Room source-selection control requirement",
      category: "control-requirement",
      locationId: controlValues.includes("central-operator-control") ? central?.id ?? rack.id : table.id,
      quantity: 1,
      thirdParty: true,
      status: "unknown",
      notes: `Functional requirement only; no control product or SKU selected. Confirm operator, interface, independent display/zone routing and integration scope. Captured needs: ${controlValues.filter((value) => controlInterfaceValues.includes(value)).join(", ")}.`,
    });
  }

  const locationById = new Map(locations.map((item) => [item.id, item]));
  const addConnection = (
    from: ProjectDevice,
    to: ProjectDevice,
    services: ProjectConnectionService[],
    preferred?: ProjectTransport,
    note?: string,
  ): ProjectConnection => {
    const fromLocation = locationById.get(from.locationId) ?? rack;
    const toLocation = locationById.get(to.locationId) ?? rack;
    const estimate = estimateBetween(fromLocation, toLocation, scale);
    const connection: ProjectConnection = {
      generatedByDiscovery: true,
      id: uniqueId("connection", connectionIds),
      fromDeviceId: from.id,
      toDeviceId: to.id,
      services,
      transport: preferred ?? chooseTransport(services, estimate, networked),
      ...estimate,
      status: "assumed",
      notes: note,
    };
    connection.scope = inferConnectionScope(connection, devices, locations);
    connections.push(connection);
    return connection;
  };
  const basebandVideo: ProjectConnectionService[] = ["video", "embedded-audio"];
  const networkVideo: ProjectConnectionService[] = ["av-over-ip", "ethernet", "video", "embedded-audio"];
  function addLocalVideoPath(from: ProjectDevice, to: ProjectDevice, connector: "hdmi" | "usb-c" | "unknown", fromPort?: string, toPort?: string) {
    const fromLocation = locationById.get(from.locationId) ?? rack;
    const toLocation = locationById.get(to.locationId) ?? rack;
    const estimate = estimateBetween(fromLocation, toLocation, scale);
    const transport = chooseTransport(basebandVideo, estimate, false);
    if (transport !== "hdbaset-3") {
      const direct = addConnection(from, to, basebandVideo, transport === "hdmi" ? connector : transport);
      direct.fromPort = fromPort;
      direct.toPort = toPort;
      return;
    }
    const pathId = [from.id, to.id, toPort].filter(Boolean).join("-");
    const tx = addDevice({
      id: `extender-tx-${pathId}`, name: `HDBaseT transmitter at ${from.name}`,
      category: "hdbaset-transmitter", signalRole: "processor", locationId: from.locationId,
      quantity: from.quantity, thirdParty: false, status: "assumed",
      notes: "Planning placeholder. Confirm source input (HDMI or USB-C), required USB services and matched receiver.",
    });
    const rx = addDevice({
      id: `extender-rx-${pathId}`, name: `HDBaseT receiver at ${to.name}`,
      category: "hdbaset-receiver", signalRole: "processor", locationId: to.locationId,
      quantity: from.quantity, thirdParty: false, status: "assumed",
      notes: "Planning placeholder. Verify the matching transmitter, supported timing and installed cable category.",
    });
    for (let unit = 1; unit <= from.quantity; unit += 1) {
      const input = addConnection(from, tx, basebandVideo, connector, "Short lead to the transmitter. Confirm source and transmitter connectors.");
      input.fromUnit = unit;
      input.fromPort = fromPort;
      input.toUnit = unit;
      const trunk = addConnection(tx, rx, basebandVideo, "hdbaset-3", "Dedicated category cable from transmitter to receiver. Verify the selected HDBaseT class and cable reach.");
      trunk.fromUnit = unit;
      trunk.toUnit = unit;
      const output = addConnection(rx, to, basebandVideo, "hdmi", "Short HDMI output lead from the receiver.");
      output.fromUnit = unit;
      output.toPort = toPort;
    }
  }
  function addVideoSource(source: ProjectDevice, connector: "hdmi" | "usb-c" | "unknown", fromPort?: string) {
    if (!videoNetwork) {
      addLocalVideoPath(source, core, connector, fromPort);
      return;
    }
    const encoder = addDevice({
      id: `encoder-${source.id}`,
      name: `Encoder for ${source.name}`,
      category: "avoip-encoder",
      signalRole: "processor",
      locationId: source.locationId,
      quantity: source.quantity,
      thirdParty: false,
      status: "assumed",
      notes: "Confirm the encoder SKU, native source input and any separate USB host connection.",
      ports: [
        { id: "source-in", name: "Source video input", connector: connector === "hdmi" ? "HDMI" : undefined, direction: "input", services: basebandVideo, status: "assumed" },
        { id: "network-out", name: "Network output", connector: "Ethernet", direction: "output", services: networkVideo, status: "assumed" },
      ],
    });
    for (let unit = 1; unit <= source.quantity; unit += 1) {
      const input = addConnection(source, encoder, basebandVideo, connector, "Short source lead. Verify native input or adapter support and confirm any separate USB host lead.");
      input.fromUnit = unit;
      input.fromPort = fromPort;
      input.toUnit = unit;
      input.toPort = encoder.ports?.[0].id;
      const uplink = addConnection(encoder, videoNetwork, networkVideo, "ip-av-vlan", "Survey the encoder-to-switch channel and identify its physical medium.");
      uplink.fromUnit = unit;
      uplink.fromPort = encoder.ports?.[1].id;
      uplink.lengthMode = "unknown";
      delete uplink.lengthMetres;
      delete uplink.estimateReason;
    }
  }
  // WINGMAN_DISCOVERY_SOURCE_UC_CONNECTIONS_START
  const cameraDestinations = discoveryCameraDestinations(answers);
  const cameraPort = { "usb-data": 0, hdmi: 0, ndi: 0 };
  sourceDevices.forEach((source) => {
    const input = physicalInputs.find(row => source.id === `device-input-${row.id}`);
    if (input) {
      const connector = input.deskBox ? undefined : sourceInputConnectors.find(option => option.value === input.connector);
      const outbound = roomAvOutputTypes.has(input.type);
      const hdmiUsbHost = sourceInputUsesHdmiUsbHost(input, outbound);
      const transport = input.deskBox ? (hdmiUsbHost ? "hdmi" : "unknown") : connector?.transport ?? "unknown";
      if (!outbound && (transport === "hdmi" || transport === "usb-c")) {
        addVideoSource(source, transport, source.ports?.[0]?.id);
        if (hdmiUsbHost) connectSourceUsbHost({ source, core, usbSwitch, roomHost, userLaptop, addConnection });
        return;
      }
      const route = addConnection(outbound ? core : source, outbound ? source : core, ["video"], transport);
      if (outbound) route.toPort = source.ports?.[0]?.id;
      else route.fromPort = source.ports?.[0]?.id;
      return;
    }
    if (source.id === "device-camera" && !cameraRoutingBridge && cameraUsb && cameraDestinations.length === 1 && cameraDestinations[0] === "camera-to-conferencing") return;

    if (source.id === "device-network-video-source") {
      addConnection(
        source,
        videoNetwork ?? core,
        networkVideo,
        "ip-av-vlan",
        "Confirm the network video format and encoder, decoder or bridge requirement.",
      );
      return;
    }

    if (source.category === "camera" && cameraRoutingBridge) {
      const cameraInput = sourcePlan.cameraInputs.get(source.id);
      const input = cameraInput === "ndi" && !networked ? "unknown" : cameraInput ?? "unknown";
      const cameraServices: ProjectConnectionService[] = input === "ndi" ? ["av-over-ip", "ethernet"]
        : input === "usb-data" ? ["usb-3"] : ["video"];

      for (let unit = 1; unit <= source.quantity; unit += 1) {
        const route = addConnection(source, cameraRoutingBridge, cameraServices, input === "ndi" ? "ip-av-vlan" : input,
          input === "ndi" ? "NDI camera feed over the AV network. Confirm NDI flavour and firmware compatibility."
            : "Confirm this camera’s output format and assign one compatible bridge input.");
        route.fromUnit = unit;
        if (ucCameraBridge && input !== "unknown") {
          route.toPort = `camera-${input === "usb-data" ? "usb" : input}-in-${++cameraPort[input]}`;
        }
      }
      return;
    }

    if (
      source.category === "camera" &&
      (sourcePlan.cameraInputs.get(source.id) === "ndi" || /ndi|network/.test(source.name.toLowerCase()))
    ) {
      addConnection(
        source,
        videoNetwork ?? core,
        networkVideo,
        "ip-av-vlan",
        "Confirm camera stream format and bridge/decoder requirement.",
      );
      return;
    }

    if (source.id === "device-user-laptop") {
      const byodPoints = list(answers["byod-connection-points"]);
      const hdmi = byodPoints.some((point) => point === "byod-hdmi-input" || point === HDMI_WITH_USB_HOST);
      const usbC = byodPoints.some((point) => point === "byod-usbc-input" || point === "byod-usbc-power" || point === USB_C_MST);
      addVideoSource(source, hdmi && !usbC ? "hdmi" : usbC && !hdmi ? "usb-c" : "unknown");
      return;
    }

    addVideoSource(source, source.id === "device-wireless-receiver" || sourcePlan.cameraInputs.get(source.id) === "hdmi" ? "hdmi" : "unknown");
  });

  if (cameraRoutingBridge && (!ucCameraBridge || cameraDestinations.some(destination => ["camera-to-displays", "camera-to-multiview"].includes(destination)))) {
    const route = addConnection(
      cameraRoutingBridge,
      ndiMultiCamera && videoNetwork ? videoNetwork : core,
      ndiMultiCamera ? ["av-over-ip", "video", "embedded-audio"] : ["video", "embedded-audio"],
      ndiMultiCamera ? "ip-av-vlan" : ucCameraBridge ? "hdmi" : "unknown",
      "Camera routing or distribution path; validate the final bridge and transport.",
    );
    if (ucCameraBridge) route.fromPort = "camera-hdmi-out";
  }

  if (ndiMainDisplayDecoder) {
    addConnection(
      videoNetwork ?? core,
      ndiMainDisplayDecoder,
      ["av-over-ip", "video", "embedded-audio"],
      "ip-av-vlan",
      "Main display decode path for NetworkHD sources and NDI camera streams.",
    );
  }

  if (liveStreamEncoder) {
    addConnection(
      ndiMainDisplayDecoder ?? cameraRoutingBridge ?? core,
      liveStreamEncoder,
      ["video", "embedded-audio"],
      "hdmi",
      ["Confirm a verified HDMI programme feed for the live-stream encoder.", notes["stream-feed"], notes["stream-audience"]].filter(Boolean).join(" "),
    );
  }

  displayDestinations.forEach(({ device: display, key, inputPort }) => {
    if (ndiMainDisplayDecoder) {
      addConnection(ndiMainDisplayDecoder, display, basebandVideo, "hdmi").toPort = inputPort;
      return;
    }
    if (!videoNetwork) {
      addLocalVideoPath(core, display, "hdmi", undefined, inputPort);
      return;
    }
    const decoder = addDevice({
      id: `decoder-${key}`,
      name: `Decoder for ${display.name}`,
      category: "avoip-decoder",
      signalRole: "processor",
      locationId: display.locationId,
      quantity: 1,
      thirdParty: false,
      status: "assumed",
      notes: "Confirm decoder compatibility with the encoder series and display timing.",
      ports: [
        { id: "network-in", name: "Network input", connector: "Ethernet", direction: "input", services: networkVideo, status: "assumed" },
        { id: "display-out", name: "Display output", connector: "HDMI", direction: "output", services: basebandVideo, status: "assumed" },
      ],
    });
    const drop = addConnection(videoNetwork, decoder, networkVideo, "ip-av-vlan", "Survey the switch-to-decoder channel and identify its physical medium.");
    drop.toPort = decoder.ports?.[0].id;
    drop.lengthMode = "unknown";
    delete drop.lengthMetres;
    delete drop.estimateReason;
    const output = addConnection(decoder, display, basebandVideo, "hdmi", "Short decoder output lead. Confirm the display input and native timing.");
    output.fromPort = decoder.ports?.[1].id;
    output.toPort = inputPort;
  });

  const camera = devices.find(item => item.id === "device-camera");
  const usbService = discoveryUsbDataService(usbValues);
  const usbRouteNote = "Confirm the endpoint interface, bandwidth, cable reach and switching behaviour.";
  const sharedUsbHost = usbSwitch ?? host;
  if (usbSwitch && roomHost && userLaptop) {
    const sharedServices: ProjectConnectionService[] = usbService === "usb-3" ? ["usb-3", "usb-2"] : ["usb-2"];
    connectUsbSwitchHosts({ usbSwitch, roomHost, userLaptop, sharedServices, usbRouteNote, addConnection });
  }
  const cameraToCall = conferencingRequired && (!cameraDestinations.length || cameraDestinations.includes("camera-to-conferencing"));
  if (cameraRoutingBridge && ucCameraBridge && cameraToCall && sharedUsbHost && usbEnabled) {
    const route = addConnection(cameraRoutingBridge, sharedUsbHost, ["usb-3"], "usb-data", "The host sees the bridge as one UVC camera carrying the selected or composed feed.");
    route.fromPort = "camera-usb-host";
  } else if (ndiMainDisplayDecoder && cameraToCall) {
    const capture = addUsbEndpoint("device-networkhd-uc-return", "NetworkHD camera programme to call host — confirm capture", "capture", rack.id);
    addConnection(ndiMainDisplayDecoder, capture, ["video"], "unknown",
      "Confirm how the display programme will be captured for the call. Verify HDMI distribution/capture or a separate compatible NDI ingest path.");
    if (sharedUsbHost) addConnection(capture, sharedUsbHost, ["video"], "unknown", "Confirm a compatible camera ingest interface on the Teams or other meeting host.");
  } else if (camera && !cameraRoutingBridge && sharedUsbHost && cameraUsb) {
    addConnection(camera, sharedUsbHost, [usbService], undefined, usbRouteNote);
  } else if (!camera && sharedUsbHost && usbEnabled && usbValues.includes("usb3-high-bandwidth-path")) {
    const peripheral = addUsbEndpoint("device-usb3-peripheral-tbc", "High-bandwidth USB peripheral — confirm device", "usb-peripheral", front.id);
    addConnection(peripheral, sharedUsbHost, ["usb-3"], undefined, usbRouteNote);
  }
  const touchHost = touchOperation === "touch-fixed-host" ? roomHost : touchOperation === "touch-guest-host" ? userLaptop : sharedUsbHost;
  if (touchNeeded && touchHost) {
    const touch = addUsbEndpoint("device-interactive-usb", "Interactive display touch return", "usb-peripheral", front.id);
    addConnection(touch, touchHost, ["usb-2"], undefined, "Confirm which computer receives touch and whether it follows the selected video.");
  }
  if (kvmNeeded) {
    const operatorPosition = cleanText(answers["kvm-operator-position"]);
    const operatorLocation = operatorPosition
      ? addLocation("location-kvm-operator", operatorPosition, "custom") : table;
    locationById.set(operatorLocation.id, operatorLocation);
    const station = addUsbEndpoint("device-kvm-station", "Keyboard and mouse station", "kvm-station", operatorLocation.id);
    const computerLocation = kvmComputerNames.some(name => !devices.some(device => device.name.toLowerCase() === name.toLowerCase()))
      ? addLocation("location-kvm-computer-tbc", "Computer position to confirm", "unknown") : rack;
    locationById.set(computerLocation.id, computerLocation);
    const computers = kvmComputerNames.length ? kvmComputerNames.map((name, index) =>
      devices.find(device => device.name.toLowerCase() === name.toLowerCase()) ??
        addUsbEndpoint(`device-kvm-computer-${index + 1}`, name, "usb-host", computerLocation.id)
    ) : roomHost ? [roomHost] : [];
    const behaviour = list(answers["usb-kvm-operation"])[0];
    const switchingNote = behaviour === "kvm-video-follows" ? "Keyboard, mouse and picture switch together."
      : behaviour === "kvm-independent-video" ? "The picture and keyboard/mouse must switch independently."
        : "Verify the required operator picture and the KVM path.";
    computers.forEach(computer => {
      addConnection(station, computer, ["usb-kvm"], undefined, switchingNote);
      addConnection(computer, station, ["video"], undefined, switchingNote);
    });
  }

  if (roomMicrophone) {
    if (roomAudioDsp) {
      addConnection(roomMicrophone, roomAudioDsp, microphoneServices, undefined, microphoneInterfaceNote);
      if (conferencingUsb && sharedUsbHost) {
        addConnection(roomAudioDsp, sharedUsbHost, ["usb-2"], undefined, "Microphone mix to the active meeting host.");
        addConnection(sharedUsbHost, roomAudioDsp, ["usb-2"], undefined, "Far-end playback and echo-cancellation reference.");
      }
      addConnection(roomAudioDsp, core, ["analogue-audio", "embedded-audio", "ethernet"], undefined, "Confirm programme audio, reinforcement, Dante/analogue bridging, zones and control.");
    } else if (conferencingUsb && sharedUsbHost && microphoneServices.includes("usb-2")) {
      addConnection(
        roomMicrophone,
        sharedUsbHost,
        ["usb-2"],
        undefined,
        "Confirm whether the microphone connects by USB, DSP, analogue audio or Dante and where echo cancellation occurs.",
      );
    } else {
      addConnection(
        roomMicrophone,
        core,
        microphoneServices,
        undefined,
        "Confirm microphone pre-amplification, DSP, mixing and programme-audio routing.",
      );
    }
  }

  if (recordingCapture) {
    addConnection(
      ucCameraBridge && cameraRoutingBridge && cameraDestinations.includes("camera-to-recording") ? cameraRoutingBridge : core,
      recordingCapture,
      ["video", "embedded-audio"],
      undefined,
      "Confirm the capture resolution, programme output, audio mix and recording/streaming platform.",
    );

    if (roomMicrophone) {
      addConnection(
        roomAudioDsp ?? roomMicrophone,
        recordingCapture,
        ["analogue-audio"],
        "analogue-audio",
        "Confirm whether the microphone reaches the recording system directly or through a DSP/mixer.",
      );
    }
  }
  // WINGMAN_DISCOVERY_SOURCE_UC_CONNECTIONS_END

  const controlPanel = devices.find((item) => item.id === "device-control-panel");
  if (controlPanel) addConnection(controlPanel, core, [], "unknown", "Verify which devices are controlled and the required control interfaces.");

  if (networkDevice) {
    if (!connections.some((item) => item.toDeviceId === networkDevice.id || item.fromDeviceId === networkDevice.id)) {
      addConnection(core, networkDevice, ["ethernet", "av-over-ip"], "ip-av-vlan", "Logical AV network connection; endpoint patch leads remain separate.");
    }
    if (liveStreamEncoder) {
      addConnection(
        liveStreamEncoder,
        networkDevice,
        ["ethernet"],
        "shared-ip-network",
        "Confirm the wired uplink reaches the agreed public streaming platform or private audience and has sufficient sustained upload capacity.",
      );
    }
  }

  const legacyLength = legacyDistanceMetres(answers.distance);
  if (legacyLength !== undefined && connections.length) {
    const longest = connections.reduce((best, current) => (current.lengthMetres ?? 0) > (best.lengthMetres ?? 0) ? current : best, connections[0]);
    longest.lengthMode = "estimated";
    longest.lengthMetres = legacyLength;
    longest.estimateReason = "Migrated from the previous overall distance answer";
    longest.transport = chooseTransport(longest.services, longest, networked);
  }

  return {
    schemaVersion: PROJECT_TOPOLOGY_SCHEMA_VERSION,
    mode: "simple",
    locations,
    devices,
    connections,
    ...(existing.roomPlan && { roomPlan: existing.roomPlan }),
    ...(existing.operatingModes?.length && { operatingModes: existing.operatingModes }),
    generatedFromDiscovery: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function projectTopologyHasContent(value: unknown): boolean {
  const topology = normaliseProjectTopology(value);
  return topology.devices.length >= 2 && topology.connections.length >= 1;
}
