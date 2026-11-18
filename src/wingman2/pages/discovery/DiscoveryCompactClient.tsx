type Props = {
  clientName: string;
  contactName: string;
  siteName: string;
  budgetLevel: string;
  timeline: string;
  onClientNameChange: (value: string) => void;
  onContactNameChange: (value: string) => void;
  onSiteNameChange: (value: string) => void;
  onBudgetLevelChange: (value: string) => void;
  onTimelineChange: (value: string) => void;
};
export function DiscoveryCompactClient({
  clientName, contactName, siteName, budgetLevel, timeline,
  onClientNameChange, onContactNameChange, onSiteNameChange,
  onBudgetLevelChange, onTimelineChange,
}: Props) {
  const identity = [clientName.trim(), siteName.trim()].filter(Boolean).join(" · ");
  const hasDetails = Boolean(contactName.trim() || budgetLevel || timeline);
  const summary = identity
    ? `${identity}${hasDetails ? " · project details captured" : ""}`
    : hasDetails ? "Client and project details captured" : "Add client and project details";

  return <details className="wm-discovery-client-compact" data-wingman-client-compact="true">
    <summary className="wm-discovery-client-compact-toggle">{summary}</summary>
    <div className="wm-discovery-client-compact-fields">
      <input
        type="text"
        placeholder="Client name"
        value={clientName}
        onChange={(event) => onClientNameChange(event.target.value)}
        className="wm-discovery-client-compact-input"
      />
      <input
        type="text"
        placeholder="Site name"
        value={siteName}
        onChange={(event) => onSiteNameChange(event.target.value)}
        className="wm-discovery-client-compact-input"
      />
      <input
        type="text"
        placeholder="Main contact"
        value={contactName}
        onChange={(event) => onContactNameChange(event.target.value)}
        className="wm-discovery-client-compact-input"
      />
      <label className="wm-discovery-client-compact-field">Budget direction
        <select value={budgetLevel} onChange={(event) => onBudgetLevelChange(event.target.value)} className="wm-discovery-client-compact-input">
          <option value="">Not discussed yet</option>
          <option value="cost-sensitive">Cost-sensitive — value matters</option>
          <option value="mid-market">Balanced cost and quality</option>
          <option value="premium">Performance leads</option>
        </select>
      </label>
      <label className="wm-discovery-client-compact-field">When is it needed?
        <select value={timeline} onChange={(event) => onTimelineChange(event.target.value)} className="wm-discovery-client-compact-input">
          <option value="">Not yet known</option>
          <option value="urgent">Within weeks</option>
          <option value="this-quarter">This quarter</option>
          <option value="exploring">Exploring options</option>
        </select>
      </label>
    </div>
  </details>;
}
