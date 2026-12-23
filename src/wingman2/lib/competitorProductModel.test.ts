import { describe, expect, it } from "vitest";
import competitorCatalogRaw from "../../../data/catalog/competitor-products.generated.json";
import { classifyCompetitorProduct, competitorFingerprintIdentity } from "./competitorCatalogDomain";
import { normalizeCompetitor } from "./compareCompetitorNormalize";
import { resolveCompetitorSpecProfile } from "./competitorSpecRegistry";
import { buildSnapshotDecision, readLedgerFile, type EngineOutcome } from "./competitorMatchDecisionSnapshot";
import { readCompetitorSourceFields } from "./competitorMatchDecisionSnapshotSources";
import { normalizeCompetitorSku } from "./competitorProductIntelligence";

const entries = competitorCatalogRaw as Array<Record<string, unknown>>;
const engineOutcome: EngineOutcome = {
  decisionType: "closest-technical-match",
  wyrestormSku: "MX-0404-SCL",
  topSkus: ["MX-0404-SCL"],
  rating: 0.8,
  comparableFields: 10,
  gapFields: 2,
  verified: true,
};

function entryFor(brand: string, sku: string): Record<string, unknown> {
  const entry = entries.find((row) => row.brand === brand && row.sku === sku);
  if (!entry) throw new Error(`Missing catalogue entry ${brand} ${sku}`);
  return entry;
}

describe("shared competitor product classification and fingerprint model", () => {
  it.each([
    ["CYP", "EL-44M-VW", 4, true],
    ["CYP", "EL-42M-PIP", 2, false],
  ])("keeps matrix-capable multiviewer %s %s in the MATRIX lane on page, engine and ledger", (brand, sku, outputs, promoted) => {
    const entry = entryFor(String(brand), String(sku));
    const classification = classifyCompetitorProduct(entry);

    expect(classification).toMatchObject({
      specClass: "MATRIX",
      domain: "MATRIX",
      specRole: "matrix",
      displayRole: "matrix",
      endpointRole: "matrix",
      promotedMatrixMultiviewer: promoted,
    });
    expect(competitorFingerprintIdentity(entry)).toEqual({
      productClass: "MATRIX",
      endpointRole: "matrix",
      transportClass: "hdmi",
    });

    const sheet = normalizeCompetitor(entry);
    expect(sheet).toMatchObject({
      specClass: classification.specClass,
      role: classification.specRole,
      routedIn: 4,
      routedOut: outputs,
    });

    const page = resolveCompetitorSpecProfile(String(sku), String(brand));
    expect(page).toMatchObject({
      domain: classification.domain,
      role: classification.displayRole,
      inputCount: 4,
      outputCount: outputs,
      specTier: "verified-profile",
    });

    const ledgerDecision = buildSnapshotDecision(
      { ...entry, status: "approved" },
      engineOutcome,
    );
    expect(ledgerDecision.fingerprint).toMatchObject({
      productClass: classification.specClass,
      endpointRole: classification.endpointRole,
      transportClass: "hdmi",
      inputCount: 4,
      routedOutputCount: outputs,
    });
  });

  it.each([
    ["SY Electronics", "APOLLO-41"],
    ["Turtle AV", "CHAZY 4K MULTIVIEW"],
    ["Just Add Power", "MC-QX"],
  ])("keeps single-output multiviewer %s %s in the MULTIVIEW lane", (brand, sku) => {
    const entry = entryFor(String(brand), String(sku));
    const classification = classifyCompetitorProduct(entry);

    expect(classification.specClass).toBe("MULTIVIEW");
    expect(classification.domain).toBe("MULTIVIEW");
    expect(normalizeCompetitor(entry).specClass).toBe("MULTIVIEW");
    expect(competitorFingerprintIdentity(entry).productClass).toBe("MULTIVIEW");
  });

  it("does not promote a matrix-named multiviewer without proven routed output capacity", () => {
    const classification = classifyCompetitorProduct({
      sku: "TEST-MV-NO-IO",
      brand: "Example",
      name: "Example 4x4 Matrix Multiviewer",
      category: "Multiview Processor",
      subcategory: "matrix multiviewer",
      role: "multiviewer",
      technology: "MULTIVIEW",
    });
    expect(classification.specClass).toBe("MULTIVIEW");
  });

  it("keeps CYP EL-44M-VW approved on its MATRIX target without a reviewed override", () => {
    const ledger = readLedgerFile();
    const row = ledger.decisions.find(
      (decision) => decision.competitorManufacturer === "CYP" && decision.competitorSku === "EL-44M-VW",
    );
    expect(row).toMatchObject({
      reviewStatus: "approved",
      decisionType: "closest-technical-match",
      wyrestormSku: "MX-0404-SCL",
      fingerprint: { productClass: "MATRIX" },
      engineSnapshot: { decisionType: "closest-technical-match", wyrestormSku: "MX-0404-SCL" },
    });
    expect(row?.reviewedOverride).toBeUndefined();
  });

  it("aligns CYP EL-44M-VW source recommendation, generated catalog and approved ledger on MX-0404-SCL", () => {
    const { recommendationsByKey } = readCompetitorSourceFields();
    expect(recommendationsByKey.get("cyp::EL-44M-VW")).toBe("MX-0404-SCL");
    expect(entryFor("CYP", "EL-44M-VW")["closestWyrestormSkuOrFamily"]).toBe("MX-0404-SCL");
    const row = readLedgerFile().decisions.find(
      (decision) => decision.competitorManufacturer === "CYP" && decision.competitorSku === "EL-44M-VW",
    );
    expect(row?.reviewStatus).toBe("approved");
    expect(row?.wyrestormSku).toBe("MX-0404-SCL");
  });

  it("keeps every catalogue row aligned across page profile, spec sheet and ledger fingerprint", () => {
    const failures: string[] = [];
    for (const entry of entries) {
      const label = `${String(entry.brand)} ${String(entry.sku)}`;
      const classification = classifyCompetitorProduct(entry);
      if (!classification.domain) continue;
      const identity = competitorFingerprintIdentity(entry);
      const sheet = normalizeCompetitor(entry);
      const ledger = buildSnapshotDecision({ ...entry, status: "approved" }, engineOutcome).fingerprint;

      if (sheet.specClass !== classification.specClass) {
        failures.push(`${label}: engine class ${sheet.specClass} != ${classification.specClass}`);
      }
      if (sheet.role !== classification.specRole) {
        failures.push(`${label}: engine role ${sheet.role} != ${classification.specRole}`);
      }
      if (identity.productClass !== classification.specClass || ledger.productClass !== identity.productClass) {
        failures.push(`${label}: ledger class ${ledger.productClass} != ${identity.productClass}`);
      }
      if (identity.endpointRole !== ledger.endpointRole || classification.endpointRole !== ledger.endpointRole) {
        failures.push(`${label}: ledger endpoint role ${ledger.endpointRole} != ${identity.endpointRole}`);
      }
      if (identity.transportClass !== ledger.transportClass) {
        failures.push(`${label}: ledger transport ${ledger.transportClass} != ${identity.transportClass}`);
      }
      // Some legacy SKUs normalize to a newer model before page lookup (for
      // example CS-100 -> CS-100 Huddle); those aliases intentionally return
      // the newer profile, so compare the page only for direct lookups.
      const normalizedSku = normalizeCompetitorSku(String(entry.sku ?? ""), String(entry.brand ?? ""))?.sku;
      if (normalizedSku !== String(entry.sku ?? "")) continue;
      const page = resolveCompetitorSpecProfile(String(entry.sku ?? ""), String(entry.brand ?? ""));
      if (page.domain !== classification.domain) {
        failures.push(`${label}: page domain ${page.domain} != ${classification.domain}`);
      }
      // Accessories have no typed display role and keep the source role label.
      if (classification.displayRole !== undefined && page.role !== classification.displayRole) {
        failures.push(`${label}: page role ${page.role} != ${classification.displayRole}`);
      }
      if (page.transportClass !== identity.transportClass) {
        failures.push(`${label}: page transport class ${page.transportClass} != ${identity.transportClass}`);
      }
    }
    expect(failures).toEqual([]);
  });
});
