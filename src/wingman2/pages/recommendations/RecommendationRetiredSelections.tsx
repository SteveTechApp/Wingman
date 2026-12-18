import { useState } from "react";
import { AlertTriangle } from "lucide-react";

import type { RecommendationDecision } from "../../features/recommendations";
import type { StoredProductSelection } from "../../features/projects";
import type { SystemSlot } from "../../lib/discoverySystemDesign";
import { retiredSelectedProduct, type RetiredSelectedProduct } from "../../lib/selectedProductLifecycle";
import { resolveProductLifecycle } from "../../lib/wyrestormProductLifecycle";
import { normaliseSkuKey } from "../../lib/skuAliasResolver";
import { decisionTitle } from "./recommendationDecisionCopy";

export type RetiredSelectionChoice = {
  sku: string;
  title?: string;
  decision?: RecommendationDecision;
};

/**
 * The retired selected products the stage needs to show the rep: on Validate
 * every retired selection (including one already shown in a Build role card),
 * because the export blocker lives there; on the other stages only the ones
 * that do not fill a resolved role card.
 */
export function retiredSelectionsForStage({
  selections,
  stage,
  systemSlots,
  chosenFor,
}: {
  selections: StoredProductSelection[];
  stage: string;
  systemSlots: Array<{ slot: SystemSlot; candidates: RecommendationDecision[] }>;
  chosenFor: (slot: SystemSlot, candidates: RecommendationDecision[]) => StoredProductSelection | undefined;
}): { selections: StoredProductSelection[]; alternativesBySku: Map<string, RecommendationDecision[]> } {
  const alternativesBySku = new Map<string, RecommendationDecision[]>();
  for (const entry of systemSlots) {
    const chosen = chosenFor(entry.slot, entry.candidates);
    if (!chosen || !retiredSelectedProduct(chosen.sku)) continue;
    const key = normaliseSkuKey(chosen.sku);
    if (!alternativesBySku.has(key)) alternativesBySku.set(key, entry.candidates);
  }
  const retired = selections.filter((selection) => Boolean(retiredSelectedProduct(selection.sku)));
  return {
    alternativesBySku,
    selections:
      stage === "validate"
        ? retired
        : retired.filter((selection) => !alternativesBySku.has(normaliseSkuKey(selection.sku))),
  };
}

function fallbackAlternatives(
  sku: string,
  decisionPool: ReadonlyMap<string, RecommendationDecision>,
): RecommendationDecision[] {
  const key = normaliseSkuKey(sku);
  const source = decisionPool.get(key);
  if (!source) return [];
  return Array.from(decisionPool.values())
    .filter(
      (decision) =>
        decision.eligible &&
        decision.status !== "blocked" &&
        normaliseSkuKey(decision.sku) !== key &&
        decision.profile.productClass === source.profile.productClass &&
        resolveProductLifecycle(decision.sku).recommendable,
    )
    .slice(0, 4);
}

function RetiredSelectionCard({
  selection,
  retired,
  alternatives,
  successorDecision,
  selectionBlocked,
  onSwap,
}: {
  selection: StoredProductSelection;
  retired: RetiredSelectedProduct;
  alternatives: RecommendationDecision[];
  successorDecision?: RecommendationDecision;
  selectionBlocked: boolean;
  onSwap: (selection: StoredProductSelection, choice: RetiredSelectionChoice) => void;
}) {
  const [panelOpen, setPanelOpen] = useState(true);
  const successor = retired.successor;
  const successorKey = successor ? normaliseSkuKey(successor.sku) : "";
  const successorTitle = successor ? (successorDecision ? decisionTitle(successorDecision) : successor.sku) : "";
  const listedAlternatives = alternatives.filter((decision) => {
    const key = normaliseSkuKey(decision.sku);
    return key !== normaliseSkuKey(selection.sku) && key !== successorKey;
  });
  const optionCount = (successor ? 1 : 0) + listedAlternatives.length;
  const blockedTitle = selectionBlocked
    ? "Resolve the stranded discovery answers before selecting a product."
    : undefined;
  const swapToSuccessor = () => {
    if (!successor) return;
    onSwap(selection, { sku: successor.sku, title: successorTitle, decision: successorDecision });
  };

  return (
    <aside
      className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-3"
      aria-label={`Retired selected product ${selection.sku}`}
      data-testid="retired-selection-notice"
    >
      <div className="flex flex-wrap items-start gap-3">
        <AlertTriangle className="mt-0.5 shrink-0 text-amber-300" size={18} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <strong className="block text-sm">Retired selected product: {selection.sku}</strong>
          <span className="mt-1 block text-xs leading-5 wm-ui-copy">
            {retired.lifecycle.note}
            {successor
              ? ` Swap to ${successor.sku} or choose another current product.`
              : " Choose a current alternative before you issue the proposal."}
          </span>
        </div>
        {successor ? (
          <button
            type="button"
            className="wm-ui-button wm-ui-button-primary shrink-0"
            disabled={selectionBlocked}
            title={blockedTitle}
            onClick={swapToSuccessor}
          >
            Swap to {successor.sku}
          </button>
        ) : null}
      </div>
      <details
        className="wm-rec-alternatives"
        open={panelOpen}
        onToggle={(event) => setPanelOpen(event.currentTarget.open)}
      >
        <summary>
          {optionCount > 0
            ? `Choose a replacement for this product (${optionCount})`
            : "Choose a replacement for this product"}
        </summary>
        <div>
          {successor ? (
            <div className="wm-rec-alternative" key={`successor-${successor.sku}`}>
              <span>
                <strong>{successor.sku}</strong>
                {successorDecision ? `${successorTitle} · Lifecycle replacement` : "Lifecycle replacement"}
              </span>
              <button
                type="button"
                disabled={selectionBlocked}
                title={blockedTitle}
                onClick={swapToSuccessor}
              >
                Use this instead
              </button>
            </div>
          ) : null}
          {listedAlternatives.map((decision) => (
            <div className="wm-rec-alternative" key={decision.sku}>
              <span><strong>{decision.sku}</strong>{decisionTitle(decision)}</span>
              <button
                type="button"
                disabled={selectionBlocked}
                title={blockedTitle}
                onClick={() =>
                  onSwap(selection, {
                    sku: decision.sku,
                    title: decisionTitle(decision),
                    decision,
                  })
                }
              >
                Use this instead
              </button>
            </div>
          ))}
          {!successor && listedAlternatives.length === 0 ? (
            <span>No current alternative matched this product yet.</span>
          ) : null}
        </div>
      </details>
    </aside>
  );
}

export function RecommendationRetiredSelections({
  selections,
  alternativesBySku,
  decisionPool,
  selectionBlocked,
  onSwap,
}: {
  selections: StoredProductSelection[];
  alternativesBySku: ReadonlyMap<string, RecommendationDecision[]>;
  decisionPool: ReadonlyMap<string, RecommendationDecision>;
  selectionBlocked: boolean;
  onSwap: (selection: StoredProductSelection, choice: RetiredSelectionChoice) => void;
}) {
  if (!selections.length) return null;
  return (
    <section className="mb-4 grid gap-3" aria-label="Retired selected products">
      {selections.map((selection) => {
        const retired = retiredSelectedProduct(selection.sku);
        if (!retired) return null;
        const key = normaliseSkuKey(selection.sku);
        const alternatives = alternativesBySku.get(key) ?? fallbackAlternatives(selection.sku, decisionPool);
        const successorKey = retired.successor ? normaliseSkuKey(retired.successor.sku) : "";
        const successorDecision = successorKey
          ? (alternatives.find((decision) => normaliseSkuKey(decision.sku) === successorKey) ??
            decisionPool.get(successorKey))
          : undefined;
        return (
          <RetiredSelectionCard
            key={selection.sku}
            selection={selection}
            retired={retired}
            alternatives={alternatives}
            successorDecision={successorDecision}
            selectionBlocked={selectionBlocked}
            onSwap={onSwap}
          />
        );
      })}
    </section>
  );
}
