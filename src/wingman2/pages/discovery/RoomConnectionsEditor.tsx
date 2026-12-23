import { AV_COPPER_CATEGORIES, AV_VIDEO_TIMINGS, avCopperCategory, avVideoTiming } from "../../lib/avCableLimits";
import { projectRouteCableCheck } from "../../lib/projectRouteCableCheck";
import { isSignalRequirementEndpoint } from "../../lib/projectTopologyReview";
import { useState, type ChangeEvent } from "react";
import { RoomCableBoard } from "./RoomCableBoard";
import {
  PROJECT_CONNECTION_SERVICE_OPTIONS,
  PROJECT_TRANSPORT_OPTIONS,
  type ProjectConnection,
  type ProjectConnectionService,
  type ProjectDevice,
  type ProjectOperatingMode,
  type ProjectPartitionState,
  type ProjectSignalExclusion,
  type ProjectSignalRequirement,
  type ProjectTopology,
  type ProjectTransport,
} from "../../lib/projectTopology";

import { changeRouteLength } from "./roomPhysicalLayout";

function selectUnits(device: ProjectDevice | undefined, value: number, onChange: (next: number) => void, label: string) {
  const maximum = Math.max(1, device?.quantity ?? 1);
  return <label>{label}<input type="number" min="1" max={maximum} step="1" value={value}
    onChange={(event) => {
      const entered = Number(event.target.value);
      if (Number.isInteger(entered) && entered >= 1 && entered <= maximum) onChange(entered);
    }} /></label>;
}

function serviceSelect(label: string, services: ProjectConnectionService[], onChange: (services: ProjectConnectionService[]) => void) {
  const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
    onChange(Array.from(event.target.selectedOptions, (option) => option.value as ProjectConnectionService));
  };
  return <label>{label}<select multiple aria-label={label} value={services} onChange={handleChange}>
    {PROJECT_CONNECTION_SERVICE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>;
}

function updateConnection(topology: ProjectTopology, id: string, patch: Partial<ProjectConnection>): ProjectTopology {
  return {
    ...topology,
    updatedAt: new Date().toISOString(),
    connections: topology.connections.map((row) => row.id === id ? { ...row, ...patch } : row),
  };
}

function updateRequirement(topology: ProjectTopology, id: string, patch: Partial<ProjectSignalRequirement>): ProjectTopology {
  return {
    ...topology,
    updatedAt: new Date().toISOString(),
    signalRequirements: (topology.signalRequirements ?? []).map((row) => row.id === id ? { ...row, ...patch } : row),
  };
}

function portOptions(device: ProjectDevice | undefined, direction: "input" | "output") {
  return (device?.ports ?? []).filter((port) => port.direction === direction);
}

function operatingModeSelect(label: string, selected: string[] | undefined, modes: ProjectOperatingMode[], onChange: (value: string[]) => void, emptyMeansAll = true) {
  if (!modes.length) return null;
  const allIds = modes.map(mode => mode.id);
  const activeIds = emptyMeansAll && !selected?.length ? allIds : (selected ?? []);
  return <fieldset className="wm-room-wizard-field-wide"><legend>{label}</legend>
    {modes.map((mode) => <label key={mode.id}><input type="checkbox" checked={activeIds.includes(mode.id)}
      disabled={emptyMeansAll && activeIds.length === 1 && activeIds.includes(mode.id)}
      onChange={(event) => {
        const next = event.target.checked ? [...activeIds, mode.id] : activeIds.filter(id => id !== mode.id);
        onChange(emptyMeansAll && next.length === modes.length ? [] : next);
      }} />{mode.name}</label>)}
  </fieldset>;
}

export function RoomConnectionsEditor({ topology, onChange, showBoard = true }: { topology: ProjectTopology; onChange: (value: ProjectTopology) => void; showBoard?: boolean }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [fromUnit, setFromUnit] = useState(1);
  const [toUnit, setToUnit] = useState(1);
  const [requiredFrom, setRequiredFrom] = useState("");
  const [requiredTo, setRequiredTo] = useState("");
  const [requiredFromUnit, setRequiredFromUnit] = useState(1);
  const [requiredToUnit, setRequiredToUnit] = useState(1);
  const [requiredServices, setRequiredServices] = useState<ProjectConnectionService[]>([]);
  const [requiredModeIds, setRequiredModeIds] = useState<string[]>([]);
  const [modeName, setModeName] = useState("");
  const [exclusionFrom, setExclusionFrom] = useState("");
  const [exclusionFromUnit, setExclusionFromUnit] = useState(1);
  const [exclusionTo, setExclusionTo] = useState("");
  const [exclusionToUnit, setExclusionToUnit] = useState(1);
  const [exclusionServices, setExclusionServices] = useState<ProjectConnectionService[]>([]);
  const [exclusionModes, setExclusionModes] = useState<string[]>([]);
  const devices = topology.devices;
  const routeFromDevice = devices.find((device) => device.id === from);
  const routeToDevice = devices.find((device) => device.id === to);
  const requirementFromDevice = devices.find((device) => device.id === requiredFrom);
  const requirementToDevice = devices.find((device) => device.id === requiredTo);
  const exclusionFromDevice = devices.find((device) => device.id === exclusionFrom);
  const exclusionToDevice = devices.find((device) => device.id === exclusionTo);
  const validRoute = from !== to && Boolean(routeFromDevice && routeToDevice);
  const validRequirement = requiredFrom !== requiredTo
    && isSignalRequirementEndpoint(requirementFromDevice, "output", requiredServices)
    && isSignalRequirementEndpoint(requirementToDevice, "input", requiredServices)
    && requiredServices.length > 0;
  const deviceOptions = devices.map((device) => <option key={device.id} value={device.id}>{device.name}</option>);
  const sourceDevices = devices.filter((device) => isSignalRequirementEndpoint(device, "output"));
  const destinationDevices = devices.filter((device) => isSignalRequirementEndpoint(device, "input"));
  const sourceOptions = sourceDevices.map((device) => <option key={device.id} value={device.id}>{device.name}</option>);
  const destinationOptions = destinationDevices.map((device) => <option key={device.id} value={device.id}>{device.name}</option>);
  const currentRoleOption = (selectedId: string, device: ProjectDevice | undefined, eligibleIds: Set<string>, role: string) =>
    selectedId && !eligibleIds.has(selectedId)
      ? <option key={`unresolved-${selectedId}`} value={selectedId}>{device?.name ?? `Missing device (${selectedId})`} · resolve {role} role</option>
      : null;
  const sourceIds = new Set(sourceDevices.map((device) => device.id));
  const destinationIds = new Set(destinationDevices.map((device) => device.id));
  const operatingModes = topology.operatingModes ?? [];

  const addOperatingMode = () => {
    const name = modeName.trim();
    if (!name) return;
    const id = `mode-${crypto.randomUUID()}`;
    onChange({ ...topology, updatedAt: new Date().toISOString(), operatingModes: [...operatingModes, { id, name, partitionState: "unknown" }] });
    setModeName("");
  };
  const updateOperatingMode = (id: string, patch: Partial<ProjectOperatingMode>) => onChange({
    ...topology,
    updatedAt: new Date().toISOString(),
    operatingModes: operatingModes.map((mode) => mode.id === id ? { ...mode, ...patch } : mode),
  });
  const removeOperatingMode = (id: string) => {
    const remainingIds = operatingModes.filter((mode) => mode.id !== id).map((mode) => mode.id);
    const retainOnRemainingModes = (ids: string[] | undefined) => {
      if (!ids?.length || !ids.includes(id)) return ids;
      const retained = ids.filter((modeId) => modeId !== id);
      return retained.length ? retained : remainingIds;
    };
    const signalExclusions = (topology.signalExclusions ?? []).flatMap((exclusion) => {
      if (!exclusion.operatingModeIds.includes(id)) return [exclusion];
      const retained = exclusion.operatingModeIds.filter((modeId) => modeId !== id);
      return retained.length ? [{ ...exclusion, operatingModeIds: retained }] : [];
    });
    onChange({
      ...topology,
      updatedAt: new Date().toISOString(),
      operatingModes: operatingModes.filter((mode) => mode.id !== id),
      connections: topology.connections.map((connection) => ({ ...connection, operatingModeIds: retainOnRemainingModes(connection.operatingModeIds) })),
      signalRequirements: (topology.signalRequirements ?? []).map((requirement) => ({ ...requirement, operatingModeIds: retainOnRemainingModes(requirement.operatingModeIds) })),
      signalExclusions,
    });
  };
  const addExclusion = () => {
    if (!exclusionFrom || !exclusionTo || exclusionFrom === exclusionTo || !exclusionServices.length || !exclusionModes.length) return;
    const exclusion: ProjectSignalExclusion = {
      id: crypto.randomUUID(), fromDeviceId: exclusionFrom, fromUnit: exclusionFromUnit, toDeviceId: exclusionTo, toUnit: exclusionToUnit,
      services: exclusionServices, operatingModeIds: exclusionModes,
    };
    onChange({ ...topology, updatedAt: new Date().toISOString(), signalExclusions: [...(topology.signalExclusions ?? []), exclusion] });
    setExclusionFrom(""); setExclusionFromUnit(1); setExclusionTo(""); setExclusionToUnit(1); setExclusionServices([]); setExclusionModes([]);
  };

  return <section aria-label="Room signal connections">
    {showBoard && <RoomCableBoard topology={topology} onChange={onChange} />}
    <h3>Room operating modes</h3>
    <p>Record every operating mode of a divisible room: each separate partition with the partition closed, and each combined room with the partition open. For a 3-way divisible room add each room on its own, each two-room combination and the full combined room. Required paths and routes can be scoped to a mode, and isolation rules check that protected zones cannot receive prohibited signals while partitions are closed.</p>
    <div className="wm-room-wizard-fields"><label>Operating mode name<input aria-label="New operating mode name" value={modeName} onChange={(event) => setModeName(event.target.value)} placeholder="e.g. Left room (partition closed)" /></label>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={!modeName.trim()} onClick={addOperatingMode}>Add operating mode</button></div>
    {operatingModes.map((mode) => <fieldset key={mode.id}><legend>{mode.name}</legend><div className="wm-room-wizard-fields">
      <label>Mode name<input aria-label={`Operating mode name ${mode.id}`} value={mode.name} onChange={(event) => updateOperatingMode(mode.id, { name: event.target.value })} /></label>
      <label>Partition state<select aria-label={`Partition state ${mode.id}`} value={mode.partitionState} onChange={(event) => updateOperatingMode(mode.id, { partitionState: event.target.value as ProjectPartitionState })}><option value="unknown">To confirm</option><option value="open">Open</option><option value="closed">Closed</option><option value="not-applicable">Not applicable</option></select></label>
      <label className="wm-room-wizard-field-wide">Mode notes<textarea aria-label={`Operating mode notes ${mode.id}`} value={mode.notes ?? ""} onChange={(event) => updateOperatingMode(mode.id, { notes: event.target.value || undefined })} /></label>
    </div><button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => removeOperatingMode(mode.id)}>Remove operating mode</button></fieldset>)}

    <h3>Define required source-to-destination paths</h3>
    <p>List the source, destination and services this room must connect. Add one pairing for each intended path; Wingman will check those exact requirements through the route segments below.</p>
    {(!sourceDevices.length || !destinationDevices.length) && <p role="status">Classify equipment as a source or destination in the room inventory above before adding required paths.</p>}
    <div className="wm-room-wizard-fields">
      <label>Required source<select aria-label="Required source" value={requiredFrom} onChange={(event) => {
        const next = event.target.value;
        setRequiredFrom(next);
        const selected = devices.find((device) => device.id === next);
        if (selected) setRequiredFromUnit(Math.min(requiredFromUnit, selected.quantity));
      }}><option value="">Select a classified source</option>{currentRoleOption(requiredFrom, requirementFromDevice, sourceIds, "source")}{sourceOptions}</select></label>
      {selectUnits(requirementFromDevice, requiredFromUnit, setRequiredFromUnit, "Required source unit")}
      <label>Required destination<select aria-label="Required destination" value={requiredTo} onChange={(event) => {
        const next = event.target.value;
        setRequiredTo(next);
        const selected = devices.find((device) => device.id === next);
        if (selected) setRequiredToUnit(Math.min(requiredToUnit, selected.quantity));
      }}><option value="">Select a classified destination</option>{currentRoleOption(requiredTo, requirementToDevice, destinationIds, "destination")}{destinationOptions}</select></label>
      {selectUnits(requirementToDevice, requiredToUnit, setRequiredToUnit, "Required destination unit")}
      {serviceSelect("Required services", requiredServices, setRequiredServices)}
      {operatingModeSelect("Required in", requiredModeIds, operatingModes, setRequiredModeIds)}
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={!validRequirement}
        onClick={() => {
          onChange({ ...topology, updatedAt: new Date().toISOString(), signalRequirements: [...(topology.signalRequirements ?? []), {
            id: crypto.randomUUID(), fromDeviceId: requiredFrom, fromUnit: requiredFromUnit, toDeviceId: requiredTo, toUnit: requiredToUnit, services: requiredServices, operatingModeIds: requiredModeIds,
          }] });
          setRequiredModeIds([]);
        }}>Add required path</button>
    </div>
    {(topology.signalRequirements ?? []).map((requirement) => {
      const source = devices.find((device) => device.id === requirement.fromDeviceId);
      const destination = devices.find((device) => device.id === requirement.toDeviceId);
      return <fieldset key={requirement.id}>
        <legend>{source?.name ?? "Source to resolve"}{source && source.quantity > 1 ? ` · unit ${requirement.fromUnit}` : ""} → {destination?.name ?? "Destination to resolve"}{destination && destination.quantity > 1 ? ` · unit ${requirement.toUnit}` : ""}</legend>
        <div className="wm-room-wizard-fields">
          <label>Requirement source<select aria-label={`Requirement source ${requirement.id}`} value={requirement.fromDeviceId}
            onChange={(event) => onChange(updateRequirement(topology, requirement.id, { fromDeviceId: event.target.value }))}>
            {currentRoleOption(requirement.fromDeviceId, source, sourceIds, "source")}{sourceOptions}
          </select></label>
          {selectUnits(source, requirement.fromUnit, (next) => onChange(updateRequirement(topology, requirement.id, { fromUnit: next })), `Requirement source unit ${requirement.id}`)}
          <label>Requirement destination<select aria-label={`Requirement destination ${requirement.id}`} value={requirement.toDeviceId}
            onChange={(event) => onChange(updateRequirement(topology, requirement.id, { toDeviceId: event.target.value }))}>
            {currentRoleOption(requirement.toDeviceId, destination, destinationIds, "destination")}{destinationOptions}
          </select></label>
          {selectUnits(destination, requirement.toUnit, (next) => onChange(updateRequirement(topology, requirement.id, { toUnit: next })), `Requirement destination unit ${requirement.id}`)}
          {serviceSelect(`Services for requirement ${requirement.id}`, requirement.services, (services) => onChange(updateRequirement(topology, requirement.id, { services })))}
          {operatingModeSelect(`Required in for ${requirement.id}`, requirement.operatingModeIds, operatingModes, (operatingModeIds) => onChange(updateRequirement(topology, requirement.id, { operatingModeIds })))}
        </div>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => onChange({
          ...topology,
          updatedAt: new Date().toISOString(),
          signalRequirements: (topology.signalRequirements ?? []).filter((row) => row.id !== requirement.id),
        })}>Remove required path</button>
      </fieldset>;
    })}

    <h3>Protect zone isolation</h3>
    <p>Add a source-to-destination pairing that must stay unavailable in selected states. If the route graph still connects it, Wingman will flag the design for review.</p>
    <div className="wm-room-wizard-fields">
      <label>Protected source<select aria-label="Isolation source" value={exclusionFrom} onChange={(event) => { const id = event.target.value; setExclusionFrom(id); setExclusionFromUnit(Math.min(exclusionFromUnit, devices.find((device) => device.id === id)?.quantity ?? 1)); }}><option value="">Select source</option>{sourceOptions}</select></label>
      {selectUnits(exclusionFromDevice, exclusionFromUnit, setExclusionFromUnit, "Isolation source unit")}
      <label>Protected destination<select aria-label="Isolation destination" value={exclusionTo} onChange={(event) => { const id = event.target.value; setExclusionTo(id); setExclusionToUnit(Math.min(exclusionToUnit, devices.find((device) => device.id === id)?.quantity ?? 1)); }}><option value="">Select destination</option>{destinationOptions}</select></label>
      {selectUnits(exclusionToDevice, exclusionToUnit, setExclusionToUnit, "Isolation destination unit")}
      {serviceSelect("Prohibited services", exclusionServices, setExclusionServices)}
      {operatingModeSelect("Must be isolated in", exclusionModes, operatingModes, setExclusionModes, false)}
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={!exclusionFrom || !exclusionTo || exclusionFrom === exclusionTo || !exclusionServices.length || !exclusionModes.length} onClick={addExclusion}>Add isolation rule</button>
    </div>
    {(topology.signalExclusions ?? []).map((exclusion) => <fieldset key={exclusion.id}><legend>{devices.find((device) => device.id === exclusion.fromDeviceId)?.name ?? exclusion.fromDeviceId}{(devices.find((device) => device.id === exclusion.fromDeviceId)?.quantity ?? 1) > 1 ? ` · unit ${exclusion.fromUnit}` : ""} must not reach {devices.find((device) => device.id === exclusion.toDeviceId)?.name ?? exclusion.toDeviceId}{(devices.find((device) => device.id === exclusion.toDeviceId)?.quantity ?? 1) > 1 ? ` · unit ${exclusion.toUnit}` : ""}</legend>
      <p>{exclusion.services.join(" + ")} · {(exclusion.operatingModeIds ?? []).map((id) => operatingModes.find((mode) => mode.id === id)?.name ?? id).join(", ")}</p>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => onChange({ ...topology, updatedAt: new Date().toISOString(), signalExclusions: (topology.signalExclusions ?? []).filter((row) => row.id !== exclusion.id) })}>Remove isolation rule</button>
    </fieldset>)}

    <h3>Map the route segments</h3>
    <p>Connect each required source through any processors or transport devices to its destination. Record short HDMI or USB leads separately from the longer run between transport devices. For AV over IP, include the switch between the encoder and decoder. Select a physical unit when a device quantity is greater than one. Choose declared ports when known; leave unknown details open for confirmation.</p>
    <div className="wm-room-wizard-fields">
      <label>From device<select aria-label="From device" value={from} onChange={(event) => {
        const next = event.target.value;
        setFrom(next);
        const selected = devices.find((device) => device.id === next);
        if (selected) setFromUnit(Math.min(fromUnit, selected.quantity));
      }}><option value="">Select equipment</option>{deviceOptions}</select></label>
      {selectUnits(routeFromDevice, fromUnit, setFromUnit, "From unit")}
      <label>To device<select aria-label="To device" value={to} onChange={(event) => {
        const next = event.target.value;
        setTo(next);
        const selected = devices.find((device) => device.id === next);
        if (selected) setToUnit(Math.min(toUnit, selected.quantity));
      }}><option value="">Select equipment</option>{deviceOptions}</select></label>
      {selectUnits(routeToDevice, toUnit, setToUnit, "To unit")}
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={!validRoute} onClick={() => {
        onChange({
          ...topology,
          updatedAt: new Date().toISOString(),
          connections: [...topology.connections, {
            id: crypto.randomUUID(), fromDeviceId: from, fromUnit, toDeviceId: to, toUnit,
            services: [], transport: "unknown", lengthMode: "unknown", status: "unknown",
          }],
        });
      }}>Add connection</button>
    </div>
    {topology.connections.map((connection) => {
      const source = devices.find((device) => device.id === connection.fromDeviceId);
      const destination = devices.find((device) => device.id === connection.toDeviceId);
      const sourcePorts = portOptions(source, "output");
      const destinationPorts = portOptions(destination, "input");
      const fromUnit = connection.fromUnit ?? 1;
      const toUnit = connection.toUnit ?? 1;
      const cableCheck = projectRouteCableCheck(connection, source, destination);
      const hdBaseT = connection.transport === "hdbaset-2" || connection.transport === "hdbaset-3";
      const showCableCategory = hdBaseT || ["ip-av-vlan", "shared-ip-network", "point-to-point-network", "dante-aes67"].includes(connection.transport);
      return <fieldset key={connection.id}>
        <legend>{source?.name ?? "Source"}{source && source.quantity > 1 ? ` · unit ${fromUnit}` : ""} → {destination?.name ?? "Destination"}{destination && destination.quantity > 1 ? ` · unit ${toUnit}` : ""}</legend>
        <div className="wm-room-wizard-fields">
          {selectUnits(source, fromUnit, (next) => onChange(updateConnection(topology, connection.id, { fromUnit: next, scope: undefined, ...changeRouteLength(connection, "") })), `Source unit for route ${connection.id}`)}
          {selectUnits(destination, toUnit, (next) => onChange(updateConnection(topology, connection.id, { toUnit: next, scope: undefined, ...changeRouteLength(connection, "") })), `Receiving unit for route ${connection.id}`)}
          <label>Source output<select aria-label={`Source output ${connection.id}`} value={connection.fromPort ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, { fromPort: event.target.value || undefined }))}>
            <option value="">Not selected / to confirm</option>{sourcePorts.map((port) => <option key={port.id} value={port.id}>{port.name}{port.connector ? ` · ${port.connector}` : ""}</option>)}
          </select></label>
          {source?.signalRole === "processor" && operatingModes.length > 0 && <label>Processor inputs routed to this output
            <select multiple value={connection.fromInputPortIds ?? []} onChange={(event) => onChange(updateConnection(topology, connection.id, {
              fromInputPortIds: Array.from(event.target.selectedOptions, (option) => option.value),
            }))}>
              {portOptions(source, "input").map((port) => <option key={port.id} value={port.id}>{port.name}</option>)}
            </select>
            <small>Leave blank if any input can reach this output. Use separate route segments for different operating modes.</small>
          </label>}
          <label>Receiving input<select aria-label={`Receiving input ${connection.id}`} value={connection.toPort ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, { toPort: event.target.value || undefined }))}>
            <option value="">Not selected / to confirm</option>{destinationPorts.map((port) => <option key={port.id} value={port.id}>{port.name}{port.connector ? ` · ${port.connector}` : ""}</option>)}
          </select></label>
          {serviceSelect(`Services for route ${connection.id}`, connection.services, (services) => onChange(updateConnection(topology, connection.id, { services })))}
          {operatingModeSelect(`Route active in ${connection.id}`, connection.operatingModeIds, operatingModes, (operatingModeIds) => onChange(updateConnection(topology, connection.id, { operatingModeIds })))}
          <label>Transport<select aria-label={`Transport ${connection.id}`} value={connection.transport} onChange={(event) => onChange(updateConnection(topology, connection.id, { transport: event.target.value as ProjectTransport, cableCategory: undefined }))}>{PROJECT_TRANSPORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          {(hdBaseT || connection.transport === "hdmi") && <label>Video timing<select
            aria-label={`Video timing ${connection.id}`} value={connection.videoTiming ?? ""}
            onChange={(event) => onChange(updateConnection(topology, connection.id, { videoTiming: avVideoTiming(event.target.value) }))}>
            <option value="">To confirm</option>
            {AV_VIDEO_TIMINGS.map(timing => <option key={timing.value} value={timing.value}>{timing.label}</option>)}
          </select></label>}
          {showCableCategory && <label>Copper cable category<select
            aria-label={`Copper cable category ${connection.id}`} value={connection.cableCategory ?? ""}
            onChange={(event) => onChange(updateConnection(topology, connection.id, { cableCategory: avCopperCategory(event.target.value) }))}>
            <option value="">Unknown / not copper</option>
            {AV_COPPER_CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}
          </select></label>}
          <label>Route status<select aria-label={`Route status ${connection.id}`} value={connection.status} onChange={(event) => onChange(updateConnection(topology, connection.id, { status: event.target.value as ProjectConnection["status"] }))}><option value="unknown">To confirm</option><option value="assumed">Assumed</option><option value="confirmed">Confirmed</option></select></label>
          <label>Route length status<select aria-label={`Route length status ${connection.id}`} value={connection.lengthMode} onChange={(event) => onChange(updateConnection(topology, connection.id, { lengthMode: event.target.value as ProjectTopology["connections"][number]["lengthMode"] }))}>
            <option value="unknown">Not known yet</option><option value="estimated">Estimated</option><option value="confirmed">Measured / confirmed</option>
          </select></label>
          <label>Route length (m)<input aria-label={`Route length metres ${connection.id}`} type="number" min="0" step="0.1" value={connection.lengthMetres ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, changeRouteLength(connection, event.target.value)))} /></label>
          <label>Length basis<input aria-label={`Route length basis ${connection.id}`} value={connection.estimateReason ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, { estimateReason: event.target.value || undefined }))} placeholder="e.g. measured along the agreed cable route" /></label>
          <label className="wm-room-wizard-field-wide">Route notes<textarea aria-label={`Route notes ${connection.id}`} value={connection.notes ?? ""} onChange={(event) => onChange(updateConnection(topology, connection.id, { notes: event.target.value || undefined }))} placeholder="Intermediary equipment, route constraints, format or follow-up to confirm" /></label>
        </div>
        {cableCheck && <p role={cableCheck.blocked ? "alert" : undefined}>{cableCheck.detail}</p>}
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => onChange({ ...topology, updatedAt: new Date().toISOString(), connections: topology.connections.filter((row) => row.id !== connection.id) })}>Remove route segment</button>
      </fieldset>;
    })}
  </section>;
}
