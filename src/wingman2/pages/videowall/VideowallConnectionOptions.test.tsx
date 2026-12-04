import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultWallRequirements } from "../../lib/videowallOptions";
import { VideowallConnectionOptions } from "./VideowallConnectionOptions";

describe("VideowallConnectionOptions", () => {
  it("chooses one to four LED processor feeds independently of sources", () => {
    const onChange = vi.fn();
    render(<VideowallConnectionOptions
      requirements={{
        ...defaultWallRequirements,
        application: "led",
        network: "1g",
        sources: 8,
        sourceResolution: "4k30",
        feedPath: "avoip-decoder",
      }}
      onChange={onChange}
    />);

    const feeds = screen.getByLabelText("HDMI feeds into the LED processor");
    expect(within(feeds).getAllByRole("option").map(option => option.getAttribute("value")))
      .toEqual(["1", "2", "3", "4"]);
    expect(feeds).toHaveValue("1");

    fireEvent.change(feeds, { target: { value: "3" } });
    expect(onChange).toHaveBeenCalledWith({ ledProcessorInputs: 3 });
  });
});
