import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DataManagerPage } from "@/wingman2/pages/DataManagerPage";
import { lifecycleToApiStatus, type ProductIntelligenceRecord } from "@/wingman2/data/productIntelligenceRepository";
import { expectResultsWindow, turnResultsPage } from "@/wingman2/lib/testHelpers/resultsPager";

const getWingmanSession = vi.fn();
const getWingmanJson = vi.fn();
const postWingmanJson = vi.fn();
const fetchLiveResearchReviewQueue = vi.fn();
const approveLiveResearchReview = vi.fn();
const rejectLiveResearchReview = vi.fn();
const fetchCompetitorDecisionQueue = vi.fn();
const approveCompetitorDecision = vi.fn();

vi.mock("@/wingman2/api/wingmanApi", () => ({
  getWingmanSession: (...args: unknown[]) => getWingmanSession(...args),
  getWingmanJson: (...args: unknown[]) => getWingmanJson(...args),
  postWingmanJson: (...args: unknown[]) => postWingmanJson(...args),
  fetchLiveResearchReviewQueue: (...args: unknown[]) => fetchLiveResearchReviewQueue(...args),
  approveLiveResearchReview: (...args: unknown[]) => approveLiveResearchReview(...args),
  rejectLiveResearchReview: (...args: unknown[]) => rejectLiveResearchReview(...args),
  fetchCompetitorDecisionQueue: (...args: unknown[]) => fetchCompetitorDecisionQueue(...args),
  approveCompetitorDecision: (...args: unknown[]) => approveCompetitorDecision(...args),
}));

const record: ProductIntelligenceRecord = {
  id: "wyrestorm::wyrestorm::TEST-1",
  vendorType: "wyrestorm",
  brand: "WyreStorm",
  sku: "TEST-1",
  name: "Test encoder",
  family: "NetworkHD",
  category: "AVoIP",
  summary: "Test",
  status: "approved",
  lifecycle: "live",
  transport: "1GbE",
  inputs: [{ type: "HDMI", count: 1 }],
  outputs: [{ type: "HDMI", count: 1 }],
  mirroredOutputs: [{ type: "HDMI", count: 1 }],
  features: [],
  evidence: [{ label: "Datasheet", value: "1x HDMI", sourceUrl: "https://example.com" }],
  updatedAt: "2026-08-05T10:00:00Z",
  reviewedBy: "admin@example.com",
};

const liveResearchRecord = {
  id: "live-research::example::ENC-1",
  manufacturer: "Example",
  sku: "ENC-1",
  title: "Example Encoder",
  category: "AV-over-IP",
  comparisonDomain: "AVOIP",
  comparisonUseCase: "DISTRIBUTION",
  role: "Encoder",
  transport: "AV-over-IP",
  subtype: "Vendor codec",
  summary: "Researched 1GbE encoder.",
  sourceUrl: "https://manufacturer.example/ENC-1",
  sourceUrls: ["https://manufacturer.example/ENC-1"],
  technologyProfile: {
    vendorTechnology: "Example Stream",
    canonicalTransport: "AV-over-IP",
    networkClass: "1GbE",
    codecName: "Vendor codec",
  },
  bestMatch: {
    sku: "NHD-500-TX",
    matchType: "CLOSE MATCH",
    confidenceScore: 84,
    readiness: {
      status: "review",
      summary: "Review codec implementation.",
      blockers: [],
      warnings: ["Codec differs."],
      strengths: ["1GbE architecture aligns."],
      nextActions: [],
      reviewRequired: true,
    },
  },
  reviewStatus: "pending",
};

describe("ADMIN Data Manager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getWingmanJson.mockResolvedValue({ ok: true, records: [record] });
    postWingmanJson.mockResolvedValue({ ok: true, record });
    fetchLiveResearchReviewQueue.mockResolvedValue({ ok: true, records: [] });
    approveLiveResearchReview.mockResolvedValue({ ok: true });
    rejectLiveResearchReview.mockResolvedValue({ ok: true });
    fetchCompetitorDecisionQueue.mockResolvedValue({
      ok: true,
      total: 1,
      pending: 1,
      approved: 0,
      queue: [],
    });
    approveCompetitorDecision.mockResolvedValue({ ok: true });
  });

  it("allows an administrator to access the product table", async () => {
    getWingmanSession.mockResolvedValue({ ok: true, session: { workspaceRole: "admin", user: { email: "admin@example.com" } } });
    render(<MemoryRouter><DataManagerPage /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "Data Manager" })).toBeInTheDocument();
    await screen.findByRole("heading", { name: "Data Manager" });
    fireEvent.click(screen.getByRole("button", { name: /WyreStorm Products/ }));
    expect(await screen.findByText("TEST-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add Product/ })).toBeInTheDocument();
  });

  it("returns to the first page on a filter change, and leaves the page alone while a record is edited", async () => {
    getWingmanSession.mockResolvedValue({ ok: true, session: { workspaceRole: "admin", user: { email: "admin@example.com" } } });
    const records = Array.from({ length: 13 }, (_, index) => ({
      ...record,
      id: `wyrestorm::wyrestorm::TEST-${index + 1}`,
      sku: `TEST-${index + 1}`,
      name: `Encoder ${index + 1}`,
    }));
    getWingmanJson.mockResolvedValue({ ok: true, records });

    render(<MemoryRouter><DataManagerPage /></MemoryRouter>);
    await screen.findByRole("heading", { name: "Data Manager" });
    fireEvent.click(screen.getByRole("button", { name: /WyreStorm Products/ }));
    expect(await screen.findByText("TEST-1")).toBeInTheDocument();

    // Twelve records fit a page, so thirteen need a second one.
    expectResultsWindow(1, 12, 13);
    turnResultsPage(13, 13, 13);

    // Editing the record is not narrowing the list: closing the editor returns
    // the rep to the page the record came from.
    fireEvent.click(screen.getByRole("button", { name: "Edit product" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expectResultsWindow(13, 13, 13);
    fireEvent.click(screen.getAllByRole("button", { name: "Close product editor" })[0]);
    expectResultsWindow(13, 13, 13);

    // A search is a filter, so it returns the list to its first page even
    // though every record still matches it.
    fireEvent.change(screen.getByLabelText("Search products"), { target: { value: "Encoder" } });
    expectResultsWindow(1, 12, 13);
  });

  it("opens the Compare Decisions admin queue and approves through the server API", async () => {
    getWingmanSession.mockResolvedValue({
      ok: true,
      session: { workspaceRole: "admin", user: { email: "admin@example.com" } },
    });
    fetchCompetitorDecisionQueue.mockResolvedValue({
      ok: true,
      total: 4,
      pending: 1,
      approved: 3,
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
      ],
    });

    render(<MemoryRouter><DataManagerPage /></MemoryRouter>);
    await screen.findByRole("heading", { name: "Data Manager" });
    fireEvent.click(screen.getByRole("button", { name: "Compare Decisions" }));

    const queue = await screen.findByLabelText("Competitor decision review queue");
    const row = within(queue).getByRole("article", { name: "Maker SKU-1" });
    fireEvent.change(within(row).getByLabelText("Manufacturer or datasheet source"), {
      target: { value: "https://maker.example/sku-1" },
    });
    fireEvent.click(within(row).getByRole("button", { name: "Approve decision" }));

    await waitFor(() =>
      expect(approveCompetitorDecision).toHaveBeenCalledWith({
        competitorManufacturer: "Maker",
        competitorSku: "SKU-1",
        reviewer: "admin@example.com",
        evidenceUrl: "https://maker.example/sku-1",
      }),
    );
    expect(await screen.findByText(/Approved Maker SKU-1:/)).toBeInTheDocument();
  });

  it("allows local development access without an admin session", async () => {
    getWingmanSession.mockResolvedValue({ ok: true, session: { workspaceRole: "sales" } });
    render(<MemoryRouter><DataManagerPage /></MemoryRouter>);
    await screen.findByRole("heading", { name: "Data Manager" });
    fireEvent.click(screen.getByRole("button", { name: /WyreStorm Products/ }));
    expect(await screen.findByText("TEST-1")).toBeInTheDocument();
    expect(getWingmanJson).toHaveBeenCalledWith("/api/product-intelligence?limit=1000");
  });

  it("scans the selected manufacturer and reloads local records on completion", async () => {
    const job = { id: "scan-1", manufacturer: "Atlona", total: 2, scanned: 0, updated: 0, state: "running" };
    getWingmanSession.mockResolvedValue({ ok: true, session: { workspaceRole: "admin" } });
    getWingmanJson.mockResolvedValue({ ok: true, records: [record, { ...record, vendorType: "competitor", brand: "Atlona", sku: "AT-1" }] });
    postWingmanJson.mockResolvedValueOnce({ job }).mockResolvedValueOnce({ job: { ...job, state: "completed", scanned: 2, updated: 1 } });
    render(<MemoryRouter><DataManagerPage /></MemoryRouter>);
    await screen.findByRole("heading", { name: "Data Manager" });
    fireEvent.click(screen.getByRole("button", { name: "Competitor Products" }));
    const manufacturer = screen.getByLabelText("Manufacturer to refresh");
    await within(manufacturer).findByRole("option", { name: "Atlona" });
    fireEvent.change(manufacturer, { target: { value: "competitor:atlona" } });
    fireEvent.click(screen.getByRole("button", { name: "Refresh manufacturer data" }));
    expect(await screen.findByText(/Scanning Atlona/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh manufacturer data" })).toBeDisabled();
    expect(await screen.findByText(/Atlona: 1 of 2 local records updated/)).toBeInTheDocument();
    expect(postWingmanJson.mock.calls).toEqual([
      ["/api/product-intelligence/refresh", { vendorType: "competitor", manufacturer: "Atlona" }],
      ["/api/product-intelligence/refresh", { jobId: "scan-1" }],
    ]);
    expect(getWingmanJson).toHaveBeenCalledTimes(2);
  });

  it("saves a product that has a manufacturer and SKU but no technical details", async () => {
    getWingmanSession.mockResolvedValue({ ok: true, session: { workspaceRole: "admin" } });
    render(<MemoryRouter><DataManagerPage /></MemoryRouter>);
    await screen.findByRole("heading", { name: "Data Manager" });
    fireEvent.click(screen.getByRole("button", { name: "WyreStorm Products" }));
    fireEvent.click(screen.getByRole("button", { name: "Add Product" }));
    fireEvent.change(screen.getByLabelText("SKU"), { target: { value: "DEV-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish changes" }));
    await waitFor(() => expect(postWingmanJson).toHaveBeenCalledWith("/api/product-intelligence/upsert", expect.objectContaining({ sku: "DEV-1", status: "draft", evidence: [] })));
  });

  it("edits routed and mirrored outputs independently", async () => {
    getWingmanSession.mockResolvedValue({ ok: true, session: { workspaceRole: "admin" } });
    render(<MemoryRouter><DataManagerPage /></MemoryRouter>);
    await screen.findByRole("heading", { name: "Data Manager" });
    fireEvent.click(screen.getByRole("button", { name: /WyreStorm Products/ }));
    const sku = await screen.findByText("TEST-1");
    fireEvent.click(within(sku.closest("tr")!).getByRole("button", { name: /Edit/ }));
    const routed = screen.getByLabelText("Routed outputs quantity 1");
    const mirrored = screen.getByLabelText("Mirrored / local outputs quantity 1");
    fireEvent.change(routed, { target: { value: "4" } });
    expect(mirrored).toHaveValue(1);
    fireEvent.change(mirrored, { target: { value: "2" } });
    expect(routed).toHaveValue(4);
  });

  it("archives DO NOT USE products through the governed status API", async () => {
    getWingmanSession.mockResolvedValue({ ok: true, session: { workspaceRole: "admin", user: { email: "admin@example.com" } } });
    render(<MemoryRouter><DataManagerPage /></MemoryRouter>);
    await screen.findByRole("heading", { name: "Data Manager" });
    fireEvent.click(screen.getByRole("button", { name: /WyreStorm Products/ }));
    const sku = await screen.findByText("TEST-1");
    fireEvent.click(within(sku.closest("tr")!).getByRole("button", { name: /Archive/ }));
    await waitFor(() => expect(postWingmanJson).toHaveBeenCalledWith("/api/product-intelligence/status", expect.objectContaining({ status: "expired", notes: expect.stringContaining("do-not-use") })));
  });

  it("reviews and promotes live competitor research without approving equivalence", async () => {
    getWingmanSession.mockResolvedValue({
      ok: true,
      session: {
        workspaceRole: "admin",
        user: { email: "admin@example.com" },
      },
    });
    fetchLiveResearchReviewQueue.mockResolvedValue({
      ok: true,
      records: [liveResearchRecord],
    });

    render(<MemoryRouter><DataManagerPage /></MemoryRouter>);

    await screen.findByRole("heading", { name: "Data Manager" });
    fireEvent.click(screen.getByRole("button", { name: "Live Research" }));

    expect(
      await screen.findByRole("heading", { name: "Live Research Review" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Example ENC-1/)).toBeInTheDocument();
    expect(screen.getByText(/NHD-500-TX/)).toBeInTheDocument();
    expect(screen.getByText(/does not approve the proposed WyreStorm equivalence/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Approve & use in Compare" }),
    );

    await waitFor(() =>
      expect(approveLiveResearchReview).toHaveBeenCalledWith({
        id: "live-research::example::ENC-1",
        reviewer: "admin@example.com",
        sourceUrl: "https://manufacturer.example/ENC-1",
      }),
    );
  });
});

describe("Data Manager validation and lifecycle mapping", () => {
  it("maps blocked lifecycle values out of new recommendation eligibility", () => {
    expect(lifecycleToApiStatus("live")).toBe("approved");
    expect(lifecycleToApiStatus("do-not-use")).toBe("expired");
    expect(lifecycleToApiStatus("discontinued")).toBe("expired");
    expect(lifecycleToApiStatus("superseded")).toBe("expired");
  });

});
