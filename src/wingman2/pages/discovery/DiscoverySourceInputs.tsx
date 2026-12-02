import { useRef, useState } from "react";
import { deskBoxQuestions, readDiscoveryDeskBox } from "../../lib/discoveryDeskBox";
import { isTableByod, roomAvEndpointGroups, roomAvEndpointOptions, roomAvOutputTypes, sourceInputConnectors, sourceInputPositions, type DiscoverySourceInput } from "../../lib/discoverySourceInputs";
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

  function addRow() {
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
      const currentOption = roomAvEndpointOptions.find(option => option.value === row.type);
      const legacyOption = row.type && !currentOption ? types.find(option => option.value === row.type) : undefined;
      const summary = [
        row.name.trim() || currentOption?.label || legacyOption?.label || `${direction} ${index + 1}`,
        sourceInputPositions.find(option => option.value === row.position)?.label,
        row.deskBox ? "In-desk connection box" : sourceInputConnectors.find(option => option.value === row.connector)?.label,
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
              const newLabel = roomAvEndpointOptions.find(option => option.value === type)?.label;
              editRow(row.id, { type, name: !row.name || row.name === currentOption?.label ? newLabel ?? "" : row.name });
            }}>
              <option value="">Choose a device or feed</option>
              {legacyOption && <option value={legacyOption.value}>{legacyOption.label}</option>}
              {roomAvEndpointGroups.map(group => <optgroup key={group.label} label={group.label}>
                {group.options.filter(option =>
                  !localVideoOnly || !option.value.startsWith("avoip-feed-") || option.value === row.type
                ).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </optgroup>)}
            </select></label>
            {(row.type || row.name) && <>
              <label>Name<input value={row.name} onChange={event => editRow(row.id, { name: event.target.value })} /></label>
              <label>Position<select aria-label="Position" value={row.position} onChange={event => editRow(row.id, { position: event.target.value })}>
                {sourceInputPositions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select></label>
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
    <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={addRow}>Add device or feed</button>
  </section>;
}
