import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { EquipmentLibraryPanel } from "../../components/EquipmentLibraryPanel";
import { addEquipmentToRoom } from "../../lib/equipmentLibrary";
import type { ProjectTopology } from "../../lib/projectTopology";
import { DiscoveryRoomLocations } from "./DiscoveryRoomLocations";
import { DISCOVERY_SITE_CONDITION_COUNT, DiscoverySiteConditions } from "./DiscoverySiteConditions";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import { getQuestionView, wmDiscoveryAnswerToText, wmDiscoveryHasAnswer } from "./discoveryAnswerUtils";
import { updateOperationalAnswer } from "./operationalDiscovery";
import { changeDiscoveryApplication } from "./discoveryMarketContext";
import { DiscoveryCaptureSuggestion } from "./DiscoveryCaptureSuggestion";
import { RoomDecisionReading } from "../../components/RoomDecisionReading";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { RoomDimensionsFields, roomDimensionsSummary } from "./RoomDimensionsFields";
import { appendTranscriptNote, VoiceRequestCapture } from "../../components/VoiceRequestCapture";
import { DISCOVERY_SECTIONS as sections, discoverySectionFor as sectionFor, type DiscoverySectionId as SectionId } from "./discoverySections";




type Props = {
  questions: DiscoveryQuestion[];
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  confirmed: Record<string, boolean>;
  topology: ProjectTopology;
  issues: string[];
  onAnswersChange: Dispatch<SetStateAction<DiscoveryAnswers>>;
  onNotesChange: Dispatch<SetStateAction<DiscoveryNotes>>;
  onConfirm: (id: string, confirmed: boolean) => void;
  onTopologyChange: (next: ProjectTopology) => void;
  onSave: () => void; savePending?: boolean; onReviewAnswer?: ReviewDiscoveryAnswer;
  onExport: () => void;
  onContinue: () => void;
  savedMessage: string;
  initialQuestionId?: string;
  onConfirmCaptureSuggestion: (questionId: string, values: string[], confidence?: "high" | "matched" | "low") => void;
};

export function DiscoveryExpertBuilder(props: Props) {
  const { questions, answers, notes, confirmed, topology } = props;
  const [activeSection, setActiveSection] = useState<SectionId>("brief");
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const application = wmDiscoveryAnswerToText(answers.opportunity);
  const questionsBySection = useMemo(() => {
    const grouped = new Map<SectionId, DiscoveryQuestion[]>();
    for (const section of sections) grouped.set(section.id, []);
    for (const question of questions) grouped.get(sectionFor(question))?.push(question);
    return grouped;
  }, [questions]);
  const active = sections.find(section => section.id === activeSection) ?? sections[0];
  const sectionQuestions = questionsBySection.get(activeSection) ?? [];
  useEffect(() => {
    setActiveQuestionIndex(index => Math.min(index, Math.max(0, sectionQuestions.length - 1)));
  }, [activeSection, sectionQuestions.length]);
  // Apply a deep link after clamping the previous section's index.
  useEffect(() => {
    const target = questions.find(question => question.id === props.initialQuestionId);
    if (!target) return;
    const targetSection = sectionFor(target);
    setActiveSection(targetSection);
    setActiveQuestionIndex((questionsBySection.get(targetSection) ?? []).findIndex(question => question.id === target.id));
  }, [props.initialQuestionId, questions, questionsBySection]);
  const activeQuestion = sectionQuestions[activeQuestionIndex];
  const captured = questions.filter(question => wmDiscoveryHasAnswer(answers[question.id])).length;
  const roomSummary = [
    application && `Use: ${application}`,
    answers.scale && `Scale: ${wmDiscoveryAnswerToText(answers.scale)}`,
    answers["room-occupancy"] && `${String(answers["room-occupancy"])} people`,
    roomDimensionsSummary(answers) && `Room: ${roomDimensionsSummary(answers)}`,
  ].filter(Boolean) as string[];
  const roomDecision = deriveDiscoveryRoomDecision(answers);

  const selectOption = (question: DiscoveryQuestion, value: string) => {
    const update = (previous: DiscoveryAnswers) => question.id === "opportunity"
      ? changeDiscoveryApplication(previous, value)
      : updateOperationalAnswer(previous, question, value);
    if (props.onReviewAnswer) props.onReviewAnswer(question.id, update, () => props.onConfirm(question.id, false));
    else {
      props.onAnswersChange(update);
      props.onConfirm(question.id, false);
    }
  };
  const questionNavigation = sectionQuestions.length > 1 && <nav className="wm-expert-question-navigation" aria-label={`${active.title} question navigation`}>
    <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={activeQuestionIndex === 0}
      onClick={() => setActiveQuestionIndex(index => Math.max(0, index - 1))}>Previous question</button>
    <span>Question {activeQuestionIndex + 1} of {sectionQuestions.length}</span>
    <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={activeQuestionIndex >= sectionQuestions.length - 1}
      onClick={() => setActiveQuestionIndex(index => Math.min(sectionQuestions.length - 1, index + 1))}>Next question</button>
  </nav>;

  return <section className="wm-room-wizard" aria-label="Expert room design" data-testid="discovery-expert-builder" data-expert-section={activeSection}>
    <header className="wm-expert-builder-heading">
      <div><p className="wm-room-wizard-eyebrow">Room design workspace · Expert view</p><h2>Build the room section by section</h2>
        <p>Capture confirmed details, working assumptions, and items still to survey. You can save and continue while information is open.</p></div>
      <div className="wm-expert-capture-count"><strong>{captured}</strong><span>of {questions.length} design questions captured</span></div>
    </header>
    <div className="wm-expert-builder-layout">
      <nav data-testid="discovery-room-sections" className="wm-expert-section-nav" aria-label="Room design sections">
        {sections.map(section => {
          const rows = questionsBySection.get(section.id) ?? [];
          const done = rows.filter(question => wmDiscoveryHasAnswer(answers[question.id])).length;
          const isActive = activeSection === section.id;
          return <button type="button" key={section.id} className={isActive ? "is-active" : ""}
            aria-current={isActive ? "step" : undefined} onClick={() => { setActiveSection(section.id); setActiveQuestionIndex(0); }}>
            <span><strong>{section.title}</strong><small>{section.description}</small></span>
            <em>{section.id === "equipment" ? topology.devices.length : section.id === "site" ? `${DISCOVERY_SITE_CONDITION_COUNT} fields` : `${done}/${rows.length}`}</em>
          </button>;
        })}
      </nav>
      <div className="wm-expert-section-content">
        <header><p className="wm-room-wizard-eyebrow">{active.title}</p><h3>{active.description}</h3></header>
        {activeSection === "brief" && <>
          {activeQuestion && <ExpertQuestion key={activeQuestion.id} question={activeQuestion} application={application}
            answer={answers[activeQuestion.id]} note={notes[activeQuestion.id] ?? ""} confirmed={Boolean(confirmed[activeQuestion.id])}
            onSelect={value => selectOption(activeQuestion, value)} onNoteChange={value => props.onNotesChange(previous => ({ ...previous, [activeQuestion.id]: value }))}
            onConfirm={value => props.onConfirm(activeQuestion.id, value)} onConfirmCapture={(values, confidence) => props.onConfirmCaptureSuggestion(activeQuestion.id, values, confidence)} />}
          {activeQuestion?.id === "scale" && <div className="wm-room-wizard-fields"><label htmlFor="expert-room-occupancy">{notes["room-occupancy"]?.startsWith("Starting estimate") ? "Expected number of people (starting estimate)" : "Expected number of people"}
            <input id="expert-room-occupancy" type="number" min="1" value={String(answers["room-occupancy"] || "")} onChange={event => props.onAnswersChange(previous => ({ ...previous, "room-occupancy": event.target.value }))} />{notes["room-occupancy"] && <small>{notes["room-occupancy"]}</small>}</label>
            <RoomDimensionsFields idPrefix="expert" answers={answers} onChange={props.onAnswersChange} /></div>}
          {questionNavigation}
        </>}
        {activeSection === "site" && <>
          {activeQuestion && <ExpertQuestion key={activeQuestion.id} question={activeQuestion} application={application}
            answer={answers[activeQuestion.id]} note={notes[activeQuestion.id] ?? ""} confirmed={Boolean(confirmed[activeQuestion.id])}
            onSelect={value => selectOption(activeQuestion, value)} onNoteChange={value => props.onNotesChange(previous => ({ ...previous, [activeQuestion.id]: value }))}
            onConfirm={value => props.onConfirm(activeQuestion.id, value)} onConfirmCapture={(values, confidence) => props.onConfirmCaptureSuggestion(activeQuestion.id, values, confidence)} />}
          <DiscoverySiteConditions answers={answers} onChange={updateSiteAnswers => props.onAnswersChange(previous => {
            const next = updateSiteAnswers(previous);
            const hasSiteDetails = Object.entries(next).some(([id, value]) => id.startsWith("site-") && Boolean(String(value).trim()));
            if (hasSiteDetails) return { ...next, "site-survey": "site-details-recorded" };
            if (previous["site-survey"] === "site-details-recorded") {
              const cleaned = { ...next };
              delete cleaned["site-survey"];
              return cleaned;
            }
            return next;
          })} singleField />
        </>}
        {activeSection !== "brief" && activeSection !== "site" && activeSection !== "equipment" && activeSection !== "review" && <>
          {activeQuestion && <ExpertQuestion key={activeQuestion.id} question={activeQuestion} application={application} answer={answers[activeQuestion.id]} note={notes[activeQuestion.id] ?? ""}
            confirmed={Boolean(confirmed[activeQuestion.id])} onSelect={value => selectOption(activeQuestion, value)}
            onNoteChange={value => props.onNotesChange(previous => ({ ...previous, [activeQuestion.id]: value }))}
            onConfirm={value => props.onConfirm(activeQuestion.id, value)} onConfirmCapture={(values, confidence) => props.onConfirmCaptureSuggestion(activeQuestion.id, values, confidence)} />}
          {questionNavigation}
        </>}
        {activeSection === "routing" && <DiscoveryRoomLocations topology={topology} onChange={props.onTopologyChange} />}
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
            <RoomDecisionReading decision={roomDecision} />
          </section> : <section aria-labelledby="expert-decided-room-title">
            <p className="wm-room-wizard-eyebrow">Discovery decision</p>
            <h3 id="expert-decided-room-title">The decided room</h3>
            <p>Capture the room’s market, purpose and likely occupancy to produce a room decision. Unknown details can stay open for the site survey.</p>
          </section>}
          <h4>Room so far</h4><ul>{roomSummary.length ? roomSummary.map(item => <li key={item}>{item}</li>) : <li>Room purpose and size still need to be confirmed.</li>}</ul>
          <h4>Open checks</h4>{props.issues.length ? <ul>{props.issues.map(issue => <li key={issue}>{issue}</li>)}</ul> : <p>No discovery checks are currently flagged.</p>}
          <p>{topology.devices.length} equipment items, {topology.locations.length} locations, and {topology.connections.length} signal or infrastructure routes are in the room design. Unknowns remain marked for follow-up; they do not prevent saving or continuing.</p>
        </>}
        <div className="wm-room-wizard-actions">
          <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onSave} disabled={props.savePending}>Save room brief</button>
          <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onExport}>Export room brief</button>
          <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={props.onContinue}>Continue to WyreStorm recommendations</button>
        </div>
        <p className="wm-discovery-save-status" role="status" aria-live="polite" aria-atomic="true">{props.savedMessage}</p>
      </div>
    </div>
  </section>;
}

function ExpertQuestion({ question, application, answer, note, onSelect, onNoteChange, onConfirmCapture }: {
  question: DiscoveryQuestion; application: string; answer: string | string[] | undefined; note: string; confirmed: boolean;
  onSelect: (value: string) => void; onNoteChange: (value: string) => void; onConfirm: (value: boolean) => void;
  onConfirmCapture: (values: string[], confidence?: "high" | "matched" | "low") => void;
}) {
  const view = getQuestionView(question, application);
  const selected = Array.isArray(answer) ? answer : answer ? [answer] : [];
  return <article className="wm-expert-question" id={`expert-question-${question.id}`}>
    <header><div><h4>{view.question}</h4><p>{view.prompt}</p></div><span className={selected.length ? "is-captured" : ""}>{selected.length ? "Captured" : question.optional ? "Optional" : "Open"}</span></header>
    <div className="wm-room-wizard-options">{view.options.map(option => <button type="button" className="wm-room-wizard-option" key={option.value}
      aria-pressed={selected.includes(option.value)} onClick={() => onSelect(option.value)}>
      <strong>{option.label}</strong>{option.help && <small>{option.help}</small>}
    </button>)}</div>
    <details>
      <summary>{note.trim() ? "Review saved detail or add a note" : "Add an exact detail or voice note (optional)"}</summary>
      <label>Design notes and exact details<textarea value={note} placeholder={question.capturePlaceholder} onChange={event => onNoteChange(event.target.value)} /></label>
      {/* Keep the room choices as the default answer; exact wording stays
          available when a customer or installer gives a useful detail. */}
      <VoiceRequestCapture compact onTranscript={text => onNoteChange(appendTranscriptNote(note, text))} />
      <DiscoveryCaptureSuggestion step={question} view={view} note={note} onConfirm={onConfirmCapture} />
    </details>
    <details><summary>Technical design impact</summary><p>{view.why}</p></details>
  </article>;
}
