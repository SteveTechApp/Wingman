import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { DiscoveryInputQuestion, hasFocusedAnswer } from "./DiscoveryInputQuestion";
import { minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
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
import { getOptionLabel, getQuestionView, isUnknownDiscoveryValue, wmDiscoveryAnswerToText, wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import { reconcileOperationalAnswer, updateOperationalAnswer } from "./operationalDiscovery";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import { DiscoveryCaptureSuggestion } from "./DiscoveryCaptureSuggestion";
import { CarriedRoomAnswers } from "../../components/CarriedRoomFacts";
import { RoomDecisionReading } from "../../components/RoomDecisionReading";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { RoomDimensionsFields, roomDimensionsSummary } from "./RoomDimensionsFields";
import { appendTranscriptNote, VoiceRequestCapture } from "../../components/VoiceRequestCapture";
import { getExpertSurveySections, type ExpertSurveySectionId } from "./expertDiscoverySurvey";


// Setting an exact quantity records the corresponding governed choice so
// dependent questions see the same scope as the equipment count.
const exactQuantities: Record<string, { field: string; label: string; bands: Array<[number, string]> }> = {
  sources: { field: "source-count-exact", label: "Exact number of inputs", bands: [[1, "one-source"], [4, "two-four-sources"], [8, "five-eight-sources"], [256, "nine-plus-sources"]] },
  displays: { field: "display-count-exact", label: "Exact number of video feed endpoints", bands: [[1, "one-display"], [2, "two-displays"], [8, "three-eight-displays"], [256, "nine-plus-displays"]] },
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
  onRoomContext?: () => void;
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
    sectionId: "brief",
  });
  const previousCursor = useRef(cursor);
  const sectionRail = useRef<HTMLElement>(null);
  const activeSectionButton = useRef<HTMLButtonElement>(null);
  const sections = useMemo(() => getExpertSurveySections(questions), [questions]);
  const activeIndex = Math.max(0, sections.findIndex(section => section.id === cursor.sectionId));
  const active = sections[activeIndex];
  const activeSection = active.id;
  const questionIndex = Math.max(0, active.rows.findIndex(question => question.id === cursor.questionId));
  const activeQuestion = active.rows[questionIndex];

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
    const section = sections.find(candidate => candidate.rows.some(question => question.id === id));
    if (!section) return;
    lastAnchor.current = id;
    setCursor({ sectionId: section.id, questionId: id });
  }, [isFollowUp, props.initialQuestionId, sections]);
  useEffect(() => {
    const previous = previousCursor.current;
    if (previous === cursor) return;
    previousCursor.current = cursor;
    const target = previous.sectionId === cursor.sectionId && cursor.questionId
      ? questionHeading.current : sectionHeading.current;
    target?.focus();
  }, [cursor]);
  useEffect(() => {
    const rail = sectionRail.current;
    const button = activeSectionButton.current;
    if (!rail || !button || rail.scrollWidth <= rail.clientWidth) return;
    const railBounds = rail.getBoundingClientRect();
    const buttonBounds = button.getBoundingClientRect();
    if (buttonBounds.left < railBounds.left || buttonBounds.right > railBounds.right) {
      rail.scrollLeft += buttonBounds.left - railBounds.left;
    }
  }, [activeSection]);

  const application = wmDiscoveryAnswerToText(answers.opportunity);
  const captured = questions.filter(question => expertHasAnswer(question, answers)).length;
  const selectedFeatures = wmDiscoveryNormaliseAnswerList(answers["physical-space-features"]);
  const setPhysicalAnswer = (id: string, value: string) =>
    props.onAnswersChange(previous => ({ ...previous, [id]: value }));
  const roomUse = questions.find(question => question.id === "opportunity");
  const roomScale = questions.find(question => question.id === "scale");
  const commissioningQuestion = questions.find(question => question.id === "commissioning");
  const commissioning = commissioningQuestion && expertHasAnswer(commissioningQuestion, answers)
    ? getOptionLabel(commissioningQuestion, answers.commissioning, application) : "";
  const roomSummary = [
    roomUse && expertHasAnswer(roomUse, answers) && `Use: ${getOptionLabel(roomUse, answers.opportunity, application)}`,
    roomScale && expertHasAnswer(roomScale, answers) && `Scale: ${getOptionLabel(roomScale, answers.scale, application)}`,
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

  const nextQuestion = active.rows[questionIndex + 1];
  const previousQuestion = active.rows[questionIndex - 1];
  const nextSection = sections[activeIndex + 1];
  const previousSection = sections[activeIndex - 1];

  function updateSiteSurvey(update: (previous: DiscoveryAnswers) => DiscoveryAnswers) {
    props.onAnswersChange(previous => {
      const next = update(previous);
      const status = next["site-survey"];
      if (status && status !== "site-details-recorded") return next;
      const hasDetails = Boolean(roomDimensionsSummary(next)) || Object.entries(next).some(([id, value]) => {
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
      headingRef={followUp ? undefined : questionHeading}
      lead={question.id === "opportunity" && <CarriedRoomAnswers answers={answers} decision={roomDecision}
        onAnswerChange={(id, value) => {
          props.onAnswersChange(previous => ({ ...previous, [id]: value }));
          props.onConfirm(question.id, false);
        }} />}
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
      {quantity && sourceCount === undefined && <ExactQuantity
        key={String(answers[quantity.field] ?? "")}
        value={String(answers[quantity.field] ?? "")}
        label={quantity.label}
        min={question.id === "displays" ? minimumDiscoveryDisplayFeeds(answers) : 1}
        onApply={value => {
          const band = quantity.bands.find(([maximum]) => Number(value) <= maximum)?.[1];
          if (value && !question.options.some(option => option.value === band)) return;
          const update = (previous: DiscoveryAnswers) => {
            const next = { ...previous };
            if (!value || !band) {
              delete next[quantity.field];
              return next;
            }
            next[quantity.field] = value;
            next[question.id] = band;
            return reconcileOperationalAnswer(previous, next, question.id, false);
          };
          const afterApply = () => props.onConfirm(question.id, false);
          if (props.onReviewAnswer) props.onReviewAnswer(question.id, update, afterApply);
          else {
            props.onAnswersChange(update);
            afterApply();
          }
        }} />}
      {question.id === "site-survey" && <section aria-label="Room dimensions and site conditions">
        <h5>Measured dimensions and seating</h5>
        <RoomDimensionsFields idPrefix={followUp ? "resolve-site" : "expert-site"} answers={answers} onChange={updateSiteSurvey} />
        <DiscoverySiteConditions answers={answers} onChange={updateSiteSurvey}
          fieldIds={followUp ? ["site-wall-construction", "site-ceiling-type", "site-floor-type", "site-cable-route", "site-containment-type"] : undefined} />
      </section>}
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

  if (props.followUp) {
    const question = questions.find(({ id }) => id === props.initialQuestionId);
    return <section ref={followUpPanel} tabIndex={-1} className="wm-room-wizard mx-auto max-w-5xl"
      aria-label="Discovery follow-up" data-testid="discovery-follow-up">
      {question ? renderQuestion(question, true) : <p className="wm-ui-copy">This question is no longer part of the room brief.</p>}
      <div className="wm-essential-section-controls">
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.followUp.onReturn}>
          {question ? "Save and return to summary" : "Return to summary"}
        </button>
        {question && props.followUp.onNext && <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={props.followUp.onNext}>
          Save and open next question
        </button>}
      </div>
    </section>;
  }

  return <section className="wm-room-wizard" aria-label="Expert room design" data-testid="discovery-expert-builder" data-expert-section={activeSection}>
    <header className="wm-expert-builder-heading">
      <div><h2>Expert room survey</h2>
        <p>Document the use and site conditions, define the system, then review the design and acceptance requirements.</p></div>
      <div className="wm-expert-capture-count"><strong>{captured}</strong><span>of {questions.length} applicable questions answered</span></div>
    </header>
    <div className="wm-expert-builder-layout">
      <nav ref={sectionRail} data-testid="discovery-room-sections" className="wm-expert-section-nav" aria-label="Room design sections">
        {sections.map(section => {
          const done = section.rows.filter(question => expertHasAnswer(question, answers)).length;
          const isActive = activeSection === section.id;
          return <button type="button" key={section.id} ref={isActive ? activeSectionButton : undefined} className={isActive ? "is-active" : ""}
            aria-current={isActive ? "step" : undefined} onClick={() => open(section.id)}>
            <span><strong>{section.title}</strong><small>{section.description}</small></span>
            {section.rows.length > 0 && <em aria-label={`${done} of ${section.rows.length} answered`}>{done}/{section.rows.length}</em>}
          </button>;
        })}
      </nav>
      <div className="wm-expert-section-content">
        <header>
          <h3 ref={sectionHeading} tabIndex={-1}>{active.title}</h3>
          <p>{active.description}</p>
          {active.rows.length > 1 && <label className="wm-expert-question-picker">Question in this section
            <select value={activeQuestion.id} onChange={event => open(activeSection, event.target.value)}>
              {active.rows.map(row => <option key={row.id} value={row.id}>{row.shortLabel}</option>)}
            </select>
          </label>}
        </header>
        {activeQuestion && renderQuestion(activeQuestion)}
        {activeQuestion?.id === "opportunity" && <details className="wm-essential-site-details">
          <summary>Room identity, use and layout</summary>
          <div className="wm-room-wizard-fields">
            <label>Room or space type
              <input value={String(answers["physical-room-type"] ?? "")} placeholder="e.g. Divisible seminar room, sports bar, outdoor terrace"
                onChange={event => setPhysicalAnswer("physical-room-type", event.target.value)} />
            </label>
            <label>Number of spaces or zones
              <input type="number" min="1" step="1" value={String(answers["physical-space-count"] ?? "")}
                onChange={event => setPhysicalAnswer("physical-space-count", event.target.value)} />
            </label>
            <label>{notes["room-occupancy"]?.startsWith("Starting estimate") ? "Expected number of people (starting estimate)" : "Expected number of people"}
              <input type="number" min="1" value={String(answers["room-occupancy"] ?? "")}
                onChange={event => setPhysicalAnswer("room-occupancy", event.target.value)} />
              {notes["room-occupancy"] && <small>{notes["room-occupancy"]}</small>}
            </label>
          </div>
          <fieldset className="wm-expert-space-features">
            <legend>Which layouts apply?</legend>
            {["Divisible room", "Overflow space", "Outdoor area", "Multiple rooms or zones"].map(feature => (
              <label key={feature}>
                <input type="checkbox" checked={selectedFeatures.includes(feature)}
                  onChange={event => {
                    const checked = event.target.checked;
                    props.onAnswersChange(previous => {
                      const value = previous["physical-space-features"];
                      const current = Array.isArray(value) ? value : [];
                      return { ...previous, "physical-space-features": checked ? [...current, feature] : current.filter(item => item !== feature) };
                    });
                  }} />
                {feature}
              </label>
            ))}
          </fieldset>
          <div className="wm-room-wizard-fields">
            <label>Space and zone details
              <textarea value={String(answers["physical-space-notes"] ?? "")}
                placeholder="e.g. Room A and B share a movable partition. The terrace receives overflow video."
                onChange={event => setPhysicalAnswer("physical-space-notes", event.target.value)} />
            </label>
            <label>Market / application
              <input value={String(answers["market-application"] ?? "")} placeholder="e.g. Education, lecture capture"
                onChange={event => setPhysicalAnswer("market-application", event.target.value)} />
            </label>
          </div>
          {props.onRoomContext && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onRoomContext}>
            Choose market and environment
          </button>}
        </details>}
        {activeSection === "equipment" && <>
          <p>Keep an item as a role placeholder until the manufacturer and model are confirmed. WyreStorm equipment, competitor alternatives, and complementary products retain separate identities.</p>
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
        <nav className="wm-expert-question-navigation" aria-label="Expert survey navigation">
          {(previousQuestion || previousSection) && <button type="button" className="wm-ui-button wm-ui-button-secondary"
            onClick={() => previousQuestion ? open(activeSection, previousQuestion.id) : open(previousSection.id, previousSection.rows.at(-1)?.id)}>
            {previousQuestion ? "Previous question" : `Back: ${previousSection.title}`}
          </button>}
          {activeQuestion && <span>Question {questionIndex + 1} of {active.rows.length}</span>}
          {(nextQuestion || nextSection) && <button type="button" className="wm-ui-button wm-ui-button-primary"
            onClick={() => nextQuestion ? open(activeSection, nextQuestion.id) : open(nextSection.id)}>
            {nextQuestion ? "Next question" : `Next: ${nextSection.title}`}
          </button>}
        </nav>
        <div className="wm-room-wizard-actions">
          <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onSave} disabled={props.savePending}>Save room brief</button>
          <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onExport}>Export room brief</button>
          {activeSection === "review" && props.onReviewDrawings && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onReviewDrawings}>Review drawings</button>}
          {activeSection === "review" && <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={props.onContinue}>Continue to WyreStorm recommendations</button>}
        </div>
        <p className="wm-discovery-save-status" role="status" aria-live="polite" aria-atomic="true">{props.savedMessage}</p>
      </div>
    </div>
  </section>;
}

function ExactQuantity({ value, label, min, onApply }: {
  value: string;
  label: string;
  min: number;
  onApply: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return <form className="wm-expert-exact-quantity" onSubmit={event => {
    event.preventDefault();
    onApply(draft);
  }}>
    <label>{label} <input type="number" min={min} max="256" step="1" value={draft}
      onChange={event => setDraft(event.target.value)} /></label>
    <button type="submit" className="wm-ui-button wm-ui-button-secondary" disabled={draft === value}>Apply quantity</button>
  </form>;
}

function expertHasAnswer(question: DiscoveryQuestion, answers: DiscoveryAnswers): boolean {
  if (question.id === "source-device-workflows" && hasFocusedAnswer(answers, question.id)) return true;
  if (question.id === "sources" && listedDiscoverySourceCount(answers) !== undefined) return true;
  return wmDiscoveryNormaliseAnswerList(answers[question.id]).some(value =>
    question.options.some(option => option.value === value) && !isUnknownDiscoveryValue(value) &&
    !["not-sure", "site-visit-needed", "site-visit-by-others"].includes(value));
}

function ExpertQuestion({ question, application, answer, note, confirmed, hasAnswer, onSelect, onNoteChange, onConfirm, onConfirmCapture, children, lead, hideOptions, headingRef }: {
  question: DiscoveryQuestion; application: string; answer: string | string[] | undefined; note: string; confirmed: boolean;
  onSelect: (value: string) => void; onNoteChange: (value: string) => void; onConfirm: (value: boolean) => void;
  onConfirmCapture: (values: string[], confidence?: "high" | "matched" | "low") => void;
  children?: ReactNode;
  /** The carried fact this question already has an answer for, printed with the question. */
  lead?: ReactNode;
  hasAnswer: boolean;
  hideOptions?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const view = getQuestionView(question, application);
  const selected = Array.isArray(answer) ? answer : answer ? [answer] : [];
  return <article className="wm-expert-question" id={`expert-question-${question.id}`}>
    <header><div><h4 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{view.question}</h4><p>{view.prompt}</p></div>
      <span className={hasAnswer ? "is-captured" : ""}>
        {hasAnswer ? confirmed ? "Confirmed" : "Captured" : question.optional ? "Optional" : "Open"}
      </span>
    </header>
    {lead}
    {!hideOptions && (question.id === "usb"
      ? <DiscoveryUsbOptions options={view.options} answer={answer} onSelect={onSelect} />
      : <>
        {question.selectionMode === "multiple" && <p className="wm-ui-copy">Select all that apply.</p>}
        <div className="wm-room-wizard-options">{view.options.map(option => <button type="button" className="wm-room-wizard-option" key={option.value}
          data-answer-value={option.value} aria-pressed={selected.includes(option.value)} onClick={() => onSelect(option.value)}>
          <strong>{option.label}</strong>{option.help && <small>{option.help}</small>}
        </button>)}</div>
      </>)}
    {children}
    {hasAnswer && <label className="wm-expert-confirm-answer">
      <input type="checkbox" checked={confirmed} onChange={event => onConfirm(event.target.checked)} /> Confirmed with the customer or site team
    </label>}
    <details>
      <summary>{note.trim() ? "Review saved detail or add a note" : "Add an exact detail or voice note (optional)"}</summary>
      <label>Design notes and exact details<textarea value={note} placeholder={question.capturePlaceholder} onChange={event => onNoteChange(event.target.value)} /></label>
      {/* Keep the room choices as the default answer; exact wording stays
          available when a customer or installer gives a useful detail. */}
      <VoiceRequestCapture compact onTranscript={text => onNoteChange(appendTranscriptNote(note, text))} />
      {!hideOptions && <DiscoveryCaptureSuggestion step={question} view={view} note={note} onConfirm={onConfirmCapture} />}
    </details>
    <details><summary>Technical design impact</summary><p>{view.why}</p></details>
  </article>;
}
