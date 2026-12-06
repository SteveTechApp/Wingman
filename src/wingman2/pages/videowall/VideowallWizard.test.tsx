import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { decideVideowall } from "../../lib/videowallDecision";
import { defaultWallRequirements, type WallRequirements } from "../../lib/videowallOptions";
import { wallTransportPlan } from "../../lib/videowallTransport";
import { wallWizardLayoutChoiceIsDisabled, wallWizardLayoutChoices } from "../../lib/videowallWizard";
import { VideowallWizard } from "./VideowallWizard";

function requirements(overrides: Partial<WallRequirements> = {}): WallRequirements {
  return { ...defaultWallRequirements, columns: 2, rows: 1, sources: 1, ...overrides };
}

function renderWizard(
  next: WallRequirements,
  { atResult = true, applyChanges = false }: { atResult?: boolean; applyChanges?: boolean } = {},
) {
  const onChange = vi.fn();
  function Wizard() {
    const [current, setCurrent] = useState(next);
    const decision = decideVideowall(current);
    function change(patch: Partial<WallRequirements>) {
      onChange(patch);
      if (applyChanges) setCurrent(previous => ({ ...previous, ...patch }));
    }
    return (
    <MemoryRouter>
      <VideowallWizard
        requirements={current}
        decision={decision}
        selected={decision.recommended?.option ?? null}
        message=""
        handoffNote={null}
        startAtResult={atResult}
        variantId=""
        concerns={[]}
        onConcerns={vi.fn()}
        onChange={change}
        onQualifyBuild={onChange}
        onChoosePanels={vi.fn()}
        onSave={vi.fn()}
        onSaveProposal={vi.fn()}
        onCopy={vi.fn()}
        onRestart={vi.fn()}
        onUnblock={vi.fn()}
        onUse={vi.fn()}
        onApply={vi.fn()}
        onOpenExpert={vi.fn()}
      />
    </MemoryRouter>
    );
  }
  render(<Wizard />);
  return { onChange };
}

it("keeps the source count and carries the requested per-LCD windows through Connection", () => {
  const { onChange } = renderWizard(requirements({ columns: 4, rows: 4, sources: 8 }), { atResult: false, applyChanges: true });
  fireEvent.click(screen.getByRole("button", { name: /^LCD video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-picture-goal-independent"));
  fireEvent.change(screen.getByLabelText("Windows on each display"), { target: { value: "16" } });
  fireEvent.change(screen.getByLabelText("Display feed refresh rate"), { target: { value: "60" } });
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  fireEvent.click(screen.getByRole("button", { name: /Supply new 10Gb network switches/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));
  expect(screen.getByTestId("videowall-feed-path-multiview-per-panel")).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByTestId("videowall-feed-path-avoip-per-panel")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ feedPath: "multiview-per-panel" }));
  expect(onChange.mock.calls.some(([patch]) => Object.hasOwn(patch, "sources"))).toBe(false);
  expect(screen.getByTestId("videowall-visual-selection")).toHaveTextContent("16 windows per LCD · 256 positions");
});

it("asks for source evidence when one source is captured and multiview is requested", () => {
  const { onChange } = renderWizard(requirements(), { atResult: false, applyChanges: true });
  fireEvent.click(screen.getByRole("button", { name: /^LCD video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-picture-goal-multiple"));
  expect(onChange.mock.lastCall?.[0]).not.toHaveProperty("sources");
  expect(screen.getByTestId("videowall-wizard-intent-next")).toBeDisabled();
});

describe("VideowallWizard start step", () => {
  it("starts with a wall type question and proceeds through the Q&A", () => {
    renderWizard(requirements(), { atResult: false });

    expect(screen.getByTestId("videowall-wizard-step-picture")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Wizard progress" }).textContent).toContain("Wall type");
    expect(screen.queryByTestId("videowall-preset-single-canvas")).toBeNull();
  });

  it("starts LED sizing at 3820 × 2160 and continues without a cabinet count", () => {
    renderWizard(requirements({ application: "led", columns: 0, rows: 0 }), { atResult: false });
    fireEvent.click(screen.getByRole("button", { name: /^LED video wall/ }));
    expect(screen.getByTestId("videowall-wizard-step-size")).toBeTruthy();
    expect((screen.getByLabelText("Canvas width") as HTMLInputElement).value).toBe("3820");
    expect((screen.getByLabelText("Canvas height") as HTMLInputElement).value).toBe("2160");
    expect(screen.queryByLabelText("Columns")).toBeNull();
    expect(screen.queryByLabelText("Rows")).toBeNull();
    fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
    expect(screen.getByTestId("videowall-wizard-step-sources")).toBeTruthy();
  });
  it("lets an older LED wall opt into the new size", () => {
    const { onChange } = renderWizard(requirements({
      application: "led", ledCanvasWidth: 3840, ledCanvasHeight: 1080,
    }), { atResult: false });
    fireEvent.click(screen.getByRole("button", { name: /^LED video wall/ }));
    expect(screen.getByLabelText("Canvas height")).toHaveValue(1080);
    fireEvent.click(screen.getByRole("button", { name: "Use default canvas (3820 × 2160)" }));
    expect(onChange).toHaveBeenLastCalledWith({ ledCanvasWidth: 3820, ledCanvasHeight: 2160 });
  });

});

it("asks how the wall is fed after its size and before its windows", () => {
  renderWizard(requirements({ network: "1g", networkProvision: "existing" }), { atResult: false });

  fireEvent.click(screen.getByRole("button", { name: /^LCD video wall/ }));
  // The size answer comes first, then the sources it carries, so the connection
  // can talk about a canvas the wall has already been given.
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  expect(screen.getByTestId("videowall-wizard-step-sources")).toBeTruthy();
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  expect(screen.getByTestId("videowall-wizard-step-network")).toBeTruthy();
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByTestId("videowall-wizard-step-feeding")).toBeTruthy();
  expect(screen.queryByRole("group", { name: "How video reaches the displays" })).toBeNull();
  const connections = screen.getByRole("group", { name: "What feeds the wall" });
  expect(within(connections).getByRole("button", { name: /^One network decoder per display/ }))
    .toHaveAttribute("aria-pressed", "true");
  expect(within(connections).getByRole("button", { name: /^One network decoder for the whole wall/ }))
    .toHaveAttribute("aria-pressed", "false");
  expect(screen.queryByTestId("videowall-feed-path-matrix-per-panel")).toBeNull();
  expect(screen.queryByTestId("videowall-feed-path-nhd600")).toBeNull();
  expect(screen.getAllByTestId("videowall-feeding-check").map((node) => node.textContent).join(" "))
    .toContain("One NHD decoder per LCD display");
});

it("offers the NHD-0401-MV as the local fixed-layout multiview route", () => {
  const { onChange } = renderWizard(requirements({ network: "none", sourceLocation: "local", sources: 4 }), { atResult: false });

  fireEvent.click(screen.getByRole("button", { name: /^LCD video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByTestId("videowall-feed-path-matrix-per-panel")).toHaveTextContent("One matrix output per display");
  expect(screen.queryByTestId("videowall-feed-path-avoip-per-panel")).toBeNull();
  expect(screen.getByRole("group", { name: "What feeds the wall" })).toHaveTextContent("One matrix output for the whole wall");
  for (const path of ["avoip-decoder", "nhd150", "nhd600", "nhd500"]) {
    expect(screen.queryByTestId(`videowall-feed-path-${path}`)).toBeNull();
  }
  fireEvent.click(screen.getByTestId("videowall-feed-path-scaling-switch"));
  expect(onChange).toHaveBeenLastCalledWith({
    application: "lcd-loop", sourceLocation: "local", network: "none", networkProvision: undefined, feedPath: "scaling-switch", multiviewSelected: false,
  });
  const path = screen.getByTestId("videowall-feed-path-nhd0401");
  expect(path.textContent).toContain("preset layouts");
  expect(path.textContent).toContain("API");
  fireEvent.click(path);
  expect(path.getAttribute("aria-pressed")).toBe("true");
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ application: "lcd-loop", multiviewSelected: true }));
  const single = wallWizardLayoutChoices("lcd-loop").find((choice) => choice.value === "single")!;
  const multi = wallWizardLayoutChoices("lcd-loop").find((choice) => choice.value === "quad")!;
  expect(wallWizardLayoutChoiceIsDisabled(single, true)).toBe(true);
  expect(wallWizardLayoutChoiceIsDisabled(multi, true)).toBe(false);
});

it("offers an LED canvas the processor, the multiviewers and a custom canvas", () => {
  renderWizard(requirements({ application: "led", columns: 1, rows: 1, network: "1g", networkProvision: "existing", sources: 4, sourceResolution: "1080p", sourceCustom: true }), { atResult: false });

  fireEvent.click(screen.getByRole("button", { name: /^LED video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByText(/The LED processor maps the picture to the cabinets/)).toBeVisible();
  expect(screen.queryByTestId("videowall-feeding-single-input")).toBeNull();
  expect(screen.queryByTestId("videowall-feeding-per-panel")).toBeNull();
  expect(screen.getByTestId("videowall-feed-path-nhd150")).toBeTruthy();
  expect(screen.queryByTestId("videowall-feed-path-nhd600")).toBeNull();
  expect(screen.getByTestId("videowall-feed-path-nhd500")).toBeTruthy();
  // The canvas is one processor input, and the processor may compose its own
  // windows — both said on the screen rather than left to the rep to know.
  expect(screen.getAllByTestId("videowall-feeding-check").map((node) => node.textContent).join(" "))
    .toContain("resamples the canvas");
  expect(screen.getByTestId("videowall-feeding-processor-note")).not.toBeVisible();
  fireEvent.click(screen.getByText("Technical details"));
  expect(screen.getByTestId("videowall-feeding-processor-note")).toBeVisible();
});

it("chooses from one through four LED processor feeds independently of the number of sources", () => {
  const { onChange } = renderWizard(requirements({
    application: "led", network: "1g", networkProvision: "existing", sources: 8, sourceResolution: "4k30",
  }), { atResult: false, applyChanges: true });
  fireEvent.click(screen.getByRole("button", { name: /^LED video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-picture-goal-multiple"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));
  const inputCount = screen.getByLabelText("HDMI feeds into the LED processor");
  expect(within(inputCount).getAllByRole("option").map(option => option.getAttribute("value"))).toEqual(["1", "2", "3", "4"]);
  expect(inputCount).toHaveValue("1");
  fireEvent.change(inputCount, { target: { value: "3" } });
  expect(onChange).toHaveBeenLastCalledWith({ ledProcessorInputs: 3 });
  expect(screen.queryByTestId("videowall-feed-path-nhd150")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Three windows/ }));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ layout: "custom", windows: 3, feedPath: "avoip-decoder" }));
  expect(screen.getByRole("region", { name: "Wall construction and connectivity" })).toHaveTextContent("3 HDMI inputs in use");
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));
  expect(screen.getByTestId("videowall-wizard-step-visual")).toHaveTextContent("3 HDMI feeds enter the LED processor");
});

it("offers the sole compatible LED connection after the saved feed becomes unavailable", () => {
  const { onChange } = renderWizard(requirements({
    application: "led", network: "1g", networkProvision: "existing", sourceResolution: "4k60", feedPath: "nhd150",
  }), { atResult: false });

  fireEvent.click(screen.getByRole("button", { name: /^LED video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByText(/the only compatible connection is selected below/i)).toBeVisible();
  expect(screen.getByTestId("videowall-feed-path-avoip-decoder")).toHaveAttribute("aria-pressed", "true");
  expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ feedPath: "avoip-decoder" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ feedPath: "avoip-decoder", network: "1g" }));
  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeVisible();
});

describe("VideowallWizard survey gaps", () => {
  it("shows the selected build and actual cable paths before the editable survey", () => {
    renderWizard(requirements({ application: "lcd-loop", sources: 1, network: "none", feedPath: "lcd-tile-input" }));
    fireEvent.click(screen.getByTestId("videowall-section-survey"));
    const build = screen.getByRole("region", { name: "Wall construction and connectivity" });
    expect(build).toHaveAttribute("data-wall-build", "lcd-tiled-direct");
    expect(within(build).getByRole("list", { name: "Planned video path" })).toHaveTextContent("Display loop-out");
    fireEvent.click(within(build).getByText("Example cable runs from this design"));
    expect(within(build).getByText("Source 1 → HDMI → Source to Panel 1")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Cable measurements" })).toBeVisible();
  });

  it("keeps projection on the measured survey without a construction build", () => {
    renderWizard(requirements({ application: "projection", projectors: 2, sources: 1, network: "none" }));
    fireEvent.click(screen.getByTestId("videowall-section-survey"));
    expect(screen.queryByRole("region", { name: "Wall construction and connectivity" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Cable measurements" })).toBeVisible();
  });

  it("flags each missing display link once survey work begins", () => {
    renderWizard(requirements({ columns: 4, rows: 2, measuredRuns: { "display-1": 4 } }));

    fireEvent.click(screen.getByTestId("videowall-section-save"));

    const warning = screen.getByTestId("videowall-survey-gaps");
    expect(warning.textContent).toContain("8 of 8 links are missing a display housing, a run entry or a termination");
    const items = within(warning).getAllByRole("listitem");
    expect(items).toHaveLength(8);
    expect(items[0].textContent).toBe("Panel 1 (display housing, run entry and termination)");
    expect(items[7].textContent).toBe("Panel 8 (display housing, run entry and termination)");
    expect(warning.textContent).toContain("before this design is handed off");
  });

  it("clears the flag when every display records all required cells", () => {
    const base = requirements();
    const linkDetails = Object.fromEntries(
      wallTransportPlan(base).allLinks.filter((link) => link.group === "display").map((link) => [link.id, { enclosure: "Back box", entry: "Floor box", termination: "HDMI faceplate" }]),
    );
    renderWizard({ ...base, linkDetails });

    fireEvent.click(screen.getByTestId("videowall-section-save"));

    expect(screen.queryByTestId("videowall-survey-gaps")).toBeNull();
  });
});

it("shows the shared-canvas aspect check in the brief and when editing Connection", () => {
  renderWizard(requirements({
    application: "lcd-loop", columns: 4, rows: 2, network: "1g", sourceLocation: "distributed",
    feedPath: "nhd150", sourceResolution: "4k30", sources: 6, layout: "custom", customMode: "floating", windows: 4,
  }));
  const briefChecks = within(screen.getByRole("list", { name: "Wall aspect ratio checks" })).getAllByRole("listitem");
  expect(briefChecks).toHaveLength(5);
  expect(briefChecks[0]).toHaveTextContent("The full wall is 32:9");
  expect(briefChecks[3]).toHaveTextContent("one decoder per screen");
  const answer = screen.getByText(/One canvas, panels tile it/).parentElement?.parentElement;
  expect(answer).toBeTruthy();
  fireEvent.click(within(answer!).getByRole("button", { name: "Change" }));
  const connection = screen.getByTestId("videowall-wizard-step-feeding");
  const connectionChecks = within(connection).getByRole("list", { name: "Wall aspect ratio checks" });
  expect(within(connectionChecks).getAllByRole("listitem").map(item => item.textContent)).toEqual(briefChecks.map(item => item.textContent));
  expect(within(connection).getByRole("button", { name: /^One network decoder per display/ })).toBeEnabled();
});

it("blocks handoff for survey gaps unless the draft override is recorded", () => {
  renderWizard(requirements());
  fireEvent.click(screen.getByTestId("videowall-section-save"));
  expect((screen.getByRole("button", { name: "Save to project" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Save and open proposal" }) as HTMLButtonElement).disabled).toBe(true);
});
it("allows a deliberate pre-survey draft", () => {
  renderWizard(requirements({ surveyDraftOverride: true }));
  fireEvent.click(screen.getByTestId("videowall-section-save"));
  expect((screen.getByRole("button", { name: "Save and open proposal" }) as HTMLButtonElement).disabled).toBe(false);
  expect(screen.queryByTestId("videowall-survey-gaps")).toBeNull();
});

it("puts matching equipment first and keeps ordering checks collapsed", () => {
  renderWizard(requirements({
    application: "lcd-direct", layout: "independent", network: "1g",
    sourceLocation: "distributed", sourceResolution: "4k60",
  }));
  fireEvent.click(screen.getByRole("button", { name: "Continue to recommendation" }));

  expect(screen.getByRole("table")).toHaveTextContent("NHD-500-E-RX");
  expect(screen.queryByTestId("videowall-options")).toBeNull();
  expect(screen.queryByText("Other compatible design")).toBeNull();
  expect(screen.queryByText(/NHD-120-RX|NHD-600-TRX/)).toBeNull();
  expect(screen.getByText("Confirm before ordering").closest("details")).not.toHaveAttribute("open");
});

it("shows a genuinely compatible alternative once, in a disclosure", () => {
  renderWizard(requirements({
    application: "lcd-direct", layout: "independent", network: "1g",
    sourceLocation: "distributed", sourceResolution: "1080p",
  }));
  fireEvent.click(screen.getByRole("button", { name: "Continue to recommendation" }));

  const disclosure = screen.getByText("Other compatible design").closest("details")!;
  expect(disclosure).not.toHaveAttribute("open");
  expect(within(disclosure).getAllByRole("heading", { name: /NetworkHD 100/, hidden: true })).toHaveLength(1);
  expect(screen.queryByTestId("videowall-options")).toBeNull();
});

it("shows one result section at a time and preserves requirements while changing sections", () => {
  renderWizard(requirements({ columns: 3, rows: 3 }));
  expect(screen.getByRole("heading", { name: "Your answers" })).toBeTruthy();
  expect(screen.queryByTestId("videowall-transport")).toBeNull();
  expect(screen.queryByRole("button", { name: "Save to project" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Continue to recommendation" }));
  expect(screen.getByTestId("videowall-page-recommendation")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Your answers" })).toBeNull();

  fireEvent.click(screen.getByTestId("videowall-section-layout"));
  expect(screen.getByTestId("videowall-page-layout")).toBeTruthy();
  expect(screen.queryByTestId("videowall-transport")).toBeNull();

  fireEvent.click(screen.getByTestId("videowall-section-survey"));
  expect(screen.getByTestId("videowall-transport")).toBeTruthy();
  expect(screen.queryByTestId("videowall-page-layout")).toBeNull();

  fireEvent.click(screen.getByTestId("videowall-section-brief"));
  expect(screen.getByRole("heading", { name: "Your answers" }).closest("section")?.textContent).toContain("3 × 3");
});

it("asks source count and network provision on separate screens", () => {
  const { onChange } = renderWizard(requirements(), { atResult: false });

  // The rail is the ladder: the wall's type decides which questions exist, so it
  // is asked before the wall's size; the sources follow the box they fill, and
  // the layout comes after the connection that decides who composes them.
  const rail = screen.getByRole("list", { name: "Wizard progress" });
  expect(within(rail).getAllByRole("listitem").map((item) => item.textContent?.replace(/^\d/, "")))
    .toEqual(["Wall type", "Size and pixels", "Sources", "Picture layout", "Network", "Connection", "The design", "Must-haves"]);
  expect(screen.getByTestId("videowall-wizard-step-picture")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: /^LCD video wall/ }));
  // The size screen stops at the box: the survey that once made it the longest
  // page in the builder belongs to the result, not to a question.
  expect(screen.getByTestId("videowall-wizard-step-size")).toBeTruthy();
  expect(screen.queryByTestId("videowall-transport")).toBeNull();

  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  expect(screen.getByTestId("videowall-wizard-step-sources")).toBeTruthy();
  expect(screen.getByRole("group", { name: "Source count" })).toBeTruthy();
  expect(screen.getByRole("group", { name: "Source timing" })).toBeTruthy();
  expect(screen.queryByRole("group", { name: "Network provision" })).toBeNull();

  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  expect(screen.getByTestId("videowall-wizard-step-network")).toBeTruthy();
  const network = screen.getByRole("group", { name: "Network provision" });
  expect(within(network).getAllByRole("button").map((button) => button.querySelector("strong")?.textContent))
    .toEqual([
      "Use an existing 1Gb network",
      "Use an existing 10Gb network",
      "Supply new 1Gb network switches",
      "Supply new 10Gb network switches",
      "Do not use AVoIP",
    ]);
  expect(screen.getByTestId("videowall-wizard-network-next")).toBeDisabled();
  fireEvent.click(within(network).getByRole("button", { name: /Supply new 10Gb network switches/ }));
  expect(onChange).toHaveBeenLastCalledWith({ sourceLocation: "distributed", network: "10g", networkProvision: "new", feedPath: undefined, multiviewSelected: false });
  fireEvent.click(within(network).getByRole("button", { name: /Do not use AVoIP/ }));
  expect(onChange).toHaveBeenLastCalledWith({
    sourceLocation: "local",
    network: "none",
    networkProvision: undefined,
    feedPath: undefined,
    multiviewSelected: false,
  });
});

it("lets the user return to a completed answer from the progress buttons", () => {
  renderWizard(requirements({ network: "1g", networkProvision: "existing" }), { atResult: false });

  fireEvent.click(screen.getByRole("button", { name: /^LCD video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  expect(screen.getByTestId("videowall-wizard-step-network")).toBeTruthy();

  expect(screen.getByTestId("videowall-wizard-progress-size")).not.toBeDisabled();
  expect(screen.getByRole("button", { name: "Edit Size and pixels" })).toBeTruthy();
  expect(screen.getByTestId("videowall-wizard-progress-network")).toBeDisabled();
  expect(screen.getByTestId("videowall-wizard-progress-feeding")).toBeDisabled();
  fireEvent.click(screen.getByTestId("videowall-wizard-progress-size"));

  expect(screen.getByTestId("videowall-wizard-step-size")).toBeTruthy();
  expect(screen.getByTestId("videowall-wizard-progress-sources")).toBeDisabled();
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  expect(screen.getByTestId("videowall-wizard-step-sources")).toBeTruthy();
});

it("records a selected multiview feed path for the layout question", () => {
  const { onChange } = renderWizard(requirements({
    application: "lcd-loop",
    network: "1g",
    networkProvision: "existing",
    sourceResolution: "1080p",
    sources: 4,
  }), { atResult: false });

  fireEvent.click(screen.getByRole("button", { name: /^LCD video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));
  fireEvent.click(screen.getByTestId("videowall-feed-path-nhd150"));

  expect(onChange).toHaveBeenLastCalledWith({
    sourceLocation: "distributed",
    network: "1g",
    feedPath: "nhd150",
    multiviewSelected: true,
  });
});

it("offers only supported multiview layouts for the selected feed", () => {
  renderWizard(requirements({
    application: "lcd-loop",
    network: "1g",
    networkProvision: "existing",
    sourceResolution: "4k30",
    sources: 4,
    feedPath: "nhd150",
    multiviewSelected: true,
  }), { atResult: false });

  fireEvent.click(screen.getByRole("button", { name: /^LCD video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));
  expect(screen.getByRole("group", { name: "Source layout" })).toBeVisible();
  expect(screen.queryByRole("button", { name: /One picture, full wall/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /A different source per screen/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Nine windows|Custom · fixed layout/ })).toBeNull();
  expect(screen.getByRole("button", { name: /Two sources together/ })).not.toBeDisabled();
  expect(screen.getByRole("button", { name: /Custom · floating windows/ })).not.toBeDisabled();
  expect(screen.getByRole("button", { name: "Continue to design" })).toBeDisabled();
});

it("uses the sole supported layout when proceeding from a tiled single-picture feed", () => {
  const { onChange } = renderWizard(requirements({ application: "lcd-loop", network: "none", feedPath: "scaling-switch",
    sources: 12, layout: "custom", customMode: "floating", windows: 6 }), { atResult: false });
  fireEvent.click(screen.getByRole("button", { name: /^LCD video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));
  expect(screen.queryByRole("group", { name: "Source layout" })).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("This connection uses one picture, full wall.");
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ layout: "single", windows: 1 }));
  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeVisible();
});

it("offers full-screen and up to sixteen fixed windows for the 10GbE feed", () => {
  const { onChange } = renderWizard(requirements({
    application: "led", network: "10g", networkProvision: "existing", sourceLocation: "distributed",
    layout: "custom", customMode: "fixed", sources: 8, windows: 16,
    feedPath: "nhd600",
  }), { atResult: false });

  fireEvent.click(screen.getByRole("button", { name: /^LED video wall/ }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));
  const layout = screen.getByRole("group", { name: "Source layout" });
  expect(within(layout).getByRole("button", { name: /One picture, full wall/ })).toBeEnabled();
  expect(layout).toHaveTextContent("Sources can be reused across windows.");
  expect(within(layout).queryByRole("button", { name: /floating windows/ })).toBeNull();
  const windows = within(layout).getByRole("combobox", { name: "Windows in the fixed layout" });
  expect(windows).toHaveValue("16");
  expect(within(windows).queryByRole("option", { name: "17" })).toBeNull();
  fireEvent.change(windows, { target: { value: "16" } });
  expect(onChange).toHaveBeenLastCalledWith({ windows: 16 });
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));
  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Copper RJ45 with Dante\/AES67 audio/ }));
  expect(onChange).toHaveBeenLastCalledWith({ networkHdBuild: "dante" });
});
