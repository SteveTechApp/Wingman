import {
  ROOM_BRIEF_OCCUPANCIES,
  ROOM_BRIEF_QUESTIONS,
  roomBriefAnswersFromDiscovery,
  type RoomDecision,
} from "../lib/roomBrief";
import { canonicalDiscoveryQuestions } from "../pages/discovery/discoveryQuestionCatalog";

/** Shown in the read-only facts panel when the brief does not hold a fact. */
export const CARRIED_ROOM_FACT_MISSING = "Not in this brief";

type LabelledQuestion = { id: string; options: ReadonlyArray<{ value: string; label: string }> };

const optionLabelIn = (
  questions: ReadonlyArray<LabelledQuestion>,
  id: string,
  value: string | undefined,
): string | undefined =>
  questions.find((question) => question.id === id)
    ?.options.find((option) => option.value === value)?.label;

const optionLabel = (id: string, value: string | undefined) =>
  optionLabelIn(ROOM_BRIEF_QUESTIONS, id, value);

/**
 * The size the capture stated when it named one space instead of seats.
 *
 * The ladder sizes a room by seats, so "One room" and "One viewing area" are
 * sizes it has no band for; printing "Not in this brief" would deny an answer
 * the rep gave. Only those two name one space — "Multiple rooms" is a scope,
 * not a size — and the label is read from the question itself, so the wording
 * has one copy.
 */
function capturedScaleLabel(answers: Record<string, unknown>): string | undefined {
  const scale = String(answers.scale ?? "").trim();
  if (scale !== "single-room" && scale !== "single-venue-area") return undefined;
  return optionLabelIn(canonicalDiscoveryQuestions, "scale", scale);
}

/**
 * The carried room as the facts a rep checks it by, in the ladder's wording.
 *
 * One reading for the panel and for the one-line version on the walk, so the two
 * cannot describe the same room differently. A fact the record does not hold
 * says so rather than printing an empty answer.
 */
export function carriedRoomFactLabels(
  answers: Record<string, unknown>,
  decision: RoomDecision,
): Array<{ label: string; value: string }> {
  const facts = roomBriefAnswersFromDiscovery(answers);
  const notInBrief = CARRIED_ROOM_FACT_MISSING;
  const band = ROOM_BRIEF_OCCUPANCIES.find((option) => option.value === facts.occupancy)?.label;
  // Seats decide the band when the capture gave them; otherwise the capture's
  // own scale is the size, in the survey's wording.
  const size = band ?? capturedScaleLabel(answers) ?? notInBrief;
  return [
    { label: "Room type", value: decision.roomType },
    { label: "Band", value: size },
    { label: "Direction", value: optionLabel("far-end", facts["far-end"]) ?? notInBrief },
    { label: "Partition", value: optionLabel("partition", facts.partition) ?? notInBrief },
  ];
}

/**
 * The room the brief already decided, read back as the facts it was decided from.
 *
 * Read-only on purpose: the band, the direction and the partition are the
 * survey's own answers, so a control here would be a second way to say them.
 * The band comes from the capture — its seats, or the one-scale answer when it
 * named no seats — never from a carried key, so the panel cannot describe a
 * different room than the capture did. A fact the record does not hold says so
 * rather than printing an empty answer.
 *
 * No summary and no heading: the review prints the decision's summary beside
 * "The room this brief decides", and repeating it here read as a second, almost
 * identical section. The label sits at copy weight so the facts stay subordinate
 * to that heading.
 *
 * `showContradictions` is for the surfaces that show this panel alone. The full
 * decision reading prints "Does not fit" as its own card above the facts, so a
 * panel under it would say the same thing twice; the walk's review and summary
 * have no such card, and a contradiction left off them is an ignored answer the
 * rep never sees.
 */
export function CarriedRoomFactsSection({
  answers,
  decision,
  showContradictions = false,
  tabIndex,
}: {
  answers: Record<string, unknown>;
  decision: RoomDecision;
  showContradictions?: boolean;
  tabIndex?: number;
}) {
  const facts = carriedRoomFactLabels(answers, decision);
  const contradictions = showContradictions ? decision.contradictions ?? [] : [];

  return (
    <section className="wm-carried-room-facts" aria-label="Carried from the room decision" tabIndex={tabIndex}>
      <p className="wm-ui-kicker">Carried from the room decision</p>
      <dl>
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
      {contradictions.length ? (
        <div>
          <p className="wm-ui-kicker">Does not fit</p>
          <ul>{contradictions.map((line) => <li key={line}>{line}</li>)}</ul>
          <p className="wm-ui-copy">Change that answer and the room is decided again.</p>
        </div>
      ) : null}
      <p className="wm-ui-copy">
        Read-only: the decision's own reading of the answers in this brief, not a second set of answers.
        Change the survey answer and the room is decided again.
      </p>
    </section>
  );
}

/** The panel on a surface that shows only the reading, with no decision detail above it. */
export function CarriedRoomFacts({
  answers,
  decision,
  tabIndex,
}: {
  answers: Record<string, unknown>;
  decision?: RoomDecision | null;
  tabIndex?: number;
}) {
  if (!decision) return null;
  return <CarriedRoomFactsSection answers={answers} decision={decision} showContradictions tabIndex={tabIndex} />;
}
