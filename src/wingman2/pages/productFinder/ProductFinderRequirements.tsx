import { useState } from "react";
import type { FinderFeatureAnswers, FinderFeatureQuestion } from "./productFinderFeatures";

function RequirementField({
  question,
  answers,
  onChange,
}: {
  question: FinderFeatureQuestion;
  answers: string[];
  onChange: (answers: string[]) => void;
}) {
  if (question.selection === "checkboxes") {
    return (
      <fieldset className="min-w-0 text-sm">
        <legend>{question.label}</legend>
        <p className="wm-ui-copy mt-1 mb-2">Select all that apply.</p>
        <div className="grid gap-1">
          {question.options.map(({ value, label }) => (
            <label key={value} className="flex min-h-8 cursor-pointer items-center gap-2">
              <input type="checkbox" className="size-4 shrink-0 accent-cyan-400" checked={answers.includes(value)}
                onChange={({ currentTarget }) => onChange(currentTarget.checked
                  ? [...answers, value]
                  : answers.filter(answer => answer !== value))} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  const single = question.selection === "single";
  const options = single ? question.options : question.options.filter(({ value }) => !answers.includes(value));
  return (
    <div className="min-w-0 text-sm">
      <label className="wm-product-finder-field">
        {question.label}
        <select className="wm-ui-input w-full" value={single ? answers[0] ?? "" : ""} disabled={!options.length}
          onChange={(event) => {
            const value = event.currentTarget.value;
            if (single) onChange(value ? [value] : []);
            else if (value) onChange([...answers, value]);
          }}>
          <option value="">{single ? "No preference" : "Choose a requirement"}</option>
          {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {!single && answers.length ? <ul className="wm-product-finder-selected-requirements" aria-label="Selected requirements">
        {answers.map((value) => {
          const label = question.options.find((option) => option.value === value)?.label ?? value;
          return <li key={value}>
            <button type="button" className="wm-ui-button wm-ui-button-secondary"
              aria-label={`Remove ${label}`} onClick={() => onChange(answers.filter((answer) => answer !== value))}>
              {label} <span aria-hidden="true">×</span>
            </button>
          </li>;
        })}
      </ul> : null}
    </div>
  );
}

export function ProductFinderRequirements({
  questions,
  answers,
  onChange,
  collapsed,
}: {
  questions: FinderFeatureQuestion[];
  answers: FinderFeatureAnswers;
  onChange: (id: string, values: string[]) => void;
  collapsed: boolean;
}) {
  const perPage = 3;
  const [page, setPage] = useState(() => {
    const selected = questions.findIndex(({ id }) => answers[id]?.length);
    if (selected >= 0) return Math.floor(selected / perPage);
    return collapsed ? -1 : 0;
  });
  if (!questions.length) return null;
  const lastPage = Math.ceil(questions.length / perPage) - 1;
  const currentPage = Math.min(page, lastPage);

  return (
    <fieldset>
      <legend className="text-sm font-bold">Product requirements</legend>
      {currentPage >= 0 ? <div className="wm-product-finder-requirement-options">
        {questions.slice(currentPage * perPage, (currentPage + 1) * perPage).map((question) => (
          <RequirementField key={question.id} question={question}
            answers={answers[question.id] ?? []} onChange={(values) => onChange(question.id, values)} />
        ))}
      </div> : null}
      {lastPage > 0 || collapsed ? <div className="wm-product-finder-actions">
        {currentPage > 0 ? <button type="button" className="wm-ui-button wm-ui-button-secondary"
          onClick={() => setPage(currentPage - 1)}>Previous requirements</button> : null}
        {collapsed && currentPage === 0 ? <button type="button" className="wm-ui-button wm-ui-button-secondary"
          onClick={() => setPage(-1)}>Hide additional requirements</button> : null}
        {currentPage < lastPage ? <button type="button" className="wm-ui-button wm-ui-button-secondary"
          onClick={() => setPage(currentPage + 1)}>More product requirements</button> : null}
        {lastPage > 0 && currentPage >= 0 ? <span className="wm-ui-copy text-xs">{currentPage + 1} of {lastPage + 1}</span> : null}
      </div> : null}
    </fieldset>
  );
}

export function ProductFinderFeatureFacts({ facts }: { facts: FinderFeatureQuestion[] }) {
  const confirmed = facts.filter(({ options }) => options.length);
  if (!confirmed.length) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-bold">Confirmed specifications</summary>
      <dl className="wm-product-finder-specifications">
        {confirmed.map(({ id, label, options }) => {
          const thresholds = options.every((option) => /^\d+$/.test(option.value));
          const labels = (thresholds ? options.slice(-1) : options).map((option) => option.label);
          return <div key={id}>
            <dt className="font-bold">{label}</dt>
            <dd className="wm-ui-copy">{labels.join(" · ")}</dd>
          </div>;
        })}
      </dl>
    </details>
  );
}
