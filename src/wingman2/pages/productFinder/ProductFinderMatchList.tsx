import { ArrowRight, Cable } from "lucide-react";
import { Link } from "react-router-dom";
import { routeCatalogByKey } from "../../app/routeCatalog";
import { ProductAssuranceBadge } from "../../components/ProductAssuranceBadge";
import { getProductAssurance } from "../../lib/productAssurance";
import { PresentationSystemResult } from "./PresentationSystemResult";
import { ProductFinderPhoto } from "./ProductFinderPhoto";
import { ProductFinderFeatureFacts } from "./ProductFinderRequirements";
import type { FinderFeatureQuestion } from "./productFinderFeatures";
import type { recommendPresentationSystem } from "./productFinderPresentation";
import { presentationProductLabel } from "./productFinderPresentation";
import type { FinderNeed, RankedFinderProduct } from "./productFinderRanking";

type PresentationSystem = NonNullable<ReturnType<typeof recommendPresentationSystem>>;

export function ProductFinderMatchList({
  loading,
  error,
  lead,
  ranked,
  system,
  need,
  leadSummary,
  groupRequirements,
  factsBySku,
  strictWorkflowRequirements,
  leadIcon: LeadFunctionIcon,
}: {
  loading: boolean;
  error: boolean;
  lead: RankedFinderProduct | undefined;
  ranked: RankedFinderProduct[];
  system: PresentationSystem | undefined;
  need: FinderNeed | null;
  leadSummary: string;
  groupRequirements: string[];
  factsBySku: Map<string, FinderFeatureQuestion[]>;
  strictWorkflowRequirements: string[];
  leadIcon: typeof Cable;
}) {
  const leadProduct = lead?.product as Record<string, unknown> | undefined;
  return (
    <>
      {loading ? <p className="wm-ui-copy m-0" role="status">Checking the WyreStorm range…</p> : error ? <div className="wm-ui-card wm-product-finder-result" role="alert">
        <strong>Product information is unavailable.</strong>
        <p className="wm-ui-copy">Try again in a moment or browse the catalogue.</p>
        <div className="wm-product-finder-actions"><Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.catalogBrowser.path}>Browse the catalogue</Link></div>
      </div> : lead ? <>
        <article className="wm-product-finder-result--lead" data-testid="product-finder-lead"
          aria-labelledby="product-finder-recommended-label product-finder-recommended-name">
          <header className="wm-product-finder-result-heading wm-product-finder-photo-layout">
            <div>
              <span id="product-finder-recommended-label" className="wm-product-finder-result-label">
                <LeadFunctionIcon size={16} strokeWidth={1.8} aria-hidden="true" /> Recommended match
              </span>
              <h3 id="product-finder-recommended-name" className="wm-ui-title">{(need === "present" && presentationProductLabel(lead.sku)) || String(leadProduct?.name || leadProduct?.title || lead.sku)}</h3>
              <p className="wm-product-finder-result-sku font-mono">{lead.sku}</p>
            </div>
            <ProductFinderPhoto key={lead.sku} sku={lead.sku} />
          </header>
          {lead.extensionMode || lead.presentationEvidence ? <p className="wm-ui-copy text-sm">{lead.extensionMode ?? lead.presentationEvidence}</p> : null}
          {lead.splitterCapabilities.length ? <p className="wm-ui-copy text-sm">{lead.splitterCapabilities.join(" · ")}</p> : null}
          <div className="wm-product-finder-result-notes">
            <details className="text-sm">
              <summary className="cursor-pointer font-bold">Why it came up</summary>
              {leadSummary ? <p className="wm-ui-copy">{leadSummary}</p> : null}
              <ul className="grid gap-2 wm-ui-copy">
                {lead.finderReasons.filter(reason => reason !== lead.extensionMode && reason !== lead.presentationEvidence).map((reason) => <li key={reason}>{reason}</li>)}
                {groupRequirements.length ? <li>Product evidence confirms {groupRequirements.join(" · ")}.</li> : null}
              </ul>
              <p className="wm-ui-copy">Confirm the connections, device count and cable distance before specifying it.</p>
            </details>
            {!lead.extensionMode && !lead.presentationEvidence ? <ProductFinderFeatureFacts facts={factsBySku.get(lead.sku) ?? []} /> : null}
          </div>
          <div className="wm-product-finder-actions"><Link className="wm-ui-button wm-ui-button-primary" to={`${routeCatalogByKey.productCallCards.path}/${encodeURIComponent(lead.sku)}`}>Open product details <ArrowRight size={16} /></Link><Link className="wm-ui-button wm-ui-button-secondary" to={`${routeCatalogByKey.discovery.path}?expert=1`}>Continue in Expert view</Link><ProductAssuranceBadge sku={lead.sku} productAssurance={getProductAssurance(lead.sku)} compact /></div>
        </article>
        {ranked.length > 1 ? <section className="wm-ui-card wm-product-finder-result" aria-label="Other product matches">
          <h3 className="font-bold">Other product matches</h3>
          <ul className="wm-product-finder-alternatives">{ranked.slice(1).map((candidate) => <li key={candidate.sku} className="wm-product-finder-alternative">
            <span className="wm-product-finder-alternative-art" aria-hidden="true"><LeadFunctionIcon size={18} /></span>
            <div className="wm-product-finder-alternative-name">
              <strong>{(need === "present" && presentationProductLabel(candidate.sku)) || String(candidate.product.name || candidate.product.title || candidate.sku)}</strong>
              <small className="block font-mono wm-ui-copy">{candidate.sku}</small>
              {candidate.splitterCapabilities.length ? <small className="block wm-ui-copy">{candidate.splitterCapabilities.join(" · ")}</small> : null}
              {candidate.extensionMode || candidate.presentationEvidence ? <small className="block wm-ui-copy">{candidate.extensionMode ?? candidate.presentationEvidence}</small> : <ProductFinderFeatureFacts facts={factsBySku.get(candidate.sku) ?? []} />}
            </div>
            <Link to={`${routeCatalogByKey.productCallCards.path}/${encodeURIComponent(candidate.sku)}`} className="text-sm text-cyan-200" aria-label={`Product details for ${candidate.sku}`}>Product details <ArrowRight size={13} className="inline" /></Link>
          </li>)}</ul>
        </section> : null}
      </> : system ? <PresentationSystemResult system={system} /> : <div className="wm-ui-card wm-product-finder-result">
        <strong>{need === "extend" ? "No documented extender mode matches these requirements." : need === "present" ? "No documented presentation product or combination matches these requirements." : strictWorkflowRequirements.length ? "No product record confirms the selected requirements." : "No eligible product surfaced for these answers."}</strong>
        <p className="wm-ui-copy">{need === "extend" ? "Check the exact cable length and the device requirements. Open Expert view if the job needs multiple products." : need === "present" ? "Review the answers or open Expert view to design a system with multiple products." : strictWorkflowRequirements.length ? `No eligible WyreStorm product confirms all of these requirements together. ${strictWorkflowRequirements.join(" · ")}` : "Review the requested product function and answers, or browse the catalogue."}</p>
        <div className="wm-product-finder-actions"><Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.catalogBrowser.path}>Browse the catalogue</Link></div>
      </div>}
    </>
  );
}
