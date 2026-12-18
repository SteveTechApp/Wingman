import { describe, expect, it } from "vitest";
import {
  PRODUCT_POSITIONING_CARDS,
  getBestProductPositioningCardForSku,
  getProductPositioningCardBySku,
} from "./productPositioningCards";

describe("product positioning cards", () => {
  it("keeps every card SKU unique", () => {
    const skus = PRODUCT_POSITIONING_CARDS.map((card) => card.sku.toUpperCase());
    const duplicates = skus.filter((sku, index) => skus.indexOf(sku) !== index);
    expect(duplicates).toEqual([]);
    expect(new Set(skus).size).toBe(PRODUCT_POSITIONING_CARDS.length);
  });

  it("keeps one accurate card each for the repaired presentation SKUs", () => {
    const sw640 = PRODUCT_POSITIONING_CARDS.filter((card) => /^SW-620L-TX-W$|^SW-640L-TX-W$/.test(card.sku));
    expect(sw640.map((card) => card.sku)).toEqual(["SW-620L-TX-W", "SW-640L-TX-W"]);
    expect(PRODUCT_POSITIONING_CARDS.filter((card) => card.sku === "APO-DG2")).toHaveLength(1);
    expect(PRODUCT_POSITIONING_CARDS.some((card) => card.sku === "SW-640-TX-W")).toBe(false);
    expect(getProductPositioningCardBySku("SW-640L-TX-W")?.sku).toBe("SW-640L-TX-W");
    expect(getBestProductPositioningCardForSku("SW-640L-TX-W")?.sku).toBe("SW-640L-TX-W");
  });
});
