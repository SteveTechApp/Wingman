import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { decideVideowall } from "../../lib/videowallDecision";
import { defaultWallRequirements, type WallRequirements } from "../../lib/videowallOptions";
import { VideowallWizard } from "./VideowallWizard";

function requirements(overrides: Partial<WallRequirements> = {}): WallRequirements {
  return { ...defaultWallRequirements, columns: 2, rows: 1, sources: 1, ...overrides };
}

function sixteenPanelWall(sources: number, windowsPerDisplay: number): WallRequirements {
  return requirements({
    application: "lcd-direct", columns: 4, rows: 4, sources,
    layout: "independent", customMode: "fixed", windows: 16, windowsPerDisplay,
    pictureGoal: "independent", sourceResolution: "1080p",
    network: "1g", networkProvision: "existing",
  });
}

function renderWizard(next: WallRequirements) {
  const onChange = vi.fn();
  function Wizard() {
    const [current, setCurrent] = useState(next);
    const decision = decideVideowall(current);
    function change(patch: Partial<WallRequirements>) {
      onChange(patch);
      setCurrent(previous => ({ ...previous, ...patch }));
    }
    return (
      <MemoryRouter>
        <VideowallWizard
          requirements={current}
          decision={decision}
          selected={decision.recommended?.option ?? null}
          message=""
          handoffNote={null}
          startAtResult={false}
          variantId=""
          concerns={[]}
          onConcerns={vi.fn()}
          onChange={change}
          onQualifyBuild={change}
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

function reachNetworkStep(technology = /^LCD video wall/) {
  fireEvent.click(screen.getByRole("button", { name: technology }));
  fireEvent.click(screen.getByTestId("videowall-wizard-size-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-sources-next"));
  fireEvent.click(screen.getByTestId("videowall-wizard-intent-next"));
  expect(screen.getByTestId("videowall-wizard-step-network")).toBeTruthy();
}

it("switches a floating 10GbE layout to recalled windows instead of leaving Connection disabled", () => {
  const { onChange } = renderWizard(requirements({
    application: "lcd-loop", columns: 4, rows: 1, sources: 4,
    layout: "custom", customMode: "floating", windows: 4, pictureGoal: "multiple",
  }));
  reachNetworkStep();

  fireEvent.click(screen.getByRole("button", { name: /Supply new 10Gb network switches/ }));

  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
    network: "10g",
    customMode: "fixed",
    feedPath: undefined,
    multiviewSelected: false,
  }));
  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(/10GbE uses recalled fixed layouts/i);

  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByTestId("videowall-feed-path-nhd600")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Continue to design" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));

  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeVisible();
  expect(screen.getByTestId("videowall-visual-selection")).toHaveTextContent("4 windows");
});

it("drops a 16-window per-display design to one source and names the local matrix ceiling when AVoIP is refused", () => {
  const { onChange } = renderWizard(sixteenPanelWall(16, 16));
  reachNetworkStep();

  fireEvent.click(screen.getByRole("button", { name: /Do not use AVoIP/ }));

  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
    sourceLocation: "local",
    network: "none",
    networkProvision: undefined,
    windowsPerDisplay: 1,
    feedPath: undefined,
    multiviewSelected: false,
  }));
  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(
    /one local matrix output.*16-window per-display layout changed to one source per display/i,
  );
  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(
    /fixed local matrix.*8 sources.*12 display feeds.*16 sources.*16 panel feeds/i,
  );
  expect(screen.getByTestId("videowall-network-recovery-action")).toHaveTextContent("Allow 1GbE AVoIP");
  expect(screen.getByTestId("videowall-network-recovery-action")).toHaveClass("vw-wizard-primary");
  expect(screen.getByTestId("videowall-wizard-network-next")).toHaveTextContent("Continue with no fixed local design");
  expect(screen.getByTestId("videowall-wizard-network-next")).toHaveClass("vw-wizard-secondary");

  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByTestId("videowall-feed-path-matrix-per-panel")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Continue to design" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));

  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
    network: "none",
    feedPath: "matrix-per-panel",
    sourceLocation: "local",
  }));
  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeVisible();
  expect(screen.getByTestId("videowall-visual-selection")).toHaveTextContent("16 windows");

  fireEvent.click(screen.getByRole("button", { name: "Continue to must-haves" }));
  fireEvent.click(screen.getByRole("button", { name: "See the design" }));

  expect(screen.getByTestId("videowall-wizard-result")).toBeVisible();
  expect(screen.getByRole("heading", { name: "No design fits your current requirements" })).toBeVisible();
  expect(screen.getByTestId("videowall-local-capacity")).toHaveTextContent(
    /fixed local matrix.*8 sources.*12 display feeds.*16 sources.*16 panel feeds/i,
  );
});

it("treats display-feed overflow as a blocked local design even with four sources", () => {
  renderWizard(sixteenPanelWall(4, 1));
  reachNetworkStep();

  fireEvent.click(screen.getByRole("button", { name: /Do not use AVoIP/ }));

  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(/16 panel feeds/i);
  expect(screen.getByTestId("videowall-network-recovery-action")).toHaveTextContent(
    "Allow 1GbE AVoIP on the existing network",
  );
  expect(screen.getByTestId("videowall-network-recovery-action")).toHaveClass("vw-wizard-primary");
  expect(screen.getByTestId("videowall-wizard-network-next")).toHaveTextContent("Continue with no fixed local design");
  expect(screen.getByTestId("videowall-wizard-network-next")).toHaveClass("vw-wizard-secondary");

  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByTestId("videowall-feed-path-matrix-per-panel")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Continue to design" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));

  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeVisible();
  expect(screen.getByTestId("videowall-visual-selection")).toHaveTextContent("16 windows");

  fireEvent.click(screen.getByRole("button", { name: "Continue to must-haves" }));
  fireEvent.click(screen.getByRole("button", { name: "See the design" }));

  expect(screen.getByTestId("videowall-wizard-result")).toBeVisible();
  expect(screen.getByRole("heading", { name: "No design fits your current requirements" })).toBeVisible();
  expect(screen.getByTestId("videowall-local-capacity")).toHaveTextContent(
    /fixed local matrix.*8 sources.*12 display feeds.*16 panel feeds.*no fixed-matrix local design fits/i,
  );
});

it("keeps the blocked network state tied to the capacity note when no AVoIP recovery is offered", () => {
  renderWizard(requirements({
    application: "projection", projectors: 2, columns: 1, rows: 1, sources: 16,
    layout: "single", windows: 1, pictureGoal: "single", sourceResolution: "1080p",
    network: "1g", networkProvision: "existing",
  }));
  reachNetworkStep(/^Projection wall/);

  fireEvent.click(screen.getByRole("button", { name: /Do not use AVoIP/ }));

  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(/16 sources.*no fixed-matrix local design fits/i);
  expect(screen.queryByTestId("videowall-network-recovery-action")).toBeNull();
  expect(screen.getByTestId("videowall-wizard-network-next")).toHaveTextContent("Continue with no fixed local design");
  expect(screen.getByTestId("videowall-wizard-network-next")).toHaveClass("vw-wizard-secondary");
  expect(screen.getByTestId("videowall-wizard-network-next")).toBeEnabled();
});

it("uses the network-step AVoIP recovery to carry the 16-source wall to a design", () => {
  const { onChange } = renderWizard(sixteenPanelWall(16, 16));
  reachNetworkStep();

  fireEvent.click(screen.getByRole("button", { name: /Do not use AVoIP/ }));
  fireEvent.click(screen.getByTestId("videowall-network-recovery-action"));

  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
    sourceLocation: "distributed",
    network: "1g",
    networkProvision: "existing",
    windowsPerDisplay: 1,
    feedPath: undefined,
    multiviewSelected: false,
  }));
  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(/existing 1GbE AV network/i);
  expect(screen.getByTestId("videowall-wizard-network-next")).toHaveTextContent("Continue to connection");
  expect(screen.getByTestId("videowall-wizard-network-next")).toHaveClass("vw-wizard-primary");

  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByTestId("videowall-feed-path-avoip-per-panel")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Continue to design" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));

  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Confirm later/ }));
  fireEvent.click(screen.getByRole("button", { name: "Continue to must-haves" }));
  fireEvent.click(screen.getByRole("button", { name: "See the design" }));

  expect(screen.getByTestId("videowall-wizard-result")).toBeVisible();
  expect(screen.queryByText("No design fits your current requirements")).toBeNull();
  expect(screen.queryByTestId("videowall-local-capacity")).toBeNull();
  expect(screen.getByRole("heading", { name: /NetworkHD 500/ })).toBeVisible();
});

it("caps 16 per-LCD windows to NHD-150 capacity on 1GbE instead of stranding the wizard", () => {
  const { onChange } = renderWizard(requirements({
    application: "lcd-direct", columns: 4, rows: 4, sources: 16,
    layout: "independent", customMode: "fixed", windowsPerDisplay: 16,
    pictureGoal: "independent", sourceResolution: "4k60",
  }));
  reachNetworkStep();

  fireEvent.click(screen.getByRole("button", { name: /Use an existing 1Gb network/ }));

  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
    network: "1g",
    windowsPerDisplay: 8,
    feedPath: undefined,
    multiviewSelected: false,
  }));
  expect(onChange.mock.lastCall?.[0]).not.toHaveProperty("sourceResolution");
  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(/cannot carry 4K60.*Use 4K30.*10GbE/i);
  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(/NHD-150 supports up to 8 windows per display/i);

  fireEvent.click(screen.getByTestId("videowall-network-recovery-action"));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
    network: "1g",
    windowsPerDisplay: 8,
    sourceResolution: "4k30",
  }));
  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent("Source timing changed to 4K30.");

  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByTestId("videowall-feed-path-multiview-per-panel")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Continue to design" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));

  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeVisible();
  expect(screen.getByTestId("videowall-visual-selection")).toHaveTextContent("8 windows per LCD · 128 positions");
});

it("caps 16 per-LCD windows to nine at 1080p on 1GbE", () => {
  const { onChange } = renderWizard(requirements({
    application: "lcd-direct", columns: 4, rows: 4, sources: 16,
    layout: "independent", customMode: "fixed", windowsPerDisplay: 16,
    pictureGoal: "independent", sourceResolution: "1080p",
  }));
  reachNetworkStep();

  fireEvent.click(screen.getByRole("button", { name: /Use an existing 1Gb network/ }));

  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
    network: "1g",
    windowsPerDisplay: 9,
    feedPath: undefined,
    multiviewSelected: false,
  }));
  expect(screen.queryByTestId("videowall-network-recovery-action")).toBeNull();
  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(/up to 9 windows per display.*16 to 9/i);

  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByTestId("videowall-feed-path-multiview-per-panel")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Continue to design" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));

  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeVisible();
  expect(screen.getByTestId("videowall-visual-selection")).toHaveTextContent("9 windows per LCD · 144 positions");
});

it("resets a 16-window fixed custom layout to an NHD-150 preset on 1GbE", () => {
  const { onChange } = renderWizard(requirements({
    application: "lcd-loop", columns: 4, rows: 4, sources: 16,
    layout: "custom", customMode: "fixed", windows: 16,
    pictureGoal: "multiple", sourceResolution: "1080p",
  }));
  reachNetworkStep();

  fireEvent.click(screen.getByRole("button", { name: /Use an existing 1Gb network/ }));

  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
    network: "1g",
    layout: "nine",
    windows: 9,
    feedPath: undefined,
    multiviewSelected: false,
  }));
  expect(screen.queryByTestId("videowall-network-recovery-action")).toBeNull();
  expect(screen.getByTestId("videowall-network-recovery")).toHaveTextContent(/preset windows rather than a fixed custom layout.*16-window layout changed to 9 windows/i);

  fireEvent.click(screen.getByTestId("videowall-wizard-network-next"));

  expect(screen.getByTestId("videowall-feed-path-nhd150")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Continue to design" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Continue to design" }));

  expect(screen.getByTestId("videowall-wizard-step-visual")).toBeVisible();
  expect(screen.getByTestId("videowall-visual-selection")).toHaveTextContent("9 windows");
});
