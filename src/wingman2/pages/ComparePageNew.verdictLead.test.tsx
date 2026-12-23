import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import index from "../../../public/product-intelligence-summary.json";
import ComparePageNew from "./ComparePageNew";
import { compareVerdictTier } from "./ComparePageNew.advanced";

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
}));

describe("compareVerdictTier", () => {
  it("maps engine status without overstating evidence", () => {
    expect(compareVerdictTier("match")).toEqual({
      label: "Strong direction",
      tone: "strong",
    });
    expect(compareVerdictTier("partial")).toEqual({
      label: "Plausible — confirm",
      tone: "confirm",
    });
    expect(compareVerdictTier("checks")).toEqual({
      label: "Plausible — confirm",
      tone: "confirm",
    });
    expect(compareVerdictTier("no-match")).toEqual({
      label: "No equivalent",
      tone: "none",
    });
  });

  it("keeps evidence-pending distinct", () => {
    expect(compareVerdictTier("no-match", { evidencePending: true })).toEqual({
      label: "Evidence pending",
      tone: "pending",
    });
  });
});

describe("compare page minimum verdict surface", () => {
  it("answers with one assessment plus competitor and WyreStorm cards", async () => {
    render(
      <MemoryRouter
        initialEntries={[
          "/wingman/compare?brand=Barco&sku=CLICKSHARE-CX-30&context=Wireless+presentation+system",
        ]}
      >
        <ComparePageNew />
      </MemoryRouter>,
    );

    const cards = await screen.findByLabelText("Compare product cards");
    const status = within(cards).getByRole("list", {
      name: "Comparison result status",
    });

    expect(status.textContent).toMatch(
      /Match|Partial match|Further checks required/i,
    );
    expect(within(cards).getByLabelText("Competitor product card")).not.toBeNull();
    const wyrestormCard = within(cards).getByLabelText("WyreStorm product card");
    const expectedTone = /Further checks required|Partial match/i.test(status.textContent || "")
      ? "confirm"
      : "strong";
    expect(wyrestormCard.getAttribute("data-match-tone")).toBe(expectedTone);

    const technicalDetails = screen
      .getByText("Technical evidence & review")
      .closest("details") as HTMLDetailsElement | null;

    expect(technicalDetails?.open).toBe(false);
  });

  it("surfaces the verify-before-quote responsibility alongside the result actions", async () => {
    render(
      <MemoryRouter
        initialEntries={[
          "/wingman/compare?brand=Barco&sku=CLICKSHARE-CX-30&context=Wireless+presentation+system",
        ]}
      >
        <ComparePageNew />
      </MemoryRouter>,
    );

    await screen.findByLabelText("Compare product cards");
    await screen.findByText("Technical evidence & review");

    const note = document.querySelector("[data-wingman-verify-before-quote]");
    expect(note).not.toBeNull();
    expect(note?.textContent).toContain("best-efforts");
    expect(note?.textContent).toContain("Verify specifications");
    expect(note?.querySelector("a")?.getAttribute("href")).toBe("/wingman/terms");
  });

  it("shows the presentation room-core matrix lead for CYP OR-32USBC-4K22", async () => {
    render(
      <MemoryRouter
        initialEntries={["/wingman/compare?brand=CYP&sku=OR-32USBC-4K22"]}
      >
        <ComparePageNew />
      </MemoryRouter>,
    );

    const cards = await screen.findByLabelText("Compare product cards");
    await waitFor(() => {
      const lead = within(cards).getByLabelText("WyreStorm product card");
      expect(lead.textContent).toContain("MX-0402-MST-V2");
      expect(lead.getAttribute("data-match-tone")).toBe("confirm");
    });
    expect(within(cards).queryByLabelText("No WyreStorm product match")).toBeNull();
  });

  it("answers honestly on the no-match path and exposes evidence as the next step", async () => {
    render(
      <MemoryRouter
        initialEntries={[
          "/wingman/compare?brand=Blustream&sku=ZZZ-NOT-A-REAL-SKU-999",
        ]}
      >
        <ComparePageNew />
      </MemoryRouter>,
    );

    const cards = await screen.findByLabelText("Compare product cards");
    const status = within(cards).getByRole("list", {
      name: "Comparison result status",
    });

    expect(within(status).getByText("No match")).not.toBeNull();
    expect(within(cards).getByLabelText("No WyreStorm product match")).not.toBeNull();

    fireEvent.click(screen.getByText("Technical evidence & review"));

    expect(await screen.findByText("Live lookup required")).not.toBeNull();
    expect(screen.getByRole("button", { name: /run live lookup/i })).not.toBeNull();
  });
});
