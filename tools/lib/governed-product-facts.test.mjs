import { describe, expect, it } from "vitest";
import {
  extractNetworkPortClaims,
  extractNetworkSpeedClaims,
  extractNonPoePortCounts,
  extractPoeBudgetClaims,
  extractPoePortCounts,
  extractPoeStandards,
  extractPsuWatts,
  extractSfpPlusPortCounts,
  hasZeroSfpPlusClaim,
  projectGovernedFacts,
} from "./governed-product-facts.mjs";

const m4250Profile = {
  sku: "M4250-TEST",
  status: "review-required",
  productType: "Pre-configured network switch",
  transport: ["Ethernet", "1GbE", "10G uplink", "NetworkHD AV over IP"],
  network: ["NetworkHD", "1GbE", "10G uplink", "PoE"],
  power: ["PoE+ 240 W total budget"],
  ports: [
    { count: 8, connector: "RJ45", direction: "bidirectional", category: "network", detail: "8x 1G PoE+ ports" },
    { count: 2, connector: "RJ45", direction: "bidirectional", category: "network", detail: "2x 1G non-PoE ports" },
    { count: 2, connector: "SFP+", direction: "bidirectional", category: "network", detail: "2x 1G/10G SFP+ uplinks" },
  ],
  specs: {
    poe: true,
    poePortCount: 8,
    nonPoePortCount: 2,
    sfpPlusPortCount: 2,
    poeBudgetWatts: 240,
    networkPorts: 10,
    networkSpeed: "1GbE",
    poeStandard: "802.3at",
  },
  checks: [],
  warnings: [],
};

const m4324Profile = {
  sku: "M4300-NO-POE-TEST",
  status: "review-required",
  productType: "Pre-configured network switch",
  transport: ["Ethernet", "10GbE", "NetworkHD AV over IP"],
  network: ["NetworkHD", "10GbE"],
  power: ["No PoE"],
  ports: [
    { count: 24, connector: "RJ45", direction: "bidirectional", category: "network", detail: "24x non-PoE copper ports" },
    { count: 4, connector: "SFP+", direction: "bidirectional", category: "network", detail: "4x SFP+ ports shared with copper ports" },
  ],
  specs: {
    poe: false,
    poePortCount: 0,
    nonPoePortCount: 24,
    sfpPlusPortCount: 4,
    poeBudgetWatts: 0,
    networkPorts: 24,
    networkSpeed: "10GbE",
  },
  checks: [],
  warnings: [],
};

describe("governed product facts", () => {
  it("extracts switch numeric claims without treating per-port wattage or SFPs as PoE ports", () => {
    expect(extractPoeBudgetClaims("16x 10GBASE-T PoE+ ports (802.3at, up to 30W per port) with a 199W PoE budget.")).toEqual([199]);
    expect(extractPoeBudgetClaims("8x 1G PoE+ 240W, 2x 1G and 2xSFP+ ports.")).toEqual([240]);
    expect(extractPoeBudgetClaims("PoE+ power up to the 960W budget.")).toEqual([960]);
    expect(extractPoeBudgetClaims("PoE+ 30W ports")).toEqual([]);
    expect(extractPoePortCounts("24x 1G PoE+ ports with 480W and 2x 1G non-PoE ports")).toEqual([24]);
    expect(extractPoePortCounts("16x 100M/1G/2.5G/5G/10GBASE-T PoE+ ports")).toEqual([16]);
    expect(extractPoePortCounts("8 total PoE+ ports")).toEqual([8]);
    expect(extractPoePortCounts("8 copper PoE+ ports")).toEqual([8]);
    expect(extractNonPoePortCounts("24x10G non PoE, 4xSFP+(shared) ports")).toEqual([24]);
    expect(extractNonPoePortCounts("2 copper non-PoE ports")).toEqual([2]);
    expect(extractSfpPlusPortCounts("8xSFP+ ports and 2x SFP+ uplinks")).toEqual([2, 8]);
    expect(extractNetworkPortClaims("26-port 1GbE copper layout and 24 ports in total")).toEqual([24, 26]);
    expect(extractPsuWatts("a 199W PoE budget from the included 299W power supply")).toEqual([299]);
    expect(extractPoeStandards("802.3at PoE+ ports and 802.3bt uplinks")).toEqual(["802.3at", "802.3bt"]);
    expect(extractNetworkSpeedClaims("1GbE AV-over-IP switch with 10GbE SFP+ uplinks")).toEqual(["1GbE"]);
    expect(extractNetworkSpeedClaims("This is a 10G switch")).toEqual(["10GbE"]);
    expect(hasZeroSfpPlusClaim("no dedicated SFP+ uplinks")).toBe(true);
    expect(hasZeroSfpPlusClaim("4x SFP+ ports shared with copper ports")).toBe(false);
  });

  it("projects governed switch facts and fixes stale speed and false negation tags", () => {
    const record = {
      sku: "M4250-TEST",
      features: ["10G switch", "Non-PoE", "PoE / PoH / PoC", "SFP / fibre"],
      featureTags: ["10G switch", "PoE / PoH / PoC"],
      tags: ["10G switch", "Non-PoE", "PoE / PoH / PoC"],
      capabilities: ["Ethernet", "10G", "PoE / PoH / PoC"],
      searchTerms: ["10G switch", "engineered for 1G AV over IP"],
      productClassification: {
        productSubType: "10G switch",
        classificationPath: ["Network switch", "10G switch"],
        transportClass: ["Ethernet", "10G"],
        signalDomains: ["Network", "Power"],
      },
      technicalProfile: {
        power: { poe: true, evidence: [] },
        network: { present: true, linkSpeeds: ["1G", "10G"], powerOverNetwork: ["PoE"] },
        features: [{ id: "poe", label: "PoE / PoH / PoC" }],
        featureGroups: { Power: ["PoE / PoH / PoC"] },
        transports: ["Ethernet", "10G", "NetworkHD AV over IP"],
        io: { ports: [] },
      },
    };
    const next = projectGovernedFacts(record, m4250Profile);
    expect(next.features).toContain("1GbE switch");
    expect(next.features).not.toContain("10G switch");
    expect(next.features).not.toContain("Non-PoE");
    expect(next.tags).not.toContain("Non-PoE");
    expect(next.productClassification.productSubType).toBe("1GbE switch");
    expect(next.productClassification.transportClass).toEqual(["Ethernet", "1GbE", "10G uplink"]);
    expect(next.technicalProfile.network.linkSpeeds).toEqual(["1GbE", "10GbE"]);
    expect(next.technicalProfile.specs.poeBudgetWatts).toBe(240);
    expect(next.technicalProfile.io.ports).toHaveLength(3);
    expect(next.connectors).toEqual(["RJ45", "SFP+"]);
    expect(projectGovernedFacts(next, m4250Profile)).toEqual(next);
  });

  it("projects ports from a non-switch profile without rewriting its other facts", () => {
    const record = {
      sku: "MX-0402",
      features: ["HDMI over IP"],
      technicalProfile: {
        features: [{ id: "transport", label: "HDMI over IP" }],
        io: { ports: [{ count: 1, connector: "RJ45", category: "network" }] },
      },
    };
    const profile = {
      sku: "MX-0402",
      status: "approved",
      productType: "AV over IP encoder",
      ports: [
        { count: 1, connector: "HDMI", direction: "input", category: "video" },
        { count: 1, connector: "RJ45", direction: "bidirectional", category: "network" },
      ],
    };
    const next = projectGovernedFacts(record, profile);
    expect(next.features).toEqual(["HDMI over IP"]);
    expect(next.technicalProfile.features).toEqual(record.technicalProfile.features);
    expect(next.technicalProfile.io.ports).toEqual(profile.ports);
    expect(projectGovernedFacts(next, profile)).toEqual(next);
  });

  it("normalizes profile spec aliases into canonical projected specs", () => {
    const aliasProfile = {
      ...m4250Profile,
      sku: "ALIAS-TEST",
      specs: {
        poe: true,
        poeBudgetW: 240,
        poePortCount: 8,
        nonPoePortCount: 2,
        sfpPlusPorts: 2,
        networkPorts: 10,
        networkSpeedGbps: 1,
        poeStandard: "PoE+ (802.3at)",
      },
    };
    const next = projectGovernedFacts({ sku: "ALIAS-TEST", technicalProfile: {}, features: [], tags: [] }, aliasProfile);
    expect(next.specs.networkSpeed).toBe("1GbE");
    expect(next.technicalProfile.specs.networkSpeed).toBe("1GbE");
    expect(next.specs.poeBudgetWatts).toBe(240);
    expect(next.specs.sfpPlusPortCount).toBe(2);
    expect(next.specs.poeStandard).toBe("802.3at");
    expect(projectGovernedFacts(next, aliasProfile)).toEqual(next);
  });

  it("removes PoE feature claims when the governed profile has no PoE", () => {
    const record = {
      sku: "M4300-NO-POE-TEST",
      description: "10GbE 24-port switch",
      features: ["PoE / PoH / PoC", "10G switch"],
      tags: ["PoE / PoH / PoC"],
      capabilities: ["PoE", "Ethernet", "10G"],
      productClassification: { signalDomains: ["Network", "Power"] },
      technicalProfile: {
        power: { poe: true, evidence: ["PoE supported"] },
        network: { powerOverNetwork: ["PoE"] },
        featureGroups: { Power: ["PoE / PoH / PoC"] },
        features: [{ id: "poe", label: "PoE / PoH / PoC" }],
        io: { ports: [] },
      },
    };
    const next = projectGovernedFacts(record, m4324Profile);
    expect(next.features).not.toContain("PoE / PoH / PoC");
    expect(next.tags).not.toContain("PoE / PoH / PoC");
    expect(next.capabilities).not.toContain("PoE");
    expect(next.productClassification.signalDomains).toEqual(["Network"]);
    expect(next.technicalProfile.power.poe).toBe(false);
    expect(next.technicalProfile.power.evidence).toEqual([]);
    expect(next.technicalProfile.network.powerOverNetwork).toEqual([]);
    expect(next.technicalProfile.featureGroups.Power).toBeUndefined();
    expect(next.technicalProfile.features.some((feature) => feature.id === "poe")).toBe(false);
    expect(next.technicalProfile.specs.poe).toBe(false);
    expect(projectGovernedFacts(next, m4324Profile)).toEqual(next);
  });
});
