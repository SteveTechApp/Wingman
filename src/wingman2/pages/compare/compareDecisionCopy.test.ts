import { describe, expect, it } from "vitest";
import { governedTransportClass } from "./compareDecisionCopy";
import { buildCompetitorProfile } from "./compareProfileCuration";
import type { CompetitorProfile } from "./compareTypes";

function profile(overrides: Partial<CompetitorProfile> = {}): CompetitorProfile {
  return {
    brand: "Example",
    sku: "TEST-1",
    rawText: "",
    productClass: "",
    role: "",
    transport: "",
    requestedTags: [],
    videoTags: [],
    knownProfile: null,
    resolvedSpec: null,
    ...overrides,
  };
}

describe("governedTransportClass", () => {
  it("delegates to the shared classification rules for representative profiles", () => {
    expect(
      governedTransportClass(
        profile({
          brand: "Extron",
          sku: "DTP2 R 211",
          productClass: "Extron DTP extender",
          transport: "Extron DTP twisted-pair AV",
          rawText: "EXTRON DTP2 R 211 HDMI EXTENDER",
        }),
      ),
    ).toBe("dtp");

    expect(
      governedTransportClass(
        profile({
          brand: "Extron",
          sku: "DTP3 CROSSPOINT 662",
          productClass: "Matrix",
          transport: "HDBaseT",
          rawText: "EXTRON DTP3 CROSSPOINT 662 MATRIX",
        }),
      ),
    ).toBe("hdbaset");

    expect(
      governedTransportClass(
        profile({
          brand: "Crestron",
          sku: "DM-NVX-350",
          productClass: "AVoIP encoder",
          transport: "10GbE AV over IP",
        }),
      ),
    ).toBe("avoip-10g");

    expect(
      governedTransportClass(
        profile({
          brand: "Example",
          sku: "USB-HDMI",
          productClass: "Extender",
          transport: "USB over HDMI",
        }),
      ),
    ).toBe("hybrid");

    expect(
      governedTransportClass(
        profile({
          brand: "Example",
          sku: "NDI-ENCODER",
          productClass: "Encoder",
          transport: "NDI",
        }),
      ),
    ).toBe("avoip-1g");

    expect(
      governedTransportClass(
        profile({
          brand: "Example",
          sku: "NHD-500-TX",
          productClass: "AVoIP encoder",
          transport: "NetworkHD",
        }),
      ),
    ).toBe("avoip-1g");
  });

  it("classifies a real resolved profile with proprietary CAT transport", () => {
    expect(governedTransportClass(buildCompetitorProfile("CYP", "AVX-101C-KIT", ""))).toBe(
      "hdbaset-like",
    );
  });
});
