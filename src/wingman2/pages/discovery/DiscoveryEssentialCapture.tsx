import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { derivedDiscoveryDisplayFeeds, discoveryDisplayFeedLabel, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import { DISPLAY_ROLES_QUESTION, discoveryDisplayRoleLines } from "../../lib/discoveryDisplayRoles";
import { DiscoveryDisplayRoleQuantities } from "./DiscoveryDisplayRoleQuantities";
import { DISCOVERY_SOURCE_INPUT_MAX, readDiscoverySourceInputs, roomAvOutputTypes, sourceInputLocationAndConnection } from "../../lib/discoverySourceInputs";
import { discoverySourceQuantity, listedDiscoverySourceCount, listedDiscoverySourceTypes, sourceQuantityKey } from "../../lib/discoverySourceCount";
import { getDiscoveryEnvironment } from "./discoveryMarketContext";
import { DiscoveryInferredCoverageNotice } from "./DiscoveryInferredCoverageNotice";
import { buildDiscoveryRoomProfile, resolveShortCapture, type DiscoveryRoomProfile } from "./discoveryQuestionResolver";
import { presentDiscoveryOptions } from "./discoveryOptionPresentation";
import { DiscoveryOptionList } from "./DiscoveryOptionList";
import { DiscoveryExactQuantity, displayQuantityBands } from "./DiscoveryExactQuantity";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { appendTranscriptNote, VoiceRequestCapture } from "../../components/VoiceRequestCapture";
import { roomDimensionsSummary } from "./RoomDimensionsFields";
import { DiscoverySiteSurvey } from "./DiscoverySiteSurvey";
import { RoomDecisionReading } from "../../components/RoomDecisionReading";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { applyExactQuantity, operationalQuestion, updateOperationalAnswer } from "./operationalDiscovery";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryOption, DiscoveryQuestion } from "./discoveryTypes";
import { DiscoveryRoomGuidePanel } from "./DiscoveryRoomGuidePanel";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";
import { reconcileDiscoverySiteSurveyStatus, updateDiscoveryRoomSize } from "./discoverySiteSurveyRules";
import { applyDiscoverySourceRows, DiscoveryInputQuestion } from "./DiscoveryInputQuestion";
import { plainDiscoveryOption, plainQuestionPrompt, plainQuestionTitle, plainSectionTitle } from "./discoveryPlainLanguage";
import { buildDiscoveryReviewModel, type DiscoveryReviewModel } from "./discoveryReviewModel";
import { DiscoveryReviewValidation } from "./DiscoveryReviewValidation";

const surveySections: ReadonlyArray<{ id: string; title: string; questions: readonly string[] }> = [
  { id: "purpose", title: "Room purpose", questions: ["opportunity", "scale"] },
  { id: "inputs", title: "What connects", questions: ["source-device-workflows", "sources", "byod-connection-points", "wireless-presentation-operation"] },
  { id: "screens", title: "What people see", questions: [DISPLAY_ROLES_QUESTION, "primary-display", "repeater-displays", "displays", "display-behaviour", "video-wall-technology", "video-wall-purpose", "multiview-destination", "multiview-operation", "signal-standard"] },
  { id: "calls", title: "Calls & streaming", questions: [
    "uc-purpose", "uc-platform", "mtr-av-integration", "stream-feed", "stream-audience",
    "uc-camera", "uc-camera-count", "uc-multi-camera-path", "uc-camera-bridge-views", "uc-camera-routing",
    "usb", "usb-kvm-operation", "usb-touch-operation", "usb-peripheral-operation",
    "uc-microphones", "uc-microphone-count", "uc-microphone-connection",
  ] },
  { id: "sound", title: "Sound & acoustics", questions: ["audio", "audio-route", "uc-audio-processing", "audio-zones", "audio-programme", "room-acoustics"] },
  { id: "control", title: "Room controls", questions: ["control", "control-operation", "remote-management"] },
  { id: "site", title: "Room & site", questions: ["locations-connections", "site-survey", "network-path", "avoip-profile", "commissioning"] },
];

const namedSurveyQuestionIds = new Set<string>(surveySections.flatMap(section => section.questions));

function fallbackSurveySection(question: Pick<DiscoveryQuestion, "id" | "section">): string {
  const id = question.id;
  if (id === "sources" || id.startsWith("source-") || id === "byod-connection-points" || id === "wireless-presentation-operation") return "inputs";
  if (id.startsWith("uc-") || id === "usb" || id.startsWith("usb-")) return "calls";
  if (id === "audio" || id.startsWith("audio-") || id === "room-acoustics") return "sound";
  if (id === "control" || id.startsWith("control-") || id.startsWith("remote-")) return "control";
  if (["locations-connections", "site-survey", "network-path", "avoip-profile", "commissioning"].includes(id) || question.section === "About the space") return "site";
  if (/^(display|signal-standard|video-wall|multiview)/.test(id)) return "screens";
  return "purpose";
}

function placeSurveyRows(rows: readonly DiscoveryQuestion[]): Map<string, DiscoveryQuestion[]> {
  const grouped = new Map<string, DiscoveryQuestion[]>(surveySections.map(section => [section.id, []]));
  const remaining = new Map(rows.map(row => [row.id, row]));
  for (const section of surveySections) {
    const target = grouped.get(section.id)!;
    for (const id of section.questions) {
      const row = remaining.get(id);
      if (!row) continue;
      target.push(row);
      remaining.delete(id);
    }
  }
  for (const row of rows) {
    if (!remaining.delete(row.id)) continue;
    const target = grouped.get(fallbackSurveySection(row)) ?? grouped.get("purpose")!;
    target.push(row);
  }
  return grouped;
}

function orderedQuestionIds(questions: readonly DiscoveryQuestion[]): string[] {
  const placed = placeSurveyRows(questions);
  return surveySections.flatMap(section => [
    ...section.questions,
    ...(placed.get(section.id) ?? []).filter(row => !namedSurveyQuestionIds.has(row.id)).map(row => row.id),
  ]);
}

function nearestVisibleQuestionId(
  staleId: string | undefined,
  order: readonly string[],
  questions: readonly DiscoveryQuestion[],
): string | undefined {
  const visible = new Set(questions.map(({ id }) => id));
  if (staleId && visible.has(staleId)) return staleId;
  const staleIndex = staleId ? order.indexOf(staleId) : -1;
  if (staleIndex >= 0) {
    // Pick the nearest row by walk distance; forward wins an equal distance.
    for (let distance = 1; distance < order.length; distance++) {
      const after = staleIndex + distance;
      if (after < order.length && visible.has(order[after])) return order[after];
      const before = staleIndex - distance;
      if (before >= 0 && visible.has(order[before])) return order[before];
    }
  }
  return staleId ? questions.find(({ id }) => id !== "opportunity")?.id ?? questions[0]?.id : questions[0]?.id;
}

type Props = {
  questions: DiscoveryQuestion[];
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  onAnswersChange: (update: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
  onReviewAnswer?: ReviewDiscoveryAnswer;
  onNotesChange: (update: (previous: DiscoveryNotes) => DiscoveryNotes) => void;
  onChanged: (id: string) => void;
  onSave: () => void;
  savePending?: boolean;
  onReviewDrawings?: () => void;
  onContinue: () => void;
  onDetails: () => void;
  roomLayout?: ReactNode;
  savedMessage?: string;
  roomGuide?: DiscoveryRoomGuide;
  roomProfile?: DiscoveryRoomProfile;
  /** Shared review model built once by the page for every Discovery view. */
  reviewModel?: DiscoveryReviewModel;
};

export function DiscoveryEssentialCapture(props: Props) {
  const [editScale, setEditScale] = useState(false);
  const [editScreenLayout, setEditScreenLayout] = useState(false);
  const [recordSourceRows, setRecordSourceRows] = useState(false);
  const scaleQuestion = props.questions.find(({ id }) => id === "scale");
  const roomProfile = props.roomProfile ?? buildDiscoveryRoomProfile(props.answers, {
    application: typeof props.answers.opportunity === "string" ? props.answers.opportunity : "",
  });
  const shortCapture = resolveShortCapture(props.questions, roomProfile, props.answers, {
    notes: props.notes, editScale, editScreenLayout,
  });
  const listedSourceCount = shortCapture.listedSourceCount;
  const displayFeeds = shortCapture.displayFeeds;
  const questionsById = new Map(props.questions.map(question => [question.id, question]));
  const [revealedQuestionId, setRevealedQuestionId] = useState<string | null>(null);
  const revealedQuestion = revealedQuestionId ? questionsById.get(revealedQuestionId) : undefined;
  const captureQuestions = revealedQuestion && !shortCapture.questions.some(row => row.id === revealedQuestion.id)
    ? [...shortCapture.questions, revealedQuestion]
    : shortCapture.questions;
  const distributedDisplays = shortCapture.distributedDisplays;
  const showScreenLayout = shortCapture.showScreenLayout;
  const exactDisplayCount = String(props.answers["display-count-exact"] ?? "");
  const minimumDisplayCount = minimumDiscoveryDisplayFeeds(props.answers);
  const validDisplayCount = Number.isInteger(Number(exactDisplayCount))
    && Number(exactDisplayCount) >= minimumDisplayCount && Number(exactDisplayCount) <= 256;
  const visibleQuestions = captureQuestions.map(row => {
    if (distributedDisplays && row.id === "displays") {
      return {
        ...row,
        contextualCopy: true as const,
        question: row.contextualCopy ? row.question : "How many video feeds do the screens need?",
        prompt: row.contextualCopy ? row.prompt : "Count the feeds going to screens, projectors and video wall processors across all areas.",
        options: row.options.map(({ value, label }) => ({ value, label })),
      };
    }
    return operationalQuestion(row);
  });
  // The section list is the logical walk order. Any visible question not named
  // in it is still placed by topic, so a new follow-up can never be silently
  // dropped from the simplified survey.
  const placedRows = placeSurveyRows(visibleQuestions);
  const sections = surveySections
    .map(section => ({ ...section, rows: placedRows.get(section.id) ?? [] }))
    .filter(section => section.rows.length > 0);
  const questions = sections.flatMap(section => section.rows);
  const [questionId, setQuestionId] = useState(() => {
    const environment = getDiscoveryEnvironment(String(props.answers.market ?? ""), String(props.answers.environment ?? ""));
    const purpose = questionsById.get("opportunity");
    if (environment && purpose && selectedValues(purpose, props.answers).some(isKnownAnswer)) {
      return questions.find(row => row.id !== "opportunity")?.id ?? purpose.id;
    }
    return questions[0]?.id;
  });
  const [reviewing, setReviewing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // Answers and site edits can remove the active row from the walk. Continue
  // from the nearest row that is still visible instead of losing the position.
  const activeQuestionId = nearestVisibleQuestionId(questionId, orderedQuestionIds(props.questions), questions);
  const index = Math.max(0, questions.findIndex(({ id }) => id === activeQuestionId));
  const question = questions[index];
  const canonical = question && questionsById.get(question.id);
  const guidance = question && props.roomGuide?.questions[question.id];
  const presentation = question ? presentDiscoveryOptions(question, roomProfile, props.answers, props.roomGuide) : undefined;
  const typicalOptions = presentation?.typicalValues ?? [];
  const titleFor = (row: DiscoveryQuestion) => plainQuestionTitle(row, props.roomGuide);
  const screenId = reviewing ? "review" : question?.id;
  const previousScreenId = useRef(screenId);
  const selected = question ? selectedValues(question, props.answers) : [];
  const activeSection = sections.find(section => section.rows.some(row => row.id === question?.id));
  const roomDecision = props.reviewModel?.roomDecision ?? deriveDiscoveryRoomDecision(props.answers);
  const reviewModel = props.reviewModel ?? buildDiscoveryReviewModel({
    questions: props.questions, answers: props.answers, notes: props.notes, roomDecision,
  });
  const showRoomMeasurements = question?.id === "site-survey"
    || (!questionsById.has("site-survey") && (question?.id === "opportunity" || question?.id === "scale"));
  const last = index === questions.length - 1;
  const sourceQuestion = question?.id === "source-device-workflows";
  const laptopQuestion = question?.id === "byod-connection-points";
  const sourceTypes = sourceQuestion ? listedDiscoverySourceTypes(props.answers) : [];
  const controlQuestion = question?.id === "control";
  const options = question?.options ?? [];
  const outgoingOptions = sourceQuestion
    ? options.filter(option => roomAvOutputTypes.has(option.value))
      .map(option => plainDiscoveryOption(question, option, props.roomGuide)) : [];
  const hasAnswer = selected.some(value => countsForQuestion(question?.id, value)) || (question?.id === "displays" && validDisplayCount);
  const sourceRows = readDiscoverySourceInputs(props.answers["physical-source-inputs"])
    .filter(row => row.type || row.name.trim());
  const showSourceRows = sourceQuestion && (recordSourceRows || sourceRows.length > 0);
  const rowsToRecord = sourceQuestion && !showSourceRows ? [
    ...sourceTypes,
    ...outgoingOptions.filter(option => selected.includes(option.value)).map(option => option.value),
  ].map(type => ({
      type, label: plainDiscoveryOption(question, options.find(option => option.value === type) ?? { value: type, label: type }, props.roomGuide).label,
      count: roomAvOutputTypes.has(type) ? 1 : discoverySourceQuantity(props.answers, type),
    })) : [];
  const canRecordRows = rowsToRecord.reduce((sum, item) => sum + item.count, 0) <= DISCOVERY_SOURCE_INPUT_MAX;

  useEffect(() => {
    previousScreenId.current = screenId;
    heading.current?.focus();
  }, [screenId]);

  useEffect(() => {
    if (activeQuestionId && activeQuestionId !== questionId) setQuestionId(activeQuestionId);
  }, [activeQuestionId, questionId]);

  function openQuestion(id: string) {
    setQuestionId(id);
    setReviewing(false);
  }

  function openReviewQuestion(id: string, questionIds: string[] = [id]) {
    const candidates = [id, ...questionIds.filter((candidate) => candidate !== id)];
    for (const candidate of candidates) {
      if (!questionsById.has(candidate)) continue;
      if (candidate === "scale") setEditScale(true);
      setRevealedQuestionId(candidate);
      openQuestion(candidate);
      return;
    }
  }

  function writeNote(id: string, value: string) {
    props.onNotesChange(previous => ({ ...previous, [id]: value }));
    props.onChanged(id);
  }

  function changeAnswer(id: string, update: (previous: DiscoveryAnswers) => DiscoveryAnswers) {
    if (props.onReviewAnswer) props.onReviewAnswer(id, update, () => props.onChanged(id));
    else {
      props.onAnswersChange(update);
      props.onChanged(id);
    }
  }

  function choose(value: string) {
    if (!canonical) return;
    changeAnswer(canonical.id, previous => canonical.id === "scale"
      ? updateDiscoveryRoomSize(
        previous,
        current => updateOperationalAnswer(current, canonical, value, true),
      )
      : reconcileDiscoverySiteSurveyStatus(updateOperationalAnswer(previous, canonical, value, true)));
  }

  function changeSiteSurvey(update: (previous: DiscoveryAnswers) => DiscoveryAnswers) {
    changeAnswer("site-survey", update);
  }

  function openSourceRows() {
    if (!canRecordRows) return;
    setRecordSourceRows(true);
    if (!rowsToRecord.length) return;
    const rows = rowsToRecord.flatMap(({ type, label, count }) => Array.from({ length: count }, (_, index) => ({
      id: crypto.randomUUID(), type, name: count === 1 ? label : `${label} ${index + 1}`,
      position: "unknown", connector: "unknown",
    })));
    changeAnswer("source-device-workflows", previous => applyDiscoverySourceRows(previous, rows));
  }

  function applyDisplayCount(value: string) {
    if (applyExactQuantity(props.answers, canonical, "display-count-exact", displayQuantityBands, value, minimumDisplayCount) === undefined) return;
    changeAnswer("displays", previous => applyExactQuantity(previous, canonical, "display-count-exact", displayQuantityBands, value, minimumDisplayCount) ?? previous);
  }

  function wrapSourceOption(option: DiscoveryOption, button: ReactNode) {
    if (!(sourceQuestion && sourceTypes.includes(option.value))) return button;
    const key = sourceQuantityKey(option.value);
    return <div className="wm-source-quantity-card">
      {button}
      <label>
        Quantity
        <input className="wm-ui-input" aria-label={`Quantity for ${option.label}`} type="number" min="1" max="256" step="1"
          value={String(props.answers[key] ?? "1")}
          onChange={event => {
            const value = event.target.value;
            const count = Number(value);
            if (value && (!Number.isInteger(count) || count < 1 || count > 256)) return;
            props.onAnswersChange(previous => ({ ...previous, [key]: value }));
            props.onChanged("source-device-workflows");
          }}
          onBlur={() => {
            if (props.answers[key] === "") props.onAnswersChange(previous => ({ ...previous, [key]: "1" }));
          }} />
      </label>
    </div>;
  }

  return (
    <section className="wm-room-wizard" aria-label="Room questions" data-testid="discovery-essential-capture">
      <nav className="wm-guided-jumps" aria-label="Room survey sections">
        {sections.map(section => (
          <button type="button" key={section.id} data-testid={`discovery-simple-section-${section.id}`} className={!reviewing && activeSection?.id === section.id ? "wm-guided-chip is-active" : "wm-guided-chip"}
            aria-current={!reviewing && activeSection?.id === section.id ? "step" : undefined}
            onClick={() => openQuestion(section.rows[0].id)}>{plainSectionTitle(section.id, section.title)}</button>
        ))}
                  <button type="button" className={reviewing ? "wm-guided-chip is-active" : "wm-guided-chip"} aria-current={reviewing ? "step" : undefined}
          onClick={() => setReviewing(true)}>Check answers</button>
      </nav>
      {props.roomGuide && <DiscoveryRoomGuidePanel guide={props.roomGuide} />}
      {!reviewing && scaleQuestion && question?.id !== "scale" && (
        <DiscoveryInferredCoverageNotice answers={props.answers}
          onChangeRoomSize={() => { setEditScale(true); setQuestionId("scale"); }} />
      )}
      {reviewing ? (
        <section className="wm-brief-question wm-essential-section" aria-labelledby="discovery-simple-review-title">
          <h2 id="discovery-simple-review-title" ref={heading} tabIndex={-1}>Check your answers</h2>
          <p className="wm-room-wizard-intro">Check your answers. Anything still open will be marked for you to confirm.</p>
          {roomDecision && <section aria-labelledby="discovery-simple-decided-room">
            <h3 id="discovery-simple-decided-room">The room from your answers</h3>
            <RoomDecisionReading decision={roomDecision} answers={props.answers} />
          </section>}
          <DiscoveryReviewValidation model={reviewModel} onOpenQuestion={openReviewQuestion} />
          {sections.map(section => (
            <details key={section.id} className="wm-essential-site-details">
              <summary>{plainSectionTitle(section.id, section.title)} ({section.rows.filter(row => {
                if (row.id === DISPLAY_ROLES_QUESTION) return !displayFeeds || !discoveryDisplayRoleLines(props.answers).length;
                return !(row.id === "displays" && validDisplayCount) && !selectedValues(row, props.answers).some(value => countsForQuestion(row.id, value));
              }).length} open)</summary>
              <ul className="wm-guided-summary-list">
                {section.rows.map(row => {
                  const values = selectedValues(row, props.answers);
                  const labels = row.options.filter(option => values.includes(option.value) && isKnownAnswer(option.value))
                    .map(option => reviewOptionLabel(row, option, props.roomGuide));
                  return <li key={row.id} className="wm-guided-summary-row">
                    <strong>{titleFor(row)}</strong>
                    <span>{row.id === DISPLAY_ROLES_QUESTION && labels.length
                      ? [...discoveryDisplayRoleLines(props.answers), ...(displayFeeds ? [`Total separate pictures: ${displayFeeds.min}`] : [])].join(" · ")
                      : row.id === "displays" && validDisplayCount
                      ? `${exactDisplayCount} separate ${exactDisplayCount === "1" ? "picture" : "pictures"}`
                      : labels.join(", ") || "To confirm"}</span>
                    {row.id === "site-survey" && <>
                      {values.includes("site-visit-by-others") && <p className="wm-ui-copy">Facilities or installation team to survey.</p>}
                      {roomDimensionsSummary(props.answers) && <p className="wm-ui-copy">{roomDimensionsSummary(props.answers)}</p>}
                      {props.answers["site-existing-av-audio"] && <p className="wm-ui-copy">Existing AV: {props.answers["site-existing-av-audio"]}</p>}
                    </>}
                    {row.id === "source-device-workflows" && sourceRows.map(source => {
                      const option = row.options.find(item => item.value === source.type);
                      const name = source.name.trim() || (option ? reviewOptionLabel(row, option, props.roomGuide) : source.type);
                      return <p className="wm-ui-copy" key={source.id}>{[name, ...sourceInputLocationAndConnection(source)].join(" · ")}</p>;
                    })}
                    {props.notes[row.id]?.trim() && <p className="wm-ui-copy">{props.notes[row.id]}</p>}
                    <button type="button" className="wm-guided-chip" aria-label={`Edit ${titleFor(row)}`}
                      onClick={() => openQuestion(row.id)}>Edit answer</button>
                  </li>;
                })}
              </ul>
            </details>
          ))}
        </section>
      ) : question && (
        <section key={question.id} className="wm-brief-question wm-essential-section" aria-labelledby="discovery-simple-question-title"
          data-testid={"discovery-brief-question-" + question.id}>
          <header className="wm-room-wizard-heading">
            <div>
              <p className="wm-room-wizard-eyebrow">{activeSection?.title} · Question {index + 1} of {questions.length}</p>
              <h2 id="discovery-simple-question-title" data-discovery-question-id={question.id} ref={heading} tabIndex={-1}>
                {titleFor(question)}
              </h2>
              {(!guidance || question.contextualCopy) && <p className="wm-room-wizard-intro">{question.contextualCopy && !question.compatibilityAdvice ? question.prompt : plainQuestionPrompt(question)}</p>}
              {guidance && <p className="wm-ui-copy" data-testid="discovery-room-question-guidance">{guidance.typical}</p>}
              {!showSourceRows && question.id !== "usb" && question.selectionMode === "multiple" && <p className="wm-room-wizard-intro">Choose all that apply.</p>}
            </div>
          </header>
          {question.id === "displays" && distributedDisplays && <DiscoveryExactQuantity
            key={exactDisplayCount} value={exactDisplayCount} label="Exact number of separate pictures"
            min={minimumDisplayCount} onApply={applyDisplayCount} />}
          {question.id === "usb"
            ? <DiscoveryUsbOptions options={options.map(option => plainDiscoveryOption(question, option, props.roomGuide))} typical={typicalOptions} typicalUses={guidance?.options} answer={props.answers.usb} onSelect={choose} />
            : question.id !== "site-survey" && !showSourceRows && presentation && <DiscoveryOptionList
              idPrefix="essential" questionId={question.id} presentation={presentation}
              selected={selected} onSelect={choose} labelledBy="discovery-simple-question-title"
              formatOption={option => plainDiscoveryOption(question, option, props.roomGuide)}
              wrapOption={wrapSourceOption} />}
          {question.id === DISPLAY_ROLES_QUESTION && <DiscoveryDisplayRoleQuantities answers={props.answers}
            onChange={update => changeAnswer(question.id, update)} />}
          {question.id === "displays" && !showScreenLayout && questionsById.has("primary-display") &&
            <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => {
              setEditScreenLayout(true);
              openQuestion("primary-display");
            }}>Add main display and repeater details</button>}
          {showSourceRows && <DiscoveryInputQuestion question={{ ...question, options: options.map(option => plainDiscoveryOption(question, option, props.roomGuide)) }}
            answers={props.answers} onAnswersChange={props.onAnswersChange} onReviewAnswer={props.onReviewAnswer} onEdit={props.onChanged} />}
          {sourceQuestion && !showSourceRows && canRecordRows && <button type="button" className="wm-ui-button wm-ui-button-secondary"
            onClick={openSourceRows}>List each device and where it sits</button>}
          {sourceQuestion && (
            <details className="wm-essential-site-details">
              <summary>Device names and notes (optional)</summary>
              <label className="wm-room-wizard-field-wide">Device names, equipment to keep, and cables
                <textarea value={props.notes[question.id] ?? ""} placeholder={guidance?.capturePlaceholder ?? (question.contextualCopy
                  ? question.capturePlaceholder : "Example: Keep the room PC in the rack. Visitors plug in laptops at the table.")}
                  onChange={event => writeNote(question.id, event.target.value)} />
              </label>
            </details>
          )}
          {sourceQuestion && !showSourceRows && !canRecordRows && <p className="wm-ui-copy">
            The individual device list can hold up to {DISCOVERY_SOURCE_INPUT_MAX} devices and feeds. Adjust the quantities to record them individually.
          </p>}
          {showSourceRows && !sourceRows.length && <button type="button" className="wm-ui-button wm-ui-button-secondary"
            onClick={() => setRecordSourceRows(false)}>Go back to simple choices</button>}
          {question.id === DISPLAY_ROLES_QUESTION && <details className="wm-essential-site-details">
            <summary>Viewing areas and content (optional)</summary>
            <label className="wm-room-wizard-field-wide">Where are the screens, and what will they show?
              <textarea value={props.notes[question.id] ?? ""} placeholder={question.capturePlaceholder}
                onChange={event => writeNote(question.id, event.target.value)} />
            </label>
          </details>}
          {question.id === "locations-connections" && (
            <details className="wm-essential-site-details">
              <summary>Record devices and cable routes (optional)</summary>
              <label className="wm-room-wizard-field-wide">{guidance?.note ?? "What connects to what?"}
                <textarea value={props.notes[question.id] ?? ""} placeholder="Example: Table socket to front display via the rack. Cable route is about 15 m and needs measuring."
                  onChange={event => writeNote(question.id, event.target.value)} />
              </label>
              {props.roomLayout}
            </details>
          )}
          {guidance?.note && question.id !== "locations-connections" && <label className="wm-room-wizard-field-wide">{guidance.note}
            <textarea value={props.notes[question.id] ?? ""} onChange={event => writeNote(question.id, event.target.value)} />
          </label>}
          {question.id === "repeater-displays" && displayFeeds && <p className="wm-ui-copy">Planned video feeds: {discoveryDisplayFeedLabel(displayFeeds)}.</p>}
          {sourceTypes.length > 0 && !showSourceRows && <p className="wm-ui-copy" role="status">
            {listedSourceCount} {listedSourceCount === 1 ? "input" : "inputs"} counted.
          </p>}
          {!laptopQuestion && !controlQuestion && question.why && <details><summary>Why we ask</summary><p className="wm-ui-copy">Wingman uses this answer to choose products and check the room fit.</p></details>}
          {question.id === "opportunity" && !showRoomMeasurements && <details className="wm-essential-site-details">
            <summary>Customer notes (optional)</summary>
            <label className="wm-room-wizard-field-wide">What does the customer want to do?
              <textarea value={props.notes.opportunity ?? ""} placeholder="Example: Run training for 20 people and let the presenter share from their laptop."
                onChange={event => writeNote("opportunity", event.target.value)} />
            </label>
            <VoiceRequestCapture compact onTranscript={text => {
              props.onNotesChange(previous => ({ ...previous, opportunity: appendTranscriptNote(previous.opportunity || "", text) }));
              props.onChanged("opportunity");
            }} />
          </details>}
          {question.id === "site-survey" && <DiscoverySiteSurvey answers={props.answers} notes={props.notes}
            onChange={changeSiteSurvey} onNotesChange={props.onNotesChange} idPrefix="essential-site"
            roomProfile={roomProfile} plainStatusLabels />}
          {showRoomMeasurements && question.id !== "site-survey" && <details className="wm-essential-site-details">
            <summary>Room measurements and notes (optional)</summary>
            <label className="wm-room-wizard-field-wide">Customer notes<textarea value={props.notes.opportunity || ""}
              placeholder="Describe what the customer wants to do in the room." onChange={event => {
                const value = event.target.value;
                props.onNotesChange(previous => ({ ...previous, opportunity: value }));
                props.onChanged("opportunity");
              }} /></label>
            <VoiceRequestCapture compact onTranscript={text => {
              props.onNotesChange(previous => ({ ...previous, opportunity: appendTranscriptNote(previous.opportunity || "", text) }));
              props.onChanged("opportunity");
            }} />
            <DiscoverySiteSurvey answers={props.answers} notes={props.notes}
              onChange={changeSiteSurvey} onNotesChange={props.onNotesChange} idPrefix="essential-site"
              roomProfile={roomProfile} plainStatusLabels />
          </details>}
          <div className="wm-essential-section-controls">
            {index > 0 && <button type="button" className="wm-ui-button wm-ui-button-secondary"
              onClick={() => setQuestionId(questions[index - 1]?.id)}>Back</button>}
            {last ? <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={() => setReviewing(true)}>Check your answers</button>
              : <button type="button" className="wm-ui-button wm-ui-button-primary" data-testid="discovery-simple-next"
                onClick={() => setQuestionId(questions[index + 1]?.id)}>{hasAnswer ? "Next question" : "Skip for now"}</button>}
          </div>
        </section>
      )}
      <p className="wm-ui-copy wm-discovery-save-status" role="status" aria-live="polite" aria-atomic="true">{props.savedMessage}</p>
      <div className="wm-room-wizard-actions">
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onSave} disabled={props.savePending}>Save answers</button>
        {reviewing && props.onReviewDrawings && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onReviewDrawings}>Review drawings</button>}
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onDetails}>See all room questions</button>
        {reviewing && <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={props.onContinue}>See recommended products</button>}
      </div>
    </section>
  );
}

function selectedValues(question: DiscoveryQuestion, answers: DiscoveryAnswers): string[] {
  const value = answers[question.id];
  return question.options.filter(option => Array.isArray(value) ? value.includes(option.value) : value === option.value).map(option => option.value);
}

function isKnownAnswer(value: string): boolean {
  return !value.startsWith("unknown-") && value !== "not-sure" && value !== "site-visit-needed" && value !== "site-visit-by-others";
}

function countsForQuestion(id: string | undefined, value: string): boolean {
  return isKnownAnswer(value) && (id !== "source-device-workflows" || !roomAvOutputTypes.has(value));
}

function reviewOptionLabel(question: DiscoveryQuestion, option: DiscoveryOption, guide?: DiscoveryRoomGuide): string {
  return plainDiscoveryOption(question, option, guide).label;
}
