import { useEffect, useId, useRef, useState } from "react";
import { discoveryScaleIsInferred, isStartingScaleNote, keepExplicitDiscoveryAnswer } from "./discoveryMarketContext";
import { DiscoveryInferredCoverageNotice } from "./DiscoveryInferredCoverageNotice";
import { getFullDiscoveryOptions } from "./discoveryQuestions";
import { wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import { updateDiscoverySiteDetails } from "./discoverySiteSurveyRules";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";

type Props = {
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  onChange: (update: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
  onNotesChange: (update: (previous: DiscoveryNotes) => DiscoveryNotes) => void;
  /** Expert shows the shared starting-coverage control here; Simplified shows it above the walk. */
  scaleQuestion?: DiscoveryQuestion;
  onScaleChange?: (value: string) => void;
};

const layoutFeatures = ["Divisible room", "Overflow space", "Outdoor area", "Multiple rooms or zones", "AV spans floors or buildings"];

export function DiscoverySurveySpaces({ answers, notes, onChange, onNotesChange, scaleQuestion, onScaleChange }: Props) {
  const selectedFeatures = wmDiscoveryNormaliseAnswerList(answers["physical-space-features"]);
  const [editingScale, setEditingScale] = useState(false);
  const roomSizeGroup = useRef<HTMLDivElement>(null);
  const roomSizeTitleId = useId();
  const roomSizeOptions = onScaleChange ? scaleQuestion?.options ?? [] : [];
  const showRoomSize = roomSizeOptions.length > 0;
  const roomSizeLabel = roomSizeOptions.find(option => option.value === answers.scale)?.label
    ?? getFullDiscoveryOptions("scale").find(option => option.value === answers.scale)?.label;
  // While coverage is inferred, the shared notice already states the assumption.
  const coverageNote = notes.scale && !(discoveryScaleIsInferred(answers) && isStartingScaleNote(notes.scale)) ? notes.scale : "";

  useEffect(() => {
    if (!editingScale) return;
    const target = roomSizeGroup.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?? roomSizeGroup.current?.querySelector<HTMLButtonElement>("button");
    target?.focus();
  }, [editingScale]);

  function setQuantity(id: "physical-space-count" | "room-occupancy", value: string) {
    if (value && (!Number.isInteger(Number(value)) || Number(value) <= 0)) return;
    onChange(previous => updateDiscoverySiteDetails(previous, current => (
      keepExplicitDiscoveryAnswer({ ...current, [id]: value }, id)
    )));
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
        <h3 id="expert-people-and-spaces" tabIndex={-1}>People and spaces</h3>
        <p>Set how many areas the AV covers and how many people use them.</p>
      </div>
    </header>
    {showRoomSize && (editingScale
      ? <div className="wm-expert-room-size" ref={roomSizeGroup}>
        <p className="wm-expert-room-size-title" id={roomSizeTitleId}>Room size</p>
        <div className="wm-room-wizard-options" role="group" aria-labelledby={roomSizeTitleId}>
          {roomSizeOptions.map(option => <button type="button" className="wm-room-wizard-option" key={option.value}
            data-answer-value={option.value} aria-pressed={answers.scale === option.value}
            onClick={() => onScaleChange?.(option.value)}>
            <strong>{option.label}</strong>
            {option.help && <small className="wm-ui-copy block">{option.help}</small>}
          </button>)}
        </div>
      </div>
      : discoveryScaleIsInferred(answers)
        ? <DiscoveryInferredCoverageNotice answers={answers} onChangeRoomSize={() => setEditingScale(true)} />
        : roomSizeLabel
          ? <p className="wm-expert-room-size-summary">Room size: <strong>{roomSizeLabel}</strong>.{" "}
            <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setEditingScale(true)}>Change room size</button>
          </p>
          : null)}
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
          onChange(previous => updateDiscoverySiteDetails(previous, current => {
            const selected = wmDiscoveryNormaliseAnswerList(current["physical-space-features"]);
            return {
              ...current,
              "physical-space-features": checked ? [...selected, feature] : selected.filter(item => item !== feature),
            };
          }));
        }} />
        {feature}
      </label>)}
    </fieldset>
    <label>Space and zone details
      <textarea value={String(answers["physical-space-notes"] ?? "")} placeholder="e.g. One open room with a movable partition. The overflow area is not in scope."
        onChange={event => onChange(previous => updateDiscoverySiteDetails(previous, current => ({ ...current, "physical-space-notes": event.target.value })))} />
    </label>
    {coverageNote && <details className="wm-expert-inherited-note">
      <summary>Coverage notes from earlier capture</summary>
      <label>Previously captured coverage notes
        <textarea value={coverageNote} onChange={event => {
          const value = event.target.value;
          onNotesChange(previous => ({ ...previous, scale: value }));
        }} />
      </label>
    </details>}
  </section>;
}
