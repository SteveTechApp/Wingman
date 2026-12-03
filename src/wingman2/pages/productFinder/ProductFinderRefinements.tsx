import type { Dispatch, SetStateAction } from "react";
import { Cable, Check } from "lucide-react";
import { finderConnectionLabels, type FinderConnection } from "./productFinderRanking";
import type { FinderFeatureAnswers, FinderFeatureQuestion } from "./productFinderFeatures";
import { ProductFinderRequirements } from "./ProductFinderRequirements";
import { splitterRequirementFields, type SplitterAnswers } from "./productFinderSplitter";

export function ProductFinderRefinements({
  splitterWorkflow,
  splitterAnswers,
  setSplitterAnswers,
  availableConnections,
  connections,
  setConnections,
  connectionIcons,
  visibleRequirements,
  featureAnswers,
  setFeatureAnswers,
  hasSplitterRequirements,
  groupRequirements,
  matchingCandidates,
}: {
  splitterWorkflow: boolean;
  splitterAnswers: SplitterAnswers;
  setSplitterAnswers: Dispatch<SetStateAction<SplitterAnswers>>;
  availableConnections: FinderConnection[];
  connections: FinderConnection[];
  setConnections: Dispatch<SetStateAction<FinderConnection[]>>;
  connectionIcons: Record<FinderConnection, typeof Cable>;
  visibleRequirements: FinderFeatureQuestion[];
  featureAnswers: FinderFeatureAnswers;
  setFeatureAnswers: Dispatch<SetStateAction<FinderFeatureAnswers>>;
  hasSplitterRequirements: boolean;
  groupRequirements: string[];
  matchingCandidates: number;
}) {
  return (
    <details className="wm-product-finder-refinements">
      <summary className="cursor-pointer font-bold">Refine matches</summary>
      {splitterWorkflow ? <fieldset>
        <legend className="text-sm font-bold">HDMI splitter requirements</legend>
        <div className="wm-product-finder-requirements-grid">
          {splitterRequirementFields.map(({ id, label, options }) => <label key={id} className="wm-product-finder-field text-sm">
            {label}
            <select className="wm-ui-input w-full" value={splitterAnswers[id] ?? ""}
              onChange={(event) => setSplitterAnswers((current) => ({ ...current, [id]: event.target.value }))}>
              <option value="">No requirement specified</option>
              {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>)}
        </div>
      </fieldset> : null}
      {availableConnections.length ? <fieldset>
        <legend className="text-sm font-bold">Optional connection priorities</legend>
        <div className="wm-product-finder-connection-grid">
          {availableConnections.map((connection) => {
            const selected = connections.includes(connection);
            const Icon = connectionIcons[connection];
            return <button key={connection} type="button" aria-pressed={selected}
              className="wm-product-finder-connection"
              onClick={() => setConnections((current) => selected ? current.filter((item) => item !== connection) : [...current, connection])}>
              <Icon size={15} aria-hidden="true" />
              <span className="wm-product-finder-connection-label">{finderConnectionLabels[connection]}</span>
              <span className="wm-product-finder-connection-state" aria-hidden="true">{selected ? <Check size={13} /> : null}</span>
            </button>;
          })}
        </div>
      </fieldset> : null}
      <ProductFinderRequirements
        questions={visibleRequirements} answers={featureAnswers} collapsed={splitterWorkflow}
        onChange={(id, values) => setFeatureAnswers((current) => ({ ...current, [id]: values }))} />
      {hasSplitterRequirements || groupRequirements.length > 0 ? <p className="wm-ui-copy text-sm" role="status">
        {matchingCandidates === 1 ? "1 model matches these requirements." : `${matchingCandidates} models match these requirements.`}
      </p> : null}
    </details>
  );
}
