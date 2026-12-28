import { DISCOVERY_MARKETS, getDiscoveryMarket } from "./discoveryMarketContext";
import { getFullDiscoveryOptions } from "./discoveryQuestions";
import type { DiscoveryAnswers } from "./discoveryTypes";

type Props = {
  answers: DiscoveryAnswers;
  onMarketChange: (value: string) => void;
  onEnvironmentChange: (value: string) => void;
  onRoomDescriptionChange: (value: string) => void;
  onRoomPurposeChange: (value: string) => void;
  onRoomUseChange: (value: string) => void;
  purposeOptions?: ReadonlyArray<{ value: string; label: string }>;
  customerWording?: string;
  onCustomerWordingChange: (value: string) => void;
};

export function DiscoveryExpertRoomContext({
  answers, onMarketChange, onEnvironmentChange, onRoomDescriptionChange, onRoomPurposeChange, onRoomUseChange,
  purposeOptions = getFullDiscoveryOptions("opportunity"),
  customerWording, onCustomerWordingChange,
}: Props) {
  const marketId = String(answers.market ?? "");
  const environmentId = String(answers.environment ?? "");
  const market = getDiscoveryMarket(marketId);
  return <fieldset className="wm-expert-room-context">
    <legend>Room context</legend>
    <p className="wm-expert-room-context-hint">Set the room type and use first. These choices decide which survey questions apply.</p>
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
      <label>Room purpose
        <select id="expert-room-purpose" value={String(answers.opportunity ?? "")}
          onChange={event => onRoomPurposeChange(event.target.value)}>
          <option value="" disabled>Choose room purpose</option>
          {purposeOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <label>Room or space description
        <input value={String(answers["physical-room-type"] ?? "")} placeholder="e.g. Boardroom on the second floor" onChange={event => onRoomDescriptionChange(event.target.value)} />
      </label>
      <label>Room use or application
        <input id="expert-room-use" value={String(answers["market-application"] ?? "")} placeholder="e.g. Hybrid meetings and presentations" onChange={event => onRoomUseChange(event.target.value)} />
      </label>
      {customerWording !== undefined && <label className="wm-room-wizard-field-wide">Previously captured customer wording
        <textarea value={customerWording} onChange={event => onCustomerWordingChange(event.target.value)} />
      </label>}
    </div>
  </fieldset>;
}
