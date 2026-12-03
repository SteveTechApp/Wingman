import { type WallRequirements } from "../../lib/videowallOptions";
import { wallFeedWindowLimit } from "../../lib/wallFeedCapabilities";

export function VideowallSdvoeLayout({ requirements, onChange }: {
  requirements: WallRequirements;
  onChange: (patch: Partial<WallRequirements>) => void;
}) {
  const windowLimit = wallFeedWindowLimit(requirements, "fixed");
  const custom = requirements.layout === "custom" && requirements.customMode === "fixed";

  return <>
    <p className="vw-wizard-hint">
      Each NetworkHD 600 decoder can show one full-screen source or compose up to {windowLimit} windows on its HDMI output.
      Sources can be reused across windows.
      Choose from copper NHD-600-TRX, fibre NHD-600-TRXF or the Dante/AES67 NHD-610 pair in the design.
    </p>
    {requirements.application === "led" && (
      <p className="vw-wizard-hint">
        One decoder can feed a single LED processor input. For a processor with several inputs, each decoder can supply its own composed feed.
      </p>
    )}
    {custom && windowLimit >= 2 && (
      <div className="vw-builder-fields">
        <label>
          Windows in the fixed layout
          <select
            value={requirements.windows >= 2 && requirements.windows <= windowLimit ? requirements.windows : ""}
            onChange={event => onChange({ windows: Number(event.target.value) })}
          >
            <option value="" disabled>Choose a window count</option>
            {Array.from({ length: windowLimit - 1 }, (_, index) => index + 2).map(windows =>
              <option key={windows} value={windows}>{windows}</option>
            )}
          </select>
        </label>
      </div>
    )}
  </>;
}
