import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompetitorDecisionQueueResponse } from "../../api/wingmanApi";
import { CompetitorDecisionReviewQueue } from "./CompetitorDecisionReviewQueue";

const { fetchCompetitorDecisionQueue, approveCompetitorDecision } = vi.hoisted(() => ({
  fetchCompetitorDecisionQueue: vi.fn(),
  approveCompetitorDecision: vi.fn(),
}));

vi.mock("../../api/wingmanApi", () => ({
  fetchCompetitorDecisionQueue: (...args: unknown[]) => fetchCompetitorDecisionQueue(...args),
  approveCompetitorDecision: (...args: unknown[]) => approveCompetitorDecision(...args),
}));

function queueResponse(): CompetitorDecisionQueueResponse {
  return {
    ok: true,
    total: 4,
    pending: 2,
    approved: 2,
    queue: [
      {
        id: "maker-SKU-1--closest-technical-match",
        competitorManufacturer: "Maker",
        competitorSku: "SKU-1",
        decisionType: "closest-technical-match",
        wyrestormSku: "MX-0808-SCL",
        productClass: "MATRIX",
        endpointRole: "matrix",
        transportClass: "hdmi",
        maxResolution: "4K60",
        inputCount: 8,
        routedOutputCount: 8,
        reviewedOverride: null,
        lead: true,
      },
      {
        id: "maker-SKU-2--review-required",
        competitorManufacturer: "Maker",
        competitorSku: "SKU-2",
        decisionType: "review-required",
        wyrestormSku: null,
        productClass: "CONTROL",
        endpointRole: "controller",
        transportClass: "unknown",
        maxResolution: null,
        inputCount: null,
        routedOutputCount: null,
        reviewedOverride: null,
        lead: false,
      },
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchCompetitorDecisionQueue.mockResolvedValue(queueResponse());
  approveCompetitorDecision.mockResolvedValue({ ok: true });
});

describe("CompetitorDecisionReviewQueue", () => {
  it("lists real pending ledger rows and approves a decision through the server API", async () => {
    render(<CompetitorDecisionReviewQueue reviewerDefault="admin@example.com" />);

    const queue = await screen.findByLabelText("Competitor decision review queue");
    expect(within(queue).getByText(/2 pending · 2 approved/)).toBeInTheDocument();
    const row = within(queue).getByRole("article", { name: "Maker SKU-1" });
    expect(within(row).getByText(/Engine decision: Closest technical match/)).toBeInTheDocument();

    fireEvent.change(within(row).getByLabelText("Manufacturer or datasheet source"), {
      target: { value: "https://maker.example/sku-1" },
    });
    fireEvent.click(within(row).getByRole("button", { name: "Approve decision" }));

    await waitFor(() => {
      expect(approveCompetitorDecision).toHaveBeenCalledWith({
        competitorManufacturer: "Maker",
        competitorSku: "SKU-1",
        reviewer: "admin@example.com",
        evidenceUrl: "https://maker.example/sku-1",
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole("article", { name: "Maker SKU-1" })).toBeNull();
    });
    expect(within(queue).getByText(/1 pending · 3 approved/)).toBeInTheDocument();
    expect(within(queue).getByRole("status").textContent).toContain(
      "Approved Maker SKU-1: Approved closest technical match - MX-0808-SCL.",
    );
  });

  it("lets an admin choose an explicit reviewed target for a pending row", async () => {
    render(<CompetitorDecisionReviewQueue reviewerDefault="admin@example.com" />);

    const queue = await screen.findByLabelText("Competitor decision review queue");
    const row = within(queue).getByRole("article", { name: "Maker SKU-1" });
    const decisionSelect = within(row).getByLabelText("Reviewed decision type");
    expect(within(decisionSelect).queryByRole("option", { name: "Confirmed equivalent" })).toBeNull();

    fireEvent.change(within(row).getByLabelText("Manufacturer or datasheet source"), {
      target: { value: "https://maker.example/sku-1" },
    });
    fireEvent.change(decisionSelect, { target: { value: "architecture-alternative" } });
    fireEvent.change(within(row).getByLabelText("Reviewed WyreStorm SKU"), {
      target: { value: "mx-0808-h2a-mk2" },
    });
    fireEvent.change(within(row).getByLabelText("Reviewed decision reason"), {
      target: { value: "Reviewed architecture path." },
    });
    fireEvent.click(within(row).getByRole("button", { name: "Approve reviewed decision" }));

    await waitFor(() => {
      expect(approveCompetitorDecision).toHaveBeenCalledWith({
        competitorManufacturer: "Maker",
        competitorSku: "SKU-1",
        reviewer: "admin@example.com",
        evidenceUrl: "https://maker.example/sku-1",
        reviewedOverride: {
          decisionType: "architecture-alternative",
          wyrestormSku: "MX-0808-H2A-MK2",
          reason: "Reviewed architecture path.",
        },
      });
    });
  });

  it("requires a supported reviewed decision before approving a review-required row", async () => {
    render(<CompetitorDecisionReviewQueue reviewerDefault="admin@example.com" />);

    const queue = await screen.findByLabelText("Competitor decision review queue");
    const row = within(queue).getByRole("article", { name: "Maker SKU-2" });
    expect(
      within(row).getByText(/A review-required decision cannot be approved as-is/),
    ).toBeInTheDocument();
    const decisionSelect = within(row).getByLabelText("Reviewed decision type");
    expect(within(decisionSelect).queryByRole("option", { name: "Confirmed equivalent" })).toBeNull();
    expect(within(decisionSelect).queryByRole("option", { name: "Approve decision as recorded" })).toBeNull();

    fireEvent.change(within(row).getByLabelText("Manufacturer or datasheet source"), {
      target: { value: "https://maker.example/sku-2" },
    });
    fireEvent.click(within(row).getByRole("button", { name: "Approve reviewed decision" }));
    expect(
      await within(row).findByText("Select a supported reviewed decision type before approving."),
    ).toBeInTheDocument();
    expect(approveCompetitorDecision).not.toHaveBeenCalled();

    fireEvent.change(decisionSelect, { target: { value: "architecture-alternative" } });
    fireEvent.change(within(row).getByLabelText("Reviewed WyreStorm SKU"), {
      target: { value: "mx-0808-h2a-mk2" },
    });
    fireEvent.change(within(row).getByLabelText("Reviewed decision reason"), {
      target: { value: "Reviewed architecture alternative." },
    });
    fireEvent.click(within(row).getByRole("button", { name: "Approve reviewed decision" }));

    await waitFor(() => {
      expect(approveCompetitorDecision).toHaveBeenCalledWith({
        competitorManufacturer: "Maker",
        competitorSku: "SKU-2",
        reviewer: "admin@example.com",
        evidenceUrl: "https://maker.example/sku-2",
        reviewedOverride: {
          decisionType: "architecture-alternative",
          wyrestormSku: "MX-0808-H2A-MK2",
          reason: "Reviewed architecture alternative.",
        },
      });
    });
  });

  it("shows a server queue error, including admin permission denial", async () => {
    fetchCompetitorDecisionQueue.mockResolvedValue({
      ok: false,
      error: "Competitor decision review queue is restricted to workspace admins.",
    });

    render(<CompetitorDecisionReviewQueue />);

    expect(
      await screen.findByText(
        "Competitor decision review queue is restricted to workspace admins.",
      ),
    ).toBeInTheDocument();
  });
});
