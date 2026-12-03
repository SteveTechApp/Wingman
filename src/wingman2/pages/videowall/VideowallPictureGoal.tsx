import { Columns2, Grid2X2, PanelsTopLeft } from "lucide-react";
import type { WallRequirements } from "../../lib/videowallOptions";

export function VideowallPictureGoal({ requirements, onChange }: {
  requirements: WallRequirements;
  onChange: (patch: Partial<WallRequirements>) => void;
}) {
  const lcd = requirements.application.startsWith("lcd");
  const application = requirements.application === "lcd-direct" ? "lcd-loop" : requirements.application;
  const current = requirements.layout === "independent" ? "independent" : requirements.layout === "single" ? "single" : "multiple";
  const choices = [
    { key: "single", title: "One picture fills the wall", detail: "Show one source across the whole surface. Switch to another source when needed.", Icon: PanelsTopLeft,
      patch: { application, layout: "single", windows: 1 } },
    { key: "multiple", title: "Several pictures share the wall", detail: "Show sources side by side or in windows. The connection determines how many windows you can use and whether they can move.", Icon: Columns2,
      patch: { application, layout: "split", windows: 2 } },
    ...(lcd ? [{ key: "independent", title: "Each screen can show its own source", detail: "Give each LCD display its own feed. Size the matrix outputs or network decoders to the number of displays.", Icon: Grid2X2,
      patch: { application: "lcd-direct", layout: "independent", windows: requirements.rows * requirements.columns } } as const] : []),
  ] as const;
  return <div className="vw-wizard-options" role="group" aria-label="Picture on the wall">
    {choices.map(({ key, title, detail, Icon, patch }) => (
      <button key={key} type="button" aria-pressed={current === key} data-testid={`videowall-picture-goal-${key}`}
        onClick={() => {
          if (current === key) return;
          const next = { ...patch, feedPath: undefined, multiviewSelected: false,
            ...(key === "multiple" && requirements.sources < 2 ? { sources: 2 } : {}) };
          onChange(next);
        }}>
        <Icon aria-hidden="true" size={24} />
        <strong>{title}</strong>
        <span>{detail}</span>
      </button>
    ))}
  </div>;
}
