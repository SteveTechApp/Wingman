import { describe, expect, it } from "vitest";
import {
  classesCompatible,
  classifyCompareTransport,
  compareDomainsCompatible,
  endpointRoleFromSpecRole,
  normaliseRoleLabel,
  roleLabelsCompatible,
  rolesCompatible,
} from "./compareRoleClassification";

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

describe("shared class and role compatibility", () => {
  it("uses the main compare class rules for profile domains", () => {
    expect(compareDomainsCompatible("PRESENTATION", "WIRELESS_PRESENTATION")).toBe(true);
    expect(compareDomainsCompatible("UC_SOUNDBAR", "PRESENTATION")).toBe(true);
    expect(compareDomainsCompatible("AUDIO_EXTENSION", "HDBASET")).toBe(true);
    expect(compareDomainsCompatible("audio_extension", "extender")).toBe(true);
    expect(compareDomainsCompatible("audio_extension", "kvm extender")).toBe(true);
    expect(compareDomainsCompatible("audio_extension", "USB_EXTENSION")).toBe(true);
    expect(compareDomainsCompatible("usb_extension", "audio_extension")).toBe(true);
    expect(compareDomainsCompatible("HDBASET", "EXTENDER")).toBe(true);
    expect(compareDomainsCompatible("VIDEO_WALL", "AVOIP")).toBe(true);
    expect(compareDomainsCompatible("AVOIP", "VIDEO_WALL")).toBe(false);
    expect(classesCompatible("VIDEO_WALL", "AVOIP")).toBe(true);
    expect(classesCompatible("AVOIP", "VIDEO_WALL")).toBe(false);
    expect(compareDomainsCompatible("CONTROL", "AVOIP")).toBe(false);
    expect(compareDomainsCompatible("UNKNOWN", "UNKNOWN")).toBe(false);
  });

  it("shares role aliases and keeps the spec-engine role guards", () => {
    expect(normaliseRoleLabel("Transmitter")).toBe("encoder");
    expect(normaliseRoleLabel("Receiver")).toBe("decoder");
    expect(normaliseRoleLabel("encoder/decoder")).toBe("transceiver");
    expect(roleLabelsCompatible("wireless presentation", "Room presentation and source switching core")).toBe(true);
    expect(roleLabelsCompatible("transmitter", "Encoder")).toBe(true);
    expect(roleLabelsCompatible("transmitter", "receiver")).toBe(false);
    expect(rolesCompatible("switcher", "matrix")).toEqual({ ok: true, note: "Matrix architecture covers switcher role" });
    expect(rolesCompatible("transmitter", "transceiver")).toEqual({ ok: true });
    expect(rolesCompatible("extender-kit", "transmitter")).toEqual({ ok: false, note: "Kit vs single endpoint" });
    expect(rolesCompatible("unknown", "transmitter")).toEqual({ ok: false, note: "Role unverified" });
  });

  it("maps normalized sheet roles to ledger endpoint roles", () => {
    expect(endpointRoleFromSpecRole("transmitter")).toBe("transmitter");
    expect(endpointRoleFromSpecRole("receiver")).toBe("receiver");
    expect(endpointRoleFromSpecRole("extender-kit")).toBe("extender-kit");
    expect(endpointRoleFromSpecRole("ptz-camera")).toBe("camera");
    expect(endpointRoleFromSpecRole("video-bar")).toBe("camera");
    expect(endpointRoleFromSpecRole("amplifier")).toBe("processor");
    expect(endpointRoleFromSpecRole("dongle")).toBe("accessory");
    expect(endpointRoleFromSpecRole("unknown")).toBe("unknown");
  });
});
