import { makeSchematicConnection, makeSchematicNode, type DraftConnection } from "./schematicElements";
import type { SchematicNode, SchematicWarning } from "./schematicTypes";

export function sourceVideoConnector(label: string): "usb-c" | "hdmi" | undefined {
  const usbC = /USB[ -]?C/i.test(label);
  const hdmi = /HDMI/i.test(label);
  if (usbC === hdmi) return undefined;
  return usbC ? "usb-c" : "hdmi";
}

export function schematicSourceConnector(source: SchematicNode) {
  const recorded = source.metadata?.videoConnector;
  if (recorded === "hdmi" || recorded === "usb-c") return recorded;
  if (recorded === "unknown") return undefined;
  return sourceVideoConnector(source.label);
}

export function wireHdBaseTVideoKits(
  kits: SchematicNode[],
  sources: SchematicNode[],
  displays: SchematicNode[],
  nodes: SchematicNode[],
  connections: DraftConnection[],
  warnings: SchematicWarning[],
) {
  if (kits.length !== sources.length || kits.length !== displays.length) {
    warnings.push({
      severity: "blocker",
      title: "HDBaseT kit allocation required",
      message: "Each kit needs a dedicated source and display. Confirm pairing or specify switching and distribution before wiring these routes.",
    });
    return;
  }

  kits.forEach((kit, index) => {
    const source = sources[index];
    const display = displays[index];
    const transmitter = makeSchematicNode(`${kit.id}-tx`, `${kit.sku} transmitter`, "accessory", 1, index);
    const receiver = makeSchematicNode(`${kit.id}-rx`, `${kit.sku} receiver`, "accessory", 2, index);
    transmitter.metadata = { deviceRole: "HDBaseT transmitter" };
    receiver.metadata = { deviceRole: "HDBaseT receiver" };
    nodes.splice(nodes.indexOf(kit), 1, transmitter, receiver);

    const connector = schematicSourceConnector(source);
    if (connector === "usb-c") {
      warnings.push({
        severity: "blocker",
        title: "HDMI source interface required",
        message: `${source.label} needs a verified USB-C video adapter or a transmitter with a native USB-C video input.`,
      });
    } else {
      connections.push({
        ...makeSchematicConnection(source, transmitter, "video", "hdmi", "Source HDMI fly lead"),
        fromPort: connector ? "HDMI OUT" : "Source output (confirm HDMI)",
        toPort: "HDMI IN",
        localLead: true,
      });
    }
    connections.push({
      ...makeSchematicConnection(transmitter, receiver, "video", "hdbaset", "Dedicated HDBaseT run"),
      fromPort: "HDBaseT OUT",
      toPort: "HDBaseT IN",
      maxLengthM: null,
      proposalSafeNote: "Use a dedicated category cable. Confirm the kit's rated reach at the required video timing, cable category, terminations and power arrangement.",
    }, {
      ...makeSchematicConnection(receiver, display, "video", "hdmi", "Receiver HDMI fly lead"),
      fromPort: "HDMI OUT",
      toPort: "Display input (confirm HDMI)",
      localLead: true,
    });
  });
}

/** IDB-300 houses a continuous lead. A configured pass-through would need its own port pair. */
export function recordDeskBoxLead(nodes: SchematicNode[], connections: DraftConnection[], warnings: SchematicWarning[]) {
  const boxes = nodes.filter((node) => node.sku === "IDB-300" || node.sku === "IDB-400-MS-C");
  const modules = nodes.filter((node) => node.sku === "IDB-HDMI-C" || node.sku === "IDB-USBC-C");
  if (!boxes.length && !modules.length) return;
  const sources = nodes.filter((node) => node.kind === "source");
  const sourceId = sources.length === 1 ? sources[0].id : undefined;
  const leads = connections.filter((connection) => connection.from === sourceId &&
    (connection.transport === "hdmi" || connection.transport === "usb-c"));
  if (boxes.length === 1 && boxes[0].sku === "IDB-300" && !modules.length && leads.length === 1) {
    const lead = leads[0];
    lead.label += " via IDB-300 cable exit";
    lead.proposalSafeNote = "Confirm the source and equipment ports, fitted fly lead, desk cut-out, cable reach and strain relief. A separate feed-through module needs its own interface and rear lead.";
    return;
  }
  if (boxes.length === 1 && boxes[0].sku === "IDB-400-MS-C" && modules.length === 1 && leads.length === 1) {
    const lead = leads[0];
    const module = modules[0];
    const source = sources[0];
    const target = nodes.find((node) => node.id === lead.to);
    const connector = lead.transport === "hdmi" ? "HDMI" : "USB-C";
    if (target && module.sku === (lead.transport === "hdmi" ? "IDB-HDMI-C" : "IDB-USBC-C")) {
      for (const node of nodes) if (node.column > source.column) node.column += 1;
      module.column = source.column + 1;
      module.lane = source.lane;
      module.metadata = { deviceRole: "In-desk pass-through", location: "Table box" };
      boxes[0].proposalSafeNote = `${module.sku} mounts in this enclosure.`;
      connections.splice(connections.indexOf(lead), 1, {
        ...makeSchematicConnection(source, module, "video", lead.transport, "Source fly lead to table box"),
        fromPort: lead.fromPort,
        toPort: `${connector} front socket`,
        localLead: true,
        evidence: "unresolved",
        proposalSafeNote: "Confirm the installed module, source connector and end-to-end video bandwidth.",
      }, {
        ...makeSchematicConnection(module, target, "video", lead.transport, "Table box rear lead to equipment"),
        fromPort: `${connector} rear socket`,
        toPort: lead.toPort,
        localLead: lead.localLead,
        evidence: "unresolved",
        proposalSafeNote: "Survey the rear lead separately. Confirm total reach and timing through the pass-through and both leads.",
      });
      return;
    }
  }
  warnings.push({
    severity: "warning",
    title: "In-desk source lead allocation required",
    message: "Assign each in-desk box to its source position and confirm the fitted lead and any compatible pass-through module.",
  });
}
