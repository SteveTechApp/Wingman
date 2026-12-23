import { applyRecordedSiteCoverage, keepExplicitDiscoveryAnswer } from "./discoveryMarketContext";
import { wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import type { DiscoveryAnswers, DiscoveryNotes } from "./discoveryTypes";

type Props = {
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  onChange: (update: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
  onNotesChange: (update: (previous: DiscoveryNotes) => DiscoveryNotes) => void;
};

const layoutFeatures = ["Divisible room", "Overflow space", "Outdoor area", "Multiple rooms or zones", "AV spans floors or buildings"];

export function DiscoverySurveySpaces({ answers, notes, onChange, onNotesChange }: Props) {
  const selectedFeatures = wmDiscoveryNormaliseAnswerList(answers["physical-space-features"]);
  function setQuantity(id: "physical-space-count" | "room-occupancy", value: string) {
    if (value && (!Number.isInteger(Number(value)) || Number(value) <= 0)) return;
    onChange(previous => {
      const next = keepExplicitDiscoveryAnswer({ ...previous, [id]: value }, id);
      return id === "physical-space-count" ? applyRecordedSiteCoverage(next) : next;
    });
    const noteId = id === "physical-space-count" ? "scale" : id;
    const note = notes[noteId];
    if (note?.startsWith("Starting")) onNotesChange(previous => {
      const remaining = { ...previous };
      delete remaining[noteId];
      return remaining;
    });
  }

  return <section className="wm-expert-layout-facts" aria-labelledby="expert-people-and-spaces">
    <header className="wm-expert-survey-block-head">
      <div>
        <h3 id="expert-people-and-spaces">People and spaces</h3>
        <p>Set how many areas the AV covers and how many people use them.</p>
      </div>
    </header>
    <div className="wm-room-wizard-fields">
      <label>Number of spaces or zones
        <input type="number" min="1" step="1" value={String(answers["physical-space-count"] ?? "")}
          onChange={event => setQuantity("physical-space-count", event.target.value)} />
      </label>
      <label>{notes["room-occupancy"]?.startsWith("Starting estimate") ? "Expected number of people (starting estimate)" : "Expected number of people"}
        <input type="number" min="1" step="1" value={String(answers["room-occupancy"] ?? "")}
          onChange={event => setQuantity("room-occupancy", event.target.value)} />
        {notes["room-occupancy"] && <small>{notes["room-occupancy"]}</small>}
      </label>
    </div>
    <fieldset className="wm-expert-space-features">
      <legend>Layout and coverage</legend>
      {layoutFeatures.map(feature => <label key={feature}>
        <input type="checkbox" checked={selectedFeatures.includes(feature)} onChange={event => {
          const checked = event.target.checked;
          onChange(previous => {
            const current = wmDiscoveryNormaliseAnswerList(previous["physical-space-features"]);
            const next = {
              ...previous,
              "physical-space-features": checked ? [...current, feature] : current.filter(item => item !== feature),
            };
            return feature === "Multiple rooms or zones" || feature === "AV spans floors or buildings"
              ? applyRecordedSiteCoverage(next) : next;
          });
        }} />
        {feature}
      </label>)}
    </fieldset>
    <label>Space and zone details
      <textarea value={String(answers["physical-space-notes"] ?? "")} placeholder="e.g. One open room with a movable partition. The overflow area is not in scope."
        onChange={event => onChange(previous => ({ ...previous, "physical-space-notes": event.target.value }))} />
    </label>
    {notes.scale && <details className="wm-expert-inherited-note">
      <summary>Coverage notes from earlier capture</summary>
      <label>Previously captured coverage notes
        <textarea value={notes.scale} onChange={event => {
          const value = event.target.value;
          onNotesChange(previous => ({ ...previous, scale: value }));
        }} />
      </label>
    </details>}
  </section>;
}
