import { describe, expect, it } from "vitest";
import {
  CATALOGUE_GROUNDED_STORY_LABEL,
  productEvidenceStatus,
  resolveProductEvidenceStatus,
  type ProductEvidenceProfile,
} from "./productEvidenceFreshness";

const NOW = new Date("2026-12-18T12:00:00Z");

function profile(overrides: Partial<ProductEvidenceProfile> = {}): ProductEvidenceProfile {
  return {
    sku: "TEST-SKU",
    status: "verified",
    verifiedBy: "Alex Reviewer",
    evidence: [{ reviewedOn: "2026-11-01", sourceUrl: "https://example.test/product" }],
    ...overrides,
  };
}

describe("resolveProductEvidenceStatus", () => {
  it("labels a human-verified profile with current evidence and its check date", () => {
    const status = resolveProductEvidenceStatus({ profile: profile(), now: NOW });
    expect(status.state).toBe("verified-current");
    expect(status.tone).toBe("verified");
    expect(status.label).toBe("Verified · checked 2026-11-01");
    expect(status.ageDays).toBe(47);
    expect(status.reviewedOn).toBe("2026-11-01");
    expect(status.verifiedBy).toBe("Alex Reviewer");
    expect(status.sourceUrl).toBe("https://example.test/product");
    expect(status.detail).toContain("Human-confirmed by Alex Reviewer");
  });

  it("marks verified evidence as due for recheck past the warn threshold", () => {
    const status = resolveProductEvidenceStatus({
      profile: profile({ evidence: [{ reviewedOn: "2026-10-01" }] }),
      now: NOW,
    });
    expect(status.state).toBe("verified-stale");
    expect(status.tone).toBe("review");
    expect(status.label).toBe("Verified · recheck due (2026-10-01)");
    expect(status.ageDays).toBe(78);
  });

  it("marks verified evidence as overdue past the fail threshold", () => {
    const status = resolveProductEvidenceStatus({
      profile: profile({ evidence: [{ reviewedOn: "2026-08-01" }] }),
      now: NOW,
    });
    expect(status.state).toBe("verified-expired");
    expect(status.tone).toBe("warning");
    expect(status.label).toBe("Verified · check overdue (2026-08-01)");
    expect(status.ageDays).toBeGreaterThanOrEqual(120);
  });

  it("does not claim current evidence when a verified profile has no date", () => {
    const status = resolveProductEvidenceStatus({
      profile: profile({ evidence: [] }),
      now: NOW,
    });
    expect(status.state).toBe("verified-undated");
    expect(status.tone).toBe("warning");
    expect(status.label).toBe("Verified · no check date");
    expect(status.ageDays).toBeNull();
  });

  it("shows review-required status and ages an unconfirmed profile on its confirmation clock", () => {
    const fresh = resolveProductEvidenceStatus({
      profile: profile({ status: "review-required", verifiedBy: undefined, evidence: [{ reviewedOn: "2026-12-10" }] }),
      now: NOW,
    });
    expect(fresh.state).toBe("review-required");
    expect(fresh.label).toBe("Review required · checked 2026-12-10");
    expect(fresh.tone).toBe("review");

    const aging = resolveProductEvidenceStatus({
      profile: profile({ status: "review-required", verifiedBy: undefined, evidence: [{ reviewedOn: "2026-11-25" }] }),
      now: NOW,
    });
    expect(aging.state).toBe("review-required-aging");
    expect(aging.label).toBe("Review required · recheck due (2026-11-25)");

    const overdue = resolveProductEvidenceStatus({
      profile: profile({ status: "review-required", verifiedBy: undefined, evidence: [{ reviewedOn: "2026-11-01" }] }),
      now: NOW,
    });
    expect(overdue.state).toBe("review-required-overdue");
    expect(overdue.label).toBe("Review required · check overdue (2026-11-01)");
    expect(overdue.tone).toBe("warning");
  });

  it("treats 'verified' without a named reviewer as review required", () => {
    const status = resolveProductEvidenceStatus({
      profile: profile({ status: "verified", verifiedBy: undefined, evidence: [{ reviewedOn: "2026-12-10" }] }),
      now: NOW,
    });
    expect(status.state).toBe("review-required");
    expect(status.label).toContain("Review required");
    expect(status.verifiedBy).toBeUndefined();
  });

  it("marks an unconfirmed profile with no evidence date as review required and undated", () => {
    const status = resolveProductEvidenceStatus({
      profile: profile({ status: "review-required", verifiedBy: undefined, evidence: [] }),
      now: NOW,
    });
    expect(status.state).toBe("review-required-undated");
    expect(status.tone).toBe("warning");
    expect(status.label).toBe("Review required · no check date");
  });

  it("marks a catalogue-grounded story without a technical profile as not yet spot-checked", () => {
    const status = resolveProductEvidenceStatus({
      story: { provenance: "catalogue-grounded" },
      now: NOW,
    });
    expect(status.state).toBe("story-unreviewed");
    expect(status.tone).toBe("review");
    expect(status.label).toBe("Catalogue-grounded · not yet spot-checked");
    expect(status.story?.unreviewed).toBe(true);
    expect(status.story?.label).toBe(CATALOGUE_GROUNDED_STORY_LABEL);
  });

  it("keeps a catalogue-grounded story marker alongside a verified technical profile", () => {
    const status = resolveProductEvidenceStatus({
      profile: profile(),
      story: { provenance: "catalogue-grounded" },
      now: NOW,
    });
    expect(status.state).toBe("verified-current");
    expect(status.label).toBe("Verified · checked 2026-11-01");
    expect(status.story?.unreviewed).toBe(true);
    expect(status.story?.label).toBe("Catalogue-grounded story — not yet spot-checked");
    expect(status.detail).toContain("catalogue-grounded");
  });

  it("does not mark a reviewed story as unreviewed", () => {
    const status = resolveProductEvidenceStatus({
      profile: profile(),
      story: { provenance: "reviewed" },
      now: NOW,
    });
    expect(status.story?.provenance).toBe("reviewed");
    expect(status.story?.unreviewed).toBe(false);
  });

  it("reports missing evidence honestly when neither a profile nor a story exists", () => {
    const status = resolveProductEvidenceStatus({ now: NOW });
    expect(status.state).toBe("missing");
    expect(status.tone).toBe("missing");
    expect(status.label).toBe("Evidence not checked");
    expect(status.ageDays).toBeNull();
  });
});

describe("productEvidenceStatus", () => {
  it("resolves a real human-verified profile with a catalogue-grounded story when its evidence is due for recheck", () => {
    const status = productEvidenceStatus("M4300-XSM4316PA-16X", new Date("2027-03-01T12:00:00Z"));
    expect(status.state).toBe("verified-stale");
    expect(status.label).toBe("Verified · recheck due (2026-12-29)");
    expect(status.verifiedBy).toBe("Steve Goodwin");
    expect(status.story?.unreviewed).toBe(true);
  });

  it("resolves a real human-verified profile at a fixed date", () => {
    const status = productEvidenceStatus("SW-640L-TX-W", new Date("2026-12-30T12:00:00Z"));
    expect(status.state).toBe("verified-current");
    expect(status.label).toBe("Verified · checked 2026-12-29");
    expect(status.verifiedBy).toBe("Steve Goodwin");
  });
});
