import { useRef, useState } from "react";
import { deskBoxQuestions, readDiscoveryDeskBox } from "../../lib/discoveryDeskBox";
import { DISCOVERY_SOURCE_INPUT_MAX, isTableByod, roomAvEndpointGroups, roomAvEndpointOptions, roomAvOutputTypes, sourceInputConnectors, sourceInputLocationAndConnection, sourceInputPositions, type DiscoverySourceInput } from "../../lib/discoverySourceInputs";
import type { DiscoveryOption } from "./discoveryTypes";

export function DiscoverySourceInputs({ rows, types, localVideoOnly, onChange }: {
  rows: DiscoverySourceInput[];
  types: DiscoveryOption[];
  localVideoOnly: boolean;
  onChange: (rows: DiscoverySourceInput[]) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>();
  const addedInput = useRef<string | null>(null);
  const activeRow = expanded === undefined ? rows.at(-1)?.id : expanded;
  const optionByType = new Map([...roomAvEndpointOptions, ...types].map(option => [option.value, option]));
  const additionalDevices = types.filter(({ value }) => value !== "unknown-source-devices"
    && !roomAvEndpointOptions.some(option => option.value === value));
  const endpointGroups = roomAvEndpointGroups.map(group => ({
    ...group,
    options: [...group.options, ...additionalDevices.filter(option =>
      group.id === "incoming" ? option.value === "network-remote-feeds"
        : group.id === "fixed" && option.value !== "network-remote-feeds"
    )],
  }));

  function addRow() {
    if (rows.length >= DISCOVERY_SOURCE_INPUT_MAX) return;
    const id = crypto.randomUUID();
    addedInput.current = id;
    setExpanded(id);
    onChange([...rows, { id, name: "", type: "", position: "unknown", connector: "unknown" }]);
  }

  function editRow(id: string, patch: Partial<DiscoverySourceInput>) {
    onChange(rows.map(row => {
      if (row.id !== id) return row;
      const updated = { ...row, ...patch };
      return isTableByod(updated) ? updated : { ...updated, deskBox: undefined };
    }));
  }
  return <section aria-label="Room AV inputs and outputs">
    {localVideoOnly && <p>Local video cabling is selected. To add a video feed over the AV network, revisit the network answer.</p>}
    {rows.map((row, index) => {
      const direction = roomAvOutputTypes.has(row.type) ? "Output feed" : "Source input";
      const currentOption = optionByType.get(row.type);
      const unlistedType = row.type && !endpointGroups.some(group => group.options.some(option => option.value === row.type));
      const summary = [
        row.name.trim() || currentOption?.label || `${direction} ${index + 1}`,
        ...sourceInputLocationAndConnection(row),
      ].filter(Boolean).join(" · ");
      const isExpanded = activeRow === row.id;
      return <details className="wm-room-input-row" key={row.id} open={isExpanded}>
        <summary onClick={event => {
          event.preventDefault();
          setExpanded(isExpanded ? null : row.id);
        }}>{summary}</summary>
        <fieldset>
          <legend>{direction} {index + 1}</legend>
          <div className="wm-room-wizard-fields">
            <label>Device or feed<select aria-label="Device or feed" value={row.type} ref={element => {
              if (element && addedInput.current === row.id) {
                addedInput.current = null;
                element.focus();
              }
            }} onChange={event => {
              const type = event.target.value;
              const newLabel = optionByType.get(type)?.label;
              editRow(row.id, { type, name: !row.name || row.name === currentOption?.label ? newLabel ?? "" : row.name });
            }}>
              <option value="">Choose a device or feed</option>
              {unlistedType && <option value={row.type}>{currentOption?.label ?? row.type}</option>}
              {endpointGroups.map(group => <optgroup key={group.label} label={group.label}>
                {group.options.filter(option =>
                  !localVideoOnly || !option.value.startsWith("avoip-feed-") || option.value === row.type
                ).map(option => <option key={option.value} value={option.value}>{optionByType.get(option.value)?.label}</option>)}
              </optgroup>)}
            </select></label>
            {(row.type || row.name) && <>
              <label>Name<input value={row.name} onChange={event => editRow(row.id, { name: event.target.value })} /></label>
              <label>Position<select aria-label="Position" value={row.position} onChange={event => editRow(row.id, { position: event.target.value })}>
                {sourceInputPositions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select></label>
              <label>Position name (optional)
                <input value={row.positionName ?? ""} placeholder="e.g. Stage-left lectern or control booth rack"
                  onChange={event => editRow(row.id, { positionName: event.target.value })} />
              </label>
              <label>Connection<select aria-label="Connection" value={row.deskBox ? "desk-box" : row.connector} onChange={event => {
                const connector = event.target.value;
                editRow(row.id, connector === "desk-box"
                  ? { deskBox: readDiscoveryDeskBox({ video: row.connector }) }
                  : { connector, deskBox: undefined });
              }}>
                {isTableByod(row) && <option value="desk-box">In-desk connection box</option>}
                {sourceInputConnectors.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select></label>
            </>}
          </div>
          {row.deskBox && <fieldset>
            <legend>What should the table box provide?</legend>
            <div className="wm-room-wizard-fields">
              {Object.entries(deskBoxQuestions).map(([field, { label, options }]) => (
                <label key={field}>{label}
                  <select value={row.deskBox?.[field as keyof typeof deskBoxQuestions]} onChange={event =>
                    editRow(row.id, { deskBox: readDiscoveryDeskBox({ ...row.deskBox, [field]: event.target.value }) })
                  }>
                    {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </fieldset>}
          <button type="button" className="wm-guided-chip" onClick={() => {
            if (isExpanded) setExpanded(undefined);
            onChange(rows.filter(item => item.id !== row.id));
          }}>
            Remove {direction.toLowerCase()} {index + 1}
          </button>
        </fieldset>
      </details>;
    })}
    <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={addRow}
      disabled={rows.length >= DISCOVERY_SOURCE_INPUT_MAX}>Add device or feed</button>
  </section>;
}
