import { useState } from "react";
import { projectDeviceLocationId, type ProjectDevice, type ProjectTopology } from "../../lib/projectTopology";

type Props = { topology: ProjectTopology; onChange: (next: ProjectTopology) => void };

function unitName(device: ProjectDevice, unit: number) {
  return device.quantity > 1 ? `${device.name} ${unit}` : device.name;
}

function UnitNumber({ label, device, value, onChange }: {
  label: string; device: ProjectDevice; value: number; onChange: (unit: number) => void;
}) {
  return <label>{label}<input type="number" min={1} max={device.quantity} step={1} value={value}
    onChange={event => {
      const unit = event.target.valueAsNumber;
      if (Number.isInteger(unit) && unit >= 1 && unit <= device.quantity) onChange(unit);
    }} /></label>;
}

function DeviceConnections({ device, topology, onChange }: Props & { device: ProjectDevice }) {
  const [selectedUnit, setSelectedUnit] = useState(1);
  const [peerId, setPeerId] = useState("");
  const [peerUnit, setPeerUnit] = useState(1);
  const [direction, setDirection] = useState(device.signalRole === "destination" ? "in" : "out");
  const [locationName, setLocationName] = useState("");
  const unit = Math.min(selectedUnit, device.quantity);
  const name = unitName(device, unit);
  const locations = topology.locations.filter(location => location.type !== "unknown");
  const location = locations.find(row => row.id === projectDeviceLocationId(device, unit));
  const recordedLocation = device.unitLocationIds?.[unit] || (!device.generatedByDiscovery || device.status === "confirmed");
  const peers = topology.devices.filter(row => row.id !== device.id);
  const peer = peers.find(row => row.id === peerId);
  const selectedPeerUnit = Math.min(peerUnit, peer?.quantity ?? 1);
  const connections = topology.connections.filter(route =>
    (route.fromDeviceId === device.id && (route.fromUnit ?? 1) === unit)
    || (route.toDeviceId === device.id && (route.toUnit ?? 1) === unit));
  const update = (patch: Partial<ProjectTopology>) => onChange({
    ...topology, ...patch, updatedAt: new Date().toISOString(),
  });

  const setLocation = (id: string, nextLocations = topology.locations) => {
    update({
      locations: nextLocations,
      devices: topology.devices.map(row => row.id === device.id
        ? { ...row, locationId: row.quantity === 1 ? id : row.locationId, unitLocationIds: { ...row.unitLocationIds, [unit]: id } }
        : row),
      connections: topology.connections.map(route => location?.id !== id && connections.includes(route)
        ? { ...route, scope: undefined }
        : route),
    });
  };

  const peerPath = direction === "out"
    ? { fromDeviceId: device.id, fromUnit: unit, toDeviceId: peerId, toUnit: selectedPeerUnit }
    : { fromDeviceId: peerId, fromUnit: selectedPeerUnit, toDeviceId: device.id, toUnit: unit };
  const matchingRoutes = connections.filter(route =>
    route.fromDeviceId === peerPath.fromDeviceId && (route.fromUnit ?? 1) === peerPath.fromUnit
    && route.toDeviceId === peerPath.toDeviceId && (route.toUnit ?? 1) === peerPath.toUnit);
  const isRecorded = (route: ProjectTopology["connections"][number]) =>
    route.generatedByDiscovery === false || route.status === "confirmed" || !topology.generatedFromDiscovery;
  const hasRecordedLink = matchingRoutes.some(isRecorded);

  function addConnection() {
    if (!peer || hasRecordedLink) return;
    const proposed = matchingRoutes[0];
    update({ connections: proposed
      ? topology.connections.map(route => route.id === proposed.id ? { ...route, generatedByDiscovery: false } : route)
      : [...topology.connections, {
        ...peerPath, id: crypto.randomUUID(), generatedByDiscovery: false, transport: "unknown",
        services: [], lengthMode: "unknown", status: "unknown",
      }],
    });
    setPeerId("");
  }

  return <article className="wm-expert-question">
    <h4>{device.name}{device.quantity > 1 ? ` (${device.quantity})` : ""}</h4>
    <div className="wm-room-wizard-fields">
      {device.quantity > 1 && <UnitNumber label={`Unit of ${device.name}`} device={device} value={unit} onChange={setSelectedUnit} />}
      <label>Location<select aria-label={`Location for ${name}`} value={recordedLocation ? location?.id ?? "" : ""}
        onChange={event => {
          const id = event.target.value;
          if (id) setLocation(id);
          else {
            const unknown = topology.locations.find(row => row.type === "unknown");
            const position = unknown ?? { id: crypto.randomUUID(), name: "Location to confirm", type: "unknown" as const };
            setLocation(position.id, unknown ? topology.locations : [...topology.locations, position]);
          }
        }}>
        <option value="">To confirm</option>
        {locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>
    </div>
    {!recordedLocation && location && <p>Suggested location: {location.name}</p>}
    <details>
      <summary>Add a named location</summary>
      <div className="wm-room-wizard-fields">
        <label>Location name<input value={locationName} onChange={event => setLocationName(event.target.value)} /></label>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={!locationName.trim()} onClick={() => {
          const existing = locations.find(row => row.name.toLowerCase() === locationName.trim().toLowerCase());
          const position = existing ?? { id: crypto.randomUUID(), name: locationName.trim(), type: "custom" as const };
          setLocation(position.id, existing ? topology.locations : [...topology.locations, position]);
          setLocationName("");
        }}>Use this location</button>
      </div>
    </details>
    {connections.length > 0 ? <ul>
      {connections.map(route => {
        const outgoing = route.fromDeviceId === device.id;
        const other = peers.find(row => row.id === (outgoing ? route.toDeviceId : route.fromDeviceId));
        const otherUnit = (outgoing ? route.toUnit : route.fromUnit) ?? 1;
        return <li key={route.id}>
          {outgoing ? "Feeds " : "Receives from "}{other ? unitName(other, otherUnit) : "equipment to confirm"}
          {route.transport !== "unknown" && ` · ${route.transport}`}{!isRecorded(route) && " · suggested"}
        </li>;
      })}
    </ul> : <p>No connection recorded.</p>}
    {peers.length > 0 && <details>
      <summary>Record a connection</summary>
      <div className="wm-room-wizard-fields">
        <label>Signal direction<select aria-label={`Signal direction for ${name}`} value={direction} onChange={event => setDirection(event.target.value)}>
          <option value="out">Feeds</option><option value="in">Receives from</option>
        </select></label>
        <label>Connected to<select aria-label={`Connected to ${name}`} value={peerId} onChange={event => {
          setPeerId(event.target.value);
          setPeerUnit(1);
        }}>
          <option value="">Select equipment</option>
          {peers.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        {peer && peer.quantity > 1 && <UnitNumber label={`Unit of ${peer.name}`} device={peer} value={selectedPeerUnit} onChange={setPeerUnit} />}
        <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={!peer || hasRecordedLink}
          onClick={addConnection}>{hasRecordedLink ? "Connection already recorded" : "Record connection"}</button>
      </div>
    </details>}
  </article>;
}

const isSourceOrPeripheral = (device: ProjectDevice) =>
  device.signalRole === "source" || /source|camera|peripheral|microphone|usb-host/.test(device.category);

export function DiscoveryDeviceConnections(props: Props) {
  const devices = props.topology.devices;
  const sources = devices.filter(isSourceOrPeripheral);
  const otherEquipment = devices.filter(device => !isSourceOrPeripheral(device));
  const rows = (items: ProjectDevice[]) => items.map(device => <DeviceConnections key={device.id} {...props} device={device} />);
  return <>
    {sources.length ? rows(sources) : <p>No sources, peripherals or cameras have been captured in Discovery yet.</p>}
    {otherEquipment.length > 0 && <details open={!sources.length}>
      <summary>Displays and other room equipment</summary>
      {rows(otherEquipment)}
    </details>}
  </>;
}
