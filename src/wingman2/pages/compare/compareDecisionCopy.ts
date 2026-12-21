/**
 * What a governed decision is called, and how its tone is drawn.
 *
 * A governed decision reaches the cards as a decision type; this module is the
 * one place that turns it into the label, the icon and the button tone, plus the
 * endpoint role and transport class the governed run resolves from a profile.
 */
import {
  type CompareDecisionType,
  type CompareEndpointRole,
  type CompareTransportClass,
  type CompetitorMatchDecision,
} from "../../lib/competitorMatchDecisionLedger";
import { classifyCompareTransport, classifyEndpointRole } from "../../lib/compareRoleClassification";
import type { CompetitorProfile } from "./compareTypes";

export function governedEndpointRole(profile: CompetitorProfile): CompareEndpointRole {
  return classifyEndpointRole(
    { role: profile.role, productClass: profile.productClass },
    "profile",
  );
}

export function governedTransportClass(profile: CompetitorProfile): CompareTransportClass {
  return classifyCompareTransport(profile, "profile");
}

export function governedDecisionIdPart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "unknown";
}

export function isGovernedEvidenceUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export type CompareDecisionTone = "good" | "partial" | "alternative" | "review" | "reject";

export function compareDecisionTone(decisionType?: CompareDecisionType | null): CompareDecisionTone {
  if (decisionType === "confirmed-equivalent") return "good";
  if (decisionType === "closest-technical-match") return "partial";
  if (decisionType === "architecture-alternative") return "alternative";
  if (decisionType === "no-suitable-match") return "reject";
  return "review";
}

export function compareDecisionIcon(decisionType?: CompareDecisionType | null): string {
  if (decisionType === "confirmed-equivalent") return "\u2713";
  if (decisionType === "closest-technical-match") return "\u2248";
  if (decisionType === "architecture-alternative") return "\u21C4";
  if (decisionType === "no-suitable-match") return "\u00D7";
  return "!";
}

export function compareDecisionButtonClass(
  decisionType: CompareDecisionType,
  existingDecision?: CompetitorMatchDecision | null,
): string {
  const isSelected = existingDecision?.decisionType === decisionType;

  if (!isSelected) {
    return "compare-decision-button compare-decision-button--neutral";
  }

  const tone = compareDecisionTone(decisionType);
  return `compare-decision-button compare-decision-button--${tone} is-selected`;
}
