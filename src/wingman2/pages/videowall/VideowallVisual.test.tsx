import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { wallElevationGeometry, wallElevationSvg } from "../../lib/wallElevation";
import { defaultWallRequirements, type WallRequirements } from "../../lib/videowallOptions";
import { VideowallVisual } from "./VideowallVisual";
import { VideowallLayoutBuilder } from "./VideowallLayoutBuilder";
import { wallSampleTile } from "./wallSourceSampleArtwork";

// jsdom has no PointerEvent, and React only registers pointer listeners where
// the platform has one, so the seam drag would never reach the drawing in a
// test. A browser has it; the file gives the environment the same starting point.
if (typeof window !== "undefined" && !window.PointerEvent) {
  (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = MouseEvent;
}

function renderWall(overrides: Partial<WallRequirements>) {
  const { container } = render(<VideowallVisual requirements={{ ...defaultWallRequirements, ...overrides }} />);
  return container;
}

it("previews compatible layouts and assigns any available source without editing the inventory", () => {
  const onChange = vi.fn();
  const requirements = { ...defaultWallRequirements, application: "lcd-loop", layout: "split", windows: 2,
    sources: 24, columns: 3, rows: 3, sourceResolution: "1080p", network: "1g", feedPath: "nhd150", pictureGoal: "multiple" } as const;
  const { container } = render(<VideowallLayoutBuilder requirements={requirements} onChange={onChange} />);
  expect(screen.getByRole("group", { name: "Sample content" })).toBeVisible();
  expect(screen.getByText("24 sources available · 2 on screen")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Layout"), { target: { value: "quad" } });
  expect(screen.getByTestId("videowall-visual-selection")).toHaveTextContent("4 windows");
  fireEvent.click(container.querySelector('[data-window-key="s1"]')!);
  fireEvent.change(screen.getByLabelText("Source for this window"), { target: { value: "24" } });
  expect(container.querySelector('[data-window-key="s1"] text')).toHaveTextContent("24");
  expect(container.querySelector('[data-window-key="s1"] [data-window-sample]')).toHaveAttribute("data-window-sample", "concert");
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
  expect(screen.getByTestId("videowall-visual-selection")).toHaveTextContent("2 windows");

  expect(screen.getByRole("group", { name: "Sample content" })).toBeVisible();
  fireEvent.change(screen.getByLabelText("Layout"), { target: { value: "custom-floating" } });
  fireEvent.change(screen.getByLabelText("Window", { exact: true }), { target: { value: "s0" } });
  fireEvent.change(screen.getByLabelText("Width (%)"), { target: { value: "35" } });
  fireEvent.change(screen.getByLabelText("Source for this window"), { target: { value: "24" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply layout" }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ layout: "custom", customMode: "floating",
    windowSources: { s0: 24 }, windowPositions: { s0: [0, 0, 35, 50] } }));
  expect(onChange.mock.lastCall?.[0]).not.toHaveProperty("sources");
});

it("keeps window assignments on their LCD as independent window counts change", () => {
  const onChange = vi.fn();
  const requirements = { ...defaultWallRequirements, application: "lcd-direct", layout: "independent", windows: 1,
    sources: 48, columns: 4, rows: 4, sourceResolution: "1080p", network: "10g", feedPath: "avoip-per-panel",
    windowSources: { "15.0": 48 } } as const;
  const { container } = render(<VideowallLayoutBuilder requirements={requirements} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText("Windows on each display"), { target: { value: "16" } });
  fireEvent.change(screen.getByLabelText("Display", { exact: true }), { target: { value: "15" } });
  expect(screen.getByLabelText("Source for this window")).toHaveValue("48");
  expect(container.querySelector('[data-window-key="15.0"] text')).toHaveTextContent("48");
  fireEvent.change(screen.getByLabelText("Window", { exact: true }), { target: { value: "15.15" } });
  fireEvent.change(screen.getByLabelText("Source for this window"), { target: { value: "47" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply layout" }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ windowsPerDisplay: 16, feedPath: "multiview-per-panel",
    windowSources: { "15.0": 48, "15.15": 47 } }));
});

it("moves, resizes and layers floating windows in the draft and exports the applied paint order", () => {
  const requirements: WallRequirements = {
    ...defaultWallRequirements, application: "led", layout: "custom", customMode: "floating", windows: 2,
    sources: 8, sourceResolution: "4k30", network: "1g", feedPath: "nhd150",
    windowSources: { s0: 8 }, windowPositions: { s0: [0, 0, 40, 50] },
  };
  const onChange = vi.fn();
  const { container } = render(<VideowallLayoutBuilder requirements={requirements} onChange={onChange} />);
  const bounds = vi.spyOn(container.querySelector(".vw-wall-frame")!, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(0, 0, 1000, 500));
  const first = container.querySelector('[data-window-key="s0"]')!;
  fireEvent.pointerDown(first, { clientX: 100, clientY: 100, pointerId: 1, button: 0 });
  fireEvent.pointerMove(first, { clientX: 500, clientY: 200, pointerId: 1 });
  fireEvent.pointerUp(first, { clientX: 500, clientY: 200, pointerId: 1 });
  const handle = container.querySelector('[data-window-resize="s0"]')!;
  fireEvent.pointerDown(handle, { clientX: 800, clientY: 350, pointerId: 1, button: 0 });
  fireEvent.pointerMove(handle, { clientX: 1100, clientY: 600, pointerId: 1 });
  fireEvent.pointerUp(handle, { clientX: 1100, clientY: 600, pointerId: 1 });
  fireEvent.change(screen.getByLabelText("Layer"), { target: { value: "2" } });
  expect([...container.querySelectorAll("[data-window-key]")].map(window => window.getAttribute("data-window-key"))).toEqual(["s1", "s0"]);
  expect(first).toHaveTextContent("8");
  expect(first.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "departures");
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Apply layout" }));
  const patch = onChange.mock.lastCall?.[0];
  expect(patch).toMatchObject({
    windowPositions: { s0: [40, 20, 60, 80] }, windowLayers: { s0: 2, s1: 1 }, windowSources: { s0: 8 },
  });
  const svg = wallElevationSvg({ ...requirements, ...patch });
  expect(svg.indexOf('data-window-key="s1"')).toBeLessThan(svg.indexOf('data-window-key="s0"'));
  expect(screen.getByRole("group", { name: "Sample content" })).toBeVisible();
  bounds.mockRestore();
});

it("uses room-appropriate preview samples and edits the selected source without touching other sources", () => {
  const requirements: WallRequirements = {
    ...defaultWallRequirements, application: "led", layout: "split", windows: 2, sources: 2,
    sourceSampleSet: "education",
  };
  const onChange = vi.fn();
  const { container } = render(<VideowallLayoutBuilder requirements={requirements} onChange={onChange} />);
  const first = container.querySelector('[data-window-key="s0"]')!;
  const second = container.querySelector('[data-window-key="s1"]')!;
  expect(first.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "whiteboard");
  expect(second.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "campus");
  fireEvent.click(second);
  fireEvent.change(screen.getByLabelText("Sample for source 2"), { target: { value: "news" } });
  expect(second.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "news");
  fireEvent.click(first);
  const thumbnail = screen.getByRole("button", { name: "Business presentation" });
  expect(thumbnail.style.backgroundSize).toBe("300% 300%");
  expect(thumbnail.style.backgroundPosition).toBe("100% 0%");
  expect(thumbnail.style.backgroundRepeat).toBe("no-repeat");
  fireEvent.click(thumbnail);
  expect(first.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "revenue");
  expect(second.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "news");
  fireEvent.change(screen.getByLabelText("Room or market"), { target: { value: "sports" } });
  expect(first.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "revenue");
  expect(second.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "news");
  fireEvent.change(screen.getByLabelText("Sample for source 1"), { target: { value: "traffic" } });
  expect(first.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "traffic");
  expect(second.querySelector("[data-window-sample]")).toHaveAttribute("data-window-sample", "news");
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Apply layout" }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
    sourceSampleSet: "sports", sourceSamples: { 1: "traffic", 2: "news" },
  }));
  expect(onChange.mock.lastCall?.[0]).not.toHaveProperty("sources");
  expect(screen.getByRole("group", { name: "Sample content" })).toBeVisible();
  expect(screen.getByText("Layout applied to the design.")).toBeVisible();
});

it("maps sample labels to the two artwork sheets", () => {
  expect(wallSampleTile("football")).toEqual({ sheet: 0, column: 0, row: 0 });
  expect(wallSampleTile("traffic")).toEqual({ sheet: 0, column: 0, row: 1 });
  expect(wallSampleTile("campus")).toEqual({ sheet: 1, column: 0, row: 2 });
  expect(wallSampleTile("arrivals")).toEqual({ sheet: 1, column: 2, row: 2 });
});

it("previews one source across selected displays and compares scaling without assigning feeds", () => {
  const onChange = vi.fn();
  const requirements: WallRequirements = {
    ...defaultWallRequirements, application: "lcd-direct", columns: 3, rows: 2,
    layout: "independent", sources: 3, sourceSampleSet: "education",
    windowSources: { "0.0": 3 },
  };
  const { container, rerender } = render(<VideowallLayoutBuilder requirements={requirements} onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: "Preview a source across displays" }));
  expect(screen.getByLabelText("Source to preview")).toHaveValue("3");
  fireEvent.change(screen.getByLabelText("Source to preview"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("From display"), { target: { value: "5" } });
  fireEvent.change(screen.getByLabelText("To display"), { target: { value: "4" } });
  const picture = container.querySelector('[data-wall-span="2"]')!;
  const wall = container.querySelector(".vw-wall-frame")!;
  expect(container.querySelectorAll("[data-wall-span]")).toHaveLength(1);
  expect(picture).toHaveAttribute("data-span-sample", "campus");
  expect(Number(picture.getAttribute("x"))).toBeCloseTo(Number(wall.getAttribute("width")) / 3);
  expect(Number(picture.getAttribute("width"))).toBeCloseTo(Number(wall.getAttribute("width")) * 2 / 3);
  expect(Number(picture.getAttribute("y"))).toBeCloseTo(Number(wall.getAttribute("height")) / 2);
  expect(Number(picture.getAttribute("height"))).toBeCloseTo(Number(wall.getAttribute("height")) / 2);
  expect(screen.getByText("16:9 source → 32:9 display area")).toBeVisible();
  expect(picture).toHaveAttribute("preserveAspectRatio", "none");

  fireEvent.change(screen.getByLabelText("Scaling"), { target: { value: "fit" } });
  expect(picture).toHaveAttribute("preserveAspectRatio", "xMidYMid meet");
  fireEvent.change(screen.getByLabelText("Scaling"), { target: { value: "crop" } });
  expect(picture).toHaveAttribute("preserveAspectRatio", "xMidYMid slice");

  rerender(<VideowallLayoutBuilder requirements={{ ...requirements, orientation: "portrait",
    sourceCustom: true, sourceWidth: 1440, sourceHeight: 1080 }} onChange={onChange} />);
  expect(picture).toHaveAttribute("viewBox", "0 0 1440 1080");
  expect(screen.getByText("4:3 source → 9:8 display area")).toBeVisible();
  expect(screen.getByRole("button", { name: "Apply layout" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Close span preview" }));
  expect(picture).not.toBeInTheDocument();
  expect(screen.getByLabelText("Source for this window")).toHaveValue("3");
  expect(onChange).not.toHaveBeenCalled();
});

describe("VideowallVisual physical dimensions", () => {
  it("shows the chosen panel array separately from the source window count", () => {
    const container = renderWall({ application: "lcd-loop", layout: "quad", columns: 3, rows: 3, windows: 4 });

    expect(container.querySelectorAll(".vw-wall-panel")).toHaveLength(9);
    expect(container.querySelectorAll(".vw-wall-window")).toHaveLength(4);
    expect(screen.getByTestId("videowall-visual-selection").textContent).toBe("3 × 3 array (9 panels) · 4 windows");
  });

  it("dimensions the wall and one panel in millimetres", () => {
    const container = renderWall({ application: "lcd-loop", layout: "single", columns: 4, rows: 2, windows: 1 });

    expect(container.querySelectorAll("[data-wall-dimension]")).toHaveLength(5);
    expect(container.querySelector("[data-wall-dimension='panel-width']")?.textContent).toContain("1,218 mm panel");
    expect(container.querySelector("[data-wall-dimension='wall-width']")?.textContent).toContain("4,872 mm wall");
    expect(container.querySelector("[data-wall-dimension='wall-height']")?.textContent).toContain("1,370 mm wall");
    // The wall floats on its mounting height, so the drawing dimensions the gap
    // to the floor as well as the wall itself.
    expect(container.querySelector("[data-wall-dimension='mounting-height']")?.textContent).toContain("900 mm to floor");
    expect(screen.getByText("Bottom edge 900 mm above the floor")).toBeTruthy();
    expect(screen.getByText("Wall 4,872 × 1,370 mm · 55 in panels at 1,218 × 685 mm")).toBeTruthy();
  });

  it("re-sizes the wall when the rep picks a larger panel", () => {
    const container = renderWall({ application: "lcd-loop", layout: "single", columns: 2, rows: 2, windows: 1, panelDiagonalInches: 75 });

    expect(container.querySelector("[data-wall-dimension='panel-width']")?.textContent).toContain("1,660 mm panel");
    expect(container.querySelector("[data-wall-dimension='wall-width']")?.textContent).toContain("3,320 mm wall");
  });

  it("lifts the wall to the height the rep records and can sit it on the floor", () => {
    const mounted = renderWall({ application: "lcd-loop", layout: "single", columns: 2, rows: 2, windows: 1, mountingHeightMm: 1200 });
    expect(mounted.querySelector("[data-wall-dimension='mounting-height']")?.textContent).toContain("1,200 mm to floor");
    expect(screen.getByText("Bottom edge 1,200 mm above the floor")).toBeTruthy();

    const standing = renderWall({ application: "lcd-loop", layout: "single", columns: 2, rows: 2, windows: 1, mountingHeightMm: 0 });
    expect(standing.querySelector("[data-wall-dimension='mounting-height']")).toBeNull();
    expect(screen.getByText("Bottom edge 0 mm above the floor")).toBeTruthy();
  });

  it("dimensions an LED wall without inventing a panel size", () => {
    const container = renderWall({ application: "led", ledCanvasWidth: 3840, ledCanvasHeight: 1080, pixelPitchMm: 2.5 });

    expect(container.querySelectorAll("[data-wall-dimension]")).toHaveLength(3);
    expect(container.querySelector("[data-wall-dimension='wall-width']")?.textContent).toContain("9,600 mm wall");
    expect(container.querySelector("[data-wall-dimension='mounting-height']")?.textContent).toContain("900 mm to floor");
    expect(container.querySelector("[data-wall-dimension-label='panel']")).toBeNull();
  });
});

describe("VideowallVisual transport breach marker", () => {
  it("marks the panel whose measured run is over its limit", () => {
    const container = renderWall({
      application: "lcd-direct",
      layout: "independent",
      columns: 2,
      rows: 2,
      sources: 4,
      windows: 4,
      measuredRuns: { "display-3": 9 },
    });

    // Only the panel the cable cannot reach is marked, with its own numbers.
    expect(container.querySelectorAll("[data-wall-breach]")).toHaveLength(1);
    const mark = container.querySelector("[data-wall-breach='display-3']");
    expect(mark).toBeTruthy();
    expect(mark?.querySelector("[data-wall-breach-label='display-3']")?.textContent).toBe("9 m > 5 m");
    expect(container.querySelector("[data-wall-breach='display-1']")).toBeNull();
    expect(container.querySelector("[data-wall-breach-link='display-3']")?.textContent).toContain("9 m run · 5 m limit");
    expect(container.querySelector("svg")?.getAttribute("aria-label")).toContain("Panel 3: 9 m run exceeds the 5 m limit.");
  });

  it("marks panel 1 when the loop's first link is over, not the whole wall", () => {
    const container = renderWall({
      application: "lcd-loop",
      layout: "single",
      columns: 2,
      rows: 2,
      windows: 1,
      sources: 1,
      measuredRuns: { "display-1": 9 },
    });

    expect(container.querySelectorAll("[data-wall-breach]")).toHaveLength(1);
    expect(container.querySelector("[data-wall-breach='display-1']")).toBeTruthy();
  });

  it("marks a single-surface wall once when its only link is over", () => {
    const container = renderWall({
      application: "led",
      ledCanvasWidth: 3840,
      ledCanvasHeight: 1080,
      mountingHeightMm: 900,
      // The LED canvas is a 1080p-class payload locally, so passive HDMI holds to 15 m.
      measuredRuns: { "display-1": 20 },
    });

    expect(container.querySelectorAll("[data-wall-breach]")).toHaveLength(1);
    expect(container.querySelector("[data-wall-breach='display-1'] [data-wall-breach-label]")?.textContent).toBe("20 m > 15 m");
  });

  it("keeps the alarm inside the panel it marks on a dense array", () => {
    const overrides = {
      application: "lcd-direct" as const,
      layout: "single" as const,
      columns: 4,
      rows: 4,
      sources: 1,
      windows: 1,
      measuredRuns: { "display-16": 9 },
    };
    const container = renderWall(overrides);
    const { layout } = wallElevationGeometry({ ...defaultWallRequirements, ...overrides });
    const cellWidth = layout.wall.width / layout.columns;
    const cellHeight = layout.wall.height / layout.rows;

    const tag = container.querySelector("[data-wall-breach='display-16'] [data-wall-breach-label='display-16']")?.parentElement;
    const [x, y] = (tag?.getAttribute("transform") ?? "").match(/-?[\d.]+/g)?.map(Number) ?? [];
    const rect = tag?.querySelector("rect");
    const tagWidth = Number(rect?.getAttribute("width"));
    const tagHeight = Number(rect?.getAttribute("height"));

    // Panel 16 is the bottom-right cell: its tag names the run without spilling
    // onto a neighbouring panel whose cable reaches.
    expect(x).toBeGreaterThanOrEqual(cellWidth * 3);
    expect(x + tagWidth).toBeLessThanOrEqual(cellWidth * 4);
    expect(y).toBeGreaterThanOrEqual(cellHeight * 3);
    expect(y + tagHeight).toBeLessThanOrEqual(cellHeight * 4);
    // The panel number owns the top-left corner, so the tag sits below it.
    expect(y).toBeGreaterThan(cellHeight * 3 + tagHeight);
  });

  it("leaves a wall whose runs fit unmarked", () => {
    const container = renderWall({ application: "lcd-direct", layout: "independent", columns: 2, rows: 2, sources: 4, windows: 4, measuredRuns: { "display-3": 3 } });

    expect(container.querySelector("[data-wall-breach]")).toBeNull();
    expect(container.querySelector("[data-wall-breach-link]")).toBeNull();
  });

  it("names a source run that is over its limit without marking a panel", () => {
    const container = renderWall({
      application: "lcd-direct",
      layout: "independent",
      columns: 2,
      rows: 1,
      sources: 2,
      windows: 2,
      measuredRuns: { "source-1": 20 },
    });

    // A source run is off the wall drawing, so it is named in the meta line only.
    expect(container.querySelector("[data-wall-breach]")).toBeNull();
    expect(container.querySelector("[data-wall-breach-link='source-1']")?.textContent).toContain("20 m run · 5 m limit");
  });
});

describe("VideowallVisual mapping choice", () => {
  it("switches the drawing between fit and fill from the elevation itself", () => {
    const onMappingChange = vi.fn();
    const base = { application: "lcd-loop", layout: "single", columns: 4, rows: 2, windows: 2, sources: 2 } as const;
    const { container, rerender } = render(
      <VideowallVisual requirements={{ ...defaultWallRequirements, ...base }} onMappingChange={onMappingChange} />,
    );

    expect(container.querySelectorAll("[data-wall-mapping-choice]")).toHaveLength(2);
    expect(container.querySelector("[data-wall-mapping-choice='fit']")?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelectorAll("[data-wall-bar]")).toHaveLength(2);
    expect(container.querySelector("[data-wall-crop]")).toBeNull();

    fireEvent.click(container.querySelector("[data-wall-mapping-choice='fill']")!);
    expect(onMappingChange).toHaveBeenCalledWith("fill");

    rerender(
      <VideowallVisual requirements={{ ...defaultWallRequirements, ...base, mapping: "fill" }} onMappingChange={onMappingChange} />,
    );
    expect(container.querySelector("[data-wall-mapping-choice='fill']")?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector("[data-wall-crop]")).toBeTruthy();
    expect(container.querySelector("[data-wall-bar]")).toBeNull();
  });

  it("offers no choice when the source shape already matches", () => {
    const container = renderWall({ application: "lcd-loop", layout: "single", columns: 2, rows: 2, windows: 1, sources: 1 });

    expect(container.querySelector("[data-wall-mapping-choice]")).toBeNull();
  });
});

describe("VideowallVisual mapping warning", () => {
  it("warns on the elevation when fill loses a large share of the picture", () => {
    const container = renderWall({ application: "lcd-loop", layout: "single", columns: 4, rows: 2, windows: 1, mapping: "fill" });
    const warning = container.querySelector("[data-wall-warning]");

    expect(warning).toBeTruthy();
    expect(warning?.getAttribute("data-wall-warning")).toBe("fill");
    // The live region is the sentence; the fix buttons beside it are not a status.
    expect(warning?.querySelector("[role='status']")).toBeTruthy();
    expect(warning?.textContent).toContain("Check the mapping");
    expect(warning?.textContent).toContain("Fill crops");
    expect(warning?.textContent).toContain("Fit would keep every pixel");
    expect(warning?.textContent).toContain("use the whole wall and picture");
  });

  it("names the bars a fitted source leaves when that is the costly choice", () => {
    const container = renderWall({ application: "lcd-loop", layout: "single", columns: 2, rows: 3, windows: 1, mapping: "fit" });
    const warning = container.querySelector("[data-wall-warning]");

    expect(warning?.getAttribute("data-wall-warning")).toBe("fit");
    expect(warning?.textContent).toContain("of the wall blank");
    expect(warning?.textContent).toContain("Fill would cover it but crop");
  });

  it("says nothing when the source already matches the canvas", () => {
    const container = renderWall({ application: "lcd-loop", columns: 2, rows: 2 });
    expect(container.querySelector("[data-wall-warning]")).toBeNull();
  });

  it("keeps the warning beside the buttons that change the mapping", () => {
    const onMappingChange = vi.fn();
    const { container } = render(
      <VideowallVisual
        requirements={{ ...defaultWallRequirements, application: "lcd-loop", layout: "single", columns: 2, rows: 3, windows: 1, mapping: "fit" }}
        onMappingChange={onMappingChange}
      />,
    );

    fireEvent.click(container.querySelector("[data-wall-mapping-choice='fill']") as Element);
    expect(onMappingChange).toHaveBeenCalledWith("fill");
  });
});

describe("VideowallVisual mapping fixes", () => {
  const mismatched = { application: "led", ledCanvasWidth: 3840, ledCanvasHeight: 1080, pixelPitchMm: 2.5, windows: 1, sources: 1 } as const;

  it("offers both snaps with a preview of the result", () => {
    const onRequirementsChange = vi.fn();
    const { container } = render(
      <VideowallVisual
        requirements={{ ...defaultWallRequirements, ...mismatched }}
        onRequirementsChange={onRequirementsChange}
      />,
    );

    const fixes = container.querySelectorAll("[data-wall-fix]");
    expect(fixes).toHaveLength(2);
    const preview = fixes[0].querySelector("img");
    expect(preview?.getAttribute("src")).toMatch(/^data:image\/svg\+xml;utf8,/);
    expect(preview?.getAttribute("alt")).toContain("snap canvas to source");
    expect(fixes[0].textContent).toContain("Snap canvas to source");
    expect(fixes[0].textContent).toContain("4,800 × 2,700 mm");

    fireEvent.click(fixes[0]);
    expect(onRequirementsChange).toHaveBeenCalledTimes(1);
    const next = onRequirementsChange.mock.calls[0][0];
    expect([next.ledCanvasWidth, next.ledCanvasHeight]).toEqual([1920, 1080]);
  });

  it("leaves no warning or fix once the snapped design is applied", () => {
    const { container, rerender } = render(
      <VideowallVisual requirements={{ ...defaultWallRequirements, ...mismatched }} onRequirementsChange={() => {}} />,
    );
    expect(container.querySelector("[data-wall-warning]")).toBeTruthy();

    rerender(
      <VideowallVisual
        requirements={{ ...defaultWallRequirements, ...mismatched, ledCanvasWidth: 3840, ledCanvasHeight: 2160 }}
        onRequirementsChange={() => {}}
      />,
    );
    expect(container.querySelector("[data-wall-warning]")).toBeNull();
    expect(container.querySelector("[data-wall-fix]")).toBeNull();
  });

  it("offers nothing where the fix could not be applied", () => {
    // No handler: the warning still explains the mapping, but there is nowhere to put a design change.
    const plain = render(<VideowallVisual requirements={{ ...defaultWallRequirements, ...mismatched }} />);
    expect(plain.container.querySelector("[data-wall-warning]")).toBeTruthy();
    expect(plain.container.querySelector("[data-wall-fix]")).toBeNull();

    // An LCD wall's shape is the array of panels it is built from.
    const lcd = render(
      <VideowallVisual
        requirements={{ ...defaultWallRequirements, application: "lcd-loop", layout: "single", columns: 4, rows: 2, windows: 1 }}
        onRequirementsChange={() => {}}
      />,
    );
    expect(lcd.container.querySelector("[data-wall-warning]")).toBeTruthy();
    expect(lcd.container.querySelector("[data-wall-fix]")).toBeNull();
  });
});

describe("VideowallVisual mapping overlay", () => {
  it("hatches the bars a fitted source leaves on the canvas", () => {
    const container = renderWall({ application: "lcd-loop", layout: "single", columns: 4, rows: 2, windows: 2, sources: 2 });
    const svg = container.querySelector("svg");

    // The drawing box carries the scale figure's lane on its right and the
    // mounting gap below the wall.
    expect(svg?.getAttribute("viewBox")).toBe("0 0 2117 922");
    expect(container.querySelectorAll("[data-wall-bar]")).toHaveLength(2);
    expect(container.querySelectorAll("[data-wall-band-label='bars']")).toHaveLength(2);
    expect(container.querySelector("[data-wall-content-frame]")).toBeTruthy();
    expect(container.querySelector("[data-wall-crop]")).toBeNull();
    expect(svg?.getAttribute("aria-label")).toContain("960 px bars left and right");
    expect(screen.getByText("960 px bars left and right")).toBeTruthy();
  });

  it("hatches the cropped overhang outside a dashed source frame", () => {
    const container = renderWall({ application: "lcd-loop", layout: "single", columns: 4, rows: 2, windows: 1, sources: 1 });

    expect(container.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 2117 1147");
    expect(container.querySelector("[data-wall-crop]")).toBeTruthy();
    expect(container.querySelector("[data-wall-source-frame]")).toBeTruthy();
    expect(container.querySelectorAll("[data-wall-band-label='cropped']")).toHaveLength(2);
    expect(container.querySelector("[data-wall-bar]")).toBeNull();
    expect(screen.getByText("540 px cropped top and bottom")).toBeTruthy();
  });

  it("draws the scale figure beside the wall on the same floor line", () => {
    const container = renderWall({ application: "lcd-loop", layout: "single", columns: 2, rows: 3, windows: 1, sources: 1 });
    const figure = container.querySelector("[data-scale-figure]");

    expect(figure).toBeTruthy();
    expect(figure?.querySelectorAll(".vw-wall-person")).toHaveLength(2);
    expect(figure?.querySelector(".vw-wall-door")).toBeTruthy();
    expect(figure?.querySelector(".vw-wall-ground")).toBeTruthy();
    expect(figure?.textContent).toContain("1,700 mm");
    // The doorway stands on the floor below the mounting gap, outside the
    // dimensions.
    const door = figure!.querySelector(".vw-wall-door")!;
    const geometry = wallElevationGeometry({ ...defaultWallRequirements, application: "lcd-loop", layout: "single", columns: 2, rows: 3, windows: 1, sources: 1 });
    expect(Number(door.getAttribute("y")) + Number(door.getAttribute("height"))).toBe(Math.round(geometry.scale!.floorY));
    expect(Number(door.getAttribute("x"))).toBeGreaterThanOrEqual(geometry.canvas.width);
    expect(container.querySelector("svg")?.getAttribute("aria-label")).toContain("doorway gives the scale");
  });

  it("leaves a matching canvas undecorated", () => {
    const container = renderWall({ application: "lcd-loop", layout: "single", columns: 2, rows: 2, windows: 1, sources: 1 });

    expect(container.querySelector("[data-wall-bar]")).toBeNull();
    expect(container.querySelector("[data-wall-crop]")).toBeNull();
    expect(container.querySelector("[data-wall-mapping]")).toBeNull();
  });
});

it("records a mapping snap and restores its dimensions on undo", () => {
  const initial: WallRequirements = { ...defaultWallRequirements, application: "led", ledCanvasWidth: 3840, ledCanvasHeight: 1080, windows: 1, sources: 1 };
  const change = vi.fn();
  const { container, rerender } = render(<VideowallVisual requirements={initial} onRequirementsChange={change} />);
  fireEvent.click(container.querySelector("[data-wall-fix]")!);
  const snapped = change.mock.calls[0][0] as WallRequirements;
  expect(snapped.mappingHistory?.[0].appliedAt).toMatch(/^20/);
  expect(snapped.mappingHistory?.[0].before.ledCanvasWidth).toBe(3840);
  rerender(<VideowallVisual requirements={snapped} onRequirementsChange={change} />);
  fireEvent.click(screen.getByRole("button", { name: "Undo mapping snap" }));
  expect(change.mock.calls[1][0].ledCanvasWidth).toBe(3840);
  expect(change.mock.calls[1][0].mappingHistory[0].undoneAt).toMatch(/^20/);
});
it("draws the surveyed blend on the screen it was measured on", () => {
  const container = renderWall({ application: "projection", projectors: 2, blendOverlapMm: 60, layout: "single", windows: 1 });

  expect(container.querySelectorAll("[data-wall-blend-band='60']")).toHaveLength(1);
  expect(container.querySelector("[data-wall-projector-seam]")).toBeNull();
  expect(screen.getByText("60 mm blend measured at survey")).toBeTruthy();
});

it("moves a seam for an unequal pair and states the shares", () => {
  const change = vi.fn();
  const { container } = render(
    <VideowallVisual
      requirements={{ ...defaultWallRequirements, application: "projection", projectors: 2, layout: "single", windows: 1 }}
      onRequirementsChange={change}
    />,
  );

  const seam = screen.getByRole("slider", { name: "Seam between Projector 1 and Projector 2" });
  expect(seam.getAttribute("aria-valuenow")).toBe("50");
  fireEvent.keyDown(seam, { key: "ArrowRight" });
  expect(change.mock.calls[0][0].projectorSplits).toEqual([0.51]);

  fireEvent.keyDown(seam, { key: "ArrowLeft", shiftKey: true });
  expect(change.mock.calls[1][0].projectorSplits).toEqual([0.45]);

  // The moved boundary is where the next render draws it.
  expect(container.querySelectorAll("[data-wall-boundary]")).toHaveLength(1);
});

it("drags a seam to where the pointer is, not to a fixed step", () => {
  const change = vi.fn();
  const { container } = render(
    <VideowallVisual
      requirements={{ ...defaultWallRequirements, application: "projection", projectors: 2, layout: "single", windows: 1 }}
      onRequirementsChange={change}
    />,
  );
  const frame = container.querySelector(".vw-wall-frame") as SVGRectElement;
  frame.getBoundingClientRect = () => ({ left: 100, top: 0, width: 800, height: 300, right: 900, bottom: 300, x: 100, y: 0, toJSON: () => ({}) }) as DOMRect;
  const seam = screen.getByRole("slider", { name: "Seam between Projector 1 and Projector 2" });

  act(() => {
    fireEvent.pointerDown(seam, { pointerId: 1 });
  });
  act(() => {
    fireEvent.pointerMove(seam, { pointerId: 1, clientX: 100 + 800 * 0.3 });
  });
  expect(change.mock.calls[0][0].projectorSplits).toEqual([0.3]);

  // Releasing ends the drag: a later pointer move over the drawing writes nothing more.
  act(() => {
    fireEvent.pointerUp(seam, { pointerId: 1 });
  });
  act(() => {
    fireEvent.pointerMove(seam, { pointerId: 1, clientX: 100 + 800 * 0.7 });
  });
  expect(change).toHaveBeenCalledTimes(1);
});

it("draws a moved seam at the rep's boundary and names the shares", () => {
  const { container } = render(
    <VideowallVisual
      requirements={{ ...defaultWallRequirements, application: "projection", projectors: 2, projectorSplits: [0.42], layout: "single", windows: 1 }}
      onRequirementsChange={() => {}}
    />,
  );

  expect(container.querySelector("[data-wall-projector-seam]")?.getAttribute("x1")).toBe(`${0.42 * 1600}`);
  expect(container.querySelector("[data-wall-image-shares]")?.textContent).toBe("Image shares 42% / 58%");
  expect(screen.getByRole("slider", { name: "Seam between Projector 1 and Projector 2" }).getAttribute("aria-valuenow")).toBe("42");
});

it("offers no seam control where the drawing cannot change the wall", () => {
  const container = renderWall({ application: "projection", projectors: 2, layout: "single", windows: 1 });

  expect(container.querySelector("[data-wall-seam-handle]")).toBeNull();
  expect(screen.queryByRole("slider")).toBeNull();
  expect(container.querySelectorAll("[data-wall-projector-seam]")).toHaveLength(1);
});

it("shows a seam and asks for the overlap while the screen is unmeasured", () => {
  const container = renderWall({ application: "projection", projectors: 2, layout: "single", windows: 1 });

  expect(container.querySelectorAll("[data-wall-projector-seam]")).toHaveLength(1);
  expect(container.querySelector("[data-wall-blend-band]")).toBeNull();
  expect(screen.getByText("Blend overlap confirmed at survey")).toBeTruthy();
});

it("offers a fitting mounting height when the top exceeds a known ceiling", () => {
  const change = vi.fn();
  render(<VideowallVisual requirements={{ ...defaultWallRequirements, application: "lcd-loop", columns: 2, rows: 2, mountingHeightMm: 900, roomHeightMm: 2100 }} onRequirementsChange={change} />);
  fireEvent.click(screen.getByRole("button", { name: "Set bottom edge to 730 mm" }));
  expect(change.mock.calls[0][0].mountingHeightMm).toBe(730);
});
