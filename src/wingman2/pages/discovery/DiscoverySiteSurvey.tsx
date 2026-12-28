import type { ReactNode, Ref } from "react";
import { DiscoverySiteConditions } from "./DiscoverySiteConditions";
import { DiscoverySurveySpaces } from "./DiscoverySurveySpaces";
import { RoomDimensionsFields } from "./RoomDimensionsFields";
import { plainDiscoveryOption } from "./discoveryPlainLanguage";
import {
  DISCOVERY_SITE_SURVEY_STATUS_OPTIONS,
  hasDiscoverySiteDetails,
  setDiscoverySiteSurveyStatus,
  type DiscoverySiteFieldId,
} from "./discoverySiteSurveyRules";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";
import type { DiscoveryRoomProfile } from "./discoveryQuestionResolver";

export type DiscoverySiteSurveyStatusOption = {
  value: string;
  label: string;
};

export type DiscoverySiteSurveyStatusProps = {
  answers: DiscoveryAnswers;
  options?: readonly DiscoverySiteSurveyStatusOption[];
  onSelect: (value: string) => void;
  headingLabel?: string;
  sectionId?: string;
  headingId?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  headingTabIndex?: number;
  headingProps?: Record<string, unknown>;
  pill?: ReactNode;
  description?: string;
  roomProfile?: DiscoveryRoomProfile;
  children?: ReactNode;
};

export function DiscoverySiteSurveyStatus({
  answers,
  options,
  onSelect,
  headingLabel = "Site survey",
  sectionId,
  headingId,
  headingRef,
  headingTabIndex,
  headingProps,
  pill,
  description = "Choose how the remaining site details will be checked and confirmed. Fields marked not applicable are left out for this room type.",
  roomProfile,
  children,
}: DiscoverySiteSurveyStatusProps) {
  const canonical: readonly DiscoverySiteSurveyStatusOption[] = options ?? DISCOVERY_SITE_SURVEY_STATUS_OPTIONS;
  const hasDetails = hasDiscoverySiteDetails(answers, roomProfile);
  return <section id={sectionId} className="wm-expert-survey-block wm-expert-survey-status"
    {...(headingId ? { "aria-labelledby": headingId } : { "aria-label": headingLabel })}>
    <header className="wm-expert-survey-block-head">
      <div>
        <h3 id={headingId} ref={headingRef} tabIndex={headingTabIndex} {...headingProps}>{headingLabel}</h3>
        <p>{description}</p>
      </div>
      {pill}
    </header>
    <div className="wm-room-wizard-options" role="group"
      {...(headingId ? { "aria-labelledby": headingId } : { "aria-label": headingLabel })}>
      {canonical.map(option => <button type="button" className="wm-room-wizard-option" key={option.value}
        data-answer-value={option.value} aria-pressed={selectedStatus(answers).includes(option.value)}
        disabled={option.value === "site-details-recorded" && !hasDetails}
        title={option.value === "site-details-recorded" && !hasDetails ? "Add a space, dimension or site detail first." : undefined}
        onClick={() => onSelect(option.value)}>
        <strong>{option.label}</strong>
      </button>)}
    </div>
    {children}
  </section>;
}

function selectedStatus(answers: DiscoveryAnswers): string[] {
  const raw = answers["site-survey"];
  return Array.isArray(raw) ? raw : raw ? [raw] : [];
}

export function DiscoverySiteSurvey({
  answers,
  notes,
  onChange,
  onNotesChange,
  idPrefix,
  plainStatusLabels = false,
  showStatus = true,
  showSpaces = true,
  dimensionsTitleId = `${idPrefix}-dimensions-title`,
  roomProfile,
  conditionFieldIds,
  scaleQuestion,
  onScaleChange,
  status,
  children,
}: {
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  onChange: (update: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
  onNotesChange: (update: (previous: DiscoveryNotes) => DiscoveryNotes) => void;
  idPrefix: string;
  plainStatusLabels?: boolean;
  showStatus?: boolean;
  showSpaces?: boolean;
  dimensionsTitleId?: string;
  roomProfile?: DiscoveryRoomProfile;
  conditionFieldIds?: readonly DiscoverySiteFieldId[];
  scaleQuestion?: DiscoveryQuestion;
  onScaleChange?: (value: string) => void;
  status?: Partial<DiscoverySiteSurveyStatusProps>;
  children?: ReactNode;
}) {
  const statusOptions = status?.options ?? (plainStatusLabels
    ? DISCOVERY_SITE_SURVEY_STATUS_OPTIONS.map(option => ({
      value: option.value,
      label: plainDiscoveryOption({ id: "site-survey" }, option).label,
    }))
    : DISCOVERY_SITE_SURVEY_STATUS_OPTIONS);
  const selectStatus = status?.onSelect ?? ((value: string) => onChange(previous => setDiscoverySiteSurveyStatus(previous, value)));
  const { options: _options, onSelect: _onSelect, children: statusChildren, ...statusProps } = status ?? {};
  return <>
    {showSpaces && <DiscoverySurveySpaces answers={answers} notes={notes} onChange={onChange} onNotesChange={onNotesChange}
      scaleQuestion={scaleQuestion} onScaleChange={onScaleChange} />}
    <section className="wm-expert-survey-block" aria-labelledby={dimensionsTitleId}>
      <header className="wm-expert-survey-block-head">
        <div>
          <h3 id={dimensionsTitleId}>Room dimensions and seating</h3>
          <p>Record sizes in metres when known. Leave a value blank until someone checks it.</p>
        </div>
      </header>
      <RoomDimensionsFields idPrefix={idPrefix} answers={answers} onChange={onChange} />
    </section>
    <DiscoverySiteConditions answers={answers} onChange={onChange} roomProfile={roomProfile} fieldIds={conditionFieldIds} />
    {children}
    {showStatus && <DiscoverySiteSurveyStatus
      answers={answers}
      {...statusProps}
      roomProfile={roomProfile ?? statusProps.roomProfile}
      options={statusOptions}
      onSelect={selectStatus}
    >{statusChildren}</DiscoverySiteSurveyStatus>}
  </>;
}
