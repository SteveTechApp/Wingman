import { reconcileOperationalAnswer } from "./operationalDiscovery";
import { DISPLAY_ROLES_QUESTION, displayRoleQuantityField, readDiscoveryDisplayRoles } from "../../lib/discoveryDisplayRoles";
import { derivedDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import type { DiscoveryAnswers } from "./discoveryTypes";

export function DiscoveryDisplayRoleQuantities({ answers, onChange }: {
  answers: DiscoveryAnswers;
  onChange: (update: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
}) {
  const roles = readDiscoveryDisplayRoles(answers);
  const quantified = roles.filter(role => role.quantityLabel);
  if (!roles.length) return null;
  const total = derivedDiscoveryDisplayFeeds(answers);
  const minimum = roles.reduce((sum, role) => sum + (role.feeds ?? 1), 0);
  return <section aria-label="Display feed quantities">
    <div className="wm-room-wizard-fields">
      {quantified.map(role => {
        const key = displayRoleQuantityField(role.value);
        const max = Math.max(1, 256 - minimum + (role.feeds ?? 1));
        return <label key={key}>{role.quantityLabel}
          <input type="number" min={1} max={max} step={1} value={String(answers[key] ?? "")}
            onChange={event => {
              const value = event.target.value;
              const count = Number(value);
              if (value && (!Number.isInteger(count) || count < 1 || count > max)) return;
              onChange(previous => {
                const next = { ...previous };
                if (value) next[key] = value;
                else delete next[key];
                return reconcileOperationalAnswer(previous, next, DISPLAY_ROLES_QUESTION, false);
              });
            }} />
        </label>;
      })}
    </div>
    {roles.some(role => role.wall) && <p className="wm-ui-copy">For a video wall, count the incoming feeds from the AV system. The number of tiles or cabinets is separate.</p>}
    <p className="wm-ui-copy" role="status">{total
      ? `${total.min} video ${total.min === 1 ? "feed" : "feeds"} captured.`
      : minimum > 256 ? "Reduce the combined quantity to 256 video feeds or fewer."
        : "Confirm the remaining quantities to total the video feeds."}</p>
  </section>;
}
