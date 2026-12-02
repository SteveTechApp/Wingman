import { PROJECT_TRANSPORT_OPTIONS, projectDeviceLocationId, suggestProjectRouteTransport, type ProjectTopology } from "../../lib/projectTopology";
import { changeRouteLength, placeRoomDeviceUnit } from "./roomPhysicalLayout";
import { RoomCableBoard } from "./RoomCableBoard";
import { DiscoveryRackSurvey } from "./DiscoveryRackSurvey";
import { discoverySurveyDimensions } from "../../lib/discoverySurveyDimensions";
import type { DiscoveryAnswers } from "./discoveryTypes";

export function RoomCablePlanning({ topology, onChange, answers }: { topology: ProjectTopology; onChange: (value: ProjectTopology) => void; answers?: DiscoveryAnswers }) {
  const devicesById = new Map(topology.devices.map(device => [device.id, device]));
  const locationsById = new Map(topology.locations.map(location => [location.id, location.name]));
  const transportLabels = new Map(PROJECT_TRANSPORT_OPTIONS.map(option => [option.value, option.label]));

  return <section aria-label="Physical layout and cable planning">
    <RoomCableBoard topology={topology} onChange={onChange} surveyDimensions={discoverySurveyDimensions(answers)} />
    <h3>Place each input and fixed device</h3>
    <p>Choose the position of each table input, wall plate, rack device, screen, camera and other endpoint. Add any missing positions or devices below.</p>
    <div className="wm-room-wizard-fields">
      {topology.devices.flatMap(device => Array.from({ length: device.quantity }, (_, index) => {
        const unit = index + 1;
        const label = device.quantity > 1 ? `${device.name} · unit ${unit}` : device.name;
        return <label key={`${device.id}:${unit}`}>{label}
          <select aria-label={`Position for ${label}`} value={device.unitLocationIds?.[unit] ?? ""}
            onChange={event => onChange(placeRoomDeviceUnit(topology, device.id, unit, event.target.value))}>
            <option value="" disabled>Confirm position · {locationsById.get(projectDeviceLocationId(device, unit)) ?? "to be placed"}</option>
            {topology.locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>;
      }))}
    </div>
    <DiscoveryRackSurvey topology={topology} onChange={onChange} />
    <h3>Estimate the installed cable runs</h3>
    <p>Follow the route through floor boxes, walls, ceilings and racks. Include vertical runs and service slack. Mark measured lengths when the route has been surveyed.</p>
    {topology.connections.length === 0 && <p>Add a connection between two placed devices to estimate its cable.</p>}
    {topology.connections.map(route => {
      const from = devicesById.get(route.fromDeviceId);
      const to = devicesById.get(route.toDeviceId);
      const endpointName = (device: typeof from, unit = 1) =>
        `${device?.name ?? "Equipment"}${(device?.quantity ?? 1) > 1 ? ` · unit ${unit}` : ""} (${locationsById.get(projectDeviceLocationId(device, unit)) ?? "position to confirm"})`;
      const locationsConfirmed = Boolean(from?.unitLocationIds?.[route.fromUnit ?? 1] && to?.unitLocationIds?.[route.toUnit ?? 1]);
      const suggestion = locationsConfirmed ? suggestProjectRouteTransport(route) : "unknown";
      const update = (patch: Partial<typeof route>) => onChange({
        ...topology, updatedAt: new Date().toISOString(),
        connections: topology.connections.map(item => item.id === route.id ? { ...item, ...patch, generatedByDiscovery: false } : item),
      });
      return <fieldset key={route.id}>
        <legend>{endpointName(from, route.fromUnit)} → {endpointName(to, route.toUnit)}</legend>
        <div className="wm-room-wizard-fields">
          <label>Installed route (m)<input type="number" min="0" step="0.1"
            value={route.lengthMetres ?? ""} onChange={event => update(changeRouteLength(route, event.target.value))} /></label>
          <label>Length status<select value={route.lengthMode} onChange={event => {
            const lengthMode = event.target.value as typeof route.lengthMode;
            update({ lengthMode, lengthMetres: lengthMode === "unknown" ? undefined : route.lengthMetres });
          }}>
            <option value="unknown">To survey</option>
            <option value="estimated">Estimated</option>
            <option value="confirmed" disabled={route.lengthMetres === undefined}>Measured / confirmed</option>
          </select></label>
          <label>Route basis<input value={route.estimateReason ?? ""} onChange={event => update({ estimateReason: event.target.value })}
            placeholder="e.g. via floor box and ceiling tray" /></label>
          <label>Planned transport<select value={route.transport} onChange={event => update({ transport: event.target.value as typeof route.transport, status: "assumed", scope: undefined })}>
            {PROJECT_TRANSPORT_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select></label>
        </div>
        {!locationsConfirmed && <p>Confirm both device positions to get a cable planning suggestion.</p>}
        {locationsConfirmed && suggestion === "unknown" && <p>Record the cable length and check the services on this connection. Combined video and USB may need separately verified paths.</p>}
        {suggestion !== "unknown" && <p>Planning option: {transportLabels.get(suggestion)}. Verify the endpoint ports, signal format and rated reach. {route.transport !== suggestion &&
          <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => update({ transport: suggestion, status: "assumed", scope: undefined })}>Use planning option</button>}</p>}
      </fieldset>;
    })}
  </section>;
}
