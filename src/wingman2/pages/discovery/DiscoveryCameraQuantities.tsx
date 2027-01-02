import { CAMERA_LABELS, cameraCountKey, cameraPlan } from "../../lib/discoveryCameraBridges";
import { wmDiscoveryNormaliseAnswerList } from "./discoveryAnswerUtils";
import type { DiscoveryAnswers } from "./discoveryTypes";
import { reconcileOperationalAnswer } from "./operationalDiscovery";
import { DiscoveryDisplayRoleQuantities } from "./DiscoveryDisplayRoleQuantities";
import { DISPLAY_ROLES_QUESTION } from "../../lib/discoveryDisplayRoles";
import { DiscoveryExactQuantity } from "./DiscoveryExactQuantity";

export function DiscoveryRoleQuantities({ questionId, answers, onChange, showExact }: {
  questionId: string;
  answers: DiscoveryAnswers;
  onChange: (update: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
  showExact?: boolean;
}) {
  if (questionId === DISPLAY_ROLES_QUESTION) return <DiscoveryDisplayRoleQuantities answers={answers} onChange={onChange} />;
  if (questionId !== "uc-camera-count") return null;
  const types = wmDiscoveryNormaliseAnswerList(answers["uc-camera"]);
  const mixed = types.length > 1 && types.every(type => Object.hasOwn(CAMERA_LABELS, type));
  const band = String(answers["uc-camera-count"] ?? "");
  const exact = showExact && ["three-four-cameras", "five-plus-cameras"].includes(band);
  if (!mixed && !exact) return null;
  const { validSplit, quantityOpen, quantity } = cameraPlan(answers, types, false);
  const field = (key: string, label: string) => (
    <label key={key}>{label}
      <input type="number" min={1} max={256} step={1} value={String(answers[key] ?? "")}
        onChange={event => {
          const value = event.target.value;
          if (value && (!Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 256)) return;
          onChange(previous => {
            const next = { ...previous };
            if (value) next[key] = value;
            else delete next[key];
            return reconcileOperationalAnswer(previous, next, "uc-camera-count", false);
          });
        }} />
    </label>
  );
  return <section aria-label="Camera input quantities">
    <div className="wm-room-wizard-fields">
      {exact && <DiscoveryExactQuantity key={String(answers["camera-count-exact"] ?? band)}
        label="Exact number of cameras" min={3} value={String(answers["camera-count-exact"] ?? "")}
        onApply={value => onChange(previous => {
          const next = { ...previous };
          if (value) {
            next["camera-count-exact"] = value;
            next["uc-camera-count"] = Number(value) <= 4 ? "three-four-cameras" : "five-plus-cameras";
          } else delete next["camera-count-exact"];
          return reconcileOperationalAnswer(previous, next, "uc-camera-count", false);
        })} />}
      {mixed && types.map(type => field(cameraCountKey(type), `${CAMERA_LABELS[type]} cameras`))}
    </div>
    <p className="wm-ui-copy" role="status">{!validSplit || quantityOpen
      ? "Count each camera once. The input quantities must match the selected total."
      : mixed && types.length === quantity ? "One camera of each selected type." : `${quantity} cameras counted.`}</p>
  </section>;
}
