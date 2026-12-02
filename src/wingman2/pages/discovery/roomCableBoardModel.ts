import type {
  ProjectConnection, ProjectConnectionService, ProjectDevice, ProjectDeviceSignalRole,
  ProjectTopology, ProjectTransport,
} from "../../lib/projectTopology";

export const cableDeviceTypes = {
  laptop: { name: "Laptop", role: "source" },
  player: { name: "Media player", role: "source" },
  desk: { name: "In-desk connection", role: "processor" },
  switcher: { name: "AV switcher", role: "processor" },
  transmitter: { name: "Transmitter", role: "processor" },
  receiver: { name: "Receiver", role: "processor" },
  encoder: { name: "Encoder", role: "processor" },
  decoder: { name: "Decoder", role: "processor" },
  network: { name: "Network switch", role: "infrastructure" },
  camera: { name: "Camera", role: "source" },
  peripheral: { name: "USB peripheral", role: "other" },
  audio: { name: "Loudspeaker", role: "destination" },
  display: { name: "Display", role: "destination" },
  projector: { name: "Projector", role: "destination" },
} satisfies Record<string, { name: string; role: ProjectDeviceSignalRole }>;

export type CableDeviceType = keyof typeof cableDeviceTypes;

const video: ProjectConnectionService[] = ["video"];
const networkVideo: ProjectConnectionService[] = ["video", "av-over-ip", "ethernet"];

export const cableLayouts = {
  direct: { label: "Direct HDMI", devices: ["player", "switcher", "display"], transports: ["hdmi", "hdmi"] },
  hdbaset: { label: "HDBaseT kit", devices: ["player", "transmitter", "receiver", "display"], transports: ["hdmi", "unknown", "hdmi"] },
  avoip: { label: "AV over IP", devices: ["player", "encoder", "network", "decoder", "display"], transports: ["hdmi", "ip-av-vlan", "ip-av-vlan", "hdmi"] },
} satisfies Record<string, { label: string; devices: CableDeviceType[]; transports: ProjectTransport[] }>;

function boardDevice(type: CableDeviceType, locationId: string): ProjectDevice {
  const info = cableDeviceTypes[type];
  return {
    id: crypto.randomUUID(),
    name: info.name,
    category: type,
    signalRole: info.role,
    locationId,
    quantity: 1,
    thirdParty: false,
    ownership: "unassigned",
    status: "assumed",
  };
}

function planningLocations(topology: ProjectTopology) {
  const location = topology.locations.find((item) => item.type === "unknown") ??
    { id: crypto.randomUUID(), name: "Position to confirm", type: "unknown" as const };
  const locations = topology.locations.includes(location) ? topology.locations : [...topology.locations, location];
  return { locationId: location.id, locations };
}

export function dropCableDevice(topology: ProjectTopology, type: CableDeviceType) {
  const { locationId, locations } = planningLocations(topology);
  const device = boardDevice(type, locationId);
  const names = new Set(topology.devices.map((item) => item.name));
  const base = device.name;
  for (let number = 2; names.has(device.name); number += 1) device.name = `${base} ${number}`;
  return { ...topology, locations, updatedAt: new Date().toISOString(), devices: [...topology.devices, device] };
}

export function makeCableRoute(from: ProjectDevice, to: ProjectDevice) {
  const outputs = from.ports?.filter((port) => port.direction === "output") ?? [];
  const inputs = to.ports?.filter((port) => port.direction === "input") ?? [];
  return {
    id: crypto.randomUUID(), fromDeviceId: from.id, toDeviceId: to.id, fromUnit: 1, toUnit: 1,
    fromPort: outputs.length === 1 ? outputs[0].id : undefined,
    toPort: inputs.length === 1 ? inputs[0].id : undefined,
    services: [], transport: "unknown", lengthMode: "unknown", status: "unknown", generatedByDiscovery: false,
  } satisfies ProjectConnection & { generatedByDiscovery: false };
}

export function applyCableLayout(topology: ProjectTopology, key: keyof typeof cableLayouts): ProjectTopology {
  if (topology.devices.length) return topology;
  const layout = cableLayouts[key];
  const { locationId, locations } = planningLocations(topology);
  const devices = layout.devices.map((type) => boardDevice(type, locationId));
  const connections = layout.transports.map((transport, index) => ({
    ...makeCableRoute(devices[index], devices[index + 1]),
    transport,
    services: transport === "ip-av-vlan" ? networkVideo : video,
    status: "assumed" as const,
    notes: key === "hdbaset" && index === 1 ? "Dedicated category run. Confirm the paired kit and HDBaseT version." : undefined,
  }));
  return {
    ...topology, locations, devices, connections, updatedAt: new Date().toISOString(),
    signalRequirements: [{
      id: crypto.randomUUID(), fromDeviceId: devices[0].id, toDeviceId: devices[devices.length - 1].id,
      fromUnit: 1, toUnit: 1, services: video,
    }],
  };
}

export const cableBoardGeometry = { left: 24, top: 24, width: 142, height: 140, columnGap: 78, rowGap: 30 };

export function layoutCableBoard(devices: ProjectDevice[], connections: ProjectConnection[]) {
  const incoming = new Map(devices.map((device) => [device.id, 0]));
  const outgoing = new Map<string, Set<string>>();
  for (const route of connections) {
    if (!incoming.has(route.fromDeviceId) || !incoming.has(route.toDeviceId)) continue;
    const targets = outgoing.get(route.fromDeviceId) ?? new Set<string>();
    if (targets.has(route.toDeviceId)) continue;
    targets.add(route.toDeviceId);
    outgoing.set(route.fromDeviceId, targets);
    incoming.set(route.toDeviceId, incoming.get(route.toDeviceId)! + 1);
  }
  const queue = devices.filter((device) => incoming.get(device.id) === 0).map((device) => device.id);
  const columns = new Map<string, number>();
  for (const id of queue) {
    const next = (columns.get(id) ?? 0) + 1;
    for (const target of outgoing.get(id) ?? []) {
      columns.set(target, Math.max(columns.get(target) ?? 0, next));
      const remaining = incoming.get(target)! - 1;
      incoming.set(target, remaining);
      if (remaining === 0) queue.push(target);
    }
  }
  const rowsByColumn = new Map<number, number>();
  const { left, top, width, height, columnGap, rowGap } = cableBoardGeometry;
  const blocks = devices.map((device) => {
    const column = columns.get(device.id) ?? 0;
    const row = rowsByColumn.get(column) ?? 0;
    rowsByColumn.set(column, row + 1);
    return { device, x: left + column * (width + columnGap), y: top + row * (height + rowGap) };
  });
  return {
    blocks,
    width: Math.max(540, ...blocks.map((block) => block.x + width + left)),
    height: Math.max(190, ...blocks.map((block) => block.y + height + top)),
  };
}
