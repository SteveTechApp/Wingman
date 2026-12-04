import { Columns2, Grid2X2, PanelsTopLeft } from "lucide-react";
import type { WallRequirements } from "../../lib/videowallOptions";
import { FIXED_WINDOW_LIMIT, wallWindowsPerDisplay } from "../../lib/wallFeedCapabilities";

export function VideowallPictureGoal({ requirements, onChange }: {
  requirements: WallRequirements;
  onChange: (patch: Partial<WallRequirements>) => void;
}) {
  const lcd = requirements.application.startsWith("lcd");
  const application = requirements.application === "lcd-direct" ? "lcd-loop" : requirements.application;
  const current = requirements.layout === "independent" ? "independent" : requirements.layout === "single" ? "single" : "multiple";
  const perDisplay = current === "independent";
  const windowsPerDisplay = wallWindowsPerDisplay(requirements);
  const floating = requirements.customMode === "floating" && (current === "multiple" ? requirements.layout === "custom" : windowsPerDisplay > 1);
  const multiview = current === "multiple" || windowsPerDisplay > 1;
  const choices = [
    { key: "single", title: "One picture fills the wall", detail: "Show one source across the whole surface. Switch to another source when needed.", Icon: PanelsTopLeft,
      patch: { application, layout: "single", windows: 1 } },
    { key: "multiple", title: "Several pictures share the wall", detail: requirements.application === "led"
      ? "Show several sources at once. The LED processor can compose the picture when it supports multiple HDMI inputs."
      : "Combine several sources into one picture before it reaches the LCD loop or projector.", Icon: Columns2,
      patch: { application, layout: "split", windows: 2 } },
    ...(lcd ? [{ key: "independent", title: "Each screen gets its own feed", detail: "Drive each LCD at its required output resolution. Show one source or compose several windows on each screen.", Icon: Grid2X2,
      patch: { application: "lcd-direct", layout: "independent", windows: requirements.rows * requirements.columns } } as const] : []),
  ] as const;
  return <>
    <div className="vw-wizard-options" role="group" aria-label="Picture on the wall">
    {choices.map(({ key, title, detail, Icon, patch }) => (
      <button key={key} type="button" aria-pressed={current === key} data-testid={`videowall-picture-goal-${key}`}
        onClick={() => {
          if (requirements.pictureGoal === key) return;
          onChange({ ...patch, pictureGoal: key, feedPath: undefined, multiviewSelected: false,
            networkHdDisplayGroups: undefined, windowsPerDisplay: undefined,
            displayRefresh: key === "independent" ? requirements.displayRefresh : undefined, customMode: "fixed" });
        }}>
        <Icon aria-hidden="true" size={24} />
        <strong>{title}</strong>
        <span>{detail}</span>
      </button>
    ))}
    </div>
    {(perDisplay || multiview) && <div className="vw-builder-fields">
      {perDisplay && <>
        <label>
          Windows on each display
          <select value={windowsPerDisplay} onChange={event => onChange({
            pictureGoal: "independent", windowsPerDisplay: Number(event.target.value), feedPath: undefined,
            networkHdDisplayGroups: undefined,
          })}>
            {Array.from({ length: FIXED_WINDOW_LIMIT }, (_, index) => index + 1).map(count =>
              <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <label>
          Display feed refresh rate
          <select value={requirements.displayRefresh ?? ""} onChange={event => onChange({
            displayRefresh: event.target.value ? Number(event.target.value) as 30 | 60 : undefined,
          })}>
            <option value="">Confirm later</option>
            <option value={30}>30 Hz</option>
            <option value={60}>60 Hz</option>
          </select>
        </label>
      </>}
      {multiview && <label>
        How are windows arranged?
        <select value={floating ? "floating" : "fixed"} onChange={event => {
          const customMode = event.target.value === "floating" ? "floating" : "fixed";
          onChange(perDisplay
            ? { pictureGoal: "independent", customMode, feedPath: undefined }
            : { pictureGoal: "multiple", customMode, feedPath: undefined, layout: customMode === "floating" ? "custom" : "split", windows: 2,
              ...(customMode === "floating" && requirements.application === "led" ? { ledProcessorInputs: 1 } : {}) });
        }}>
          <option value="fixed">Preset or recalled layout</option>
          <option value="floating">Move and resize windows live</option>
        </select>
      </label>}
    </div>}
    {multiview && requirements.sources < 2 && <p role="status" className="vw-wizard-hint">Multiview needs at least two sources. Review the source count in Sources.</p>}
  </>;
}
