import { describe, expect, it, vi } from "vitest";

vi.mock("./productIntelligenceIndexCache", async () => {
  const { fullProductIndexRecords } = await import("./testHelpers/fullProductIndexRecords");
  const index = { products: fullProductIndexRecords };
  return {
    loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
    loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
  };
});

import {
  buildFieldVerdicts,
  findCompetitorCatalogEntry,
  loadWyrestormIndex,
  normalizeCompetitor,
  normalizeWyrestorm,
  runSpecShowdown,
  type ShowdownResult,
} from "./compareSpecEngine";
import { gateCompareCandidate } from "./compareCandidateGate";

function expectFound(result: ShowdownResult): asserts result is Extract<ShowdownResult, { coverage: "found" }> {
  expect(result.coverage).toBe("found");
  if (result.coverage !== "found") throw new Error("Expected competitor coverage.");
  expect(result.matches.length).toBeGreaterThan(0);
}

describe("spec-engine fiber transport gate", () => {
  it("normalizes EXF-300-H2 as fiber without USB 3.x facts", async () => {
    const entries = await loadWyrestormIndex();
    const exf = normalizeWyrestorm(entries.find((entry) => entry.sku === "EXF-300-H2")!);

    expect(exf.transport).toBe("fiber");
    expect(exf.transportLabel).toBe("Fiber");
    expect(exf.usbVersion).toBe("");
    expect(exf.usbRank).toBe(0);
    expect(exf.evidenceUsbVersion).toBe("");
  });

  it("normalizes a fiber competitor as fiber rather than HDMI from its summary", () => {
    const fox3 = normalizeCompetitor(findCompetitorCatalogEntry("Extron", "FOX3 SR 201")!);
    expect(fox3.transport).toBe("fiber");
    expect(fox3.transportLabel).toBe("Fiber");
  });

  it("keeps EXF-300-H2 as an architecture alternative for the 150m copper extender", async () => {
    const result = await runSpecShowdown("HDANYWHERE", "XTND2K150");
    expectFound(result);

    const fiber = result.matches.find((match) => match.sheet.sku === "EXF-300-H2");
    expect(fiber).toBeDefined();
    expect(fiber!.sheet.transport).toBe("fiber");
    expect(fiber!.decision).toBe("architecture-alternative");
    expect(fiber!.verdicts.find((verdict) => verdict.field === "transport")).toMatchObject({
      competitorValue: "HDMI",
      wyrestormValue: "Fiber",
      verdict: "gap",
    });
    expect(fiber!.verdicts.find((verdict) => verdict.field === "usb")).toBeUndefined();
  });

  it("gaps a fiber candidate against the UEX3C-KIT HDBaseT USB extender", async () => {
    const result = await runSpecShowdown("Blustream", "UEX3C-KIT");
    expectFound(result);

    const entries = await loadWyrestormIndex();
    const exf = normalizeWyrestorm(entries.find((entry) => entry.sku === "EXF-300-H2")!);
    expect(buildFieldVerdicts(result.competitor, exf).find((verdict) => verdict.field === "transport")).toMatchObject({
      competitorValue: "HDBaseT",
      wyrestormValue: "Fiber",
      verdict: "gap",
    });
    expect(result.matches.map((match) => match.sheet.sku)).not.toContain("EXF-300-H2");
  });

  it("keeps a fiber video/KVM extender on the fiber lane even when it carries USB control", async () => {
    const entries = await loadWyrestormIndex();
    const base = entries.find((entry) => entry.sku === "EXF-300-H2")!;
    const baseProfile = (base.technicalProfile ?? {}) as Record<string, unknown>;
    const baseClassification = (base.productClassification ?? {}) as Record<string, unknown>;
    const sheet = normalizeWyrestorm({
      ...base,
      sku: "TEST-FIBER-USB-KVM",
      name: "Fiber HDMI KVM Extender with USB 2.0 control",
      sourceCatalog: undefined,
      productClassification: {
        ...baseClassification,
        category: "Fiber extender",
        transportClass: ["Fiber"],
      },
      technicalProfile: {
        ...baseProfile,
        transports: ["Fiber", "HDMI", "USB 2.0"],
      },
    });
    expect(sheet.transport).toBe("fiber");
  });

  it("gates fiber-only candidates out of primary matches for non-fiber extenders", () => {
    const exf = {
      sku: "EXF-300-H2",
      title: "WyreStorm EXF-300-H2 4K HDMI Fiber Extender",
      category: "Extender",
      classification: { subClassifications: ["extender"], transportClass: ["Fiber"] },
    };
    const copper = gateCompareCandidate(exf, {
      competitorClass: "EXTENDER",
      competitorTransport: "HDBaseT 2.0 over Cat6",
    });
    expect(copper.allowed).toBe(false);
    expect(copper.blockedBy.join(" ")).toMatch(/Fiber transport mismatch/i);

    const skuOnly = gateCompareCandidate(exf, {
      competitorClass: "EXTENDER",
      competitorTransport: "UEX3C-KIT",
    });
    expect(skuOnly.allowed).toBe(false);
    expect(skuOnly.blockedBy.join(" ")).toMatch(/Fiber transport mismatch/i);

    const fiber = gateCompareCandidate(exf, {
      competitorClass: "EXTENDER",
      competitorTransport: "Fiber",
    });
    expect(fiber.allowed).toBe(true);
  });

  it("blocks a non-fiber candidate for a fiber competitor", () => {
    const copper = {
      sku: "EX-100-KVM-H2",
      title: "WyreStorm EX-100-KVM-H2 HDBaseT Extender",
      category: "Extender",
      classification: { subClassifications: ["extender"], transportClass: ["HDBaseT"] },
    };
    const result = gateCompareCandidate(copper, {
      competitorClass: "EXTENDER",
      competitorTransport: "Fiber optic HDMI extender",
    });
    expect(result.allowed).toBe(false);
    expect(result.blockedBy.join(" ")).toMatch(/Fiber transport mismatch/i);
  });
});
