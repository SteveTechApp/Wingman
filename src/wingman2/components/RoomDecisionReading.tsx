import type { RoomDecision } from "../lib/roomBrief";
import { CarriedRoomFactsSection } from "./CarriedRoomFacts";

/** The answers that fitted none of the rooms, for surfaces that show the detail. */
export function RoomDecisionContradictions({ decision }: { decision: RoomDecision }) {
  if (!decision.contradictions?.length) return null;
  return <div className="wm-section-card">
    <h3 className="wm-section-title">Does not fit</h3>
    <ul>{decision.contradictions.map((line) => <li key={line}>{line}</li>)}</ul>
  </div>;
}

/**
 * The room's requirement lines and the answer trace behind each one.
 *
 * Shared so the Recommendations reading and the full decision reading print the
 * same reason and `askedBy` wording. The trace is not reconstructed from the
 * line: a template cannot add a requirement without saying which answer asked
 * for it.
 */
export function RoomDecisionRequirements({ decision }: { decision: RoomDecision }) {
  // The live-stream requirement already prints the source and audience in its
  // quantity. These checks use the stored endpoint fields only to distinguish
  // an endpoint the capture did not settle from one it never recorded; known
  // endpoints do not get a second card repeating the same facts.
  const liveStreamChecks = !decision.liveStreamOut ? [] : [
    !decision.liveStreamSource
      ? "The capture does not record the stream source."
      : decision.liveStreamSource === "not-confirmed"
        ? "The capture records the stream source as not confirmed."
        : "",
    !decision.liveStreamDestination
      ? "The capture does not record the audience."
      : decision.liveStreamDestination === "not-confirmed"
        ? "The capture records the audience as not confirmed."
        : "",
  ].filter(Boolean);
  return (
    <div className="wm-section-card">
      <h3 className="wm-section-title">What this room needs</h3>
      <ul>{decision.requirements.map((requirement) => <li key={requirement.key}>
        <strong>{requirement.label}</strong> — {requirement.quantity}
        <p className="wm-ui-copy">{requirement.because}</p>
        {/* The record's half of the trace: the question and answer that put this
            line in the room, so a rep can find the answer they gave rather than
            defend a template sentence as if it were their own. */}
        {requirement.askedBy ? <p className="wm-ui-copy">Asked by: {requirement.askedBy}</p> : null}
        {requirement.key === "live-stream" && liveStreamChecks.length ? (
          <p className="wm-ui-copy">{liveStreamChecks.join(" ")} Confirm before issue.</p>
        ) : null}
      </li>)}</ul>
    </div>
  );
}

/**
 * Shared decision detail rendered by the focused brief, the walk's review and
 * Recommendations.
 *
 * With the room's answers it also prints the carried facts, so a review reads the
 * summary once and then the facts it was decided from — one reading, not a
 * decision panel with a second panel under it.
 */
export function RoomDecisionReading({ decision, answers }: { decision: RoomDecision; answers?: Record<string, unknown> }) {
  return <>
    <p className="wm-ui-copy">{decision.summary}</p>
    <RoomDecisionRequirements decision={decision} />
    {decision.contradictions?.length ? (
      <div className="wm-section-card">
        <h3 className="wm-section-title">Does not fit</h3>
        <ul>{decision.contradictions.map((line) => <li key={line}>{line}</li>)}</ul>
      </div>
    ) : null}
    <div className="wm-template-preview-split">
      <section><h3>Check on site</h3><ul>{decision.verifyOnSite.map((item) => <li key={item}>{item}</li>)}</ul></section>
      <section><h3>Assumed</h3><ul>{decision.assumptions.map((item) => <li key={item}>{item}</li>)}</ul></section>
    </div>
    <div className="wm-section-card">
      <h3 className="wm-section-title">This changes if</h3>
      <ul>{decision.changesIf.map((item) => <li key={item}>{item}</li>)}</ul>
      {decision.unresolved.length ? <p className="wm-ui-copy">
        The answers still fit {decision.unresolved.length} other room type{decision.unresolved.length === 1 ? "" : "s"}. Ask what would tell them apart before the design is finalised.
      </p> : null}
    </div>
    {answers ? <CarriedRoomFactsSection answers={answers} decision={decision} /> : null}
  </>;
}
