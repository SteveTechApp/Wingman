import { getGovernedTechnicalProfile } from "./governedProductTechnicalData";
import { isDocumentedExtenderKit } from "./avExtenderModes";
import { normaliseProjectTopology, PROJECT_TRANSPORT_OPTIONS, type ProjectConnection, type ProjectDevice } from "./projectTopology";
import { validateRecommendedConnection } from "./recommendedConnectionValidationLink";
import { text } from "./recommendedConnectionValidationValues";
import type {
  ConnectionPortChoice,
  ConnectionValidationResult,
} from "./recommendedConnectionValidationTypes";

function connectionPortChoice(portId: string | undefined, device: ProjectDevice | undefined): ConnectionPortChoice | undefined {
  if (!portId) return undefined;
  const port = device?.ports?.find((candidate) => candidate.id === portId);
  return port
    ? { id: port.id, name: port.name, connector: port.connector, direction: port.direction }
    : { id: portId, missing: true };
}

// ─── Topology and quote-check adapters ───────────────────────────────────────

export type TopologyConnectionValidation = {
  connectionId: string;
  label: string;
  fromDeviceId: string;
  fromUnit: number;
  toDeviceId: string;
  toUnit: number;
  fromPort?: string;
  toPort?: string;
  fromSku?: string;
  toSku?: string;
  result: ConnectionValidationResult;
};

function unitLabel(device: ProjectDevice | undefined, fallbackId: string, unit: number): string {
  const name = text(device?.name) || fallbackId;
  return device && device.quantity > 1 ? `${name} unit ${unit}` : name;
}

function portLabel(device: ProjectDevice | undefined, portId: string | undefined): string | undefined {
  if (!portId) return undefined;
  return text(device?.ports?.find((port) => port.id === portId)?.name) || portId;
}

function connectionLabel(from: ProjectDevice | undefined, to: ProjectDevice | undefined, connection: ProjectConnection): string {
  const fromPort = portLabel(from, connection.fromPort);
  const toPort = portLabel(to, connection.toPort);
  const transport = PROJECT_TRANSPORT_OPTIONS.find((option) => option.value === connection.transport)?.label ?? connection.transport;
  const length = connection.lengthMode === "unknown"
    ? connection.lengthMetres !== undefined ? `${connection.lengthMetres} m (length unknown)` : "length unknown"
    : connection.lengthMetres === undefined
      ? `length ${connection.lengthMode} (value missing)`
      : `${connection.lengthMetres} m ${connection.lengthMode}`;
  const services = connection.services.length ? connection.services.join(" + ") : "service TBC";
  const fromEnd = `${unitLabel(from, connection.fromDeviceId, connection.fromUnit ?? 1)}${fromPort ? ` · ${fromPort}` : ""}`;
  const toEnd = `${unitLabel(to, connection.toDeviceId, connection.toUnit ?? 1)}${toPort ? ` · ${toPort}` : ""}`;
  return `${fromEnd} → ${toEnd} [${transport}; ${length}; ${services}]`;
}

export function validateTopologyConnections(topology: unknown): TopologyConnectionValidation[] {
  const normalized = normaliseProjectTopology(topology);
  const deviceById = new Map(normalized.devices.map((device) => [device.id, device]));
  const validations: TopologyConnectionValidation[] = [];
  for (const connection of normalized.connections) {
    const from = deviceById.get(connection.fromDeviceId);
    const to = deviceById.get(connection.toDeviceId);
    const fromSku = text(from?.sku).toUpperCase() || undefined;
    const toSku = text(to?.sku).toUpperCase() || undefined;
    if (!fromSku && !toSku) continue;
    const fromProfile = fromSku ? getGovernedTechnicalProfile(fromSku) : undefined;
    const toProfile = toSku ? getGovernedTechnicalProfile(toSku) : undefined;
    if (!fromProfile && !toProfile) continue;
    const fromKit = Boolean(fromSku && isDocumentedExtenderKit(fromSku));
    const toKit = Boolean(toSku && isDocumentedExtenderKit(toSku));
    // A single extender kit in the topology is validated end-to-end through
    // its own TX/RX ports when the other endpoint is third-party or the same kit.
    const kitSku = fromKit && (!toProfile || fromSku === toSku)
      ? fromSku
      : toKit && !fromProfile
        ? toSku
        : undefined;
    const kitFrom = Boolean(kitSku && fromKit && kitSku === fromSku);
    const label = connectionLabel(from, to, connection);
    const fromPortChoice = connectionPortChoice(connection.fromPort, from);
    const toPortChoice = connectionPortChoice(connection.toPort, to);
    const result = validateRecommendedConnection({
      id: connection.id,
      label,
      ...(kitSku ? { mode: "kit" as const, fromSku: kitSku, ...(kitFrom ? {} : { kitEndpoint: "to" as const }) } : { fromSku, toSku }),
      ...(fromPortChoice ? { fromPort: fromPortChoice } : {}),
      ...(toPortChoice ? { toPort: toPortChoice } : {}),
      services: connection.services,
      transport: connection.transport,
      lengthMetres: connection.lengthMetres,
      lengthMode: connection.lengthMode,
    });
    validations.push({
      connectionId: connection.id,
      label,
      fromDeviceId: connection.fromDeviceId,
      fromUnit: connection.fromUnit ?? 1,
      toDeviceId: connection.toDeviceId,
      toUnit: connection.toUnit ?? 1,
      ...(connection.fromPort ? { fromPort: connection.fromPort } : {}),
      ...(connection.toPort ? { toPort: connection.toPort } : {}),
      ...(fromSku ? { fromSku } : {}),
      ...(toSku ? { toSku } : {}),
      result,
    });
  }
  return validations;
}

export type ConnectionAssuranceItem = {
  id: string;
  severity: "blocker" | "warning";
  domain: "signal" | "usb" | "network" | "power";
  message: string;
  sku?: string;
  connectionId: string;
  fromDeviceId: string;
  fromUnit: number;
  toDeviceId: string;
  toUnit: number;
  fromPort?: string;
  toPort?: string;
  fromSku?: string;
  toSku?: string;
  transport?: string;
  lengthMetres?: number;
  lengthMode?: string;
  services?: string[];
};

export function buildConnectionAssuranceItems(topology: unknown): ConnectionAssuranceItem[] {
  const normalized = normaliseProjectTopology(topology);
  const connectionById = new Map(normalized.connections.map((connection) => [connection.id, connection]));
  const items: ConnectionAssuranceItem[] = [];
  for (const validation of validateTopologyConnections(normalized)) {
    const connection = connectionById.get(validation.connectionId);
    for (const item of validation.result.checks) {
      if (item.status === "pass") continue;
      const domain: ConnectionAssuranceItem["domain"] = item.dimension === "usb"
        ? "usb"
        : item.dimension === "power"
          ? "power"
          : item.dimension === "transport" && /network|ethernet|dante|ip-av|avoip|av-over-ip/i.test(item.message)
            ? "network"
            : "signal";
      const sku = item.offendingSku ?? validation.fromSku ?? validation.toSku;
      items.push({
        id: `connection-${validation.connectionId}-${item.dimension}-${item.code}`.replace(/[^a-zA-Z0-9_-]/g, "-"),
        severity: item.status === "blocker" ? "blocker" : "warning",
        domain,
        message: `${validation.label}: ${item.message}`,
        connectionId: validation.connectionId,
        fromDeviceId: validation.fromDeviceId,
        fromUnit: validation.fromUnit,
        toDeviceId: validation.toDeviceId,
        toUnit: validation.toUnit,
        ...(validation.fromPort ? { fromPort: validation.fromPort } : {}),
        ...(validation.toPort ? { toPort: validation.toPort } : {}),
        ...(validation.fromSku ? { fromSku: validation.fromSku } : {}),
        ...(validation.toSku ? { toSku: validation.toSku } : {}),
        ...(sku ? { sku } : {}),
        ...(connection ? {
          transport: connection.transport,
          ...(connection.lengthMetres !== undefined ? { lengthMetres: connection.lengthMetres } : {}),
          lengthMode: connection.lengthMode,
          services: connection.services,
        } : {}),
      });
    }
  }
  return items;
}
