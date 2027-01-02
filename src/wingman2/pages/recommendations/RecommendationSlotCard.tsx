import { manualSource } from "../../lib/roomEquipmentSchedule";
import { useEffect, useState } from "react";
import { AlertTriangle, Check, Link2, Route } from "lucide-react";

import { WhyThisLeadCallout } from "../../components/WhyThisLeadCallout";
import type { RecommendationDecision } from "../../features/recommendations";
import type { StoredProductSelection } from "../../features/projects";
import type { SystemSlot } from "../../lib/discoverySystemDesign";
import type { LeadRankingExplanation } from "../../lib/leadRankingExplanation";
import { shouldShowRecommendationAlternatives } from "../../lib/recommendationSafety";
import { retiredSelectedProduct } from "../../lib/selectedProductLifecycle";
import { normaliseSkuKey } from "../../lib/skuAliasResolver";
import { productEvidenceStatus } from "../../lib/productEvidenceFreshness";
import { decisionTitle } from "./recommendationDecisionCopy";

/**
 * One system role card on the Recommendations build stage. It shows the product
 * that fills the role, warns when that selection is retired, and keeps the
 * role's alternatives panel for changing it — offering the lifecycle successor
 * first, then the recommendation alternatives for the role.
 */
export function RecommendationSlotCard({
  slot,
  index,
  chosen,
  candidates,
  ucCovered,
  leadExplanation,
  showAlternatives,
  selectionBlocked,
  decisionPool,
  onUseDecision,
  onSwapToSuccessor,
}: {
  slot: SystemSlot;
  index: number;
  chosen?: StoredProductSelection;
  candidates: RecommendationDecision[];
  ucCovered?: boolean;
  leadExplanation?: LeadRankingExplanation;
  showAlternatives: boolean;
  selectionBlocked: boolean;
  decisionPool: ReadonlyMap<string, RecommendationDecision>;
  onUseDecision: (decision: RecommendationDecision) => void;
  onSwapToSuccessor: (successorSku: string, decision?: RecommendationDecision) => void;
}) {
  const lead = candidates[0];
  const manual = chosen?.source === manualSource;
  const retired = chosen && !manual ? retiredSelectedProduct(chosen.sku) : null;
  const successor = retired?.successor;
  const successorKey = successor ? normaliseSkuKey(successor.sku) : "";
  const successorDecision = successorKey
    ? (candidates.find((decision) => normaliseSkuKey(decision.sku) === successorKey) ??
      decisionPool.get(successorKey))
    : undefined;
  const displayed = chosen
    ? { sku: chosen.sku, title: chosen.title || chosen.sku }
    : lead
      ? { sku: lead.sku, title: decisionTitle(lead) }
      : null;
  const shownKey = displayed ? normaliseSkuKey(displayed.sku) : "";
  const displayedEvidence = displayed && !manual ? productEvidenceStatus(displayed.sku) : null;
  const showLeadExplanation = Boolean(
    !manual && leadExplanation && lead && (!chosen || normaliseSkuKey(chosen.sku) === normaliseSkuKey(lead.sku)),
  );
  const canShowAlternatives =
    Boolean(retired) || shouldShowRecommendationAlternatives(showAlternatives);
  const alternatives = canShowAlternatives
    ? candidates.filter((decision) => {
        const key = normaliseSkuKey(decision.sku);
        return key !== shownKey && key !== successorKey;
      })
    : [];
  const hasSuccessorOption = Boolean(successor && successorKey !== shownKey);
  const swapCount = (hasSuccessorOption ? 1 : 0) + alternatives.length;
  const [panelOpen, setPanelOpen] = useState(Boolean(retired));
  const retiredSku = retired?.sku ?? "";

  useEffect(() => {
    if (retiredSku) setPanelOpen(true);
  }, [retiredSku]);

  const blockedTitle = selectionBlocked
    ? "Resolve the stranded discovery answers before selecting a product."
    : undefined;

  return (
    <article className={`wm-rec-slot${slot.supply === "external" ? " is-external" : ""}${!lead && slot.supply === "wyrestorm" && !ucCovered ? " is-unresolved" : ""}${ucCovered ? " is-uc-covered" : ""}`}>
      <div className="wm-rec-slot-index">{index + 1}</div>
      <div className="wm-rec-slot-copy">
        <div className="wm-rec-slot-title-row">
          <div>
            <span className="wm-rec-slot-role">System role</span>
            <h3>{slot.label}</h3>
          </div>
          <div className="wm-rec-slot-badges">
            <span className={slot.required ? "is-required" : "is-optional"}>{slot.required ? "Required" : "Optional"}</span>
            <span>Qty {slot.quantity}</span>
          </div>
        </div>
        <p className="wm-rec-slot-purpose">{slot.purpose}</p>

        {slot.supply === "external" ? (
          <div className="wm-rec-external-dependency">
            <Link2 size={20} aria-hidden="true" />
            <div>
              <strong>Mandatory external dependency</strong>
              <span>Specify the LED manufacturer’s processor/controller separately. It is required, but it is not a WyreStorm product.</span>
            </div>
          </div>
        ) : displayed ? (
          <div className="wm-rec-lead-product">
            <div className="wm-rec-product-check"><Check size={18} aria-hidden="true" /></div>
            <div>
              <span>{manual ? "Manual substitution · verify compatibility in room equipment" : chosen ? "Selected for this role" : "Best fit for this role"}</span>
              <strong>{displayed.sku}</strong>
              <p>{displayed.title}</p>
              {displayedEvidence ? (
                <small data-evidence-status={displayedEvidence.state} title={displayedEvidence.detail}>
                  Evidence: {displayedEvidence.label}
                  {displayedEvidence.sourceUrl ? <> · <a href={displayedEvidence.sourceUrl} target="_blank" rel="noreferrer">Source</a></> : null}
                </small>
              ) : null}
            </div>
            {chosen || !lead ? null : (
              <button
                type="button"
                className="wm-ui-button wm-ui-button-secondary"
                disabled={selectionBlocked}
                title={blockedTitle}
                onClick={() => onUseDecision(lead)}
              >
                Add role
              </button>
            )}
          </div>
        ) : ucCovered ? (
          <div className="wm-rec-uc-covered">
            <Check size={20} aria-hidden="true" />
            <div><strong>Covered by UC all-in-one</strong><span>This role is built into the selected UC video bar or speakerphone. No separate product is needed.</span></div>
          </div>
        ) : (
          <div className="wm-rec-unresolved">
            <AlertTriangle size={20} aria-hidden="true" />
            <div><strong>Product not resolved</strong><span>This role still belongs on the quote. Validate it with pre-sales before sending.</span></div>
          </div>
        )}

        {retired && chosen ? (
          <aside
            className="mt-3 flex flex-wrap items-start gap-3 rounded-xl border border-amber-400/50 bg-amber-400/10 p-3"
            aria-label={`Retired selected product ${chosen.sku}`}
            data-testid="retired-product-warning"
          >
            <AlertTriangle className="mt-0.5 shrink-0 text-amber-300" size={18} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <strong className="block text-sm">Retired selected product: {chosen.sku}</strong>
              <span className="mt-1 block text-xs leading-5 wm-ui-copy">
                {retired.lifecycle.note}
                {hasSuccessorOption && successor
                  ? ` Swap to ${successor.sku} or choose another current product for this role.`
                  : " Choose a current alternative for this role before you issue the proposal."}
              </span>
            </div>
            {hasSuccessorOption && successor ? (
              <button
                type="button"
                className="wm-ui-button wm-ui-button-primary shrink-0"
                disabled={selectionBlocked}
                title={blockedTitle}
                onClick={() => onSwapToSuccessor(successor.sku, successorDecision)}
              >
                Swap to {successor.sku}
              </button>
            ) : null}
          </aside>
        ) : null}

        {showLeadExplanation && leadExplanation ? (
          <WhyThisLeadCallout
            explanation={leadExplanation}
            testId={`recommendation-why-lead-${slot.kind}`}
            variant="recommendation"
          />
        ) : null}

        <div className="wm-rec-slot-evidence"><Route size={15} aria-hidden="true" /><span>Included because {slot.derivedFrom.join(" · ")}</span></div>

        {!manual && canShowAlternatives && (hasSuccessorOption || alternatives.length > 0 || retired) ? (
          <details
            className="wm-rec-alternatives"
            open={panelOpen}
            onToggle={(event) => setPanelOpen(event.currentTarget.open)}
          >
            <summary>
              {retired
                ? swapCount > 0
                  ? `Choose a replacement for this role (${swapCount})`
                  : "Choose a replacement for this role"
                : chosen
                  ? "Change the product for this role"
                  : `Compare ${alternatives.length} alternative${alternatives.length === 1 ? "" : "s"} for this role`}
            </summary>
            <div>
              {hasSuccessorOption && successor ? (
                <div className="wm-rec-alternative" key={`successor-${successor.sku}`}>
                  <span>
                    <strong>{successor.sku}</strong>
                    {successorDecision ? `${decisionTitle(successorDecision)} · Lifecycle replacement` : "Lifecycle replacement"}
                  </span>
                  <button
                    type="button"
                    disabled={selectionBlocked}
                    title={blockedTitle}
                    onClick={() => onSwapToSuccessor(successor.sku, successorDecision)}
                  >
                    Use this instead
                  </button>
                </div>
              ) : null}
              {alternatives.map((decision) => (
                <div className="wm-rec-alternative" key={decision.sku}>
                  <span><strong>{decision.sku}</strong>{decisionTitle(decision)}</span>
                  <button
                    type="button"
                    disabled={selectionBlocked}
                    title={blockedTitle}
                    onClick={() => onUseDecision(decision)}
                  >
                    Use this instead
                  </button>
                </div>
              ))}
              {retired && !hasSuccessorOption && alternatives.length === 0 ? (
                <span>No current alternative matched this role yet.</span>
              ) : null}
            </div>
          </details>
        ) : null}
      </div>
    </article>
  );
}
