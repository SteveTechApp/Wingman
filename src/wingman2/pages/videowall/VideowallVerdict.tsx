import type { ReactNode } from "react";
import {
  independentMultiviewStudy,
  wallDecisionSummary,
  wallFamilyProfiles,
  wallFitReasons,
  type WallDecision,
} from "../../lib/videowallDecision";
import { WALL_RESEARCH_DATE, type WallOption, type WallRequirements } from "../../lib/videowallOptions";
import { wallConnectionAspectChecks } from "../../lib/wallFeeding";
import { wallLocalCapacityNote } from "../../lib/wallLocalCapacity";

export function VideowallVerdict({ decision, selected, requirements, extraChecks = [], variantLabel = null, onUse, onUnblock, onApply, simplified = false, orderingOptions }: {
  decision: WallDecision;
  selected: WallOption | null;
  requirements: WallRequirements;
  /** Requirements captured outside the product model, such as HDCP or 24/7 operation. */
  extraChecks?: string[];
  /** The build the equipment and checks below are quoted in, when it is not the catalogue one. */
  variantLabel?: string | null;
  simplified?: boolean;
  orderingOptions?: ReactNode;
  onUse: (id: string) => void;
  onUnblock: (next: WallRequirements) => void;
  onApply: (id: string) => void;
}) {
  const aspectChecks = wallConnectionAspectChecks(requirements);
  const localCapacity = requirements.network === "none" ? wallLocalCapacityNote(requirements) : null;
  const aspectAdvice = aspectChecks.length > 0 && (
    <ul className="vw-builder-warning" aria-label="Wall aspect ratio checks">
      {aspectChecks.map(check => <li key={check}>{check}</li>)}
    </ul>
  );
  if (!selected) {
    const study = independentMultiviewStudy(requirements);
    const floatingLayout = requirements.feedPath === "nhd150" && requirements.customMode === "fixed" &&
      decision.unblockers[0]?.next.customMode === "floating";
    return (
      <section className="vw-builder-verdict" aria-labelledby="wall-selected-title">
        <p className="wm-ui-kicker">Wingman&apos;s decision</p>
        <h2 id="wall-selected-title">{floatingLayout ? "Review the NHD-150-RX layout" : "No design fits your current requirements"}</h2>
        {localCapacity && <p className="vw-builder-warning" role="status" data-testid="videowall-local-capacity">{localCapacity}</p>}
        {aspectAdvice}
        {study && <aside className="vw-builder-note" aria-label="Provisional 1GbE multiview study">
          <strong>1GbE option for engineering review only</strong>
          <p>Evaluate {study.transmitters} × NHD-120-TX encoders and {study.receivers} × NHD-150-RX receivers,
            one per independent LCD with {study.windows} different sources per screen. Exclude synchronized spanning pictures.</p>
          <p>Verify source and display timings, HDCP, latency, managed switch bandwidth, multicast and power.
            Test layout support and simultaneous preset recall through the controller before specifying any equipment.</p>
          <a href="https://www.wyrestorm.com/global/product/nhd-150-rx/" target="_blank" rel="noreferrer">Check receiver specifications</a>
        </aside>}
        {simplified
          ? (decision.unblockers.length === 0 && <p>Go back to the brief to review the feed, network and source requirements.</p>)
          : <p className="vw-builder-verdict-summary">{wallDecisionSummary(decision)}</p>}
        {decision.unblockers.length > 0 ? <ol className="vw-builder-unblockers">
          {decision.unblockers.map((unblocker) => (
            <li key={unblocker.label}>
              <div>
                <strong>{unblocker.label}</strong>
                <p>{unblocker.detail}</p>
                <small>{unblocker.unlocks} compatible design{unblocker.unlocks === 1 ? "" : "s"} with this change.</small>
              </div>
              <button type="button" onClick={() => onUnblock(unblocker.next)}>
                Apply change
              </button>
            </li>
          ))}
        </ol> : null}
        {requirements.network === "none" && <p className="vw-builder-note">The selected network answer limits this design to local video connections.</p>}
      </section>
    );
  }

  const family = wallFamilyProfiles[selected.id];
  const isLead = decision.recommended?.option.id === selected.id;
  const reasons = isLead ? decision.recommended!.reasons : wallFitReasons(selected, requirements);
  const checks = [...new Set([...selected.checks, ...extraChecks])].filter(check => !aspectChecks.includes(check));
  const match = isLead && decision.alternative?.option.blockers.length === 0 ? decision.alternative : null;

  const signalDetails = (
    <>
      <ol className="vw-builder-path" aria-label="Signal path">
        {selected.path.map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}
      </ol>

      <div className="vw-builder-verdict-fit">
        {!simplified && <h3>Why this meets the need</h3>}
        <ul className="vw-builder-reasons">
          {reasons.map((reason) => <li key={reason}>{reason}</li>)}
        </ul>
      </div>
    </>
  );
  const equipment = (
    <div className="vw-builder-equipment">
      <h3>Equipment allowance</h3>
      <div className="vw-builder-table-wrap">
        <table>
          <thead><tr><th scope="col">Qty</th><th scope="col">Product</th><th scope="col">Purpose</th></tr></thead>
          <tbody>
            {selected.equipment.map((item) => (
              <tr key={`${item.sku}-${item.role}`}>
                <td>{item.quantity}</td>
                <th scope="row">{item.sku}</th>
                <td>{item.role}</td>
              </tr>
            ))}
            {selected.switchAllowance && <tr>
              <td>To be sized</td>
              <th scope="row">Managed {selected.switchAllowance.speed} AV switching</th>
              <td>At least {selected.switchAllowance.endpointPorts} AV endpoint ports, plus controller, management and any uplink ports.</td>
            </tr>}
          </tbody>
        </table>
      </div>
      <p className="vw-builder-note">
        Allow separately for displays, power, cables, transport, mounting and control programming.
        {selected.switchAllowance ? ` ${selected.switchAllowance.scope}`
          : requirements.network !== "none" && " Confirm network switch provision where the selected path uses an AV network."}
        {selected.equipment.some((item) => item.sku.startsWith("NHD-500-")) && " Confirm encoder and receiver ordering codes with the local catalogue."}
      </p>
    </div>
  );
  const alternative = match && (
    <div className="vw-builder-alternative">
      <div>
        {!simplified && <p className="wm-ui-kicker">If that is not right</p>}
        <h3>{match.headline}</h3>
        <p>{match.when}</p>
        {!simplified && <small>{match.family.label} · {match.family.rationale}</small>}
      </div>
      <button type="button" onClick={() => onApply(match.option.id)}>
        Show this design
      </button>
    </div>
  );

  return (
    <section className="vw-builder-verdict" aria-labelledby="wall-selected-title">
      <div className="vw-builder-verdict-head">
        <div>
          {!simplified && <p className="wm-ui-kicker">{isLead ? "Wingman's decision" : "Your selection"}</p>}
          <h2 id="wall-selected-title">{selected.title}</h2>
          {!simplified && <p className="vw-builder-verdict-family">{family?.label} · {family?.rationale}</p>}
          {/* The part numbers and the check below follow the build, so the
              title says which build they are rather than leaving a rep to
              infer it from a swapped SKU. */}
          {variantLabel ? (
            <p className="vw-builder-verdict-build" data-testid="videowall-selected-build">Ordering build: {variantLabel}</p>
          ) : null}
        </div>
        <span className="vw-builder-verdict-status">{isLead ? "Recommended" : simplified ? "Selected" : "Not the recommendation"}</span>
      </div>
      {!simplified && <p className="vw-builder-verdict-summary">{wallDecisionSummary(decision)}</p>}
      {aspectAdvice}

      {!isLead && decision.recommended ? (
        <div className="vw-builder-verdict-switch">
          <p>Wingman still recommends <strong>{decision.recommended.headline}</strong> for these answers.</p>
          <button type="button" onClick={() => onUse(decision.recommended!.option.id)}>Use the recommendation</button>
        </div>
      ) : null}

      {simplified && equipment}

      {simplified ? (
        <details className="vw-builder-checks-details">
          <summary><h3>Signal path and design rationale</h3></summary>
          {signalDetails}
        </details>
      ) : signalDetails}

      {/* A working checklist, not part of the pitch: folded to its count so the
          decision is not read through six warnings a rep needs at ordering time. */}
      <details className="vw-builder-checks-details">
        <summary>
          <h3>Confirm before ordering</h3>
          <span>{checks.length} checks</span>
        </summary>
        {orderingOptions}
        <ul className="vw-builder-checks">
          {checks.map((check) => <li key={check}>{check}</li>)}
        </ul>
        <div className="vw-builder-references">
          {selected.sources.map((item) => (
            <a key={item.url} href={item.url} target="_blank" rel="noreferrer">{item.label} ↗</a>
          ))}
        </div>
        <p className="vw-builder-note">Manufacturer references checked {WALL_RESEARCH_DATE}.</p>
      </details>

      {!simplified && equipment}

      {alternative && (simplified ? (
        <details className="vw-builder-checks-details">
          <summary><h3>Other compatible design</h3></summary>
          {alternative}
        </details>
      ) : alternative)}
    </section>
  );
}
