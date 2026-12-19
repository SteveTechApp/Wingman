import { describe, expect, it } from "vitest";
import { enrichProduct } from "./enrich-wyrestorm-product-intelligence.mjs";

function switchProduct(sku, description) {
  return {
    id: sku,
    sku,
    brand: "WyreStorm",
    vendorType: "wyrestorm",
    name: `Netgear Pre-configured Switch ${sku}`,
    title: `Netgear Pre-configured Switch ${sku}`,
    description,
    summary: description,
    category: "Network Switch",
    family: "NetworkHD AVoIP",
    url: `https://www.wyrestorm.com/product/${sku.toLowerCase()}/`,
    features: [],
    featureTags: [],
    tags: [],
    capabilities: [],
    searchTerms: [],
  };
}

function enrichSwitch(sku, description) {
  const product = switchProduct(sku, description);
  return enrichProduct(product, {
    url: product.url,
    status: "offline",
    lines: [],
    technicalLines: [],
    featureEvidenceLines: [],
  });
}

function assertNonPoe(record) {
  expect(record.technicalProfile.signalDomains).not.toContain("Power");
  expect(record.technicalProfile.features.some(({ id }) => id === "poe")).toBe(false);
  expect(record.technicalProfile.power.poe).toBe(false);
  expect(record.technicalProfile.network.powerOverNetwork).not.toContain("PoE");
  for (const field of ["features", "featureTags", "tags"]) {
    expect(record[field], field).not.toContain("PoE / PoH / PoC");
  }
}

describe("enrichment generator PoE negation", () => {
  it.each([
    ["non PoE", "24x10G non PoE, 4xSFP+(shared) ports"],
    ["no PoE", "24x10G copper ports with no PoE support"],
    ["PoE: No", "24x10G copper ports; PoE: No"],
  ])("keeps a switch described as '%s' out of the Power domain", (_label, facts) => {
    const record = enrichSwitch("M4300-NONPOE-TEST", `Pre-configured 10G AV over IP switch with ${facts}.`);
    assertNonPoe(record);
  });

  it("keeps the Power domain on a real PoE switch", () => {
    const record = enrichSwitch(
      "M4250-GSM4212PX-10P",
      "Pre-configured 1G AV over IP switch with 8x 1G PoE+ 240W, 2x 1G and 2xSFP+ ports.",
    );
    expect(record.technicalProfile.signalDomains).toContain("Power");
    expect(record.technicalProfile.features.some(({ id }) => id === "poe")).toBe(true);
    expect(record.technicalProfile.power.poe).toBe(true);
    expect(record.technicalProfile.network.powerOverNetwork).toContain("PoE");
    expect(record.features).toContain("PoE / PoH / PoC");
  });
});
