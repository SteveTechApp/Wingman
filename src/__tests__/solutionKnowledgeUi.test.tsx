import { render, screen, within } from "@testing-library/react";
import { Cable } from "lucide-react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WingmanGuruDrawer } from "../wingman2/components/WingmanGuruDrawer";
import { answerCombinationQuestion, combinationGuidanceLines } from "../wingman2/lib/guruSolutionGuidance";
import { guidanceForSku, guidanceForSystem } from "../wingman2/lib/wyrestormSolutionKnowledge";
import { PresentationSystemResult } from "../wingman2/pages/productFinder/PresentationSystemResult";
import { ProductFinderMatchList } from "../wingman2/pages/productFinder/ProductFinderMatchList";
import { recommendPresentationSystem } from "../wingman2/pages/productFinder/productFinderPresentation";
import type { RankedFinderProduct } from "../wingman2/pages/productFinder/productFinderRanking";

vi.mock("../wingman2/lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue({ products: [] }),
  loadProductIntelligenceDetail: vi.fn().mockResolvedValue(null),
}));

vi.mock("../wingman2/data/productMedia", () => ({
  loadProductMediaIndex: vi.fn().mockResolvedValue({}),
  getProductMediaBySku: vi.fn().mockReturnValue(undefined),
  getProductDisplayImage: vi.fn().mockReturnValue(undefined),
}));

const originalScrollTo = window.HTMLElement.prototype.scrollTo;

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  Object.defineProperty(window.HTMLElement.prototype, "scrollTo", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  if (originalScrollTo) {
    Object.defineProperty(window.HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: originalScrollTo,
    });
  } else {
    delete (window.HTMLElement.prototype as unknown as { scrollTo?: unknown }).scrollTo;
  }
});

const answers = {
  "presentation-connection": "presentation-mixed",
  "presentation-meeting": "meeting-wireless",
  "presentation-sharing": "presentation-one-at-time",
  "presentation-wired-sources": "6",
  "presentation-usbc-sources": "1",
  "presentation-wired-video": "4k30",
  "presentation-display-link": "remote-hdbaset",
};
const eligibleSkus = new Set(["SW-660-TX-W", "EXP-SW-0401-H2", "EX3-100-EARC"]);

describe("solution knowledge UI", () => {
  it("renders Product Finder presentation combination guidance and checks", () => {
    const system = recommendPresentationSystem(eligibleSkus, answers);
    expect(system).toBeTruthy();
    const guidance = guidanceForSystem(
      [system!.sku, ...system!.companions.map((companion) => companion.sku)],
      { requirementText: "wireless presentation and conferencing with HDMI sources and a remote display" },
    );
    expect(guidance).toBeTruthy();

    render(
      <MemoryRouter>
        <PresentationSystemResult system={system!} guidance={guidance} />
      </MemoryRouter>,
    );

    const result = screen.getByTestId("product-finder-system");
    expect(within(result).getByRole("heading", { name: "Recommended product combination" })).toBeTruthy();
    expect(within(result).getByRole("link", { name: "SW-660-TX-W" })).toBeTruthy();
    expect(within(result).getByRole("link", { name: "EXP-SW-0401-H2" })).toBeTruthy();
    expect(within(result).getByRole("heading", { name: "Checks before you quote" })).toBeTruthy();
    expect(within(result).getByText("SW-660-TX-W has 4 HDMI + 2 USB-C inputs, 2 HDMI outputs, MST, multiview and USB 3.0.")).toBeTruthy();
  });

  it("formats sensible Guru combination guidance for a product and a requirement", () => {
    const products = [{ sku: "SW-640L-TX-W", title: "SW-640L-TX-W" }];
    const skuLines = combinationGuidanceLines("SW-640L-TX-W", products, "wireless BYOD presentation");
    expect(skuLines.join("\n")).toContain("Combines with:");
    expect(skuLines.join("\n")).toContain("APO-DG2");
    expect(skuLines.join("\n")).toContain("Checks:");

    const answer = answerCombinationQuestion("What combines with SW-640L-TX-W for wireless presentation?", products);
    expect(answer).toContain("Documented WyreStorm combination guidance:");
    expect(answer).toContain("SW-640L-TX-W");
    expect(answer).toContain("Build with:");
    expect(answer).toContain("Required:");
    expect(answer).toContain("Checks:");
    expect(answer).not.toContain("APO-DG2-PRO");
    expect(answerCombinationQuestion("What is the weather in London?", products)).toBe("");
  });

  it("renders combination guidance with visible check bullets in the Guru drawer", async () => {
    render(
      <MemoryRouter>
        <WingmanGuruDrawer open onClose={() => {}} seedPrompt="What combines with SW-640L-TX-W for wireless presentation?" />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Documented WyreStorm combination guidance" }, { timeout: 3000 })).toBeTruthy();
    expect((await screen.findAllByRole("heading", { name: "Build with" })).length).toBeGreaterThan(0);
    expect((await screen.findAllByRole("heading", { name: "Checks" })).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/Required: SW-640L-TX-W/)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/Optional: APO-DG2/)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/SW-640L-TX-W has 2 HDMI \+ 2 USB-C inputs/i)).toBeTruthy();
    expect(screen.queryByText("Ask for technical detail if you need the full engineering checks.")).toBeNull();
  });

  it("renders Product Finder lead combination guidance and the registry ranking reason", () => {
    const solution = guidanceForSku("SW-640L-TX-W", { requirementText: "wireless BYOD presentation" });
    expect(solution).toBeTruthy();
    const lead = {
      sku: "SW-640L-TX-W",
      canonicalSku: "SW-640L-TX-W",
      product: { sku: "SW-640L-TX-W", name: "SW-640L-TX-W", title: "SW-640L-TX-W" },
      profile: {},
      eligible: true,
      status: "compatible",
      score: 100,
      reasons: [],
      rejectionReasons: [],
      warningReasons: [],
      lifecycleStatus: "active",
      lifecycleLabel: "Active",
      finderScore: 104,
      finderReasons: ["Matches documented combination: Wired and wireless BYOD presentation with SW-640L-TX-W."],
      splitterCapabilities: [],
    } as unknown as RankedFinderProduct;

    render(
      <MemoryRouter>
        <ProductFinderMatchList
          loading={false}
          error={false}
          lead={lead}
          ranked={[lead]}
          system={undefined}
          solution={solution}
          need="present"
          leadSummary=""
          groupRequirements={[]}
          factsBySku={new Map()}
          strictWorkflowRequirements={[]}
          leadIcon={Cable}
        />
      </MemoryRouter>,
    );

    const combination = screen.getByRole("region", { name: "How it combines with other WyreStorm products" });
    expect(within(combination).getByRole("heading", { name: /How it combines: Wired and wireless BYOD presentation with SW-640L-TX-W/ })).toBeTruthy();
    expect(within(combination).getByText("Compatibility checks (3)")).toBeTruthy();
    expect(within(combination).getByText(/SW-640L-TX-W has 2 HDMI \+ 2 USB-C inputs and 2 HDMI outputs/)).toBeTruthy();
    expect(within(combination).getByRole("link", { name: "APO-DG2" })).toBeTruthy();
    expect(screen.getByText(/Matches documented combination: Wired and wireless BYOD presentation with SW-640L-TX-W/)).toBeTruthy();
  });
});
