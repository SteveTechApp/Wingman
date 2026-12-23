import { describe, expect, it } from "vitest";
import {
  detectProprietaryHdbasetLikeTransport,
  hdbasetSimilarityNoteForPair,
  isDocumentedHdbasetNativeTransport,
  proprietaryHdbasetLikeNote,
} from "./compareTransportSimilarity";

describe("proprietary HDBaseT-like transport similarity", () => {
  it("detects Extron DTP endpoints and matrices without the brand prefix", () => {
    expect(detectProprietaryHdbasetLikeTransport("DTP2 R 211")).toMatchObject({
      vendorTechnology: "Extron DTP",
      kind: "dtp",
      transportValue: "dtp",
    });
    expect(detectProprietaryHdbasetLikeTransport("Extron DTP3 CROSSPOINT 42")).toMatchObject({
      vendorTechnology: "Extron DTP",
      kind: "dtp",
    });
  });

  it("keeps documented HDBaseT-compatible Extron DTP models native", () => {
    for (const sku of ["DTP3 T 202", "DTP3-T-203", "DTP CROSSPOINT 84", "DTP CROSSPOINT 84 4K"]) {
      expect(isDocumentedHdbasetNativeTransport({ brand: "Extron", sku, model: sku })).toBe(true);
      expect(detectProprietaryHdbasetLikeTransport({ brand: "Extron", sku, model: sku })).toBeNull();
    }
    expect(detectProprietaryHdbasetLikeTransport({ brand: "Extron", sku: "DTP2 R 211", model: "DTP2 R 211" })).not.toBeNull();
  });

  it("detects CYP AVX, SY HX and AMX DXLink as proprietary-similar technologies", () => {
    expect(detectProprietaryHdbasetLikeTransport({ brand: "CYP", sku: "AVX-101C-KIT", summary: "CYP AVX uses HDBaseT" })).toMatchObject({
      vendorTechnology: "CYP AVX",
      transportValue: "hdbaset-like",
    });
    expect(detectProprietaryHdbasetLikeTransport({ brand: "SY Electronics", sku: "XCALIBUR-44", transport: "HX" })).toMatchObject({
      vendorTechnology: "SY HX",
      transportValue: "hdbaset-like",
    });
    expect(detectProprietaryHdbasetLikeTransport({ brand: "AMX", sku: "DGX1600-ENC", summary: "DXLink twisted-pair/fiber matrix" })).toMatchObject({
      vendorTechnology: "AMX DXLink",
      transportValue: "hdbaset-like",
    });
    expect(detectProprietaryHdbasetLikeTransport({ brand: "AMX", sku: "DVX-2265-4K" })).toMatchObject({
      vendorTechnology: "AMX DXLink",
    });
  });

  it("rejects pure fiber DXLink and non-CAT proprietary transports", () => {
    expect(detectProprietaryHdbasetLikeTransport({ brand: "AMX", sku: "DXF-TX", summary: "DXLink Fiber transmitter" })).toBeNull();
    expect(detectProprietaryHdbasetLikeTransport({ brand: "AMX", summary: "DXLink Fiber transport" })).toBeNull();
    expect(detectProprietaryHdbasetLikeTransport("Proprietary wireless transport")).toBeNull();
  });

  it("returns the standard similarity note for a proprietary and HDBaseT pair", () => {
    const detection = detectProprietaryHdbasetLikeTransport("DTP2 R 211")!;
    expect(proprietaryHdbasetLikeNote(detection)).toMatch(/Similar technology: Extron DTP/);
    const pair = hdbasetSimilarityNoteForPair("Extron DTP2 R 211", { sku: "RX3-100", transport: "HDBaseT" });
    expect(pair?.note).toMatch(/not plug-compatible with standard HDBaseT by default/);
    expect(pair?.side).toBe("left");
  });
});
