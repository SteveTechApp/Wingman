import { describe, expect, it, vi } from "vitest";
import { resolveCompetitorLiveLookup } from "./live-lookup.mjs";
import { compareInternals, resolveCompetitorMatch } from "./resolve-match.mjs";

const { domainFromStructuredCategory, roleFromStructuredCategory, isApprovedCompetitorIntelligenceRecord } = compareInternals;

describe("domainFromStructuredCategory", () => {
  it("resolves a splitter/distribution-amplifier to DISTRIBUTION, not CONTROL", () => {
    // Regression: the old blob-based detector matched "EDID management" (a
    // control *feature* on the splitter) against the CONTROL domain regex,
    // which then hard-blocked scoring against every other WyreStorm splitter.
    const domain = domainFromStructuredCategory({
      category: "Distribution",
      technology: "Distribution",
      transport: "Local",
    });
    expect(domain).toBe("DISTRIBUTION");
  });

  it("resolves an AVoIP encoder to AVOIP even when applications text mentions video walls", () => {
    // Regression: WyreStorm canonical rows include an "applications" field
    // like "Distributed AV routing, video wall, multiview or AVoIP transport"
    // describing USE CASES, not the product's own type. The old blob-based
    // detector (which concatenated every string field on the row) matched
    // "video wall" there and mislabeled a plain AVoIP encoder as VIDEO_WALL.
    const domain = domainFromStructuredCategory({
      primaryCategory: "NetworkHD AV over IP",
      category: "NetworkHD 500",
      hardwareType: "AVoIP",
      technologyType: "AVoIP",
      // Deliberately NOT included: applicationRole ("...video wall, multiview...")
    });
    expect(domain).toBe("AVOIP");
  });

  it("resolves an HDBaseT extender to EXTENDER", () => {
    const domain = domainFromStructuredCategory({
      primaryCategory: "Extension",
      category: "USB / KVM extender",
      technologyType: "HDBaseT",
    });
    expect(domain).toBe("EXTENDER");
  });

  it("resolves a matrix switcher to MATRIX", () => {
    const domain = domainFromStructuredCategory({
      primaryCategory: "Matrix / Routing",
      category: "Seamless matrix",
      hardwareType: "Matrix",
    });
    expect(domain).toBe("MATRIX");
  });

  it("resolves an HDBaseT matrix to MATRIX, not EXTENDER", () => {
    // Regression caught by Codex review on this PR: tools/enrich-wyrestorm-
    // product-intelligence.mjs generates exactly this shape for HDBaseT
    // matrix products (primaryCategory "Matrix / Routing", category
    // "HDBaseT matrix", transportClass including "HDBaseT"). EXTENDER was
    // originally checked before MATRIX, so these matched EXTENDER first -
    // the product's HDBaseT extension transport isn't its identity, the
    // matrix routing is. Same precedence bug already fixed once this
    // session for the same product class in competitorSpecRegistry.ts.
    const domain = domainFromStructuredCategory({
      primaryCategory: "Matrix / Routing",
      category: "HDBaseT matrix",
      transportClass: ["HDBaseT"],
    });
    expect(domain).toBe("MATRIX");
  });

  it("returns undefined (falls back to blob detection) when given no curated fields", () => {
    expect(domainFromStructuredCategory({})).toBeUndefined();
    expect(domainFromStructuredCategory(undefined)).toBeUndefined();
  });
});

describe("roleFromStructuredCategory", () => {
  it("resolves a splitter to Distribution Amplifier, not Unknown", () => {
    // detectRole()'s blob vocabulary had no bucket for splitters/DAs at all.
    const role = roleFromStructuredCategory({ role: "distribution-amplifier", category: "Distribution" });
    expect(role).toBe("Distribution Amplifier");
  });

  it("resolves an encoder role correctly (not swapped with decoder)", () => {
    const role = roleFromStructuredCategory({ systemRole: "Encoder", subCategory: "Encoder" });
    expect(role).toBe("Encoder");
  });

  it("resolves a receiver to Decoder", () => {
    const role = roleFromStructuredCategory({ subCategory: "Receiver", systemRole: "Point-to-point extension" });
    expect(role).toBe("Decoder");
  });
});

describe("isApprovedCompetitorIntelligenceRecord", () => {
  it("accepts an approved record with no vendorType field (the CSV-driven catalogue schema)", () => {
    // Regression: this unconditionally required vendorType === "competitor",
    // but records merged in from data/catalog/competitor-products.generated.json
    // never carry that field, so every stored-intelligence lookup silently
    // failed and fell back to an unreliable live scrape for every SKU, always.
    expect(isApprovedCompetitorIntelligenceRecord({ status: "approved" })).toBe(true);
  });

  it("still rejects a record with an explicit non-competitor vendorType", () => {
    expect(isApprovedCompetitorIntelligenceRecord({ status: "approved", vendorType: "wyrestorm" })).toBe(false);
  });

  it("rejects an archived or non-approved record regardless of vendorType", () => {
    expect(isApprovedCompetitorIntelligenceRecord({ status: "approved", archived: true })).toBe(false);
    expect(isApprovedCompetitorIntelligenceRecord({ status: "review" })).toBe(false);
  });
});

describe("buildCandidateFromCatalog (WyreStorm canonical rows)", () => {
  const { buildCandidateFromCatalog } = compareInternals;

  it("classifies a splitter row as DISTRIBUTION using productClassification, not blob keywords", () => {
    const candidate = buildCandidateFromCatalog({
      sku: "SP-0108-SCL",
      name: "4K HDR 1:8 Splitter with Scaling Outputs",
      productClassification: {
        primaryCategory: "Distribution",
        category: "Splitter / distribution amplifier",
        subCategory: "Scaling splitter",
      },
      hardwareType: "Splitter / Distribution",
      technologyType: "Amplification / audio control",
      applications: "Duplicate one source to multiple displays",
    });
    expect(candidate.comparisonDomain).toBe("DISTRIBUTION");
    expect(candidate.role).toBe("Distribution Amplifier");
  });

  it("classifies an AVoIP encoder as AVOIP even with video-wall application copy present", () => {
    const candidate = buildCandidateFromCatalog({
      sku: "NHD-500-TX",
      name: "NetworkHD 500 Series Encoder",
      productClassification: {
        primaryCategory: "NetworkHD AV over IP",
        category: "NetworkHD 500",
        subCategory: "Encoder",
        applicationRole: "Distributed AV routing, video wall, multiview or AVoIP transport",
      },
      hardwareType: "AVoIP",
      technologyType: "AVoIP",
    });
    expect(candidate.comparisonDomain).toBe("AVOIP");
    expect(candidate.role).toBe("Encoder");
  });

  it("does not misclassify an HDBaseT receiver as a matrix switcher", () => {
    const candidate = buildCandidateFromCatalog({
      sku: "RX3-100",
      name: "4K HDR HDBaseT3.0 Receiver",
      productClassification: {
        primaryCategory: "Extension",
        category: "USB / KVM extender",
        subCategory: "Receiver",
      },
      technologyType: "HDBaseT",
    });
    expect(candidate.comparisonDomain).toBe("EXTENDER");
    expect(candidate.role).toBe("Decoder");
    expect(candidate.comparisonDomain).not.toBe("MATRIX");
  });

  it("classifies an HDBaseT matrix as MATRIX, not EXTENDER", () => {
    const candidate = buildCandidateFromCatalog({
      sku: "MXV-0606-H2A",
      name: "6x6 HDBaseT Matrix Switcher",
      productClassification: {
        primaryCategory: "Matrix / Routing",
        category: "HDBaseT matrix",
        subCategory: "Fixed I/O matrix",
        transportClass: ["HDBaseT"],
      },
      technologyType: "HDBaseT",
    });
    expect(candidate.comparisonDomain).toBe("MATRIX");
    expect(candidate.role).toBe("Matrix");
  });
});

describe("decision ledger approved fallback", () => {
  const {
    buildDecisionLedgerIntelligenceRecord,
    buildApprovedDecisionRankedCandidate,
    toStructuredProfile,
  } = compareInternals;
  const decision = {
    competitorManufacturer: "Example",
    competitorSku: "EX-1",
    wyrestormSku: "TX-35-IW-KVM",
    decisionType: "closest-technical-match",
    reviewStatus: "approved",
    reviewer: "Reviewer",
    reviewedAt: "2026-12-20T10:00:00.000Z",
  };

  it("maps the real ledger competitor fields into an intelligence record", () => {
    const record = buildDecisionLedgerIntelligenceRecord(decision);

    expect(record).toMatchObject({
      brand: "Example",
      sku: "EX-1",
      name: "EX-1",
      status: "approved",
      vendorType: "competitor",
      source: "decision-ledger",
      decisionType: "closest-technical-match",
      wyrestormSku: "TX-35-IW-KVM",
      _fromDecisionLedger: true,
    });
    expect(record.recommendedWyrestormSku).toBeUndefined();
    expect(record.recommendedWyrestormManufacturer).toBeUndefined();
  });

  it("builds the approved target as the governing ranked candidate", () => {
    const competitorProfile = toStructuredProfile({
      manufacturer: "Example",
      model: "EX-1",
      title: "EX-1",
      comparisonDomain: "EXTENDER",
      role: "Transmitter",
      transport: "HDBaseT",
    });
    const ranked = buildApprovedDecisionRankedCandidate({
      approvedDecision: decision,
      competitorProfile,
      wyrestormRows: [],
      competitorLookupMode: "decision-ledger-approved",
    });

    expect(ranked.sku).toBe("TX-35-IW-KVM");
    expect(ranked.match_score).toBeGreaterThanOrEqual(95);
    expect(ranked.confidence_score).toBeGreaterThanOrEqual(95);
    expect(ranked.match_type).toBe("CLOSE MATCH");
    expect(ranked.readiness.status).toBe("review");
    expect(ranked.readiness.blockers).toEqual([]);
  });

  it("returns the approved ledger target as best_match for a stored approved row", async () => {
    const result = await resolveCompetitorMatch({
      manufacturer: "Crestron",
      model: "HD-TX-4KZ-211-2G",
    });

    expect(result.ok).toBe(true);
    expect(result.competitor_lookup_mode).toBe("decision-ledger-approved");
    expect(result.best_match?.sku).toBe("TX-35-IW-KVM");
    expect(result.confidence_source?.mode).toBe("decision-ledger-approved");
  });

  it("suppresses best_match for an approved no-suitable-match row", async () => {
    const result = await resolveCompetitorMatch({
      manufacturer: "HDANYWHERE",
      model: "ZP1",
    });

    expect(result.ok).toBe(true);
    expect(result.competitor_lookup_mode).toBe("decision-ledger-approved");
    expect(result.best_match).toBeNull();
    expect(result.alternatives).toEqual([]);
    expect(result.shortlist_count).toBe(0);
  });
});

describe("buildRankedCandidate", () => {
  const { buildCandidateFromCatalog, buildRankedCandidate, toStructuredProfile } = compareInternals;

  it("keeps a canonical catalogue match when live WyreStorm enrichment fails", () => {
    const competitor = toStructuredProfile({
      manufacturer: "Competitor",
      model: "DA-1X4",
      title: "1x4 HDMI distribution amplifier",
      category: "Distribution Amplifier",
      comparisonDomain: "DISTRIBUTION",
      role: "Distribution Amplifier",
      transport: "HDMI",
      ports: { hdmiIn: 1, hdmiOut: 4 },
    });
    const candidate = buildCandidateFromCatalog({
      sku: "SP-0104",
      name: "1x4 HDMI Splitter",
      productClassification: {
        primaryCategory: "Distribution",
        category: "Splitter / distribution amplifier",
      },
      ports: { hdmiIn: 1, hdmiOut: 4 },
    });

    const result = buildRankedCandidate(
      competitor,
      candidate,
      { ok: false, error: "WyreStorm page fetch failed: 404" },
      "stored-intelligence",
    );

    expect(result.sku).toBe("SP-0104");
    expect(result.verified_catalog_sku).toBe(true);
    expect(result.live_spec_extracted).toBe(false);
    expect(result.match_score).toBeGreaterThan(0);
    expect(result.profile.role).toBe("Distribution Amplifier");
  });
});


vi.mock("./live-lookup.mjs", () => ({ resolveCompetitorLiveLookup: vi.fn() }));

it("calls manufacturer lookup when explicitly requested for a locally catalogued SKU", async () => {
  vi.mocked(resolveCompetitorLiveLookup).mockResolvedValue({
    ok: false,
    error: "Manufacturer lookup unavailable",
  });

  const result = await resolveCompetitorMatch({
    manufacturer: "Extron",
    model: "NAV D 501",
    preferLive: true,
  });

  expect(resolveCompetitorLiveLookup).toHaveBeenCalledWith({
    manufacturer: "Extron",
    model: "NAV D 501",
    productUrl: "",
  });
  expect(result).toMatchObject({ ok: false, error: "Manufacturer lookup unavailable" });
});
