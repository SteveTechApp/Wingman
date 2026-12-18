import type { RecommendationDecision } from "../../features/recommendations";

export function decisionTitle(decision: RecommendationDecision): string {
  const product = decision.product as Record<string, unknown>;
  const title = String(product.title ?? product.name ?? "").trim();
  return title || decision.sku;
}
