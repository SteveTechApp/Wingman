import { describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compareCompetitor } from "./match-engine.mjs";
import { compareInternals } from "./resolve-match.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("compare review regressions", () => {
  it("keeps proprietary Extron DTP receivers out of HDBaseT and away from complete kits", async () => {
    const result = await compareCompetitor("DTP2 R 211", "Extron", 10);

    expect(result.competitor.technologyClass).toBe("EXTENDER");
    expect(result.competitor.proprietaryTransport).toBe("dtp");
    expect(result.competitor.role).toBe("receiver");
    expect(result.matches.length).toBeGreaterThan(0);
    expect(result.matches.every((match) => /^RX/.test(match.sku))).toBe(true);
    expect(result.matches.some((match) => /^(?:EX-|APO-|MX-|NHD-|SW-|EXP-)/.test(match.sku))).toBe(false);
    expect(result.matches.every((match) => match.matchQuality !== "excellent")).toBe(true);
  });

  it("keeps proprietary Extron DTP transmitters out of non-extender product lanes", async () => {
    const result = await compareCompetitor("DTP2 T 211", "Extron", 10);

    expect(result.competitor.technologyClass).toBe("EXTENDER");
    expect(result.competitor.proprietaryTransport).toBe("dtp");
    expect(result.competitor.role).toBe("transmitter");
    expect(result.matches.length).toBeGreaterThan(0);
    expect(result.matches.every((match) => /^TX/.test(match.sku))).toBe(true);
    expect(result.matches.some((match) => /^(?:EX-|APO-|MX-|NHD-|SW-|EXP-)/.test(match.sku))).toBe(false);
  });

  it("keeps documented HDBaseT-compatible Extron DTP models in the HDBaseT class", async () => {
    const result = await compareCompetitor("DTP3 T 202", "Extron", 5);

    expect(result.competitor.technologyClass).toBe("HDBASET");
    expect(result.competitor.proprietaryTransport).toBeUndefined();
  });

  it("treats CYP AVX, SY HX and AMX DXLink as similar technologies with HDBaseT", async () => {
    const cyp = await compareCompetitor("CYP AVX-101C-KIT", "CYP", 5);
    expect(cyp.competitor.proprietaryTransport).toBe("hdbaset-like");
    expect(cyp.matches.length).toBeGreaterThan(0);
    expect(cyp.matches.every((match) => match.matchReasons.some((reason) => /Similar transport: CYP AVX behaves like HDBaseT/.test(reason)))).toBe(true);
    expect(cyp.matches.every((match) => /CYP AVX is similar to HDBaseT/.test(match.cautions.join(" ")))).toBe(true);

    const sy = await compareCompetitor("SY XCALIBUR-11U", "SY Electronics", 5);
    expect(sy.competitor.proprietaryTransport).toBe("hdbaset-like");
    expect(sy.matches.length).toBeGreaterThan(0);
    expect(sy.matches.every((match) => match.matchReasons.some((reason) => /Similar transport: SY HX behaves like HDBaseT/.test(reason)))).toBe(true);

    const amx = await compareCompetitor("AMX DVX-2265-4K", "AMX", 5);
    expect(amx.competitor.proprietaryTransport).toBe("hdbaset-like");
    expect(amx.matches.length).toBeGreaterThan(0);
    expect(amx.matches.every((match) => /AMX DXLink is similar to HDBaseT/.test(match.cautions.join(" ")))).toBe(true);
  });

  it("keeps documented HDBaseT-compatible Extron DTP matrices native", async () => {
    const result = await compareCompetitor("DTP CROSSPOINT 84", "Extron", 5);
    expect(result.competitor.proprietaryTransport).toBeUndefined();
    expect(result.competitor.technologyClass).toBe("HDBASET");
  });

  it("classifies the complete EX-100-KVM-H2 set as an extender kit, not a receiver", async () => {
    const rows = JSON.parse(
      await fs.readFile(path.join(repoRoot, "data", "wingman-canonical-product-store.json"), "utf8"),
    );
    const products = Array.isArray(rows) ? rows : rows.products || [];
    const row = products.find((product) => product.sku === "EX-100-KVM-H2");
    expect(row).toBeDefined();

    const candidate = compareInternals.buildCandidateFromCatalog(row);
    expect(candidate.role).toBe("Extender kit");
    expect(candidate.deviceClass).toBe("extender-kit");
  });

  it("uses the proprietary DTP transport profile in structured resolution", async () => {
    const result = await compareInternals.toStructuredProfile({
      manufacturer: "Extron",
      model: "DTP2 R 211",
      title: "DTP2 R 211",
      summary: "Extron DTP2 R 211 receiver. DTP2 is proprietary receiver-only transport, not HDBaseT.",
      transport: "DTP2",
    });

    expect(result.transport).toBe("Extron DTP twisted-pair AV");
    expect(result.technologyProfile?.standardRelationship).toBe("proprietary");
    expect(result.hdbtGeneration).toBe("UNKNOWN");
  });
});
