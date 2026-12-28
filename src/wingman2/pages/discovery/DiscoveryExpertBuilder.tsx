import { routeCatalogByKey } from "../../app/routeCatalog";
import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { applyDiscoverySourceRows, DiscoveryInputQuestion, hasFocusedAnswer } from "./DiscoveryInputQuestion";
import { derivedDiscoveryDisplayFeeds, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import { discoverySourceQuantity, listedDiscoverySourceCount, listedDiscoverySourceTypes } from "../../lib/discoverySourceCount";
import { DISCOVERY_SOURCE_INPUT_MAX, readDiscoverySourceInputs, roomAvOutputTypes } from "../../lib/discoverySourceInputs";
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
import { DiscoverySiteSurvey, type DiscoverySiteSurveyStatusProps } from "./DiscoverySiteSurvey";
import { reconcileDiscoverySiteSurveyStatus, setDiscoverySiteSurveyStatus, updateDiscoveryRoomSize } from "./discoverySiteSurveyRules";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";
import { getOptionLabel, isUnknownDiscoveryValue, wmDiscoveryAnswerToText, wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import { DISPLAY_ROLES_QUESTION } from "../../lib/discoveryDisplayRoles";
import { DiscoveryDisplayRoleQuantities } from "./DiscoveryDisplayRoleQuantities";
import { applyExactQuantity, updateOperationalAnswer } from "./operationalDiscovery";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import { answerReviewFallbackProps } from "./useAnswerReviewFocus";
import { DiscoveryCaptureSuggestion } from "./DiscoveryCaptureSuggestion";
import { DiscoveryExactQuantity, displayQuantityBands } from "./DiscoveryExactQuantity";
import { RoomDecisionReading } from "../../components/RoomDecisionReading";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { roomDimensionsSummary } from "./RoomDimensionsFields";
import { appendTranscriptNote, VoiceRequestCapture } from "../../components/VoiceRequestCapture";
import { DiscoverySurveySpaces } from "./DiscoverySurveySpaces";
import { isLegacyHiddenQuestion } from "./discoveryQuestions";
import { getExpertSurveySections, type ExpertSurveySectionId } from "./expertDiscoverySurvey";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";
import { buildDiscoveryRoomProfile, type DiscoveryRoomProfile } from "./discoveryQuestionResolver";
import { presentDiscoveryOptions } from "./discoveryOptionPresentation";
import { DiscoveryOptionList } from "./DiscoveryOptionList";
import { buildDiscoveryReviewModel, type DiscoveryReviewModel } from "./discoveryReviewModel";
import { DiscoveryReviewValidation } from "./DiscoveryReviewValidation";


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
  roomGuide?: DiscoveryRoomGuide;
  roomProfile?: DiscoveryRoomProfile;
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
  /** Shared review model built once by the page for every Discovery view. */
  reviewModel?: DiscoveryReviewModel;
};

export function DiscoveryExpertBuilder(props: Props) {
  const { questions, answers, notes, confirmed, topology } = props;
  const followUpPanel = useRef<HTMLElement>(null);
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const lastAnchor = useRef<string | undefined>(undefined);
  const pendingOwnerFocus = useRef<string | null>(null);
  const isFollowUp = Boolean(props.followUp);
  const [cursor, setCursor] = useState<{ sectionId: ExpertSurveySectionId; questionId?: string }>({
    sectionId: "site",
  });
  const [sourceRowsOpen, setSourceRowsOpen] = useState(false);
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
    const pendingId = pendingOwnerFocus.current;
    if (pendingId) {
      pendingOwnerFocus.current = null;
      const pendingTarget = document.getElementById(pendingId);
      if (pendingTarget) {
        pendingTarget.focus();
        return;
      }
    }
    const target = cursor.questionId ? questionHeading.current ?? sectionHeading.current : sectionHeading.current;
    target?.focus();
  }, [cursor]);
  const application = wmDiscoveryAnswerToText(answers.opportunity);
  const roomProfile = props.roomProfile ?? buildDiscoveryRoomProfile(answers, { application });
  const opportunityQuestion = questions.find(question => question.id === "opportunity");
  const scaleQuestion = questions.find(question => question.id === "scale");
  const roomUse = wmDiscoveryAnswerToText(answers["market-application"])
    || opportunityQuestion?.options.find(option => option.value === answers.opportunity && option.value !== "not-sure")?.label;
  const roomScale = scaleQuestion?.options.find(option => option.value === answers.scale && option.value !== "unknown-scale")?.label;
  const commissioningQuestion = questions.find(question => question.id === "commissioning");
  const commissioning = commissioningQuestion && expertHasAnswer(commissioningQuestion, answers)
    ? getOptionLabel(commissioningQuestion, answers.commissioning) : "";
  const roomSummary = [
    roomUse && `Use: ${roomUse}`,
    roomScale && `Coverage: ${roomScale}`,
    answers["physical-space-count"] && `Spaces or zones: ${String(answers["physical-space-count"])}`,
    answers["room-occupancy"] && `${String(answers["room-occupancy"])} people`,
    roomDimensionsSummary(answers) && `Room: ${roomDimensionsSummary(answers)}`,
  ].filter(Boolean) as string[];
  const roomDecision = props.reviewModel?.roomDecision ?? deriveDiscoveryRoomDecision(answers);
  const reviewModel = props.reviewModel ?? buildDiscoveryReviewModel({
    questions, answers, notes, roomDecision, issues: props.issues,
  });

  const selectOption = (question: DiscoveryQuestion, value: string) => {
    const update = (previous: DiscoveryAnswers) => reconcileDiscoverySiteSurveyStatus(
      updateOperationalAnswer(previous, question, value, question.id === "source-device-workflows"),
    );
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

  function openReviewQuestion(questionId: string, questionIds: string[] = [questionId]) {
    const candidates = [questionId, ...questionIds.filter((candidate) => candidate !== questionId)];
    for (const candidate of candidates) {
      if (candidate === "scale" || candidate === "partition") {
        pendingOwnerFocus.current = "expert-people-and-spaces";
        setCursor({ sectionId: "site", questionId: "site-survey" });
        return;
      }
      if (candidate === "opportunity" && props.roomContext) {
        const field = document.getElementById("expert-room-purpose");
        if (field) {
          field.focus();
          return;
        }
      }
      const owner = sections.flatMap(section =>
        section.rows.filter(question => question.id === candidate).map(question => ({ section, question }))).at(0);
      if (owner) {
        open(owner.section.id, owner.question.id);
        return;
      }
    }
  }

  function updateSiteSurvey(update: (previous: DiscoveryAnswers) => DiscoveryAnswers) {
    const afterApply = () => props.onConfirm("site-survey", false);
    if (props.onReviewAnswer) props.onReviewAnswer("site-survey", update, afterApply);
    else {
      props.onAnswersChange(update);
      afterApply();
    }
  }

  function updateRoomSize(value: string) {
    if (!scaleQuestion) return;
    const update = (previous: DiscoveryAnswers) => updateDiscoveryRoomSize(
      previous,
      current => updateOperationalAnswer(current, scaleQuestion, value),
    );
    const afterApply = () => props.onConfirm("scale", false);
    if (props.onReviewAnswer) props.onReviewAnswer("scale", update, afterApply);
    else {
      props.onAnswersChange(update);
      afterApply();
    }
  }

  function renderQuestion(question: DiscoveryQuestion, followUp = false) {
    const quantity = exactQuantities[question.id];
    const sourceCount = question.id === "sources" && hasFocusedAnswer(answers, "source-device-workflows") ? listedDiscoverySourceCount(answers) : undefined;
    const sourceQuestion = question.id === "source-device-workflows";
    const kvmInput = question.id === "usb-kvm-operation";
    const locationFollowUp = followUp && question.id === "locations-connections";
    const sourceRows = sourceQuestion
      ? readDiscoverySourceInputs(answers["physical-source-inputs"]).filter(row => row.type || row.name.trim()) : [];
    const showSourceRows = sourceQuestion && (sourceRowsOpen || sourceRows.length > 0);
    const sourceTypes = sourceQuestion ? listedDiscoverySourceTypes(answers) : [];
    const selectedSourceValues = wmDiscoveryNormaliseAnswerList(answers[question.id]);
    const outgoingSourceValues = sourceQuestion
      ? question.options.filter(option => roomAvOutputTypes.has(option.value) && selectedSourceValues.includes(option.value)).map(option => option.value) : [];
    const rowsToRecord = sourceQuestion && !showSourceRows
      ? [...sourceTypes, ...outgoingSourceValues].map(type => ({
        type,
        label: question.options.find(option => option.value === type)?.label ?? type,
        count: roomAvOutputTypes.has(type) ? 1 : discoverySourceQuantity(answers, type),
      })) : [];
    const canRecordRows = rowsToRecord.reduce((sum, item) => sum + item.count, 0) <= DISCOVERY_SOURCE_INPUT_MAX;
    function openSourceRows() {
      if (!canRecordRows) return;
      setSourceRowsOpen(true);
      if (!rowsToRecord.length) return;
      const rows = rowsToRecord.flatMap(({ type, label, count }) => Array.from({ length: count }, (_, index) => ({
        id: crypto.randomUUID(), type, name: count === 1 ? label : `${label} ${index + 1}`,
        position: "unknown", connector: "unknown",
      })));
      const update = (previous: DiscoveryAnswers) => applyDiscoverySourceRows(previous, rows);
      const afterApply = () => props.onConfirm(question.id, false);
      if (props.onReviewAnswer) props.onReviewAnswer(question.id, update, afterApply);
      else {
        props.onAnswersChange(update);
        afterApply();
      }
    }
    return <ExpertQuestion key={question.id} question={question}
      answer={answers[question.id]} note={notes[question.id] ?? ""} confirmed={Boolean(confirmed[question.id])}
      headingRef={cursor.questionId === question.id ? questionHeading : undefined}
      followUp={followUp} roomProfile={roomProfile} roomGuide={props.roomGuide} answers={answers}
      hasAnswer={expertHasAnswer(question, answers)} hideOptions={kvmInput || showSourceRows || locationFollowUp || sourceCount !== undefined}
      onSelect={value => selectOption(question, value)} onNoteChange={value => {
        props.onNotesChange(previous => ({ ...previous, [question.id]: value }));
        props.onConfirm(question.id, false);
      }}
      onConfirm={value => props.onConfirm(question.id, value)}
      onConfirmCapture={(values, confidence) => props.onConfirmCaptureSuggestion(question.id, values, confidence)}>
      {kvmInput && <DiscoveryInputQuestion question={question} answers={answers} onAnswersChange={props.onAnswersChange} onReviewAnswer={props.onReviewAnswer}
        onEdit={id => props.onConfirm(id, false)} onKvmSwitch={value => selectOption(question, value)} />}
      {sourceQuestion && showSourceRows && <DiscoveryInputQuestion question={question} answers={answers} onAnswersChange={props.onAnswersChange} onReviewAnswer={props.onReviewAnswer}
        onEdit={id => props.onConfirm(id, false)} />}
      {sourceQuestion && !showSourceRows && canRecordRows && <button type="button" className="wm-ui-button wm-ui-button-secondary"
        onClick={openSourceRows}>List each device and where it sits</button>}
      {sourceQuestion && !showSourceRows && !canRecordRows && <p className="wm-ui-copy">
        The individual device list can hold up to {DISCOVERY_SOURCE_INPUT_MAX} devices and feeds. Adjust the quantities to record them individually.
      </p>}
      {sourceQuestion && showSourceRows && !sourceRows.length && <button type="button" className="wm-ui-button wm-ui-button-secondary"
        onClick={() => setSourceRowsOpen(false)}>Go back to simple choices</button>}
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

  function siteSurveyStatusConfig(question: DiscoveryQuestion): Partial<DiscoverySiteSurveyStatusProps> {
    const rawAnswer = answers[question.id];
    const selectedAnswer = Array.isArray(rawAnswer) ? rawAnswer[0] : rawAnswer;
    const hasAnswer = expertHasAnswer(question, answers);
    const headingFocused = cursor.questionId === question.id;
    const statusLabel = selectedAnswer === "site-visit-needed" ? "Needs site visit"
      : selectedAnswer === "site-visit-by-others" ? "Facilities team to survey"
      : selectedAnswer === "site-details-recorded" ? "Details recorded" : "Captured";
    const applyStatus = (value: string) => {
      const update = (previous: DiscoveryAnswers) => setDiscoverySiteSurveyStatus(previous, value);
      const afterApply = () => props.onConfirm(question.id, false);
      if (props.onReviewAnswer) props.onReviewAnswer(question.id, update, afterApply);
      else {
        props.onAnswersChange(update);
        afterApply();
      }
    };
    return {
      sectionId: "expert-question-site-survey",
      headingLabel: question.shortLabel,
      headingId: "expert-field-site-survey",
      headingRef: headingFocused ? questionHeading : undefined,
      headingTabIndex: headingFocused ? -1 : undefined,
      headingProps: headingFocused ? answerReviewFallbackProps : undefined,
      options: question.options.map(option => ({ value: option.value, label: option.label })),
      onSelect: applyStatus,
      pill: <span className={`wm-expert-status-pill ${hasAnswer ? "is-captured" : ""}`}>
        {hasAnswer ? confirmed[question.id] ? "Confirmed" : statusLabel : question.optional ? "Optional" : "Open"}
      </span>,
      children: <>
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
      </>,
    };
  }

  function renderSiteConditions() {
    const siteQuestion = active.rows.find(question => question.id === "site-survey");
    const otherSiteQuestions = active.rows.filter(question => question.id !== "site-survey");
    return <div className="wm-expert-site-survey">
      <DiscoverySiteSurvey answers={answers} notes={notes} onChange={updateSiteSurvey} onNotesChange={props.onNotesChange}
        idPrefix="expert-site" roomProfile={roomProfile}
        scaleQuestion={scaleQuestion} onScaleChange={updateRoomSize}
        status={siteQuestion ? siteSurveyStatusConfig(siteQuestion) : undefined}>
        {otherSiteQuestions.map(question => renderQuestion(question))}
      </DiscoverySiteSurvey>
    </div>;
  }

  function renderSiteSurveyFollowUp(question: DiscoveryQuestion) {
    return <div className="wm-expert-site-survey">
      <DiscoverySiteSurvey answers={answers} notes={notes} onChange={updateSiteSurvey} onNotesChange={props.onNotesChange}
        idPrefix="resolve-site" roomProfile={roomProfile} showSpaces={false}
        dimensionsTitleId="expert-resolve-dimensions-title"
        conditionFieldIds={["site-wall-construction", "site-ceiling-type", "site-floor-type", "site-cable-route", "site-containment-type"]}
        status={siteSurveyStatusConfig(question)} />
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
      {coverageFollowUp && <DiscoverySurveySpaces answers={answers} notes={notes} onChange={updateSiteSurvey} onNotesChange={props.onNotesChange}
        scaleQuestion={scaleQuestion} onScaleChange={updateRoomSize} />}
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
          <DiscoveryReviewValidation model={reviewModel} onOpenQuestion={openReviewQuestion} />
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

function ExpertQuestion({ question, answer, note, confirmed, hasAnswer, onSelect, onNoteChange, onConfirm, onConfirmCapture, children, hideOptions, headingRef, followUp, roomProfile, roomGuide, answers }: {
  question: DiscoveryQuestion; answer: string | string[] | undefined; note: string; confirmed: boolean;
  roomProfile: DiscoveryRoomProfile; roomGuide?: DiscoveryRoomGuide; answers: DiscoveryAnswers;
  onSelect: (value: string) => void; onNoteChange: (value: string) => void; onConfirm: (value: boolean) => void;
  onConfirmCapture: (values: string[], confidence?: "high" | "matched" | "low") => void;
  children?: ReactNode;
  hasAnswer: boolean;
  hideOptions?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  followUp: boolean;
}) {
  const presentation = presentDiscoveryOptions(question, roomProfile, answers, roomGuide);
  const guidance = roomGuide?.questions[question.id];
  const selected = Array.isArray(answer) ? answer : answer ? [answer] : [];
  const typicalOptionLabels = presentation.typicalValues.flatMap(value => question.options
    .filter(option => option.value === value).map(option => option.label));
  return <article className="wm-expert-question" id={`expert-question-${question.id}`} aria-labelledby={`expert-field-${question.id}`}>
    <header><div><h3 id={`expert-field-${question.id}`} ref={headingRef} tabIndex={headingRef ? -1 : undefined}
      {...(headingRef ? answerReviewFallbackProps : {})}>{followUp ? question.question : question.shortLabel}</h3>{followUp && <p>{question.prompt}</p>}
      {guidance?.typical && <p className="wm-ui-copy" data-testid="expert-room-question-guidance">{guidance.typical}</p>}
      {question.id === "source-device-workflows" && !hideOptions && typicalOptionLabels.length > 0 && <p className="wm-ui-copy">
        Typical for this room: {typicalOptionLabels.join(", ")}.
      </p>}</div>
      <span className={hasAnswer ? "is-captured" : ""}>
        {hasAnswer ? confirmed ? "Confirmed" : "Captured" : question.optional ? "Optional" : "Open"}
      </span>
    </header>
    {!hideOptions && (question.id === "usb"
      ? <DiscoveryUsbOptions options={question.options} answer={answer} onSelect={onSelect} typical={presentation.typicalValues} typicalUses={roomGuide?.questions.usb?.options} />
      : <DiscoveryOptionList idPrefix="expert" questionId={question.id} presentation={presentation}
        selected={selected} onSelect={onSelect} labelledBy={`expert-field-${question.id}`} />)}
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
      {followUp && !hideOptions && <DiscoveryCaptureSuggestion step={question} note={note} onConfirm={onConfirmCapture} />}
    </details>
    {followUp && <details><summary>Technical design impact</summary><p>{question.why}</p></details>}
  </article>;
}
