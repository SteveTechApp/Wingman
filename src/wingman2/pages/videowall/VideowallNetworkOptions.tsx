import { useState } from "react";
import { videowallNetworkChoices, videowallNetworkKeyFor } from "../../lib/videowallDraft";
import { reconcileWallNetworkChoice, type WallNetworkRecoveryAction } from "../../lib/wallNetworkRecovery";
import { wallLocalCapacityNote, wallLocalCapacityRecovery } from "../../lib/wallLocalCapacity";
import type { WallRequirements } from "../../lib/videowallOptions";

const comparison = [
  ["Local HDMI", "With sources in one rack, a scaling matrix can switch and scale direct outputs. Check the model’s output count and installed cable runs. Several simultaneous windows may need a separate multiviewer."],
  ["NetworkHD 100", "Consider it for 1080p or supported 4K30 signals on a managed 1GbE network. NHD-150-RX adds multiview, with limits on source timing and the number of windows."],
  ["NetworkHD 500", "Consider it for 4K60 distribution on managed 1GbE. It uses JPEG 2000 compression. The standard decoder needs a separate stage to combine several sources in one picture."],
  ["NetworkHD 600", "Consider it where uncompressed 4K60 or low processing latency matters and managed 10GbE is available. Confirm the switch ports and any fixed multiview layout."],
] as const;

export function VideowallNetworkOptions({ requirements, onChange }: {
  requirements: WallRequirements;
  onChange: (patch: Partial<WallRequirements>) => void;
}) {
  const [recoveryNote, setRecoveryNote] = useState<string | null>(null);
  const [recoveryAction, setRecoveryAction] = useState<WallNetworkRecoveryAction | null>(null);
  const currentGap = videowallNetworkKeyFor(requirements) === "no-avoip" ? wallLocalCapacityNote(requirements) : null;
  const note = recoveryNote ?? currentGap;
  const action = recoveryAction ?? (currentGap ? wallLocalCapacityRecovery(requirements) : undefined) ?? null;
  const actionIsPrimary = currentGap !== null;
  return <>
    <div className="vw-wizard-fieldset" role="group" aria-label="Network provision">
      <div className="vw-wizard-options">
        {videowallNetworkChoices.map((choice) => (
          <button key={choice.key} type="button" aria-pressed={videowallNetworkKeyFor(requirements) === choice.key}
            onClick={() => {
              if (videowallNetworkKeyFor(requirements) !== choice.key) {
                const recovery = reconcileWallNetworkChoice(requirements, choice.patch);
                setRecoveryNote(recovery.note ?? null);
                setRecoveryAction(recovery.action ?? null);
                onChange(recovery.patch);
              }
            }}>
            <strong>{choice.label}</strong><span>{choice.detail}</span>
          </button>
        ))}
      </div>
      {note && <p className="vw-wizard-hint" role="status" data-testid="videowall-network-recovery">{note}</p>}
      {action && <button type="button" className={actionIsPrimary ? "vw-wizard-primary" : "vw-wizard-secondary"} data-testid="videowall-network-recovery-action"
        onClick={() => {
          onChange(action.patch);
          setRecoveryNote(action.note);
          setRecoveryAction(null);
        }}>{action.label}</button>}
    </div>
    <details className="vw-wizard-fieldset">
      <summary>What changes with a different connection?</summary>
      <dl className="vw-network-comparison">
        {comparison.map(([family, detail]) => <div key={family}><dt>{family}</dt><dd>{detail}</dd></div>)}
      </dl>
    </details>
  </>;
}
