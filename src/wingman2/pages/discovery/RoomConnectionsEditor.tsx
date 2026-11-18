import { useState, type ChangeEvent } from "react";
import {
  PROJECT_CONNECTION_SERVICE_OPTIONS,
  PROJECT_TRANSPORT_OPTIONS,
  type ProjectConnection,
  type ProjectConnectionService,
  type ProjectDevice,
  type ProjectTopology,
  type ProjectTransport,
} from "../../lib/projectTopology";

function updateConnection(topology: ProjectTopology, id: string, patch: Partial<ProjectConnection>): ProjectTopology {
  return {
    ...topology,
    updatedAt: new Date().toISOString(),
    connections: topology.connections.map((connection) => connection.id === id ? { ...connection, ...patch } : connection),
  };
}

function availablePorts(device: ProjectDevice | undefined, direction: "input" | "output") {
  return device?.ports?.filter((port) => port.direction === direction) ?? [];
}

export function RoomConnectionsEditor({ topology, onChange }: { topology: ProjectTopology; onChange: (value: ProjectTopology) => void }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const options = topology.devices.map((device) => <option key={device.id} value={device.id}>{device.name}</option>);
  const fromDevice = topology.devices.find((device) => device.id === from);
  const toDevice = topology.devices.find((device) => device.id === to);
  const validPair = from !== to && Boolean(fromDevice && toDevice);
  const servicesFor = (connection: ProjectConnection) => (event: ChangeEvent<HTMLSelectElement>) => {
    const services = Array.from(event.target.selectedOptions, (option) => option.value as ProjectConnectionService);
    onChange(updateConnection(topology, connection.id, { services }));
  };

  return <section aria-label="Room signal connections">
    <h3>Map the signal paths</h3>
    <p>Connect each source through any required processing or transport devices to its destinations. Choose declared ports when known; leave them open to confirm if the interface is not yet settled.</p>
    <div className="wm-room-wizard-fields">
      <label>From device<select value={from} onChange={(event) => setFrom(event.target.value)}><option value="">Select equipment</option>{options}</select></label>
      <label>To device<select value={to} onChange={(event) => setTo(event.target.value)}><option value="">Select equipment</option>{options}</select></label>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={!validPair} onClick={() => {
        onChange({
          ...topology,
          updatedAt: new Date().toISOString(),
          connections: [...topology.connections, {
            id: crypto.randomUUID(), fromDeviceId: from, toDeviceId: to,
            services: [], transport: "unknown", lengthMode: "unknown", status: "unknown",
          }],
        });
      }}>Add connection</button>
    </div>
    {topology.connections.map((connection) => {
      const source = topology.devices.find((device) => device.id === connection.fromDeviceId);
      const destination = topology.devices.find((device) => device.id === connection.toDeviceId);
      const sourcePorts = availablePorts(source, "output");
      const destinationPorts = availablePorts(destination, "input");
      return <fieldset key={connection.id}>
        <legend>{source?.name || "Source"} → {destination?.name || "Destination"}</legend>
        <div className="wm-room-wizard-fields">
          <label>Source output<select aria-label={`Source output ${connection.id}`} value={connection.fromPort ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, { fromPort: event.target.value || undefined }))}>
            <option value="">Not selected / to confirm</option>{sourcePorts.map((port) => <option key={port.id} value={port.id}>{port.name}{port.connector ? ` · ${port.connector}` : ""}</option>)}
          </select></label>
          <label>Receiving input<select aria-label={`Receiving input ${connection.id}`} value={connection.toPort ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, { toPort: event.target.value || undefined }))}>
            <option value="">Not selected / to confirm</option>{destinationPorts.map((port) => <option key={port.id} value={port.id}>{port.name}{port.connector ? ` · ${port.connector}` : ""}</option>)}
          </select></label>
          <label>Signal services<select multiple value={connection.services} onChange={servicesFor(connection)}>{PROJECT_CONNECTION_SERVICE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          <label>Transport<select value={connection.transport} onChange={(event) => onChange(updateConnection(topology, connection.id, { transport: event.target.value as ProjectTransport }))}>{PROJECT_TRANSPORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          <label>Route status<select value={connection.status} onChange={(event) => onChange(updateConnection(topology, connection.id, { status: event.target.value as ProjectConnection["status"] }))}><option value="unknown">To confirm</option><option value="assumed">Assumed</option><option value="confirmed">Confirmed</option></select></label>
          <label>Route length status<select aria-label={`Route length status ${connection.id}`} value={connection.lengthMode} onChange={(event) => onChange(updateConnection(topology, connection.id, { lengthMode: event.target.value as ProjectTopology["connections"][number]["lengthMode"] }))}>
            <option value="unknown">Not known yet</option><option value="estimated">Estimated</option><option value="confirmed">Measured / confirmed</option>
          </select></label>
          <label>Route length (m)<input aria-label={`Route length metres ${connection.id}`} type="number" min="0" step="0.1" value={connection.lengthMetres ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, { lengthMetres: event.target.value === "" ? undefined : Math.max(0, Number(event.target.value)) }))} /></label>
          <label>Length basis<input aria-label={`Route length basis ${connection.id}`} value={connection.estimateReason ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, { estimateReason: event.target.value || undefined }))} placeholder="e.g. measured along the agreed cable route" /></label>
          <label className="wm-room-wizard-field-wide">Route notes<textarea value={connection.notes ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, { notes: event.target.value || undefined }))} placeholder="Intermediary equipment, route constraints, format or follow-up to confirm" /></label>
        </div>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => onChange({ ...topology, updatedAt: new Date().toISOString(), connections: topology.connections.filter((row) => row.id !== connection.id) })}>Remove route segment</button>
      </fieldset>;
    })}
  </section>;
}
