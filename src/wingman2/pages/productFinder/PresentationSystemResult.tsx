import { Link } from "react-router-dom";
import { routeCatalogByKey } from "../../app/routeCatalog";
import type { recommendPresentationSystem } from "./productFinderPresentation";

type PresentationSystem = NonNullable<ReturnType<typeof recommendPresentationSystem>>;

export function PresentationSystemResult({ system }: { system: PresentationSystem }) {
  const productLink = (sku: string) => `${routeCatalogByKey.productCallCards.path}/${encodeURIComponent(sku)}`;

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
    </article>
  );
}
