import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { decisionForCapturedRoom, resolveRoomBrief } from "../lib/roomBrief";
import { RoomDecisionReading } from "./RoomDecisionReading";

describe("the decision reading", () => {
  it("prints the answer behind each requirement under its reason", () => {
    // N2a's record half reads this line: the reason says why the room needs it,
    // and the trace says which answer asked for it, so a rep explains a line
    // rather than defending a template sentence.
    const decision = resolveRoomBrief({
      purpose: "present",
      occupancy: "medium",
      screens: "different",
      "far-end": "yes",
    });
    render(<RoomDecisionReading decision={decision} />);

    for (const requirement of decision.requirements) {
      expect(screen.getAllByText(requirement.because).length, requirement.key).toBeGreaterThan(0);
      // Two lines can share one trace — the two-screen display and the switcher
      // that drives it — so the reading is asked for, not counted.
      expect(screen.getAllByText(`Asked by: ${requirement.askedBy}`).length, requirement.key).toBeGreaterThan(0);
    }
    expect(screen.getAllByText(/Asked by: .*Does video need to travel into or out of this room\? — Yes, the room joins calls as a room/).length)
      .toBeGreaterThan(0);
  });

  it("prints a dropped captured answer under Does not fit", () => {
    // The capture's own one-small-room shape answers the carried partition No,
    // and the reading names the dropped answer rather than silently losing it.
    const decision = decisionForCapturedRoom({
      opportunity: "meeting-room",
      scale: "single-small-room",
      partition: "yes",
    });
    expect(decision).not.toBeNull();
    render(<RoomDecisionReading decision={decision!} />);

    expect(screen.getByText("Does not fit")).toBeVisible();
    expect(screen.getByText(/“Yes, there is a movable partition”/)).toBeVisible();
  });

  it("prints the live-stream source and audience the decision recorded", () => {
    const decision = resolveRoomBrief({
      purpose: "present",
      occupancy: "medium",
      "far-end": "stream-out",
      "stream-source": "camera-and-audio",
      "stream-destination": "private-network",
    });
    render(<RoomDecisionReading decision={decision} />);

    expect(screen.getByText(/one camera and room-audio feed to a private network audience/)).toBeVisible();
    expect(screen.queryByText(/The capture does not record|records the .* as not confirmed/)).toBeNull();
  });

  it("names a missing live-stream endpoint as not recorded instead of inventing it", () => {
    const decision = resolveRoomBrief({
      purpose: "present",
      occupancy: "medium",
      "far-end": "stream-out",
      "stream-source": "presentation",
    });
    render(<RoomDecisionReading decision={decision} />);

    expect(screen.getByText(/one presentation feed to a destination to be confirmed/)).toBeVisible();
    expect(screen.getByText("The capture does not record the audience. Confirm before issue.")).toBeVisible();
  });

  it("distinguishes an endpoint the capture records as unconfirmed from one it never asked about", () => {
    const decision = resolveRoomBrief({
      purpose: "present",
      occupancy: "medium",
      "far-end": "stream-out",
      "stream-source": "not-confirmed",
      "stream-destination": "not-confirmed",
    });
    render(<RoomDecisionReading decision={decision} />);

    expect(screen.getByText(/The capture records the stream source as not confirmed\. The capture records the audience as not confirmed\. Confirm before issue\./)).toBeVisible();
    expect(screen.queryByText(/does not record the stream source|does not record the audience/)).toBeNull();
  });
});
