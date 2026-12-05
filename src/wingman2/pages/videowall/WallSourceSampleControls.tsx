import {
  wallSampleForSource, wallSourceSample, wallSourceSampleLabels, wallSourceSamples, wallSourceSampleSet,
  wallSourceSampleSets, type WallSourceSample,
} from "../../lib/wallSourceSamples";
import type { WallRequirements } from "../../lib/videowallOptions";
import { sampleSheetColumns, sampleSheetRows, wallSampleTile, wallSourceSampleSheets } from "./wallSourceSampleArtwork";

export function WallSourceSampleControls({ requirements, source, onChange }: {
  requirements: WallRequirements;
  source: number;
  onChange: (patch: Partial<WallRequirements>) => void;
}) {
  const set = wallSourceSampleSet(requirements.sourceSampleSet);
  const sample = source > 0 ? wallSampleForSource(source, requirements) : undefined;
  const roomDefault = source > 0 ? wallSampleForSource(source, { ...requirements, sourceSamples: undefined }) : undefined;

  function chooseSample(choice: WallSourceSample | undefined) {
    const sourceSamples = { ...requirements.sourceSamples };
    if (choice) sourceSamples[source] = choice;
    else delete sourceSamples[source];
    onChange({ sourceSamples });
  }

  return <fieldset>
    <legend>Sample content</legend>
    <label>
      Room or market
      <select value={set} onChange={event => onChange({ sourceSampleSet: wallSourceSampleSet(event.target.value) })}>
        {Object.entries(wallSourceSampleSets).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
      </select>
    </label>
    {roomDefault ? <>
      <label>
        { `Sample for source ${source}` }
        <select value={requirements.sourceSamples?.[source] ?? ""} onChange={event => {
          const value = event.target.value;
          chooseSample(wallSourceSample(value) ? value : undefined);
        }}>
          <option value="">{`Room default · ${wallSourceSampleLabels[roomDefault]}`}</option>
          {wallSourceSamples.map(id => <option key={id} value={id}>{wallSourceSampleLabels[id]}</option>)}
        </select>
      </label>
      <div className="vw-layout-sample-grid" role="group" aria-label="Suggested sample content"
        style={{ gridTemplateColumns: `repeat(${sampleSheetColumns}, minmax(0, 1fr))` }}>
        {wallSourceSampleSets[set].samples.slice(0, 6).map(id => {
          const { sheet, row, column } = wallSampleTile(id);
          return <button key={id} type="button" aria-label={wallSourceSampleLabels[id]} aria-pressed={id === sample}
            title={wallSourceSampleLabels[id]} onClick={() => chooseSample(id)}
            style={{
              backgroundImage: `url(${wallSourceSampleSheets[sheet]})`,
              backgroundPosition: `${column * 100 / (sampleSheetColumns - 1)}% ${row * 100 / (sampleSheetRows - 1)}%`,
              backgroundSize: `${sampleSheetColumns * 100}% ${sampleSheetRows * 100}%`,
              backgroundRepeat: "no-repeat",
            }} />;
        })}
      </div>
    </> : <p>Assign a source to the selected window to choose its sample.</p>}
  </fieldset>;
}
