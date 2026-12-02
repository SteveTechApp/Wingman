import { useId, useRef, useState, type FormEvent } from "react";
import { Box, Check, MapPin, RotateCcw, RotateCw, Ruler } from "lucide-react";
import { PROJECT_TRANSPORT_OPTIONS, type ProjectConnection, type ProjectDevice, type ProjectTopology } from "../../lib/projectTopology";
import { differentRoomDimensions } from "../../lib/discoverySurveyDimensions";
import {
  applyRoomCableEstimate, placeRoomUnit, pointInRoom, roomCableEstimate, roomCablePath, roomDevicePoint, roomDimensions,
  roomPathPoints, updateRoomCablePath, updateRoomPlan, ROOM_PLAN_MAX_METRES, ROOM_PLAN_MAX_WAYPOINTS,
  type RoomDimensions, type RoomPoint, type RoomWaypoint,
} from "../../lib/projectRoomGeometry";
import { roomDeviceRole, roomDeviceRoles } from "./roomDeviceRoles";
import { RoomSpatialScene, type RoomSceneView } from "./RoomSpatialScene";

const numberAt = (data: FormData, key: string) => {
  const value = data.get(key);
  return typeof value === "string" && value.trim() ? Number(value) : NaN;
};
const unitKey = (deviceId: string, unit: number) => JSON.stringify([deviceId, unit]);
const unitName = (device: ProjectDevice | undefined, unit = 1) =>
  `${device?.name ?? "Equipment"}${(device?.quantity ?? 1) > 1 ? ` · unit ${unit}` : ""}`;
const transportNames = new Map(PROJECT_TRANSPORT_OPTIONS.map(({ value, label }) => [value, label]));
const startPoint: RoomPoint = { x: 0, y: 0, z: 0 };
const metres = (value: number) => `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} m`;

function savePoint(event: FormEvent<HTMLFormElement>, handler: (point: RoomPoint, data: FormData) => void) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  handler({ x: numberAt(data, "x"), y: numberAt(data, "y"), z: numberAt(data, "z") }, data);
}

function PointInputs({ point, dimensions, label }: { point: RoomPoint; dimensions: RoomDimensions; label: string }) {
  return <div className="wm-room-plan-coordinates">
    {([
      ["x", "Across", dimensions.width], ["y", "Depth", dimensions.depth], ["z", "Height", dimensions.height],
    ] as const).map(([axis, title, max]) => (
      <label key={axis}>{title} ({axis.toUpperCase()})<input type="number" name={axis} aria-label={`${label} ${axis.toUpperCase()} (m)`}
        min={0} max={max} step="any" defaultValue={point[axis]} required /></label>
    ))}
  </div>;
}

function RoomSize({ dimensions, onSave }: { dimensions?: RoomDimensions; onSave: (dimensions: RoomDimensions) => void }) {
  return <form className="wm-room-plan-size" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = roomDimensions({ width: numberAt(data, "width"), depth: numberAt(data, "depth"), height: numberAt(data, "height") });
    if (next) onSave(next);
  }}>
    {(["width", "depth", "height"] as const).map((key) => (
      <label key={key}><span>Room {key} (m)</span>
        <input type="number" name={key} min={0.1} max={ROOM_PLAN_MAX_METRES} step="any" required
          defaultValue={dimensions?.[key]} />
      </label>
    ))}
    <button className="wm-ui-button wm-ui-button-secondary" type="submit">{dimensions ? "Update room size" : "Set room size"}</button>
  </form>;
}

type PlaceAction = { kind: "equipment" | "waypoint"; z: number; key: string; label?: string };

export function RoomSpatialPlanner({ topology: committed, onChange, surveyDimensions }: {
  topology: ProjectTopology; onChange: (value: ProjectTopology) => void; surveyDimensions?: RoomDimensions;
}) {
  const topology = committed.roomPlan || !surveyDimensions ? committed : {
    ...committed, roomPlan: { dimensions: surveyDimensions, placements: [], paths: [] },
  };
  const heading = useId();
  const drawing = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<RoomSceneView>("plan");
  const [rotation, setRotation] = useState(0);
  const [equipmentKey, setEquipmentKey] = useState("");
  const [routeId, setRouteId] = useState("");
  const [action, setAction] = useState<PlaceAction>();
  const [message, setMessage] = useState("");
  const plan = topology.roomPlan;
  const equipment = topology.devices.flatMap((device) => Array.from({ length: device.quantity }, (_, index) => ({
    device, unit: index + 1, key: unitKey(device.id, index + 1), label: unitName(device, index + 1),
  })));
  const selected = equipment.find((entry) => entry.key === equipmentKey) ?? equipment[0];
  const route = topology.connections.find((entry) => entry.id === routeId) ?? topology.connections[0];
  const path = plan && route ? roomCablePath(plan, route) : undefined;
  const placement = plan && selected ? roomDevicePoint(plan, selected.device.id, selected.unit) : undefined;
  const estimate = plan && route ? roomCableEstimate(plan, route) : undefined;
  const chosenAction = action && (action.kind === "equipment" ? selected?.key === action.key : route?.id === action.key) ? action : undefined;
  const canAddWaypoint = (path?.waypoints.length ?? 0) < ROOM_PLAN_MAX_WAYPOINTS;

  function saveDimensions(dimensions: RoomDimensions) {
    onChange(updateRoomPlan(topology, { dimensions, placements: plan?.placements ?? [], paths: plan?.paths ?? [] }));
    setAction(undefined);
    setMessage("Room dimensions saved.");
  }

  function move(key: string, point: RoomPoint) {
    const entry = equipment.find((item) => item.key === key);
    if (!plan || !entry || !pointInRoom(point, plan.dimensions)) return;
    onChange(placeRoomUnit(topology, entry.device, entry.unit, point));
    setAction(undefined);
    setMessage(`${entry.label} placed at ${metres(point.x)} across, ${metres(point.y)} deep, ${metres(point.z)} high.`);
  }

  function addWaypoint(point: RoomPoint, label: string) {
    if (!plan || !route || !path || !canAddWaypoint || !pointInRoom(point, plan.dimensions)) return;
    onChange(updateRoomCablePath(topology, route, { waypoints: [...path.waypoints, { ...point, label }] }));
    setAction(undefined);
    setMessage("Waypoint added to the cable route.");
  }

  function updateWaypoints(waypoints: RoomWaypoint[]) {
    if (route) onChange(updateRoomCablePath(topology, route, { waypoints }));
  }

  function nameForCable(connection: ProjectConnection) {
    const from = equipment.find((entry) => entry.key === unitKey(connection.fromDeviceId, connection.fromUnit ?? 1));
    const to = equipment.find((entry) => entry.key === unitKey(connection.toDeviceId, connection.toUnit ?? 1));
    const transport = transportNames.get(connection.transport) ?? "Cable to confirm";
    return `${from?.label ?? "Source"} → ${to?.label ?? "Destination"} · ${transport}`;
  }

  function arm(next: PlaceAction) {
    setMessage("");
    setAction(next);
    drawing.current?.scrollIntoView({ block: "nearest" });
  }

  return <section className="wm-room-plan" aria-labelledby={heading}>
    <header className="wm-room-plan-heading">
      <h3 id={heading}><Box size={19} aria-hidden="true" /> 3D room planner</h3>
      <p>Place each device, then plot the installed cable path through floor boxes, walls or ceiling trays.</p>
    </header>
    <div className="wm-room-plan-dimensions">
      <h4>Room dimensions</h4>
      <RoomSize key={JSON.stringify(plan?.dimensions)} dimensions={plan?.dimensions} onSave={saveDimensions} />
      {!committed.roomPlan && surveyDimensions && <p>Using dimensions from the site survey.</p>}
      {surveyDimensions && differentRoomDimensions(committed.roomPlan?.dimensions, surveyDimensions) && <div className="wm-room-plan-controls">
        <p>The planner and site survey have different dimensions.</p>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => saveDimensions(surveyDimensions)}>Use site survey dimensions</button>
      </div>}
    </div>
    {message && <p role="status" className="wm-room-plan-status">{message}</p>}
    {!plan ? <p>Enter the room dimensions to open the scaled plan.</p> : <>
      <div className="wm-room-plan-toolbar">
        <div role="group" aria-label="Room view">
          <button type="button" className={`wm-ui-button ${view === "plan" ? "wm-ui-button-primary" : "wm-ui-button-secondary"}`} aria-pressed={view === "plan"} onClick={() => setView("plan")}>{view === "plan" && <Check size={14} aria-hidden="true" />}Floor plan</button>
          <button type="button" className={`wm-ui-button ${view === "iso" ? "wm-ui-button-primary" : "wm-ui-button-secondary"}`} aria-pressed={view === "iso"} onClick={() => setView("iso")}>{view === "iso" && <Check size={14} aria-hidden="true" />}3D room</button>
        </div>
        {view === "iso" && <div role="group" aria-label="Rotate room">
          <button type="button" className="wm-ui-button wm-ui-button-secondary" aria-label="Rotate room left" onClick={() => setRotation((value) => (value + 3) % 4)}><RotateCcw size={16} aria-hidden="true" /></button>
          <button type="button" className="wm-ui-button wm-ui-button-secondary" aria-label="Rotate room right" onClick={() => setRotation((value) => (value + 1) % 4)}><RotateCw size={16} aria-hidden="true" /></button>
        </div>}
        <p>{plan.placements.length} of {equipment.length} device positions recorded</p>
      </div>
      <div ref={drawing}>
      <RoomSpatialScene dimensions={plan.dimensions} view={view} rotation={rotation}
        selectedEquipment={selected?.key ?? ""} selectedRoute={route?.id} waypoints={path?.waypoints ?? []}
        equipment={equipment.flatMap((entry) => {
          const point = roomDevicePoint(plan, entry.device.id, entry.unit);
          return point ? [{ key: entry.key, label: entry.label, role: roomDeviceRole(entry.device), category: `${entry.device.category} ${entry.device.name.toLowerCase()}`, point }] : [];
        })}
        routes={topology.connections.flatMap((connection) => {
          const points = roomPathPoints(plan, connection);
          return points ? [{ id: connection.id, points }] : [];
        })}
        action={chosenAction} onSelect={setEquipmentKey} onMove={move}
        onPlace={(point) => {
          if (!chosenAction) return;
          if (chosenAction.kind === "equipment") move(chosenAction.key, point);
          else addWaypoint(point, chosenAction.label ?? "");
        }} />
      </div>
      <div className="wm-room-plan-key" aria-label="Drawing key">
        {Object.entries(roomDeviceRoles).filter(([role]) => equipment.some(({ device }) => roomDeviceRole(device) === role)).map(([role, item]) => (
          <span key={role} data-device-role={role}>{item.label}</span>
        ))}
        {route && <span data-route-key="true"><span aria-hidden="true">→</span> Selected cable direction</span>}
      </div>
      {chosenAction ? <div className="wm-room-plan-toolbar">
        <p role="status">Click inside the room to place {chosenAction.kind === "equipment" ? selected?.label : "the waypoint"} at {metres(chosenAction.z)} high.</p>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setAction(undefined)}>Cancel placement</button>
      </div> : <p>Drag a placed device to move it. Enter coordinates for exact placement or to change its height. Use Cable connections for runs outside this room.</p>}

      <div className="wm-room-plan-editors">
        <section className="wm-room-plan-panel" data-panel="equipment" aria-label="Equipment placement">
          <h4><MapPin size={16} aria-hidden="true" /> Equipment placement</h4>
          {selected ? <>
            <label>Equipment unit<select value={selected.key} onChange={(event) => { setEquipmentKey(event.target.value); setAction(undefined); }}>
              {equipment.map((entry) => <option key={entry.key} value={entry.key}>{entry.label}{roomDevicePoint(plan, entry.device.id, entry.unit) ? "" : " · unplaced"}</option>)}
            </select></label>
            {placement && !pointInRoom(placement, plan.dimensions) && <p>Position is outside the current room. Place it again to restore affected estimates.</p>}
            <form key={JSON.stringify([selected.key, placement])} onSubmit={(event) => savePoint(event, (point) => move(selected.key, point))}>
              <PointInputs point={placement ?? startPoint} dimensions={plan.dimensions} label="Equipment" />
              <div className="wm-room-plan-controls">
                <button type="submit" className="wm-ui-button wm-ui-button-secondary">Set position</button>
                <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={(event) => {
                  const form = event.currentTarget.form;
                  if (!form) return;
                  const z = numberAt(new FormData(form), "z");
                  if (Number.isFinite(z) && z >= 0 && z <= plan.dimensions.height) arm({ kind: "equipment", z, key: selected.key });
                }}>Place on drawing</button>
              </div>
            </form>
          </> : <p>Add equipment in Cable connections to place it here.</p>}
        </section>

        <section className="wm-room-plan-panel" data-panel="route" aria-label="Cable route planning">
          <h4><Ruler size={16} aria-hidden="true" /> Cable route</h4>
          {route && path ? <>
            <label>Cable run<select value={route.id} onChange={(event) => { setRouteId(event.target.value); setAction(undefined); setMessage(""); }}>
              {topology.connections.map((connection) => <option key={connection.id} value={connection.id}>{nameForCable(connection)}</option>)}
            </select></label>
            <p>Each leg follows the room axes. For a ceiling run, place a waypoint above each endpoint, then add any bends in the tray.</p>
            {path.waypoints.length > 0 && <ol className="wm-room-plan-waypoints" aria-label="Cable waypoints">
              {path.waypoints.map((waypoint, index) => {
                const reorder = (direction: number) => {
                  const reordered = [...path.waypoints];
                  [reordered[index], reordered[index + direction]] = [reordered[index + direction], reordered[index]];
                  updateWaypoints(reordered);
                };
                return <li key={JSON.stringify([index, waypoint])}><details>
                  <summary>{index + 1}. {waypoint.label} · {metres(waypoint.z)} high</summary>
                  <form onSubmit={(event) => savePoint(event, (point, data) => {
                    if (pointInRoom(point, plan.dimensions)) updateWaypoints(path.waypoints.map((entry, i) => i === index ? { ...point, label: String(data.get("label") ?? "") } : entry));
                  })}>
                    <label>Waypoint name<input name="label" defaultValue={waypoint.label} maxLength={80} /></label>
                    <PointInputs point={waypoint} dimensions={plan.dimensions} label={`Waypoint ${index + 1}`} />
                    <div className="wm-room-plan-controls">
                      <button type="submit" className="wm-ui-button wm-ui-button-secondary">Update waypoint</button>
                      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={index === 0} onClick={() => reorder(-1)}>Move earlier</button>
                      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={index === path.waypoints.length - 1} onClick={() => reorder(1)}>Move later</button>
                      <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => updateWaypoints(path.waypoints.filter((_, i) => i !== index))}>Remove</button>
                    </div>
                  </form>
                </details></li>;
              })}
            </ol>}
            {canAddWaypoint ? <form key={route.id} onSubmit={(event) => savePoint(event, (point, data) => addWaypoint(point, String(data.get("label") ?? "")))}>
              <label>New waypoint name<input name="label" placeholder="e.g. Ceiling tray…" maxLength={80} /></label>
              <PointInputs point={startPoint} dimensions={plan.dimensions} label="New waypoint" />
              <div className="wm-room-plan-controls">
                <button type="submit" className="wm-ui-button wm-ui-button-secondary">Add waypoint</button>
                <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={(event) => {
                  const form = event.currentTarget.form;
                  if (!form) return;
                  const data = new FormData(form);
                  const z = numberAt(data, "z");
                  if (Number.isFinite(z) && z >= 0 && z <= plan.dimensions.height) arm({ kind: "waypoint", key: route.id, z, label: String(data.get("label") ?? "") });
                }}>Add waypoint on drawing</button>
              </div>
            </form> : <p>This run has reached the waypoint limit.</p>}
            <form key={`${route.id}:${path.slackMetres}`} className="wm-room-plan-controls" onSubmit={(event) => {
              event.preventDefault();
              const slackMetres = numberAt(new FormData(event.currentTarget), "slack");
              if (Number.isFinite(slackMetres) && slackMetres >= 0 && slackMetres <= ROOM_PLAN_MAX_METRES) {
                onChange(updateRoomCablePath(topology, route, { slackMetres }));
              }
            }}>
              <label>Slack (m)<input type="number" name="slack" min={0} max={ROOM_PLAN_MAX_METRES} step="any" defaultValue={path.slackMetres} required /></label>
              <button type="submit" className="wm-ui-button wm-ui-button-secondary">Set slack</button>
            </form>
            <div className="wm-room-plan-estimate">
              {estimate ? <p><strong>{metres(estimate.totalMetres)} estimated</strong> · {metres(estimate.runMetres)} routed + {metres(estimate.slackMetres)} slack</p>
                : <p>{roomPathPoints(plan, route) ? "Add a route or slack to estimate a cable length." : "Place both cable endpoints inside the room and check any waypoints."}</p>}
              {route.lengthMode === "confirmed" ? <p>{route.lengthMetres !== undefined
                ? `Schedule keeps the measured ${metres(route.lengthMetres)}.`
                : "Review the missing surveyed length in Cable connections."}</p> : <button type="button"
                className="wm-ui-button wm-ui-button-primary" disabled={!estimate || path.appliedMetres === estimate.totalMetres}
                onClick={() => {
                  onChange(applyRoomCableEstimate(topology, route));
                  setMessage("Estimated length added to the cable schedule. Confirm the route on site.");
                }}>{estimate && path.appliedMetres === estimate.totalMetres ? "Estimate in cable schedule" : "Use estimate in cable schedule"}</button>}
            </div>
          </> : <p>Connect two devices in Cable connections to plan a run.</p>}
        </section>
      </div>
    </>}
  </section>;
}
