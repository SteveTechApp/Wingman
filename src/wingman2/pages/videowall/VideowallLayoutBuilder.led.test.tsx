import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultWallRequirements } from "../../lib/videowallOptions";
import { VideowallLayoutBuilder } from "./VideowallLayoutBuilder";

describe("VideowallLayoutBuilder", () => {
  it("hides window composition controls for a multi-feed LED processor", () => {
    render(<VideowallLayoutBuilder
      requirements={{
        ...defaultWallRequirements,
        application: "led",
        layout: "custom",
        windows: 3,
        sources: 8,
        ledProcessorInputs: 3,
      }}
      onChange={vi.fn()}
    />);

    expect(screen.queryByLabelText("Windows")).toBeNull();
    expect(screen.queryByText("Window position and size")).toBeNull();
  });
});
