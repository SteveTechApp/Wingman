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
    roomType: "Distributed AV / AV-over-IP",
    application: "Distributed AV",
    outcome: "Route sources across a NetworkHD system.",
    sourceCount: "2",
    displayCount: "2 displays",
  },
  capturedPercent: 100,
  quoteSafetyStatus: "quote-ready",
  missingInformation: [],
};
const projectId = "solution-checks-project";
const networkHd500Brief = {
  savedAt,
  roomModel: {
    roomType: "Distributed AV / AV-over-IP",
    application: "Distributed AV",
    outcome: "NetworkHD 500 1GbE AV over IP for 4 sources and 6 displays.",
    sourceCount: "4",
    displayCount: "6 displays",
    displayBehaviour: "Different content by display or zone",
    network: "Dedicated managed AV network",
    avoipProfile: "4K60 visually lossless over 1GbE",
    avoipSeriesHint: "NetworkHD 500",
  },
  capturedPercent: 100,
  quoteSafetyStatus: "quote-ready",
  missingInformation: [],
};

function seedProject(skus: string[], projectBrief: Record<string, unknown> = brief as unknown as Record<string, unknown>) {
  upsertStoredProject({
    id: projectId,
    name: "Solution checks project",
    owner: "Steve",
    stage: "Recommendations",
    status: "recommended",
    updated: "Just now",
    resumeTo: "/wingman/recommendations",
    createdAt: savedAt,
    updatedAt: savedAt,
    discoveryBrief: projectBrief as never,
    productSelections: skus.map((sku) => ({
      sku,
      title: sku,
      quantity: 1,
      addedAt: savedAt,
    })) as never,
  });
  setActiveProjectId(projectId);
  window.localStorage.setItem(DISCOVERY_BRIEF_KEY, JSON.stringify(projectBrief));
  window.localStorage.setItem(
    DISCOVERY_SNAPSHOT_KEY,
    JSON.stringify({
      projectId,
      activeStepIndex: 0,
      state: { answers: {}, appliedDefaults: {}, notes: {}, confirmed: {}, confidence: {} },
      brief: projectBrief,
      savedAt: String(projectBrief.savedAt ?? savedAt),
    }),
  );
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

async function renderValidate() {
  seedProject(["NHD-120-TX", "NHD-500-TX-V2"]);
  render(
    <MemoryRouter>
      <RecommendationsPage />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("tab", { name: /Validate/ }));
  await screen.findByRole("heading", { name: "Missing accessories and checks" }, { timeout: 8000 });
  return Array.from(document.querySelectorAll<HTMLElement>(".wm-missing-accessory"));
}

function companionRow(accessories: HTMLElement[], sku: string) {
  const row = accessories.find((item) => item.textContent?.includes(sku) && !item.textContent.includes("Compatibility check"));
  expect(row).toBeTruthy();
  return row!;
}

describe("recommendations compatibility checks UI", () => {
  it("shows compatibility checks without an Add button and keeps Add for real companions", async () => {
    const accessories = await renderValidate();
    const compatibilityCheck = accessories.find((item) => item.textContent?.includes("Compatibility check"));
    expect(compatibilityCheck).toBeTruthy();
    expect(compatibilityCheck?.textContent).toContain("NHD-120-TX");
    expect(within(compatibilityCheck!).queryByRole("button", { name: /Add/ })).toBeNull();

    const companion = companionRow(accessories, "NHD-500-RX-V2");
    expect(within(companion).getByRole("button", { name: /Add/ })).toBeTruthy();
  });

  it("adds a real companion from the missing accessories list", async () => {
    const accessories = await renderValidate();
    const companion = companionRow(accessories, "NHD-500-RX-V2");
    fireEvent.click(within(companion).getByRole("button", { name: /Add/ }));
    expect(await screen.findByText("Added NHD-500-RX-V2 to the project.")).toBeTruthy();
    const snapshot = readProjectStore();
    const project = snapshot.projects.find((candidate) => candidate.id === snapshot.activeProjectId);
    expect(project?.productSelections?.some((selection) => selection.sku === "NHD-500-RX-V2")).toBe(true);
  });

  it("keeps compatibility checks without Add in the complete-system list", async () => {
    await renderValidate();
    const bundleSection = screen.getByRole("heading", { name: /Missing accessories, companions & checks/ }).closest("section");
    expect(bundleSection).toBeTruthy();
    const bundleItems = Array.from(bundleSection!.querySelectorAll("li"));
    const bundleCheck = bundleItems.find((item) => item.textContent?.includes("Compatibility check"));
    expect(bundleCheck).toBeTruthy();
    expect(within(bundleCheck!).queryByRole("button", { name: /Add/ })).toBeNull();
    expect(bundleItems.some((item) => within(item).queryByRole("button", { name: /Add/ }))).toBe(true);
  });
});

describe("recommendations lead explanation", () => {
  it("names the room answers, documented combination and next trade-off on NetworkHD 500 roles", async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem(DISCOVERY_BRIEF_KEY, JSON.stringify(networkHd500Brief));
    window.localStorage.setItem(
      DISCOVERY_SNAPSHOT_KEY,
      JSON.stringify({
        activeStepIndex: 0,
        state: { answers: {}, appliedDefaults: {}, notes: {}, confirmed: {}, confidence: {} },
        brief: networkHd500Brief,
        savedAt,
      }),
    );

    render(
      <MemoryRouter>
        <RecommendationsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: /Build/ }));

    const encoder = await screen.findByTestId("recommendation-why-lead-avoip-encoder", {}, { timeout: 8000 });
    expect(encoder.textContent).toContain("Why this lead");
    expect(encoder.textContent).toContain("Room answers (NetworkHD 500 1GbE AV over IP for 4 sources and 6 displays.");
    expect(encoder.textContent).toContain("NetworkHD 500 4K60 AV-over-IP over 1GbE");
    expect(encoder.textContent).not.toContain("The brief describes distributed or AV-over-IP routing.");
    expect(encoder.textContent).toMatch(/Trade-off with NHD-500-[A-Z0-9-]+/);
    expect(encoder.textContent).not.toContain("NetworkHD 100 product");

    const decoder = screen.getByTestId("recommendation-why-lead-avoip-decoder");
    expect(decoder.textContent).toContain("Why this lead");
    expect(decoder.textContent).toContain("NetworkHD 500 4K60 AV-over-IP over 1GbE");
    expect(decoder.textContent).toMatch(/Trade-off with NHD-500-[A-Z0-9-]+/);
    expect(decoder.textContent).not.toContain("NetworkHD 100 product");
  });

  it("falls back honestly when no documented combination raised the lead", async () => {
    seedProject([]);
    render(
      <MemoryRouter>
        <RecommendationsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: /Build/ }));

    const encoder = await screen.findByTestId("recommendation-why-lead-avoip-encoder", {}, { timeout: 8000 });
    expect(encoder.textContent).toContain("Room answers (Route sources across a NetworkHD system.");
    expect(encoder.textContent).toContain("match this product’s evidence best.");
    expect(encoder.textContent).not.toContain("documented combination");
  });

  it("uses the honest fallback wording when no room answer matches the combination terms", async () => {
    const combinationFromHiddenAnswer = {
      ...brief,
      discoveryAnswers: { network: "NetworkHD 500" },
    };
    seedProject([], combinationFromHiddenAnswer);
    render(
      <MemoryRouter>
        <RecommendationsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: /Build/ }));

    const encoder = await screen.findByTestId("recommendation-why-lead-avoip-encoder", {}, { timeout: 8000 });
    expect(encoder.textContent).toContain("Room answers (Route sources across a NetworkHD system.; 2 sources)");
    expect(encoder.textContent).toContain("match this product’s evidence best.");
    expect(encoder.textContent).toContain("Product evidence: 1 in / 1 out.");
    expect(encoder.textContent).not.toContain("documented combination");
    expect(encoder.textContent).not.toContain("matched these requirement terms");
    expect(encoder.textContent).not.toContain("set the requirement");
  });

  it("hides the lead callout when a different product fills the role", async () => {
    seedProject([], networkHd500Brief);
    render(
      <MemoryRouter>
        <RecommendationsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: /Build/ }));

    const encoderWhy = await screen.findByTestId("recommendation-why-lead-avoip-encoder", {}, { timeout: 8000 });
    expect(encoderWhy.textContent).toContain("Why this lead");
    expect(screen.getByTestId("recommendation-why-lead-avoip-decoder")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Show alternatives" }));
    const encoderCard = encoderWhy.closest("article.wm-rec-slot") as HTMLElement;
    expect(encoderCard).toBeTruthy();
    const alternative = Array.from(encoderCard.querySelectorAll<HTMLElement>(".wm-rec-alternative"))
      .find((row) => row.querySelector("button")?.textContent?.trim() === "Use this instead" && row.querySelector("strong")?.textContent !== "NHD-500-TX-V2");
    expect(alternative).toBeTruthy();
    const alternativeSku = alternative!.querySelector("strong")?.textContent ?? "";
    expect(alternativeSku).not.toBe("");
    fireEvent.click(within(alternative!).getByRole("button", { name: "Use this instead" }));

    await waitFor(() => expect(screen.queryByTestId("recommendation-why-lead-avoip-encoder")).toBeNull());
    expect(encoderCard.textContent).toContain("Selected for this role");
    expect(encoderCard.textContent).toContain(alternativeSku);
    expect(screen.getByTestId("recommendation-why-lead-avoip-decoder")).toBeTruthy();
  });
});
