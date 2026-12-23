import type { ProjectLocationType, ProjectTransport } from "./projectTopology";
import { readDiscoveryDeskBox, type DiscoveryDeskBox } from "./discoveryDeskBox";

export const sourceInputPositions: { value: ProjectLocationType; label: string }[] = [
  { value: "table", label: "Meeting table" },
  { value: "lectern", label: "Lectern" },
  { value: "floor-box", label: "Floor box" },
  { value: "display-wall", label: "Display wall" },
  { value: "room-rack", label: "Room equipment rack" },
  { value: "local-cupboard", label: "Local equipment cupboard" },
  { value: "central-rack", label: "Central equipment rack" },
  { value: "network", label: "AV network" },
  { value: "other-room", label: "Another room" },
  { value: "other-floor", label: "Another floor" },
  { value: "other-building", label: "Another building" },
  { value: "custom", label: "Technical desk, production booth or other position" },
  { value: "unknown", label: "Position to confirm" },
];

type SourceInputConnectorValue = "hdmi" | "hdmi-usb-host" | "usb-c" | "displayport" | "shared-ip-network" | "unknown";
type SourceInputConnector = { value: SourceInputConnectorValue; label: string; transport: ProjectTransport };

export const sourceInputConnectors: SourceInputConnector[] = [
  { value: "hdmi", label: "HDMI", transport: "hdmi" },
  { value: "hdmi-usb-host", label: "HDMI and USB Host", transport: "hdmi" },
  { value: "usb-c", label: "USB-C video", transport: "usb-c" },
  { value: "displayport", label: "DisplayPort", transport: "displayport" },
  { value: "shared-ip-network", label: "Network feed", transport: "shared-ip-network" },
  { value: "unknown", label: "Connection to confirm", transport: "unknown" },
];

export const roomAvEndpointGroups = [
  { id: "fixed", label: "Fixed room devices", options: [
    { value: "room-pc-uc-source", label: "Room PC" },
    { value: "operational-workstations", label: "Networked PC" },
    { value: "signage-media-players", label: "Media player / signage player" },
    { value: "broadcast-tv-feeds", label: "TV / satellite decoder" },
    { value: "teaching-visualisers", label: "Visualiser" },
    { value: "wireless-casting-source", label: "Wireless presentation receiver" },
    { value: "other-source", label: "Other device" },
  ] },
  { id: "byod", label: "Devices visitors bring (BYOD / BYOM)", options: [
    { value: "user-laptops", label: "Local laptop connection (BYOD)" },
    { value: "mobile-tablet-sources", label: "Phones or tablets people bring" },
  ] },
  { id: "incoming", label: "Feeds coming into the room AV system", options: [
    { value: "teams-mtr-out", label: "Teams Room output → room AV" },
    { value: "streaming-feed-in", label: "Streaming feed into the room" },
    { value: "avoip-feed-in", label: "AV over IP feed into the room" },
  ] },
  { id: "outgoing", label: "Feeds going out of the room AV system", options: [
    { value: "teams-mtr-in", label: "Room AV → Teams Room input" },
    { value: "streaming-feed-out", label: "Streaming feed from the room" },
    { value: "avoip-feed-out", label: "AV over IP feed from the room" },
  ] },
];

export const roomAvEndpointOptions = roomAvEndpointGroups.flatMap(group => group.options);
export const roomAvOutputTypes = new Set(roomAvEndpointGroups.find(group => group.id === "outgoing")?.options.map(option => option.value) ?? []);
export const byodSourceDeviceTypes = new Set<string>(["user-laptops", "mobile-tablet-sources"]);
export const incomingSourceDeviceTypes = new Set<string>([
  ...(roomAvEndpointGroups.find(group => group.id === "incoming")?.options.map(option => option.value) ?? []),
  "network-remote-feeds",
]);
export const DISCOVERY_SOURCE_INPUT_MAX = 256;

export type DiscoverySourceInput = {
  id: string;
  name: string;
  type: string;
  position: string;
  positionName?: string;
  connector: string;
  deskBox?: DiscoveryDeskBox;
};

export function sourceInputLocationAndConnection(row: DiscoverySourceInput) {
  return [
    row.positionName?.trim() || sourceInputPositions.find(option => option.value === row.position)?.label,
    row.deskBox ? "In-desk connection box" : sourceInputConnectors.find(option => option.value === row.connector)?.label,
  ].filter(Boolean);
}

export function isTableByod(row: DiscoverySourceInput): boolean {
  return row.type === "user-laptops" && row.position === "table";
}

/** True when a source row describes HDMI video plus a separate USB host connection. */
export function sourceInputUsesHdmiUsbHost(row: DiscoverySourceInput, outbound = false): boolean {
  if (outbound) return false;
  if (row.connector === "hdmi-usb-host") return true;
  return Boolean(row.deskBox && ["hdmi", "both"].includes(row.deskBox.video) && row.deskBox.usb === "yes");
}

export function discoveryUsbDataService(values: readonly string[]): "usb-2" | "usb-3" {
  return values.includes("usb3-high-bandwidth-path") ? "usb-3" : "usb-2";
}

export function readDiscoverySourceInputs(value: unknown): DiscoverySourceInput[] {
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, DISCOVERY_SOURCE_INPUT_MAX).filter((row): row is DiscoverySourceInput =>
      row && typeof row === "object" && /^[a-z0-9-]+$/i.test(row.id) &&
      [row.name, row.type, row.position, row.connector].every(value => typeof value === "string"))
      .map(row => ({ ...row,
        ...(row.positionName !== undefined && { positionName: typeof row.positionName === "string" ? row.positionName : undefined }),
        deskBox: isTableByod(row) ? readDiscoveryDeskBox(row.deskBox) : undefined,
      }));
  } catch {
    return [];
  }
}

export function uniqueSourceInputId(rows: DiscoverySourceInput[], type: string): string {
  const matching = rows.filter(row => row.type === type);
  return matching.length === 1 ? `device-input-${matching[0].id}` : "";
}
