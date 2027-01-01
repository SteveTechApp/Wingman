import { makeSchematicConnection, makeSchematicNode, type DraftConnection } from "./schematicElements";
import type { SchematicNode, SchematicProjectBrief, SchematicWarning } from "./schematicTypes";
import { schematicSourceConnector } from "./sourceVideoPaths";

// These reference designs use the named devices' published local video ports.
// Host USB, audio and third-party hardware still require installation evidence.
export function wireLocalVideo(
  brief: SchematicProjectBrief, nodes: SchematicNode[], sources: SchematicNode[], displays: SchematicNode[],
  connections: DraftConnection[], warnings: SchematicWarning[],
) {
  const studio = brief.localVideo === "studio";
  const sku = studio ? "CAM-0402-NDI-BRG" : "APO-VX20-UC-V2";
  const cores = nodes.filter(node => node.sku === sku);
  const block = (message: string) => warnings.push({ severity: "blocker", title: "Local video path incomplete", message });
  if (cores.length !== 1) {
    block(`Confirm one ${sku} or redesign the local signal paths.`);
    return;
  }
  const core = cores[0];
  core.column = 1;
  core.lane = 0;
  const link = (from: SchematicNode, to: SchematicNode, fromPort: string, toPort: string, label: string) => {
    const cable = makeSchematicConnection(from, to, "video", fromPort === "USB-C OUT" ? "usb-c" : "hdmi", label);
    connections.push({ ...cable, fromPort, toPort, evidence: "unresolved", localLead: true });
  };

  const preview = studio && displays.some(display => /preview/i.test(display.label));
  let input = core;
  if (preview) {
    const item = brief.equipmentScope?.find(row => row.pathRole === "preview-switcher");
    if (!item || item.quantity !== 1) {
      block("Independent preview requires a production switcher with separate programme and preview outputs.");
      return;
    }
    input = makeSchematicNode(`scope-${item.id}`, item.label, "switcher", 1, 0, { sku: item.model || undefined, required: true });
    input.metadata = { deviceRole: "Production switcher by others · confirm model" };
    nodes.push(input);
    core.column = 2;
    link(input, core, "PROGRAMME HDMI OUT", "HDMI IN 1", "Programme to capture bridge");
    warnings.push({ severity: "warning", title: "Confirm production switcher", message: "Verify independent HDMI outputs, synchronisation and a programme format supported by the bridge (up to 4K30)." });
  }
  let hdmi = 0;
  let usb = 0;
  for (const source of sources) {
    const connector = schematicSourceConnector(source);
    if (connector === "usb-c" && !studio && ++usb === 1) {
      link(source, core, "USB-C OUT", "USB-C IN", "USB-C DisplayPort video · confirm host support");
    } else if (connector === "hdmi" && ++hdmi <= (studio ? 2 : 1)) {
      link(source, input, "HDMI OUT", `HDMI IN ${hdmi}`, "Local HDMI input");
    } else {
      block(`${source.label} needs a confirmed compatible input.`);
    }
  }
  let screenFeed = core;
  if (studio) {
    core.kind = "usb-bridge";
    const host = brief.equipmentScope?.find(row => row.pathRole === "production-host" || row.pathRole === "conference-host");
    if (!host || host.quantity !== 1) {
      block("Confirm a computer with USB capture support for the camera bridge.");
      return;
    }
    const meeting = host.pathRole === "conference-host";
    const computer = makeSchematicNode(`scope-${host.id}`, host.label, "accessory", core.column + 1, meeting ? 0 : 2, { sku: host.model || undefined });
    computer.metadata = { deviceRole: meeting ? "Conferencing computer" : "Recording computer" };
    nodes.push(computer);
    connections.push({
      ...makeSchematicConnection(core, computer, "usb", "usb", "Camera programme to computer"),
      fromPort: "USB-C UVC/UAC", toPort: "USB HOST (confirm)", evidence: "unresolved",
    });
    if (meeting) screenFeed = computer;
  }
  let programmeCount = 0;
  let previewCount = 0;
  for (const display of displays) {
    if (preview && /preview/i.test(display.label) && ++previewCount === 1) {
      link(input, display, "PREVIEW HDMI OUT", "HDMI IN (confirm)", "Independent preview");
    } else if (!/preview/i.test(display.label) && ++programmeCount <= (studio ? 1 : 2)) {
      link(screenFeed, display, `HDMI OUT ${programmeCount}`, "HDMI IN (confirm)", "Local display");
    } else {
      block(`${display.label} needs a separate confirmed output.`);
    }
  }
}
