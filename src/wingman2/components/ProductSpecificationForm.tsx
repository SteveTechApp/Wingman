import { useId } from "react";

type ProductRecord = Record<string, unknown>;
type Port = { type?: string; count?: number | string };

function parseRecord(value: string): ProductRecord | null {
  try {
    const record: unknown = JSON.parse(value);
    return record && typeof record === "object" && !Array.isArray(record) ? record as ProductRecord : null;
  } catch {
    return null;
  }
}

export function ProductSpecificationForm({ value, onChange, disabled }: {
  value: string; onChange: (value: string) => void; disabled: boolean;
}) {
  const prefix = useId();
  const record = parseRecord(value);
  if (!record) return null;
  const patch = (key: string, next: unknown) => onChange(JSON.stringify({ ...record, [key]: next }, null, 2));
  const video = record.video && typeof record.video === "object" && !Array.isArray(record.video) ? record.video as ProductRecord : {};
  const textField = (key: string, label: string, multiline = false, list = false) => {
    const content = list ? (Array.isArray(record[key]) ? (record[key] as string[]).join("\n") : "") : String(record[key] ?? "");
    const update = (next: string) => patch(key, list ? next.split("\n") : next);
    return <label className="wm-spec-field" key={key} htmlFor={`${prefix}-${key}`}>
      <span>{label}</span>
      {multiline ? <textarea id={`${prefix}-${key}`} rows={3} value={content} onChange={(event) => update(event.target.value)} />
        : <input id={`${prefix}-${key}`} value={content} readOnly={key === "sku"} onChange={(event) => update(event.target.value)} />}
      {list ? <small>Enter one item per line.</small> : null}
    </label>;
  };
  const ports = (key: string, label: string) => {
    const rows = (Array.isArray(record[key]) ? record[key] : []) as Port[];
    return <fieldset className="wm-spec-ports"><legend>{label}</legend>
      {rows.map((port, index) => <div className="wm-spec-port" key={index}>
        <label>Connection type<input aria-label={`${label} ${index + 1} type`} value={port?.type ?? ""} placeholder="e.g. HDMI, USB-C, RJ45" onChange={(event) => patch(key, rows.map((row, i) => i === index ? { ...row, type: event.target.value } : row))} /></label>
        <label>Quantity<input aria-label={`${label} ${index + 1} quantity`} type="number" min="0" step="1" value={port?.count ?? ""} onChange={(event) => patch(key, rows.map((row, i) => i === index ? { ...row, count: event.target.value === "" ? "" : Number(event.target.value) } : row))} /></label>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" aria-label={`Remove ${label.toLowerCase()} ${index + 1}`} onClick={() => patch(key, rows.filter((_, i) => i !== index))}>Remove</button>
      </div>)}
      <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => patch(key, [...rows, { type: "", count: 1 }])}>Add {label.toLowerCase()}</button>
    </fieldset>;
  };
  return <div className="wm-spec-form">
    <fieldset disabled={disabled || !value}>
      <legend>Product information</legend>
      <div className="wm-spec-grid">{textField("sku", "Model / SKU (read-only)")}{textField("name", "Product name")}{textField("family", "Product family")}{textField("category", "Category")}</div>
      {textField("summary", "Product description", true)}
      {textField("features", "Key features", true, true)}
    </fieldset>
    <fieldset disabled={disabled || !value}><legend>Connections</legend>
      {textField("transport", "Transport technology")}
      {ports("inputs", "Inputs")}{ports("outputs", "Outputs")}{ports("mirroredOutputs", "Mirrored outputs")}
      <div className="wm-spec-grid">{textField("audio", "Audio capabilities", true, true)}{textField("control", "Control capabilities", true, true)}</div>
    </fieldset>
    <fieldset disabled={disabled || !value}><legend>Video and distance</legend><div className="wm-spec-grid">
      <label className="wm-spec-field">Maximum resolution<input value={String(video.maxResolution ?? "")} placeholder="e.g. 4K60 4:4:4" onChange={(event) => patch("video", { ...video, maxResolution: event.target.value })} /></label>
      <label className="wm-spec-field">HDR support<select value={video.hdrApplicable === false ? "na" : typeof video.hdr === "boolean" ? String(video.hdr) : ""} onChange={(event) => patch("video", { ...video, hdrApplicable: event.target.value === "na" ? false : undefined, hdr: ["", "na"].includes(event.target.value) ? undefined : event.target.value === "true" })}><option value="">Not specified</option><option value="na">N/A — not applicable</option><option value="true">Supported</option><option value="false">Not supported</option></select></label>
      <label className="wm-spec-field">Maximum distance (metres)<input type="number" min="0" max="100000" step="any" value={String(record.distanceMeters ?? "")} onChange={(event) => patch("distanceMeters", event.target.value === "" ? null : Number(event.target.value))} /></label>
    </div></fieldset>
    <fieldset disabled={disabled || !value}><legend>Supporting information</legend>{textField("sourceUrls", "Source links", true, true)}{textField("notes", "Specification notes", true)}</fieldset>
  </div>;
}
