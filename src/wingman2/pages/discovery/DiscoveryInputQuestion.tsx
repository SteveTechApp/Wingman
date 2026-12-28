import { DiscoverySourceInputs } from "./DiscoverySourceInputs";
import { readDiscoverySourceInputs, roomAvOutputTypes, type DiscoverySourceInput } from "../../lib/discoverySourceInputs";
import { isNetworkDistributionExcluded } from "../../lib/discoveryNetworkScope";
import { DiscoveryKvmEndpoints, updateKvmEndpoint } from "./DiscoveryKvmEndpoints";
import { wmDiscoveryHasAnswer, wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import { reconcileOperationalAnswer } from "./operationalDiscovery";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";
import type { ReviewDiscoveryAnswer } from "./DiscoveryAnswerReview";

export function hasFocusedAnswer(answers: DiscoveryAnswers, id: string): boolean {
  return id === "source-device-workflows"
    ? readDiscoverySourceInputs(answers["physical-source-inputs"]).some(row => Boolean(row.type || row.name.trim()))
    : wmDiscoveryHasAnswer(answers[id]);
}

/** Guided counts a quick source choice as answered before rows replace it. */
export function hasGuidedAnswer(answers: DiscoveryAnswers, id: string): boolean {
  if (id === "source-device-workflows") {
    return hasFocusedAnswer(answers, id) || wmDiscoveryHasAnswer(answers[id]);
  }
  return hasFocusedAnswer(answers, id);
}

export function applyDiscoverySourceRows(previous: DiscoveryAnswers, rows: DiscoverySourceInput[]): DiscoveryAnswers {
  const next: DiscoveryAnswers = { ...previous, "physical-source-inputs": JSON.stringify(rows) };
  const types = [...new Set(rows.map(row => row.type).filter(Boolean))];
  const count = rows.filter(row => (row.type || row.name.trim()) && !roomAvOutputTypes.has(row.type)).length;
  const hadInputs = readDiscoverySourceInputs(previous["physical-source-inputs"]).some(row => row.name.trim() || row.type);
  if (count > 0) {
    next["source-count-exact"] = String(count);
    next.sources = count === 1 ? "one-source" : count <= 4 ? "two-four-sources"
      : count <= 8 ? "five-eight-sources" : "nine-plus-sources";
  } else if (types.length && types.every(type => roomAvOutputTypes.has(type))) {
    next["source-count-exact"] = "0";
    delete next.sources;
  } else if (hadInputs) {
    delete next["source-count-exact"];
    delete next.sources;
  }
  if (types.length) next["source-device-workflows"] = types;
  else if (hadInputs) delete next["source-device-workflows"];
  return reconcileOperationalAnswer(previous, next, "source-device-workflows", true);
}

export function DiscoveryInputQuestion({ question, answers, onAnswersChange, onReviewAnswer, onEdit, onKvmSwitch }: {
  question: DiscoveryQuestion;
  answers: DiscoveryAnswers;
  onAnswersChange: (update: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
  onReviewAnswer?: ReviewDiscoveryAnswer;
  onEdit: (id: string) => void;
  onKvmSwitch?: (value: string) => void;
}) {
  const sourceInputs = readDiscoverySourceInputs(answers["physical-source-inputs"]);
  const isSourceQuestion = question.id === "source-device-workflows";
  const isKvmQuestion = question.id === "usb-kvm-operation";
  const manualOptions = Boolean(String(answers["kvm-other-computers"] ?? "").trim())
    ? question.options.filter(option => option.value !== "kvm-single-computer") : [];
  const legacyTypes = !sourceInputs.length && isSourceQuestion
    ? question.options.filter(option => wmDiscoveryNormaliseAnswerList(answers[question.id]).includes(option.value)) : [];
  return <>
    {legacyTypes.length > 0 && <p>Previously captured sources: {legacyTypes.map(option => option.label).join(", ")}. Add a row for each physical input.</p>}
    {isSourceQuestion && <DiscoverySourceInputs rows={sourceInputs} types={question.options}
      localVideoOnly={isNetworkDistributionExcluded(answers["network-path"])} onChange={rows => {
      const id = "source-device-workflows";
      const update = (previous: DiscoveryAnswers) => applyDiscoverySourceRows(previous, rows);
      if (onReviewAnswer) onReviewAnswer(id, update, () => onEdit(id));
      else {
        onAnswersChange(update);
        onEdit(id);
      }
    }} />}
    {isKvmQuestion && <DiscoveryKvmEndpoints answers={answers} onChange={(id, value) => {
      onEdit("usb-kvm-operation");
      onAnswersChange(previous => updateKvmEndpoint(previous, id, value));
    }} />}
    {isKvmQuestion && manualOptions.length > 0 && (
      <label>When they switch computers, what should happen to the picture?
        <select value={String(answers[question.id] ?? "")} onChange={event => {
        if (event.target.value) onKvmSwitch?.(event.target.value);
        }}>
          <option value="">Choose how the picture should switch</option>
          {manualOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
    )}
  </>;
}
