import { useId, useState } from "react";
import { readDiscoverySourceInputs, sourceInputPositions } from "../../lib/discoverySourceInputs";
import type { DiscoveryAnswers } from "./discoveryTypes";

export function updateKvmEndpoint(previous: DiscoveryAnswers, id: string, value: string): DiscoveryAnswers {
  const next = { ...previous, [id]: value };
  const hasEndpoints = Boolean(String(next["kvm-computer"] ?? "").trim() && String(next["kvm-operator-position"] ?? "").trim());
  const multiple = Boolean(String(next["kvm-other-computers"] ?? "").trim());
  if (!multiple && hasEndpoints) next["usb-kvm-operation"] = "kvm-single-computer";
  else if (next["usb-kvm-operation"] === "kvm-single-computer") delete next["usb-kvm-operation"];
  return next;
}

function NamedChoice({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [custom, setCustom] = useState(false);
  const choices = [...new Set([...options, value].filter(Boolean))];
  return <div>
    <label htmlFor={id}>{label}</label>
    <select id={id} value={custom ? "__custom" : value} onChange={event => {
      const selected = event.target.value;
      setCustom(selected === "__custom");
      onChange(selected === "__custom" ? "" : selected);
    }}>
      <option value="">Choose an option</option>
      {choices.map(option => <option key={option} value={option}>{option}</option>)}
      <option value="__custom">Enter another name</option>
    </select>
    {custom && <label>Custom name<input value={value} onChange={event => onChange(event.target.value)} /></label>}
  </div>;
}

export function DiscoveryKvmEndpoints({ answers, onChange }: {
  answers: DiscoveryAnswers;
  onChange: (id: string, value: string) => void;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [pending, setPending] = useState("");
  const sourceRows = readDiscoverySourceInputs(answers["physical-source-inputs"]);
  const namedComputers = sourceRows.filter(row =>
    ["room-pc-uc-source", "user-laptops", "operational-workstations", "customer-existing-source", "other-source"].includes(row.type))
    .map(row => row.name.trim()).filter(Boolean);
  const computers = namedComputers.length ? namedComputers : ["Room PC / UC appliance", "Rack PC", "Guest laptop"];
  const other = String(answers["kvm-other-computers"] ?? "").split("\n").map(name => name.trim()).filter(Boolean);
  const primary = String(answers["kvm-computer"] ?? "");
  return <>
    <div className="wm-room-wizard-fields">
      <NamedChoice label="Where will the keyboard and mouse be used?" value={String(answers["kvm-operator-position"] ?? "")}
        options={sourceInputPositions.filter(option => option.value !== "unknown").map(option => option.label)}
        onChange={value => onChange("kvm-operator-position", value)} />
      <NamedChoice label="Which computer should they control?" value={primary} options={computers.filter(name => !other.includes(name))}
        onChange={value => onChange("kvm-computer", value)} />
    </div>
    {other.length > 0 && <ul>{other.map(name => <li key={name}>{name} <button type="button" className="wm-guided-chip"
      onClick={() => onChange("kvm-other-computers", other.filter(item => item !== name).join("\n"))}>Remove {name}</button></li>)}</ul>}
    {showAdd ? <div className="wm-room-wizard-fields">
      <NamedChoice label="Additional computer" value={pending} options={computers.filter(name => name !== primary && !other.includes(name))} onChange={setPending} />
      <button type="button" className="wm-guided-chip" disabled={!pending.trim() || pending.trim() === primary || other.includes(pending.trim())}
        onClick={() => { onChange("kvm-other-computers", [...other, pending.trim()].join("\n")); setPending(""); setShowAdd(false); }}>Add computer</button>
    </div> : <button type="button" className="wm-guided-chip" onClick={() => setShowAdd(true)}>Add another computer</button>}
  </>;
}
