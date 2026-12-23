import { describe, expect, it } from "vitest";
import {
  assessLiveCompetitorResearch,
  shouldAutoResearchCompetitor,
} from "./liveCompetitorResearch";

describe("live competitor research assessment", () => {
  it("automatically researches only unresolved compared products", () => {
    expect(
      shouldAutoResearchCompetitor({
        hasCompared: true,
        requestLiveLookup: true,
        manufacturer: "Crestron",
        sku: "UNKNOWN-123",
      }),
    ).toBe(true);

    expect(
      shouldAutoResearchCompetitor({
        hasCompared: true,
        requestLiveLookup: false,
        manufacturer: "Crestron",
        sku: "DM-NVX-350",
      }),
    ).toBe(false);
  });

  it("keeps even a strong fresh live result review-required", () => {
    const assessment = assessLiveCompetitorResearch({
      ok: true,
      competitor_lookup_mode: "live",
      competitor_product: {
        manufacturer: "Crestron",
        model: "DM-NVX-350",
        title: "DM NVX endpoint",
        category: "AV-over-IP",
        comparisonDomain: "AVOIP",
        role: "Encoder",
        transport: "AV-over-IP",
        summary: "1GbE AV-over-IP endpoint",
        resolvedUrl: "https://www.crestron.com/example",
        technologyProfile: {
          vendorTechnology: "Crestron DM NVX",
          canonicalTransport: "AV-over-IP",
          networkClass: "1GbE",
          codecName: "Pixel Perfect Processing",
        },
      },
      best_match: {
        sku: "NHD-500-TX",
        match_type: "DIRECT MATCH",
        confidence_score: 91,
        readiness: {
          status: "ready",
          summary: "Architecture and role align.",
          strengths: ["1GbE AVoIP architecture aligns.", "Encoder role aligns."],
          warnings: ["Codec implementation differs."],
          nextActions: ["Review the manufacturer source before quotation."],
          reviewRequired: false,
        },
      },
      resolved_competitor_url: "https://www.crestron.com/example",
    });

    expect(assessment.outcome).toBe("candidate");
    expect(assessment.sourceMode).toBe("live");
    expect(assessment.candidateSku).toBe("NHD-500-TX");
    expect(assessment.reviewRequired).toBe(true);
  });

  it("allows approved stored intelligence to leave review-required when readiness is ready", () => {
    const assessment = assessLiveCompetitorResearch({
      ok: true,
      competitor_lookup_mode: "stored-intelligence",
      competitor_product: {
        manufacturer: "Crestron",
        model: "DM-NVX-350",
        title: "Approved DM NVX profile",
        category: "AV-over-IP",
        comparisonDomain: "AVOIP",
        role: "Encoder",
        transport: "AV-over-IP",
        resolvedUrl: "https://www.crestron.com/example",
        technologyProfile: {
          vendorTechnology: "Crestron DM NVX",
          canonicalTransport: "AV-over-IP",
          networkClass: "1GbE",
        },
      },
      best_match: {
        sku: "NHD-500-TX",
        match_type: "DIRECT MATCH",
        confidence_score: 94,
        readiness: {
          status: "ready",
          summary: "Approved product evidence supports the match direction.",
          strengths: ["Canonical transport aligned.", "Device role aligned."],
          warnings: [],
          blockers: [],
          reviewRequired: false,
        },
      },
      resolved_competitor_url: "https://www.crestron.com/example",
    });

    expect(assessment.sourceMode).toBe("stored-intelligence");
    expect(assessment.reviewRequired).toBe(false);
    expect(assessment.readinessStatus).toBe("ready");
  });

  it("treats an approved decision ledger match as stored intelligence", () => {
    const assessment = assessLiveCompetitorResearch({
      ok: true,
      competitor_lookup_mode: "decision-ledger-approved",
      competitor_product: {
        manufacturer: "AMX",
        model: "DXL-TX-4K60",
        title: "DXL-TX-4K60",
      },
      best_match: {
        sku: "TX-35-IW-KVM",
        match_type: "CLOSE MATCH",
        confidence_score: 95,
        readiness: {
          status: "review",
          summary: "Approved decision ledger target: closest-technical-match.",
          warnings: ["Confirm the receiver pairing."],
          blockers: [],
          reviewRequired: true,
        },
      },
      confidence_source: {
        mode: "decision-ledger-approved",
        approvedBy: "Reviewer",
      },
    });

    expect(assessment.sourceMode).toBe("stored-intelligence");
    expect(assessment.candidateSku).toBe("TX-35-IW-KVM");
    expect(assessment.outcome).toBe("candidate");
    expect(assessment.reviewRequired).toBe(true);
  });

  it("returns no-match when the resolver blocks the candidate", () => {
    const assessment = assessLiveCompetitorResearch({
      ok: true,
      competitor_lookup_mode: "live",
      competitor_product: {
        manufacturer: "Example",
        model: "DSP-1",
        category: "Audio DSP",
      },
      best_match: {
        sku: "NHD-500-TX",
        match_type: "INCOMPATIBLE",
        confidence_score: 22,
        readiness: {
          status: "blocked",
          summary: "Wrong product class.",
          blockers: ["WyreStorm does not provide the required DSP product class."],
          reviewRequired: true,
        },
      },
    });

    expect(assessment.outcome).toBe("no-match");
    expect(assessment.candidateSku).toBeUndefined();
    expect(assessment.blockers[0]).toMatch(/DSP product class/i);
  });

  it("returns an honest no-match when research finds no WyreStorm candidate", () => {
    const assessment = assessLiveCompetitorResearch({
      ok: true,
      competitor_lookup_mode: "live",
      competitor_product: {
        manufacturer: "Example",
        model: "UNKNOWN-1",
      },
      best_match: null,
      alternatives: [],
    });

    expect(assessment.outcome).toBe("no-match");
    expect(assessment.reviewRequired).toBe(true);
  });
});