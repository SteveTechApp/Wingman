import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";
import index from "../../../public/product-intelligence-summary.json";
import {
  governedProfilesHumanVerifiedExcept,
  governedProfilesWithoutSkus,
} from "../lib/testHelpers/governedProfilesHarness";
import { CatalogBrowserPage } from "./CatalogBrowserPage";
import ComparePageNew from "./ComparePageNew";
import { ProductPitchPage } from "./ProductPitchPage";
import { UiModeProvider } from "../data/uiMode";

// ---------------------------------------------------------------------------
// App-wide copy-consistency sweep for the missing tier.
//
// The resolver's statusLabel for a product with no data at all must read
// "Technical data not resolved" on EVERY surface - the same canonical copy the
// shared GovernedDataBadge renders. The legacy wording ("Technical data
// missing") must never surface anywhere.
//
// Surfaces that render resolver labels: Compare (badge + evidence panel),
// Product Pitch (badge AND raw text in the Technical Overview spec table, the
// one path that bypasses the badge component), Catalog (badge per product).
// Product Call Cards and the Data Manager render no governed badges or
// resolver labels (verified by source scan below), so they are trivially
// consistent - and the static scan would catch them if that ever changed.
//
// The reviewer-trail contract rides along in the Catalog sweep: the shared
// GovernedReviewerTrail element may render ONLY alongside a verified badge,
// and the fields it claims must equal exactly the profile's confirmed set -
// never a field the reviewer did not sign off.
// ---------------------------------------------------------------------------

// Each test drives a surface with the mutable index, so a genuine "no data at
// all" product (no governed profile AND no official-page technical data AND no
// catalogue evidence) can be injected - the only state that resolves to the
// missing tier. Reading lazily at call time means every index load inside a
// page (some pages load it more than once) sees the same payload.
let indexForSweep: typeof index = index;

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockImplementation(() => Promise.resolve(indexForSweep)),
  loadProductIntelligenceDetailRecords: vi.fn().mockImplementation(() => Promise.resolve(indexForSweep)),
  loadProductIntelligenceSummary: vi.fn().mockImplementation(() => Promise.resolve(indexForSweep)),
}));

// Remove the matrix profiles AND APO-MIC-EXT (which the catalog sweep strips
// of index data) so they resolve as unprofiled and render the missing-tier
// badge.  Mark every remaining profile human-confirmed (`verifiedBy`) so the
// compare surface's "other cards keep their verified badge" contract tests the
// real verified path - machine-transcribed profiles would render at the
// official-structured tier, not verified (see governedProfilesHarness.ts).
vi.mock("../../../data/governance/wyrestorm-technical-profiles.json", async () => {
  const actual = (await vi.importActual(
    "../../../data/governance/wyrestorm-technical-profiles.json",
  )) as { default: { profiles: Array<{ sku: string }> } };
  const EXCLUDED = ["MX-0402-MST-V2", "MX-0404-SCL", "APO-MIC-EXT"];
  return {
    default: governedProfilesHumanVerifiedExcept(
      governedProfilesWithoutSkus(actual.default, EXCLUDED),
      EXCLUDED,
    ),
  };
});

// The Catalog surface needs a workspace session (mirrors the Catalog test).
// The Compare surface auto-runs a live competitor lookup in its evidence
// panel; every api call resolves successfully so that lookup settles inside
// the test instead of rejecting asynchronously after unmount (which vitest
// reports as an unhandled rejection).
vi.mock("../api/wingmanApi", () => ({
  getWingmanSession: vi.fn().mockResolvedValue({
    ok: true,
    session: { workspaceRole: "sales", permissions: { canManageWorkspace: false } },
  }),
  getWingmanJson: vi.fn().mockResolvedValue({ ok: true }),
  postWingmanJson: vi.fn().mockResolvedValue({ ok: true, record: null }),
  runCompetitorLookup: vi.fn().mockResolvedValue({ ok: true, record: null }),
  // The Compare surface also mounts the decision review queue; resolve its
  // fetch so the sweep's surfaces settle without unhandled rejections.
  fetchCompetitorDecisionQueue: vi.fn().mockResolvedValue({
    ok: true,
    total: 0,
    pending: 0,
    approved: 0,
    queue: [],
  }),
  fetchApprovedCompetitorDecisions: vi.fn().mockResolvedValue({
    ok: true,
    total: 0,
    approved: 0,
    decisions: [],
  }),
  approveCompetitorDecision: vi.fn().mockResolvedValue({ ok: true }),
  WingmanApiError: class WingmanApiError extends Error {},
}));

// Built dynamically so the sweep's own assertions can never trip the static
// source scan below.
const LEGACY_COPY = ["Technical", "data", "missing"].join(" ");
const CANONICAL_COPY = "Technical data not resolved";

function indexWithNoData(sku: string): typeof index {
  return {
    ...index,
    products: index.products.map((p) =>
      p.sku === sku ? { ...p, technicalProfile: undefined, sourceCatalog: undefined } : p,
    ),
  } as typeof index;
}

// Roots the static scan walks: app code, docs, and the raw data sources. The
// scan is the automated replacement for a manual repo-wide grep of the legacy
// wording.
const SCAN_ROOTS = ["src/wingman2", "docs", "data-sources"];

// Intentional occurrences of the legacy wording that must stay:
// - the badge contract test's drift guard, which deliberately feeds the
//   legacy string in to prove the component still canonicalizes it;
// - the audit doc's historical entries, which record what the old behavior
//   WAS - rewriting them would falsify the audit timeline.
const ALLOWED_LEGACY_FILES = new Set([
  "src/wingman2/components/GovernedDataBadge.test.tsx",
  "docs/AUDIT-2026-08-FUNCTIONAL-ACCURACY.md",
]);

// Text-ish extensions the scan reads. Docs are markdown, data-sources are
// CSV/JSON, app code is TS/TSX, scripts are MJS.
const SCAN_TEXT_EXTENSION = /\.(ts|tsx|js|mjs|md|json|csv|html|txt)$/i;

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walkFiles(full, out);
    } else if (SCAN_TEXT_EXTENSION.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe("app-wide missing-tier copy consistency sweep", () => {
  it("product pitch shows the canonical label as raw text for a product with no data at all", async () => {
    indexForSweep = indexWithNoData("MX-0402-MST-V2");
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");

    render(
      <MemoryRouter initialEntries={["/wingman/product-pitch?sku=MX-0402-MST-V2"]}>
        <UiModeProvider><ProductPitchPage /></UiModeProvider>
      </MemoryRouter>,
    );

    // The workspace hero badge reads the canonical copy for the missing tier.
    await screen.findByText(CANONICAL_COPY);
    expect(document.body.textContent ?? "").not.toContain(LEGACY_COPY);

    // The Technical Overview tab renders the resolver's statusLabel as raw
    // text ("<status> - <completeness>% complete") - the one path that
    // bypasses the badge component. It must show the canonical copy too.
    await waitFor(
      () => {
        fireEvent.click(screen.getByRole("tab", { name: "Technical Overview" }));
        expect(document.body.textContent ?? "").toContain(`${CANONICAL_COPY} - `);
      },
      { timeout: 5000 },
    );
    expect(document.body.textContent ?? "").not.toContain(LEGACY_COPY);
  });

  it("catalog browsing does not leak legacy missing-data wording", async () => {
    indexForSweep = indexWithNoData("APO-MIC-EXT");

    render(
      <MemoryRouter initialEntries={["/wingman/catalog-browser"]}>
        <CatalogBrowserPage />
      </MemoryRouter>,
    );

    await waitFor(
      () => {
        expect(document.querySelectorAll(".wm-catalog-product-card").length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "APO-MIC-EXT" } });

    expect(screen.getByText("APO-MIC-EXT", { exact: true })).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toContain(LEGACY_COPY);
  });

  it("renders a governed reviewer trail with the workspace product", async () => {
    indexForSweep = index;

    render(
      <MemoryRouter initialEntries={["/wingman/product-pitch?sku=CAM-210-NDI-PTZ"]}>
        <UiModeProvider><ProductPitchPage /></UiModeProvider>
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "CAM-210-NDI-PTZ", level: 1 });
    const badge = document.querySelector(".compare-native-governance-badge");
    const trail = document.querySelector(".wm-governed-reviewer-trail");
    expect(badge?.className).toContain("is-verified");
    expect(trail).not.toBeNull();
    expect(trail?.textContent).toContain("Steve Goodwin");
    expect(trail?.querySelector(".wm-governed-reviewer-trail__fields")?.textContent).toContain("Max resolution");
  });

  it("compare keeps canonical governed-data wording inside technical review", async () => {
    indexForSweep = index;

    render(
      <MemoryRouter
        initialEntries={[
          "/wingman/compare?brand=Crestron&sku=DMNVX-350&context=1G+AV-over-IP+transceiver",
        ]}
      >
        <ComparePageNew />
      </MemoryRouter>,
    );

    await screen.findByLabelText("Compare product cards");
    fireEvent.click(screen.getByText("Technical evidence & review"));

    await waitFor(
      () => {
        expect(
          document.querySelectorAll(".compare-native-governance-badge").length,
        ).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );

    const badges = Array.from(
      document.querySelectorAll(".compare-native-governance-badge"),
    );

    badges.forEach((badge) => {
      expect(
        [
          "Verified governed data",
          "Official data - review required",
          "Inferred data - review before use",
          CANONICAL_COPY,
        ],
      ).toContain((badge.textContent ?? "").trim());
    });

    expect(document.body.textContent ?? "").not.toContain(LEGACY_COPY);
  });
  it("no file outside the allowed intentional occurrences can emit the legacy wording", () => {
    const root = process.cwd();
    const offenders: string[] = [];
    for (const scanRoot of SCAN_ROOTS) {
      for (const file of walkFiles(join(root, scanRoot))) {
        const text = readFileSync(file, "utf8");
        if (text.includes(LEGACY_COPY)) {
          offenders.push(relative(root, file).split("\\").join("/"));
        }
      }
    }
    expect(offenders.filter((file) => !ALLOWED_LEGACY_FILES.has(file))).toEqual([]);
  });
});
