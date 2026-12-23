import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { routeCatalogByKey } from "../../app/routeCatalog";
import { templateDesignStepSearch } from "../../lib/templateDesignStep";
import type { ScheduleItem } from "../../lib/roomTemplateDeployment";
import { templateImageFor } from "../../lib/templateImages";
import type { DiscoveryMarket } from "./discoveryMarketContext";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";

type Props = {
  guide: DiscoveryRoomGuide;
  market: DiscoveryMarket;
  onBack: () => void;
  /** The room questions start from the design the rep picked here, so the choice is passed back. */
  onUse: (designId: string) => void;
  /** Second designs for the same room, where the room's starting design assumes something the room does not have. */
  alternatives?: readonly DiscoveryRoomGuide[];
};

function ExampleEndpoints({ label, items }: { label: string; items: readonly ScheduleItem[] }) {
  return (
    <div>
      <h4>{label}</h4>
      <ul>
        {items.slice(0, 4).map(([name, count, position], index) => (
          <li key={`${name}-${index}`}>
            <span>{name}{position && <small className="wm-ui-copy block">{position}</small>}</span>
            <strong>{count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DiscoveryTemplatePreview({ guide, market, onBack, onUse, alternatives = [] }: Props) {
  const preview = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [selectedId, setSelectedId] = useState(guide.template.id);
  useEffect(() => {
    preview.current?.scrollIntoView?.({ block: "start", inline: "nearest", behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, []);

  const designs = [guide, ...alternatives];
  const active = designs.find(design => design.template.id === selectedId) ?? guide;
  const { template } = active;
  const outcomes = template.story?.successLooksLike.slice(0, 4) ?? [];
  const customerDecisions = template.story?.customerDecisions ?? [];
  const checks = (customerDecisions.length ? customerDecisions : active.equipmentChecks).slice(0, 3);
  const sources = template.concept?.sources ?? [];
  const destinations = template.concept?.outputs ?? [];
  // "Use this template" opens the equipment schedule, not the room brief, so
  // the rep can adapt the design without starting the room questions.
  const templateUrl = `${routeCatalogByKey.templates.path}/${template.id}?${templateDesignStepSearch(
    new URLSearchParams({ fromDiscoveryMarket: market.id }),
    "schedule",
  ).toString()}`;

  return (
    <section ref={preview} className="wm-discovery-template-preview" aria-labelledby="discovery-template-match" data-testid="discovery-template-match">
      <button type="button" className="wm-discovery-template-preview__back" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" /> Back to room choices
      </button>

      <header className="wm-discovery-template-preview__hero">
        <div className="wm-discovery-template-preview__intro">
          <p className="wm-discovery-template-preview__market">{market.label}</p>
          <h2 id="discovery-template-match" ref={heading} tabIndex={-1}>{guide.roomLabel}</h2>
          <p className="wm-discovery-template-preview__design-name">{template.name}</p>
          {designs.length > 1 && (
            <fieldset className="wm-discovery-template-preview__designs">
              <legend>Choose the design for this room</legend>
              {designs.map(design => (
                <label key={design.template.id}>
                  <input
                    type="radio"
                    name="discovery-room-design"
                    value={design.template.id}
                    checked={design.template.id === active.template.id}
                    onChange={() => setSelectedId(design.template.id)}
                  />
                  <span>
                    <strong>{design.template.name}</strong>
                    <small className="wm-ui-copy block">{design.template.summary}</small>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="wm-discovery-template-preview__actions">
            <Link className="wm-ui-button wm-ui-button-primary" data-testid="discovery-use-template" to={templateUrl}>
              Open equipment list <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <button type="button" className="wm-ui-button wm-ui-button-secondary" data-testid="discovery-answer-room-questions" onClick={() => onUse(active.template.id)}>
              Answer room questions
            </button>
          </div>
          <p className="wm-discovery-template-preview__next-step">Open the equipment list to change it for this customer. Or answer room questions to add their own devices and site details.</p>
        </div>
        <div className="wm-discovery-template-preview__photo">
          <img src={templateImageFor(template)} alt="" />
        </div>
      </header>

      <div className="wm-discovery-template-preview__fit">
        <section aria-labelledby="discovery-template-outcomes">
          <h3 id="discovery-template-outcomes">What this template covers</h3>
          {outcomes.length ? (
            <ul>{outcomes.map(outcome => <li key={outcome}>{outcome}</li>)}</ul>
          ) : <p>{template.summary}</p>}
        </section>
        {checks.length > 0 && (
          <section aria-labelledby="discovery-template-checks">
            <h3 id="discovery-template-checks">Ask the customer to confirm</h3>
            <ul>{checks.map(check => <li key={check}>{check}</li>)}</ul>
          </section>
        )}
      </div>

      {sources.length + destinations.length > 0 && (
        <section className="wm-discovery-template-preview__diagram" aria-labelledby="discovery-template-connections">
          <h3 id="discovery-template-connections">Example setup</h3>
          <div className="wm-discovery-template-preview__endpoints">
            {sources.length > 0 && <ExampleEndpoints label="Devices and feeds" items={sources} />}
            {sources.length > 0 && destinations.length > 0 && <ArrowRight size={20} aria-hidden="true" />}
            {destinations.length > 0 && <ExampleEndpoints label="Screens and outputs" items={destinations} />}
          </div>
        </section>
      )}
    </section>
  );
}
