import { wallFeedChoiceFor, wallFeedSelectionPatch } from "../../lib/wallFeeding";
import { wallFeedLayoutConflict } from "../../lib/wallFeedCapabilities";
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
      {onlyLayout && !activeLayout && (
        <p className="vw-wizard-hint" role="status">This connection uses {onlyLayout.label.toLowerCase()}.</p>
      )}
      <div className="vw-wizard-nav">
        <button type="button" className="vw-wizard-secondary" onClick={onBack}>Back</button>
        <button type="button" className="vw-wizard-primary" disabled={!activeLayout && !onlyLayout} onClick={() => {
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
