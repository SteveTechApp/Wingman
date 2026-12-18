import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { GovernedDataBadge, governedBadgeMeta, weakestLinkTier } from "./GovernedDataBadge";
import {
  CATALOGUE_GROUNDED_STORY_LABEL,
  resolveProductEvidenceStatus,
} from "../lib/productEvidenceFreshness";

// The governed badge is shared by the Compare, Product Pitch and Catalog pages
// so every product card tells the same data-tier story. These tiers are the
// exact sourceTier values the compare decision engine and
// resolveProductTechnicalData emit - the mapping must never drift between
// surfaces.
describe("GovernedDataBadge", () => {
  it("maps every sourceTier to its shared badge copy and style", () => {
    expect(governedBadgeMeta("verified-profile")).toEqual({ text: "Verified governed data", className: "is-verified" });
    expect(governedBadgeMeta("official-structured")).toEqual({ text: "Official data - review required", className: "is-warn" });
    expect(governedBadgeMeta("text-inferred")).toEqual({ text: "Inferred data - review before use", className: "is-warn" });
    expect(governedBadgeMeta("missing")).toEqual({ text: "Technical data not resolved", className: "is-warn" });
    // Copy unification: the resolver itself now emits the canonical
    // "Technical data not resolved" label for the missing tier, so the
    // resolver and badge can never disagree. The legacy "Technical data
    // missing" string is still asserted here as a drift guard - even if a
    // stale caller passes it, the component must render the canonical copy.
    expect(governedBadgeMeta("missing", "Technical data missing").text).toBe("Technical data not resolved");
  });

  it("falls back to the supplied label for unknown tiers", () => {
    expect(governedBadgeMeta(undefined, "Official profile requiring review").text).toBe("Official profile requiring review");
  });

  it("renders the verified badge with the data-source tooltip", () => {
    const { container, getByTitle } = render(<GovernedDataBadge tier="verified-profile" />);
    expect(container.textContent).toContain("Verified governed data");
    expect(container.querySelector(".compare-native-governance-badge.is-verified")).toBeTruthy();
    expect(getByTitle("Data source: Verified governed data")).toBeTruthy();
    expect(container.querySelector(".compare-native-governance-evidence")).toBeNull();
  });

  it("shows the evidence check date and keeps the canonical tier wording", () => {
    const now = new Date("2026-12-18T12:00:00Z");
    const evidence = resolveProductEvidenceStatus({
      profile: {
        sku: "SW-TEST",
        status: "verified",
        verifiedBy: "Alex Reviewer",
        evidence: [{ reviewedOn: "2026-11-01", sourceUrl: "https://example.test/sw-test" }],
      },
      now,
    });
    const { container } = render(<GovernedDataBadge tier="verified-profile" evidence={evidence} />);
    const badge = container.querySelector(".compare-native-governance-badge");
    const note = container.querySelector(".compare-native-governance-evidence");
    expect(badge?.textContent).toBe("Verified governed data");
    expect(badge?.className).toContain("is-verified");
    expect(note?.textContent).toBe("Verified · checked 2026-11-01");
    expect(note?.getAttribute("data-evidence-state")).toBe("verified-current");
    expect(note?.getAttribute("title")).toContain("Human-confirmed by Alex Reviewer");
    expect(note?.getAttribute("title")).toContain("https://example.test/sw-test");
    expect(container.querySelector(".compare-native-governance-story")).toBeNull();
  });

  it("adds a visible catalogue-grounded story marker without replacing the tier badge", () => {
    const evidence = resolveProductEvidenceStatus({
      profile: {
        sku: "SW-TEST",
        status: "verified",
        verifiedBy: "Alex Reviewer",
        evidence: [{ reviewedOn: "2026-11-01" }],
      },
      story: { provenance: "catalogue-grounded" },
      now: new Date("2026-12-18T12:00:00Z"),
    });
    const { container } = render(<GovernedDataBadge tier="verified-profile" evidence={evidence} />);
    expect(container.querySelector(".compare-native-governance-badge")?.textContent).toBe("Verified governed data");
    expect(container.querySelector(".compare-native-governance-evidence")?.textContent).toBe("Verified · checked 2026-11-01");
    const story = container.querySelector(".compare-native-governance-story");
    expect(story?.textContent).toBe(CATALOGUE_GROUNDED_STORY_LABEL);
    expect(story?.getAttribute("data-evidence-story")).toBe("catalogue-grounded");
  });

  it("does not duplicate the story marker when the technical status already names it", () => {
    const evidence = resolveProductEvidenceStatus({
      story: { provenance: "catalogue-grounded" },
      now: new Date("2026-12-18T12:00:00Z"),
    });
    const { container } = render(<GovernedDataBadge tier="missing" evidence={evidence} />);
    expect(container.querySelectorAll("[data-evidence-story='catalogue-grounded']")).toHaveLength(1);
    expect(container.querySelector(".compare-native-governance-story")).toBeNull();
    expect(container.querySelector(".compare-native-governance-evidence")?.textContent).toBe("Catalogue-grounded · not yet spot-checked");
  });
});

describe("weakestLinkTier", () => {
  it("returns the least trustworthy tier of the set", () => {
    expect(weakestLinkTier(["verified-profile", "official-structured", "text-inferred"])).toBe("text-inferred");
    expect(weakestLinkTier(["official-structured", "verified-profile"])).toBe("official-structured");
    expect(weakestLinkTier(["verified-profile", "missing"])).toBe("missing");
    expect(weakestLinkTier(["verified-profile"])).toBe("verified-profile");
  });

  it("treats undefined and unknown tiers as the weakest link", () => {
    expect(weakestLinkTier(["verified-profile", undefined])).toBe("missing");
    expect(weakestLinkTier(["verified-profile", "not-a-tier"])).toBe("missing");
    expect(weakestLinkTier([])).toBe("missing");
  });
});
