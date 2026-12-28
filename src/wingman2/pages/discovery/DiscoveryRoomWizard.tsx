import { CarriedRoomFacts } from "../../components/CarriedRoomFacts";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { RoomCablePlanning } from "./RoomCablePlanning";
import { RoomConnectionsEditor } from "./RoomConnectionsEditor";
import { useEffect, useRef, useState } from "react";
import { EquipmentLibraryPanel } from "../../components/EquipmentLibraryPanel";
import { appendTranscriptNote, VoiceRequestCapture } from "../../components/VoiceRequestCapture";
import { addEquipmentToRoom } from "../../lib/equipmentLibrary";
import type { ProjectTopology } from "../../lib/projectTopology";
import { projectTopologyEndToEndPathLines, projectTopologyEvidenceLines, projectTopologyMissingInformation, projectTopologySignalRequirementLines, projectTopologyTechnicalChecks } from "../../lib/projectTopologyReview";
import { DISPLAY_ROLES_QUESTION } from "../../lib/discoveryDisplayRoles";
import { DiscoveryDisplayRoleQuantities } from "./DiscoveryDisplayRoleQuantities";
import { operationalQuestion, roomEquipmentSchedule, supportingRoomScope, updateOperationalAnswer } from "./operationalDiscovery";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import { DiscoveryRoomLocations } from "./DiscoveryRoomLocations";
import { RoomEndpointEditor } from "./RoomEndpointEditor";
import { DiscoverySiteConditions } from "./DiscoverySiteConditions";
import { RoomDimensionsFields, roomDimensionsSummary } from "./RoomDimensionsFields";
import { hasDiscoverySiteDetails, setDiscoverySiteSurveyStatus, updateDiscoveryRoomSize, updateDiscoverySiteDetails } from "./discoverySiteSurveyRules";
import { DiscoveryCaptureSuggestion } from "./DiscoveryCaptureSuggestion";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";
import { DiscoveryRoomGuidePanel } from "./DiscoveryRoomGuidePanel";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";
import { buildDiscoveryRoomProfile, resolveCapturePresentationQuestions, type DiscoveryRoomProfile } from "./discoveryQuestionResolver";
import { presentDiscoveryOptions } from "./discoveryOptionPresentation";
import { DiscoveryOptionList } from "./DiscoveryOptionList";
import { wmDiscoveryAnswerToText, wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import { DiscoveryInferredCoverageNotice } from "./DiscoveryInferredCoverageNotice";

const journey = [
  { id: "room", label: "Room & people", matches: (id: string) => ["opportunity", "scale"].includes(id) },
  { id: "sources", label: "Sources", matches: (id: string) => id.startsWith("source-") || id === "sources" || id.startsWith("wireless-presentation") },
  { id: "screens", label: "Screens", matches: (id: string) => /^(display|signal-standard|video-wall|multiview)/.test(id) },
  { id: "sound", label: "Sound & calls", matches: (id: string) => /^(audio|room-acoustics|uc-|usb)/.test(id) },
  { id: "routing", label: "Routing & connections", matches: (id: string) => ["network-path", "avoip-profile", "locations-connections"].includes(id) },
  { id: "operation", label: "Room operation", matches: (id: string) => id === "control" },
] as const;

export type RoomWizardStage = "questions" | "equipment" | "review";

type Props = {
  startAtEquipment?: boolean;
  stage?: RoomWizardStage;
  onStageChange?: (stage: RoomWizardStage) => void;
  onSaveAndReturnToProposal?: () => void;
  templateAuthoring?: boolean;
  roomGuide?: DiscoveryRoomGuide;
  roomProfile?: DiscoveryRoomProfile;
  questions: DiscoveryQuestion[]; answers: DiscoveryAnswers; notes: DiscoveryNotes;
  activeIndex: number; onActiveIndexChange: (index: number) => void;
  editScale?: boolean; onEditScaleChange?: (editing: boolean) => void;
  onAnswersChange: (updater: DiscoveryAnswers | ((previous: DiscoveryAnswers) => DiscoveryAnswers)) => void;
  onReviewAnswer?: ReviewDiscoveryAnswer;
  onNotesChange: (updater: DiscoveryNotes | ((previous: DiscoveryNotes) => DiscoveryNotes)) => void;
  onConfirm: (id: string, confirmed: boolean) => void;
  topology: ProjectTopology; onTopologyChange: (next: ProjectTopology) => void;
  onBuildLayout?: () => void;
  onSave: () => void; savePending?: boolean; onReviewDrawings?: () => void; onExport: () => void; onComplete: () => void;
  savedMessage: string; designDirection: string; reviewRequested?: boolean;
  confirmed?: Record<string, boolean>;
  onConfirmCaptureSuggestion: (questionId: string, values: string[], confidence?: "high" | "matched" | "low") => void;
};
export function DiscoveryRoomWizard(props: Props) {
  const { questions: sourceQuestions, answers, notes, activeIndex: requestedIndex, onActiveIndexChange, topology } = props;
  const [localStage, setLocalStage] = useState<RoomWizardStage>(props.startAtEquipment ? "equipment" : "questions");
  const stage = props.stage ?? localStage;
  const setStage = (next: RoomWizardStage) => { setLocalStage(next); props.onStageChange?.(next); };
  const [localEditScale, setLocalEditScale] = useState(false);
  const editScale = props.editScale ?? localEditScale;
  const setEditScale = props.onEditScaleChange ?? setLocalEditScale;
  const questions = resolveCapturePresentationQuestions(sourceQuestions, answers, { showInferredScale: stage === "review" || editScale });
  const activeIndex = Math.min(requestedIndex, Math.max(questions.length - 1, 0));
  const [checkEvidenceDrafts, setCheckEvidenceDrafts] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const canonical = questions[Math.min(activeIndex, questions.length - 1)];
  const question = canonical && operationalQuestion(canonical);
  useEffect(() => { heading.current?.focus(); }, [activeIndex, stage]);
  useEffect(() => { if (props.reviewRequested) setStage("review"); }, [props.reviewRequested]);
  if (!question) return <p>Select a room activity to begin.</p>;
  const roomProfile = props.roomProfile ?? buildDiscoveryRoomProfile(answers, { application: wmDiscoveryAnswerToText(answers.opportunity) });
  const presentation = presentDiscoveryOptions(question, roomProfile, answers, props.roomGuide);
  const selected = wmDiscoveryNormaliseAnswerList(answers[question.id]);
  const scope = supportingRoomScope(answers, topology);
  const topologyGaps = projectTopologyMissingInformation(topology);
  const openDesignItems = Array.from(new Set([...scope, ...topologyGaps]));
  const signalPaths = projectTopologyEvidenceLines(topology);
  const requiredSignalPaths = projectTopologySignalRequirementLines(topology);
  const endToEndPaths = projectTopologyEndToEndPathLines(topology);
  const technicalChecks = projectTopologyTechnicalChecks(topology);
  const recordTechnicalCheck = (checkId: string, evidence: string | null) => {
    const records = topology.technicalCheckRecords ?? [];
    props.onTopologyChange({
      ...topology,
      updatedAt: new Date().toISOString(),
      technicalCheckRecords: evidence
        ? [...records.filter((record) => record.checkId !== checkId), { checkId, evidence, evidenceFingerprint: technicalChecks.find((check) => check.id === checkId)?.evidenceFingerprint ?? "", reviewedAt: new Date().toISOString() }]
        : records.filter((record) => record.checkId !== checkId),
    });
  };
  // The builder is a capture surface too: its review has to show the room the
  // answers decided, from the same record and the same read-only panel, so a rep
  // authoring a template reads one room rather than a design with no room above
  // it.
  const roomDecision = deriveDiscoveryRoomDecision(answers);
  const journeySteps = journey.map(step => ({ ...step, firstIndex: questions.findIndex(row => step.matches(row.id)) })).filter(step => step.firstIndex >= 0);
  const activeJourney = journeySteps.findIndex(step => step.matches(question.id));
  const choose = (value: string) => {
    const update = (previous: DiscoveryAnswers) => canonical.id === "scale"
      ? updateDiscoveryRoomSize(
        previous,
        current => updateOperationalAnswer(current, canonical, value),
      )
      : canonical.id === "site-survey"
        ? setDiscoverySiteSurveyStatus(previous, value)
        : updateOperationalAnswer(previous, canonical, value);
    if (props.onReviewAnswer) props.onReviewAnswer(question.id, update, () => props.onConfirm(question.id, false));
    else {
      props.onAnswersChange(update);
      props.onConfirm(question.id, false);
    }
  };
  const changeSiteSurvey = (update: (previous: DiscoveryAnswers) => DiscoveryAnswers) => {
    const afterApply = () => props.onConfirm("site-survey", false);
    if (props.onReviewAnswer) props.onReviewAnswer("site-survey", update, afterApply);
    else {
      props.onAnswersChange(update);
      afterApply();
    }
  };
  const scaleIndex = questions.findIndex(row => row.id === "scale");
  const changeRoomSize = () => {
    if (scaleIndex < 0) return;
    setEditScale(true);
    onActiveIndexChange(scaleIndex);
    setStage("questions");
  };
  return <section className="wm-room-wizard" aria-label="Full room builder" data-testid="discovery-room-wizard" data-room-wizard-stage={stage}>
    <div className="wm-room-wizard-heading"><div><p className="wm-room-wizard-eyebrow">Build your room · {stage === "questions" ? question.section : stage === "equipment" ? "Map spaces and routes" : "Design review"}</p>
      <h2 ref={heading} tabIndex={-1} data-discovery-question-id={stage === "questions" ? question.id : undefined}>{stage === "questions" ? question.question : stage === "equipment" ? "What equipment do you already use?" : "Review the custom room design"}</h2></div>
      <span>{stage === "questions" ? `${activeIndex + 1} of ${questions.length}` : stage === "equipment" ? "Design" : "Review"}</span></div>
    {stage === "questions" && <nav className="wm-room-journey-nav" aria-label="Room building steps">{journeySteps.map((step, index) => <button type="button" key={step.id}
      aria-current={index === activeJourney ? "step" : undefined} className={index === activeJourney ? "is-active" : ""}
      onClick={() => onActiveIndexChange(step.firstIndex)}>{step.label}</button>)}</nav>}
    {props.roomGuide && <DiscoveryRoomGuidePanel guide={props.roomGuide} />}
    <div className="wm-room-wizard-layout"><div>
      {stage === "questions" ? <>
        <p className="wm-room-wizard-prompt">{question.prompt}</p>
        {props.roomGuide?.questions[question.id] && <p className="wm-ui-copy">{props.roomGuide.questions[question.id]?.typical}</p>}
        {["sources", "displays"].includes(question.id) && <label>Exact number, if known (up to 256)<input type="number" min="1" max="256" step="1" value={String(answers[question.id === "sources" ? "source-count-exact" : "display-count-exact"] || "")} onChange={event => {
          const count = Number(event.target.value);
          if (event.target.value && (!Number.isInteger(count) || count < 1 || count > 256)) return;
          props.onAnswersChange(previous => ({ ...previous, [question.id === "sources" ? "source-count-exact" : "display-count-exact"]: event.target.value,
            ...(count > 0 ? { [question.id]: question.id === "sources" ? count === 1 ? "one-source" : count <= 4 ? "two-four-sources" : count <= 8 ? "five-eight-sources" : "nine-plus-sources" : count === 1 ? "one-display" : count === 2 ? "two-displays" : count <= 8 ? "three-eight-displays" : "nine-plus-displays" } : {}) }));
          props.onConfirm(question.id, false);
        }} /></label>}
        {question.id === "scale" && <><div className="wm-room-wizard-fields"><label>{notes["room-occupancy"]?.startsWith("Starting estimate") ? "Expected number of people (starting estimate)" : "Expected number of people"}<input type="number" min="1" value={String(answers["room-occupancy"] || "")} onChange={event => changeSiteSurvey(previous => updateDiscoverySiteDetails(previous, current => ({ ...current, "room-occupancy": event.target.value })))} />{notes["room-occupancy"] && <small>{notes["room-occupancy"]}</small>}</label><RoomDimensionsFields idPrefix="guided" answers={answers} onChange={changeSiteSurvey} /></div><DiscoverySiteConditions answers={answers} onChange={changeSiteSurvey} roomProfile={roomProfile} compact /></>}
        {question.id === "locations-connections" ? <>
          <RoomCablePlanning topology={topology} onChange={props.onTopologyChange} answers={answers} />
          <details><summary>Add positions and devices</summary><DiscoveryRoomLocations topology={topology} onChange={props.onTopologyChange} /></details>
        </>
          : question.id === "usb" ? <DiscoveryUsbOptions options={question.options} answer={answers.usb} onSelect={choose}
            typical={presentation.typicalValues} typicalUses={props.roomGuide?.questions.usb?.options} />
          : <DiscoveryOptionList idPrefix="wizard" questionId={question.id} presentation={presentation}
            selected={selected} onSelect={choose}
            isOptionDisabled={option => question.id === "site-survey"
              && option.value === "site-details-recorded"
              && !hasDiscoverySiteDetails(answers, roomProfile)} />}
        {question.id === DISPLAY_ROLES_QUESTION && <DiscoveryDisplayRoleQuantities answers={answers}
          onChange={update => {
          const afterApply = () => props.onConfirm(question.id, false);
          if (props.onReviewAnswer) props.onReviewAnswer(DISPLAY_ROLES_QUESTION, update, afterApply);
          else {
            props.onAnswersChange(update);
            afterApply();
          }
        }} />}
        <label>Tell Wingman how people will use this<textarea value={notes[question.id] || ""} onChange={event => { props.onNotesChange(previous => ({ ...previous, [question.id]: event.target.value })); props.onConfirm(question.id, false); }} placeholder={question.capturePlaceholder} /></label>
        <VoiceRequestCapture compact onTranscript={text => {
          props.onNotesChange(previous => ({ ...previous, [question.id]: appendTranscriptNote(previous[question.id] || "", text) }));
          props.onConfirm(question.id, false);
        }} />
        <DiscoveryCaptureSuggestion step={canonical} note={notes[question.id] || ""}
          onConfirm={(values, confidence) => props.onConfirmCaptureSuggestion(question.id, values, confidence)} />
        <details><summary>How this shapes the design</summary><p>{question.why}</p></details>
        <div className="wm-room-wizard-actions"><button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={activeIndex === 0} onClick={() => onActiveIndexChange(activeIndex - 1)}>Back</button>
          <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => { const unknown = canonical.options.find(option => /unknown|not-sure|not-confirmed/.test(option.value)); props.onAnswersChange(previous => { const next = { ...previous }; if (unknown) next[question.id] = unknown.value; else delete next[question.id]; return next; }); props.onConfirm(question.id, false); props.onNotesChange(previous => ({ ...previous, [question.id]: [previous[question.id], "To confirm with customer or installer."].filter(Boolean).join("\n") })); if (activeIndex < questions.length - 1) onActiveIndexChange(activeIndex + 1); else setStage("equipment"); }}>I'm not sure—keep this open</button>
          <button type="button" className="wm-ui-button wm-ui-button-primary" data-testid="discovery-continue" onClick={() => { if (activeIndex < questions.length - 1) onActiveIndexChange(activeIndex + 1); else setStage("equipment"); }}>Continue</button></div>
      </> : stage === "equipment" ? <>
        {props.onBuildLayout && <><p>Use your answers to add room positions. Check the generated positions and keep or remove each one; they are suggestions until confirmed.</p><button type="button" className="wm-ui-button wm-ui-button-secondary" data-testid="discovery-build-layout" onClick={props.onBuildLayout}>Refresh positions from answers</button></>}
        <DiscoveryRoomLocations topology={topology} onChange={props.onTopologyChange} />
        <RoomEndpointEditor topology={topology} onChange={props.onTopologyChange} />
        <RoomConnectionsEditor topology={topology} onChange={props.onTopologyChange} />
        <details><summary>Add a researched product from your equipment library</summary><EquipmentLibraryPanel locations={topology.locations} onSelect={(item, location, quantity) => props.onTopologyChange(addEquipmentToRoom(topology, item, location, quantity))} /></details>
        <div className="wm-room-wizard-actions"><button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setStage("questions")}>Back to requirements</button><button type="button" className="wm-ui-button wm-ui-button-primary" data-testid="discovery-review-brief" onClick={() => setStage("review")}>Review room brief</button></div>
      </> : <>
        {scaleIndex >= 0 && <DiscoveryInferredCoverageNotice answers={answers} onChangeRoomSize={changeRoomSize} />}
        {roomDecision && <CarriedRoomFacts answers={answers} decision={roomDecision} />}
        <p>{props.designDirection || "This review is based on the room and routes you specify. No market template or product path is required."}</p>
        <h3>Sources, processing and destinations</h3><ul>{roomEquipmentSchedule(topology).map((row, index) => <li key={index}>{row}</li>)}</ul>
        <h3>Required source-to-destination paths</h3>{requiredSignalPaths.length ? <ul>{requiredSignalPaths.map((row, index) => <li key={index}>{row}</li>)}</ul> : <p>The required source-to-destination pairings and services have not been recorded yet.</p>}
        <h3>End-to-end signal paths</h3>{endToEndPaths.length ? <ul>{endToEndPaths.map((row, index) => <li key={index}>{row}</li>)}</ul> : <p>Complete source-to-destination chains will appear here when required paths are recorded.</p>}
        <h3>Mapped signal route segments</h3>{signalPaths.length ? <ul>{signalPaths.map((row, index) => <li key={index}>{row}</li>)}</ul> : <p>No signal route segments are mapped yet. Add each route segment, including any processing between a source and destination.</p>}
        <h3>Technical evidence checks</h3>{technicalChecks.length ? <ul>{technicalChecks.map((check) => <li key={check.id}>
          <strong>{check.status === "verified" ? "Verified" : "Open"} · {check.category.replaceAll("-", " ")}: {check.title}</strong><br />{check.detail}
          {check.status === "verified" && <p>Evidence recorded: {check.evidence}</p>}
          {check.status === "open" && check.evidence && <p>Previous evidence: {check.evidence} · Confirm it still applies or enter new evidence.</p>}
          <label>Evidence reference<textarea aria-label={`Evidence for ${check.id}`} value={checkEvidenceDrafts[check.id] ?? check.evidence ?? ""} onChange={(event) => setCheckEvidenceDrafts((previous) => ({ ...previous, [check.id]: event.target.value }))} placeholder="Manufacturer document and page, site measurement, or network-owner confirmation" /></label>
          {check.status === "open"
            ? <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={!(checkEvidenceDrafts[check.id] ?? check.evidence ?? "").trim()} onClick={() => recordTechnicalCheck(check.id, (checkEvidenceDrafts[check.id] ?? check.evidence ?? "").trim())}>Record verified evidence</button>
            : <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => recordTechnicalCheck(check.id, null)}>Reopen check</button>}
        </li>)}</ul> : <p>No additional compatibility, processor, network or route-length evidence checks were inferred from the current topology.</p>}
        <h3>Room and site conditions</h3><ul>{Object.entries(answers).filter(([id, value]) => id.startsWith("site-") && id !== "site-survey" && Boolean(value)).map(([id, value]) => <li key={id}><strong>{id.replace("site-", "").replaceAll("-", " ")}</strong>: {String(value)}</li>)}</ul>
        <h3>Open design checks</h3>{openDesignItems.length ? <ul>{openDesignItems.map((row) => <li key={row}>{row}</li>)}</ul> : <p>No topology gaps are currently recorded. Confirm site measurements, product compatibility, specialist calculations and acceptance criteria before issuing the design.</p>}
        <p>Equipment names and routes describe the design intent. Confirm exact specifications, quantities, compatibility and installation conditions before issue.</p>
        {props.onSaveAndReturnToProposal ? (
          <div className="wm-room-wizard-actions">
            <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setStage("equipment")}>Edit room design</button>
            <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={props.onSaveAndReturnToProposal}>Save and return to proposal</button>
          </div>
        ) : <div className="wm-room-wizard-actions"><button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setStage("equipment")}>Edit room design</button><button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => { onActiveIndexChange(0); setStage("questions"); }}>Review requirements</button>        <button type="button" className="wm-ui-button wm-ui-button-secondary" data-testid="discovery-save-brief" onClick={props.onSave} disabled={props.savePending}>{props.templateAuthoring ? "Save Custom Template" : "Save room brief"}</button><button type="button" className="wm-ui-button wm-ui-button-secondary" data-testid="discovery-export-brief" onClick={props.onExport}>Export completion brief</button>{props.onReviewDrawings && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onReviewDrawings}>Review drawings</button>}{!props.templateAuthoring && <button type="button" className="wm-ui-button wm-ui-button-primary" data-testid="discovery-find-products" onClick={props.onComplete}>Find products for this design</button>}</div>}
      </>}
      <p className="wm-discovery-save-status" data-testid="discovery-save-status" role="status" aria-live="polite" aria-atomic="true">{props.savedMessage}</p>
    </div><aside className="wm-room-wizard-summary" aria-label="Your room so far"><h3>Your room so far</h3>
      {props.designDirection && <p>{props.designDirection}</p>}
      {(answers["room-occupancy"] || roomDimensionsSummary(answers)) && <p>{answers["room-occupancy"] ? `${String(answers["room-occupancy"])} people${notes["room-occupancy"]?.startsWith("Starting estimate") ? " (starting estimate)" : ""} · ` : ""}{roomDimensionsSummary(answers) || "Room dimensions to confirm"}</p>}
      {questions.filter(row => answers[row.id]).map(row => <p key={row.id}><strong>{operationalQuestion(row).shortLabel}</strong><br />{[answers[row.id]].flat().map(value => operationalQuestion(row).options.find(option => option.value === value)?.label || value).join(", ")}</p>)}
      <h4>Positions</h4>{topology.locations.map(location => <p key={location.id}>{location.name}</p>)}
      <h4>Design gaps</h4><p>{topologyGaps.length ? `${topologyGaps.length} topology item${topologyGaps.length === 1 ? "" : "s"} to resolve` : "No topology gaps recorded"}</p>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setStage("equipment")}>Equipment and room positions</button>
    </aside></div>
  </section>;
}
