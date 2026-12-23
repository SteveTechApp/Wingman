import { describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  audioOnlySortRank,
  isAudioOnlyCompetitorProfile,
  isAudioOnlyExtender,
  isAudioOnlyProductProfile,
} from "./audio-only.mjs";
import { compareInternals } from "./resolve-match.mjs";
import { compareCompetitor } from "./match-engine.mjs";
import { resolveCompetitorIntelligence } from "./compare-intelligence.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const productsFile = path.join(repoRoot, "data", "wingman-canonical-product-store.json");
const competitorCatalogFile = path.join(repoRoot, "data", "catalog", "competitor-products.generated.json");

async function loadCanonicalProducts() {
  const rows = JSON.parse(await fs.readFile(productsFile, "utf8"));
  return Array.isArray(rows) ? rows : rows.products || [];
}

async function loadCompetitorCatalog() {
  const rows = JSON.parse(await fs.readFile(competitorCatalogFile, "utf8"));
  return Array.isArray(rows) ? rows : rows.products || [];
}

describe("server audio-only detection", () => {
  it("keeps mixed AV wording, related-product mentions and functional audio-only features from becoming audio-only extenders", () => {
    expect(isAudioOnlyExtender(["4K HDMI Video and Audio Extender"])).toBe(false);
    expect(isAudioOnlyExtender(["HDMI extender with audio-only output mode"])).toBe(false);
    expect(isAudioOnlyExtender(["HDMI extender with audio extender mode"])).toBe(false);
    expect(isAudioOnlyExtender(["See our separate audio extender range"])).toBe(false);
    expect(isAudioOnlyExtender(["Audio extender not included"])).toBe(false);
    expect(isAudioOnlyExtender(["Audio-only eARC extender kit"])).toBe(true);
    expect(isAudioOnlyProductProfile({ technologyType: "AUDIO_EXTENSION" })).toBe(true);
    expect(isAudioOnlyProductProfile({ domain: "AUDIO_EXTENSION", title: "XTND Audio (300)", role: "extender kit" })).toBe(true);
    expect(isAudioOnlyCompetitorProfile({ domain: "AUDIO_EXTENSION", title: "XTND Audio (300)", role: "extender kit" })).toBe(true);
    expect(isAudioOnlyProductProfile({ video: { maxResolution: "audio-only" } })).toBe(true);
  });

  it("sorts audio-only candidates ahead of video-only candidates when the competitor is audio-only", () => {
    expect(audioOnlySortRank(true, true)).toBe(0);
    expect(audioOnlySortRank(true, false)).toBe(1);
    expect(audioOnlySortRank(false, true)).toBe(0);
  });
});

describe("server audio-only lookup priority", () => {
  it("classifies the EXA-100-EARC canonical row as audio-only but keeps video extenders video-only", async () => {
    const products = await loadCanonicalProducts();
    const { buildCandidateFromCatalog } = compareInternals;
    const exa = products.find((row) => row.sku === "EXA-100-EARC");
    const exv = products.find((row) => row.sku === "EX-100-KVM-H2");

    expect(exa).toBeDefined();
    expect(exv).toBeDefined();
    expect(buildCandidateFromCatalog(exa).audioOnly).toBe(true);
    expect(buildCandidateFromCatalog(exv).audioOnly).toBe(false);
  });

  it("shortlists EXA-100-EARC first for XTNDA300 even when video extenders score higher", async () => {
    const catalog = await loadCompetitorCatalog();
    const xtnda300 = catalog.find((row) => row.sku === "XTNDA300");
    const products = await loadCanonicalProducts();
    expect(xtnda300).toBeDefined();

    const { buildCompetitorProfileFromIntelligenceRecord, shortlistWyreStormCandidates } = compareInternals;
    const profile = buildCompetitorProfileFromIntelligenceRecord(xtnda300);
    expect(profile.audioOnly).toBe(true);

    const shortlist = shortlistWyreStormCandidates(profile, products, 5);
    expect(shortlist[0].sku).toBe("EXA-100-EARC");
    expect(shortlist[0].audioOnly).toBe(true);
    expect(shortlist.slice(1).some((candidate) => !candidate.audioOnly)).toBe(true);
  });

  it("leads match-engine lookups with EXA-100-EARC for XTNDA300", async () => {
    for (const query of ["XTNDA300", "XTNDA300 audio extender", "XTNDA100EARC"]) {
      const result = await compareCompetitor(query, "HDANYWHERE", 5);
      expect(result.competitor.audioOnly).toBe(true);
      expect(result.matches[0]).toMatchObject({ sku: "EXA-100-EARC", audioOnly: true });
      expect(result.matches.slice(1).some((match) => match.audioOnly === false)).toBe(true);
    }
  });

  it("does not match catalog SKU XTNDA300 from the longer model XTNDA3000", async () => {
    const result = await compareCompetitor("HDANYWHERE XTNDA3000", "HDANYWHERE", 5);
    expect(result.competitor.audioOnly).not.toBe(true);
    expect(result.matches[0]?.sku).not.toBe("EXA-100-EARC");
  });

  it("does not classify a video extender as audio-only because its description mentions a separate audio extender range", async () => {
    const result = await resolveCompetitorIntelligence({
      brand: "Acme",
      sku: "VE-100",
      productName: "Acme VE-100 4K HDMI Video Extender",
      rawText: "Acme VE-100 4K HDMI Video Extender. See our separate audio extender range for audio-only links.",
      allowWeb: false,
    });
    expect(result.competitor.categoryLabel).not.toBe("Audio-only extender / audio extension");
    expect(result.wyrestorm.candidates[0]?.sku).not.toBe("EXA-100-EARC");
  });

  it("leads compare-intelligence lookups with catalog audio-only EXA-100-EARC for XTNDA300", async () => {
    for (const sku of ["XTNDA300", "XTNDA100EARC"]) {
      const result = await resolveCompetitorIntelligence({
        brand: "HDANYWHERE",
        sku,
        productName: "",
        allowWeb: false,
      });
      expect(result.competitor.category).toBe("hdbaset_extender");
      expect(result.wyrestorm.matchStatus).toBe("candidate_match");
      expect(result.wyrestorm.candidates[0]).toMatchObject({
        sku: "EXA-100-EARC",
        audioOnly: true,
        sourceFile: "data/wingman-canonical-product-store.json",
      });
    }
  });
});
