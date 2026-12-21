import { describe, expect, it } from "vitest";
import { classifyCompareTransport } from "./compareRoleClassification";

describe("classifyCompareTransport", () => {
  it("classifies catalogue rows through proprietary, DTP and transport rules", () => {
    expect(
      classifyCompareTransport(
        {
          brand: "Extron",
          sku: "DTP2 R 211",
          model: "DTP2 R 211",
          name: "DTP2 R 211",
          category: "Extender",
          transport: "DTP2",
          technology: "DTP2",
          summary: "Long-distance HDMI DTP2 receiver.",
        },
        "catalogue",
      ),
    ).toBe("dtp");

    expect(
      classifyCompareTransport(
        {
          brand: "Extron",
          sku: "DTP3 CROSSPOINT 662",
          model: "DTP3 CROSSPOINT 662",
          category: "Matrix",
          transport: "HDBaseT",
          technology: "DTP",
          summary: "Documented HDBaseT-compatible DTP3 matrix.",
        },
        "catalogue",
      ),
    ).toBe("hdbaset");

    expect(
      classifyCompareTransport(
        {
          brand: "CYP",
          sku: "AVX-101C-KIT",
          model: "AVX-101C-KIT",
          category: "Extender Kit",
          transport: "Proprietary CAT",
          technology: "AV_EXTENDER",
          summary: "CYP AVX proprietary CAT HDMI extension kit.",
        },
        "catalogue",
      ),
    ).toBe("hdbaset-like");
  });

  it("classifies competitor profiles through the same transport rules", () => {
    expect(
      classifyCompareTransport(
        {
          brand: "Extron",
          sku: "DTP2 R 211",
          productClass: "Extron DTP extender",
          transport: "Extron DTP twisted-pair AV",
          rawText: "EXTRON DTP2 R 211 HDMI EXTENDER",
        },
        "profile",
      ),
    ).toBe("dtp");

    expect(
      classifyCompareTransport(
        {
          brand: "Extron",
          sku: "DTP3 CROSSPOINT 662",
          productClass: "Matrix",
          transport: "HDBaseT",
          rawText: "EXTRON DTP3 CROSSPOINT 662 MATRIX",
        },
        "profile",
      ),
    ).toBe("hdbaset");

    expect(
      classifyCompareTransport(
        {
          brand: "CYP",
          sku: "AVX-101C-KIT",
          productClass: "Extender kit",
          transport: "Proprietary CAT",
          rawText: "CYP AVX-101C-KIT PROPRIETARY CAT EXTENDER",
        },
        "profile",
      ),
    ).toBe("hdbaset-like");
  });

  it("applies 10GbE precedence, then 1GbE/HDBaseT/USB/HDMI lanes", () => {
    const catalogueCases: Array<[Record<string, unknown>, string]> = [
      [{ transport: "10GbE", summary: "SDVoE AV over IP endpoint" }, "avoip-10g"],
      [{ transport: "10GbE", technology: "AVOIP", summary: "1GbE AV over IP endpoint" }, "avoip-10g"],
      [{ transport: "1GbE AV over IP" }, "avoip-1g"],
      [{ transport: "NDI" }, "avoip-1g"],
      [{ transport: "NetworkHD" }, "avoip-1g"],
      [{ transport: "HDBaseT" }, "hdbaset"],
      [{ transport: "USB over HDMI" }, "hybrid"],
      [{ transport: "USB 3.2" }, "usb"],
      [{ transport: "HDMI" }, "hdmi"],
      [{ transport: "RS-232" }, "unknown"],
    ];
    for (const [row, expected] of catalogueCases) {
      expect(classifyCompareTransport(row, "catalogue")).toBe(expected);
    }

    const profileCases: Array<[Record<string, unknown>, string]> = [
      [{ transport: "10GbE SDVoE" }, "avoip-10g"],
      [{ transport: "AV over IP", resolvedSpec: { specs: { networkSpeed: "10GbE" } } }, "avoip-10g"],
      [{ transport: "1GbE AV over IP" }, "avoip-1g"],
      [{ transport: "NDI" }, "avoip-1g"],
      [{ transport: "NetworkHD" }, "avoip-1g"],
      [{ transport: "HDBaseT" }, "hdbaset"],
      [{ transport: "USB over HDMI" }, "hybrid"],
      [{ transport: "USB 3.2" }, "usb"],
      [{ transport: "HDMI" }, "hdmi"],
      [{ transport: "RS-232" }, "unknown"],
    ];
    for (const [profile, expected] of profileCases) {
      expect(classifyCompareTransport(profile, "profile")).toBe(expected);
    }
  });
});
