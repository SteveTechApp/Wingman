import { useState } from "react";
import { discoveryUsbSelections } from "./discoveryAnswerUtils";
import type { DiscoveryAnswerValue, DiscoveryOption } from "./discoveryTypes";

const hostValues = ["room-pc-uc", "byod-byom", "switchable-host-usb"];
const useValues = ["interactive-usb", "remote-kvm"];
const connectionValues = ["room-host-usb2", "usb3-high-bandwidth-path", "usb-extension-required"];

export function DiscoveryUsbOptions({ options, answer, onSelect }: {
  options: DiscoveryOption[];
  answer: DiscoveryAnswerValue | undefined;
  onSelect: (value: string) => void;
}) {
  const selected = discoveryUsbSelections(answer);
  const [showConnectionDetails] = useState(() => connectionValues.some(value => selected.includes(value)));

  function renderGroup(label: string, values: string[]) {
    const choices = values.flatMap(value => options.filter(option => option.value === value));
    if (!choices.length) return null;
    return (
      <div className="wm-room-wizard-options" role="group" aria-label={label}>
        {choices.map(option => (
          <button type="button" key={option.value} className="wm-room-wizard-option"
            aria-pressed={selected.includes(option.value)}
            data-answer-value={option.value} data-guided-answer-value={option.value}
            onClick={() => onSelect(option.value)}>
            <strong>{option.label}</strong>
            {option.help && <small>{option.help}</small>}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <strong>Who uses the room devices?</strong>
      {renderGroup("Who uses the room devices?", hostValues)}
      {options.some(option => useValues.includes(option.value)) && <>
        <strong>How do people control a computer?</strong>
        {renderGroup("How do people control a computer?", useValues)}
      </>}
      {renderGroup("USB scope", ["no-usb", "unknown-usb"])}
      {options.some(option => connectionValues.includes(option.value)) && (
        <details className="wm-essential-site-details" open={showConnectionDetails}>
          <summary>USB speed and cable distance (optional)</summary>
          <p>Select what you know. Different devices can need different USB speeds.</p>
          {renderGroup("USB speed and cable distance", connectionValues)}
        </details>
      )}
    </div>
  );
}
