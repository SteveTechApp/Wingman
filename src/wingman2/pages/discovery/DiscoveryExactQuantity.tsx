import { useState } from "react";

export const displayQuantityBands: Array<[number, string]> = [
  [1, "one-display"], [2, "two-displays"], [8, "three-eight-displays"], [256, "nine-plus-displays"],
];

export function DiscoveryExactQuantity({ value, label, min, onApply }: {
  value: string;
  label: string;
  min: number;
  onApply: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return <form className="wm-expert-exact-quantity" onSubmit={event => {
    event.preventDefault();
    onApply(draft);
  }}>
    <label>{label} <input type="number" min={min} max="256" step="1" value={draft}
      onChange={event => setDraft(event.target.value)} /></label>
    <button type="submit" className="wm-ui-button wm-ui-button-secondary" disabled={draft === value}>Apply quantity</button>
  </form>;
}
