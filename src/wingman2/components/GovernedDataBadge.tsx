/**
 * Governed-data badge shared by the Compare, Product Pitch and Catalog pages.
 *
 * Surfaces the data tier behind a product card so reps always see whether the
 * facts came from a verified governed profile, official-page extracted data,
 * inferred text, or nothing resolved yet. The tier values are the same
 * `CompareDecisionProfile.sourceTier` values the compare decision engine and
 * `resolveProductTechnicalData` emit, so every surface tells the same story.
 *
 * An optional evidence status adds the review/age clock beside the tier: when
 * the facts were last checked, whether they are due for a recheck, or whether
 * the product story is still catalogue-grounded and awaiting a spot-check.
 */
import type { CSSProperties } from "react";
import type { ProductEvidenceStatus, ProductEvidenceTone } from "../lib/productEvidenceFreshness";

/** Weakest-to-strongest ladder over the badge's own tier vocabulary. */
const TIER_RANK: Record<string, number> = {
  "verified-profile": 3,
  "official-structured": 2,
  "text-inferred": 1,
  missing: 0,
};

/**
 * Weakest-link combine: the least trustworthy tier of the given set, so a
 * card that surfaces any unresolved field can never claim a stronger tier
 * than that field deserves. Unknown tiers count as `missing` (weakest).
 */
export function weakestLinkTier(tiers: Array<string | undefined>): string {
  const normalize = (tier: string | undefined): string =>
    tier !== undefined && TIER_RANK[tier] !== undefined ? tier : "missing";
  let weakest = "missing";
  let weakestRank = Number.POSITIVE_INFINITY;
  for (const tier of tiers) {
    const normalized = normalize(tier);
    const rank = TIER_RANK[normalized];
    if (rank < weakestRank) {
      weakestRank = rank;
      weakest = normalized;
    }
  }
  return weakest;
}

export function governedBadgeMeta(tier?: string, label?: string): { text: string; className: string } {
  switch (tier) {
    case "verified-profile":
      return { text: "Verified governed data", className: "is-verified" };
    case "official-structured":
      return { text: "Official data - review required", className: "is-warn" };
    case "text-inferred":
      return { text: "Inferred data - review before use", className: "is-warn" };
    default:
      // The missing tier always renders the canonical copy - the resolver
      // itself emits it now, and this keeps any stale caller (or a label-only
      // unknown tier) from leaking a second wording onto a surface.
      if (tier === "missing") {
        return { text: "Technical data not resolved", className: "is-warn" };
      }
      return { text: label || "Technical data not resolved", className: "is-warn" };
  }
}

const EVIDENCE_TONE_STYLE: Record<ProductEvidenceTone, CSSProperties> = {
  verified: {
    color: "#c9ffe9",
    background: "rgba(16, 94, 61, 0.42)",
    borderColor: "rgba(36, 214, 163, 0.45)",
  },
  review: {
    color: "#ffe8bd",
    background: "rgba(94, 63, 12, 0.42)",
    borderColor: "rgba(245, 165, 36, 0.45)",
  },
  warning: {
    color: "#ffd6a0",
    background: "rgba(120, 62, 12, 0.5)",
    borderColor: "rgba(251, 146, 60, 0.6)",
  },
  missing: {
    color: "#cbd5e1",
    background: "rgba(30, 41, 59, 0.6)",
    borderColor: "rgba(100, 116, 139, 0.5)",
  },
};

const EVIDENCE_NOTE_STYLE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  width: "fit-content",
  maxWidth: "100%",
  marginTop: 4,
  padding: "2px 8px",
  borderRadius: 999,
  border: "1px solid",
  fontSize: "0.66rem",
  fontWeight: 650,
  lineHeight: 1.35,
  whiteSpace: "normal",
  gridColumn: "1 / -1",
};

export function GovernedDataBadge({
  tier,
  label,
  evidence,
  showStoryReview = true,
}: {
  tier?: string;
  label?: string;
  evidence?: ProductEvidenceStatus | null;
  /** Hide the separate catalogue-grounded story marker when a caller already states it. */
  showStoryReview?: boolean;
}) {
  const meta = governedBadgeMeta(tier, label);
  const storyUnreviewed = Boolean(evidence?.story?.unreviewed);
  const statusShowsStory = Boolean(
    storyUnreviewed && /catalogue-grounded/i.test(evidence?.label ?? ""),
  );
  return (
    <>
      <span className={`compare-native-governance-badge ${meta.className}`} title={`Data source: ${meta.text}`}>
        {meta.text}
      </span>
      {evidence ? (
        <span
          className="compare-native-governance-evidence"
          style={{ ...EVIDENCE_NOTE_STYLE, ...EVIDENCE_TONE_STYLE[evidence.tone] }}
          data-evidence-state={evidence.state}
          data-evidence-story={statusShowsStory ? "catalogue-grounded" : undefined}
          title={evidence.detail}
        >
          {evidence.label}
        </span>
      ) : null}
      {showStoryReview && storyUnreviewed && !statusShowsStory ? (
        <span
          className="compare-native-governance-story"
          style={{ ...EVIDENCE_NOTE_STYLE, ...EVIDENCE_TONE_STYLE.review }}
          data-evidence-story="catalogue-grounded"
          title={evidence?.story?.detail}
        >
          {evidence?.story?.label}
        </span>
      ) : null}
    </>
  );
}
