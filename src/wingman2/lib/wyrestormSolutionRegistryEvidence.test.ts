import { describe, expect, it } from "vitest";
import { getGovernedTechnicalProfile, type GovernedProductProfile } from "./governedProductTechnicalData";
import { resolveProductLifecycle } from "./wyrestormProductLifecycle";
import { WYRESTORM_SOLUTION_COMBINATIONS, type SolutionCombination } from "./wyrestormSolutionCombinations";
import {
  auditSolutionRegistryEvidence,
  solutionRegistryEntries,
  type SolutionEvidenceCategory,
  type SolutionLifecycleEvidence,
  type SolutionRegistryEvidenceDependencies,
} from "./wyrestormSolutionRegistryEvidence";

function fixtureProfile(overrides: Partial<GovernedProductProfile> = {}): GovernedProductProfile {
  return {
    sku: "TEST-SKU",
    status: "verified",
    productClass: "PRESENTATION",
    role: "Fixture presentation switcher",
    productType: "Presentation switcher",
    transport: ["HDMI"],
    ports: [],
    video: [],
    usb: [],
    power: [],
    dependencies: [],
    checks: [],
    warnings: [],
    evidence: [],
    ...overrides,
  };
}

function fixtureCombination(summary: string, check = ""): SolutionCombination {
  return {
    id: "fixture-combination",
    title: "Fixture combination",
    capability: "fixture",
    summary,
    keywords: ["fixture"],
    products: [
      {
        sku: "TEST-SKU",
        alternatives: ["ALT-SKU"],
        role: "Fixture product slot",
        requirement: "required",
        reason: "Fixture slot reason.",
      },
    ],
    checks: check ? [check] : ["Confirm fixture requirements."],
  };
}

function auditFixture(
  combination: SolutionCombination,
  profiles: Record<string, GovernedProductProfile | undefined>,
  lifecycles: Record<string, SolutionLifecycleEvidence | undefined> = {
    "TEST-SKU": { recommendable: true, status: "active" },
    "ALT-SKU": { recommendable: true, status: "active" },
  },
) {
  const dependencies: SolutionRegistryEvidenceDependencies = {
    getProfile: (sku) => profiles[sku.toUpperCase()],
    getLifecycle: (sku) => lifecycles[sku.toUpperCase()],
  };
  return auditSolutionRegistryEvidence([combination], dependencies);
}

describe("solution registry evidence audit", () => {
  const entries = solutionRegistryEntries(WYRESTORM_SOLUTION_COMBINATIONS);

  it("checks every registry SKU and alternative against real lifecycle and governed profile evidence", () => {
    const visitedProfiles = new Set<string>();
    const visitedLifecycles = new Set<string>();
    const violations = auditSolutionRegistryEvidence(WYRESTORM_SOLUTION_COMBINATIONS, {
      getProfile: (sku) => {
        visitedProfiles.add(sku.toUpperCase());
        return getGovernedTechnicalProfile(sku);
      },
      getLifecycle: (sku) => {
        visitedLifecycles.add(sku.toUpperCase());
        return resolveProductLifecycle(sku);
      },
    });

    const expectedSkus = new Set(entries.map((entry) => entry.sku));
    expect(entries.length).toBeGreaterThan(0);
    expect(new Set(entries.map((entry) => entry.isAlternative))).toEqual(new Set([true, false]));
    expect(visitedLifecycles).toEqual(expectedSkus);
    expect(visitedProfiles).toEqual(expectedSkus);
    expect(violations, violations.map((violation) => `[${violation.category}] ${violation.combinationId} ${violation.sku}: ${violation.message}`).join("\n")).toEqual([]);
  });

  it("flags a non-recommendable lifecycle for a declared alternative", () => {
    const combination = fixtureCombination("Fixture combination for TEST-SKU.");
    const violations = auditFixture(
      combination,
      {
        "TEST-SKU": fixtureProfile({ sku: "TEST-SKU" }),
        "ALT-SKU": fixtureProfile({ sku: "ALT-SKU" }),
      },
      {
        "TEST-SKU": { recommendable: true, status: "active" },
        "ALT-SKU": { recommendable: false, status: "superseded", supersededBy: "NEW-SKU" },
      },
    );
    expect(violations).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: "lifecycle", sku: "ALT-SKU", message: expect.stringContaining("NEW-SKU") }),
    ]));
  });

  it("flags a port-count mismatch on a declared alternative", () => {
    const combination = fixtureCombination("Fixture combination for TEST-SKU.", "ALT-SKU has 2 HDMI inputs and 1 HDMI output.");
    const primary = fixtureProfile({
      sku: "TEST-SKU",
      ports: [
        { count: 2, connector: "HDMI", direction: "input", category: "video", detail: "2x HDMI in" },
        { count: 1, connector: "HDMI", direction: "output", category: "video", detail: "1x HDMI out" },
      ],
    });
    const alternative = fixtureProfile({
      sku: "ALT-SKU",
      ports: [
        { count: 1, connector: "HDMI", direction: "input", category: "video", detail: "1x HDMI in" },
        { count: 1, connector: "HDMI", direction: "output", category: "video", detail: "1x HDMI out" },
      ],
    });
    const violations = auditFixture(combination, { "TEST-SKU": primary, "ALT-SKU": alternative });
    expect(violations).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: "ports", sku: "ALT-SKU", message: expect.stringContaining("claims 2 HDMI input(s), profile has 1") }),
    ]));
  });

  it("flags generic HDMI and USB input counts on a declared alternative", () => {
    const combination = fixtureCombination("Fixture combination for TEST-SKU.", "ALT-SKU has 2 HDMI + 2 USB inputs and 1 HDMI output.");
    const primary = fixtureProfile({ sku: "TEST-SKU" });
    const alternative = fixtureProfile({
      sku: "ALT-SKU",
      ports: [
        { count: 1, connector: "HDMI", direction: "input", category: "video" },
        { count: 1, connector: "USB 3.0 Type A", direction: "input", category: "usb" },
        { count: 1, connector: "HDMI", direction: "output", category: "video" },
      ],
    });
    const violations = auditFixture(combination, { "TEST-SKU": primary, "ALT-SKU": alternative });
    const messages = violations.filter((violation) => violation.category === "ports").map((violation) => violation.message).join("\n");
    expect(messages).toContain("claims 2 HDMI inputs, profile has 1");
    expect(messages).toContain("claims 2 USB inputs, profile has 1");
  });

  it("flags connector claims without profile interface evidence", () => {
    const combination = fixtureCombination("Fixture combination for TEST-SKU.", "ALT-SKU switches HDMI and VGA sources.");
    const primary = fixtureProfile({ sku: "TEST-SKU" });
    const alternative = fixtureProfile({ sku: "ALT-SKU", transport: ["HDBaseT 3.0"] });
    const violations = auditFixture(combination, { "TEST-SKU": primary, "ALT-SKU": alternative });
    const messages = violations.filter((violation) => violation.category === "ports" && violation.sku === "ALT-SKU").map((violation) => violation.message).join("\n");
    expect(messages).toContain("claims HDMI interface without profile evidence");
    expect(messages).toContain("claims VGA interface without profile evidence");
  });

  it("flags missing transport evidence for HDBaseT, Dante, NDI and wireless claims", () => {
    const combination = fixtureCombination(
      "Fixture combination for TEST-SKU.",
      "ALT-SKU supports HDBaseT 3.0, Dante, NDI and AirPlay/Miracast.",
    );
    const primary = fixtureProfile({ sku: "TEST-SKU" });
    const alternative = fixtureProfile({
      sku: "ALT-SKU",
      transport: ["HDBaseT 3.0"],
    });
    const violations = auditFixture(combination, { "TEST-SKU": primary, "ALT-SKU": alternative })
      .filter((violation) => violation.category === "transport" && violation.sku === "ALT-SKU");
    const messages = violations.map((violation) => violation.message).join("\n");
    expect(messages).toContain("Dante");
    expect(messages).toContain("NDI");
    expect(messages).toContain("wireless presentation");
    expect(messages).not.toMatch(/claims HDBaseT/);
  });

  it("does not flag transport terms that the copy negates", () => {
    const combination = fixtureCombination(
      "Fixture combination for TEST-SKU.",
      "ALT-SKU supports HDBaseT 3.0 with no Dante, AES67 or NDI.",
    );
    const primary = fixtureProfile({ sku: "TEST-SKU" });
    const alternative = fixtureProfile({ sku: "ALT-SKU", transport: ["HDBaseT 3.0"] });
    const violations = auditFixture(combination, { "TEST-SKU": primary, "ALT-SKU": alternative })
      .filter((violation) => violation.category === "transport" && violation.sku === "ALT-SKU");
    expect(violations).toEqual([]);
  });

  it("flags reach claims that the profile does not state", () => {
    const combination = fixtureCombination(
      "Fixture combination for TEST-SKU.",
      "ALT-SKU extends HDMI up to 70 m.",
    );
    const primary = fixtureProfile({ sku: "TEST-SKU" });
    const alternative = fixtureProfile({
      sku: "ALT-SKU",
      transport: ["HDBaseT up to 35 m"],
    });
    const violations = auditFixture(combination, { "TEST-SKU": primary, "ALT-SKU": alternative });
    expect(violations).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: "reach", sku: "ALT-SKU", message: expect.stringContaining("claims 70 m") }),
    ]));
  });

  it("requires structured PoE and charging power evidence", () => {
    const combination = fixtureCombination(
      "Fixture combination for TEST-SKU.",
      "ALT-SKU supports PoE, PoE+ and 60 W USB-C charging.",
    );
    const primary = fixtureProfile({ sku: "TEST-SKU" });
    const alternative = fixtureProfile({
      sku: "ALT-SKU",
      power: ["12V DC power adapter"],
      ports: [{ count: 1, connector: "USB-C", direction: "input", category: "video", detail: "USB-C input; local PSU alternative to PoE" }],
    });
    const violations = auditFixture(combination, { "TEST-SKU": primary, "ALT-SKU": alternative })
      .filter((violation) => violation.category === "power" && violation.sku === "ALT-SKU");
    const messages = violations.map((violation) => violation.message).join("\n");
    expect(messages).toContain("claims PoE without");
    expect(messages).toContain("PoE+");
    expect(messages).toContain("60 W charging");
  });

  it("flags missing USB generation and connector evidence", () => {
    const combination = fixtureCombination(
      "Fixture combination for TEST-SKU.",
      "ALT-SKU supports USB 3.2 Gen 1 and USB-C.",
    );
    const primary = fixtureProfile({ sku: "TEST-SKU" });
    const alternative = fixtureProfile({
      sku: "ALT-SKU",
      usb: ["USB 2.0"],
      ports: [{ count: 1, connector: "USB Type B", direction: "input", category: "usb", detail: "USB 2.0 host" }],
    });
    const violations = auditFixture(combination, { "TEST-SKU": primary, "ALT-SKU": alternative })
      .filter((violation) => violation.category === "usb" && violation.sku === "ALT-SKU");
    const messages = violations.map((violation) => violation.message).join("\n");
    expect(messages).toContain("USB 3.x");
    expect(messages).toContain("USB-C");
  });

  it("returns no violations when every supported claim has profile evidence", () => {
    const combination = fixtureCombination(
      "TEST-SKU has 2 HDMI inputs and 1 HDMI output, supports HDBaseT 3.0, USB 3.0, PoE+ and reach up to 100 m.",
      "ALT-SKU has 1 HDMI input and 1 HDMI output, supports HDBaseT 3.0, USB 3.0, PoE+ and reach up to 70 m.",
    );
    const primary = fixtureProfile({
      sku: "TEST-SKU",
      transport: ["HDBaseT 3.0 up to 100 m", "USB 3.0"],
      usb: ["USB 3.0"],
      power: ["802.3at PoE+"],
      ports: [
        { count: 2, connector: "HDMI", direction: "input", category: "video" },
        { count: 1, connector: "HDMI", direction: "output", category: "video" },
      ],
    });
    const alternative = fixtureProfile({
      sku: "ALT-SKU",
      transport: ["HDBaseT 3.0 up to 70 m", "USB 3.0"],
      usb: ["USB 3.0"],
      power: ["802.3at PoE+"],
      ports: [
        { count: 1, connector: "HDMI", direction: "input", category: "video" },
        { count: 1, connector: "HDMI", direction: "output", category: "video" },
      ],
    });
    const violations = auditFixture(combination, { "TEST-SKU": primary, "ALT-SKU": alternative });
    const categories = new Set<SolutionEvidenceCategory>(violations.map((violation) => violation.category));
    expect(violations).toEqual([]);
    expect(categories.size).toBe(0);
  });
});
