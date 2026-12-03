import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ComparePageNew from "./ComparePageNew";
import { readProjectStore, resetProjectStore, saveCompareRunToProject } from "../data/projectStore";

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue({ products: [] }),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue({ products: [] }),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue({ products: [] }),
}));

function CompareLocation() {
  return <output data-testid="compare-location">{useLocation().search}</output>;
}

describe("saved comparison handoff", () => {
  beforeEach(() => {
    localStorage.clear();
    resetProjectStore();
    saveCompareRunToProject({ competitorBrand: "Barco", competitorSku: "CX-30", wyrestormSku: "APO-VX20-UC-V2", mode: "saved-history", confidence: "Strong direction", matchType: "GOOD MATCH", matchScore: 90 });
  });

  it("sends saved-history management to the owning project", async () => {
    const projectId = readProjectStore().activeProjectId;
    render(<MemoryRouter initialEntries={["/wingman/compare?brand=Barco&sku=CX-30"]}><ComparePageNew /></MemoryRouter>);
    const link = await screen.findByRole("link", { name: "Review saved history in Project" });
    expect(link.getAttribute("href")).toContain(`/wingman/projects/${projectId}?view=history`);
    expect(screen.queryByLabelText("Saved comparison history")).toBeNull();
  });

  it("starts fresh from a restored snapshot and keeps the project's history", async () => {
    const store = readProjectStore();
    const projectId = store.activeProjectId;
    const savedRuns = store.projects.find((project) => project.id === projectId)?.compareRuns;
    const snapshotId = savedRuns?.[0]?.id;
    render(
      <MemoryRouter initialEntries={[`/wingman/compare?projectId=${projectId}&brand=Barco&sku=CX-30&context=USB&snapshotId=${snapshotId}&entry=history`]}>
        <ComparePageNew />
        <CompareLocation />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("region", { name: "Saved comparison snapshot" })).toBeTruthy();
    expect(screen.getByText(/Restored snapshot v1/)).toBeTruthy();
    const getSearchParams = () => new URLSearchParams(screen.getByTestId("compare-location").textContent ?? "");
    expect(getSearchParams().has("wyrestormSku")).toBe(true);

    const actions = screen.getByRole("region", { name: "Compare result actions" });
    fireEvent.click(within(actions).getByRole("button", { name: "New Compare" }));

    const searchParams = getSearchParams();
    expect(searchParams.get("projectId")).toBe(projectId);
    expect(searchParams.get("entry")).toBe("history");
    for (const key of ["brand", "sku", "context", "snapshotId", "wyrestormSku"]) {
      expect(searchParams.has(key)).toBe(false);
    }
    expect(screen.queryByRole("region", { name: "Saved comparison snapshot" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Must-have capability")).toHaveValue("");
    const currentStore = readProjectStore();
    expect(currentStore.activeProjectId).toBe(projectId);
    expect(currentStore.projects.find((project) => project.id === projectId)?.compareRuns).toEqual(savedRuns);
  });
});
