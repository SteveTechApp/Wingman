// Detects missing complementary products in a BOM and suggests additions
// to complete the system design. Used by the "Complete this system" panel
// on the Recommendations page.
//
// Pairings and completeness rules live in wyrestormSolutionKnowledge.ts so the
// same documented combinations drive Finder guidance, Guru answers and the BOM
// checks.

import type { StoredProductSelection } from "../data/projectStore";
import { auditSolutionCombination, type CombinationAuditCategory } from "./wyrestormSolutionKnowledge";

export type BundleSuggestion = {
  /** SKU to suggest adding. */
  sku: string;
  /** Human-readable product name. */
  name: string;
  /** Why this product is needed. */
  reason: string;
  /** Recommended quantity when more than one unit is needed. */
  quantity?: number;
  /** Severity: blocker = system won't work without it, warning = may be needed. */
  severity: "blocker" | "warning";
  /** The SKU this suggestion is paired with. */
  pairedWith?: string;
  /** Category for grouping suggestions. */
  category: "signal-path" | "uc-completeness" | "audio" | "control" | "cable";
  /** False for a compatibility check that has no single SKU to add. */
  actionable?: boolean;
};

function bundleCategory(category: CombinationAuditCategory): BundleSuggestion["category"] {
  if (category === "uc-completeness") return "uc-completeness";
  if (category === "audio") return "audio";
  if (category === "control") return "control";
  return "signal-path";
}

export function suggestComplementaryProducts(
  products: StoredProductSelection[],
  requirementText?: string,
  counts: { sourceCount?: number | null; displayCount?: number | null } = {},
): BundleSuggestion[] {
  const issues = auditSolutionCombination(products, {
    requirementText,
    sourceCount: counts.sourceCount,
    displayCount: counts.displayCount,
  });
  const seen = new Set<string>();
  const suggestions: BundleSuggestion[] = [];

  for (const issue of issues) {
    const add = issue.suggestion;
    const sku = add?.sku ?? issue.skus[0] ?? "CHECK";
    const key = `${sku}|${add?.pairedWith ?? ""}|${add ? "add" : issue.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    suggestions.push({
      sku,
      name: add?.name ?? "Compatibility check",
      reason: add?.reason ?? issue.message,
      ...(add?.quantity && add.quantity > 1 ? { quantity: add.quantity } : {}),
      severity: issue.severity,
      ...(add?.pairedWith ? { pairedWith: add.pairedWith } : {}),
      category: bundleCategory(issue.category),
      actionable: Boolean(add),
    });
  }

  return suggestions;
}
