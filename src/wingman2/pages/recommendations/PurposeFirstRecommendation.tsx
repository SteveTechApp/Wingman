import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { SectionCard } from "../../components/SectionCard";
import type { resolveRecommendationSystemSlots, RecommendationDecision } from "../../features/recommendations";
import { purposeFirstDiscoveryUrl } from "../../lib/discoveryResume";
import type { SystemSlot } from "../../lib/discoverySystemDesign";

type Props = {
  architecture: string;
  projectId: string;
  slots: ReturnType<typeof resolveRecommendationSystemSlots>["systemSlots"];
  chosenFor: (slot: SystemSlot, candidates: RecommendationDecision[]) => { sku: string } | undefined;
  hasOpenRoles: boolean;
  questionCount: number;
  questions: ReactNode;
  verification: string[];
  onBuildProposal: () => void;
  onReviewSystem: () => void;
};

export function PurposeFirstRecommendation({
  architecture, projectId, slots, chosenFor, hasOpenRoles, questionCount, questions, verification,
  onBuildProposal, onReviewSystem,
}: Props) {
  return <SectionCard title="Proposed setup" subtitle={architecture}>
    <ul className="wm-rec-check-list">
      {slots.map(({ slot, candidates, ucCovered }) => {
        const sku = chosenFor(slot, candidates)?.sku ?? (!ucCovered && slot.supply === "wyrestorm" ? candidates[0]?.sku : undefined);
        return <li key={slot.kind}>
          <div className="wm-rec-check-copy">
            <strong>{slot.label}{sku ? ` · ${slot.quantity} × ${sku}` : ""}</strong>
            <p>{slot.purpose}</p>
          </div>
        </li>;
      })}
    </ul>
    {hasOpenRoles && <p>Some equipment roles still need confirmation.</p>}
    {questionCount > 0 && <details className="mt-4">
      <summary>Questions to confirm ({questionCount})</summary>
      {questions}
    </details>}
    {verification.length > 0 && <details className="mt-4">
      <summary>Site and technical checks ({verification.length})</summary>
      <ul>{verification.map(item => <li key={item}>{item}</li>)}</ul>
    </details>}
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={onBuildProposal}>Build AV proposal draft</button>
      <Link className="wm-ui-button wm-ui-button-secondary" to={purposeFirstDiscoveryUrl(projectId)}>Edit room answers</Link>
      <button type="button" className="wm-guided-chip" onClick={onReviewSystem}>Review full system</button>
    </div>
  </SectionCard>;
}
