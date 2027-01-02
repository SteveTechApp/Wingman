import { governedVideoRate } from "./networkStreamRates";
import { networkBandwidth } from "./networkBandwidth";
import { projectRouteCableCheck } from "./projectRouteCableCheck";
import { normaliseProjectTopology, PROJECT_TRANSPORT_OPTIONS, projectDeviceLocationId, type ProjectConnection, type ProjectConnectionScope, type ProjectTopology, type ProjectConnectionService, type ProjectDevice } from "./projectTopology";

export function projectTopologyLongestRun(value: unknown): number | undefined {
  const topology = normaliseProjectTopology(value);
  const values = topology.connections
    .filter((route) => route.lengthMode !== "unknown")
    .map((item) => item.lengthMetres)
    .filter((item): item is number => typeof item === "number" && Number.isFinite(item));
  return values.length ? Math.max(...values) : undefined;
}

export type ProjectTopologyDistanceSummary = {
  localPatchMaxMetres?: number;
  endpointRouteMaxMetres?: number;
  infrastructureMaxMetres?: number;
};

export type ProjectTopologyTechnicalCheck = {
  id: string;
  category: "compatibility" | "processor-capacity" | "network" | "installation-length" | "operating-mode" | "substitution";
  title: string;
  detail: string;
  status: "open" | "verified";
  /** Saved evidence, kept on reopened checks as their previous reference. */
  evidence?: string;
  evidenceFingerprint: string;
  /** True when a saved evidence record no longer matches the current route context. */
  reopened?: boolean;
};

export function isSignalRequirementEndpoint(device: ProjectDevice | undefined, direction: "input" | "output", services?: ProjectConnectionService[]) {
  if (device?.signalRole === (direction === "output" ? "source" : "destination")) return true;
  const isUsb = (service: ProjectConnectionService) => service === "usb-2" || service === "usb-3";
  return Boolean(device?.ports?.some(port => port.direction === direction
    && (services ? services.length && services.every(service => isUsb(service) && port.services.includes(service))
      : port.services.some(isUsb))));
}

/** Concrete evidence checks for the technical decisions a route graph cannot prove by reachability alone. */
export function projectTopologyTechnicalChecks(value: unknown): ProjectTopologyTechnicalCheck[] {
  const topology = normaliseProjectTopology(value);
  const checks: Array<Omit<ProjectTopologyTechnicalCheck, "status" | "evidence" | "evidenceFingerprint">> = [];
  const transportBlockers = new Set<string>();
  const networkDevices = new Map(topology.devices.map(device => [device.id, device.sku]));
  const traffic = topology.connections.filter(route => route.bandwidth).map(route => ({
    route, rate: governedVideoRate(route, networkDevices.get(route.fromDeviceId)),
  }));
  const loadIssues = networkBandwidth(topology).issues;
  const deviceById = new Map(topology.devices.map((device) => [device.id, device]));
  for (const device of topology.devices) {
    if (!device.substitution) continue;
    checks.push({
      id: `substitution-${device.id}`,
      category: "substitution",
      title: `Validate manual replacement: ${device.name}`,
      detail: `Verify ${device.quantity} × ${device.sku || device.name} for the ${device.category} role against manufacturer or site evidence. Check required formats, USB direction, protocol family, power, control and physical fit. Acknowledging the choice does not establish compatibility.`,
    });
  }
  const label = (deviceId: string, unit: number) => {
    const device = deviceById.get(deviceId);
    return `${device?.name ?? deviceId}${device && device.quantity > 1 ? ` unit ${unit}` : ""}`;
  };
  topology.connections.forEach((connection) => {
    const from = deviceById.get(connection.fromDeviceId);
    const to = deviceById.get(connection.toDeviceId);
    const fromPort = from?.ports?.find((port) => port.id === connection.fromPort);
    const toPort = to?.ports?.find((port) => port.id === connection.toPort);
    const cable = projectRouteCableCheck(connection, from, to);
    if (cable?.blocked) transportBlockers.add(`compatibility-${connection.id}`);
    checks.push({
      id: `compatibility-${connection.id}`,
      category: "compatibility",
      title: `Verify interface compatibility: ${label(connection.fromDeviceId, connection.fromUnit ?? 1)} → ${label(connection.toDeviceId, connection.toUnit ?? 1)}`,
      detail: `Confirm both connector types, signal format, resolution/frame rate, HDCP/EDID behavior where applicable, and that the selected transport supports every required service. Verify the route is within the transport and selected product's published distance limits. Current record: ${fromPort?.connector ?? "source connector TBC"} → ${toPort?.connector ?? "receiving connector TBC"}; ${connection.transport}. Use manufacturer documentation or installed-equipment evidence.${cable ? ` ${cable.detail}` : ""}`,
    });
    if (["ip-av-vlan", "shared-ip-network", "point-to-point-network", "dante-aes67"].includes(connection.transport)
      || connection.services.some((service) => ["av-over-ip", "dante-aes67"].includes(service))) {
      if (connection.bandwidth && loadIssues.some(issue => issue.severity === "blocker")) {
        transportBlockers.add(`network-${connection.id}`);
      }
      checks.push({
        id: `network-${connection.id}`,
        category: "network",
        title: `Validate network path: ${label(connection.fromDeviceId, connection.fromUnit ?? 1)} → ${label(connection.toDeviceId, connection.toUnit ?? 1)}`,
        detail: "Confirm network owner, switch and link capacity, VLAN and addressing, QoS, multicast/IGMP and redundancy with the network owner. For Dante/AES67, also confirm clocking and multicast-flow requirements.",
      });
    }
    if (connection.lengthMode !== "confirmed" || connection.lengthMetres === undefined) {
      checks.push({
        id: `length-${connection.id}`,
        category: "installation-length",
        title: `Confirm installed route length: ${label(connection.fromDeviceId, connection.fromUnit ?? 1)} → ${label(connection.toDeviceId, connection.toUnit ?? 1)}`,
        detail: connection.lengthMode === "estimated"
          ? `Recorded estimate: ${connection.lengthMetres ?? "not entered"} m. Measure the actual installed route, including service loops and pathway, then verify it is within the chosen transport and product limits.`
          : "Measure the installed route, including service loops and pathway, then verify it is within the chosen transport and product limits.",
      });
    }
  });
  topology.devices.filter((device) => /(?:led|video\s*wall|videowall).*processor|processor.*(?:led|video\s*wall|videowall)/i.test(`${device.category} ${device.name}`)).forEach((device) => {
    checks.push({
      id: `processor-capacity-${device.id}`,
      category: "processor-capacity",
      title: `Verify wall processor capacity: ${device.name}`,
      detail: "Confirm supported input timing and format, canvas resolution and total pixel capacity, output count and per-output limits, panel/cabinet mapping, scaling behavior, and the exact LED processor interface against manufacturer documentation.",
    });
  });
  topology.devices.filter((device) => device.signalRole === "processor" && !/(?:led|video\s*wall|videowall).*processor|processor.*(?:led|video\s*wall|videowall)/i.test(`${device.category} ${device.name}`)).forEach((device) => {
    const hasInputs = topology.connections.some((connection) => connection.toDeviceId === device.id);
    const hasOutputs = topology.connections.some((connection) => connection.fromDeviceId === device.id);
    if (hasInputs && hasOutputs) checks.push({
      id: `processor-routing-${device.id}`,
      category: "processor-capacity",
      title: `Verify processing behavior: ${device.name}`,
      detail: "Confirm the processor supports each required input-to-output route, signal format, scaling or conversion, simultaneous route count, latency and any mode-dependent switching. Device-level reachability alone does not prove internal crosspoint behavior.",
    });
  });
  for (const mode of topology.operatingModes ?? []) {
    if (mode.partitionState !== "open" && mode.partitionState !== "closed") continue;
    checks.push({
      id: `operating-mode-${mode.id}`, category: "operating-mode",
      title: `Verify routes with the partition ${mode.partitionState}: ${mode.name}`,
      detail: "Record the tested routing preset, successful required paths and the isolation tests for any prohibited paths in this mode.",
    });
  }
  return checks.map((check) => {
    let evidenceContext: unknown = topology;
    if (["compatibility", "network", "installation-length"].includes(check.category)) {
      const prefix = check.category === "compatibility" ? "compatibility-" : check.category === "network" ? "network-" : "length-";
      const connectionId = check.id.slice(prefix.length);
      const connection = topology.connections.find((item) => item.id === connectionId);
      const from = connection && deviceById.get(connection.fromDeviceId);
      const to = connection && deviceById.get(connection.toDeviceId);
      evidenceContext = { connection, from, to };
      if (check.category === "network" && connection) {
        // Changes elsewhere on this segment can invalidate a capacity survey.
        const peers = topology.connections.filter(route => route.networkSegmentId === connection.networkSegmentId
          && (route.networkSegmentId || ["ip-av-vlan", "shared-ip-network", "dante-aes67"].includes(route.transport)));
        const ids = new Set(peers.flatMap(route => [route.fromDeviceId, route.toDeviceId]));
        evidenceContext = {
          connection, from, to, peers, ...(traffic.length ? { traffic } : {}), devices: topology.devices.filter(device => ids.has(device.id)),
          modes: topology.operatingModes,
          requirements: topology.signalRequirements,
        };
      }
    } else if (check.category === "operating-mode") {
      evidenceContext = {
        mode: topology.operatingModes?.find((item) => `operating-mode-${item.id}` === check.id),
        devices: topology.devices, locations: topology.locations, connections: topology.connections,
        requirements: topology.signalRequirements, exclusions: topology.signalExclusions,
      };
    } else {
      const deviceId = check.id.replace(/^(?:processor-(?:capacity|routing)|substitution)-/, "");
      evidenceContext = {
        device: deviceById.get(deviceId),
        connections: topology.connections.filter((connection) => connection.fromDeviceId === deviceId || connection.toDeviceId === deviceId),
        ...(Boolean(topology.operatingModes?.length || topology.signalRequirements?.length) && {
          modes: topology.operatingModes,
          requirements: topology.signalRequirements,
          exclusions: topology.signalExclusions,
        }),
      };
    }
    const evidenceFingerprint = JSON.stringify(evidenceContext);
    const record = (topology.technicalCheckRecords ?? []).find((item) => item.checkId === check.id);
    const verified = !transportBlockers.has(check.id) && Boolean(record?.evidenceFingerprint && record.evidenceFingerprint === evidenceFingerprint);
    const evidence = record?.evidence;
    return { ...check, evidenceFingerprint, status: verified ? "verified" : "open",
      ...(evidence ? { evidence } : {}),
      ...(evidence && !verified ? { reopened: true } : {}) };
  });
}

export function projectTopologyDistanceSummary(value: unknown): ProjectTopologyDistanceSummary {
  const topology = normaliseProjectTopology(value);
  const maximum = (scope: ProjectConnectionScope) => {
    const lengths = topology.connections
      .filter((connection) => connection.scope === scope && connection.lengthMode !== "unknown")
      .map((connection) => connection.lengthMetres)
      .filter((length): length is number => typeof length === "number" && Number.isFinite(length));
    return lengths.length ? Math.max(...lengths) : undefined;
  };
  return {
    localPatchMaxMetres: maximum("local-patch"),
    endpointRouteMaxMetres: maximum("endpoint-route"),
    infrastructureMaxMetres: maximum("infrastructure"),
  };
}

export function projectTopologyConnectionTypes(value: unknown): string[] {
  const topology = normaliseProjectTopology(value);
  const labelByValue = new Map(PROJECT_TRANSPORT_OPTIONS.map((item) => [item.value, item.label]));
  return Array.from(new Set(topology.connections.map((item) => labelByValue.get(item.transport) ?? item.transport)));
}

export function projectTopologyNetworkSummary(value: unknown): string {
  const topology = normaliseProjectTopology(value);
  const networkConnections = topology.connections.filter((item) =>
    ["ip-av-vlan", "shared-ip-network", "point-to-point-network", "dante-aes67"].includes(item.transport),
  );
  if (!networkConnections.length) return "No network transport currently indicated";
  return networkConnections.some((item) => item.transport === "ip-av-vlan")
    ? "Dedicated or governed AV-over-IP VLAN indicated"
    : "Customer/shared network transport indicated";
}

export function projectTopologySummary(value: unknown): string {
  const topology = normaliseProjectTopology(value);
  if (!topology.devices.length) return "Locations and connections not captured";
  const longest = projectTopologyLongestRun(topology);
  const estimated = topology.connections.filter((item) => item.lengthMode === "estimated").length;
  const unknown = topology.connections.filter((item) => item.lengthMode === "unknown").length;
  return [
    `${topology.devices.length} devices across ${topology.locations.length} locations`,
    `${topology.connections.length} defined connections`,
    longest !== undefined ? `longest recorded run ${longest} m` : "lengths not yet confirmed",
    estimated ? `${estimated} estimated` : "",
    unknown ? `${unknown} unknown` : "",
  ].filter(Boolean).join("; ");
}

/** Follow physical route segments while retaining the ingress port at each processor. */
export function topologyServicePathFinder(topology: ProjectTopology, devices: Map<string, ProjectDevice>) {
  return (from: string, fromUnit: number, to: string, toUnit: number, service: ProjectConnectionService, modeId?: string, confirmedOnly = false) => {
    const queue: Array<{ id: string; unit: number; input?: string; path: ProjectConnection[] }> = [
      { id: from, unit: fromUnit, path: [] },
    ];
    const visited = new Set<string>();
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index];
      const key = JSON.stringify([current.id, current.unit, current.input]);
      if (visited.has(key)) continue;
      visited.add(key);
      if (current.id === to && current.unit === toUnit) return current.path;
      for (const segment of topology.connections) {
        const unit = segment.toUnit ?? 1;
        if ((confirmedOnly && segment.status !== "confirmed") || segment.fromDeviceId !== current.id || (segment.fromUnit ?? 1) !== current.unit
          || current.unit > (devices.get(current.id)?.quantity ?? 0) || unit > (devices.get(segment.toDeviceId)?.quantity ?? 0)
          || !segment.services.includes(service)
          || (modeId && segment.operatingModeIds?.length && !segment.operatingModeIds.includes(modeId))
          || (segment.fromInputPortIds?.length && !segment.fromInputPortIds.includes(current.input ?? ""))) continue;
        queue.push({ id: segment.toDeviceId, unit, input: segment.toPort, path: [...current.path, segment] });
      }
    }
    return undefined;
  };
}

/** A socket can serve multiple logical services on one cable, or separate
 * routes in mutually exclusive modes. Multicast links are not patch cables. */
export function buildingRouteConflicts(topology: ProjectTopology): string[] {
  const missing: string[] = [];
  const deviceById = new Map(topology.devices.map(device => [device.id, device]));
  const unitLabel = (device: ProjectDevice, unit: number) => device.quantity > 1 ? `${device.name} unit ${unit}` : device.name;
  const validUnit = (device: ProjectDevice | undefined, unit: number) => Boolean(device && Number.isInteger(unit) && unit >= 1 && unit <= device.quantity);
  const hasServicePath = topologyServicePathFinder(topology, deviceById);
  const seen = new Set<string>();
  for (const device of topology.devices) {
    if (seen.has(device.id)) missing.push(`Duplicate device ID ${device.id} makes room and route assignments ambiguous.`);
    seen.add(device.id);
  }
  const sockets = new Map<string, ProjectConnection[]>();
  for (const route of topology.connections) {
    if (["ip-av-vlan", "shared-ip-network", "dante-aes67", "unknown", "other"].includes(route.transport)) continue;
    for (const end of ["from", "to"] as const) {
      const port = route[`${end}Port`];
      if (!port) continue;
      const id = route[`${end}DeviceId`];
      const unit = route[`${end}Unit`] ?? 1;
      const key = JSON.stringify([end, id, unit, port]);
      const prior = sockets.get(key) ?? [];
      const peer = end === "from" ? "to" : "from";
      for (const other of prior) {
        if (other.operatingModeIds?.length && route.operatingModeIds?.length
          && !other.operatingModeIds.some(mode => route.operatingModeIds?.includes(mode))) continue;
        if (other[`${peer}DeviceId`] === route[`${peer}DeviceId`]
          && (other[`${peer}Unit`] ?? 1) === (route[`${peer}Unit`] ?? 1)
          && other[`${peer}Port`] === route[`${peer}Port`]) continue;
        missing.push(`${deviceById.get(id)?.name ?? id} unit ${unit} port ${port} is assigned to different connections ${other.id} and ${route.id} in the same operating state.`);
        break;
      }
      prior.push(route);
      sockets.set(key, prior);
    }
  }
  (topology.signalExclusions ?? []).forEach((exclusion) => {
    const from = deviceById.get(exclusion.fromDeviceId);
    const to = deviceById.get(exclusion.toDeviceId);
    if (!from || !to || !validUnit(from, exclusion.fromUnit) || !validUnit(to, exclusion.toUnit)) {
      missing.push(`Signal isolation rule ${exclusion.id} refers to equipment or a unit outside the room inventory.`);
      return;
    }
    if (!exclusion.services.length || !exclusion.operatingModeIds.length) {
      missing.push(`Specify the services and operating modes for signal isolation rule ${exclusion.id}.`);
      return;
    }
    exclusion.operatingModeIds.forEach((modeId) => {
      const mode = (topology.operatingModes ?? []).find((item) => item.id === modeId);
      if (!mode) missing.push(`Signal isolation rule ${exclusion.id} refers to unknown mode ${modeId}.`);
      else if (exclusion.services.some((service) => hasServicePath(from.id, exclusion.fromUnit, to.id, exclusion.toUnit, service, modeId))) {
        missing.push(`Signal isolation is not demonstrated: ${unitLabel(from, exclusion.fromUnit)} can reach ${unitLabel(to, exclusion.toUnit)} with ${exclusion.services.join(" / ")} in ${mode.name}.`);
      }
    });
  });
  return missing;
}

export function projectTopologyMissingInformation(value: unknown, { routesOnly = false } = {}): string[] {
  const topology = normaliseProjectTopology(value);
  const missing: string[] = [];
  if (!topology.devices.length) missing.push("Add the sources, processing devices and destinations required by this room.");
  if (!topology.connections.length && topology.devices.length) missing.push("Define the signal routes between the required endpoints and any processing devices.");
  const unknownLocationIds = new Set(topology.locations.filter(location => location.type === "unknown").map(location => location.id));
  if (topology.devices.some(item => !item.locationId || item.status === "unknown"
    || Object.values(item.unitLocationIds ?? {}).some(id => unknownLocationIds.has(id)))) {
    missing.push("Confirm the location and identity of devices still marked unknown.");
  }
  if (topology.devices.some((item) => !item.ownership || item.ownership === "unassigned")) {
    missing.push("Assign an owner for equipment still marked unassigned.");
  }
  if (topology.devices.some((item) => !item.signalRole)) {
    missing.push("Classify each device as a source, processor, destination, infrastructure or other item so the signal design can be reviewed end to end.");
  }
  const sources = topology.devices.filter((item) => item.signalRole === "source");
  const destinations = topology.devices.filter((item) => item.signalRole === "destination");
  if (sources.some((item) => !item.ports?.some((port) => port.direction === "output"))) {
    missing.push("Confirm the output interfaces and signal services for each source.");
  }
  if (destinations.some((item) => !item.ports?.some((port) => port.direction === "input"))) {
    missing.push("Confirm the input interfaces and signal services for each destination.");
  }
  if (topology.devices.some((item) => item.ports?.some((port) => port.status === "unknown"))) {
    missing.push("Confirm interface details that are still marked unknown.");
  }
  if (topology.devices.some((item) => item.ports?.some((port) => port.status === "assumed"))) {
    missing.push("Validate assumed interface details against product documentation or the installed equipment.");
  }
  if (topology.devices.some((item) => item.ports?.some((port) => !port.connector || !port.services.length))) {
    missing.push("Record the connector or protocol and carried services for each declared interface, or mark the details to confirm.");
  }
  const deviceById = new Map(topology.devices.map((item) => [item.id, item]));
  const unitLabel = (device: ProjectDevice, unit: number) => device.quantity > 1 ? `${device.name} unit ${unit}` : device.name;
  const validUnit = (device: ProjectDevice | undefined, unit: number) => Boolean(device && Number.isInteger(unit) && unit >= 1 && unit <= device.quantity);
  if (topology.connections.some((connection) => {
    const source = deviceById.get(connection.fromDeviceId);
    const destination = deviceById.get(connection.toDeviceId);
    const sourcePort = source?.ports?.find((port) => port.id === connection.fromPort);
    const destinationPort = destination?.ports?.find((port) => port.id === connection.toPort);
    return Boolean(
      !sourcePort || sourcePort.direction !== "output"
      || !destinationPort || destinationPort.direction !== "input",
    );
  })) {
    missing.push("Select a declared output on each source device and a declared input on each receiving device.");
  }
  if (topology.connections.some((connection) => {
    const source = deviceById.get(connection.fromDeviceId);
    const destination = deviceById.get(connection.toDeviceId);
    const sourcePort = source?.ports?.find((port) => port.id === connection.fromPort);
    const destinationPort = destination?.ports?.find((port) => port.id === connection.toPort);
    return connection.services.some((service) => Boolean(
      (sourcePort?.services.length && !sourcePort.services.includes(service))
      || (destinationPort?.services.length && !destinationPort.services.includes(service)),
    ));
  })) {
    missing.push("Review routes that request a service not declared on a selected source or receiving interface.");
  }
  if (topology.connections.some((item) => !item.services.length)) {
    missing.push("Confirm what each route carries, such as video, audio, USB, control or network traffic.");
  }
  if (topology.connections.some((item) => item.status === "unknown")) {
    missing.push("Review routes that are still marked to confirm.");
  }
  for (const connection of topology.connections) {
    const cable = projectRouteCableCheck(connection,
      topology.devices.find(device => device.id === connection.fromDeviceId),
      topology.devices.find(device => device.id === connection.toDeviceId));
    if (cable?.blocked) missing.push(cable.detail);
  }
  if (topology.connections.some((item) => item.transport === "unknown")) {
    missing.push("Confirm the transport type for connections still marked unknown.");
  }
  if (topology.connections.some((item) => item.lengthMode === "unknown")) {
    missing.push("Confirm cable-route lengths currently marked unknown.");
  }
  if (topology.connections.some((item) => item.lengthMode === "estimated")) {
    missing.push("Validate estimated cable lengths against the installed route before final quoting.");
  }
  if (topology.connections.some((item) => item.lengthMode !== "unknown" && item.lengthMetres === undefined)) {
    missing.push("Record the estimated or measured length for each route marked estimated or confirmed.");
  }
  topology.connections.forEach((connection) => {
    const from = deviceById.get(connection.fromDeviceId);
    const to = deviceById.get(connection.toDeviceId);
    const fromUnit = connection.fromUnit ?? 1;
    const toUnit = connection.toUnit ?? 1;
    if (connection.fromInputPortIds?.some((id) => !from?.ports?.some((port) => port.id === id && port.direction === "input"))) {
      missing.push(`Select valid processor input ports for route ${connection.id}.`);
    }
    if (!validUnit(from, fromUnit) || !validUnit(to, toUnit)) {
      missing.push(`Route ${from?.name ?? connection.fromDeviceId} unit ${fromUnit} to ${to?.name ?? connection.toDeviceId} unit ${toUnit} refers to a unit outside the recorded equipment quantity.`);
    }
  });

  const requirements = topology.signalRequirements ?? [];
  const modeIds = new Set((topology.operatingModes ?? []).map((mode) => mode.id));
  if (new Set((topology.operatingModes ?? []).map((mode) => mode.id)).size !== (topology.operatingModes ?? []).length) {
    missing.push("Give each operating mode a unique identifier so state-specific routes can be checked correctly.");
  }
  if ((topology.operatingModes ?? []).some((mode) => mode.partitionState === "unknown")) {
    missing.push("Confirm the partition state for each operating mode; state-specific routing cannot be signed off while it is unknown.");
  }
  const invalidModeReference = [
    ...topology.connections.flatMap((connection) => connection.operatingModeIds ?? []),
    ...requirements.flatMap((requirement) => requirement.operatingModeIds ?? []),
    ...(topology.signalExclusions ?? []).flatMap((exclusion) => exclusion.operatingModeIds),
  ].some((modeId) => !modeIds.has(modeId));
  if (invalidModeReference) missing.push("Resolve route or requirement references to operating modes that are not in this room design.");
  if (sources.length && destinations.length && !requirements.length) {
    missing.push("Define which sources must reach which destinations and what services each path must carry.");
  }
  if (sources.length && !destinations.length) missing.push("Add or classify at least one intended destination for the recorded sources.");
  if (destinations.length && !sources.length) missing.push("Add or classify at least one intended source for the recorded destinations.");
  const firstUncoveredUnit = (deviceId: string, quantity: number, field: "from" | "to") => {
    const covered = new Set(requirements
      .filter((item) => item[`${field}DeviceId`] === deviceId)
      .map((item) => item[`${field}Unit`])
      .filter((unit) => Number.isInteger(unit) && unit >= 1 && unit <= quantity));
    if (covered.size >= quantity) return undefined;
    const sorted = [...covered].sort((left, right) => left - right);
    let next = 1;
    for (const unit of sorted) {
      if (unit === next) next += 1;
      else if (unit > next) break;
    }
    return next;
  };
  if (requirements.length) {
    for (const source of sources) {
      const unit = firstUncoveredUnit(source.id, source.quantity, "from");
      if (unit) missing.push(`Choose at least one destination and required service for ${unitLabel(source, unit)} and every other source unit not yet mapped.`);
    }
    for (const destination of destinations) {
      const unit = firstUncoveredUnit(destination.id, destination.quantity, "to");
      if (unit) missing.push(`Choose at least one intended source and required service for ${unitLabel(destination, unit)} and every other destination unit not yet mapped.`);
    }
  }
  const hasServicePath = topologyServicePathFinder(topology, deviceById);
  requirements.forEach((requirement) => {
    const from = deviceById.get(requirement.fromDeviceId);
    const to = deviceById.get(requirement.toDeviceId);
    if (!from || !to) {
      missing.push(`Required signal path ${requirement.id} refers to equipment that is no longer in the room inventory.`);
      return;
    }
    if (!isSignalRequirementEndpoint(from, "output", requirement.services)
      || !isSignalRequirementEndpoint(to, "input", requirement.services)) {
      missing.push(`Required signal path ${requirement.id} must start at a source and end at a destination or use declared USB interfaces.`);
    }
    if (from.id === to.id) {
      missing.push(`Required signal path ${requirement.id} must connect different source and destination equipment.`);
      return;
    }
    if (!validUnit(from, requirement.fromUnit) || !validUnit(to, requirement.toUnit)) {
      missing.push(`Required signal path ${unitLabel(from, requirement.fromUnit)} to ${unitLabel(to, requirement.toUnit)} refers to a unit outside the recorded equipment quantity.`);
      return;
    }
    if (!requirement.services.length) {
      missing.push(`Choose at least one required signal service for ${unitLabel(from, requirement.fromUnit)} to ${unitLabel(to, requirement.toUnit)}.`);
      return;
    }
    const requestedModeIds = requirement.operatingModeIds?.length
      ? requirement.operatingModeIds
      : (topology.operatingModes ?? []).map((mode) => mode.id);
    const checkedModes: Array<string | undefined> = requestedModeIds.length ? requestedModeIds : [undefined];
    for (const modeId of checkedModes) {
      const mode = (topology.operatingModes ?? []).find((item) => item.id === modeId);
      for (const service of requirement.services) {
        if (!hasServicePath(from.id, requirement.fromUnit, to.id, requirement.toUnit, service, modeId)) {
          missing.push(`No recorded route carries ${service} from ${unitLabel(from, requirement.fromUnit)} to ${unitLabel(to, requirement.toUnit)}${mode ? ` in ${mode.name}` : ""}.`);
        }
      }
    }
  });
  missing.push(...buildingRouteConflicts(topology));
  missing.push(...networkBandwidth(topology).issues.map(issue => issue.message));
  if (topology.devices.some((device) => {
    if (device.signalRole !== "processor") return false;
    const incomingUnits = new Set(topology.connections
      .filter((connection) => connection.toDeviceId === device.id && validUnit(device, connection.toUnit ?? 1))
      .map((connection) => connection.toUnit ?? 1));
    const outgoingUnits = new Set(topology.connections
      .filter((connection) => connection.fromDeviceId === device.id && validUnit(device, connection.fromUnit ?? 1))
      .map((connection) => connection.fromUnit ?? 1));
    return incomingUnits.size < device.quantity || outgoingUnits.size < device.quantity;
  })) {
    missing.push("Connect each physical processing unit to an upstream device and a downstream device.");
  }
  if (topology.connections.some((item) => item.services.includes("usb-3") && (item.lengthMetres ?? 0) > 3 && item.transport === "usb-data")) {
    missing.push("Validate the high-bandwidth USB 3.x extension method; the current direct USB path exceeds the planning allowance.");
  }
  if (routesOnly) return [...new Set(missing)];
  if (topology.connections.some((item) => ["ip-av-vlan", "shared-ip-network", "point-to-point-network", "dante-aes67"].includes(item.transport)
    || item.services.some((service) => ["av-over-ip", "dante-aes67"].includes(service)))) {
    missing.push("Confirm network ownership, switch suitability, multicast/IGMP, bandwidth and VLAN policy with IT.");
  }
  // WINGMAN_DISCOVERY_UC_MISSING_INFORMATION_START
  if (
    topology.devices.some(
      (item) => item.id === "device-uc-host-tbc",
    )
  ) {
    missing.push(
      "Confirm whether conferencing is hosted by a user laptop, room PC or UC appliance.",
    );
  }

  if (
    topology.devices.some(
      (item) => item.id === "device-room-microphone",
    )
  ) {
    missing.push(
      "Confirm microphone type, quantity, connection method, DSP and echo-cancellation requirements.",
    );
  }

  if (
    topology.devices.some(
      (item) => item.id === "device-recording-capture",
    )
  ) {
    missing.push(
      "Confirm the recording or streaming platform, capture inputs, audio mix, resolution and destination.",
    );
  }

  if (
    topology.devices.some(
      (item) => item.id === "device-camera-routing-bridge",
    )
  ) {
    missing.push(
      "Confirm whether camera distribution uses USB, HDMI, NDI or AV-over-IP and select the required bridge or routing path.",
    );
  }

  if (
    topology.devices.some(
      (item) => item.id === "device-network-video-source",
    )
  ) {
    missing.push(
      "Confirm the network video format, network ownership, routing destination and encoder/decoder or bridge dependency.",
    );
  }
  // WINGMAN_DISCOVERY_UC_MISSING_INFORMATION_END

  projectTopologyTechnicalChecks(topology).filter((check) => check.status === "open").forEach((check) => {
    missing.push(`Technical evidence required (${check.category}): ${check.title}. ${check.detail}`);
  });

  return Array.from(new Set(missing));
}

export function projectTopologyEvidenceLines(value: unknown): string[] {
  const topology = normaliseProjectTopology(value);
  const locationById = new Map(topology.locations.map((item) => [item.id, item.name]));
  const deviceById = new Map(topology.devices.map((item) => [item.id, item]));
  const portName = (device: ProjectDevice | undefined, portId: string | undefined) =>
    device?.ports?.find((port) => port.id === portId)?.name;
  const unitName = (device: ProjectDevice | undefined, unit: number) =>
    `${device?.name ?? "Equipment to confirm"}${device && device.quantity > 1 ? ` · unit ${unit}` : ""}`;
  const transportLabel = new Map(PROJECT_TRANSPORT_OPTIONS.map((item) => [item.value, item.label]));
  return topology.connections.map((connection) => {
    const from = deviceById.get(connection.fromDeviceId);
    const to = deviceById.get(connection.toDeviceId);
    const length = connection.lengthMode === "unknown"
      ? "length unknown"
      : connection.lengthMetres === undefined
        ? `length value to confirm (${connection.lengthMode})`
        : `${connection.lengthMetres} m ${connection.lengthMode}`;
    return [
      `${unitName(from, connection.fromUnit ?? 1)}${portName(from, connection.fromPort) ? ` · ${portName(from, connection.fromPort)}` : " · output to confirm"} (${locationById.get(projectDeviceLocationId(from, connection.fromUnit)) ?? "unknown location"})`,
      "to",
      `${unitName(to, connection.toUnit ?? 1)}${portName(to, connection.toPort) ? ` · ${portName(to, connection.toPort)}` : " · input to confirm"} (${locationById.get(projectDeviceLocationId(to, connection.toUnit)) ?? "unknown location"})`,
      transportLabel.get(connection.transport) ?? connection.transport,
      connection.services.length ? connection.services.join(" + ") : "service to confirm",
      length,
      connection.estimateReason ? `basis: ${connection.estimateReason}` : "",
      `route ${connection.status}`,
    ].filter(Boolean).join(" | ");
  });
}

export function projectTopologySignalRequirementLines(value: unknown): string[] {
  const topology = normaliseProjectTopology(value);
  const devices = new Map(topology.devices.map((device) => [device.id, device]));
  const describe = (device: ProjectDevice | undefined, unit: number) =>
    `${device?.name ?? "Equipment to confirm"}${device && device.quantity > 1 ? ` · unit ${unit}` : ""}`;
  return (topology.signalRequirements ?? []).map((requirement) => [
    `${describe(devices.get(requirement.fromDeviceId), requirement.fromUnit)} → ${describe(devices.get(requirement.toDeviceId), requirement.toUnit)}`,
    requirement.services.length ? requirement.services.join(" + ") : "required service to confirm",
  ].join(" | "));
}

/** One readable, state-aware source-to-destination chain for each required service. */
export function projectTopologyEndToEndPathLines(value: unknown): string[] {
  const topology = normaliseProjectTopology(value);
  const devices = new Map(topology.devices.map((device) => [device.id, device]));
  const modes = topology.operatingModes ?? [];
  const findPath = topologyServicePathFinder(topology, devices);
  const describeDevice = (deviceId: string, unit: number) => {
    const device = devices.get(deviceId);
    return `${device?.name ?? deviceId}${device && device.quantity > 1 ? ` · unit ${unit}` : ""}`;
  };
  const lines: string[] = [];
  for (const requirement of topology.signalRequirements ?? []) {
    const requestedModes = requirement.operatingModeIds?.length
      ? requirement.operatingModeIds.map((id) => modes.find((mode) => mode.id === id)).filter((mode): mode is NonNullable<typeof mode> => Boolean(mode))
      : modes;
    const modeOptions: Array<{ id?: string; name?: string }> = requestedModes.length ? requestedModes : [{}];
    for (const mode of modeOptions) {
      for (const service of requirement.services) {
        const path = findPath(requirement.fromDeviceId, requirement.fromUnit, requirement.toDeviceId, requirement.toUnit, service, mode.id);
        if (!path) {
          lines.push(`${mode.name ? `${mode.name} · ` : ""}${describeDevice(requirement.fromDeviceId, requirement.fromUnit)} → ${describeDevice(requirement.toDeviceId, requirement.toUnit)} | ${service} | route missing`);
          continue;
        }
        const chain = [describeDevice(requirement.fromDeviceId, requirement.fromUnit)];
        for (const connection of path) {
          const from = devices.get(connection.fromDeviceId);
          const to = devices.get(connection.toDeviceId);
          const fromPort = from?.ports?.find((port) => port.id === connection.fromPort)?.name;
          const toPort = to?.ports?.find((port) => port.id === connection.toPort)?.name;
          const transport = PROJECT_TRANSPORT_OPTIONS.find((item) => item.value === connection.transport)?.label ?? connection.transport;
          const length = connection.lengthMode === "unknown" ? "length TBC" : `${connection.lengthMetres ?? "?"} m ${connection.lengthMode}`;
          chain.push(`${transport}${fromPort || toPort ? ` (${fromPort ?? "output TBC"} → ${toPort ?? "input TBC"})` : ""}; ${length}`);
          chain.push(describeDevice(connection.toDeviceId, connection.toUnit ?? 1));
        }
        lines.push(`${mode.name ? `${mode.name} · ` : ""}${chain.join(" → ")} | required service: ${service}`);
      }
    }
  }
  return lines;
}

function mermaidId(value: string): string {
  const clean = value.replace(/[^a-zA-Z0-9_]/g, "_");
  return /^[A-Za-z_]/.test(clean) ? clean : `node_${clean}`;
}

function mermaidLabel(value: string): string {
  return value.replace(/["[\]{}|]/g, " ").replace(/\s+/g, " ").trim();
}

export function projectTopologyToMermaid(value: unknown): string {
  const topology = normaliseProjectTopology(value);
  const transportLabel = new Map(PROJECT_TRANSPORT_OPTIONS.map((item) => [item.value, item.label]));
  const lines = ["flowchart LR"];
  topology.locations.forEach((location) => {
    lines.push(`  subgraph ${mermaidId(`location_${location.id}`)}["${mermaidLabel(location.name)}"]`);
    topology.devices.filter((device) => device.locationId === location.id).forEach((device) => {
      lines.push(`    ${mermaidId(device.id)}["${mermaidLabel(device.name)}"]`);
    });
    lines.push("  end");
  });
  topology.connections.forEach((connection) => {
    const length = connection.lengthMode === "unknown"
      ? "length TBC"
      : connection.lengthMetres === undefined ? `length TBC (${connection.lengthMode})` : `${connection.lengthMetres}m ${connection.lengthMode}`;
    const from = topology.devices.find((device) => device.id === connection.fromDeviceId);
    const to = topology.devices.find((device) => device.id === connection.toDeviceId);
    const fromPort = from?.ports?.find((port) => port.id === connection.fromPort)?.name ?? "output TBC";
    const toPort = to?.ports?.find((port) => port.id === connection.toPort)?.name ?? "input TBC";
    const services = connection.services.length ? connection.services.join(" + ") : "service TBC";
    const fromUnit = from && from.quantity > 1 ? `unit ${connection.fromUnit ?? 1} ` : "";
    const toUnit = to && to.quantity > 1 ? `unit ${connection.toUnit ?? 1} ` : "";
    const modeLabel = connection.operatingModeIds?.length
      ? `; modes: ${connection.operatingModeIds.map((id) => topology.operatingModes?.find((mode) => mode.id === id)?.name ?? id).join(", ")}`
      : "";
    const label = `${fromUnit}${fromPort} → ${toUnit}${toPort}; ${services}; ${transportLabel.get(connection.transport) ?? connection.transport}; ${length}${modeLabel}`;
    lines.push(`  ${mermaidId(connection.fromDeviceId)} -->|"${mermaidLabel(label)}"| ${mermaidId(connection.toDeviceId)}`);
  });
  return lines.join("\n");
}

