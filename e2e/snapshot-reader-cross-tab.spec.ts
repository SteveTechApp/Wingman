/**
 * Cross-tab regression for the read-only project snapshot reader.
 *
 * One tab sits on Compare with an inbound project and saved-snapshot link and
 * warms the product-selector deal-outcome cache. The other tab changes that
 * project: saves a comparison run with the snapshot id, then records a won
 * outcome with a selected product.
 *
 * The first tab receives browser storage events from the second tab. Compare
 * must restore the newly saved snapshot and show the updated saved-comparison
 * count without a reload, and the selector must rebuild its cached deal
 * outcomes so the won product scores higher on the next selection call.
 *
 * Run: npx playwright test e2e/snapshot-reader-cross-tab.spec.ts --project=chromium
 */
import { expect, test, type Page } from "@playwright/test";

const PROJECT_STORE_KEY = "wingman-project-store-v1";
const PROJECT_ID = "snapshot-reader-cross-tab-project";
const SAVED_RUN_ID = "snapshot-reader-cross-tab-run";
const SEEDED_AT = "2026-12-22T12:00:00.000Z";

const SEEDED_PROJECT = {
  id: PROJECT_ID,
  name: "Cross-tab Compare Project",
  owner: "Rep",
  stage: "Competitor Compare",
  status: "alternative",
  updated: "Just now",
  resumeTo: "/wingman/compare",
  createdAt: SEEDED_AT,
  updatedAt: SEEDED_AT,
  workflow: {
    source: "Competitor Compare",
    lastStep: "Compare opened",
    nextRoute: "/wingman/projects",
    updatedAt: SEEDED_AT,
  },
};

async function readSelectorState(page: Page) {
  return page.evaluate(async () => {
    const engine = await import("/src/wingman2/lib/productSelectorEngine.ts");
    const snapshotReader = await import("/src/wingman2/lib/storeSnapshotReader.ts");
    const products = [
      {
        sku: "NHD-500-TX",
        name: "NetworkHD 500 Series 4K Encoder",
        family: "NetworkHD 500",
        category: "AV over IP",
        description: "1GbE source-side encoder transmitter for NetworkHD 500 systems.",
        tags: ["NetworkHD", "500", "encoder", "transmitter", "AVoIP"],
      },
      {
        sku: "NHD-500-RX",
        name: "NetworkHD 500 Series 4K Decoder",
        family: "NetworkHD 500",
        category: "AV over IP",
        description: "1GbE display-side decoder receiver for NetworkHD 500 systems.",
        tags: ["NetworkHD", "500", "decoder", "receiver", "AVoIP"],
      },
    ];
    const decisions = engine.selectWingmanProducts(products, {
      mode: "finder",
      query: "NetworkHD 500",
    });
    const target = decisions.find((decision) => decision.sku === "NHD-500-TX");
    return {
      revision: snapshotReader.projectSnapshotRevision(),
      score: target?.score ?? null,
    };
  });
}

test("Compare and the product-selector cache refresh across tabs when a project changes", async ({
  page: writerTab,
}) => {
  await writerTab.goto("/wingman");
  await writerTab.evaluate(
    ({ key, project }) => {
      window.localStorage.clear();
      window.sessionStorage.clear();
      window.localStorage.setItem(
        key,
        JSON.stringify({ activeProjectId: project.id, projects: [project], proposalDrafts: [] }),
      );
    },
    { key: PROJECT_STORE_KEY, project: SEEDED_PROJECT },
  );
  await writerTab.reload();

  const compareTab = await writerTab.context().newPage();
  await compareTab.goto(
    `/wingman/compare?brand=Crestron&sku=DM-NVX-350&projectId=${PROJECT_ID}&snapshotId=${SAVED_RUN_ID}`,
    { waitUntil: "domcontentloaded" },
  );
  await expect(compareTab.locator('[data-wingman-page="compare"]')).toBeVisible({ timeout: 30_000 });
  await expect(compareTab.getByTestId("compare-result")).toBeVisible({ timeout: 30_000 });
  await expect(compareTab.getByText("0 saved comparisons in the current project.")).toBeVisible({
    timeout: 30_000,
  });
  await expect(compareTab.locator('[aria-label="Saved comparison snapshot"]')).toHaveCount(0);
  await expect(compareTab.getByTestId("compare-review-history")).toHaveCount(0);
  await compareTab.evaluate(() => {
    (window as Window & { __snapshotReaderTabMarker?: string }).__snapshotReaderTabMarker = "still-open";
  });

  // Import the project feature explicitly so its live store reader is
  // registered before the baseline revision is read. The selector call warms
  // the per-SKU deal-outcome cache at the seeded project state (no outcomes).
  await compareTab.evaluate(async () => {
    await import("/src/wingman2/features/projects/index.ts");
  });
  const before = await readSelectorState(compareTab);
  expect(before.score, "selector must score the seeded product").not.toBeNull();

  // Change the project from the other tab: save a comparison run carrying the
  // snapshot id Compare is watching.
  await writerTab.evaluate(
    async ({ projectId, runId }) => {
      const projects = await import("/src/wingman2/features/projects/index.ts");
      if (projects.readProjectStore().activeProjectId !== projectId) {
        throw new Error("The seeded project must be active before saving a compare run.");
      }
      projects.saveCompareRunToProject({
        id: runId,
        competitorBrand: "Crestron",
        competitorSku: "DM-NVX-350",
        wyrestormSku: "NHD-500-TX",
        wyrestormTitle: "NetworkHD 500 Series 4K Encoder",
        mode: "saved-history",
        summary: "Cross-tab saved comparison snapshot",
        matchScore: 82,
        matchType: "GOOD MATCH",
        confidence: "Strong",
        evidence: ["Saved from the writer tab"],
        warnings: ["Confirm cable reach"],
        source: "Compare saved history",
      });
    },
    { projectId: PROJECT_ID, runId: SAVED_RUN_ID },
  );

  const snapshotSection = compareTab.locator('[aria-label="Saved comparison snapshot"]');
  await expect(snapshotSection).toBeVisible({ timeout: 15_000 });
  await expect(compareTab.getByText("1 saved comparison in the current project.")).toBeVisible();
  await expect(
    compareTab.getByText("Restored snapshot v1. Saved history was not changed.", { exact: true }),
  ).toBeVisible();
  await expect(snapshotSection).toContainText("Crestron DM-NVX-350");
  await expect(snapshotSection).toContainText("NHD-500-TX — NetworkHD 500 Series 4K Encoder");
  await expect(snapshotSection).toContainText("GOOD MATCH");
  await expect(snapshotSection).toContainText("Strong");
  await expect(snapshotSection).toContainText("Cross-tab saved comparison snapshot");
  await expect(snapshotSection).toContainText("Saved from the writer tab");
  await expect(snapshotSection).toContainText("Confirm cable reach");
  await expect(compareTab.getByTestId("compare-review-history")).toBeVisible();

  // The storage event bumped the snapshot revision; a selector call rebuilds
  // the cache from the new project, which still has no deal outcome yet.
  const afterSnapshot = await readSelectorState(compareTab);
  expect(afterSnapshot.revision, "storage event must bump the snapshot revision").toBeGreaterThan(
    before.revision,
  );
  expect(afterSnapshot.score, "a saved compare run alone must not change the product score").toBe(
    before.score,
  );

  // Change the same project in the other tab again through the real project
  // commands: select the product, then record a won outcome that names it.
  await writerTab.evaluate(
    async ({ projectId }) => {
      const projects = await import("/src/wingman2/features/projects/index.ts");
      projects.saveProductSelectionToProject(projectId, {
        sku: "NHD-500-TX",
        title: "NetworkHD 500 Series 4K Encoder",
        status: "alternative",
        addedAt: new Date().toISOString(),
        source: "Recommendations",
      });
      projects.saveDealOutcome(projectId, "won", "Won with NetworkHD 500 after the cross-tab refresh test");
    },
    { projectId: PROJECT_ID },
  );

  await expect
    .poll(async () => (await readSelectorState(compareTab)).revision, { timeout: 15_000 })
    .toBeGreaterThan(afterSnapshot.revision);
  const afterOutcome = await readSelectorState(compareTab);
  expect(afterOutcome.score, "the cached deal outcome must refresh across tabs").toBe(
    before.score + 25,
  );
  expect(
    await compareTab.evaluate(
      () => (window as Window & { __snapshotReaderTabMarker?: string }).__snapshotReaderTabMarker,
    ),
    "the Compare tab must refresh in place, not reload",
  ).toBe("still-open");
});
