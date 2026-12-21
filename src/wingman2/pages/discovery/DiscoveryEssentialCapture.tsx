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
import { HDMI_WITH_USB_HOST, USB_C_MST } from "../../lib/discoveryLaptopConnections";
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

const plainQuestions: Record<string, string> = {
  opportunity: "What will people use this room for?",
  scale: "How many rooms or areas will this AV cover?",
  "source-device-workflows": "What will send picture or sound into the room?",
  sources: "About how many sources will the room need?",
  "byod-connection-points": "How should people connect their own laptops?",
  "primary-display": "What will people look at?",
  "repeater-displays": "Are there extra screens so everyone can see?",
  displays: "How many separate video feeds do the screens need?",
  "display-behaviour": "What should the screens show?",
  "signal-standard": "How sharp does the picture need to be?",
  "uc-purpose": "Will people make video calls, record or stream from this room?",
  "stream-feed": "What should viewers see and hear on the live stream?",
  "stream-audience": "Where will people watch the live stream?",
  "locations-connections": "Where will people plug in, and where will fixed equipment go?",
  "site-survey": "What do we already know about the site?",
  "network-path": "Will video travel over the building's network?",
  "avoip-profile": "What does video over the network need to do?",
  control: "How should people operate the room?",
};

const everydaySources: Record<string, string> = {
  "user-laptops": "Laptops people bring",
  "mobile-tablet-sources": "Phones or tablets people bring",
  "room-pc-uc-source": "Room computer",
  "signage-media-players": "Media or signage player",
  "broadcast-tv-feeds": "TV or satellite box",
  "teaching-visualisers": "Document camera or visualiser",
  "wireless-casting-source": "Wireless sharing receiver",
  "customer-existing-source": "Other equipment already on site",
  "unknown-source-devices": "I can only estimate the source count",
};

const laptopMethods: Record<string, Pick<DiscoveryOption, "label" | "help">> = {
  "byod-hdmi-input": { label: "HDMI cable", help: "Share picture and sound." },
  [HDMI_WITH_USB_HOST]: { label: "HDMI + USB host", help: "Use HDMI for picture and sound and a separate USB cable for room devices such as a camera or microphone." },
  "byod-usbc-input": { label: "USB-C cable", help: "Share the picture and, if supported, use room devices." },
  [USB_C_MST]: { label: "USB-C MST", help: "Extend the laptop desktop across separate screens from one USB-C connection." },
  "byod-wireless-receiver": { label: "Wireless sharing", help: "Share the picture without plugging in a video cable." },
};

const laptopDetails: Record<string, string> = {
  "byod-usbc-power": "Charge the laptop over USB-C",
  "byod-in-desk-box": "Built-in socket at the table",
  "byod-table-fly-lead": "Cable ready to plug in at the table",
  "byod-wall-plate": "Socket on the wall",
  "byod-floor-box": "Socket in the floor",
  "byod-lectern-panel": "Socket at the lectern",
};

const everydayControlOptions: Record<string, Pick<DiscoveryOption, "label" | "help">> = {
  "simple-auto": { label: "Start automatically or with one button" },
  "no-user-control": { label: "No controls needed in the room", help: "The picture is fixed or managed elsewhere." },
  "front-panel-remote": { label: "Use a remote or equipment buttons" },
  "wall-keypad": { label: "Use buttons on the wall" },
  "touch-panel": { label: "Use a room touchscreen" },
  "staff-mobile-control": { label: "Use a phone or tablet app", help: "Confirm which devices people can use, how they sign in and which network they need." },
  "unknown-control": { label: "Not sure yet" },
};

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
  const titleFor = (row: DiscoveryQuestion) => questionTitle(row, props.roomGuide);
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
    ? options.filter(option => roomAvOutputTypes.has(option.value) && selected.includes(option.value)) : [];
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
    .map(option => contextualOption(question?.id, optionLabels.get(option.value) ?? option, props.roomGuide));
  primaryOptions = primaryOptions.flatMap(({ value }) => displayedOptions.filter(option => option.value === value));
  const typical = typicalOptions.flatMap(value => displayedOptions.filter(option => option.value === value));
  if (typical.length && question?.id !== "usb") {
    primaryOptions = [...typical, ...displayedOptions.filter(({ value }) => !typicalOptions.includes(value) &&
      (question?.exclusiveValues?.includes(value) || value.startsWith("unknown-") ||
        (controlQuestion && value === "staff-mobile-control")))];
  }
  const otherOptions = question?.id !== "usb" && (typical.length || sourceQuestion || controlQuestion)
    ? displayedOptions.filter(option => !primaryOptions.some(row => row.value === option.value)) : [];
  const otherOptionLabel = controlQuestion ? "More control options"
      : laptopQuestion ? "Other laptop connections" : "Other options for this room";
  const disclosures = sourceQuestion ? [
    { label: "Other devices and feeds", options: otherOptions.filter(option => !incomingSourceTypes.has(option.value)) },
    { label: "Incoming feeds from another system or location", options: otherOptions.filter(option => incomingSourceTypes.has(option.value)) },
    { label: "Recorded feeds going out of the room", options: outgoingOptions },
  ] : [{ label: otherOptionLabel, options: otherOptions }];
  const laptopDetailOptions = laptopQuestion ? options.filter(({ value }) => Object.hasOwn(laptopDetails, value)
    && (value !== "byod-usbc-power" || selected.includes("byod-usbc-input") || selected.includes(USB_C_MST) || selected.includes(value)))
    .map(option => contextualOption(question?.id, { value: option.value, label: laptopDetails[option.value] }, props.roomGuide)) : [];
  const hasAnswer = selected.some(value => countsForQuestion(question?.id, value)) || (question?.id === "displays" && validDisplayCount);
  const sourceRows = readDiscoverySourceInputs(props.answers["physical-source-inputs"])
    .filter(row => row.type || row.name.trim());
  const showSourceRows = sourceQuestion && (recordSourceRows || sourceRows.length > 0);
  const rowsToRecord = sourceQuestion && !showSourceRows ? [...sourceTypes, ...outgoingOptions.map(option => option.value)]
    .map(type => ({
      type, label: contextualOption(question?.id, options.find(option => option.value === type) ?? { value: type, label: type }, props.roomGuide).label,
      count: roomAvOutputTypes.has(type) ? 1 : discoverySourceQuantity(props.answers, type),
    })) : [];
  const canRecordRows = rowsToRecord.reduce((sum, item) => sum + item.count, 0) <= DISCOVERY_SOURCE_INPUT_MAX;

  useEffect(() => {
    if (previousScreenId.current === screenId) return;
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
      props.onChanged(id);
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
            onClick={() => openQuestion(section.rows[0].id)}>{section.title}</button>
        ))}
        <button type="button" className={reviewing ? "wm-guided-chip is-active" : "wm-guided-chip"} aria-current={reviewing ? "step" : undefined}
          onClick={() => setReviewing(true)}>Review</button>
      </nav>
      {props.roomGuide && <DiscoveryRoomGuidePanel guide={props.roomGuide} />}
      {!reviewing && startingCoverage && scaleQuestion && question?.id !== "scale" && (
        <p>
          Starting coverage is {startingCoverage}.
          {" "}<button type="button" className="wm-ui-button wm-ui-button-secondary"
            onClick={() => { setEditScale(true); setQuestionId("scale"); }}>Change coverage</button>
        </p>
      )}
      {reviewing ? (
        <section className="wm-brief-question wm-essential-section" aria-labelledby="discovery-simple-review-title">
          <h2 id="discovery-simple-review-title" ref={heading} tabIndex={-1}>Review the room brief</h2>
          <p className="wm-room-wizard-intro">Check what you captured. Open questions carry forward for confirmation.</p>
          {roomDecision && <section aria-labelledby="discovery-simple-decided-room">
            <h3 id="discovery-simple-decided-room">The room this brief decides</h3>
            <RoomDecisionReading decision={roomDecision} answers={props.answers} />
          </section>}
          {sections.map(section => (
            <details key={section.id} className="wm-essential-site-details">
              <summary>{section.title} ({section.rows.filter(row => {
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
                      ? [...discoveryDisplayRoleLines(props.answers), ...(displayFeeds ? [`Total video feeds: ${displayFeeds.min}`] : [])].join(" · ")
                      : row.id === "displays" && validDisplayCount
                      ? `${exactDisplayCount} video ${exactDisplayCount === "1" ? "feed" : "feeds"}`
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
              {(!guidance || question.contextualCopy) && <p className="wm-room-wizard-intro">{questionPrompt(question)}</p>}
              {guidance && <p className="wm-ui-copy" data-testid="discovery-room-question-guidance">{guidance.typical}</p>}
              {!showSourceRows && question.id !== "usb" && question.selectionMode === "multiple" && <p className="wm-room-wizard-intro">Choose all that apply.</p>}
            </div>
          </header>
          {question.id === "displays" && distributedDisplays && <DiscoveryExactQuantity
            key={exactDisplayCount} value={exactDisplayCount} label="Exact number of video feeds"
            min={minimumDisplayCount} onApply={applyDisplayCount} />}
          {question.id === "usb"
            ? <DiscoveryUsbOptions options={options} typicalUses={guidance?.options} answer={props.answers.usb} onSelect={choose} />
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
          {showSourceRows && <DiscoveryInputQuestion question={{ ...question, options: options.map(option => contextualOption(question.id, option, props.roomGuide)) }}
            answers={props.answers} onAnswersChange={props.onAnswersChange} onReviewAnswer={props.onReviewAnswer} onEdit={props.onChanged} />}
          {sourceQuestion && !showSourceRows && canRecordRows && <button type="button" className="wm-ui-button wm-ui-button-secondary"
            onClick={openSourceRows}>Record devices and positions</button>}
          {sourceQuestion && (
            <details className="wm-essential-site-details">
              <summary>Device details (optional)</summary>
              <label className="wm-room-wizard-field-wide">Device names, equipment to keep and connections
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
            onClick={() => setRecordSourceRows(false)}>Use source type choices</button>}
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
          {!laptopQuestion && !controlQuestion && question.why && <details><summary>Why we ask</summary><p className="wm-ui-copy">{question.why}</p></details>}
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
            {last ? <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={() => setReviewing(true)}>Review room brief</button>
              : <button type="button" className="wm-ui-button wm-ui-button-primary" data-testid="discovery-simple-next"
                onClick={() => setQuestionId(questions[index + 1]?.id)}>{hasAnswer ? "Next question" : "Skip for now"}</button>}
          </div>
        </section>
      )}
      <p className="wm-ui-copy wm-discovery-save-status" role="status" aria-live="polite" aria-atomic="true">{props.savedMessage}</p>
      <div className="wm-room-wizard-actions">
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onSave} disabled={props.savePending}>Save room brief</button>
        {reviewing && props.onReviewDrawings && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onReviewDrawings}>Review drawings</button>}
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={props.onDetails}>More room questions</button>
        {reviewing && <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={props.onContinue}>See room recommendations</button>}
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

function questionTitle(question: DiscoveryQuestion, guide?: DiscoveryRoomGuide): string {
  return question.contextualCopy ? question.question : guide?.questions[question.id]?.question ?? plainQuestions[question.id] ?? question.question;
}

function questionPrompt(question: DiscoveryQuestion): string {
  if (question.contextualCopy) return question.prompt;
  switch (question.id) {
    case "opportunity": return "Choose the closest match for what people need to do.";
    case "scale": return "Choose the scope across one room or several areas. Add the exact size and people in Room & site.";
    case "source-device-workflows": return "Include fixed room equipment, devices people bring and video from elsewhere.";
    case "sources": return "Count the devices or feeds that can send a picture.";
    case "byod-connection-points": return "Choose how people will connect a laptop they bring.";
    case "uc-purpose": return "Choose everything the room needs to do. A live stream sends video out to viewers.";
    case "locations-connections": return "Pick the places you know, such as the table, lectern, screen wall or equipment rack.";
    case "site-survey": return "Record the equipment that will stay, plus any measurements or installation details you know. Choose who will check the rest.";
    case "control": return "Choose how people will start the room or change the picture.";
    default: return question.prompt;
  }
}

function contextualOption(id: string | undefined, option: DiscoveryOption, guide?: DiscoveryRoomGuide): DiscoveryOption {
  const detail = id && guide?.questions[id]?.optionDetails?.[option.value];
  return detail ? { ...option, ...detail } : option;
}

function reviewOptionLabel(id: string, option: DiscoveryOption, guide?: DiscoveryRoomGuide): string {
  const contextualLabel = guide?.questions[id]?.optionDetails?.[option.value]?.label;
  if (contextualLabel) return contextualLabel;
  switch (id) {
    case "source-device-workflows": return everydaySources[option.value] ?? option.label;
    case "byod-connection-points": return laptopMethods[option.value]?.label ?? laptopDetails[option.value] ?? option.label;
    case "control": return everydayControlOptions[option.value]?.label ?? option.label;
    default: return option.label;
  }
}
