import type { SchematicConnection, SchematicModel, SchematicNode } from "./schematicTypes";

export const DRAWING_NODE_WIDTH = 250;
export const DRAWING_PORT_FONT = '"Consolas", "Liberation Mono", monospace';
export const DRAWING_PORT_FONT_SIZE = 12;
export const DRAWING_PORT_LINE_HEIGHT = 15;
export const DRAWING_COLUMN_GAP = 390;
const DRAWING_ORIGIN_Y = 168;
const PORT_ROW_MIN_HEIGHT = 30;

function wrapLabel(label: string, maxCharacters: number): string[] {
  const chunks = label.match(/\S+/gu)?.flatMap(word => {
    const characters = Array.from(word);
    return Array.from({ length: Math.ceil(characters.length / maxCharacters) }, (_, index) =>
      characters.slice(index * maxCharacters, (index + 1) * maxCharacters).join(""));
  }) ?? [];
  const lines: string[] = [];
  let line = "";
  for (const chunk of chunks) {
    const joined = line ? `${line} ${chunk}` : chunk;
    if (Array.from(joined).length > maxCharacters) {
      lines.push(line);
      line = chunk;
    } else {
      line = joined;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawingPortLabel(node: SchematicNode, port: string) {
  if (port === "AV LAN (confirm copper or fibre)") return { label: "AV LAN *", mediumUnconfirmed: true };

  const switchPort = node.kind === "network-switch" && /^SWITCH PORT (\d+) \((RJ45|optical port|confirm copper or fibre)\)$/i.exec(port);
  if (!switchPort) return { label: port, mediumUnconfirmed: false };

  const [, number, medium] = switchPort;
  const mediumUnconfirmed = medium.toLowerCase() === "confirm copper or fibre";
  return { label: mediumUnconfirmed ? `Port ${number} *` : `Port ${number} · ${medium}`, mediumUnconfirmed };
}

function layoutDevice(node: SchematicNode, inputNames: string[], outputNames: string[], y: number) {
  const nameLines = wrapLabel(node.sku ?? node.label.replace(/ by others$/i, ""), 30);
  const role = String(node.metadata?.deviceRole ?? (node.sku ? "Equipment · verify interfaces" : "By others · model to confirm"));
  const roleLines = wrapLabel(role, 36);
  const twoSided = inputNames.length > 0 && outputNames.length > 0;
  // Leave room for the SVG's edge padding and center rule at the port font size.
  const columns = twoSided ? 14 : 30;
  const formatPort = (name: string) => {
    const { label, mediumUnconfirmed } = drawingPortLabel(node, name);
    return { name, lines: wrapLabel(label, columns), mediumUnconfirmed };
  };
  const inputs = inputNames.map(formatPort);
  const outputs = outputNames.map(formatPort);
  const mediumUnconfirmed = [...inputs, ...outputs].some(port => port.mediumUnconfirmed);
  const mediumKey = node.kind === "network-switch" && mediumUnconfirmed;
  const roleY = Math.max(74, 54 + (nameLines.length - 1) * 16);
  const mediumKeyY = roleY + roleLines.length * DRAWING_PORT_LINE_HEIGHT;
  const portStart = mediumKeyY + (mediumKey ? 27 : 6);
  let portY = portStart;
  const portRows = Array.from({ length: Math.max(inputs.length, outputs.length) }, (_, index) => {
    const input = inputs[index];
    const output = outputs[index];
    const row = { input, output, y: portY };
    const lineCount = Math.max(input?.lines.length ?? 0, output?.lines.length ?? 0);
    portY += Math.max(PORT_ROW_MIN_HEIGHT, lineCount * DRAWING_PORT_LINE_HEIGHT + 10);
    return row;
  });

  return { node, x: 50 + node.column * DRAWING_COLUMN_GAP, y, height: Math.max(140, portY - 5),
    nameLines, roleLines, roleY, mediumUnconfirmed, mediumKey, mediumKeyY, twoSided, portStart, portRows };
}

function portNames(connections: SchematicConnection[], key: "fromPort" | "toPort", fallback: string) {
  return [...new Set(connections.map(connection => connection[key] ?? fallback))];
}

function groupConnections(connections: SchematicConnection[], groupKey: (connection: SchematicConnection) => string) {
  const groups = new Map<string, SchematicConnection[]>();
  for (const connection of connections) {
    const key = groupKey(connection);
    const group = groups.get(key);
    if (group) group.push(connection);
    else groups.set(key, [connection]);
  }
  return groups;
}

export function buildTechnicalDrawingLayout(model: SchematicModel) {
  const incoming = groupConnections(model.connections, connection => connection.to);
  const outgoing = groupConnections(model.connections, connection => connection.from);
  const nextY = new Map<number, number>();
  const devices = model.nodes.filter(node => !node.metadata?.unresolvedScope).map(node => {
    const inputNames = portNames(incoming.get(node.id) ?? [], "toPort", "INPUT TBD");
    const outputNames = portNames(outgoing.get(node.id) ?? [], "fromPort", "OUTPUT TBD");
    const device = layoutDevice(node, inputNames, outputNames, nextY.get(node.column) ?? DRAWING_ORIGIN_Y);
    nextY.set(node.column, device.y + device.height + 45);
    return device;
  });
  const byNodeId = new Map(devices.map(device => [device.node.id, device]));
  const columnPair = (connection: SchematicConnection) =>
    `${byNodeId.get(connection.from)?.node.column}:${byNodeId.get(connection.to)?.node.column}`;
  const parallel = groupConnections(model.connections, columnPair);
  const connections = model.connections.map((connection, index) => {
    const from = byNodeId.get(connection.from)!;
    const to = byNodeId.get(connection.to)!;
    const start = { x: from.x + DRAWING_NODE_WIDTH, y: from.y + from.portRows.find(row => row.output?.name === (connection.fromPort ?? "OUTPUT TBD"))!.y };
    const end = { x: to.x, y: to.y + to.portRows.find(row => row.input?.name === (connection.toPort ?? "INPUT TBD"))!.y };
    const cableId = connection.cableId ?? `C-${String(index + 1).padStart(3, "0")}`;
    const tagWidth = cableId.length * 8 + 10;
    const group = parallel.get(columnPair(connection))!;
    const rank = group.indexOf(connection);
    const bendStart = start.x + tagWidth + 10;
    const clearance = Math.max(12, end.x - bendStart - 15);
    const channel = bendStart + (rank + 1) * Math.min(20, clearance / (group.length + 1));
    return { connection, cableId, tagWidth, points: [start, { x: channel, y: start.y }, { x: channel, y: end.y }, end] };
  });
  return { devices, connections };
}
