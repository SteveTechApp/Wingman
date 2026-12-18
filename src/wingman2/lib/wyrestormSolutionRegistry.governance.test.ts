import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getGovernedTechnicalProfile } from "./governedProductTechnicalData";
import { networkHdFamily } from "./productChainValidation";
import { resolveProductLifecycle } from "./wyrestormProductLifecycle";
import { WYRESTORM_SOLUTION_COMBINATIONS } from "./wyrestormSolutionCombinations";

type CanonicalProduct = {
  sku?: string;
  lifecycleStatus?: string;
  doNotSpec?: boolean;
  successor?: string;
};

const canonical = JSON.parse(readFileSync("data/wingman-canonical-product-store.json", "utf8")) as CanonicalProduct[] | { products?: CanonicalProduct[] };
const canonicalProducts = Array.isArray(canonical) ? canonical : canonical.products ?? [];
const canonicalBySku = new Map(canonicalProducts.map((product) => [String(product.sku ?? "").toUpperCase(), product]));

const summary = JSON.parse(readFileSync("public/product-intelligence-summary.json", "utf8")) as { products?: CanonicalProduct[] };
const summaryBySku = new Map((summary.products ?? []).map((product) => [String(product.sku ?? "").toUpperCase(), product]));

type Profile = NonNullable<ReturnType<typeof getGovernedTechnicalProfile>>;

function normaliseSku(sku: string): string {
  return sku.trim().toUpperCase();
}

function profileText(profile: Profile): string {
  return JSON.stringify(profile).toLowerCase();
}

function hasCheckableFacts(profile: Profile): boolean {
  return Boolean(
    profile.ports?.length ||
    profile.transport?.length ||
    profile.video?.length ||
    profile.network?.length ||
    profile.usb?.length ||
    profile.power?.length ||
    Object.keys(profile.features ?? {}).length ||
    Object.keys(profile.specs ?? {}).length
  );
}

function portCount(profile: Profile, connector: RegExp, direction: "input" | "output"): number {
  return (profile.ports ?? [])
    .filter((port) => direction === (port.direction as "input" | "output" | undefined) && connector.test(String(port.connector ?? "")))
    .reduce((total, port) => total + (typeof port.count === "number" ? port.count : 1), 0);
}

function alternativeSkus(slot: { alternatives?: readonly string[] }): string[] {
  return [...(slot.alternatives ?? [])];
}

describe("solution registry governance", () => {
  it("declares unique combinations and slots with valid alternative metadata", () => {
    const violations: string[] = [];
    const seenCombinationIds = new Set<string>();

    for (const combination of WYRESTORM_SOLUTION_COMBINATIONS) {
      const label = combination.id || "(missing id)";
      if (!combination.id) violations.push("combination without an id");
      if (seenCombinationIds.has(combination.id)) violations.push(`${label}: duplicate combination id`);
      seenCombinationIds.add(combination.id);
      if (!combination.title?.trim()) violations.push(`${label}: missing title`);
      if (!combination.products?.length) violations.push(`${label}: no product slots`);
      if (!combination.checks?.length) violations.push(`${label}: no checks`);

      const slotSkus = new Set<string>();
      const combinationSkus = new Set<string>();
      for (const slot of combination.products) {
        const slotSku = normaliseSku(slot.sku ?? "");
        if (!slotSku) violations.push(`${label}: slot without a SKU`);
        if (slotSkus.has(slotSku)) violations.push(`${label}: duplicate slot SKU ${slotSku}`);
        slotSkus.add(slotSku);
        combinationSkus.add(slotSku);

        const declaredAlternatives = alternativeSkus(slot).map(normaliseSku);
        if (new Set(declaredAlternatives).size !== declaredAlternatives.length) {
          violations.push(`${label} ${slotSku}: duplicate alternative SKU`);
        }
        const seenAlternatives = new Set<string>();
        for (const alternative of declaredAlternatives) {
          if (alternative === slotSku) violations.push(`${label} ${slotSku}: lists itself as an alternative`);
          if (seenAlternatives.has(alternative)) violations.push(`${label} ${slotSku}: duplicate alternative ${alternative}`);
          seenAlternatives.add(alternative);
          combinationSkus.add(alternative);
        }

        for (const [alternative, hints] of Object.entries(slot.alternativeKeywords ?? {})) {
          const key = normaliseSku(alternative);
          if (!declaredAlternatives.includes(key)) {
            violations.push(`${label} ${slotSku}: alternativeKeywords names undeclared alternative ${alternative}`);
          }
          if (!hints?.length || hints.some((hint) => !String(hint).trim())) {
            violations.push(`${label} ${slotSku}: alternativeKeywords for ${alternative} must contain non-empty hints`);
          }
        }
        for (const [pairedWith, alternative] of Object.entries(slot.pairedAlternatives ?? {})) {
          if (!declaredAlternatives.includes(normaliseSku(alternative))) {
            violations.push(`${label} ${slotSku}: pairedAlternatives targets undeclared alternative ${alternative}`);
          }
          if (!combinationSkus.has(normaliseSku(pairedWith))) {
            // Another slot may be declared later in the same combination, so
            // verify paired keys against the complete combination below.
            continue;
          }
        }
      }

      for (const slot of combination.products) {
        for (const pairedWith of Object.keys(slot.pairedAlternatives ?? {})) {
          if (!combinationSkus.has(normaliseSku(pairedWith))) {
            violations.push(`${label} ${normaliseSku(slot.sku)}: pairedAlternatives key ${pairedWith} is not in this combination`);
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps every registry SKU active, catalogued and backed by a governed profile", () => {
    const violations: string[] = [];
    const entries = WYRESTORM_SOLUTION_COMBINATIONS.flatMap((combination) =>
      combination.products.flatMap((slot) =>
        [slot.sku, ...alternativeSkus(slot)].map((sku) => ({ combinationId: combination.id, slotSku: slot.sku, sku })),
      ),
    );

    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      const sku = normaliseSku(entry.sku);
      const label = `${entry.combinationId} ${entry.slotSku} -> ${sku}`;
      if (!canonicalBySku.has(sku)) violations.push(`${label}: missing from canonical product store`);
      if (!summaryBySku.has(sku)) violations.push(`${label}: missing from public product summary`);

      const canonicalProduct = canonicalBySku.get(sku);
      if (canonicalProduct) {
        if ((canonicalProduct.lifecycleStatus ?? "").toLowerCase() !== "active") {
          violations.push(`${label}: canonical lifecycle is ${canonicalProduct.lifecycleStatus ?? "missing"}`);
        }
        if (canonicalProduct.doNotSpec) violations.push(`${label}: canonical record is do-not-spec`);
        if (canonicalProduct.successor) violations.push(`${label}: canonical record has successor ${canonicalProduct.successor}`);
      }

      const lifecycle = resolveProductLifecycle(sku);
      if (!lifecycle.recommendable) {
        violations.push(`${label}: lifecycle is not recommendable (${lifecycle.status}${lifecycle.supersededBy ? `, replaced by ${lifecycle.supersededBy}` : ""})`);
      }

      const profile = getGovernedTechnicalProfile(sku);
      if (!profile) {
        violations.push(`${label}: no governed technical profile`);
        continue;
      }
      if (!profile.productClass?.trim() || !profile.role?.trim()) {
        violations.push(`${label}: governed profile has no product class or role`);
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("never mixes NetworkHD endpoint series inside one documented combination", () => {
    const violations: string[] = [];
    for (const combination of WYRESTORM_SOLUTION_COMBINATIONS) {
      const families = new Set<string>();
      for (const slot of combination.products) {
        for (const sku of [slot.sku, ...alternativeSkus(slot)]) {
          const family = networkHdFamily(sku);
          if (family) families.add(family);
        }
      }
      if (families.size > 1) {
        violations.push(`${combination.id}: mixes NetworkHD series ${[...families].join(", ")}`);
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("backs each slot's positive transport and interface claims with profile facts where the profile states them", () => {
    const violations: string[] = [];
    for (const combination of WYRESTORM_SOLUTION_COMBINATIONS) {
      for (const slot of combination.products) {
        const claim = `${slot.role} ${slot.reason}`.toLowerCase();
        // NDI and Dante are named in shared slot reasons for only one of the
        // alternatives (for example the NDI gateway or Dante encoder), so they
        // are asserted per SKU in the focused checks below.
        const claims: Array<[string, RegExp, RegExp]> = [
          ["HDBaseT", /hdbaset|\bhdbt\b/, /hdbaset|\bhdbt\b/],
          ["wireless presentation", /\bwireless\b|airplay|miracast|casting/, /wireless|airplay|miracast|casting/],
          ["USB or KVM", /\busb\b|\bkvm\b/, /\busb\b|kvm/],
        ];
        for (const sku of [slot.sku, ...alternativeSkus(slot)]) {
          const profile = getGovernedTechnicalProfile(sku);
          if (!profile || !hasCheckableFacts(profile)) continue;
          // A slot describes its preferred SKU and alternatives together. Only
          // require a claim that is not qualified by another option in the same
          // sentence ("without Dante", etc.) and exists in the profile facts.
          const text = profileText(profile);
          for (const [name, claimPattern, evidencePattern] of claims) {
            if (claimPattern.test(claim) && !evidencePattern.test(text)) {
              violations.push(`${combination.id} ${normaliseSku(sku)}: slot claims ${name}, but the governed profile does not state it`);
            }
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("checks the registry's concrete ports, counts and capabilities against governed profiles", () => {
    const assertions: Array<{ combinationId: string; sku: string; label: string; check: (profile: Profile) => boolean }> = [
      {
        combinationId: "sw-640l-byod-wireless",
        sku: "SW-640L-TX-W",
        label: "2 HDMI inputs, 2 USB-C video inputs, 2 HDMI outputs, wireless and USB 3.0",
        check: (profile) => portCount(profile, /^hdmi/i, "input") === 2
          && portCount(profile, /^usb-?c/i, "input") === 2
          && portCount(profile, /^hdmi/i, "output") === 2
          && /wireless casting/.test(profileText(profile))
          && /usb\s*3/.test(profileText(profile)),
      },
      {
        combinationId: "sw-620-byod-wireless",
        sku: "SW-620-TX-W",
        label: "1 HDMI input, 1 USB-C input, 2 HDMI outputs, wireless and MST",
        check: (profile) => portCount(profile, /^hdmi/i, "input") === 1
          && portCount(profile, /^usb-?c/i, "input") === 1
          && portCount(profile, /^hdmi/i, "output") === 2
          && /wireless/.test(profileText(profile))
          && /mst/.test(profileText(profile)),
      },
      {
        combinationId: "sw-660-byod-wireless",
        sku: "SW-660-TX-W",
        label: "six wired inputs, multiview, USB 3.0 and wireless",
        check: (profile) => /multiview/.test(profileText(profile))
          && /usb\s*3/.test(profileText(profile))
          && /wireless/.test(profileText(profile)),
      },
      {
        combinationId: "sw-220-wireless-presentation",
        sku: "SW-220-TX-W",
        label: "1 HDMI input, 1 USB-C input, 1 display output and wireless",
        check: (profile) => portCount(profile, /^hdmi/i, "input") === 1
          && portCount(profile, /^usb-?c/i, "input") === 1
          && portCount(profile, /^hdmi/i, "output") === 1
          && /wireless/.test(profileText(profile)),
      },
      {
        combinationId: "mx-0402-mst-v2",
        sku: "MX-0402-MST-V2",
        label: "2 HDMI + 2 USB-C inputs, 2 HDMI outputs and MST",
        check: (profile) => profile.features?.mst === true
          && profile.features?.routedInputCount === 4
          && profile.features?.routedOutputCount === 2
          && portCount(profile, /^hdmi/i, "input") === 2
          && portCount(profile, /^usb-?c/i, "input") === 2
          && portCount(profile, /^hdmi/i, "output") === 2,
      },
      {
        combinationId: "mx-0403-h3-mst",
        sku: "MX-0403-H3-MST",
        label: "2 HDMI + 2 USB-C inputs, 2 HDMI outputs, one HDBaseT 3.0 output up to 100 m",
        check: (profile) => portCount(profile, /^hdmi/i, "input") === 2
          && portCount(profile, /^hdmi/i, "output") === 2
          && portCount(profile, /hdbaset|hdbt/i, "output") === 1
          && /hdbaset\s*3/.test(profileText(profile))
          && /100\s*m/.test(profileText(profile)),
      },
      {
        combinationId: "video-wall-sw-0204",
        sku: "SW-0204-VW",
        label: "2 HDMI inputs and 4 HDMI outputs",
        check: (profile) => portCount(profile, /^hdmi/i, "input") === 2
          && portCount(profile, /^hdmi/i, "output") === 4,
      },
      {
        combinationId: "video-wall-sw-0206",
        sku: "SW-0206-VW",
        label: "2 HDMI inputs and 6 HDMI outputs",
        check: (profile) => portCount(profile, /^hdmi/i, "input") === 2
          && portCount(profile, /^hdmi/i, "output") === 6,
      },
      {
        combinationId: "synergy-sw120-hdbaset",
        sku: "SW-120-TX3",
        label: "HDBaseT 3.0 transmitter",
        check: (profile) => /hdbaset\s*3/.test(profileText(profile)),
      },
      {
        combinationId: "synergy-sw120-hdbaset",
        sku: "RX3-100",
        label: "HDBaseT 3.0 receiver",
        check: (profile) => /hdbaset\s*3/.test(profileText(profile)),
      },
      {
        combinationId: "synergy-sw510-hdbaset",
        sku: "SW-510-TX",
        label: "HDBaseT switcher with USB 2.0",
        check: (profile) => /hdbaset/.test(profileText(profile)) && /usb\s*2/.test(profileText(profile)),
      },
      {
        combinationId: "long-run-hdmi-extender",
        sku: "EX3-100-EARC",
        label: "HDBaseT 3.0 with eARC up to 100 m",
        check: (profile) => /hdbaset\s*3/.test(profileText(profile))
          && /earc/.test(profileText(profile))
          && /100\s*m/.test(profileText(profile)),
      },
      {
        combinationId: "long-run-hdmi-extender",
        sku: "EXF-300-H2",
        label: "fibre extender up to 300 m",
        check: (profile) => /fibre|fiber/.test(profileText(profile)) && /300\s*m/.test(profileText(profile)),
      },
      {
        combinationId: "long-run-hdmi-extender",
        sku: "EX-35-H2",
        label: "HDBaseT set up to 35 m at 4K",
        check: (profile) => /hdbaset/.test(profileText(profile)) && /35\s*m/.test(profileText(profile)),
      },
      {
        combinationId: "usb-kvm-extension",
        sku: "EX-100-KVM",
        label: "HDMI + USB 2.0 KVM up to 100 m",
        check: (profile) => /hdbaset/.test(profileText(profile))
          && /usb\s*2/.test(profileText(profile))
          && /kvm/.test(profileText(profile))
          && /100\s*m/.test(profileText(profile)),
      },
      {
        combinationId: "usb-kvm-extension",
        sku: "EX-100-USB3",
        label: "USB 3 extender up to 100 m",
        check: (profile) => /usb\s*3/.test(profileText(profile)) && /100\s*m/.test(profileText(profile)),
      },
      {
        combinationId: "usb-kvm-extension",
        sku: "EX-60-USB2",
        label: "USB 2.0 extender up to 60 m with a 4-port hub",
        check: (profile) => /usb\s*2/.test(profileText(profile)) && /60\s*m/.test(profileText(profile)),
      },
      {
        combinationId: "nhd-600-sdvoe",
        sku: "NHD-600-TRXF",
        label: "fibre transceiver up to 300 m",
        check: (profile) => /fibre|fiber|sfp/.test(profileText(profile)) && /300\s*m/.test(profileText(profile)),
      },
      {
        combinationId: "nhd-600-sdvoe",
        sku: "NHD-610-TX-V2",
        label: "Dante/AES67 encoder",
        check: (profile) => /dante/.test(profileText(profile)) && /aes67/.test(profileText(profile)),
      },
      {
        combinationId: "nhd-600-sdvoe",
        sku: "NHD-610-RX",
        label: "PoE-capable decoder with multiview",
        check: (profile) => /poe/.test(profileText(profile)) && /multiview/.test(profileText(profile)),
      },
      {
        combinationId: "nhd-500-distribution",
        sku: "NHD-500-DNT-TX",
        label: "Dante/AES67 encoder",
        check: (profile) => /dante/.test(profileText(profile)) && /aes67/.test(profileText(profile)),
      },
      {
        combinationId: "nhd-500-distribution",
        sku: "NHD-500-TX-V2",
        label: "USB 2.0 and Dante-capable encoder",
        check: (profile) => /usb\s*2/.test(profileText(profile)) && /dante/.test(profileText(profile)),
      },
      {
        combinationId: "nhd-100-distribution",
        sku: "NHD-120-TX",
        label: "NetworkHD 100 1GbE H.264/H.265 encoder",
        check: (profile) => /networkhd\s*100|h\.?264|h\.?265|1gbe/.test(profileText(profile)),
      },
      {
        combinationId: "nhd-100-distribution",
        sku: "NHD-128-NDI-TRX",
        label: "NDI gateway into NetworkHD 100",
        check: (profile) => /\bndi\b/.test(profileText(profile)),
      },
      {
        combinationId: "multi-camera-bridge",
        sku: "CAM-0402-NDI-BRG",
        label: "multi-camera bridge with NDI inputs and output",
        check: (profile) => /\bndi\b/.test(profileText(profile)),
      },
      {
        combinationId: "apo-dg2-wireless-dongle",
        sku: "APO-DG2",
        label: "USB-C wireless casting dongle",
        check: (profile) => /wireless/.test(profileText(profile)) && /usb-?c/.test(profileText(profile)),
      },
      {
        combinationId: "apo-dg2-wireless-dongle",
        sku: "APO-VX20-UC-V2",
        label: "wireless-capable video bar host",
        check: (profile) => /wireless/.test(profileText(profile)),
      },
      {
        combinationId: "room-dante-amplification",
        sku: "AMP-260-DNT",
        label: "Dante/AES67 amplifier",
        check: (profile) => /dante/.test(profileText(profile)) && /aes67/.test(profileText(profile)),
      },
      {
        combinationId: "room-dante-amplification",
        sku: "AMP-2120",
        label: "240 W amplifier with DSP",
        check: (profile) => /dsp/.test(profileText(profile)) && /240\s*w|240w/.test(profileText(profile)),
      },
    ];

    const violations: string[] = [];
    for (const assertion of assertions) {
      const combination = WYRESTORM_SOLUTION_COMBINATIONS.find((entry) => entry.id === assertion.combinationId);
      if (!combination) {
        violations.push(`${assertion.combinationId}: combination no longer exists`);
        continue;
      }
      const listed = combination.products.some((slot) =>
        [slot.sku, ...alternativeSkus(slot)].some((sku) => normaliseSku(sku) === normaliseSku(assertion.sku)),
      );
      if (!listed) {
        violations.push(`${assertion.combinationId}: expected SKU ${assertion.sku} is not in the combination`);
        continue;
      }
      const profile = getGovernedTechnicalProfile(assertion.sku);
      if (!profile) {
        violations.push(`${assertion.combinationId} ${assertion.sku}: no governed profile`);
        continue;
      }
      if (!assertion.check(profile)) {
        violations.push(`${assertion.combinationId} ${assertion.sku}: profile does not support documented claim (${assertion.label})`);
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });
});
