import { Link } from "react-router-dom";
import { routeCatalogByKey } from "../../app/routeCatalog";
import type { SolutionGuidance } from "../../lib/wyrestormSolutionKnowledge";
import type { recommendPresentationSystem } from "./productFinderPresentation";

type PresentationSystem = NonNullable<ReturnType<typeof recommendPresentationSystem>>;

export function PresentationSystemResult({
  system,
  guidance,
}: {
  system: PresentationSystem;
  guidance?: SolutionGuidance;
}) {
  const productLink = (sku: string) => `${routeCatalogByKey.productCallCards.path}/${encodeURIComponent(sku)}`;
  const listed = new Set([system.sku, ...system.companions.map((companion) => companion.sku)]);
  const alsoPlan = (guidance?.partners ?? []).filter((partner) => !listed.has(partner.sku));

  return (
    <article className="wm-ui-card wm-product-finder-result grid gap-4 p-5" data-testid="product-finder-system">
      <div>
        <h3 className="wm-ui-title text-xl">Recommended product combination</h3>
        <p className="wm-ui-copy">Use these products together to meet the requirements you selected.</p>
      </div>
      <div>
        <h4 className="font-bold">Presentation switcher</h4>
        <Link className="text-cyan-200" to={productLink(system.sku)}>{system.sku}</Link>
        <p className="wm-ui-copy">{system.description}</p>
      </div>
      {system.companions.map((companion) => (
        <div key={companion.sku}>
          <h4 className="font-bold">{companion.role}</h4>
          <Link className="text-cyan-200" to={productLink(companion.sku)}>{companion.sku}</Link>
          <p className="wm-ui-copy">{companion.connection}</p>
        </div>
      ))}
      {alsoPlan.length ? (
        <div>
          <h4 className="font-bold">Optional add-ons</h4>
          <ul className="grid gap-2 text-sm">
            {alsoPlan.map((partner) => (
              <li key={`${partner.role}-${partner.sku}`}>
                <Link className="text-cyan-200" to={productLink(partner.sku)}>{partner.sku}</Link>
                {" — "}{partner.role}. <span className="wm-ui-copy">{partner.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {guidance?.checks.length ? (
        <div>
          <h4 className="font-bold">Checks before you quote</h4>
          <ul className="grid gap-2 wm-ui-copy text-sm">
            {guidance.checks.map((check) => <li key={check}>{check}</li>)}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
