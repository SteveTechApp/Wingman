import { useEffect, useRef, useState } from "react";
import { DISPLAY_ROLES_QUESTION, discoveryDisplayRoleLines } from "../../lib/discoveryDisplayRoles";
import type { PurposeFirstRoom } from "../../lib/discoveryPurposeFirst";
import { listedDiscoverySourceCount } from "../../lib/discoverySourceCount";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";
import { DiscoveryDisplayRoleQuantities } from "./DiscoveryDisplayRoleQuantities";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";
import { applyExactQuantity, reconcileOperationalAnswer, updateOperationalAnswer } from "./operationalDiscovery";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import { DISCOVERY_NO_EXISTING_AV } from "./discoverySiteFacts";
import { updateDiscoverySiteFieldAnswer } from "./discoverySiteSurveyRules";

const callHosts = [
  ["A visitor's laptop", ["byom-user-laptop"]],
  ["A room computer", ["room-pc-conferencing"]],
  ["A laptop and a room computer", ["byom-user-laptop", "room-pc-conferencing"]],
  ["Screen sharing only, no calls", []],
  ["Not sure yet", ["unknown-uc"]],
] as const;

const sourceBands = [[1, "one-source"], [4, "two-four-sources"], [8, "five-eight-sources"], [256, "nine-plus-sources"]] as const;
const retainedField = "site-existing-av-audio";
const knownNone = DISCOVERY_NO_EXISTING_AV;

function values(answers: DiscoveryAnswers, id: string): string[] {
  return [answers[id]].flat().filter((value): value is string => Boolean(value));
}

export function DiscoveryPurposeFirst({ room, answers, questions, resume, onChange, onReview, onDetails }: {
  room: PurposeFirstRoom;
  answers: DiscoveryAnswers;
  questions: DiscoveryQuestion[];
  resume: boolean;
  onChange: ReviewDiscoveryAnswer;
  onReview: () => void;
  onDetails: () => void;
}) {
  const [step, setStep] = useState(resume ? "review" : "");
  const [returnToReview, setReturnToReview] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const bar = room.environment === "sports";
  const questionFor = (id: string) => questions.find(question => question.id === id);
  const roleQuestion = questionFor(DISPLAY_ROLES_QUESTION);
  const routingQuestion = questionFor("display-behaviour");
  const primaryQuestion = questionFor("primary-display");
  const sourceQuestion = questionFor("sources");
  // Calls are captured before the call-platform question opens, so ask the
  // resolver for its choices under a call workflow instead of hard-coding them.
  const callPlatformQuestion = questionFor("uc-platform") ?? resolveDiscovery({
    ...answers, "uc-purpose": ["video-conferencing"],
  }, { application: String(answers.opportunity ?? "") }).questions.find(question => question.id === "uc-platform");
  const purposeValues = new Set(questionFor("uc-purpose")?.options.map(option => option.value));
  const platformValues = new Set(callPlatformQuestion?.options.map(option => option.value));
  const callChoices = callHosts.filter(([, hosts]) => hosts.length === 0
    ? purposeValues.has("no-uc")
    : hosts[0] === "unknown-uc"
      ? purposeValues.has("unknown-uc")
      : purposeValues.has("video-conferencing") && hosts.every(host => platformValues.has(host)));
  const screenChoices = [
    ["One shared screen", "single-large-flat-panel"],
    ["Two shared screens", "dual-large-flat-panels"],
    ["Not sure yet", "unknown-primary-display"],
  ].filter(([, value]) => primaryQuestion?.options.some(option => option.value === value));
  const routingChoices = [
    ["Show the same programme everywhere", "same-content-all-displays"],
    ["Choose separately by area or screen", "independent-routing-per-display"],
    ["Not sure yet", "unknown-display-behaviour"],
  ].filter(([, value]) => routingQuestion?.options.some(option => option.value === value));
  const host = values(answers, "uc-platform");
  const workflows = values(answers, "uc-purpose");
  const call = callHosts.find(([, hosts]) => hosts[0] === "unknown-uc" ? workflows.includes("unknown-uc") : hosts.length
    ? hosts.length === host.length && hosts.every(item => host.includes(item)) && workflows.includes("video-conferencing")
    : workflows.includes("no-uc"));
  const roles = values(answers, DISPLAY_ROLES_QUESTION);
  const roleLines = discoveryDisplayRoleLines(answers);
  const routing = values(answers, "display-behaviour");
  const sourceCount = listedDiscoverySourceCount(answers) ?? (String(answers["source-count-exact"] ?? "") || undefined);
  const sourceReading = sourceCount ?? sourceQuestion?.options.find(option => option.value === answers.sources && option.value !== "unknown-sources")?.label;
  const steps = bar ? [
    { id: "roles", title: "What should customers see around the bar?", reading: roleLines.length ? roleLines.join(" · ") : "To confirm" },
    ...(roleLines.length ? [{ id: "quantities", title: "How many screens or feeds serve each purpose?", reading: roleLines.join(" · ") }] : []),
    { id: "routing", title: "Should areas show different things at the same time?", reading: routingQuestion?.options.filter(option => routing.includes(option.value) && !option.value.startsWith("unknown-")).map(option => option.label).join(" · ") || "To confirm" },
    { id: "sources", title: "How many feeds can the bar choose from?", reading: sourceReading ? String(sourceReading) : "To confirm" },
  ] : [
    { id: "calls", title: "How will people run video calls?", reading: call?.[0] === "Not sure yet" ? "Not sure yet" : call?.[0] || host.map(value => questionFor("uc-platform")?.options.find(option => option.value === value)?.label ?? value).join(" · ") || "To confirm" },
    { id: "screens", title: "How many screens will the room use?", reading: questionFor("primary-display")?.options.find(option => option.value === answers["primary-display"] && !option.value.startsWith("unknown-"))?.label || "To confirm" },
    { id: "retained", title: "Is there AV equipment the customer wants to keep?", reading: String(answers[retainedField] || "To confirm") },
  ];
  const index = Math.max(0, steps.findIndex(item => item.id === step));
  const active = steps[index];
  const reviewing = step === "review";
  const screen = reviewing ? "review" : active.id;
  useEffect(() => { heading.current?.focus(); }, [screen]);

  function advance(next = steps[index + 1]?.id ?? "review") {
    setStep(returnToReview ? "review" : next);
    setReturnToReview(false);
  }

  function choose(id: string, value: string | string[], next?: string) {
    if (id === retainedField) {
      onChange(id, previous => updateDiscoverySiteFieldAnswer(previous, id, String(value)), () => advance(next));
      return;
    }
    onChange(id, previous => reconcileOperationalAnswer(previous, { ...previous, [id]: value }, id, false), () => advance(next));
  }

  function chooseCall(hosts: readonly string[]) {
    onChange("uc-purpose", previous => {
      const otherWorkflows = values(previous, "uc-purpose").filter(value => !["video-conferencing", "no-uc", "unknown-uc"].includes(value));
      const unknown = hosts.includes("unknown-uc");
      const callWorkflow = unknown ? "unknown-uc" : hosts.length ? "video-conferencing" : "no-uc";
      const next = reconcileOperationalAnswer(previous, {
        ...previous, "uc-purpose": callWorkflow === "video-conferencing" || !otherWorkflows.length
          ? [...otherWorkflows, callWorkflow] : otherWorkflows,
      }, "uc-purpose", false);
      if (!hosts.length || unknown) return next;
      return reconcileOperationalAnswer(next, { ...next, "uc-platform": [...hosts] }, "uc-platform", false);
    }, () => advance());
  }

  function chooseScreens(primary: string) {
    if (primary === "unknown-primary-display") {
      onChange("primary-display", previous => {
        const next = { ...previous };
        delete next.displays;
        delete next["display-count-exact"];
        next["primary-display"] = primary;
        return reconcileOperationalAnswer(previous, next, "primary-display", false);
      }, () => advance());
      return;
    }
    const two = primary === "dual-large-flat-panels";
    onChange("primary-display", previous => reconcileOperationalAnswer(previous, {
      ...previous,
      "primary-display": primary,
      "repeater-displays": "no-repeater-displays",
      displays: two ? "two-displays" : "one-display",
      "display-count-exact": two ? "2" : "1",
    }, "primary-display", false), () => advance());
  }

  const option = (label: string, selected: boolean, action: () => void) => <button key={label} type="button"
    className="wm-room-wizard-option" aria-pressed={selected} onClick={action}><strong>{label}</strong></button>;

  return <section className="wm-room-wizard wm-brief-question" aria-labelledby="purpose-first-question">
    <p className="wm-room-wizard-eyebrow">{room.name} · {reviewing ? "Check answers" : "Describe the room"}</p>
    <h1 id="purpose-first-question" className="wm-ui-title text-2xl font-bold" ref={heading} tabIndex={-1}>{reviewing ? "Check your answers" : active.title}</h1>
    {reviewing ? <>
      <p className="wm-ui-copy">Anything still open is marked for you to confirm.</p>
      <ul className="wm-guided-summary-list">
        {steps.filter(item => item.id !== "quantities").map(item => <li key={item.id} className="wm-guided-summary-row">
          <strong>{item.title}</strong><span>{item.reading}</span>
          <button type="button" className="wm-guided-chip" aria-label={`Edit answer: ${item.title}`} onClick={() => {
            setReturnToReview(true);
            setStep(item.id);
          }}>Edit answer</button>
        </li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={onReview}>See recommended products</button>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={onDetails}>See all room questions</button>
      </div>
    </> : <>
      {active.id === "calls" && <>
        <p className="wm-ui-copy">This tells Wingman which computer needs the room camera and microphone.</p>
        <div className="wm-room-wizard-options">{callChoices.map(([label, hosts]) => option(label, call?.[0] === label, () => chooseCall(hosts)))}</div>
      </>}
      {active.id === "screens" && <>
        <p className="wm-ui-copy">Choose how many screens share the main picture. For projectors or extra screens, use all room questions.</p>
        <div className="wm-room-wizard-options">
          {screenChoices.map(([label, value]) => option(label, answers["primary-display"] === value, () => chooseScreens(value)))}
        </div>
      </>}
      {active.id === "retained" && <form className="wm-room-wizard-fields" onSubmit={event => {
        event.preventDefault();
        const value = String(new FormData(event.currentTarget).get(retainedField) ?? "").trim();
        choose(retainedField, value);
      }}>
        <label>Equipment to keep (optional)
          <input className="wm-ui-input" name={retainedField} defaultValue={String(answers[retainedField] ?? "")} placeholder="Existing screen, speakers or room computer…" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="wm-ui-button wm-ui-button-primary">Continue</button>
          <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => choose(retainedField, knownNone)}>No existing AV to keep</button>
          <button type="button" className="wm-guided-chip" onClick={() => choose(retainedField, "")}>Not sure yet</button>
        </div>
      </form>}
      {active.id === "roles" && <>
        <p className="wm-ui-copy">Choose all that apply. We’ll ask how many of each next.</p>
        <div className="wm-room-wizard-options">
          {roleQuestion?.options.map(item => option(item.value === "unknown-display-roles" ? "Not sure yet" : item.label, roles.includes(item.value),
            () => onChange(DISPLAY_ROLES_QUESTION, previous => updateOperationalAnswer(previous, roleQuestion, item.value))))}
        </div>
        <button type="button" className="wm-ui-button wm-ui-button-primary justify-self-start" onClick={() => {
          if (roleLines.length && returnToReview) setStep("quantities");
          else advance();
        }}>Continue</button>
      </>}
      {active.id === "quantities" && <>
        <DiscoveryDisplayRoleQuantities answers={answers} onChange={update => onChange(DISPLAY_ROLES_QUESTION, update)} />
        <p className="wm-ui-copy">Leave any unknown quantities blank.</p>
        <button type="button" className="wm-ui-button wm-ui-button-primary justify-self-start" onClick={() => advance()}>Continue</button>
      </>}
      {active.id === "routing" && <>
        <p className="wm-ui-copy">For example, one area could show a different match while the menu stays up.</p>
        <div className="wm-room-wizard-options">
          {routingChoices.map(([label, value]) => option(label, routing.includes(value), () => choose("display-behaviour", value.startsWith("unknown-") ? [value] :
            [...routing.filter(item => !["same-content-all-displays", "independent-routing-per-display", "unknown-display-behaviour"].includes(item)), value])))}
        </div>
      </>}
      {active.id === "sources" && (listedDiscoverySourceCount(answers) !== undefined
        ? <><p>Discovery already has {sourceCount} inputs recorded.</p><button type="button" className="wm-ui-button wm-ui-button-primary justify-self-start" onClick={() => advance()}>Continue</button></>
        : <form className="wm-room-wizard-fields" onSubmit={event => {
          event.preventDefault();
          const count = String(new FormData(event.currentTarget).get("feeds") ?? "");
          onChange("sources", previous => {
            if (count) return applyExactQuantity(previous, sourceQuestion, "source-count-exact", sourceBands, count) ?? previous;
            const next: DiscoveryAnswers = { ...previous, sources: "unknown-sources" };
            delete next["source-count-exact"];
            return reconcileOperationalAnswer(previous, next, "sources", false);
          }, () => advance());
        }}>
          <p className="wm-ui-copy">Count each sports receiver and each separate menu or promotions player once. Leave blank if you’ll check.</p>
          <label>Available feeds<input className="wm-ui-input" name="feeds" type="number" min="1" max="256" step="1" defaultValue={sourceCount} /></label>
          <button type="submit" className="wm-ui-button wm-ui-button-primary justify-self-start">Check answers</button>
        </form>)}
      <div className="flex flex-wrap gap-2">
        {(index > 0 || returnToReview) && <button type="button" className="wm-guided-chip" onClick={() => {
          if (returnToReview) setReturnToReview(false);
          setStep(returnToReview ? "review" : steps[index - 1].id);
        }}>{returnToReview ? "Back to answers" : "Back"}</button>}
        <button type="button" className="wm-guided-chip" onClick={onDetails}>See all room questions</button>
      </div>
    </>}
  </section>;
}
