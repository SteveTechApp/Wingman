import { useEffect, useRef, useState } from "react";
import { MAX_WALL_SOURCES, type WallRequirements } from "../../lib/videowallOptions";
import { FIXED_WINDOW_LIMIT, wallAllowsRepeatedSources, wallFeedLayoutConflict, wallFeedLayoutKey, wallFeedMatchesPictureGoal, wallFeedWindowLimit, wallLedProcessorInputCount, wallWindowsPerDisplay } from "../../lib/wallFeedCapabilities";
import { wallEditableWindowPosition, wallVisualLayout, wallWindowsInPaintOrder } from "../../lib/videowallVisual";
import { wallUsesFloatingWindows, wallWindowPlan, type WallWindowPosition } from "../../lib/wallWindowPlan";
import { wallSourceSamplePlan } from "../../lib/wallSourceSamples";
import { wallWizardCompatibleLayouts, wallWizardLayoutIsSelected, wallWizardLayoutPatch } from "../../lib/videowallWizard";
import { VideowallVisual } from "./VideowallVisual";
import { WallSourceSampleControls } from "./WallSourceSampleControls";

const positionFields = ["Left", "Top", "Width", "Height"] as const;

export function VideowallLayoutBuilder({ requirements, onChange }: {
  requirements: WallRequirements;
  onChange: (patch: Partial<WallRequirements>) => void;
}) {
  const [draft, setDraft] = useState<Partial<WallRequirements> | null>(null);
  const [selectedKey, setSelectedKey] = useState("");
  const [applied, setApplied] = useState(false);
  const editorRef = useRef<HTMLElement>(null);
  const launchRef = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  const editing = draft !== null;
  useEffect(() => {
    if (editing) {
      opened.current = true;
      editorRef.current?.focus();
    } else if (opened.current) launchRef.current?.focus();
  }, [editing]);

  if (!draft) return <>
    <div className="vw-layout-launch">
      <button ref={launchRef} type="button" className="vw-wizard-secondary" onClick={() => { setSelectedKey(""); setDraft({}); setApplied(false); }}>Explore layouts</button>
      {applied && <span role="status">Layout applied to the design.</span>}
    </div>
    <VideowallVisual requirements={requirements} onRequirementsChange={onChange} onMappingChange={mapping => onChange({ mapping })} />
  </>;

  const preview = { ...requirements, ...draft };
  const sourceCount = Math.max(0, Math.min(MAX_WALL_SOURCES, Math.floor(preview.sources) || 0));
  const layout = wallVisualLayout(preview);
  const selected = layout.windows.find(window => window.key === selectedKey) ?? layout.windows[0];
  const independent = preview.layout === "independent";
  const floating = wallUsesFloatingWindows(preview);
  const panelWindows = layout.windows.filter(window => window.panel === selected.panel);
  const layers = wallWindowsInPaintOrder(panelWindows);
  const selectedLayer = layers.findIndex(window => window.key === selected.key) + 1;
  const distinctOnWall = new Set(layout.windows.map(window => window.label).filter(Boolean)).size;
  const compatibleLayouts = wallWizardCompatibleLayouts({ ...preview, pictureGoal: undefined });
  const activeLayout = compatibleLayouts.find(choice => wallWizardLayoutIsSelected(preview, choice));
  const perDisplay = wallWindowsPerDisplay(preview);
  const windowLimit = wallFeedWindowLimit(preview, preview.customMode);
  const processorComposes = wallLedProcessorInputCount(preview) > 1;
  const canChangeDisplayCount = independent && (preview.network === "1g" || preview.network === "10g");
  const displayCounts = canChangeDisplayCount ? Array.from({ length: FIXED_WINDOW_LIMIT }, (_, index) => index + 1)
    .filter(count => count === 1 || (sourceCount >= 2 && wallFeedMatchesPictureGoal({ ...preview, windowsPerDisplay: count }, "multiview-per-panel"))) : [];

  function stage(patch: Partial<WallRequirements>) {
    setDraft(current => ({ ...current, ...patch }));
  }

  function positionWindow(key: string, position: WallWindowPosition) {
    setDraft(current => current && ({
      ...current,
      windowPositions: { ...(current.windowPositions ?? requirements.windowPositions), [key]: position },
    }));
  }

  function changeLayer(layer: number) {
    const order = layers.filter(window => window.key !== selected.key);
    order.splice(layer - 1, 0, selected);
    stage({ windowLayers: {
      ...preview.windowLayers,
      ...Object.fromEntries(order.map(({ key }, index) => [key, index + 1])),
    } });
  }

  function assignSource(source: number) {
    const next = { ...preview.windowSources };
    const reusable = (independent && preview.network === "10g") ||
      wallAllowsRepeatedSources(preview, wallFeedLayoutKey(preview.layout, preview.customMode));
    const other = source > 0 && !reusable && panelWindows.find(window => window.key !== selected.key && Number(window.label) === source);
    if (other) next[other.key] = Number(selected.label);
    next[selected.key] = source;
    stage({ windowSources: next });
  }

  const position = wallEditableWindowPosition(selected);
  const positionMaximums = [100 - position[2], 100 - position[3], 100 - position[0], 100 - position[1]];
  const hasChanges = Object.keys(draft).length > 0;
  const changedLayout = draft.layout !== undefined || draft.windows !== undefined || draft.windowsPerDisplay !== undefined;
  const incompatible = changedLayout && wallFeedLayoutConflict(preview);

  return <section ref={editorRef} tabIndex={-1} className="vw-layout-builder" aria-label="Wall layout editor">
    <VideowallVisual requirements={preview} windowEditor={{
      selectedKey: selected.key, onSelect: setSelectedKey, onPositionChange: floating ? positionWindow : undefined,
    }} />
    <aside className="vw-layout-controls">
      <header>
        <h2>Explore layouts</h2>
        <p role="status">{sourceCount} sources available · {distinctOnWall} on screen</p>
        {floating && <p>Drag windows to move them. Drag the selected window’s corner to resize it.</p>}
      </header>
      {independent ? canChangeDisplayCount && <label>
        Windows on each display
        <select value={perDisplay} onChange={event => {
          const windowsPerDisplay = Number(event.target.value);
          stage({ windowsPerDisplay, feedPath: windowsPerDisplay > 1 ? "multiview-per-panel" : "avoip-per-panel",
            networkHdDisplayGroups: undefined, pictureGoal: "independent" });
        }}>
          {!displayCounts.includes(perDisplay) && <option value={perDisplay}>{perDisplay}</option>}
          {displayCounts.map(count => <option key={count} value={count}>{count}</option>)}
        </select>
      </label> : compatibleLayouts.length > 1 && <label>
        Layout
        <select value={activeLayout?.key ?? ""} onChange={event => {
          const choice = compatibleLayouts.find(item => item.key === event.target.value);
          if (choice) stage({ ...wallWizardLayoutPatch(choice), pictureGoal: choice.value === "single" ? "single" : "multiple" });
        }}>
          {!activeLayout && <option value="" disabled>Current layout</option>}
          {compatibleLayouts.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}
        </select>
      </label>}
      {preview.layout === "custom" && !processorComposes && windowLimit >= 2 && <label>
        Windows
        <select value={preview.windows} onChange={event => stage({ windows: Number(event.target.value) })}>
          {Array.from({ length: windowLimit - 1 }, (_, index) => index + 2).map(count => <option key={count} value={count}>{count}</option>)}
        </select>
      </label>}
      <fieldset>
        <legend>{floating ? "Selected window" : "Source assignment"}</legend>
        {independent && <label>
          Display
          <select value={selected.panel} onChange={event => {
            const window = layout.windows.find(item => item.panel === Number(event.target.value));
            if (window) setSelectedKey(window.key);
          }}>
            {Array.from({ length: layout.panels }, (_, index) => <option key={index} value={index}>Display {index + 1}</option>)}
          </select>
        </label>}
        {panelWindows.length > 1 && <label>
          Window
          <select value={selected.key} onChange={event => setSelectedKey(event.target.value)}>
            {panelWindows.map(window => <option key={window.key} value={window.key}>Window {window.slot + 1}</option>)}
          </select>
        </label>}
        <label>
          Source for this window
          <select value={Number(selected.label)} onChange={event => assignSource(Number(event.target.value))}>
            <option value={0}>No source assigned</option>
            {Array.from({ length: sourceCount }, (_, index) => index + 1).map(source =>
              <option key={source} value={source}>{source} · Source {source}</option>)}
          </select>
        </label>
        {floating && layers.length > 1 && <label>
          Layer
          <select value={selectedLayer} onChange={event => changeLayer(Number(event.target.value))}>
            {layers.map((_, index) => <option key={index} value={index + 1}>
              {index + 1}{index === 0 ? " · Back" : index === layers.length - 1 ? " · Front" : ""}
            </option>)}
          </select>
        </label>}
      </fieldset>
      <WallSourceSampleControls requirements={preview} source={Number(selected.label)} onChange={stage} />
      {(!processorComposes && (preview.layout === "custom" || floating)) && <details>
        <summary>Window position and size</summary>
        <div className="vw-layout-sliders">
          {positionFields.map((field, index) => <label key={field}>
            <span>{field} <output>{position[index]}%</output></span>
            <input type="range" aria-label={`${field} (%)`} min={index < 2 ? 0 : 1} max={positionMaximums[index]}
              step={1} value={position[index]} onChange={event => {
                const next: WallWindowPosition = [...position];
                next[index] = Number(event.target.value);
                positionWindow(selected.key, next);
              }} />
          </label>)}
        </div>
      </details>}
      {incompatible && <p role="status">This layout needs a different connection. Choose a compatible layout before applying.</p>}
      <div className="vw-layout-actions">
        <button type="button" className="vw-wizard-secondary" onClick={() => setDraft(null)}>Cancel</button>
        <button type="button" className="vw-wizard-primary" disabled={!hasChanges || incompatible}
          onClick={() => {
            onChange({ ...draft, ...wallWindowPlan(preview), ...wallSourceSamplePlan(preview) });
            setDraft(null);
            setApplied(true);
          }}>Apply layout</button>
      </div>
    </aside>
  </section>;
}
