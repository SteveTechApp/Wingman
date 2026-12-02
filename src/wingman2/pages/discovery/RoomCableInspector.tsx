import {
  PROJECT_CONNECTION_SERVICE_OPTIONS, PROJECT_TRANSPORT_OPTIONS,
  type ProjectConnection, type ProjectDevice, type ProjectTransport,
} from "../../lib/projectTopology";

export function RoomCableInspector({ route, from, to, onChange, onRemove }: {
  route: ProjectConnection;
  from?: ProjectDevice;
  to?: ProjectDevice;
  onChange: (patch: Partial<ProjectConnection>) => void;
  onRemove: () => void;
}) {
  return <fieldset className="wm-cable-inspector">
    <legend>{from?.name ?? "Source"} → {to?.name ?? "Destination"}</legend>
    <div className="wm-room-wizard-fields">
      <label>Cable type<select value={route.transport} onChange={(event) => {
        const transport = event.target.value as ProjectTransport;
        onChange({ transport, scope: undefined, status: transport === "unknown" ? "unknown" : "assumed" });
      }}>
        {PROJECT_TRANSPORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Length (m)<input type="number" min="0" step="any" value={route.lengthMetres ?? ""} onChange={(event) => {
        const value = event.target.value;
        const metres = Number(value);
        if (value === "") onChange({ lengthMetres: undefined, lengthMode: "unknown", status: "unknown" });
        else if (Number.isFinite(metres) && metres >= 0 && metres !== route.lengthMetres) onChange({
          lengthMetres: metres, lengthMode: "estimated", status: "assumed",
          estimateReason: route.generatedByDiscovery ? undefined : route.estimateReason,
        });
      }} /></label>
      <label>Length basis<select value={route.lengthMode} onChange={(event) => {
        const lengthMode = event.target.value as ProjectConnection["lengthMode"];
        onChange({ lengthMode, lengthMetres: lengthMode === "unknown" ? undefined : route.lengthMetres });
      }}>
        <option value="unknown">To survey</option>
        <option value="estimated" disabled={route.lengthMetres === undefined}>Estimated</option>
        <option value="confirmed" disabled={route.lengthMetres === undefined}>Measured / confirmed</option>
      </select></label>
      <label>Route notes<input value={route.estimateReason ?? ""} placeholder="e.g. via the floor box"
        onChange={(event) => onChange({ estimateReason: event.target.value || undefined })} /></label>
      {([
        { device: from, direction: "output", unitKey: "fromUnit", portKey: "fromPort", side: "Source" },
        { device: to, direction: "input", unitKey: "toUnit", portKey: "toPort", side: "Receiving" },
      ] as const).map(({ device, direction, unitKey, portKey, side }) => {
        const quantity = device?.quantity ?? 1;
        return <div key={side} className="wm-cable-port-fields">
          {quantity > 1 && <label>{side} unit<select value={route[unitKey] ?? 1}
            onChange={(event) => onChange({ [unitKey]: Number(event.target.value), scope: undefined })}>
            {Array.from({ length: quantity }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
          </select></label>}
          <label>{side} {direction}<select value={route[portKey] ?? ""}
            onChange={(event) => onChange({ [portKey]: event.target.value || undefined })}>
            <option value="">Port to confirm</option>
            {device?.ports?.filter((port) => port.direction === direction).map((port) => <option key={port.id} value={port.id}>
              {port.name}{port.connector ? ` · ${port.connector}` : ""}
            </option>)}
          </select></label>
        </div>;
      })}
    </div>
    <details>
      <summary>Services carried{route.services.length ? ` · ${route.services.length}` : ""}</summary>
      <div className="wm-cable-services">
        {PROJECT_CONNECTION_SERVICE_OPTIONS.map(({ value, label }) => <label key={value}>
          <input type="checkbox" checked={route.services.includes(value)} onChange={(event) => onChange({
            services: event.target.checked ? [...route.services, value] : route.services.filter((service) => service !== value),
            scope: undefined,
          })} />{label}
        </label>)}
      </div>
    </details>
    <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={onRemove}>Remove cable</button>
  </fieldset>;
}
