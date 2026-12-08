import { DISCOVERY_MARKETS, getDiscoveryMarket } from "./discoveryMarketContext";
import type { DiscoveryAnswers } from "./discoveryTypes";

type Props = {
  answers: DiscoveryAnswers;
  onMarketChange: (value: string) => void;
  onEnvironmentChange: (value: string) => void;
  onRoomDescriptionChange: (value: string) => void;
  onRoomUseChange: (value: string) => void;
  customerWording?: string;
  onCustomerWordingChange: (value: string) => void;
};

export function DiscoveryExpertRoomContext({
  answers, onMarketChange, onEnvironmentChange, onRoomDescriptionChange, onRoomUseChange,
  customerWording, onCustomerWordingChange,
}: Props) {
  const marketId = String(answers.market ?? "");
  const environmentId = String(answers.environment ?? "");
  const market = getDiscoveryMarket(marketId);
  return <fieldset className="wm-expert-room-context">
    <legend>Room context</legend>
    <div className="wm-expert-context-fields">
      <label>Market
        <select value={market?.id ?? ""} onChange={event => onMarketChange(event.target.value)}>
          <option value="">Unspecified</option>
          {DISCOVERY_MARKETS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label>Room type
        <select value={environmentId} onChange={event => onEnvironmentChange(event.target.value)}>
          <option value="">Unspecified</option>
          {market?.environments.map(space => <option key={space.id} value={space.id}>{space.label}</option>)}
          <option value="custom-room">Custom room</option>
          {environmentId && environmentId !== "custom-room" && !market?.environments.some(space => space.id === environmentId) &&
            <option value={environmentId}>{String(answers["environment-detail"] || environmentId)}</option>}
        </select>
      </label>
      <label>Room or space description
        <input value={String(answers["physical-room-type"] ?? "")} onChange={event => onRoomDescriptionChange(event.target.value)} />
      </label>
      <label className="wm-room-wizard-field-wide">Room use or application
        <input id="expert-room-use" value={String(answers["market-application"] ?? "")} onChange={event => onRoomUseChange(event.target.value)} />
      </label>
      {customerWording !== undefined && <label className="wm-room-wizard-field-wide">Previously captured customer wording
        <textarea value={customerWording} onChange={event => onCustomerWordingChange(event.target.value)} />
      </label>}
    </div>
  </fieldset>;
}
