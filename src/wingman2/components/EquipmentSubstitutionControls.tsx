import { useState } from "react";
import { libraryProductIssue, type LibraryEquipment } from "../lib/equipmentLibrary";
import type { EquipmentSubstitution, SubstitutionConsent } from "../lib/equipmentSubstitution";

export type ReplacementTarget = {
  id: string;
  label: string;
  quantity: number;
  routes?: string[];
  substitution?: EquipmentSubstitution;
};
export type ReplacementActions = {
  targets: ReplacementTarget[];
  onReplace: (id: string, item: LibraryEquipment, consent: SubstitutionConsent) => void;
  onRestore: (id: string) => void;
};

export function EquipmentSubstitutionControls({ actions, items, onSuccess }: {
  actions: ReplacementActions; items: LibraryEquipment[]; onSuccess: (message: string) => void;
}) {
  const [targetId, setTargetId] = useState("");
  const [itemId, setItemId] = useState("");
  const target = actions.targets.find(row => row.id === targetId);
  const item = items.find(row => row.id === itemId);
  const active = actions.targets.filter(row => row.substitution);
  if (!actions.targets.length) return null;
  return <>
    {active.map(row => <article key={row.id} className="wm-room-library-item">
      <div><strong>{row.quantity} × {row.label}</strong>
        <p>Replaced {row.substitution?.original.sku || row.substitution?.original.name} · {row.substitution?.author} · {row.substitution?.acknowledgedAt.slice(0, 10)}</p>
        <p>{row.substitution?.reason}</p>
        <p>Manual choice. Review affected connections before issue.</p>
      </div>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => {
        actions.onRestore(row.id);
        setTargetId("");
        onSuccess("Original equipment restored. Review its connections.");
      }}>Restore recommended model</button>
    </article>)}
    <div className="wm-room-wizard-fields">
      <label>Device to replace<select value={target?.id || ""} onChange={event => { setTargetId(event.target.value); setItemId(""); }}>
        <option value="">Choose current equipment</option>
        {actions.targets.map(row => <option key={row.id} value={row.id}>{row.quantity} × {row.label}</option>)}
      </select></label>
      {target && <label>Replacement model<select value={item?.id || ""} onChange={event => setItemId(event.target.value)}>
        <option value="">Choose a saved product</option>
        {items.map(product => <option key={product.id} value={product.id} disabled={Boolean(libraryProductIssue(product))}>{product.manufacturer} {product.model} · {product.role}</option>)}
      </select></label>}
    </div>
    {target && !items.length && <p>Save a product first, then choose the replacement model.</p>}
    {target && item && <ConfirmSubstitution key={JSON.stringify([target, item])} target={target} item={item} onConfirm={consent => {
      actions.onReplace(target.id, item, consent);
      setTargetId(""); setItemId("");
      onSuccess("Equipment replaced. Recheck ports, power and affected connections.");
    }} />}
  </>;
}

function ConfirmSubstitution({ target, item, onConfirm }: {
  target: ReplacementTarget; item: LibraryEquipment; onConfirm: (consent: SubstitutionConsent) => void;
}) {
  const [author, setAuthor] = useState("");
  const [reason, setReason] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  return <fieldset className="wm-room-wizard-fields">
    <legend>Replace all {target.quantity} × {target.label} with {item.manufacturer} {item.model}</legend>
    <p className="wm-room-wizard-field-wide">{item.sourceUrl || "Source not recorded"} · {item.checkedOn || "Specifications not checked"}</p>
    <p className="wm-room-wizard-field-wide">{target.routes ? `Affected connections: ${target.routes.join(", ") || "none recorded"}.` : "Check all equipment routes in the room builder."} Confirm role, port direction, USB host, video format, HDCP, network, power, control and cable reach. Evidence for changed connections must be checked again.</p>
    <label>Your name<input value={author} onChange={event => setAuthor(event.target.value)} /></label>
    <label>Reason for replacement<input value={reason} onChange={event => setReason(event.target.value)} /></label>
    <label className="wm-room-wizard-check wm-room-wizard-field-wide"><input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} />I chose this alternative and accept responsibility for checking compatibility.</label>
    <button type="button" className="wm-ui-button wm-ui-button-primary" disabled={!author.trim() || !reason.trim() || !acknowledged || Boolean(libraryProductIssue(item))}
      onClick={() => onConfirm({ author, reason, acknowledged })}>Replace selected device</button>
  </fieldset>;
}
