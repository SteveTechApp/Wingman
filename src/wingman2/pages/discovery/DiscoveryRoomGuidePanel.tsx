import type { ScheduleItem } from "../../lib/roomTemplateDeployment";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";

function formatItem([label, count, position]: ScheduleItem): string {
  return `${count} × ${label}${position ? ` (${position})` : ""}`;
}

export function DiscoveryRoomGuidePanel({ guide }: { guide: DiscoveryRoomGuide }) {
  const { template } = guide;
  return <details className="wm-essential-site-details" data-testid="discovery-room-guide">
    <summary>Typical functions and equipment for {guide.roomLabel.toLowerCase()}</summary>
    <p className="wm-ui-copy">{guide.cue}</p>
    <p className="wm-ui-copy">Reference design · {template.name}. Use its schedule to check the customer’s requirements and site conditions.</p>
    <h3>Expected functions</h3>
    <p className="wm-ui-copy">{template.concept?.statement ?? template.summary}</p>
    {template.story?.successLooksLike.length ? <ul className="wm-guided-summary-list">
      {template.story.successLooksLike.map((outcome, index) => <li key={index}>{outcome}</li>)}
    </ul> : null}
    {template.concept && <ul className="wm-guided-summary-list">
      <li><strong>Typical sources</strong> · {template.concept.sources.map(formatItem).join(", ")}</li>
      <li><strong>Typical destinations</strong> · {template.concept.outputs.map(formatItem).join(", ")}</li>
    </ul>}
    <h3>Reference equipment and allowances</h3>
    <ul className="wm-guided-summary-list">
      {template.bom.map(row => <li key={row.id} className="wm-guided-summary-row">
        <strong>{row.qty} {row.unit && row.unit !== "each" ? `${row.unit} · ` : "× "}{row.description}</strong>
        <span>{[row.sku, row.type, row.role].filter(Boolean).join(" · ")}</span>
      </li>)}
    </ul>
    {guide.equipmentChecks.length > 0 && <>
      <h3>Equipment to check for this environment</h3>
      <ul className="wm-guided-summary-list">{guide.equipmentChecks.map(item => <li key={item}>{item}</li>)}</ul>
    </>}
    {template.validationItems.length > 0 && <>
      <h3>Checks for this design</h3>
      <ul className="wm-guided-summary-list">{template.validationItems.map((item, index) => <li key={index}>{item}</li>)}</ul>
    </>}
  </details>;
}
