import type { Dispatch, RefObject, SetStateAction } from "react";
import { ArrowLeft, ArrowRight, Cable } from "lucide-react";
import { FinderChoice } from "./ProductFinderChrome";
import type { FinderFeatureAnswers, FinderFeatureQuestion } from "./productFinderFeatures";
import { ProductFinderRequirements } from "./ProductFinderRequirements";
import type { FinderNeed } from "./productFinderRanking";

type NarrowQuestion = {
  id: string;
  label: string;
  options: Array<{ value: string; label: string; count: number }>;
};

export function ProductFinderNarrowStep({
  loading,
  question,
  candidateCount,
  labels,
  leadIcon: LeadFunctionIcon,
  onAnswer,
  onBack,
  onSeeMatches,
}: {
  loading: boolean;
  question: NarrowQuestion | undefined;
  candidateCount: number;
  labels: Record<string, string>;
  leadIcon: typeof Cable;
  onAnswer: (id: string, value?: string) => void;
  onBack: () => void;
  onSeeMatches: () => void;
}) {
  return (
    <>
      {loading ? <p className="wm-ui-copy" role="status">Checking which products fit…</p> : question && (
        <>
          <div className="wm-product-finder-step-heading">
            <p className="wm-ui-copy">{candidateCount} products still fit</p>
            <h2 className="wm-ui-title">{labels[question.id] ?? question.label}</h2>
          </div>
          <div className="wm-product-finder-workflow-grid">
            {question.options.map(({ value, label, count }) => <FinderChoice key={value} label={label}
              detail={count === 1 ? "1 product fits" : count + " products fit"} icon={LeadFunctionIcon} selected={false}
              onSelect={() => onAnswer(question.id, value)} />)}
          </div>
          <div className="wm-product-finder-actions">
            <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={onBack}>Back</button>
            <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => onAnswer(question.id)}>Not sure</button>
            <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={onSeeMatches}>See matches</button>
          </div>
        </>
      )}
    </>
  );
}

export function ProductFinderQualificationStep({
  need,
  headingRef,
  loading,
  questions,
  answers,
  onAnswersChange,
  onBack,
  onSeeMatches,
}: {
  need: FinderNeed | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  loading: boolean;
  questions: FinderFeatureQuestion[];
  answers: FinderFeatureAnswers;
  onAnswersChange: Dispatch<SetStateAction<FinderFeatureAnswers>>;
  onBack: () => void;
  onSeeMatches: () => void;
}) {
  return (
    <>
      <div className="wm-product-finder-step-heading">
        <h2 ref={headingRef as RefObject<HTMLHeadingElement>} tabIndex={-1} className="wm-ui-title">{need === "extend" ? "Check the extender requirements" : "Qualify the AV-over-IP endpoint"}</h2>
        <p className="wm-ui-copy">{need === "extend" ? "Choose the picture quality, cable and any other signals that must travel together. For detailed text or graphics on a 4K screen, check whether you need 4:4:4 colour." : "Enter the requirements you know. Choose an installed NetworkHD series if this endpoint must join an existing system."}</p>
      </div>
      {loading ? <p role="status" className="wm-ui-copy">Reading product specifications…</p> : (
        <ProductFinderRequirements questions={questions} answers={answers} collapsed={false}
          onChange={(id, values) => onAnswersChange((current) => ({ ...current, [id]: values }))} />
      )}
      <div className="wm-product-finder-actions justify-between">
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={onBack}><ArrowLeft size={16} /> Previous question</button>
        <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={onSeeMatches}>{need === "extend" ? "See extender matches" : "See endpoint matches"} <ArrowRight size={16} /></button>
      </div>
    </>
  );
}
