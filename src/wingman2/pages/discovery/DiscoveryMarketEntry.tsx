import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { routeCatalogByKey } from "../../app/routeCatalog";
import { useCustomRoomTemplates } from "../../lib/customRoomTemplates";
import { roomTemplates } from "../../lib/roomTemplates";
import { templateImageFor } from "../../lib/templateImages";
import { templateMatchesMarketFilter } from "../../lib/templateMarkets";
import { DISCOVERY_MARKETS, DISCOVERY_TEMPLATE_MARKET, getDiscoveryMarket, photoForDiscoveryEnvironment, photoForDiscoveryMarket, RELATED_TEMPLATE_MARKETS } from "./discoveryMarketContext";
import type { DiscoveryEnvironment, DiscoveryMarket } from "./discoveryMarketContext";
import { getDiscoveryRoomGuide, getDiscoveryRoomGuideAlternatives } from "./discoveryRoomGuide";
import { DiscoveryTemplatePreview } from "./DiscoveryTemplatePreview";

export type DiscoveryMarketEntryMode = "environment-first" | "template-first" | "room-questions-first";

export function resolveDiscoveryEntryMode({
  freshSimplifiedRoom,
  freshInterviewRoom,
  templateEntry,
  startChoice,
}: {
  freshSimplifiedRoom: boolean;
  freshInterviewRoom: boolean;
  templateEntry: boolean;
  startChoice?: "template" | "guided" | null;
}): DiscoveryMarketEntryMode {
  if (freshSimplifiedRoom && startChoice === "template") return "template-first";
  if (freshSimplifiedRoom || freshInterviewRoom) return "room-questions-first";
  return templateEntry ? "template-first" : "environment-first";
}

type Props = {
  allowTemplates?: boolean;
  prioritizeEnvironments?: boolean;
  /** `room-questions-first` hides the picker behind Browse room templates until requested. */
  entryMode?: DiscoveryMarketEntryMode;
  marketId: string;
  environmentId: string;
  onMarketChange: (marketId: string) => void;
  onEnvironmentSelect: (environmentId: string, suggestedApplication?: string, description?: string, marketId?: string, designId?: string) => void;
  onCancel?: () => void;
  onBack?: () => void;
};

export function DiscoveryMarketEntry({ allowTemplates = true, prioritizeEnvironments = false, entryMode = "environment-first", marketId, environmentId, onMarketChange, onEnvironmentSelect, onCancel, onBack }: Props) {
  const [query, setQuery] = useState("");
  const [otherDescription, setOtherDescription] = useState("");
  const [describingOther, setDescribingOther] = useState(false);
  const [designingCustom, setDesigningCustom] = useState(false);
  const [showTemplateBrowser, setShowTemplateBrowser] = useState(false);
  const [preview, setPreview] = useState<{ market: DiscoveryMarket; environment: DiscoveryEnvironment }>();
  const customTemplates = useCustomRoomTemplates();
  const market = getDiscoveryMarket(marketId);
  const templateFirst = entryMode !== "environment-first";
  const leadingWithQuestions = entryMode === "room-questions-first" && !market;
  const relatedMarkets = RELATED_TEMPLATE_MARKETS[marketId] ?? [];
  const templateMarkets = [DISCOVERY_TEMPLATE_MARKET[marketId], ...relatedMarkets].filter(Boolean);
  const matchingTemplates = [...customTemplates, ...roomTemplates]
    .filter((template) => templateMarkets.some((filter) => templateMatchesMarketFilter(template, filter)))
    .sort((left, right) => Number(templateMatchesMarketFilter(right, templateMarkets[0])) - Number(templateMatchesMarketFilter(left, templateMarkets[0])))
    .slice(0, 4);
  const showTemplateStart = allowTemplates && !prioritizeEnvironments && !designingCustom && market?.id !== "other";
  const showEnvironments = !showTemplateStart;
  const templateCards = matchingTemplates.length > 0 && <div className="wm-discovery-market-entry__templates">
    {matchingTemplates.map((template) => (
      <article key={template.id}>
        <img src={templateImageFor(template)} alt="" loading="lazy" />
        <span>{template.vertical === DISCOVERY_TEMPLATE_MARKET[marketId] ? "This market" : `Related: ${template.vertical}`}</span>
        <h4>{template.name}</h4>
        <p>{template.summary}</p>
        <Link to={`${routeCatalogByKey.templates.path}/${template.id}?fromDiscoveryMarket=${encodeURIComponent(marketId)}`}>Review &amp; use template <ArrowRight size={15} aria-hidden="true" /></Link>
      </article>
    ))}
  </div>;
  const searchTerms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = (value: string) => searchTerms.every(term => value.toLowerCase().includes(term));
  const matchingRooms = prioritizeEnvironments && searchTerms.length > 0
    ? DISCOVERY_MARKETS.filter(item => item.id !== "other").flatMap(item => item.environments.flatMap(environment => {
      const room = `${item.label} ${environment.label} ${environment.cue}`;
      if (matches(room)) return [{ market: item, environment }];
      const template = templateFirst ? getDiscoveryRoomGuide(item.id, environment.id)?.template : undefined;
      return template && matches(`${room} ${template.name} ${template.summary}`) ? [{ market: item, environment }] : [];
    })).sort((left, right) => Number(matches(right.environment.label)) - Number(matches(left.environment.label)))
    : [];
  const visibleMarkets = DISCOVERY_MARKETS.filter(item => matches(item.label) || (
    matchingRooms.length === 0 && item.environments.some(environment => matches(`${item.label} ${environment.label}`))
  ));
  const previewGuide = preview && getDiscoveryRoomGuide(preview.market.id, preview.environment.id);
  const marketSearch = <label className="wm-discovery-market-entry__search">
    <Search size={18} aria-hidden="true" />
    <input aria-label="Filter market and room examples" value={query} onChange={(event) => setQuery(event.target.value)}
      placeholder={templateFirst ? "Search by room or purpose…" : "Find a market or room type…"} autoComplete="off" />
  </label>;
  const startBlank = <button type="button"
    className={leadingWithQuestions ? "wm-ui-button wm-ui-button-primary" : templateFirst ? "wm-ui-button wm-ui-button-secondary" : "wm-discovery-market-entry__custom"}
    data-testid="discovery-start-blank-design"
    onClick={() => onEnvironmentSelect("custom-room", undefined, "Custom room design — no market or template assumptions.")}>
    {leadingWithQuestions ? "Start with room questions"
      : templateFirst ? "Start with the guided wizard" : "Start with a blank AV design"} <ArrowRight size={17} aria-hidden="true" />
  </button>;
  const renderRoom = (roomMarket: DiscoveryMarket, environment: DiscoveryEnvironment, searchResult = false) => (
    <button type="button" key={`${roomMarket.id}/${environment.id}`} data-testid={`discovery-environment-${environment.id}`}
      className="wm-discovery-market-entry__photo" aria-pressed={marketId === roomMarket.id && environmentId === environment.id}
      onClick={() => {
        if (environment.id === "other") setDescribingOther(true);
        else if (templateFirst && getDiscoveryRoomGuide(roomMarket.id, environment.id)) setPreview({ market: roomMarket, environment });
        else if (searchResult) onEnvironmentSelect(environment.id, environment.suggestedApplication, undefined, roomMarket.id);
        else onEnvironmentSelect(environment.id, environment.suggestedApplication);
      }}>
      <img src={photoForDiscoveryEnvironment(roomMarket.id, environment.id)} alt="" loading="lazy" />
      <strong>{environment.label}</strong>
      <ArrowRight size={17} aria-hidden="true" />
      <span>{searchResult && `${roomMarket.label} · `}{environment.cue}</span>
    </button>
  );
  const matchingRoomResults = matchingRooms.length > 0 && <div className="wm-discovery-market-entry__grid" role="group" aria-label="Matching room types">
    {matchingRooms.map(({ market: item, environment }) => renderRoom(item, environment, true))}
  </div>;
  const marketGrid = <>
    <div className="wm-discovery-market-entry__grid">
      {visibleMarkets.map((item) => (
        <button type="button" key={item.id} data-testid={`discovery-market-${item.id}`} className="wm-discovery-market-entry__photo"
          onClick={() => { onMarketChange(item.id); setQuery(""); }}>
          <img src={photoForDiscoveryMarket(item.id)} alt="" loading="lazy" />
          <strong>{item.label}</strong>
          <ArrowRight size={17} aria-hidden="true" />
          <span>{item.environments.slice(0, 2).map((environment) => environment.label).join(" · ")}</span>
        </button>
      ))}
    </div>
    {visibleMarkets.length === 0 && matchingRooms.length === 0 && <p role="status">No matching room type or market. Try another term or {leadingWithQuestions || templateFirst ? "start with room questions" : "start with a blank design"}.</p>}
  </>;

  if (preview && previewGuide) return (
    <DiscoveryTemplatePreview guide={previewGuide} market={preview.market}
      alternatives={getDiscoveryRoomGuideAlternatives(preview.market.id, preview.environment.id)}
      onBack={() => setPreview(undefined)}
      onUse={(designId) => {
        onEnvironmentSelect(preview.environment.id, preview.environment.suggestedApplication, undefined, preview.market.id, designId);
        setPreview(undefined);
      }} />
  );

  return (
    <section className="wm-discovery-market-entry wm-ui-card" aria-label="Opportunity context" data-testid="discovery-market-entry">
      {onBack && !market && <button type="button" className="wm-discovery-market-entry__back" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" /> Back to start options
      </button>}
      <div className="wm-discovery-market-entry__heading">
        {!templateFirst && <span className="wm-discovery-market-entry__eyebrow">Room design</span>}
        <h2>{leadingWithQuestions ? "Not sure where to start?"
          : templateFirst ? (market ? `Choose a room in ${market.label}` : "Start with a room template")
          : market ? (showTemplateStart ? `How would you like to start in ${market.label}?` : `Where in ${market.label} will AV be used?`) : "Where will the AV be used?"}</h2>
        <p>{leadingWithQuestions ? "Answer a few short questions about the room. If you already know the room type or template, you can browse room templates instead."
          : templateFirst
          ? (market ? "Choose the room that comes closest to what the customer wants to do." : "Find a starting point by room name or browse by market.")
          : market
          ? (showTemplateStart ? "Start with a pre-built template for a familiar setup, or describe the customer's environment for a custom design." : "Choose the closest room type to get questions and choices for that space.")
          : "Search for a room type or browse by market. You can also start with a blank design."}</p>
      </div>

      {!market ? (
        <>
          <div className="wm-discovery-market-entry__start-options" data-template-first={(templateFirst && !leadingWithQuestions) || undefined} data-room-questions-first={leadingWithQuestions || undefined}>
            {leadingWithQuestions ? <>
              {startBlank}
              <button type="button" className="wm-ui-button wm-ui-button-secondary"
                data-testid="discovery-browse-room-templates"
                aria-expanded={showTemplateBrowser}
                aria-controls={showTemplateBrowser ? "discovery-template-browser" : undefined}
                onClick={() => setShowTemplateBrowser((current) => !current)}>
                {showTemplateBrowser ? "Hide room templates" : "Browse room templates"}
              </button>
            </> : templateFirst ? <>{marketSearch}{startBlank}</> : <>
              {startBlank}
              <span className="wm-discovery-market-entry__or">or find a room type</span>
              {marketSearch}
            </>}
          </div>
          {leadingWithQuestions ? showTemplateBrowser && (
            <div id="discovery-template-browser" className="wm-discovery-market-entry__template-browser">
              {marketSearch}
              {matchingRoomResults}
              {marketGrid}
            </div>
          ) : <>
            {matchingRoomResults}
            {marketGrid}
          </>}
        </>
      ) : (
        <>
          <button type="button" className="wm-discovery-market-entry__back" onClick={() => { setDesigningCustom(false); setDescribingOther(false); setOtherDescription(""); setQuery(""); onMarketChange(""); }}>
            <ArrowLeft size={16} aria-hidden="true" /> Change market
          </button>
          {showTemplateStart && (
            <div className="wm-discovery-market-entry__paths">
              <h3>Start from a pre-built room design</h3>
              <p>{matchingTemplates.length
                ? "Review a market-relevant template and adapt its equipment schedule, or describe a different environment for a custom design."
                : "There is no pre-built design for this market yet. Describe the environment and Wingman will guide the design."}</p>
              {templateCards}
              <button type="button" className="wm-discovery-market-entry__custom" onClick={() => setDesigningCustom(true)}>Describe this environment for a custom design <ArrowRight size={17} aria-hidden="true" /></button>
            </div>
          )}
          {showEnvironments && <div className="wm-discovery-market-entry__grid">
            {market.environments.map(environment => renderRoom(market, environment))}
            {market.id !== "other" && (
              <button type="button" className="wm-discovery-market-entry__photo"
                onClick={() => setDescribingOther(true)}>
                <img src={photoForDiscoveryMarket("other")} alt="" loading="lazy" />
                <strong>Another environment / not sure</strong>
                <ArrowRight size={17} aria-hidden="true" />
                <span>Continue with the customer's own description.</span>
              </button>
            )}
          </div>}
          {showEnvironments && describingOther && (
            <form className="wm-discovery-market-entry__other" onSubmit={(event) => {
              event.preventDefault();
              if (otherDescription.trim()) onEnvironmentSelect("other", undefined, otherDescription.trim());
            }}>
              <label htmlFor="wm-discovery-other-environment">Describe the customer’s space or situation</label>
              <input id="wm-discovery-other-environment" value={otherDescription} onChange={(event) => setOtherDescription(event.target.value)}
                placeholder="e.g. Mobile incident support vehicle…" autoComplete="off" required />
              <button type="submit">Continue with this environment</button>
            </form>
          )}
          {prioritizeEnvironments && allowTemplates && templateCards && <details className="wm-discovery-market-entry__paths">
            <summary>Browse pre-built room designs</summary>
            {templateCards}
          </details>}
        </>
      )}
      {onCancel && <button type="button" className="wm-discovery-market-entry__cancel" onClick={onCancel}>Keep current context</button>}
    </section>
  );
}
