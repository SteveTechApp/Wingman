import { getGovernedTechnicalProfile } from "./governedProductTechnicalData";
import { getProductStoryProvenance } from "../data/storyProvenanceIndex";
import {
  PROFILE_CONFIRMATION_FAIL_AFTER_DAYS,
  PROFILE_CONFIRMATION_WARN_AFTER_DAYS,
  VERIFIED_EVIDENCE_FAIL_AFTER_DAYS,
  VERIFIED_EVIDENCE_WARN_AFTER_DAYS,
  profileEvidenceAgeDays,
} from "./governedConfirmationBacklog";

/**
 * Evidence age and review status for a product's sales-facing facts.
 *
 * A data-tier badge says where facts came from; this helper says how current
 * they are and whether a human has checked them. It reads the same clocks as
 * the governed confirmation gates: human-verified profiles use the evidence
 * freshness limits, and unconfirmed profiles use the confirmation aging limits.
 * A catalogue-grounded product story stays labelled as not yet spot-checked
 * until a person reviews it.
 */

export const CATALOGUE_GROUNDED_STORY_LABEL = "Catalogue-grounded story — not yet spot-checked";
const CATALOGUE_GROUNDED_TOP_LABEL = "Catalogue-grounded · not yet spot-checked";

export type ProductEvidenceState =
  | "verified-current"
  | "verified-stale"
  | "verified-expired"
  | "verified-undated"
  | "review-required"
  | "review-required-aging"
  | "review-required-overdue"
  | "review-required-undated"
  | "story-unreviewed"
  | "reviewed-story"
  | "missing";

export type ProductEvidenceTone = "verified" | "review" | "warning" | "missing";

export type ProductEvidenceProfile = {
  sku?: unknown;
  status?: unknown;
  verifiedBy?: unknown;
  evidence?: readonly unknown[];
};

export type ProductEvidenceStory = {
  provenance?: unknown;
};

export type ProductEvidenceStoryStatus = {
  provenance: "reviewed" | "catalogue-grounded";
  unreviewed: boolean;
  label: string;
  detail: string;
};

export type ProductEvidenceStatus = {
  state: ProductEvidenceState;
  tone: ProductEvidenceTone;
  label: string;
  detail: string;
  ageDays: number | null;
  reviewedOn?: string;
  verifiedBy?: string;
  sourceUrl?: string;
  /** Separate story-copy status so a verified profile does not hide an unreviewed story. */
  story?: ProductEvidenceStoryStatus;
};

type EvidenceEntry = {
  reviewedOn?: unknown;
  checkedAt?: unknown;
  sourceUrl?: unknown;
  reviewer?: unknown;
};

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function latestEvidence(profile: ProductEvidenceProfile): {
  reviewedOn?: string;
  sourceUrl?: string;
  reviewer?: string;
} {
  const entries = Array.isArray(profile.evidence) ? (profile.evidence as EvidenceEntry[]) : [];
  let bestDate = "";
  let sourceUrl: string | undefined;
  let reviewer: string | undefined;
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const date =
      text(entry.reviewedOn).slice(0, 10) ||
      text(entry.checkedAt).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (date >= bestDate) {
      bestDate = date;
      sourceUrl = text(entry.sourceUrl) || sourceUrl;
      reviewer = text(entry.reviewer) || reviewer;
    }
  }
  if (!bestDate) return {};
  return {
    reviewedOn: bestDate,
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(reviewer ? { reviewer } : {}),
  };
}

function storyStatusFor(story: ProductEvidenceStory | null | undefined): ProductEvidenceStoryStatus | undefined {
  if (!story || typeof story !== "object") return undefined;
  const unreviewed = story.provenance === "catalogue-grounded";
  if (unreviewed) {
    return {
      provenance: "catalogue-grounded",
      unreviewed: true,
      label: CATALOGUE_GROUNDED_STORY_LABEL,
      detail: "Story copy was generated from the official catalogue and has not been spot-checked by a person.",
    };
  }
  return {
    provenance: "reviewed",
    unreviewed: false,
    label: "Reviewed product story",
    detail: "Hand-authored and reviewed story copy.",
  };
}

function sourceSuffix(sourceUrl: string | undefined): string {
  return sourceUrl ? ` Source: ${sourceUrl}` : "";
}

/**
 * Resolve the review and freshness status from supplied records. Kept pure so
 * tests can pin every clock state without changing the date or data files.
 */
export function resolveProductEvidenceStatus(input: {
  profile?: ProductEvidenceProfile | null;
  story?: ProductEvidenceStory | null;
  now?: Date;
}): ProductEvidenceStatus {
  const now = input.now ?? new Date();
  const profile = input.profile ?? undefined;
  const story = storyStatusFor(input.story);
  const storySuffix = story?.unreviewed
    ? " The product story is catalogue-grounded and not yet spot-checked."
    : "";

  if (!profile) {
    if (story) {
      const unreviewed = story.unreviewed;
      return {
        state: unreviewed ? "story-unreviewed" : "reviewed-story",
        tone: "review",
        label: unreviewed ? CATALOGUE_GROUNDED_TOP_LABEL : "Reviewed story · no technical profile",
        detail: `No governed technical profile is recorded. ${story.detail}`,
        ageDays: null,
        story,
      };
    }
    return {
      state: "missing",
      tone: "missing",
      label: "Evidence not checked",
      detail: "No governed technical profile or product story is recorded for this SKU.",
      ageDays: null,
    };
  }

  const reviewed = latestEvidence(profile);
  const ageDays = profileEvidenceAgeDays(profile.evidence, now);
  const reviewedOn = reviewed.reviewedOn;
  const dateLabel = reviewedOn ?? "undated";
  const verifiedBy = text(profile.verifiedBy);
  const humanVerified = text(profile.status) === "verified" && Boolean(verifiedBy);

  if (humanVerified) {
    const base = {
      ageDays,
      ...(reviewedOn ? { reviewedOn } : {}),
      verifiedBy,
      ...(reviewed.sourceUrl ? { sourceUrl: reviewed.sourceUrl } : {}),
      ...(story ? { story } : {}),
    };
    if (ageDays === null) {
      return {
        ...base,
        state: "verified-undated",
        tone: "warning",
        label: "Verified · no check date",
        detail: `Human-confirmed by ${verifiedBy}, but the evidence record has no readable check date. Recheck the source before quoting.${storySuffix}${sourceSuffix(reviewed.sourceUrl)}`,
      };
    }
    if (ageDays >= VERIFIED_EVIDENCE_FAIL_AFTER_DAYS) {
      return {
        ...base,
        state: "verified-expired",
        tone: "warning",
        label: `Verified · check overdue (${dateLabel})`,
        detail: `Human-confirmed by ${verifiedBy}; last checked ${dateLabel} (${ageDays} days ago), past the ${VERIFIED_EVIDENCE_FAIL_AFTER_DAYS}-day limit. Recheck the source before quoting.${storySuffix}${sourceSuffix(reviewed.sourceUrl)}`,
      };
    }
    if (ageDays >= VERIFIED_EVIDENCE_WARN_AFTER_DAYS) {
      return {
        ...base,
        state: "verified-stale",
        tone: "review",
        label: `Verified · recheck due (${dateLabel})`,
        detail: `Human-confirmed by ${verifiedBy}; last checked ${dateLabel} (${ageDays} days ago), past the ${VERIFIED_EVIDENCE_WARN_AFTER_DAYS}-day refresh threshold.${storySuffix}${sourceSuffix(reviewed.sourceUrl)}`,
      };
    }
    return {
      ...base,
      state: "verified-current",
      tone: "verified",
      label: `Verified · checked ${dateLabel}`,
      detail: `Human-confirmed by ${verifiedBy}; last checked ${dateLabel} (${ageDays} days ago).${storySuffix}${sourceSuffix(reviewed.sourceUrl)}`,
    };
  }

  const base = {
    ageDays,
    ...(reviewedOn ? { reviewedOn } : {}),
    ...(reviewed.sourceUrl ? { sourceUrl: reviewed.sourceUrl } : {}),
    ...(story ? { story } : {}),
  };
  if (ageDays === null) {
    return {
      ...base,
      state: "review-required-undated",
      tone: "warning",
      label: "Review required · no check date",
      detail: `The technical profile is not human-confirmed and its evidence has no readable check date.${storySuffix}${sourceSuffix(reviewed.sourceUrl)}`,
    };
  }
  if (ageDays >= PROFILE_CONFIRMATION_FAIL_AFTER_DAYS) {
    return {
      ...base,
      state: "review-required-overdue",
      tone: "warning",
      label: `Review required · check overdue (${dateLabel})`,
      detail: `The technical profile is not human-confirmed; last checked ${dateLabel} (${ageDays} days ago), past the ${PROFILE_CONFIRMATION_FAIL_AFTER_DAYS}-day review limit.${storySuffix}${sourceSuffix(reviewed.sourceUrl)}`,
    };
  }
  if (ageDays >= PROFILE_CONFIRMATION_WARN_AFTER_DAYS) {
    return {
      ...base,
      state: "review-required-aging",
      tone: "review",
      label: `Review required · recheck due (${dateLabel})`,
      detail: `The technical profile is not human-confirmed; last checked ${dateLabel} (${ageDays} days ago), past the ${PROFILE_CONFIRMATION_WARN_AFTER_DAYS}-day review threshold.${storySuffix}${sourceSuffix(reviewed.sourceUrl)}`,
    };
  }
  return {
    ...base,
    state: "review-required",
    tone: "review",
    label: `Review required · checked ${dateLabel}`,
    detail: `The technical profile is not human-confirmed; last checked ${dateLabel} (${ageDays} days ago).${storySuffix}${sourceSuffix(reviewed.sourceUrl)}`,
  };
}

/** Convenience lookup for a SKU from the governed profiles and product stories. */
export function productEvidenceStatus(sku: string, now: Date = new Date()): ProductEvidenceStatus {
  const profile = getGovernedTechnicalProfile(sku);
  const provenance = getProductStoryProvenance(sku);
  const story = provenance ? { provenance } : undefined;
  return resolveProductEvidenceStatus({ profile, story, now });
}
