import { useMemo, useState } from "react";
import type { RoomTemplate, TemplateBomRow } from "../../lib/roomTemplates";
import type { SchematicNode } from "../../lib/schematic/schematicTypes";
import { buildTemplateVisualDiagram } from "../../lib/schematic/templateVisualDiagram";
import { RoomSpatialScene, type RoomSceneEquipment, type RoomSceneView } from "../discovery/RoomSpatialScene";

const endpointKinds = new Set(["source", "display", "camera", "speakerphone", "touch-panel"]);

function placementKind(node: SchematicNode) {
  if (!node.metadata?.unresolvedScope) return node.kind;
  if (node.sku) return node.kind;
  if (/-audio-(speakers-\d+|microphones)$/.test(node.id)) return "speakerphone";
  if (/-audio-(amplifier|dsp)(?:-\d+)?$/.test(node.id)) return "audio-device";
  return undefined;
}

function roomLayout(template: RoomTemplate, nodes: SchematicNode[]) {
  const environment = template.concept?.environment ?? "";
  const size = /(\d+(?:\.\d+)?)\s*m?\s*[×x]\s*(\d+(?:\.\d+)?)\s*m\b/i.exec(environment);
  const ceiling = /(\d+(?:\.\d+)?)\s*m\s+(?:high\s+)?ceiling/i.exec(environment);
  const dimensions = { width: Number(size?.[1]) || 12, depth: Number(size?.[2]) || 8, height: Number(ceiling?.[1]) || 3 };
  const partition = /divisible|folding partition|movable partition/i.test(`${template.name} ${environment}`);
  const placeable = nodes.flatMap(node => {
    const kind = placementKind(node);
    return kind ? [{ node, kind }] : [];
  });
  const counts = new Map<string, number>();
  for (const { kind } of placeable) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const rackCount = placeable.filter(({ kind }) => !endpointKinds.has(kind)).length;
  const used = new Map<string, number>();
  let rackIndex = 0;
  const equipment = placeable.map(({ node, kind }): RoomSceneEquipment & { zone: string; location?: string } => {
    const index = used.get(kind) ?? 0;
    used.set(kind, index + 1);
    const endpoint = endpointKinds.has(kind);
    const equipmentIndex = endpoint ? 0 : rackIndex++;
    const half = partition && endpoint ? index % 2 : undefined;
    const unit = half === undefined ? index : Math.floor(index / 2);
    const groupSize = half === undefined ? counts.get(kind)! : Math.ceil(counts.get(kind)! / 2);
    const columns = Math.min(groupSize, 6);
    const fraction = (unit % columns + 1) / (columns + 1);
    const x = half === undefined ? (endpoint ? 0.12 + fraction * 0.76 : 0.81 + equipmentIndex % 2 * 0.13)
      : (half + 0.14 + fraction * 0.72) / 2;
    const front = kind === "display" || kind === "camera";
    const row = Math.floor(unit / columns) / Math.max(1, Math.ceil(groupSize / columns));
    const schedule = kind === "source" ? template.concept?.sources : kind === "display" ? template.concept?.outputs : undefined;
    const location = schedule?.find(([name]) => node.label === name || node.label.startsWith(`${name} `))?.[2];
    const atCredenza = /credenza|rack|patch panel/i.test(location ?? "");
    const ceilingDevice = /ceiling.*(?:speaker|microphone)|(?:speaker|microphone).*ceiling/i.test(node.label);
    const fixture = !partition ? undefined : kind === "display" ? "screen" : kind === "camera" ? "camera"
      : ceilingDevice ? "ceiling" : atCredenza ? "cabinet" : endpoint ? "table-input" : "rack";
    const y = front ? 0.08 + row * 0.3 : atCredenza ? 0.76 + row * 0.13
      : endpoint ? 0.43 + row * 0.38 : 0.18 + (Math.floor(equipmentIndex / 2) + 1) / (Math.ceil(rackCount / 2) + 1) * 0.68;
    const height = ceilingDevice ? dimensions.height * 0.85
      : kind === "camera" ? 1.85 : kind === "display" ? 1.45 : endpoint ? 0.75 : 0.55;
    const role = kind === "source" ? "source" : kind === "display" ? "destination"
      : kind === "network-switch" ? "infrastructure" : endpoint ? "other" : "processor";
    return {
      key: node.id, label: node.label, category: `${node.kind} ${node.label.toLowerCase()}`, role, fixture,
      point: fixture === "rack" ? { x: dimensions.width * 0.915, y: dimensions.depth * 0.89, z: 0.95 }
        : { x: dimensions.width * x, y: dimensions.depth * (fixture === "screen" ? 0.025 + row * 0.3 : fixture === "cabinet" ? 0.81 : y), z: Math.min(height, dimensions.height * 0.9) },
      zone: fixture === "rack" ? "Shared AV rack"
        : half === undefined ? (endpoint ? (front ? "Front of room" : "Room equipment") : "Equipment area") : half === 0 ? "Half A" : "Half B",
      location,
    };
  });
  const dimensionsLabel = size
    ? `Template footprint · ${dimensions.width} m × ${dimensions.depth} m${ceiling ? ` · ${dimensions.height} m ceiling` : ""}`
    : "Illustrative footprint · Room dimensions to confirm";
  return { dimensions, equipment, referenceLayout: { partition, dimensionsLabel } };
}

export default function TemplateRoomModel({ template, rows }: { template: RoomTemplate; rows: TemplateBomRow[] }) {
  const { technicalSchematic: schematic } = useMemo(() => buildTemplateVisualDiagram(template, rows), [template, rows]);
  const layout = useMemo(() => roomLayout(template, schematic.nodes), [template, schematic.nodes]);
  const [selectedKey, setSelectedKey] = useState("");
  const [rotation, setRotation] = useState(0);
  const [view, setView] = useState<RoomSceneView>("iso");
  const positions = new Map(layout.equipment.map(device => [device.key, device]));
  const nodes = new Map(schematic.nodes.map(node => [node.id, node]));
  const selected = nodes.get(selectedKey);
  const links = selected ? schematic.connections.filter(link => link.from === selected.id || link.to === selected.id) : [];
  const routes = layout.referenceLayout.partition ? [] : links.flatMap(link => {
    const from = positions.get(link.from);
    const to = positions.get(link.to);
    return from && to ? [{ id: link.id, points: [from.point, to.point] }] : [];
  });
  return <section className="wm-ui-card grid gap-3 p-4" aria-label="Template room model">
    <div>
      <h2 className="wm-ui-title text-lg font-bold">3D room model</h2>
      <p className="wm-ui-copy">Select a component to see its position and connections. {layout.referenceLayout.partition && "Use the list to inspect equipment inside the shared rack. "}Positions and mounting heights are illustrative.</p>
    </div>
    <div className="wm-room-plan-toolbar">
      <div role="group" aria-label="Room model view">
        <button type="button" className="wm-ui-button wm-ui-button-secondary" aria-pressed={view === "iso"} onClick={() => setView("iso")}>3D view</button>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" aria-pressed={view === "plan"} onClick={() => setView("plan")}>Floor plan</button>
      </div>
      {view === "iso" && <div role="group" aria-label="Rotate room model">
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setRotation((value) => (value + 3) % 4)}>Rotate left</button>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setRotation((value) => (value + 1) % 4)}>Rotate right</button>
      </div>}
    </div>
    <label className="grid gap-1">
      Inspect equipment
      <select className="wm-ui-input" value={selected?.id ?? ""} onChange={event => setSelectedKey(event.target.value)}>
        <option value="">Choose a component</option>
        {schematic.nodes.map(node => <option key={node.id} value={node.id}>
          {node.label} · {positions.get(node.id)?.zone ?? "Position to confirm"}
        </option>)}
      </select>
    </label>
    <div className="wm-template-room-inspection grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
    <RoomSpatialScene {...layout} view={view} rotation={rotation} selectedEquipment={selected?.id ?? ""} routes={routes} waypoints={[]} onSelect={setSelectedKey} />
    <div className="wm-room-plan-panel" role="region" aria-label="Selected component" aria-live="polite">
      {selected ? <>
      <h3>{selected.label}</h3>
      <p>{[selected.sku, positions.get(selected.id)?.zone ?? "Position to confirm",
        Number(selected.metadata?.quantity) > 1 ? `${selected.metadata?.quantity} units in this schematic group` : undefined].filter(Boolean).join(" · ")}</p>
      {positions.get(selected.id)?.location && <p>{positions.get(selected.id)?.location}</p>}
      {selected.proposalSafeNote && <p>{selected.proposalSafeNote}</p>}
      {links.length > 0 ? <ul>{links.map(link => {
        const incoming = link.to === selected.id;
        const peer = nodes.get(incoming ? link.from : link.to);
        return <li key={link.id}>
          <strong>{link.bidirectional ? "To and from" : incoming ? "From" : "To"} {peer?.label}</strong>
          {link.label && <> · {link.label}</>}
        </li>;
      })}</ul> : <p>No connection is shown for this component in the system schematic.</p>}
      </> : <p>Choose a component to see its position and connections.</p>}
    </div>
    </div>
  </section>;
}
