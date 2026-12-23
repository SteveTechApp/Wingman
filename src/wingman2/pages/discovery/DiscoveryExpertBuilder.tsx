import { routeCatalogByKey } from "../../app/routeCatalog";
import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { DiscoveryInputQuestion, hasFocusedAnswer } from "./DiscoveryInputQuestion";
import { derivedDiscoveryDisplayFeeds, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import { listedDiscoverySourceCount } from "../../lib/discoverySourceCount";
import type { DiscoveryDecisionIssue } from "../../lib/discoveryDecisionIntegrity";
import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type Ref, type SetStateAction } from "react";
import { EquipmentLibraryPanel } from "../../components/EquipmentLibraryPanel";
import { addEquipmentToRoom } from "../../lib/equipmentLibrary";
import type { ProjectTopology } from "../../lib/projectTopology";
import { RoomCableBoard } from "./RoomCableBoard";
import { RoomCablePlanning } from "./RoomCablePlanning";
import { RoomConnectionsEditor } from "./RoomConnectionsEditor";
import { RoomEndpointEditor } from "./RoomEndpointEditor";
import { DiscoveryRoomLocations } from "./DiscoveryRoomLocations";
import { DiscoveryDeviceConnections } from "./DiscoveryDeviceConnections";
import { DISCOVERY_SITE_UNKNOWN, DiscoverySiteConditions } from "./DiscoverySiteConditions";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";
import { getOptionLabel, getQuestionView, isUnknownDiscoveryValue, wmDiscoveryAnswerToText, wmDiscoveryHasAnswer, wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import { DISPLAY_ROLES_QUESTION } from "../../lib/discoveryDisplayRoles";
import { DiscoveryDisplayRoleQuantities } from "./DiscoveryDisplayRoleQuantities";
import { applyExactQuantity, updateOperationalAnswer } from "./operationalDiscovery";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import { answerReviewFallbackProps } from "./useAnswerReviewFocus";
import { DiscoveryCaptureSuggestion } from "./DiscoveryCaptureSuggestion";
import { DiscoveryExactQuantity, displayQuantityBands } from "./DiscoveryExactQuantity";
import { RoomDecisionReading } from "../../components/RoomDecisionReading";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { RoomDimensionsFields, roomDimensionsSummary } from "./RoomDimensionsFields";
import { appendTranscriptNote, VoiceRequestCapture } from "../../components/VoiceRequestCapture";
import { DiscoverySurveySpaces } from "./DiscoverySurveySpaces";
import { getFullDiscoveryOptions, isLegacyHiddenQuestion } from "./discoveryQuestions";
import { getExpertSurveySections, type ExpertSurveySectionId } from "./expertDiscoverySurvey";


// Setting an exact quantity records the corresponding governed choice so
// dependent questions see the same scope as the equipment count.
const exactQuantities: Record<string, { field: string; label: string; bands: Array<[number, string]> }> = {
  sources: { field: "source-count-exact", label: "Exact number of inputs", bands: [[1, "one-source"], [4, "two-four-sources"], [8, "five-eight-sources"], [256, "nine-plus-sources"]] },
  displays: { field: "display-count-exact", label: "Exact number of video feed endpoints", bands: displayQuantityBands },
  "uc-camera-count": { field: "camera-count-exact", label: "Exact number of cameras", bands: [[1, "one-camera"], [2, "two-cameras"], [4, "three-four-cameras"], [256, "five-plus-cameras"]] },
  "uc-microphone-count": { field: "microphone-feed-count-exact", label: "Exact number of microphone feeds", bands: [[1, "one-microphone-feed"], [4, "two-four-microphone-feeds"], [8, "five-eight-microphone-feeds"], [256, "nine-plus-microphone-feeds"]] },
};

type Props = {
  questions: DiscoveryQuestion[];
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  confirmed: Record<string, boolean>;
  topology: ProjectTopology;
  issues: DiscoveryDecisionIssue[];
  roomContext?: ReactNode;
  projectDetails?: ReactNode;
  displayTools?: ReactNode;
  audioSummary?: ReactNode;
  onOpenRoomBuilder?: () => void;
  onAnswersChange: Dispatch<SetStateAction<DiscoveryAnswers>>;
  onReviewAnswer?: ReviewDiscoveryAnswer;
  onNotesChange: Dispatch<SetStateAction<DiscoveryNotes>>;
  onConfirm: (id: string, confirmed: boolean) => void;
  onTopologyChange: (next: ProjectTopology) => void;
  onSave: () => void;
  savePending?: boolean;
  onExport: () => void;
  onReviewDrawings?: () => void;
  onContinue: () => void;
  savedMessage: string;
  initialQuestionId?: string;
  followUp?: { onReturn: () => void; onNext?: () => void };
  onConfirmCaptureSuggestion: (questionId: string, values: string[], confidence?: "high" | "matched" | "low") => void;
};

export function DiscoveryExpertBuilder(props: Props) {
  const { questions, answers, notes, confirmed, topology } = props;
  const followUpPanel = useRef<HTMLElement>(null);
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const lastAnchor = useRef<string | undefined>(undefined);
  const isFollowUp = Boolean(props.followUp);
  const [cursor, setCursor] = useState<{ sectionId: ExpertSurveySectionId; questionId?: string }>({
    sectionId: "site",
  });
  const previousCursor = useRef(cursor);
  const sections = useMemo(() => getExpertSurveySections(questions), [questions]);
  const active = sections.find(section => section.id === cursor.sectionId) ?? sections[0];
  const activeSection = active.id;
  const activeIndex = Math.max(0, sections.findIndex(section => section.id === activeSection));
  const totalQuestions = sections.reduce((sum, section) => sum + section.rows.length, 0);
  const answeredQuestions = sections.reduce((sum, section) => sum + section.rows.filter(question => expertHasAnswer(question, answers)).length, 0);

  useEffect(() => {
    if (isFollowUp) followUpPanel.current?.focus();
  }, [isFollowUp, props.initialQuestionId]);
  useEffect(() => {
    const id = props.initialQuestionId;
    if (isFollowUp || lastAnchor.current === id) return;
    if (!id) {
      lastAnchor.current = undefined;
      return;
    }
    if (id === "opportunity" && props.roomContext) {
      lastAnchor.current = id;
      document.getElementById("expert-room-use")?.focus();
      return;
    }
    if (id === "scale") {
      lastAnchor.current = id;
      setCursor({ sectionId: "site", questionId: "site-survey" });
      return;
    }
    const section = sections.find(candidate => candidate.rows.some(question => question.id === id));
    if (!section) return;
    lastAnchor.current = id;
    setCursor({ sectionId: section.id, questionId: id });
  }, [isFollowUp, props.initialQuestionId, props.roomContext, sections]);
  useEffect(() => {
    const previous = previousCursor.current;
    if (previous === cursor) return;
    previousCursor.current = cursor;
    const target = cursor.questionId ? questionHeading.current ?? sectionHeading.current : sectionHeading.current;
    target?.focus();
  }, [cursor]);
  const application = wmDiscoveryAnswerToText(answers.opportunity);
  const roomUse = wmDiscoveryAnswerToText(answers["market-application"])
    || getFullDiscoveryOptions("opportunity").find(option => option.value === answers.opportunity && option.value !== "not-sure")?.label;
  const roomScale = getFullDiscoveryOptions("scale").find(option => option.value === answers.scale && option.value !== "unknown-scale")?.label;
  const commissioningQuestion = questions.find(question => question.id === "commissioning");
  const commissioning = commissioningQuestion && expertHasAnswer(commissioningQuestion, answers)
    ? getOptionLabel(commissioningQuestion, answers.commissioning, application) : "";
  const roomSummary = [
    roomUse && `Use: ${roomUse}`,
    roomScale && `Coverage: ${roomScale}`,
    answers["physical-space-count"] && `Spaces or zones: ${String(answers["physical-space-count"])}`,
    answers["room-occupancy"] && `${String(answers["room-occupancy"])} people`,
    roomDimensionsSummary(answers) && `Room: ${roomDimensionsSummary(answers)}`,
  ].filter(Boolean) as string[];
  const roomDecision = deriveDiscoveryRoomDecision(answers);

  const selectOption = (question: DiscoveryQuestion, value: string) => {
    const update = (previous: DiscoveryAnswers) => updateOperationalAnswer(previous, question, value);
    const afterApply = () => props.onConfirm(question.id, false);
    if (props.onReviewAnswer) props.onReviewAnswer(question.id, update, afterApply);
    else {
      props.onAnswersChange(update);
      afterApply();
    }
  };
  function open(sectionId: ExpertSurveySectionId, questionId?: string) {
    setCursor({ sectionId, questionId });
  }

  function updateSiteSurvey(update: (previous: DiscoveryAnswers) => DiscoveryAnswers) {
    props.onAnswersChange(previous => {
      const next = update(previous);
      const status = next["site-survey"];
      if (status && status !== "site-details-recorded") return next;
      const hasSpaceFacts = ["physical-space-count", "room-occupancy", "physical-space-features", "physical-space-notes"]
        .some(id => wmDiscoveryHasAnswer(next[id]));
      const hasDetails = hasSpaceFacts || Boolean(roomDimensionsSummary(next)) || Object.entries(next).some(([id, value]) => {
        const detail = String(value).trim();
        return id.startsWith("site-") && id !== "site-survey" && detail
          && detail !== DISCOVERY_SITE_UNKNOWN && !/^By others(?:[.:]|$)/i.test(detail);
      });
      if (hasDetails) return { ...next, "site-survey": "site-details-recorded" };
      const remaining = { ...next };
      delete remaining["site-survey"];
      return remaining;
    });
    props.onConfirm("site-survey", false);
  }

  function renderQuestion(question: DiscoveryQuestion, followUp = false) {
    const quantity = exactQuantities[question.id];
    const sourceCount = question.id === "sources" && hasFocusedAnswer(answers, "source-device-workflows") ? listedDiscoverySourceCount(answers) : undefined;
    const customInputs = ["usb-kvm-operation", "source-device-workflows"].includes(question.id);
    const locationFollowUp = followUp && question.id === "locations-connections";
    return <ExpertQuestion key={question.id} question={question} application={application}
      answer={answers[question.id]} note={notes[question.id] ?? ""} confirmed={Boolean(confirmed[question.id])}
      headingRef={cursor.questionId === question.id ? questionHeading : undefined}
      followUp={followUp}
      hasAnswer={expertHasAnswer(question, answers)} hideOptions={customInputs || locationFollowUp || sourceCount !== undefined}
      onSelect={value => selectOption(question, value)} onNoteChange={value => {
        props.onNotesChange(previous => ({ ...previous, [question.id]: value }));
        props.onConfirm(question.id, false);
      }}
      onConfirm={value => props.onConfirm(question.id, value)}
      onConfirmCapture={(values, confidence) => props.onConfirmCaptureSuggestion(question.id, values, confidence)}>
      {customInputs && <DiscoveryInputQuestion question={question} answers={answers} onAnswersChange={props.onAnswersChange} onReviewAnswer={props.onReviewAnswer}
        onEdit={id => props.onConfirm(id, false)} onKvmSwitch={value => selectOption(question, value)} />}
      {sourceCount !== undefined && <p className="wm-ui-copy">{sourceCount} inputs counted from the source inventory.</p>}
      {question.id === DISPLAY_ROLES_QUESTION && <DiscoveryDisplayRoleQuantities answers={answers}
        onChange={update => {
          const afterApply = () => props.onConfirm(question.id, false);
          if (props.onReviewAnswer) props.onReviewAnswer(DISPLAY_ROLES_QUESTION, update, afterApply);
          else {
            props.onAnswersChange(update);
            afterApply();
          }
        }} />}
      {quantity && sourceCount === undefined && <DiscoveryExactQuantity
        key={String(answers[quantity.field] ?? "")}
        value={String(answers[quantity.field] ?? "")}
        label={quantity.label}
        min={question.id === "displays" ? minimumDiscoveryDisplayFeeds(answers) : 1}
        onApply={value => {
          const min = question.id === "displays" ? minimumDiscoveryDisplayFeeds(answers) : 1;
          if (applyExactQuantity(answers, question, quantity.field, quantity.bands, value, min) === undefined) return;
          const update = (previous: DiscoveryAnswers) => applyExactQuantity(previous, question, quantity.field, quantity.bands, value, min) ?? previous;
          const afterApply = () => props.onConfirm(question.id, false);
          if (props.onReviewAnswer) props.onReviewAnswer(question.id, update, afterApply);
          else {
            props.onAnswersChange(update);
            afterApply();
          }
        }} />}
      {question.id === "locations-connections" && (locationFollowUp
        ? <><RoomCableBoard topology={topology} onChange={props.onTopologyChange} /><DiscoveryDeviceConnections topology={topology} onChange={props.onTopologyChange} /></>
        : <details><summary>Map equipment and cable routes</summary>
          <RoomCablePlanning topology={topology} onChange={props.onTopologyChange} answers={answers} />
          <DiscoveryRoomLocations topology={topology} onChange={props.onTopologyChange} />
          <RoomEndpointEditor topology={topology} onChange={props.onTopologyChange} />
          <RoomConnectionsEditor topology={topology} onChange={props.onTopologyChange} showBoard={false} />
        </details>)}
    </ExpertQuestion>;
  }

  function renderSiteSurveyStatus(question: DiscoveryQuestion) {
    const view = getQuestionView(question, application);
    const rawAnswer = answers[question.id];
    const selected = Array.isArray(rawAnswer) ? rawAnswer : rawAnswer ? [rawAnswer] : [];
    const hasAnswer = expertHasAnswer(question, answers);
    const headingFocused = cursor.questionId === question.id;
    const statusLabel = selected[0] === "site-visit-needed" ? "Needs site visit"
      : selected[0] === "site-visit-by-others" ? "Facilities team to survey"
      : selected[0] === "site-details-recorded" ? "Details recorded" : "Captured";
    return <section id="expert-question-site-survey" className="wm-expert-survey-block wm-expert-survey-status" aria-labelledby="expert-field-site-survey">
      <header className="wm-expert-survey-block-head">
        <div>
          <h3 id="expert-field-site-survey" ref={headingFocused ? questionHeading : undefined} tabIndex={headingFocused ? -1 : undefined}
            {...(headingFocused ? answerReviewFallbackProps : {})}>{view.shortLabel}</h3>
          <p>Choose how the remaining site details will be checked and confirmed.</p>
        </div>
        <span className={`wm-expert-status-pill ${hasAnswer ? "is-captured" : ""}`}>
          {hasAnswer ? confirmed[question.id] ? "Confirmed" : statusLabel : question.optional ? "Optional" : "Open"}
        </span>
      </header>
      <div className="wm-room-wizard-options" role="group" aria-labelledby="expert-field-site-survey">
        {view.options.map(option => <button type="button" className="wm-room-wizard-option" key={option.value}
          data-answer-value={option.value} aria-pressed={selected.includes(option.value)} onClick={() => selectOption(question, option.value)}>
          <strong>{option.label}</strong>
        </button>)}
      </div>
      {hasAnswer && <label className="wm-expert-confirm-answer">
        <input type="checkbox" checked={Boolean(confirmed[question.id])} onChange={event => props.onConfirm(question.id, event.target.checked)} /> Confirmed with the customer or site team
      </label>}
      <details>
        <summary>{notes[question.id]?.trim() ? "Survey notes recorded" : "Add survey notes"}</summary>
        <label>Design notes and exact details<textarea value={notes[question.id] ?? ""} onChange={event => {
          props.onNotesChange(previous => ({ ...previous, [question.id]: event.target.value }));
          props.onConfirm(question.id, false);
        }} /></label>
        <VoiceRequestCapture compact onTranscript={text => {
          props.onNotesChange(previous => ({ ...previous, [question.id]: appendTranscriptNote(previous[question.id] ?? "", text) }));
          props.onConfirm(question.id, false);
        }} />
      </details>
    </section>;
  }

  function renderSiteConditions() {
    const siteQuestion = active.rows.find(question => question.id === "site-survey");
    const otherSiteQuestions = active.rows.filter(question => question.id !== "site-survey");
    return <div className="wm-expert-site-survey">
      <DiscoverySurveySpaces answers={answers} notes={notes} onChange={updateSiteSurvey} onNotesChange={props.onNotesChange} />
      <section className="wm-expert-survey-block" aria-labelledby="expert-site-dimensions-title">
        <header className="wm-expert-survey-block-head">
          <div>
            <h3 id="expert-site-dimensions-title">Room dimensions and seating</h3>
            <p>Record sizes in metres when known. Leave a value blank until someone checks it.</p>
          </div>
        </header>
        <RoomDimensionsFields idPrefix="expert-site" answers={answers} onChange={updateSiteSurvey} />
      </section>
      <DiscoverySiteConditions answers={answers} onChange={updateSiteSurvey} />
      {otherSiteQuestions.map(question => renderQuestion(question))}
      {siteQuestion && renderSiteSurveyStatus(siteQuestion)}
    </div>;
  }

  function renderSiteSurveyFollowUp(question: DiscoveryQuestion) {
    return <div className="wm-expert-site-survey">
      <section className="wm-expert-survey-block" aria-labelledby="expert-resolve-dimensions-title">
        <header className="wm-expert-survey-block-head">
          <div>
            <h3 id="expert-resolve-dimensions-title">Room dimensions and seating</h3>
            <p>Record sizes in metres when known. Leave a value blank until someone checks it.</p>
          </div>
        </header>
        <RoomDimensionsFields idPrefix="resolve-site" answers={answers} onChange={updateSiteSurvey} />
      </section>
      <DiscoverySiteConditions answers={answers} onChange={updateSiteSurvey}
        fieldIds={["site-wall-construction", "site-ceiling-type", "site-floor-type", "site-cable-route", "site-containment-type"]} />
      {renderSiteSurveyStatus(question)}
    </div>;
  }

  if (props.followUp) {
    const contextFollowUp = props.initialQuestionId === "opportunity" && props.roomContext;
    const coverageFollowUp = props.initialQuestionId === "scale";
    const requestedQuestion = questions.find(({ id }) => id === (coverageFollowUp ? "site-survey" : props.initialQuestionId));
    const question = requestedQuestion && !isLegacyHiddenQuestion(requestedQuestion.id) ? requestedQuestion : undefined;
    const available = Boolean(contextFollowUp || question);
    return <section id="discovery-follow-up" ref={followUpPanel} tabIndex={-1} className="wm-room-wizard mx-auto max-w-5xl"
      aria-label="Discovery follow-up" data-testid="discovery-follow-up">
      {coverageFollowUp && <DiscoverySurveySpaces answers={answers} notes={notes} onChange={updateSiteSurvey} onNotesChange={props.onNotesChange} />}
      {contextFollowUp || (question ? (question.id === "site-survey" ? renderSiteSurveyFollowUp(question) : renderQuestion(question, true)) : <p className="wm-ui-copy">This question is no longer part of the room brief.</p>)}
      <div className="wm-essential-section-controls">
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.followUp.onReturn}>
          {available ? "Save and return to summary" : "Return to summary"}
        </button>
        {available && props.followUp.onNext && <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={props.followUp.onNext}>
          Save and open next question
        </button>}
      </div>
    </section>;
  }

  return <section className="wm-room-wizard wm-expert-survey" aria-label="Expert room design" data-testid="discovery-expert-builder" data-expert-section={activeSection}>
    <header className="wm-expert-survey-heading">
      <div className="wm-expert-survey-title">
        <p className="wm-expert-survey-kicker">Expert room design</p>
        <h1>{routeCatalogByKey.discovery.label}</h1>
        <p className="wm-expert-survey-lede">Complete the survey for this room. Open any section and edit answers at any time.</p>
      </div>
      <div className="wm-expert-survey-actions">
        {props.onOpenRoomBuilder && <button type="button" className="wm-ui-button wm-ui-button-secondary"
          data-testid="discovery-room-builder-toggle" onClick={props.onOpenRoomBuilder}>Build the room</button>}
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onExport}>Export room brief</button>
        <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={props.onSave} disabled={props.savePending}>Save room brief</button>
      </div>
    </header>
    {props.roomContext}
    {props.projectDetails}
    <p className="wm-discovery-save-status" role="status" aria-live="polite" aria-atomic="true">{props.savedMessage}</p>
    <div className="wm-expert-builder-layout">
      <nav data-testid="discovery-room-sections" className="wm-expert-section-nav" aria-label="Survey sections">
        <div className="wm-expert-section-nav-head">
          <span>Survey sections</span>
          <strong>{answeredQuestions} of {totalQuestions} answered</strong>
        </div>
        {sections.map((section, index) => {
          const done = section.rows.filter(question => expertHasAnswer(question, answers)).length;
          const isActive = activeSection === section.id;
          const isComplete = section.rows.length > 0 && done === section.rows.length;
          const answeredLabel = section.rows.length > 0 ? ` ${done} of ${section.rows.length} answered` : "";
          return <button type="button" key={section.id}
            className={[isActive ? "is-active" : "", isComplete ? "is-complete" : ""].filter(Boolean).join(" ")}
            aria-current={isActive ? "true" : undefined}
            aria-label={`${section.title}${answeredLabel}`} onClick={() => open(section.id)}>
            <span className="wm-expert-section-step" aria-hidden="true">{index + 1}</span>
            <strong>{section.title}</strong>
            {section.rows.length > 0 && <em aria-hidden="true">{done}/{section.rows.length}</em>}
          </button>;
        })}
      </nav>
      <label className="wm-expert-survey-section-select">Survey section
        <select value={activeSection} onChange={event => open(event.target.value as ExpertSurveySectionId)}>
          {sections.map(section => <option key={section.id} value={section.id}>{section.title}</option>)}
        </select>
      </label>
      <section className="wm-expert-section-content" aria-labelledby="expert-survey-section-title">
        <header>
          <p className="wm-expert-section-kicker">Section {activeIndex + 1} of {sections.length}</p>
          <h2 id="expert-survey-section-title" ref={sectionHeading} tabIndex={-1}>{active.title}</h2>
          <p className="wm-expert-section-description">{active.description}</p>
        </header>
        {activeSection === "outputs" && props.displayTools}
        {activeSection === "audio" && props.audioSummary}
        {activeSection === "site" ? renderSiteConditions() : active.rows.map(question => renderQuestion(question))}
        {activeSection === "equipment" && <>
          <details className="wm-expert-equipment-library"><summary>Add from saved equipment</summary><EquipmentLibraryPanel locations={topology.locations} onSelect={(item, location, quantity) => props.onTopologyChange(addEquipmentToRoom(topology, item, location, quantity))} /></details>
          <DiscoveryRoomLocations topology={topology} onChange={props.onTopologyChange} />
          <h4>Current equipment</h4>
          {topology.devices.length ? <ul>{topology.devices.map(device => <li key={device.id}><strong>{device.quantity} × {device.manufacturer || "Manufacturer to select"} {device.sku || device.name}</strong> — {device.category}; {topology.locations.find(location => location.id === device.locationId)?.name || "location to confirm"}; {device.productRelationship === "competitor" ? "competitor alternative" : device.thirdParty ? "complementary third-party" : "WyreStorm"} · {device.status}</li>)}</ul> : <p>No equipment has been added yet. The room brief can still be saved.</p>}
        </>}
        {activeSection === "review" && <>
          {roomDecision ? <section aria-labelledby="expert-decided-room-title">
            <p className="wm-room-wizard-eyebrow">Discovery decision</p>
            <h3 id="expert-decided-room-title">The decided room</h3>
            <RoomDecisionReading decision={roomDecision} answers={answers} />
          </section> : <section aria-labelledby="expert-decided-room-title">
            <p className="wm-room-wizard-eyebrow">Discovery decision</p>
            <h3 id="expert-decided-room-title">The decided room</h3>
            <p>Capture the room purpose and likely occupancy to produce a room decision. Unknown details can stay open for the site survey.</p>
          </section>}
          <h4>Room so far</h4><ul>{roomSummary.length ? roomSummary.map(item => <li key={item}>{item}</li>) : <li>Room purpose and size still need to be confirmed.</li>}</ul>
          {(commissioning || notes.commissioning?.trim()) && <section aria-label="Verification and handover requirements">
            <h4>Verification and handover</h4>
            {commissioning && <p className="wm-ui-copy">{commissioning}</p>}
            {notes.commissioning?.trim() && <p className="wm-ui-copy">{notes.commissioning}</p>}
          </section>}
          <h4>Open checks</h4>{props.issues.length ? <ul className="wm-guided-summary-list">
            {props.issues.map(issue => {
              const owner = issue.questionIds.flatMap(id => sections.flatMap(section =>
                section.rows.filter(question => question.id === id).map(question => ({ section, question })))).at(0);
              return <li className="wm-guided-summary-row" key={`${issue.kind}-${issue.title}-${issue.questionIds.join("-")}`}>
                <strong>{issue.title}</strong><p className="wm-ui-copy">{issue.detail} {issue.followUpQuestion}</p>
                {owner && <button type="button" className="wm-guided-chip" onClick={() => open(owner.section.id, owner.question.id)}>
                  Open {owner.question.shortLabel.toLowerCase()}
                </button>}
              </li>;
            })}
          </ul> : <p>No Discovery checks are currently flagged.</p>}
          <p>{topology.devices.length} equipment items, {topology.locations.length} locations, and {topology.connections.length} signal or infrastructure routes are in the room design. Unknowns remain marked for follow-up; they do not prevent saving or continuing.</p>
        </>}
        {activeSection === "review" && <div className="wm-room-wizard-actions">
          {props.onReviewDrawings && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onReviewDrawings}>Review drawings</button>}
          <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={props.onContinue}>Continue to WyreStorm recommendations</button>
        </div>}
      </section>
    </div>
  </section>;
}

function expertHasAnswer(question: DiscoveryQuestion, answers: DiscoveryAnswers): boolean {
  if (question.id === DISPLAY_ROLES_QUESTION && !derivedDiscoveryDisplayFeeds(answers)) return false;
  if (question.id === "source-device-workflows" && hasFocusedAnswer(answers, question.id)) return true;
  if (question.id === "sources" && listedDiscoverySourceCount(answers) !== undefined) return true;
  const openValues = question.id === "site-survey"
    ? ["not-sure"]
    : ["not-sure", "site-visit-needed", "site-visit-by-others"];
  return wmDiscoveryNormaliseAnswerList(answers[question.id]).some(value =>
    question.options.some(option => option.value === value) && !isUnknownDiscoveryValue(value) &&
    !openValues.includes(value));
}

function ExpertQuestion({ question, application, answer, note, confirmed, hasAnswer, onSelect, onNoteChange, onConfirm, onConfirmCapture, children, hideOptions, headingRef, followUp }: {
  question: DiscoveryQuestion; application: string; answer: string | string[] | undefined; note: string; confirmed: boolean;
  onSelect: (value: string) => void; onNoteChange: (value: string) => void; onConfirm: (value: boolean) => void;
  onConfirmCapture: (values: string[], confidence?: "high" | "matched" | "low") => void;
  children?: ReactNode;
  hasAnswer: boolean;
  hideOptions?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  followUp: boolean;
}) {
  const view = getQuestionView(question, application);
  const selected = Array.isArray(answer) ? answer : answer ? [answer] : [];
  return <article className="wm-expert-question" id={`expert-question-${question.id}`} aria-labelledby={`expert-field-${question.id}`}>
    <header><div><h3 id={`expert-field-${question.id}`} ref={headingRef} tabIndex={headingRef ? -1 : undefined}
      {...(headingRef ? answerReviewFallbackProps : {})}>{followUp ? view.question : view.shortLabel}</h3>{followUp && <p>{view.prompt}</p>}</div>
      <span className={hasAnswer ? "is-captured" : ""}>
        {hasAnswer ? confirmed ? "Confirmed" : "Captured" : question.optional ? "Optional" : "Open"}
      </span>
    </header>
    {!hideOptions && (question.id === "usb"
      ? <DiscoveryUsbOptions options={view.options} answer={answer} onSelect={onSelect} />
      : <>
        <div className="wm-room-wizard-options" role="group" aria-labelledby={`expert-field-${question.id}`}>{view.options.map(option => <button type="button" className="wm-room-wizard-option" key={option.value}
          data-answer-value={option.value} aria-pressed={selected.includes(option.value)} onClick={() => onSelect(option.value)}>
          <strong>{option.label}</strong>{followUp && option.help && <small>{option.help}</small>}
        </button>)}</div>
      </>)}
    {children}
    {hasAnswer && <label className="wm-expert-confirm-answer">
      <input type="checkbox" checked={confirmed} onChange={event => onConfirm(event.target.checked)} /> Confirmed with the customer or site team
    </label>}
    <details>
      <summary>{note.trim() ? "Survey notes recorded" : "Add survey notes"}</summary>
      <label>Design notes and exact details<textarea value={note} placeholder={followUp ? question.capturePlaceholder : undefined} onChange={event => onNoteChange(event.target.value)} /></label>
      {/* Keep the room choices as the default answer; exact wording stays
          available when a customer or installer gives a useful detail. */}
      <VoiceRequestCapture compact onTranscript={text => onNoteChange(appendTranscriptNote(note, text))} />
      {followUp && !hideOptions && <DiscoveryCaptureSuggestion step={question} view={view} note={note} onConfirm={onConfirmCapture} />}
    </details>
    {followUp && <details><summary>Technical design impact</summary><p>{view.why}</p></details>}
  </article>;
}
