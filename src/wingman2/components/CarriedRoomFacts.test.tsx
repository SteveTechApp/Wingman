import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CarriedRoomFacts } from "./CarriedRoomFacts";
import type { RoomDecision } from "../lib/roomBrief";

const carried = {
  opportunity: "meeting-room",
  "room-occupancy": "12",
  "uc-purpose": ["video-conferencing"],
};

const decision: RoomDecision = {
  archetype: "divisible-boardroom",
  roomType: "Divisible boardroom",
  summary: "One large room that becomes two, each half a working room on its own.",
  requirements: [],
  verifyOnSite: [],
  assumptions: [],
  changesIf: [],
  market: "Corporate",
  questionsAsked: 3,
  displayCount: 4,
  unresolved: [],
};

describe("the room the brief decided", () => {
  it("reads the room type, band and direction the decision was made from", () => {
    render(<CarriedRoomFacts answers={carried} decision={decision} />);
    const panel = screen.getByRole("region", { name: "Carried from the room decision" });
    expect(panel.textContent).toContain("Divisible boardroom");
    // The ladder's wording, not the stored token.
    expect(panel.textContent).toContain("11–20 people");
    expect(panel.textContent).toContain("Yes, the room joins calls as a room");
    // No partition answer was captured, and nothing may stand in for one.
    expect(panel.textContent).toContain("Not in this brief");
  });

  it("prints a stored partition answer instead of calling it missing", () => {
    // A stored record can carry the ladder's partition answer even though the
    // walk asks no partition question. The reading shows that answer, because
    // the room it just read was decided from it.
    render(<CarriedRoomFacts answers={{ ...carried, partition: "yes" }} decision={decision} />);
    const panel = screen.getByRole("region", { name: "Carried from the room decision" });
    expect(panel.textContent).toContain("Yes, there is a movable partition");
  });

  it("offers no control, so the reading cannot answer a survey question a second time", () => {
    render(<CarriedRoomFacts answers={carried} decision={decision} />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("shows the capture's own scale as the band when it named no seat count", () => {
    // "One room" is a size the rep stated; the ladder has no seat band for it,
    // so the panel reads the answer back in the survey's own words rather than
    // reporting a size the brief does hold as missing.
    render(<CarriedRoomFacts answers={{ opportunity: "meeting-room", scale: "single-room" }} decision={decision} />);
    expect(screen.getByText("Band").nextElementSibling?.textContent).toBe("One room");
  });

  it("ignores a key the reading does not own, and the seats outrank the scale", () => {
    // The band is the capture's fact: a stored key from a retired surface must
    // not describe this room, and a seat count is the more specific answer.
    render(
      <CarriedRoomFacts
        answers={{ ...carried, scale: "single-room", "retired-answer-key": "crowd" }}
        decision={decision}
      />,
    );
    const panel = screen.getByRole("region", { name: "Carried from the room decision" });
    expect(panel.textContent).toContain("11–20 people");
    expect(panel.textContent).not.toContain("More than 50");
    expect(panel.textContent).not.toContain("One room");
  });

  it("says when the brief holds none of the carried facts instead of printing an empty answer", () => {
    render(<CarriedRoomFacts answers={{ opportunity: "meeting-room" }} decision={decision} />);
    expect(screen.getAllByText("Not in this brief")).toHaveLength(3);
  });

  it("renders nothing when no room decision exists", () => {
    const { container } = render(<CarriedRoomFacts answers={carried} />);
    expect(container).toBeEmptyDOMElement();
  });
});
