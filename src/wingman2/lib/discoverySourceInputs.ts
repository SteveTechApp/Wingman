import type { ProjectLocationType, ProjectTransport } from "./projectTopology";
import { readDiscoveryDeskBox, type DiscoveryDeskBox } from "./discoveryDeskBox";

export const sourceInputPositions: { value: ProjectLocationType; label: string }[] = [
  { value: "table", label: "Meeting table" },
  { value: "lectern", label: "Lectern" },
  { value: "floor-box", label: "Floor box" },
  { value: "display-wall", label: "Display wall" },
  { value: "room-rack", label: "Room equipment rack" },
  { value: "central-rack", label: "Central rack / control room" },
  { value: "network", label: "AV network" },
  { value: "other-room", label: "Another room" },
  { value: "unknown", label: "Position to confirm" },
];

export const sourceInputConnectors: { value: ProjectTransport; label: string }[] = [
  { value: "hdmi", label: "HDMI" }, { value: "usb-c", label: "USB-C video" },
  { value: "displayport", label: "DisplayPort" }, { value: "shared-ip-network", label: "Network feed" },
  { value: "unknown", label: "Connection to confirm" },
];

export const roomAvEndpointGroups = [
  { label: "Devices and local inputs", options: [
    { value: "room-pc-uc-source", label: "Room PC" },
    { value: "operational-workstations", label: "Networked PC" },
    { value: "user-laptops", label: "Local laptop connection (BYOD)" },
    { value: "signage-media-players", label: "Media player / signage player" },
    { value: "broadcast-tv-feeds", label: "TV / satellite decoder" },
    { value: "teaching-visualisers", label: "Visualiser" },
    { value: "wireless-casting-source", label: "Wireless presentation receiver" },
    { value: "other-source", label: "Other device" },
  ] },
  { label: "Feeds coming into the room AV system", options: [
    { value: "teams-mtr-out", label: "Teams Room output → room AV" },
    { value: "streaming-feed-in", label: "Streaming feed into the room" },
    { value: "avoip-feed-in", label: "AV over IP feed into the room" },
  ] },
  { label: "Feeds going out of the room AV system", options: [
    { value: "teams-mtr-in", label: "Room AV → Teams Room input" },
    { value: "streaming-feed-out", label: "Streaming feed from the room" },
    { value: "avoip-feed-out", label: "AV over IP feed from the room" },
  ] },
];

export const roomAvEndpointOptions = roomAvEndpointGroups.flatMap(group => group.options);
export const roomAvOutputTypes = new Set(roomAvEndpointGroups[2].options.map(option => option.value));

export type DiscoverySourceInput = {
  id: string;
  name: string;
  type: string;
  position: string;
  connector: string;
  deskBox?: DiscoveryDeskBox;
};

export function isTableByod(row: DiscoverySourceInput): boolean {
  return row.type === "user-laptops" && row.position === "table";
}

export function readDiscoverySourceInputs(value: unknown): DiscoverySourceInput[] {
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 256).filter((row): row is DiscoverySourceInput =>
      row && typeof row === "object" && /^[a-z0-9-]+$/i.test(row.id) &&
      [row.name, row.type, row.position, row.connector].every(value => typeof value === "string"))
      .map(row => ({ ...row, deskBox: isTableByod(row) ? readDiscoveryDeskBox(row.deskBox) : undefined }));
  } catch {
    return [];
  }
}

export function uniqueSourceInputId(rows: DiscoverySourceInput[], type: string): string {
  const matching = rows.filter(row => row.type === type);
  return matching.length === 1 ? `device-input-${matching[0].id}` : "";
}
