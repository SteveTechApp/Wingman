import { Camera, createLucideIcon, Monitor, Network, Server, SlidersHorizontal } from "lucide-react";
export const WALL_SPEAKER = "Wall-mounted speaker";
export const CEILING_SPEAKER = "Ceiling-mounted speaker";

const SourceIcon = createLucideIcon("source", [
  ["rect", { x: "4", y: "4", width: "16", height: "12", rx: "1", key: "screen" }],
  ["path", { d: "M4 16l-2 4h20l-2-4", key: "base" }],
]);
const WallSpeakerIcon = createLucideIcon("wall-speaker", [
  ["rect", { x: "6", y: "2", width: "12", height: "20", rx: "2", key: "cabinet" }],
  ["circle", { cx: "12", cy: "15", r: "3", key: "driver" }],
  ["path", { d: "M12 7h.01", key: "tweeter" }],
]);
const CeilingSpeakerIcon = createLucideIcon("ceiling-speaker", [
  ["circle", { cx: "12", cy: "12", r: "9", key: "rim" }],
  ["circle", { cx: "12", cy: "12", r: "4", key: "grille" }],
]);
const AudioIcon = createLucideIcon("audio", [
  ["path", { d: "M3 11v2m4-6v10m5-14v18m5-15v12m4-7v2", key: "waveform" }],
]);
const EquipmentIcon = createLucideIcon("equipment", [
  ["rect", { x: "3", y: "6", width: "18", height: "12", rx: "2", key: "case" }],
  ["path", { d: "M7 12h.01M15 12h3", key: "panel" }],
]);

const symbols = {
  display: { Icon: Monitor, label: "Display" },
  source: { Icon: SourceIcon, label: "Source" },
  camera: { Icon: Camera, label: "Camera" },
  network: { Icon: Network, label: "Network" },
  rack: { Icon: Server, label: "Rack" },
  wallSpeaker: { Icon: WallSpeakerIcon, label: WALL_SPEAKER },
  ceilingSpeaker: { Icon: CeilingSpeakerIcon, label: CEILING_SPEAKER },
  audio: { Icon: AudioIcon, label: "Audio" },
  control: { Icon: SlidersHorizontal, label: "Control" },
  equipment: { Icon: EquipmentIcon, label: "Other equipment" },
};

export function equipmentSymbol(category: string) {
  if (category === WALL_SPEAKER) return symbols.wallSpeaker;
  if (category === CEILING_SPEAKER) return symbols.ceilingSpeaker;
  if (/display|screen|monitor/i.test(category)) return symbols.display;
  if (/camera/i.test(category)) return symbols.camera;
  if (/laptop|source/i.test(category)) return symbols.source;
  if (/rack|cabinet/i.test(category)) return symbols.rack;
  if (/network|av over ip/i.test(category)) return symbols.network;
  if (/audio|speaker|microphone/i.test(category)) return symbols.audio;
  if (/control|touch panel/i.test(category)) return symbols.control;
  return symbols.equipment;
}
