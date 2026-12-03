import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

const { runCompetitorMatchMock } = vi.hoisted(() => ({
  runCompetitorMatchMock: vi.fn(),
}));

vi.mock("../api/wingmanApi", async () => {
  const actual = await vi.importActual<typeof import("../api/wingmanApi")>(
    "../api/wingmanApi",
  );

  return {
    ...actual,
    fetchApprovedCompetitorDecisions: vi
      .fn()
      .mockResolvedValue({ ok: true, decisions: [] }),
    runCompetitorMatch: runCompetitorMatchMock,
  };
});

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue({ products: [] }),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue({ products: [] }),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue({ products: [] }),
}));

import ComparePageNew from "./ComparePageNew";
import { WingmanApiError } from "../api/wingmanApi";

it("withholds a standalone WyreStorm receiver when live research identifies a competitor HDBaseT endpoint", async () => {
  runCompetitorMatchMock.mockReset();
  runCompetitorMatchMock.mockResolvedValue({
    ok: true,
    competitor_lookup_mode: "live",
    competitor_product: {
      manufacturer: "Blustream",
      model: "ZZZ-ENDPOINT-999",
      title: "HDBaseT receiver",
      comparisonDomain: "HDBASET",
      role: "Receiver",
      transport: "HDBaseT",
    },
    best_match: { sku: "RX3-100", name: "HDBaseT receiver", match_type: "CLOSE MATCH", confidence_score: 80 },
  });
  render(
    <MemoryRouter initialEntries={["/wingman/compare?brand=Blustream&sku=ZZZ-ENDPOINT-999"]}>
      <ComparePageNew />
    </MemoryRouter>,
  );

  const cards = await screen.findByLabelText("Compare product cards");
  expect(await within(cards).findByText(/replace both ends of the link/i)).toBeVisible();
  expect(within(cards).getByLabelText("No WyreStorm product match")).toBeVisible();
  expect(screen.queryByText(/RX3-100/)).not.toBeInTheDocument();
});

it("keeps the comparison open and can retry after workspace sign-in", async () => {
  runCompetitorMatchMock.mockReset();
  runCompetitorMatchMock
    .mockRejectedValueOnce(new WingmanApiError("Authentication required.", 401))
    .mockResolvedValueOnce({ ok: false });
  render(
    <MemoryRouter initialEntries={["/wingman/compare?brand=Blustream&sku=ZZZ-AUTH-RETRY-999"]}>
      <ComparePageNew />
    </MemoryRouter>,
  );

  const settings = await screen.findByRole("link", { name: "Open Workspace settings in a new tab" });
  expect(settings).toHaveAttribute("target", "_blank");
  fireEvent.click(screen.getByRole("button", { name: "Retry live research" }));
  await waitFor(() => expect(runCompetitorMatchMock).toHaveBeenCalledTimes(2));
  expect(runCompetitorMatchMock.mock.calls[1]).toEqual(runCompetitorMatchMock.mock.calls[0]);
  expect(await screen.findByText("Live research did not return a usable competitor profile.")).toBeVisible();
});

it("keeps an honest no-match after automatic live research finds no safe WyreStorm candidate", async () => {
  runCompetitorMatchMock.mockResolvedValue({
    ok: true,
    competitor_lookup_mode: "live",
    competitor_product: {
      manufacturer: "Blustream",
      model: "ZZZ-NOT-A-REAL-SKU-999",
      title: "Unknown researched product",
      summary: "A product page was found but no safe WyreStorm coverage was established.",
      resolvedUrl: "https://www.blustream.co.uk/example",
    },
    best_match: null,
    alternatives: [],
    resolved_competitor_url: "https://www.blustream.co.uk/example",
  });

  render(
    <MemoryRouter
      initialEntries={[
        "/wingman/compare?brand=Blustream&sku=ZZZ-NOT-A-REAL-SKU-999&source=document-ingest-batch",
      ]}
    >
      <ComparePageNew />
    </MemoryRouter>,
  );

  await waitFor(() => {
    expect(runCompetitorMatchMock).toHaveBeenCalled();
  });

  expect(
    await screen.findByText("Live research found no safe WyreStorm direction"),
  ).not.toBeNull();

  const cards = await screen.findByLabelText("Compare product cards");
  expect(within(cards).getByLabelText("No WyreStorm product match")).not.toBeNull();
  expect(cards.textContent).toMatch(/No suitable WyreStorm match/i);

  fireEvent.click(screen.getByText("Technical evidence & review"));

  expect(
    await screen.findByText("Live researched - review required"),
  ).not.toBeNull();
  expect(screen.getByText("Primary search criteria")).not.toBeNull();
  expect(screen.getByText("SKU / model: ZZZ-NOT-A-REAL-SKU-999")).not.toBeNull();
  expect(screen.getByText("Add evidence for this product")).not.toBeNull();
  expect(screen.getByRole("button", { name: /run live lookup/i })).not.toBeNull();
  expect(screen.getByText(/upload pdf/i)).not.toBeNull();
  expect(screen.getByText(/attach screenshot/i)).not.toBeNull();
});
