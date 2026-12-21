import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import index from "../../../public/product-intelligence-summary.json";
import type {
  CompetitorDecisionApprovedResponse,
  CompetitorDecisionQueueResponse,
} from "../api/wingmanApi";
import {
  saveCompetitorMatchDecision,
  type CompetitorMatchDecision,
} from "../lib/competitorMatchDecisionLedger";
import ComparePageNew from "./ComparePageNew";

const {
  getWingmanSession,
  fetchCompetitorDecisionQueue,
  fetchApprovedCompetitorDecisions,
  overrideCompetitorDecision,
} = vi.hoisted(() => ({
  getWingmanSession: vi.fn(),
  fetchCompetitorDecisionQueue: vi.fn(),
  fetchApprovedCompetitorDecisions: vi.fn(),
  overrideCompetitorDecision: vi.fn(),
}));

vi.mock("../api/wingmanApi", async () => {
  const actual = await vi.importActual<typeof import("../api/wingmanApi")>(
    "../api/wingmanApi",
  );

  return {
    ...actual,
    getWingmanSession,
    fetchCompetitorDecisionQueue,
    fetchApprovedCompetitorDecisions,
    overrideCompetitorDecision,
  };
});

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
}));

function queuePayload(): CompetitorDecisionQueueResponse {
  return {
    ok: true,
    total: 3,
    pending: 2,
    approved: 1,
    queue: [
      {
        id: "barco-CLICKSHARE-CX-30--closest-technical-match",
        competitorManufacturer: "Barco",
        competitorSku: "CLICKSHARE-CX-30",
        decisionType: "closest-technical-match",
        wyrestormSku: "SW-620-TX-W",
        productClass: "WIRELESS_PRESENTATION",
        endpointRole: "switcher",
        transportClass: "hybrid",
        maxResolution: "4K",
        inputCount: null,
        routedOutputCount: 1,
        lead: true,
      },
    ],
  };
}

function approvedLedgerDecision(): CompetitorMatchDecision {
  return {
    id: "barco-CLICKSHARE-CX-30--closest-technical-match",
    competitorManufacturer: "Barco",
    competitorSku: "CLICKSHARE-CX-30",
    fingerprint: {
      productClass: "WIRELESS_PRESENTATION",
      endpointRole: "switcher",
      transportClass: "hybrid",
      dependencies: [],
      notes: [],
    },
    wyrestormSku: "SW-620-TX-W",
    decisionType: "closest-technical-match",
    reviewStatus: "approved",
    reviewer: "Server Reviewer",
    reviewedAt: "2026-08-16T12:00:00.000Z",
    matchedPoints: [],
    importantDifferences: [],
    dependencies: [],
    quoteBlockers: [],
    evidence: [],
    createdAt: "2026-08-16T00:00:00.000Z",
    updatedAt: "2026-08-16T12:00:00.000Z",
  };
}

beforeEach(() => {
  window.localStorage.clear();
  overrideCompetitorDecision.mockReset();
});

describe("Compare governed decisions after minimum-card simplification", () => {
  it("does not render the decision-review queue on the sales Compare page", async () => {
    getWingmanSession.mockResolvedValue({
      ok: true,
      session: {
        workspaceRole: "admin",
        permissions: { canManageWorkspace: true },
      },
    });
    fetchCompetitorDecisionQueue.mockResolvedValue(queuePayload());
    fetchApprovedCompetitorDecisions.mockResolvedValue({
      ok: true,
      total: 3,
      approved: 0,
      decisions: [],
    } satisfies CompetitorDecisionApprovedResponse);

    render(
      <MemoryRouter initialEntries={["/wingman/compare"]}>
        <ComparePageNew />
      </MemoryRouter>,
    );

    await screen.findByRole("heading", {
      name: "Compare competitor products",
    });

    expect(
      screen.queryByLabelText("Competitor decision review queue"),
    ).toBeNull();
  });

  it("still honours an approved governed decision inside technical review", async () => {
    getWingmanSession.mockResolvedValue({
      ok: true,
      session: {
        workspaceRole: "sales",
        permissions: { canManageWorkspace: false },
      },
    });
    fetchCompetitorDecisionQueue.mockResolvedValue(queuePayload());
    fetchApprovedCompetitorDecisions.mockResolvedValue({
      ok: true,
      total: 3,
      approved: 1,
      decisions: [approvedLedgerDecision()],
    } satisfies CompetitorDecisionApprovedResponse);

    render(
      <MemoryRouter
        initialEntries={[
          "/wingman/compare?brand=Barco&sku=CLICKSHARE-CX-30",
        ]}
      >
        <ComparePageNew />
      </MemoryRouter>,
    );

    await screen.findByLabelText("Compare product cards");
    fireEvent.click(screen.getByText("Technical evidence & review"));

    await waitFor(() => {
      const body = document.body.textContent ?? "";
      expect(body).toContain("Current decision:");
      expect(body).toContain("SW-620-TX-W");
      expect(body).toContain("Server Reviewer");
    });
    expect(screen.queryByRole("region", { name: "Operator override" })).toBeNull();
  });

  it("does not offer server override controls for a local-only approved decision", async () => {
    getWingmanSession.mockResolvedValue({
      ok: true,
      session: {
        workspaceRole: "admin",
        permissions: { canManageWorkspace: true },
      },
    });
    fetchCompetitorDecisionQueue.mockResolvedValue(queuePayload());
    fetchApprovedCompetitorDecisions.mockResolvedValue({
      ok: true,
      total: 3,
      approved: 0,
      decisions: [],
    } satisfies CompetitorDecisionApprovedResponse);
    saveCompetitorMatchDecision(window.localStorage, approvedLedgerDecision());

    render(
      <MemoryRouter
        initialEntries={[
          "/wingman/compare?brand=Barco&sku=CLICKSHARE-CX-30",
        ]}
      >
        <ComparePageNew />
      </MemoryRouter>,
    );

    await screen.findByLabelText("Compare product cards");
    fireEvent.click(screen.getByText("Technical evidence & review"));
    await waitFor(() => {
      expect(document.body.textContent ?? "").toContain("Current decision:");
    });
    expect(screen.queryByRole("region", { name: "Operator override" })).toBeNull();
  });

  it("lets a workspace admin amend and clear an approved override from technical review", async () => {
    getWingmanSession.mockResolvedValue({
      ok: true,
      session: {
        workspaceRole: "admin",
        permissions: { canManageWorkspace: true },
      },
    });
    fetchCompetitorDecisionQueue.mockResolvedValue(queuePayload());
    const decision = approvedLedgerDecision();
    decision.reviewedOverride = {
      decisionType: "closest-technical-match",
      wyrestormSku: "SW-620-TX-W",
      reason: "Original reviewed rationale",
    };
    fetchApprovedCompetitorDecisions.mockResolvedValue({
      ok: true,
      total: 3,
      approved: 1,
      decisions: [decision],
    } satisfies CompetitorDecisionApprovedResponse);
    overrideCompetitorDecision.mockResolvedValue({ ok: true });

    render(
      <MemoryRouter
        initialEntries={[
          "/wingman/compare?brand=Barco&sku=CLICKSHARE-CX-30",
        ]}
      >
        <ComparePageNew />
      </MemoryRouter>,
    );

    await screen.findByLabelText("Compare product cards");
    fireEvent.click(screen.getByText("Technical evidence & review"));
    await screen.findByRole("region", {
      name: "Operator override",
    });

    fireEvent.change(screen.getByLabelText("Manufacturer or datasheet source"), {
      target: { value: "https://example.com/evidence" },
    });
    fireEvent.change(screen.getByLabelText("Override decision type"), {
      target: { value: "architecture-alternative" },
    });
    fireEvent.change(screen.getByLabelText("Override WyreStorm SKU"), {
      target: { value: "sw-620-rx-w" },
    });
    fireEvent.change(screen.getByLabelText("Override reason"), {
      target: { value: "Updated reviewed rationale" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save override" }));

    await waitFor(() => {
      expect(overrideCompetitorDecision).toHaveBeenCalledWith({
        competitorManufacturer: "Barco",
        competitorSku: "CLICKSHARE-CX-30",
        reviewer: "Server Reviewer",
        evidenceUrl: "https://example.com/evidence",
        reviewedOverride: {
          decisionType: "architecture-alternative",
          wyrestormSku: "SW-620-RX-W",
          reason: "Updated reviewed rationale",
        },
      });
    });

    overrideCompetitorDecision.mockClear();
    fireEvent.click(
      within(screen.getByRole("region", { name: "Operator override" })).getByRole("button", { name: "Clear override" }),
    );

    await waitFor(() => {
      expect(overrideCompetitorDecision).toHaveBeenCalledWith({
        competitorManufacturer: "Barco",
        competitorSku: "CLICKSHARE-CX-30",
        reviewer: "Server Reviewer",
        evidenceUrl: "https://example.com/evidence",
        clearReviewedOverride: true,
      });
    });
  });
});
