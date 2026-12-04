import { wallFeedChoiceFor, wallFeedSelectionPatch } from "../../lib/wallFeeding";
import { wallFeedLayoutConflict, wallFeedWindowLimit, wallWindowsPerDisplay } from "../../lib/wallFeedCapabilities";
import type { WallRequirements } from "../../lib/videowallOptions";
import { wallWizardCompatibleLayouts, wallWizardLayoutIsSelected, wallWizardLayoutPatch } from "../../lib/videowallWizard";
import { VideowallConnectionOptions } from "./VideowallConnectionOptions";
import { VideowallSdvoeLayout } from "./VideowallSdvoeLayout";

/** The guided connection step: wall feed model, network and the box that carries it. */
export function VideowallFeedStep({
  requirements,
  onChange,
  onBack,
  onNext,
}: {
  requirements: WallRequirements;
  onChange: (patch: Partial<WallRequirements>) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const chosen = wallFeedChoiceFor(requirements);
  const feedPatch = chosen && chosen.key !== requirements.feedPath ? wallFeedSelectionPatch(chosen) : undefined;
  const configured = { ...requirements, ...feedPatch };
  const layouts = chosen ? wallWizardCompatibleLayouts(configured) : [];
  const activeLayout = !wallFeedLayoutConflict(configured)
    ? layouts.find(choice => wallWizardLayoutIsSelected(configured, choice))
    : undefined;
  const onlyLayout = layouts.length === 1 ? layouts[0] : undefined;
  const showLayouts = layouts.length > 1;

  return (
    <section className="vw-wizard-card" data-testid="videowall-wizard-step-feeding" aria-label="Connection">
      <VideowallConnectionOptions requirements={requirements} onChange={onChange} />
      {showLayouts && (
        <div className="vw-wizard-fieldset" role="group" aria-label="Source layout">
          <p className="vw-wizard-label">Source layout</p>
          {!activeLayout && <p className="vw-wizard-hint" role="status">Choose a layout supported by this connection.</p>}
          <div className="vw-wizard-options">
            {layouts.map(choice => (
              <button key={choice.key} type="button" aria-pressed={activeLayout?.key === choice.key}
                onClick={() => {
                  if (activeLayout?.key !== choice.key) onChange({ ...feedPatch, ...wallWizardLayoutPatch(choice) });
                }}>
                <strong>{choice.label}</strong><span>{choice.detail}</span>
              </button>
            ))}
          </div>
          {configured.feedPath === "nhd600" && activeLayout?.key === "custom-fixed" &&
            <VideowallSdvoeLayout requirements={configured} onChange={onChange} />}
        </div>
      )}
      {!showLayouts && configured.feedPath === "nhd600" && activeLayout?.key === "custom-fixed" &&
        <VideowallSdvoeLayout requirements={configured} onChange={onChange} />}
      {configured.feedPath === "nhd150" && (activeLayout ?? onlyLayout)?.key === "custom-floating" &&
        <div className="vw-builder-fields">
          <label>Floating windows
            <select value={configured.windows} onChange={event => onChange({ ...feedPatch, windows: Number(event.target.value) })}>
              {Array.from({ length: Math.max(0, wallFeedWindowLimit(configured, "floating") - 1) }, (_, index) => index + 2)
                .map(count => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
        </div>}
      {onlyLayout && !activeLayout && (
        <p className="vw-wizard-hint" role="status">This connection uses {onlyLayout.label.toLowerCase()}.</p>
      )}
      <div className="vw-wizard-nav">
        <button type="button" className="vw-wizard-secondary" onClick={onBack}>Back</button>
        <button type="button" className="vw-wizard-primary" disabled={(!activeLayout && !onlyLayout) ||
          (requirements.sources < 2 && (requirements.pictureGoal === "multiple" || wallWindowsPerDisplay(requirements) > 1))} onClick={() => {
          if (feedPatch || (onlyLayout && !activeLayout)) {
            onChange({ ...feedPatch, ...(onlyLayout && !activeLayout ? wallWizardLayoutPatch(onlyLayout) : undefined) });
          }
          onNext();
        }}>
          Continue to design
        </button>
      </div>
    </section>
  );
}
