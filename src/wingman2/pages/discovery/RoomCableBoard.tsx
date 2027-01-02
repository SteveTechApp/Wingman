import { NetworkArchitecture } from "../../components/NetworkArchitecture";
import { networkBandwidth } from "../../lib/networkBandwidth";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import {
  ArrowDownToLine, ArrowUpFromLine, AudioLines, Cable, Camera, Check, Laptop, Monitor, Network, Plus,
  Projector, RadioReceiver, Server, SquarePlay, Usb,
} from "lucide-react";
import { PROJECT_TRANSPORT_OPTIONS, type ProjectConnection, type ProjectDevice, type ProjectTopology } from "../../lib/projectTopology";
import type { RoomDimensions } from "../../lib/projectRoomGeometry";
import { roomDeviceRole, roomDeviceRoles } from "./roomDeviceRoles";
import { RoomSpatialPlanner } from "./RoomSpatialPlanner";
import { RoomCableInspector } from "./RoomCableInspector";
import {
  applyCableLayout, cableBoardGeometry, cableDeviceTypes, cableLayouts, dropCableDevice, layoutCableBoard,
  makeCableRoute, type CableDeviceType,
} from "./roomCableBoardModel";

const deviceGraphics = {
  laptop: Laptop, player: SquarePlay, desk: ArrowDownToLine, switcher: Server, transmitter: ArrowUpFromLine,
  receiver: RadioReceiver, encoder: Server, decoder: RadioReceiver, network: Network, camera: Camera,
  peripheral: Usb, audio: AudioLines, display: Monitor, projector: Projector,
};

const deviceMime = "application/x-wingman-device";
const outputMime = "application/x-wingman-output";
const transportLabels = new Map(PROJECT_TRANSPORT_OPTIONS.map(({ value, label }) => [value, label]));

function deviceGraphic(device: ProjectDevice) {
  const label = `${device.category} ${device.name}`.toLowerCase();
  const type = (Object.keys(deviceGraphics) as CableDeviceType[]).find((key) => label.includes(key) && key !== "display");
  if (type) return type;
  if (device.signalRole === "destination" || /display|screen/.test(label)) return "display";
  if (device.signalRole === "infrastructure") return "network";
  return device.signalRole === "source" ? "player" : "switcher";
}

function cableTone(transport: string) {
  if (transport.startsWith("hdbaset")) return "extension";
  if (/^(ip-|shared-ip|point-to-point|fibre|dante)/.test(transport)) return "network";
  if (transport.startsWith("usb")) return "usb";
  return transport === "unknown" ? "open" : "signal";
}

function cableLabel(route: ProjectConnection) {
  if (route.transport === "unknown" && route.notes?.startsWith("Dedicated category run.")) return "HDBaseT · check version";
  if (route.transport === "unknown") return "Cable to confirm";
  return transportLabels.get(route.transport) ?? route.transport;
}

export function RoomCableBoard({ topology, onChange, surveyDimensions }: {
  topology: ProjectTopology;
  onChange: (value: ProjectTopology) => void;
  surveyDimensions?: RoomDimensions;
}) {
  const [activeView, setActiveView] = useState<"connections" | "room">(topology.roomPlan ? "room" : "connections");
  const [deviceType, setDeviceType] = useState<CableDeviceType>("laptop");
  const [pendingFrom, setPendingFrom] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const headingId = useId();
  const arrowId = useId();
  const viewportRef = useRef<HTMLDivElement>(null);
  const bandwidth = networkBandwidth(topology);
  const graph = layoutCableBoard(topology.devices, topology.connections);
  const blocks = new Map(graph.blocks.map((block) => [block.device.id, block]));
  const selected = topology.connections.find((route) => route.id === selectedId);
  const activeSource = pendingFrom ? blocks.get(pendingFrom)?.device : undefined;
  const { width, height } = cableBoardGeometry;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setPendingFrom(null); };
    viewport.addEventListener("keydown", onKeyDown);
    return () => viewport.removeEventListener("keydown", onKeyDown);
  }, [activeView]);

  function connect(fromId: string, toId: string) {
    const from = blocks.get(fromId)?.device;
    const to = blocks.get(toId)?.device;
    if (!from || !to || from === to) return;
    const route = makeCableRoute(from, to);
    onChange({ ...topology, updatedAt: new Date().toISOString(), connections: [...topology.connections, route] });
    setSelectedId(route.id);
    setPendingFrom(null);
  }

  function acceptDevice(event: DragEvent<HTMLDivElement>) {
    const type = event.dataTransfer.getData(deviceMime);
    if (!Object.hasOwn(cableDeviceTypes, type)) return;
    event.preventDefault();
    onChange(dropCableDevice(topology, type as CableDeviceType));
  }

  const updateRoute = (patch: Partial<ProjectConnection>) => {
    if (!selected) return;
    const changes = { ...patch, generatedByDiscovery: false };
    onChange({ ...topology, updatedAt: new Date().toISOString(),
      connections: topology.connections.map((route) => route.id === selected.id ? { ...route, ...changes } : route) });
  };

  return <section className="wm-cable-board" aria-labelledby={headingId}>
    <header className="wm-cable-heading">
      <div><h3 id={headingId}><Cable size={19} aria-hidden="true" /> AV cable builder</h3>
        {activeView === "connections" && <p>Connect an output to an input, then choose the cable and record its length.</p>}</div>
      <span>{topology.devices.length} device blocks · {topology.connections.length} cable runs</span>
    </header>
    <NetworkArchitecture topology={topology} onChange={onChange} />
    {(bandwidth.summaries.length > 0 || bandwidth.issues.length > 0) && <details>
      <summary>Network load and switch failure checks ({bandwidth.issues.length} open)</summary>
      {bandwidth.issues.map(issue => <p key={issue.message}><strong>{issue.severity === "blocker" ? "Blocked" : "Check"}</strong> {issue.message}</p>)}
      <ul>{bandwidth.summaries.map((line, index) => <li key={index}>{line}</li>)}</ul>
    </details>}
    <div className="wm-room-plan-controls" role="group" aria-label="Cable planning views">
      <button type="button" className={`wm-ui-button ${activeView === "connections" ? "wm-ui-button-primary" : "wm-ui-button-secondary"}`} aria-pressed={activeView === "connections"} onClick={() => setActiveView("connections")}>{activeView === "connections" && <Check size={14} aria-hidden="true" />}Cable connections</button>
      <button type="button" className={`wm-ui-button ${activeView === "room" ? "wm-ui-button-primary" : "wm-ui-button-secondary"}`} aria-pressed={activeView === "room"} onClick={() => setActiveView("room")}>{activeView === "room" && <Check size={14} aria-hidden="true" />}3D room planner</button>
    </div>
    {activeView === "room" ? <RoomSpatialPlanner topology={topology} onChange={onChange} surveyDimensions={surveyDimensions} /> : <>
    <div className="wm-cable-toolbar">
      <label>Device to add<select value={deviceType} onChange={(event) => setDeviceType(event.target.value as CableDeviceType)}>
        {Object.entries(cableDeviceTypes).map(([key, info]) => <option key={key} value={key}>{info.name}</option>)}
      </select></label>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" draggable
        onDragStart={(event) => { event.dataTransfer.setData(deviceMime, deviceType); event.dataTransfer.effectAllowed = "copy"; }}
        onClick={() => onChange(dropCableDevice(topology, deviceType))}><Plus size={15} aria-hidden="true" /> Add or drag device</button>
    </div>
    <div ref={viewportRef} className="wm-cable-viewport" tabIndex={0} role="region" aria-label="Cable diagram"
      onDragOver={(event) => { if (event.dataTransfer.types.includes(deviceMime)) event.preventDefault(); }}
      onDrop={acceptDevice}>
      {graph.blocks.length ? <div className="wm-cable-surface" style={{ width: graph.width, height: graph.height }}>
        <svg className="wm-cable-wires" width={graph.width} height={graph.height} aria-hidden="true">
          <defs><marker id={arrowId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <polygon points="0,0 10,5 0,10" fill="context-stroke" />
          </marker></defs>
          {topology.connections.map((route) => {
            const from = blocks.get(route.fromDeviceId);
            const to = blocks.get(route.toDeviceId);
            if (!from || !to) return null;
            const startX = from.x + width;
            const endX = to.x;
            const startY = from.y + height - 22;
            const endY = to.y + height - 22;
            const bend = Math.max(40, (endX - startX) / 2);
            const sameRow = Math.abs(startY - endY) < 1;
            const label = cableLabel(route);
            const caption = route.lengthMode !== "unknown" && route.lengthMetres !== undefined
              ? `${route.lengthMode === "estimated" ? "≈ " : ""}${route.lengthMetres} m`
              : label.length <= 15 ? label : "Cable run";
            return <g key={route.id} data-tone={cableTone(route.transport)} data-selected={route.id === selectedId}>
              <path d={`M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`}
                markerEnd={`url(#${arrowId})`} onClick={() => setSelectedId(route.id)} />
              {sameRow && endX > startX && <text x={(startX + endX) / 2} y={startY - 9} textAnchor="middle">
                {caption}
              </text>}
            </g>;
          })}
        </svg>
        {graph.blocks.map(({ device, x, y }) => {
          const Graphic = deviceGraphics[deviceGraphic(device)];
          const role = roomDeviceRole(device);
          const position = topology.locations.find((item) => item.id === device.locationId)?.name;
          return <article className="wm-cable-device" key={device.id} style={{ left: x, top: y, width, height }}
            data-device-role={role} data-active={activeSource?.id === device.id}>
            <div className="wm-cable-device-art"><Graphic size={24} strokeWidth={1.65} aria-hidden="true" /><span>{roomDeviceRoles[role].label}</span></div>
            <strong title={device.name}>{device.name}{device.quantity > 1 ? ` ×${device.quantity}` : ""}</strong>
            <small title={device.sku || position}>{device.sku || position || "Position to confirm"}</small>
            <div className="wm-cable-handles">
              <button type="button" aria-label={`Connect to ${device.name} input`}
                aria-disabled={!activeSource || activeSource.id === device.id}
                onClick={() => { if (activeSource) connect(activeSource.id, device.id); }}
                onDragOver={(event) => { if (event.dataTransfer.types.includes(outputMime)) event.preventDefault(); }}
                onDrop={(event) => { event.preventDefault(); connect(event.dataTransfer.getData(outputMime), device.id); }}>In</button>
              <button type="button" draggable aria-pressed={activeSource?.id === device.id} aria-label={`Connect from ${device.name} output`}
                onClick={() => setPendingFrom(activeSource?.id === device.id ? null : device.id)}
                onDragStart={(event) => { event.dataTransfer.setData(outputMime, device.id); event.dataTransfer.effectAllowed = "link"; }}>Out</button>
            </div>
          </article>;
        })}
      </div> : <div className="wm-cable-empty">
        <Cable size={30} aria-hidden="true" /><p>Drop a device here or load a starting layout.</p>
        <div>{Object.entries(cableLayouts).map(([key, layout]) => <button key={key} type="button" className="wm-ui-button wm-ui-button-secondary"
          onClick={() => onChange(applyCableLayout(topology, key as keyof typeof cableLayouts))}>{layout.label}</button>)}</div>
      </div>}
    </div>
    {activeSource && <div className="wm-cable-selection"><p role="status">From {activeSource.name} · choose the receiving input.</p>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setPendingFrom(null)}>Cancel connection</button></div>}
    {topology.connections.length > 0 && <div className="wm-cable-runs" aria-label="Cable runs">
      {topology.connections.map((route) => <button type="button" key={route.id} aria-pressed={route.id === selectedId}
        data-tone={cableTone(route.transport)} onClick={() => setSelectedId(route.id)}>
        <span>{blocks.get(route.fromDeviceId)?.device.name} → {blocks.get(route.toDeviceId)?.device.name}</span>
        <small>{cableLabel(route)} · {route.lengthMode === "unknown" || route.lengthMetres === undefined ? "length open" : `${route.lengthMetres} m ${route.lengthMode === "estimated" ? "estimated" : "measured / confirmed"}`}</small>
      </button>)}
    </div>}
    {selected && <RoomCableInspector route={selected} from={blocks.get(selected.fromDeviceId)?.device}
      to={blocks.get(selected.toDeviceId)?.device} onChange={updateRoute} onRemove={() => {
        onChange({ ...topology, updatedAt: new Date().toISOString(), connections: topology.connections.filter((route) => route.id !== selected.id) });
        setSelectedId(null);
      }} />}
    </>}
  </section>;
}
