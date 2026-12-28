import { useState } from "react";
import type { DiscoveryAnswers } from "./discoveryTypes";
import {
  DISCOVERY_SITE_BY_OTHERS,
  DISCOVERY_SITE_BY_OTHERS_DETAILS,
  DISCOVERY_SITE_CONDITION_COUNT,
  DISCOVERY_SITE_FIELDS,
  DISCOVERY_SITE_SECTIONS,
  DISCOVERY_SITE_UNKNOWN,
  discoverySiteSurveyApplicability,
  readDiscoverySiteValue,
  updateDiscoverySiteFieldAnswer,
  type DiscoverySiteField,
  type DiscoverySiteFieldId,
} from "./discoverySiteSurveyRules";
import type { DiscoveryRoomProfile } from "./discoveryQuestionResolver";

export { DISCOVERY_SITE_BY_OTHERS, DISCOVERY_SITE_CONDITION_COUNT, DISCOVERY_SITE_UNKNOWN };

export function DiscoverySiteConditions({
  answers,
  onChange,
  compact = false,
  fieldIds,
  excludeFieldIds,
  singleField = false,
  roomProfile,
}: {
  answers: DiscoveryAnswers;
  onChange: (updater: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
  compact?: boolean;
  fieldIds?: readonly DiscoverySiteFieldId[];
  excludeFieldIds?: readonly DiscoverySiteFieldId[];
  singleField?: boolean;
  roomProfile?: DiscoveryRoomProfile;
}) {
  const [activeFieldIndex, setActiveFieldIndex] = useState(0);
  const applicability = discoverySiteSurveyApplicability(answers, roomProfile);
  const applicabilityById = new Map(applicability.fields.map(item => [item.field.id, item]));
  const selectedFields = fieldIds
    ? fieldIds.map(id => DISCOVERY_SITE_FIELDS.find(field => field.id === id)).filter((field): field is DiscoverySiteField => Boolean(field))
    : DISCOVERY_SITE_FIELDS.filter(field => !excludeFieldIds?.includes(field.id));
  const singleFields = singleField
    ? selectedFields.filter(field => applicabilityById.get(field.id)?.applies ?? true)
    : selectedFields;
  const navigableFields = singleFields.length ? singleFields : selectedFields;
  const safeFieldIndex = Math.min(activeFieldIndex, Math.max(0, navigableFields.length - 1));
  const update = (id: string, value: string) => onChange(previous => updateDiscoverySiteFieldAnswer(previous, id, value));

  function renderField(field: DiscoverySiteField, state: { applies: boolean; reason?: string } = { applies: true }) {
    const value = readDiscoverySiteValue(answers[field.id]);
    const unknown = value.status === "unknown";
    const byOthers = value.status === "by-others";
    const hasRecorded = value.status === "recorded" || byOthers || unknown;
    if (!state.applies && !hasRecorded) {
      return <div className="wm-site-condition is-not-applicable" key={field.id}>
        <strong>{field.label}</strong>
        <p className="wm-ui-copy">{`Not applicable: ${state.reason}`}</p>
      </div>;
    }
    return <div className={`wm-site-condition ${!state.applies ? "is-not-applicable" : ""}`} key={field.id}>
      <label htmlFor={field.id}>{field.label}
        <textarea id={field.id} value={unknown ? "" : value.detail} placeholder={field.placeholder}
          onChange={event => {
            const nextDetail = event.target.value;
            update(field.id, byOthers ? nextDetail.trim() ? `${DISCOVERY_SITE_BY_OTHERS_DETAILS}${nextDetail}` : DISCOVERY_SITE_BY_OTHERS : nextDetail);
          }} disabled={unknown} />
      </label>
      {!state.applies && <p className="wm-ui-copy">{`Not applicable: ${state.reason}`}</p>}
      <div className="wm-site-condition-status" role="group" aria-label={`${field.label} status`}>
        <button type="button" className="wm-site-condition-unknown" aria-pressed={unknown}
          onClick={() => update(field.id, unknown ? "" : DISCOVERY_SITE_UNKNOWN)}>
          {unknown ? "Marked for site survey" : "Not known yet"}
        </button>
        <button type="button" aria-pressed={byOthers}
          onClick={() => update(field.id, byOthers ? "" : DISCOVERY_SITE_BY_OTHERS)}>
          By others
        </button>
      </div>
    </div>;
  }

  const applicableSelectedFields = selectedFields.filter(field => applicabilityById.get(field.id)?.applies ?? true);
  const notApplicableSelectedFields = selectedFields.filter(field => !(applicabilityById.get(field.id)?.applies ?? true));

  return <section className={`wm-site-conditions ${compact ? "is-compact" : ""}`} aria-label="Room and site conditions">
    <header>
      <h3>Room and site conditions</h3>
      <p>Capture what is known about the building. Anything not surveyed can stay open.
        {applicability.knownRoomType && applicability.roomTypeLabel ? ` Fields are set for ${applicability.roomTypeLabel}.` : ""}
      </p>
    </header>
    {singleField || fieldIds ? (
      <div className="wm-site-conditions-grid">
        {(singleField ? [navigableFields[safeFieldIndex]] : selectedFields).map(field => field
          ? renderField(field, applicabilityById.get(field.id) ?? { applies: true })
          : null)}
      </div>
    ) : DISCOVERY_SITE_SECTIONS.map(section => {
      const sectionFields = applicableSelectedFields.filter(field => field.section === section.id);
      if (!sectionFields.length) return null;
      const recorded = sectionFields.filter(field => readDiscoverySiteValue(answers[field.id]).status !== "empty").length;
      return <details key={section.id} className="wm-site-conditions-section">
        <summary>{section.label}{recorded > 0 && <span>{recorded} of {sectionFields.length} noted</span>}</summary>
        <div className="wm-site-conditions-grid">
          {sectionFields.map(field => renderField(field, applicabilityById.get(field.id) ?? { applies: true }))}
        </div>
      </details>;
    })}
    {!singleField && !fieldIds && notApplicableSelectedFields.length > 0 && (
      <section className="wm-site-conditions-not-applicable" aria-label="Site fields not applicable to this room type">
        <h4>Not applicable for {applicability.roomTypeLabel || "this room type"}</h4>
        <p className="wm-ui-copy">These fields are left out for this room type. Recorded values stay available if you need them.</p>
        <div className="wm-site-conditions-grid">
          {notApplicableSelectedFields.map(field => renderField(field, applicabilityById.get(field.id) ?? { applies: false, reason: "Not needed for this room type." }))}
        </div>
      </section>
    )}
    {singleField && <nav className="wm-expert-question-navigation" aria-label="Site survey field navigation">
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={safeFieldIndex === 0}
        onClick={() => setActiveFieldIndex(Math.max(0, safeFieldIndex - 1))}>Previous field</button>
      <span>Field {safeFieldIndex + 1} of {navigableFields.length}</span>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={safeFieldIndex >= navigableFields.length - 1}
        onClick={() => setActiveFieldIndex(Math.min(navigableFields.length - 1, safeFieldIndex + 1))}>Next field</button>
    </nav>}
  </section>;
}
