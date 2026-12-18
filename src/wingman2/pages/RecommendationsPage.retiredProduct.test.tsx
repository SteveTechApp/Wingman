import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import index from "../../../public/product-intelligence-summary.json";
import { readProjectStore, setActiveProjectId, upsertStoredProject } from "../data/projectStore";
import { DISCOVERY_BRIEF_KEY, DISCOVERY_SNAPSHOT_KEY } from "../data/workflowHandoff";
import { RecommendationsPage } from "./RecommendationsPage";

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
}));

const savedAt = "2026-12-15T00:00:00.000Z";
const brief = {
  savedAt,
  roomModel: {
    roomType: "meeting room",
    application: "meeting-room",
    sourceCount: "4",
    displayCount: "2 displays",
    displayBehaviour: "Different content by display or zone",
  },
  capturedPercent: 100,
  quoteSafetyStatus: "quote-ready",
  missingInformation: [],
};
const projectId = "retired-selection-project";

function seedProject(productSelections: Array<Record<string, unknown>>) {
  upsertStoredProject({
    id: projectId,
    name: "Retired selection project",
    owner: "Steve",
    stage: "Recommendations",
    status: "recommended",
    updated: "Just now",
    resumeTo: "/wingman/recommendations",
    createdAt: savedAt,
    updatedAt: savedAt,
    discoveryBrief: brief as never,
    productSelections: productSelections as never,
  });
  setActiveProjectId(projectId);
}

async function openStage(name: RegExp) {
  render(
    <MemoryRouter>
      <RecommendationsPage />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("tab", { name }));
}

async function openBuild() {
  await openStage(/Build/);
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.localStorage.setItem(DISCOVERY_BRIEF_KEY, JSON.stringify(brief));
  window.localStorage.setItem(
    DISCOVERY_SNAPSHOT_KEY,
    JSON.stringify({
      projectId,
      activeStepIndex: 0,
      state: { answers: {}, appliedDefaults: {}, notes: {}, confirmed: {}, confidence: {} },
      brief,
      savedAt,
    }),
  );
});

describe("recommendations retired selected product", () => {
  it("warns and swaps a retired selection to the lifecycle successor", async () => {
    seedProject([
      {
        sku: "MXV-0808-H2A-V2",
        title: "HDBaseT 8x8 Matrix",
        systemRole: "matrix",
        quantity: 3,
        addedAt: savedAt,
      },
    ]);

    await openBuild();

    const warning = await screen.findByTestId("retired-product-warning", undefined, { timeout: 8000 });
    expect(warning.textContent).toContain("Retired selected product: MXV-0808-H2A-V2");
    expect(warning.textContent).toContain("MXV-0808-H2A-MK2");
    expect(warning.textContent).toContain("superseded");

    fireEvent.click(within(warning).getByRole("button", { name: "Swap to MXV-0808-H2A-MK2" }));

    await waitFor(() => {
      const saved = readProjectStore().projects.find((project) => project.id === projectId);
      expect(saved?.productSelections?.map((selection) => selection.sku)).toEqual(["MXV-0808-H2A-MK2"]);
      expect(saved?.productSelections?.[0]?.quantity).toBe(3);
      expect(saved?.productOmissions?.map((entry) => entry.sku)).toContain("MXV-0808-H2A-V2");
    });
    expect(
      await screen.findByText(/MXV-0808-H2A-MK2 replaced MXV-0808-H2A-V2 as Matrix switcher/),
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId("retired-product-warning")).toBeNull());
  });

  it("opens the existing alternatives panel with the successor and recommendation alternatives", async () => {
    // No systemRole recorded: the retired selection is matched to its role by
    // its governed classification so the rep still sees the warning.
    seedProject([{ sku: "MXV-0808-H2A-V2", title: "HDBaseT 8x8 Matrix", quantity: 1, addedAt: savedAt }]);

    await openBuild();

    const summary = await screen.findByText(/Choose a replacement for this role/, undefined, { timeout: 8000 });
    const panel = summary.closest("details");
    expect(panel).not.toBeNull();
    expect(panel?.hasAttribute("open")).toBe(true);
    expect(panel?.textContent).toContain("MXV-0808-H2A-MK2");
    expect(panel?.textContent).toContain("Lifecycle replacement");

    const replacementRow = within(panel as HTMLElement)
      .getAllByRole("button", { name: "Use this instead" })
      .map((button) => button.closest(".wm-rec-alternative") as HTMLElement | null)
      .find((row) => row && !row.textContent?.includes("MXV-0808-H2A-MK2"));
    expect(replacementRow).toBeTruthy();
    const replacementSku = replacementRow?.querySelector("strong")?.textContent ?? "";
    expect(replacementSku).not.toBe("");

    fireEvent.click(within(replacementRow as HTMLElement).getByRole("button", { name: "Use this instead" }));

    await waitFor(() => {
      const saved = readProjectStore().projects.find((project) => project.id === projectId);
      const skus = saved?.productSelections?.map((selection) => selection.sku) ?? [];
      expect(skus).toContain(replacementSku);
      expect(skus).not.toContain("MXV-0808-H2A-V2");
      expect(saved?.productOmissions?.map((entry) => entry.sku)).toContain("MXV-0808-H2A-V2");
    });
    await waitFor(() => expect(screen.queryByTestId("retired-product-warning")).toBeNull());
  });

  it("warns and swaps a retired selection that does not fill any resolved role", async () => {
    seedProject([
      {
        sku: "SYN-TOUCH10",
        title: "Touch Panel",
        systemRole: "control",
        quantity: 2,
        addedAt: savedAt,
      },
    ]);

    await openBuild();

    const notice = await screen.findByTestId("retired-selection-notice", undefined, { timeout: 8000 });
    expect(notice.textContent).toContain("Retired selected product: SYN-TOUCH10");
    expect(notice.textContent).toContain("SYN-TOUCH10-V3");

    fireEvent.click(within(notice).getByRole("button", { name: "Swap to SYN-TOUCH10-V3" }));

    await waitFor(() => {
      const saved = readProjectStore().projects.find((project) => project.id === projectId);
      const skus = saved?.productSelections?.map((selection) => selection.sku) ?? [];
      expect(skus).toContain("SYN-TOUCH10-V3");
      expect(skus).not.toContain("SYN-TOUCH10");
      expect(saved?.productSelections?.[0]?.quantity).toBe(2);
      expect(saved?.productOmissions?.map((entry) => entry.sku)).toContain("SYN-TOUCH10");
    });
    expect(await screen.findByText("SYN-TOUCH10-V3 replaced SYN-TOUCH10.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId("retired-selection-notice")).toBeNull());
  });

  it("shows the retired warning and swap on Validate for a selected role product", async () => {
    seedProject([
      {
        sku: "MXV-0808-H2A-V2",
        title: "HDBaseT 8x8 Matrix",
        systemRole: "matrix",
        quantity: 1,
        addedAt: savedAt,
      },
    ]);

    await openStage(/Validate/);

    const notice = await screen.findByTestId("retired-selection-notice", undefined, { timeout: 8000 });
    expect(notice.textContent).toContain("Retired selected product: MXV-0808-H2A-V2");
    fireEvent.click(within(notice).getByRole("button", { name: "Swap to MXV-0808-H2A-MK2" }));

    await waitFor(() => {
      const saved = readProjectStore().projects.find((project) => project.id === projectId);
      expect(saved?.productSelections?.map((selection) => selection.sku)).toEqual(["MXV-0808-H2A-MK2"]);
      expect(saved?.productOmissions?.map((entry) => entry.sku)).toContain("MXV-0808-H2A-V2");
    });
    await waitFor(() => expect(screen.queryByTestId("retired-selection-notice")).toBeNull());
  });

  it("warns without a direct swap when the retired selection has no lifecycle successor", async () => {
    seedProject([{ sku: "CAM-200-PTZ", title: "PTZ Camera", quantity: 1, addedAt: savedAt }]);

    await openBuild();

    const notice = await screen.findByTestId("retired-selection-notice", undefined, { timeout: 8000 });
    expect(notice.textContent).toContain("Retired selected product: CAM-200-PTZ");
    expect(within(notice).queryByRole("button", { name: /Swap to/ })).toBeNull();
    const summary = within(notice).getByText(/Choose a replacement for this product/);
    const panel = summary.closest("details");
    expect(panel?.hasAttribute("open")).toBe(true);
  });

  it("does not warn when the selected product is current", async () => {
    seedProject([
      {
        sku: "MXV-0808-H2A-MK2",
        title: "HDBaseT 8x8 Matrix",
        systemRole: "matrix",
        quantity: 1,
        addedAt: savedAt,
      },
    ]);

    await openBuild();

    expect(await screen.findByText("Selected for this role", undefined, { timeout: 8000 })).toBeTruthy();
    expect(screen.queryByTestId("retired-product-warning")).toBeNull();
  });
});
