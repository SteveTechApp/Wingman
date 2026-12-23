import { ArrowRight, LayoutTemplate, ListChecks } from "lucide-react";

export function DiscoveryStartEntry({ onTemplate, onGuided }: {
  onTemplate: () => void;
  onGuided: () => void;
}) {
  return <section className="wm-room-wizard wm-brief-question wm-room-start" aria-labelledby="room-start-entry">
    <div className="wm-room-start-heading">
      <p className="wm-room-wizard-eyebrow">Build a room</p>
      <h1 id="room-start-entry" className="wm-ui-title text-2xl font-bold">How do you want to start?</h1>
      <p className="wm-ui-copy">Pick a ready-made room, or answer short questions about the room.</p>
    </div>
    <div className="wm-room-start-options">
      <button type="button" className="wm-room-start-option" aria-label="Choose a room template"
        aria-describedby="room-start-template-copy" onClick={onTemplate} data-testid="discovery-start-template">
        <span className="wm-room-start-option-icon" aria-hidden="true"><LayoutTemplate size={22} /></span>
        <span className="wm-room-start-option-kicker">I know the room type</span>
        <strong>Choose a room template</strong>
        <span id="room-start-template-copy" className="wm-room-start-option-copy">Pick a room like yours, check its equipment list, then change it for this customer.</span>
        <span className="wm-room-start-option-action">Browse templates <ArrowRight size={15} aria-hidden="true" /></span>
      </button>
      <button type="button" className="wm-room-start-option" aria-label="Answer room questions"
        aria-describedby="room-start-guided-copy" onClick={onGuided} data-testid="discovery-start-guided-wizard">
        <span className="wm-room-start-option-icon" aria-hidden="true"><ListChecks size={22} /></span>
        <span className="wm-room-start-option-kicker">I am not sure yet</span>
        <strong>Answer room questions</strong>
        <span id="room-start-guided-copy" className="wm-room-start-option-copy">Answer short questions about what the room must do. Wingman builds the design as you go.</span>
        <span className="wm-room-start-option-action">Start questions <ArrowRight size={15} aria-hidden="true" /></span>
      </button>
    </div>
  </section>;
}
