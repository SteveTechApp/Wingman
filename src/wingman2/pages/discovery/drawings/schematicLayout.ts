import { PROJECT_TRANSPORT_OPTIONS, type ProjectTransport } from "../../../lib/projectTopology";
import { SCHEMATIC_ROLES, type DesignDevice, type DesignRun, type SchematicRole, type VisualDesign } from "../../../lib/visualDesign";

export const ZONE_WIDTH = 312;
const SHEET_EDGE = 24;
const ZONE_TOP = 116;
const PIN_SPACING = 18;
export const CABLE_COLORS: Record<ProjectTransport, string> = {
  hdmi: "#a32883", "usb-c": "#6250ab", displayport: "#87244f",
  "hdbaset-2": "#126e99", "hdbaset-3": "#007b8e", "fibre-mm": "#a44e11", "fibre-sm": "#845716",
  "ip-av-vlan": "#00776a", "shared-ip-network": "#336e50", "point-to-point-network": "#28785c",
  "usb-data": "#423dac", "usb-extender": "#344a8d", rs232: "#9a351c", ir: "#7f5b29",
  "analogue-audio": "#22752d", "dante-aes67": "#964919", other: "#565173", unknown: "#586879",
};

export const transportLabel = (transport: ProjectTransport) => transport === "unknown" ? "Transport open" :
  PROJECT_TRANSPORT_OPTIONS.find(({ value }) => value === transport)?.label ?? transport;
export const cableTag = (run: DesignRun, fallbackIndex: number) => `C${String(run.reference ?? fallbackIndex + 1).padStart(2, "0")}`;

export function equipmentGraphic(device: DesignDevice) {
  const description = `${device.category} ${device.name}`.toLowerCase();
  if (/projector\b/.test(description) && !/screen/.test(description)) return "projector";
  if (/encoder|decoder|switch|extender|processor|converter|receiver|amplifier|dsp|patch panel|mixer|codec|bridge|distribution/.test(description)) return "chassis";
  if (/display|screen|monitor|video wall/.test(description)) return "display";
  if (/camera|video bar/.test(description)) return "camera";
  if (/microphone|\bmic\b/.test(description)) return "microphone";
  if (/speaker|subwoofer/.test(description)) return "speaker";
  if (/laptop|desktop pc|room pc|computer|source/.test(description)) return "source";
  if (/plate|touch panel|control panel|keypad/.test(description)) return "panel";
  return "chassis";
}

function deviceRole(device: DesignDevice, incoming: Set<string>, outgoing: Set<string>): SchematicRole {
  if (device.schematicRole) return device.schematicRole;
  const graphic = equipmentGraphic(device);
  if (graphic === "display" || graphic === "speaker" || graphic === "projector") return "output";
  if (graphic === "source" || graphic === "camera" || graphic === "microphone" || /input plate|floor box/i.test(device.name)) return "input";
  if (graphic === "panel" && outgoing.has(device.id) && !incoming.has(device.id)) return "input";
  return "processing";
}

type Point = { x: number; y: number };
type Side = "left" | "right";
type Pin = Point & { tag: string; side: Side; color: string; port?: string };
type Node = { device: DesignDevice; x: number; top: number; height: number; pins: Pin[] };
type Block = {
  zoneId: string; name: string; detail: string; x: number; y: number; height: number; nodes: Node[];
};
type End = { gutter: number; side: Side; node: Node; pin: Pin };

export function layoutSchematic(design: VisualDesign) {
  const incoming = new Set(design.runs.map(({ to }) => to));
  const outgoing = new Set(design.runs.map(({ from }) => from));
  const bands = Object.entries(SCHEMATIC_ROLES).flatMap(([key, label]) => {
    const role = key as SchematicRole;
    const blocks = new Map<string, Block>();
    for (const zone of design.zones) {
      const residents = design.devices.filter(({ zoneId }) => zoneId === zone.id);
      const devices = residents.filter((device) => (device.schematicRole ?? (zone.kind === "rack" ? "processing" : deviceRole(device, incoming, outgoing))) === role);
      if (!devices.length && (residents.length || role !== "processing")) continue;
      for (const device of devices.length ? devices : [undefined]) {
        const location = device?.schematicLocation || zone.name;
        const id = JSON.stringify([zone.id, location.toLowerCase()]);
        const block = blocks.get(id) ?? { zoneId: zone.id, name: location, detail: location === zone.name ? "" : zone.name, x: 0, y: 0, height: 0, nodes: [] };
        if (device) block.nodes.push({ device, x: 0, top: 0, height: 0, pins: [] });
        blocks.set(id, block);
      }
    }
    return blocks.size ? [{ label, blocks: [...blocks.values()], x: 0 }] : [];
  });
  const nodes = new Map(bands.flatMap(({ blocks }, lane) => blocks.flatMap(({ nodes }) => nodes.map((node) => [node.device.id, { node, lane }] as const))));
  // Each endpoint has a clear gutter outside its location block. Non-adjacent
  // gutters join below the blocks so cross-sheet runs never pass over hardware.
  const gutters = Array.from({ length: bands.length + 1 }, () => ({ tracks: new Map<string, number>(), x: 0 }));
  function endpoint(run: DesignRun, entry: { node: Node; lane: number }, side: Side, tag: string, port?: string): End {
    const gutter = entry.lane + Number(side === "right");
    const tracks = gutters[gutter].tracks;
    if (!tracks.has(run.id)) tracks.set(run.id, tracks.size);
    const pin = { side, tag, port, color: CABLE_COLORS[run.transport], x: 0, y: 0 };
    entry.node.pins.push(pin);
    return { gutter, side, node: entry.node, pin };
  }
  const wires = design.runs.flatMap((run, index) => {
    const source = nodes.get(run.from);
    const target = nodes.get(run.to);
    if (!source || !target) return [];
    const tag = cableTag(run, index);
    const from = endpoint(run, source, source.lane <= target.lane ? "right" : "left", tag, run.fromPort);
    const to = endpoint(run, target, source.lane < target.lane ? "left" : "right", tag, run.toPort);
    return [{ run, tag, from, to, color: CABLE_COLORS[run.transport] }];
  });
  const gutterWidths = gutters.map(({ tracks }) => Math.max(55, 30 + 8 * tracks.size));
  const contentWidth = bands.length * ZONE_WIDTH + gutterWidths.reduce((sum, gap) => sum + gap, 0);
  const width = Math.max(850, contentWidth + 2 * SHEET_EDGE);
  let x = (width - contentWidth) / 2;
  let bottom = 270;
  bands.forEach((band, lane) => {
    gutters[lane].x = x;
    x += gutterWidths[lane];
    band.x = x;
    let y = ZONE_TOP;
    for (const block of band.blocks) {
      block.x = x;
      block.y = y;
      y += 46;
      for (const node of block.nodes) {
        node.x = x;
        node.top = y;
        const left = node.pins.filter((pin) => pin.side === "left");
        const right = node.pins.filter((pin) => pin.side === "right");
        node.height = Math.max(102, 56 + Math.max(left.length, right.length) * PIN_SPACING);
        for (const [side, pins] of [["left", left], ["right", right]] as const) {
          pins.forEach((pin, index) => {
            pin.x = x + (side === "left" ? 12 : ZONE_WIDTH - 12);
            pin.y = y + 51 + index * PIN_SPACING;
          });
        }
        y += node.height;
      }
      block.height = y + (block.nodes.length ? 0 : 66) - block.y;
      y = block.y + block.height + 15;
      bottom = Math.max(bottom, y - 15);
    }
    x += ZONE_WIDTH;
  });
  gutters[bands.length].x = x;
  let floor = bottom + 24;
  const routes = wires.map(({ run, tag, color, from, to }) => {
    const trackX = (end: End) => gutters[end.gutter].x + 15 + 8 * gutters[end.gutter].tracks.get(run.id)!;
    const fromX = trackX(from);
    const toX = trackX(to);
    const steps = from.gutter === to.gutter ? [] : [{ x: fromX, y: floor }, { x: toX, y: floor }];
    if (steps.length) floor += 12;
    const points = [from.pin, { x: fromX, y: from.pin.y }, ...steps, { x: toX, y: to.pin.y }, to.pin];
    return { run, tag, color, points, from: from.node.device, to: to.node.device, targetSide: to.side };
  });
  const legend = [...new Set(routes.map(({ run }) => run.transport))].map((transport) => ({
    transport, label: transportLabel(transport), color: CABLE_COLORS[transport],
  }));
  const legendColumns = width >= 1080 ? 3 : 2;
  const footerY = floor + 7;
  const height = footerY + Math.max(108, 43 + 21 * Math.ceil(legend.length / legendColumns)) + SHEET_EDGE;
  return { width, height, bands, routes, footerY, legend, legendColumns };
}
