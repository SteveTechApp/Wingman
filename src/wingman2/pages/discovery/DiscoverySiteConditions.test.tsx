import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DiscoverySiteConditions, DISCOVERY_SITE_UNKNOWN } from "./DiscoverySiteConditions";

describe("room site conditions", () => {
  it("lets a user record a detail as not known yet", () => {
    const onChange = vi.fn();
    function Harness() {
      const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
      return <DiscoverySiteConditions answers={answers} onChange={updater => { onChange(updater); setAnswers(updater); }} />;
    }
    render(<Harness />);
    const construction = screen.getByText("Building structure and fixings");
    expect(construction.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(construction);
    fireEvent.click(screen.getByRole("group", { name: "Walls and fixing surfaces status" }).querySelector("button")!);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]({})).toEqual({ "site-wall-construction": DISCOVERY_SITE_UNKNOWN });
    expect(screen.getByLabelText("Walls and fixing surfaces")).toBeDisabled();
    fireEvent.click(construction);
    expect(construction.closest("details")).not.toHaveAttribute("open");
    expect(construction).toHaveTextContent("1 of 6 noted");
    fireEvent.click(construction);
    expect(screen.getByRole("button", { name: "Marked for site survey" })).toBeVisible();
  });

  it("shows fields that do not apply to the room type and keeps recorded values editable", () => {
    const answers = {
      market: "corporate", environment: "huddle", opportunity: "meeting-room",
      "site-design-coordination": "Facilities lead already confirmed.",
    };
    render(<DiscoverySiteConditions answers={answers} onChange={vi.fn()} />);

    const notApplicable = screen.getByRole("region", { name: "Site fields not applicable to this room type" });
    expect(within(notApplicable).getByRole("heading", { name: "Not applicable for Huddle room or small meeting room" })).toBeVisible();
    expect(within(notApplicable).getByText("Floor type")).toBeVisible();
    expect(within(notApplicable).getByText(/no floor-box or raised-floor work/i)).toBeVisible();
    expect(within(notApplicable).getByLabelText("Design coordination and responsibilities")).toHaveValue("Facilities lead already confirmed.");
    expect(within(notApplicable).getByText(/A single-room local installation/)).toBeVisible();
    const floor = screen.queryByRole("region", { name: "Site fields not applicable to this room type" })
      ?.querySelector("#site-floor-type");
    expect(floor).toBeNull();
    expect(within(notApplicable).queryByText("Daylight and existing lighting")).toBeNull();
  });
});
