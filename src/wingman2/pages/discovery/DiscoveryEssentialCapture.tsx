import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { derivedDiscoveryDisplayFeeds, discoveryDisplayFeedLabel, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import { DISPLAY_ROLES_QUESTION, discoveryDisplayRoleLines } from "../../lib/discoveryDisplayRoles";
import { DiscoveryDisplayRoleQuantities } from "./DiscoveryDisplayRoleQuantities";
import { DISCOVERY_SOURCE_INPUT_MAX, incomingSourceDeviceTypes, readDiscoverySourceInputs, roomAvOutputTypes, sourceInputLocationAndConnection } from "../../lib/discoverySourceInputs";
import { discoverySourceQuantity, listedDiscoverySourceCount, listedDiscoverySourceTypes, sourceQuantityKey } from "../../lib/discoverySourceCount";
import { discoveryCoverageDescription, discoveryScaleIsInferred, getDiscoveryEnvironment } from "./discoveryMarketContext";
import { isSportsVenue, usesDistributedDisplayQuestions } from "./discoveryEnvironmentQuestions";
import { requiresDiscoveryVideoNetwork } from "./discoveryCompatibleOptions";
import { DiscoveryExactQuantity, displayQuantityBands } from "./DiscoveryExactQuantity";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { appendTranscriptNote, VoiceRequestCapture } from "../../components/VoiceRequestCapture";
import { USB_C_MST } from "../../lib/discoveryLaptopConnections";
import { RoomDimensionsFields, roomDimensionsSummary } from "./RoomDimensionsFields";
import { DiscoverySiteConditions } from "./DiscoverySiteConditions";
import { RoomDecisionReading } from "../../components/RoomDecisionReading";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { applyExactQuantity, operationalQuestion, updateOperationalAnswer } from "./operationalDiscovery";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryOption, DiscoveryQuestion } from "./discoveryTypes";
import { DiscoveryRoomGuidePanel } from "./DiscoveryRoomGuidePanel";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";
import { applyDiscoverySourceRows, DiscoveryInputQuestion } from "./DiscoveryInputQuestion";
import { EVERYDAY_CONTROL_OPTIONS, EVERYDAY_SOURCES, LAPTOP_DETAILS, LAPTOP_METHODS, plainDiscoveryOption, plainQuestionPrompt, plainQuestionTitle, plainSectionTitle } from "./discoveryPlainLanguage";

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

function fallbackSurveySection(question: DiscoveryQuestion): string {
  const id = question.id;
  if (id === "sources" || id.startsWith("source-") || id === "byod-connection-points" || id === "wireless-presentation-operation") return "inputs";
  if (id.startsWith("uc-") || id === "usb" || id.startsWith("usb-")) return "calls";
  if (id === "audio" || id.startsWith("audio-") || id === "room-acoustics") return "sound";
  if (id === "control" || id.startsWith("control-") || id.startsWith("remote-")) return "control";
  if (["locations-connections", "site-survey", "network-path", "avoip-profile", "commissioning"].includes(id) || question.section === "About the space") return "site";
  if (/^(display|signal-standard|video-wall|multiview)/.test(id)) return "screens";
  return "purpose";
}

const screenLayoutQuestions = ["primary-display", "repeater-displays"];
const venueSources = ["broadcast-tv-feeds", "signage-media-players"];
const incomingSourceTypes = incomingSourceDeviceTypes;

const everydaySources = EVERYDAY_SOURCES;
const laptopMethods = LAPTOP_METHODS;
const laptopDetails = LAPTOP_DETAILS;
const everydayControlOptions = EVERYDAY_CONTROL_OPTIONS;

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
};

export function DiscoveryEssentialCapture(props: Props) {
  const [editScale, setEditScale] = useState(false);
  const [editScreenLayout, setEditScreenLayout] = useState(false);
  const [recordSourceRows, setRecordSourceRows] = useState(false);
  const inferredScale = discoveryScaleIsInferred(props.answers);
  const scaleQuestion = props.questions.find(({ id }) => id === "scale");
  const startingCoverage = inferredScale && discoveryCoverageDescription(props.answers.scale);
  const listedSourceCount = listedDiscoverySourceCount(props.answers);
  const displayFeeds = derivedDiscoveryDisplayFeeds(props.answers);
  const questionsById = new Map(props.questions.map(question => [question.id, question]));
  const distributedDisplays = usesDistributedDisplayQuestions(props.answers);
  const showScreenLayout = !distributedDisplays || editScreenLayout || screenLayoutQuestions.some(id => {
    const row = questionsById.get(id);
    return (row && selectedValues(row, props.answers).some(isKnownAnswer)) || props.notes[id]?.trim();
  });
  const exactDisplayCount = String(props.answers["display-count-exact"] ?? "");
  const minimumDisplayCount = minimumDiscoveryDisplayFeeds(props.answers);
  const validDisplayCount = Number.isInteger(Number(exactDisplayCount))
    && Number(exactDisplayCount) >= minimumDisplayCount && Number(exactDisplayCount) <= 256;
  const videoNetworkInScope = props.answers["environment-inferred-opportunity"] !== "av-over-ip"
    || requiresDiscoveryVideoNetwork(props.answers)
    || ["corporate-av-vlan", "dedicated-av-lan"].includes(String(props.answers["network-path"]))
    || Boolean(props.answers["avoip-profile"]);
  const namedRoom = Boolean(getDiscoveryEnvironment(String(props.answers.market ?? ""), String(props.answers.environment ?? "")));
  const purposeRow = questionsById.get("opportunity");
  const roomPurposeAlreadyDefined = namedRoom && Boolean(purposeRow && selectedValues(purposeRow, props.answers).some(isKnownAnswer));
  const visibleRows = new Map<string, DiscoveryQuestion>();
  for (const row of props.questions) {
    const id = row.id;
    if ((id === "opportunity" && roomPurposeAlreadyDefined)
      || (id === "scale" && inferredScale && !editScale)
      || (id === "sources" && listedSourceCount !== undefined)
      || (!showScreenLayout && screenLayoutQuestions.includes(id))
      || (id === "displays" && displayFeeds)
      || (id === "avoip-profile" && !videoNetworkInScope)) continue;
    if (distributedDisplays && id === "displays") {
      visibleRows.set(id, {
        ...row,
        contextualCopy: true as const,
        question: row.contextualCopy ? row.question : "How many video feeds do the screens need?",
        prompt: row.contextualCopy ? row.prompt : "Count the feeds going to screens, projectors and video wall processors across all areas.",
        options: row.options.map(({ value, label }) => ({ value, label })),
      });
    } else {
      visibleRows.set(id, operationalQuestion(row));
    }
  }
  // The section list is the logical walk order. Any visible question not named
  // in it is still placed by topic below, so a new follow-up can never be
  // silently dropped from the simplified survey.
  const groupedSections = surveySections.map(section => ({
    ...section,
    rows: section.questions.flatMap(id => {
      const row = visibleRows.get(id);
      return row ? [row] : [];
    }),
  }));
  const placed = new Set(groupedSections.flatMap(section => section.rows.map(row => row.id)));
  for (const row of props.questions) {
    const visibleRow = visibleRows.get(row.id);
    if (!visibleRow || placed.has(row.id)) continue;
    const target = groupedSections.find(section => section.id === fallbackSurveySection(visibleRow)) ?? groupedSections[0];
    target.rows.push(visibleRow);
    placed.add(row.id);
  }
  const sections = groupedSections.filter(section => section.rows.length > 0);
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
  const hasInferredCoverage = inferredScale && !editScale;
  // An older draft may mount on the coverage question before its room default
  // has been restored. Continue past the known purpose when that question drops out.
  const activeQuestionId = hasInferredCoverage && questionId === "scale"
    ? questions.find(({ id }) => id !== "opportunity")?.id : questionId;
  const index = Math.max(0, questions.findIndex(({ id }) => id === activeQuestionId));
  const question = questions[index];
  const canonical = question && questionsById.get(question.id);
  const guidance = question && props.roomGuide?.questions[question.id];
  const typicalOptions = guidance?.options ?? [];
  const titleFor = (row: DiscoveryQuestion) => plainQuestionTitle(row, props.roomGuide);
  const screenId = reviewing ? "review" : question?.id;
  const previousScreenId = useRef(screenId);
  const selected = question ? selectedValues(question, props.answers) : [];
  const activeSection = sections.find(section => section.rows.some(row => row.id === question?.id));
  const roomDecision = deriveDiscoveryRoomDecision(props.answers);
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
      .map(option => plainDiscoveryOption(question?.id, option, props.roomGuide)) : [];
  let primaryOptions = options;
  if (sourceQuestion) {
    primaryOptions = Object.entries(everydaySources).flatMap(([value, label]) => {
      const option = options.find(option => option.value === value);
      return option ? [{ ...option, label }] : [];
    });
    if (isSportsVenue(props.answers)) {
      primaryOptions = [
        ...venueSources.flatMap(value => primaryOptions.filter(option => option.value === value)),
        ...primaryOptions.filter(option => !venueSources.includes(option.value)),
      ];
    }
  }
  if (laptopQuestion) {
    primaryOptions = options.filter(({ value }) => Object.hasOwn(laptopMethods, value))
      .map(option => ({ ...option, ...laptopMethods[option.value] }));
  }
  if (controlQuestion) {
    primaryOptions = options.filter(({ value }) => Object.hasOwn(everydayControlOptions, value))
      .map(({ value }) => ({ value, ...everydayControlOptions[value] }));
  }
  const optionLabels = new Map(primaryOptions.map(option => [option.value, option]));
  const displayedOptions = options
    .filter(({ value }) => (!sourceQuestion || !roomAvOutputTypes.has(value))
      && (!laptopQuestion || !Object.hasOwn(laptopDetails, value)))
    .map(option => plainDiscoveryOption(question?.id, optionLabels.get(option.value) ?? option, props.roomGuide));
  primaryOptions = primaryOptions.flatMap(({ value }) => displayedOptions.filter(option => option.value === value));
  const typical = typicalOptions.flatMap(value => displayedOptions.filter(option => option.value === value));
  if (typical.length && question?.id !== "usb") {
    primaryOptions = [...typical, ...displayedOptions.filter(({ value }) => !typicalOptions.includes(value) &&
      (question?.exclusiveValues?.includes(value) || value.startsWith("unknown-") ||
        (controlQuestion && value === "staff-mobile-control")))];
  }
  const otherOptions = question?.id !== "usb" && (typical.length || sourceQuestion || controlQuestion)
    ? displayedOptions.filter(option => !primaryOptions.some(row => row.value === option.value)) : [];
  const otherOptionLabel = controlQuestion ? "More control choices"
      : laptopQuestion ? "Other laptop connections" : "More devices";
  const disclosures = sourceQuestion ? [
    { label: "Other devices and feeds", options: otherOptions.filter(option => !incomingSourceTypes.has(option.value)) },
    { label: "Video from another room or site", options: otherOptions.filter(option => incomingSourceTypes.has(option.value)) },
    { label: "Video leaving this room", options: outgoingOptions },
  ] : [{ label: otherOptionLabel, options: otherOptions }];
  const laptopDetailOptions = laptopQuestion ? options.filter(({ value }) => Object.hasOwn(laptopDetails, value)
    && (value !== "byod-usbc-power" || selected.includes("byod-usbc-input") || selected.includes(USB_C_MST) || selected.includes(value)))
    .map(option => plainDiscoveryOption(question?.id, { value: option.value, label: laptopDetails[option.value] }, props.roomGuide)) : [];
  const hasAnswer = selected.some(value => countsForQuestion(question?.id, value)) || (question?.id === "displays" && validDisplayCount);
  const sourceRows = readDiscoverySourceInputs(props.answers["physical-source-inputs"])
    .filter(row => row.type || row.name.trim());
  const showSourceRows = sourceQuestion && (recordSourceRows || sourceRows.length > 0);
  const rowsToRecord = sourceQuestion && !showSourceRows ? [
    ...sourceTypes,
    ...outgoingOptions.filter(option => selected.includes(option.value)).map(option => option.value),
  ].map(type => ({
      type, label: plainDiscoveryOption(question?.id, options.find(option => option.value === type) ?? { value: type, label: type }, props.roomGuide).label,
      count: roomAvOutputTypes.has(type) ? 1 : discoverySourceQuantity(props.answers, type),
    })) : [];
  const canRecordRows = rowsToRecord.reduce((sum, item) => sum + item.count, 0) <= DISCOVERY_SOURCE_INPUT_MAX;

  useEffect(() => {
    previousScreenId.current = screenId;
    heading.current?.focus();
  }, [screenId]);

  function openQuestion(id: string) {
    setQuestionId(id);
    setReviewing(false);
  }

  function writeNote(id: string, value: string) {
    props.onNotesChange(previous => ({ ...previous, [id]: value }));
    props.onChanged(id);
  }

  function changeAnswer(id: string, update: (previous: DiscoveryAnswers) => DiscoveryAnswers) {
    if (props.onReviewAnswer) props.onReviewAnswer(id, update, () => props.onChanged(id));
    else {
      props.onAnswersChange(update);
      props.onChanged(canonical.id);
    }
  }

  function choose(value: string) {
    if (canonical) changeAnswer(canonical.id, previous => updateOperationalAnswer(previous, canonical, value, true));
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

  function renderOption(option: DiscoveryOption) {
    const counted = sourceQuestion && sourceTypes.includes(option.value);
    const button = (
      <button type="button" key={option.value} className="wm-room-wizard-option" aria-pressed={selected.includes(option.value)}
        data-answer-value={option.value} onClick={() => choose(option.value)}>
        <strong>{option.label}</strong>
        {typicalOptions.includes(option.value) && !sourceQuestion && <small className="wm-ui-copy block">Typical for this room</small>}
        {option.help && <small className="wm-ui-copy block">{option.help}</small>}
      </button>
    );
    if (!counted) return button;
    const key = sourceQuantityKey(option.value);
    return <div className="wm-source-quantity-card" key={option.value}>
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
      {!reviewing && startingCoverage && scaleQuestion && question?.id !== "scale" && (
        <p>
          This room covers {startingCoverage}.
          {" "}<button type="button" className="wm-ui-button wm-ui-button-secondary"
            onClick={() => { setEditScale(true); setQuestionId("scale"); }}>Change room size</button>
        </p>
      )}
      {reviewing ? (
        <section className="wm-brief-question wm-essential-section" aria-labelledby="discovery-simple-review-title">
          <h2 id="discovery-simple-review-title" ref={heading} tabIndex={-1}>Check your answers</h2>
          <p className="wm-room-wizard-intro">Check your answers. Anything still open will be marked for you to confirm.</p>
          {roomDecision && <section aria-labelledby="discovery-simple-decided-room">
            <h3 id="discovery-simple-decided-room">The room from your answers</h3>
            <RoomDecisionReading decision={roomDecision} answers={props.answers} />
          </section>}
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
                    .map(option => reviewOptionLabel(row.id, option, props.roomGuide));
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
                      const name = source.name.trim() || (option ? reviewOptionLabel(row.id, option, props.roomGuide) : source.type);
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
            ? <DiscoveryUsbOptions options={options.map(option => plainDiscoveryOption(question.id, option, props.roomGuide))} typicalUses={guidance?.options} answer={props.answers.usb} onSelect={choose} />
            : !showSourceRows && <div className="wm-room-wizard-options" role="group" aria-labelledby="discovery-simple-question-title">
            {primaryOptions.map(renderOption)}
          </div>}
          {question.id === DISPLAY_ROLES_QUESTION && <DiscoveryDisplayRoleQuantities answers={props.answers}
            onChange={update => changeAnswer(question.id, update)} />}
          {question.id === "displays" && !showScreenLayout && questionsById.has("primary-display") &&
            <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => {
              setEditScreenLayout(true);
              openQuestion("primary-display");
            }}>Add main display and repeater details</button>}
          {!showSourceRows && disclosures.filter(group => group.options.length > 0).map(group => {
            const selectedCount = group.options.filter(option => selected.includes(option.value)).length;
            return <details key={group.label} className="wm-essential-site-details" open={selectedCount > 0}>
              <summary>{group.label}{selectedCount ? ` (${selectedCount} selected)` : ""}</summary>
              <div className="wm-room-wizard-options" role="group" aria-label={group.label}>
                {group.options.map(renderOption)}
              </div>
            </details>;
          })}
          {showSourceRows && <DiscoveryInputQuestion question={{ ...question, options: options.map(option => plainDiscoveryOption(question.id, option, props.roomGuide)) }}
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
          {laptopDetailOptions.length > 0 && <details className="wm-essential-site-details">
            <summary>Plug-in locations and charging (optional)</summary>
            <div className="wm-room-wizard-options" role="group" aria-label="Optional laptop connection details">
              {laptopDetailOptions.map(renderOption)}
            </div>
          </details>}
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
          {question.id === "site-survey" && <DiscoverySiteConditions answers={props.answers} onChange={props.onAnswersChange}
            fieldIds={["site-existing-av-audio"]} compact />}
          {showRoomMeasurements && <details className="wm-essential-site-details">
            <summary>{question.id === "site-survey" ? "Capacity, measurements and building details (optional)" : "Room measurements and notes (optional)"}</summary>
            {question.id !== "site-survey" && <>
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
            </>}
            <div className="wm-room-wizard-fields">
              <label>{props.notes["room-occupancy"]?.startsWith("Starting estimate") ? "Expected number of people (starting estimate)" : "Expected number of people"}
                <input type="number" min="1" value={String(props.answers["room-occupancy"] || "")} onChange={event => {
                  const value = event.target.value;
                  props.onAnswersChange(previous => ({ ...previous, "room-occupancy": value }));
                }} />
                {props.notes["room-occupancy"] && <small>{props.notes["room-occupancy"]}</small>}
              </label>
              <RoomDimensionsFields idPrefix="essential" answers={props.answers} onChange={props.onAnswersChange} />
            </div>
            <details><summary>Building and installation conditions (optional)</summary>
              <DiscoverySiteConditions answers={props.answers} onChange={props.onAnswersChange} compact
                excludeFieldIds={question.id === "site-survey" ? ["site-existing-av-audio"] : undefined} />
            </details>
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

function reviewOptionLabel(id: string, option: DiscoveryOption, guide?: DiscoveryRoomGuide): string {
  return plainDiscoveryOption(id, option, guide).label;
}
