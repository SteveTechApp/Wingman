import { describe, expect, it, vi } from "vitest";

vi.mock("./productIntelligenceIndexCache", async () => {
  const { fullProductIndexRecords } = await import("./testHelpers/fullProductIndexRecords");
  const index = { products: fullProductIndexRecords };
  return {
    loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
    loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
  };
});

import { documentedExtenderModes } from "./avExtenderModes";
import { rankUsb } from "./compareSpecShared";
import {
  buildFieldVerdicts,
  findCompetitorCatalogEntry,
  loadWyrestormIndex,
  normalizeCompetitor,
  normalizeWyrestorm,
  runSpecShowdown,
} from "./compareSpecEngine";

describe("spec-engine documented extender operating modes", () => {
  it("normalizes a multi-mode extender from one mode instead of mixing maxima", async () => {
    const entries = await loadWyrestormIndex();
    const ex100 = normalizeWyrestorm(entries.find((entry) => entry.sku === "EX-100-KVM-H2")!);

    expect(ex100.operatingModes?.length).toBe(2);
    expect(ex100.maxResolutionLabel).toBe("4K60 4:4:4");
    expect(ex100.chroma).toBe("4:4:4");
    expect(ex100.bandwidthGbps).toBe(18);
    expect(ex100.distanceM).toBe(100);
    expect(ex100.usbVersion).toBe("USB 2.0");
    expect(ex100.audioOptions).toContain("Audio breakout");
    expect(ex100.audioOptions).toContain("Analog audio pass-through");
  });

  it("selects the long-reach mode for a 150m 1080p competitor", async () => {
    const entries = await loadWyrestormIndex();
    const ex100 = normalizeWyrestorm(entries.find((entry) => entry.sku === "EX-100-KVM-H2")!);
    const competitor = normalizeCompetitor(findCompetitorCatalogEntry("HDANYWHERE", "XTND2K150")!);
    const verdicts = buildFieldVerdicts(competitor, ex100);

    expect(verdicts.find((verdict) => verdict.field === "resolution")).toMatchObject({
      wyrestormValue: "4K30 4:4:4",
      verdict: "exceeds",
    });
    expect(verdicts.find((verdict) => verdict.field === "bandwidth")).toMatchObject({
      wyrestormValue: "10.2 Gbps",
    });
    expect(verdicts.find((verdict) => verdict.field === "distance")).toMatchObject({
      wyrestormValue: "150 m",
      verdict: "match",
    });
    expect(verdicts.find((verdict) => verdict.field === "usb")).toMatchObject({
      wyrestormValue: "USB HID",
      verdict: "exceeds",
    });
    expect(verdicts.find((verdict) => verdict.field === "audio")?.wyrestormValue)
      .not.toContain("Audio breakout");
  });

  it("selects the standard mode for a 100m 4K60 USB 2.0 competitor", async () => {
    const entries = await loadWyrestormIndex();
    const ex100 = normalizeWyrestorm(entries.find((entry) => entry.sku === "EX-100-KVM-H2")!);
    const base = normalizeCompetitor(findCompetitorCatalogEntry("HDANYWHERE", "XTND2K150")!);
    const competitor = {
      ...base,
      maxResolutionLabel: "4K60 4:4:4",
      resolutionRank: 5,
      chroma: "4:4:4",
      chromaRank: 3,
      bandwidthGbps: 18,
      distanceM: 100,
      usbVersion: "USB 2.0",
      usbRank: 2,
    };
    const verdicts = buildFieldVerdicts(competitor, ex100);

    expect(verdicts.find((verdict) => verdict.field === "resolution")).toMatchObject({
      wyrestormValue: "4K60 4:4:4",
      verdict: "match",
    });
    expect(verdicts.find((verdict) => verdict.field === "bandwidth")).toMatchObject({
      wyrestormValue: "18 Gbps",
      verdict: "match",
    });
    expect(verdicts.find((verdict) => verdict.field === "distance")).toMatchObject({
      wyrestormValue: "100 m",
      verdict: "match",
    });
    expect(verdicts.find((verdict) => verdict.field === "usb")).toMatchObject({
      wyrestormValue: "USB 2.0",
      verdict: "match",
    });
  });

  it("uses the documented format bandwidth and does not assume 18Gbps from HDBaseT", async () => {
    const entries = await loadWyrestormIndex();
    const ex100G2 = normalizeWyrestorm(entries.find((entry) => entry.sku === "EX-100-G2")!);
    expect(ex100G2.bandwidthGbps).toBe(10.2);

    const undocumented = normalizeWyrestorm({
      sku: "TEST-HDBT",
      name: "Test HDBaseT Extender Kit",
      summary: "HDBaseT extender kit.",
      category: "Extension",
      productRole: "endpoint-hardware",
      classificationPath: ["Extension", "HDBaseT extender", "Extender kit"],
      hardwareType: "Extender / HDBaseT",
      technicalProfile: {
        transports: ["HDBaseT"],
        video: { standards: ["HDMI 2.0"], maxResolutions: ["4K60 4:2:0"] },
      },
    });
    expect(undocumented.bandwidthGbps).toBeNull();
  });

  it("converts the documented 5K mode and ranks 10Gbps USB consistently", async () => {
    const entries = await loadWyrestormIndex();
    const exf = normalizeWyrestorm(entries.find((entry) => entry.sku === "EXF-10KM-5K")!);
    expect(exf.maxResolutionLabel).toBe("5K30 4:4:4");
    expect(exf.chroma).toBe("4:4:4");
    expect(exf.bandwidthGbps).toBe(18);
    expect(exf.distanceM).toBe(10000);
    expect(rankUsb("USB 10Gbps")).toBe(3);
    expect(rankUsb("USB HID")).toBe(1);
  });

  it("keeps ARC/eARC and S/PDIF audio-only modes distinct", async () => {
    const entries = await loadWyrestormIndex();
    const exa = normalizeWyrestorm(entries.find((entry) => entry.sku === "EXA-100-EARC")!);
    const [earcMode, spdifMode] = exa.operatingModes ?? [];

    expect(earcMode.audioReturn).toBe("eARC");
    expect(earcMode.audioOptions).toEqual(expect.arrayContaining(["ARC", "eARC"]));
    expect(earcMode.audioOptions).not.toContain("Optical audio (S/PDIF)");
    expect(earcMode.audioOptions.some((option) => /pcm/i.test(option))).toBe(false);
    expect(spdifMode.audioReturn).toBeNull();
    expect(spdifMode.audioOptions).toContain("Optical audio (S/PDIF)");
    expect(spdifMode.audioOptions).not.toContain("ARC");
    expect(spdifMode.audioOptions).not.toContain("eARC");
  });

  it("keeps every documented mode coherent across the extender table", async () => {
    const entries = await loadWyrestormIndex();
    const documented = entries.filter((entry) => documentedExtenderModes(String(entry.sku)).length > 0);
    expect(documented.length).toBe(27);

    for (const entry of documented) {
      const rawModes = documentedExtenderModes(String(entry.sku));
      const sheet = normalizeWyrestorm(entry);
      expect(sheet.operatingModes?.length).toBe(rawModes.length);
      for (const mode of sheet.operatingModes ?? []) {
        const hasPicture = Boolean(mode.maxResolutionLabel);
        expect(mode.resolutionRank > 0).toBe(hasPicture);
        expect(mode.chromaRank > 0).toBe(Boolean(mode.chroma));
        expect(mode.bandwidthGbps != null).toBe(hasPicture);
        expect(mode.usbRank).toBe(rankUsb(mode.usbVersion));
        if (mode.audioReturn === "eARC") expect(mode.audioOptions).toContain("eARC");
        if (mode.audioReturn === "ARC") expect(mode.audioOptions).toContain("ARC");
      }
    }
  });

  it("returns the selected long-reach mode from the public showdown path", async () => {
    const result = await runSpecShowdown("HDANYWHERE", "XTND2K150");
    expect(result.coverage).toBe("found");
    if (result.coverage !== "found") throw new Error("Expected competitor coverage.");
    const top = result.matches[0];
    expect(top.sheet.sku).toBe("EX-100-KVM-H2");
    expect(top.sheet.maxResolutionLabel).toBe("4K30 4:4:4");
    expect(top.sheet.bandwidthGbps).toBe(10.2);
    expect(top.sheet.distanceM).toBe(150);
    expect(top.sheet.usbVersion).toBe("USB HID");
    expect(top.sheet.audioOptions).not.toContain("Audio breakout");
    expect(top.sheet.audioOptions).not.toContain("Analog audio pass-through");
  });
});
