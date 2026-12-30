import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const summaryProducts = vi.hoisted(() => [
  {
    sku: "SW-510-TX",
    name: "Synergy 3-input presentation switcher",
    family: "Synergy",
    category: "Presentation switcher",
    description: "Presentation switcher for local meeting-room sources.",
  },
  {
    sku: "NHD-300-TX",
    name: "NetworkHD 300 encoder",
    family: "NetworkHD 300",
    category: "AV over IP encoder",
    description: "Retired streaming encoder.",
  },
  {
    sku: "SW-220-TX-W",
    name: "Synergy 2-input switcher",
    family: "Synergy",
    category: "Presentation switcher",
    description: "Retired compact presentation switcher.",
  },
  {
    sku: "APO-DG2-PRO",
    name: "Apollo dongle",
    family: "Apollo",
    category: "Wireless presentation dongle",
    description: "Do-not-spec wireless dongle.",
  },
]);

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue({ products: summaryProducts }),
}));

vi.mock("../features/projects", () => ({
  useProjectStore: () => ({ activeProject: null, projects: [] }),
  saveProposalVisualAsset: vi.fn(),
}));

vi.mock("../components/visualStudioCanvasEntry", () => ({
  default: () => null,
}));

import ProposalVisualsPage from "./ProposalVisualsPage";

function renderRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ProposalVisualsPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("ProposalVisualsPage direct product route lifecycle gate", () => {
  it.each(["NHD-300-TX", "SW-220-TX-W", "APO-DG2-PRO"])(
    "does not open a retired or do-not-spec SKU %s from the product summary",
    async (sku) => {
      renderRoute(`/wingman/proposal-visuals?seedSku=${sku}&visual-step=brief`);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        `${sku} is retired or blocked and cannot open a product visual.`,
      );
      expect(screen.queryByRole("button", { name: /^Generate visual:/ })).toBeNull();
    },
  );

  it("still opens an active SKU from the same summary", async () => {
    renderRoute("/wingman/proposal-visuals?seedSku=SW-510-TX&visual-step=brief");

    expect(
      await screen.findByRole("button", { name: "Generate visual: technical schematic" }),
    ).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
