import { describe, expect, it, vi } from "vitest";

import { __liveLookupTest, scanOfficialProduct } from "./live-lookup.mjs";
import { manufacturerSourceFilter } from "../catalog/manufacturer-sources.mjs";

const { buildReturnRecord, extractCandidateLinks, normalizeAllowedProductUrl, sourceAuthority } = __liveLookupTest;

describe("competitor live lookup evidence boundaries", () => {
  it("skips reseller sources, different-model suffixes, and redirects away from the manufacturer", async () => {
    const fetchPage = vi.fn(async (url) => String(url).includes("support.atlona.com")
      ? new Response(null, { status: 302, headers: { location: "https://www.extron.com/not-atlona" } })
      : new Response(`<title>Atlona AT-OME-CS31-SA-C</title><p>${"4K HDMI inputs and outputs. ".repeat(30)}</p>`, { headers: { "content-type": "text/html" } }));
    vi.stubGlobal("fetch", fetchPage);
    try {
      const result = await scanOfficialProduct({
        manufacturer: "Atlona", model: "AT-OME-CS31-SA", acceptsUrl: manufacturerSourceFilter("Atlona"),
        sourceUrls: ["https://www.bhphotovideo.com/product/at-ome-cs31-sa/", "https://support.atlona.com/product/at-ome-cs31-sa/", "https://atlona.com/product/at-ome-cs31-sa-c/"],
      });
      expect(result).toBeNull();
      expect(fetchPage.mock.calls.every(([url]) => new URL(url).hostname.endsWith("atlona.com"))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not use an encoder and decoder V2 page to refresh the original encoder", async () => {
    const fetchPage = vi.fn(async (url) => String(url).endsWith("/nhd-500-tx/")
      ? new Response(null, { status: 301, headers: { location: "/product/nhd-500-tx-rx-v2/" } })
      : new Response(`<title>WyreStorm NHD-500-TX/RX V2</title><p>${"4K HDMI inputs and outputs. ".repeat(30)}</p>`, { headers: { "content-type": "text/html" } }));
    vi.stubGlobal("fetch", fetchPage);
    try {
      expect(await scanOfficialProduct({
        manufacturer: "WyreStorm", model: "NHD-500-TX", acceptsUrl: manufacturerSourceFilter("WyreStorm"),
        sourceUrls: ["https://www.wyrestorm.com/product/nhd-500-tx/"],
      })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("unwraps an exact-SKU DuckDuckGo result into an allowed reseller page", () => {
    const destination = "https://www.bhphotovideo.com/c/product/123/blustream-sw41ab-v2.html";
    const html = `<a href="https://duckduckgo.com/l/?uddg=${encodeURIComponent(destination)}">SW41AB-V2</a>`;

    expect(extractCandidateLinks(html, "https://html.duckduckgo.com/html/", "SW41AB-V2"))
      .toContain(destination);
  });

  it("rejects unapproved destinations even when a search result names the SKU", () => {
    expect(normalizeAllowedProductUrl("https://example.invalid/products/TP-580T", "TP-580T"))
      .toBe("");
  });

  it("keeps discovery and community pages below specification evidence", () => {
    expect(sourceAuthority("https://www.bing.com/search?q=TP-580T", "bing-search").tier).toBe(5);
    expect(sourceAuthority("https://www.reddit.com/r/CommercialAV/comments/example", "reddit-search").tier).toBe(4);
    expect(sourceAuthority("https://www.manualslib.com/manual/123/Kramer-TP-580T.html", "discovered-product-link").tier).toBe(2);
  });

  it("rejects a generic technical PDF whose display title was synthesized from the requested model", () => {
    const genericText = `${"HDMI inputs outputs resolution technical specifications. ".repeat(20)} Generic matrix switcher.`;
    const result = buildReturnRecord({
      manufacturer: "Example",
      model: "REQUESTED-SKU-123",
      productUrl: "",
      pages: [{
        ok: true,
        url: "https://www.manualslib.com/download/generic-matrix-datasheet.pdf",
        kind: "discovered-product-link",
        title: "REQUESTED-SKU-123 technical document",
        identityTitle: "",
        text: genericText,
        score: 100,
      }],
      attempts: [],
    });

    expect(result.ok).toBe(false);
    expect(result.sourceUrls).toEqual([]);
  });

  it("accepts PDF metadata as model identity evidence", () => {
    const text = "HDMI inputs outputs resolution technical specifications. ".repeat(20);
    const result = buildReturnRecord({
      manufacturer: "Example",
      model: "REQUESTED-SKU-123",
      productUrl: "",
      pages: [{
        ok: true,
        url: "https://www.manualslib.com/download/product-datasheet.pdf",
        kind: "discovered-product-link",
        title: "REQUESTED-SKU-123 Datasheet",
        identityTitle: "REQUESTED-SKU-123 Datasheet",
        text,
        score: 100,
      }],
      attempts: [],
    });

    expect(result.ok).toBe(true);
    expect(result.sourceUrls).toHaveLength(1);
  });
});
