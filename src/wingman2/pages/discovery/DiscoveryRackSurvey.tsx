import { projectDeviceLocationId, type ProjectTopology } from "../../lib/projectTopology";
import { isRackLocation, MAX_RACK_UNITS, RACK_SIDES, readRackMount, type RackMount } from "../../lib/rackMounting";

export function DiscoveryRackSurvey({ topology, onChange }: { topology: ProjectTopology; onChange(value: ProjectTopology): void }) {
  const racks = topology.locations.filter(({ type }) => isRackLocation(type));
  if (!racks.length) return null;
  return <section aria-label="Rack survey">
    <h3>Rack survey</h3>
    <p>Record the usable rack capacity and each unit's mounting position. Leave unverified positions open.</p>
    {racks.map((rack) => <details key={rack.id}>
      <summary>{rack.name}{rack.rackUnits ? ` · ${rack.rackUnits}U` : " · Capacity open"}</summary>
      <form className="wm-room-wizard-fields" key={rack.rackUnits ?? 0} onSubmit={(event) => {
        event.preventDefault();
        const rackUnits = Number(new FormData(event.currentTarget).get("capacity")) || undefined;
        onChange({ ...topology, updatedAt: new Date().toISOString(), locations: topology.locations.map((item) => item.id === rack.id ? { ...item, rackUnits } : item) });
      }}>
        <label>Rack capacity (U)<input name="capacity" type="number" min={1} max={MAX_RACK_UNITS} step={1} defaultValue={rack.rackUnits} /></label>
        <button type="submit" className="wm-ui-button wm-ui-button-secondary">Save rack capacity</button>
      </form>
      {topology.devices.flatMap((device) => Array.from({ length: device.quantity }, (_, index) => {
        const unit = index + 1;
        if (projectDeviceLocationId(device, unit) !== rack.id) return null;
        const mount = device.unitRackMounts?.[unit];
        const current = mount?.locationId === rack.id ? mount : undefined;
        const name = `${device.name}${device.quantity > 1 ? ` · unit ${unit}` : ""}`;
        function saveMount(value?: RackMount) {
          const unitRackMounts = { ...device.unitRackMounts };
          if (value) unitRackMounts[unit] = { ...value, locationId: rack.id };
          else delete unitRackMounts[unit];
          onChange({ ...topology, updatedAt: new Date().toISOString(), devices: topology.devices.map((item) =>
            item.id === device.id ? { ...item, unitRackMounts, generatedByDiscovery: false } : item) });
        }
        return <form key={`${device.id}:${unit}:${JSON.stringify(current)}`} onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const next = readRackMount({ unit: Number(data.get("unit")), height: Number(data.get("height")), side: data.get("side") });
          if (next) saveMount(next);
        }}>
          <fieldset className="wm-room-wizard-fields">
            <legend>{name}{current ? ` · U${current.unit}, ${current.height}U` : " · Mounting open"}</legend>
            <label>Starting unit (U)<input name="unit" type="number" min={1} max={MAX_RACK_UNITS} step={1} defaultValue={current?.unit} required /></label>
            <label>Height (U)<input name="height" type="number" min={1} max={MAX_RACK_UNITS} step={1} defaultValue={current?.height} required /></label>
            <label>Mounting width<select name="side" defaultValue={current?.side ?? "full"}>
              {Object.entries(RACK_SIDES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <button type="submit" className="wm-ui-button wm-ui-button-secondary">Save rack mounting</button>
            {current && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => saveMount()}>Clear rack mounting</button>}
          </fieldset>
        </form>;
      }))}
    </details>)}
  </section>;
}
