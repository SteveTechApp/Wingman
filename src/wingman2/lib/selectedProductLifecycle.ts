import { resolveProductLifecycle, type ProductLifecycle } from "./wyrestormProductLifecycle";

export type RetiredSelectedProduct = {
  sku: string;
  lifecycle: ProductLifecycle;
  /** The current, recommendable SKU that replaces this product, when one exists. */
  successor?: { sku: string; lifecycle: ProductLifecycle };
};

/** True when the lifecycle record says this product cannot be quoted today. */
export function lifecycleCannotBeQuoted(lifecycle: ProductLifecycle): boolean {
  return (
    lifecycle.status === "discontinued" ||
    lifecycle.status === "do-not-spec" ||
    lifecycle.adminBlocked ||
    Boolean(lifecycle.supersededBy?.trim())
  );
}

/**
 * A selected product the lifecycle record says must not be quoted: superseded,
 * discontinued, do-not-spec or admin-blocked. Cables and unverified SKUs are
 * not retired by this rule.
 */
export function retiredSelectedProduct(sku: string): RetiredSelectedProduct | null {
  const cleaned = String(sku ?? "").trim();
  if (!cleaned) return null;
  const lifecycle = resolveProductLifecycle(cleaned);
  const supersededBy = lifecycle.supersededBy?.trim() ?? "";
  if (!lifecycleCannotBeQuoted(lifecycle)) return null;

  if (supersededBy) {
    const successorLifecycle = resolveProductLifecycle(supersededBy);
    if (successorLifecycle.recommendable) {
      return {
        sku: cleaned,
        lifecycle,
        successor: { sku: supersededBy, lifecycle: successorLifecycle },
      };
    }
  }
  return { sku: cleaned, lifecycle };
}
