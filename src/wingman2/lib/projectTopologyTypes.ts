import type { AvCopperCategory, AvVideoTiming } from "./avCableLimits";
import type { ProjectRoomPlan } from "./projectRoomGeometry";
import type { RackMount } from "./rackMounting";

export type ProjectLocationType =
  | "table"
  | "lectern"
  | "floor-box"
  | "display-wall"
  | "ceiling"
  | "projector-position"
  | "room-rack"
  | "local-cupboard"
  | "central-rack"
  | "other-room"
  | "other-floor"
  | "other-building"
  | "network"
  | "custom"
  | "unknown";

export type ProjectDeviceStatus = "confirmed" | "assumed" | "unknown";
export type ProjectLengthMode = "estimated" | "confirmed" | "unknown";
export type ProjectConnectionScope = "local-patch" | "endpoint-route" | "infrastructure";
export type ProjectDeviceSignalRole = "source" | "processor" | "destination" | "infrastructure" | "other";
export type ProjectPortDirection = "input" | "output";
export type ProjectDeviceOwnership = "wyrestorm" | "third-party" | "unassigned";
export type ProjectPartitionState = "open" | "closed" | "not-applicable" | "unknown";

export type ProjectOperatingMode = {
  id: string;
  name: string;
  partitionState: ProjectPartitionState;
  notes?: string;
};

export type ProjectConnectionService =
  | "video"
  | "embedded-audio"
  | "analogue-audio"
  | "usb-2"
  | "usb-3"
  | "usb-kvm"
  | "ethernet"
  | "av-over-ip"
  | "rs232"
  | "ir"
  | "gpio-relay"
  | "dante-aes67"
  | "power";

export type ProjectTransport =
  | "hdmi"
  | "usb-c"
  | "displayport"
  | "hdbaset-2"
  | "hdbaset-3"
  | "fibre-mm"
  | "fibre-sm"
  | "ip-av-vlan"
  | "shared-ip-network"
  | "point-to-point-network"
  | "usb-data"
  | "usb-extender"
  | "rs232"
  | "ir"
  | "analogue-audio"
  | "dante-aes67"
  | "other"
  | "unknown";

export type ProjectLocation = {
  id: string;
  name: string;
  type: ProjectLocationType;
  roomId?: string;
  buildingId?: string;
  notes?: string;
  rackUnits?: number;
};

export type ProjectDevicePort = {
  id: string;
  direction: ProjectPortDirection;
  name: string;
  connector?: string;
  services: ProjectConnectionService[];
  status: ProjectDeviceStatus;
};

export type ProjectDevice = {
  substitution?: import("./equipmentSubstitution").EquipmentSubstitution;
  id: string;
  name: string;
  category: string;
  signalRole?: ProjectDeviceSignalRole;
  locationId: string;
  unitLocationIds?: Record<number, string>;
  unitRackMounts?: Record<number, RackMount & { locationId: string }>;
  manufacturer?: string;
  sku?: string;
  ownership?: ProjectDeviceOwnership;
  productRelationship?: "competitor" | "complementary";
  /** Per-unit switch-side reservation for all identical units on this row. */
  networkPower?: { sku: string; source: "local" | "poe"; allocatedWatts?: number };
  quantity: number;
  thirdParty: boolean;
  status: ProjectDeviceStatus;
  notes?: string;
  ports?: ProjectDevicePort[];
  /** Rebuilt from Discovery answers; user-added equipment remains unmarked. */
  generatedByDiscovery?: boolean;
};

export type ProjectConnection = {
  id: string;
  generatedByDiscovery?: boolean;
  fromDeviceId: string;
  /** One-based physical unit index. Missing values in legacy records mean unit 1. */
  fromUnit?: number;
  toDeviceId: string;
  /** One-based physical unit index. Missing values in legacy records mean unit 1. */
  toUnit?: number;
  fromPort?: string;
  /** When set, a processor's output segment only carries these input ports. */
  fromInputPortIds?: string[];
  toPort?: string;
  services: ProjectConnectionService[];
  transport: ProjectTransport;
  videoTiming?: AvVideoTiming;
  cableCategory?: AvCopperCategory;
  /** Inferred when absent so topology saved before schema v1 remains usable. */
  scope?: ProjectConnectionScope;
  lengthMode: ProjectLengthMode;
  lengthMetres?: number;
  estimateReason?: string;
  networkSegmentId?: string;
  /** One directed traffic allocation. Rates include overhead, budgets exclude reserved traffic. */
  bandwidth?: {
    uplink?: string;
    switchId?: string;
    capacityMbps?: number;
    streamMbps?: number;
    delivery?: "multicast" | "unicast";
    audioProtocol?: "dante" | "aes67";
    codec?: "h264" | "h265" | "other" | "sdvoe" | "jpeg2000" | "nhd" | "ndi" | "custom";
    streamTiming?: AvVideoTiming | "4k30-420";
    multicastGroup?: string;
    backupUplink?: string;
    backupSwitchId?: string;
    backupCapacityMbps?: number;
  };
  /** Empty or omitted means the route is available in every recorded operating mode. */
  operatingModeIds?: string[];
  status: ProjectDeviceStatus;
  notes?: string;
};

export type ProjectSignalRequirement = {
  id: string;
  fromDeviceId: string;
  fromUnit: number;
  toDeviceId: string;
  toUnit: number;
  services: ProjectConnectionService[];
  /** Empty or omitted means the requirement applies in every recorded operating mode. */
  operatingModeIds?: string[];
  notes?: string;
};

export type ProjectSignalExclusion = {
  id: string;
  fromDeviceId: string;
  fromUnit: number;
  toDeviceId: string;
  toUnit: number;
  services: ProjectConnectionService[];
  operatingModeIds: string[];
  notes?: string;
};

export type ProjectTechnicalCheckRecord = {
  checkId: string;
  evidence: string;
  evidenceFingerprint: string;
  reviewedAt: string;
};

export type ProjectTopology = {
  schemaVersion: number;
  mode: "simple" | "advanced";
  locations: ProjectLocation[];
  devices: ProjectDevice[];
  connections: ProjectConnection[];
  roomPlan?: ProjectRoomPlan;
  /** Explicit source-to-destination service paths the design is expected to provide. */
  signalRequirements?: ProjectSignalRequirement[];
  /** Partition/operating states used to scope route requirements and exclusions. */
  operatingModes?: ProjectOperatingMode[];
  /** Explicit paths that must not be available in the named operating modes. */
  signalExclusions?: ProjectSignalExclusion[];
  /** User-recorded evidence that closes generated technical review checks. */
  technicalCheckRecords?: ProjectTechnicalCheckRecord[];
  generatedFromDiscovery: boolean;
  createdAt: string;
  updatedAt: string;
};

export type DiscoveryTopologySeed = {
  answers?: Record<string, unknown>;
  notes?: Record<string, string>;
  application?: string;
  existing?: unknown;
};

export const PROJECT_TOPOLOGY_SCHEMA_VERSION = 1;

export function createBlankProjectTopology(): ProjectTopology {
  const timestamp = new Date().toISOString();
  return {
    schemaVersion: PROJECT_TOPOLOGY_SCHEMA_VERSION,
    mode: "simple",
    locations: [],
    devices: [],
    connections: [],
    signalRequirements: [],
    operatingModes: [],
    signalExclusions: [],
    technicalCheckRecords: [],
    generatedFromDiscovery: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
