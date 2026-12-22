import { useState } from "react";
import { discoveryUsbSelections } from "./discoveryAnswerUtils";
import type { DiscoveryAnswerValue, DiscoveryOption } from "./discoveryTypes";

const hostValues = ["room-pc-uc", "byod-byom", "switchable-host-usb"];
const useValues = ["interactive-usb", "remote-kvm"];
const connectionValues = ["room-host-usb2", "usb3-high-bandwidth-path", "usb-extension-required"];

export function DiscoveryUsbOptions({ options, answer, onSelect, typicalUses }: {
  options: DiscoveryOption[];
  answer: DiscoveryAnswerValue | undefined;
  onSelect: (value: string) => void;
  typicalUses?: readonly string[];
}) {
  const selected = discoveryUsbSelections(answer);
  const [showConnectionDetails] = useState(() => connectionValues.some(value => selected.includes(value)));
  const roomUses = [...hostValues, ...useValues];
  const otherUses = typicalUses ? roomUses.filter(value => !typicalUses.includes(value)) : [];
  const visibleHosts = hostValues.filter(value => !otherUses.includes(value) && options.some(option => option.value === value));
  const visibleUses = useValues.filter(value => !otherUses.includes(value) && options.some(option => option.value === value));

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
      {visibleHosts.length > 0 && <>
        <strong>Which computer uses the room camera and microphone?</strong>
        {renderGroup("Which computer uses the room camera and microphone?", visibleHosts)}
      </>}
      {visibleUses.length > 0 && <>
        <strong>How do people control a computer?</strong>
        {renderGroup("How do people control a computer?", visibleUses)}
      </>}
      {renderGroup("Does this room use USB?", ["no-usb", "unknown-usb"])}
      {options.some(option => otherUses.includes(option.value)) && (
        <details className="wm-essential-site-details" open={otherUses.some(value => selected.includes(value))}>
          <summary>Other USB devices</summary>
          {renderGroup("Other USB devices", otherUses)}
        </details>
      )}
      {options.some(option => connectionValues.includes(option.value)) && (
        <details className="wm-essential-site-details" open={showConnectionDetails}>
          <summary>USB speed and cable length (optional)</summary>
          <p>Choose what you know. Some devices need a faster USB connection.</p>
          {renderGroup("USB speed and cable length", connectionValues)}
        </details>
      )}
    </div>
  );
}
