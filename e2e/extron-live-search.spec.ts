import { expect, test } from "@playwright/test";
import type { CompetitorMatchResponse } from "../src/wingman2/api/wingmanApi";

const cases = [
  {
    model: "DTP3 T 301",
    productClass: "Extron DTP extender",
    transport: "Extron DTP twisted-pair AV",
    source: "https://media.extron.com/public/download/files/brochure/dtp3_t_301_revA2.pdf",
  },
  {
    model: "DTP3 T 202",
    productClass: "HDBaseT extender",
    transport: "HDBaseT",
    source: "https://www.extron.com/product/dtp3t202",
  },
];

for (const { model, productClass, transport, source } of cases) {
  test(`live search classifies Extron ${model} as ${productClass}`, async ({ page }) => {
    // Replay the manufacturer lookup response, keeping the UI and its local
    // classification real without contacting Extron in PR CI.
    const result = {
      ok: true,
      competitor_lookup_mode: "live",
      resolved_competitor_url: source,
      competitor_product: {
        manufacturer: "Extron",
        model,
        title: model,
        category: "Transmitter",
        role: "Transmitter",
        comparisonDomain: "EXTENDER",
        transport,
      },
    } satisfies CompetitorMatchResponse;
    await page.route("**/api/competitor/resolveMatch", (route) => route.fulfill({ json: result }));

    await page.goto("/wingman/compare");
    await page.getByPlaceholder("Type competitor manufacturer").fill("Extron");
    await page.getByRole("option", { name: "Extron", exact: true }).click();
    await page.getByPlaceholder("Type competitor model / SKU").fill(model);

    const lookup = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/api/competitor/resolveMatch" &&
      response.request().method() === "POST"
    );
    await page.getByRole("button", { name: "Search manufacturer live" }).click();
    const response = await lookup;
    expect(response.request().postDataJSON()).toMatchObject({
      manufacturer: "Extron",
      model,
      preferLive: true,
    });

    const criteria = page.getByLabel("Primary search criteria");
    await expect(criteria.getByText(`Product class: ${productClass}`, { exact: true })).toBeVisible();
    await expect(criteria.getByText(`Transport: ${transport}`, { exact: true })).toBeVisible();
    await expect(page.getByText("Live lookup complete", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open researched source" })).toHaveAttribute("href", source);
  });
}
