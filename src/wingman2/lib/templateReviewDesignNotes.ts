import type { RoomTemplate, TemplateBomRow } from "./roomTemplates";
import { projectScopeSection } from "./projectScope";
import {
  DISPLAY_RECEIVER_NOTE_LABEL,
  hdbtDisplayReceiverForTemplate,
  quotesHdbtDisplayReceiver,
} from "./hdbtDisplayReceiver";

/** Output schedules describe the current included rows, including edited quantities. */
export function templateReviewDesignNotes(template: RoomTemplate, rows: TemplateBomRow[]) {
  const active = rows.filter(row => row.status !== "excluded" && row.qty > 0);
  const schedule = (section: "inputs" | "displays") => active.filter(row => projectScopeSection(row) === section).map(row => `${row.qty} × ${row.description}`).join("; ") || "No included items; confirm whether this is intentional.";
  // A measured run is what chose the receiver, so the proposal states the run
  // and the rating it was measured against rather than only quoting the part.
  // Nothing is added until both facts exist: a run with no receiver line in the
  // schedule has nothing to explain.
  const receiver = hdbtDisplayReceiverForTemplate(template);
  return [
    ...template.designNotes.map(note => note.label === "Source schedule" ? { ...note, description: schedule("inputs") } : note.label === "Output schedule" ? { ...note, description: schedule("displays") } : note),
    ...(receiver && quotesHdbtDisplayReceiver(active) ? [{ label: DISPLAY_RECEIVER_NOTE_LABEL, description: receiver.reason }] : []),
  ];
}
