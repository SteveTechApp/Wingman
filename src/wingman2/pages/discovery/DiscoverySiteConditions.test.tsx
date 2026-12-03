import { fireEvent, render, screen } from "@testing-library/react";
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
});
