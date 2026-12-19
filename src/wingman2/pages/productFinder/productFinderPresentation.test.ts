import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { WingmanProductLike } from "../../lib/productClassification";
import { selectWingmanProducts } from "../../lib/productSelectorEngine";
import { preferredSkuForCombination } from "../../lib/wyrestormSolutionKnowledge";
import { matchPresentationProduct, presentationWorkflowQuestions, recommendPresentationSystem } from "./productFinderPresentation";
import { rankProductFinderCandidates } from "./productFinderRanking";

const { products } = JSON.parse(readFileSync("public/product-intelligence-summary.json", "utf8")) as {
  products: WingmanProductLike[];
};
const catalogue = selectWingmanProducts(products, {
  mode: "finder", includeAccessories: false, includeCables: false, includeDependencies: false,
  includeDiscontinued: false, includeBrowseOnly: false,
});
const eligibleSkus = new Set(catalogue.filter(({ eligible }) => eligible).map(({ sku }) => sku));
const mixed = { "presentation-connection": "presentation-mixed" };
const wired = { "presentation-connection": "presentation-both" };

function find(answers: Record<string, string>) {
  return rankProductFinderCandidates(catalogue, "present", [], answers).map(({ sku }) => sku);
}

describe("presentation and BYOD qualification", () => {
  it("asks about wired formats and charging only on relevant paths", () => {
    const wireless = presentationWorkflowQuestions({ "presentation-connection": "presentation-wireless" });
    expect(wireless.map(({ id }) => id)).toContain("presentation-wireless-method");
    expect(wireless.map(({ id }) => id)).not.toContain("presentation-wired-video");
    expect(wireless.map(({ id }) => id)).not.toContain("presentation-charging");
    expect(wireless.flatMap(({ options }) => options.map(({ id }) => id))).not.toContain("presentation-mst");
    expect(presentationWorkflowQuestions(wired).map(({ id }) => id)).toContain("presentation-charging");
  });

  it("separates casting, wired room USB and wireless room USB", () => {
    const wirelessMeetingDescription = matchPresentationProduct("SW-620-TX-W", { ...mixed, "presentation-meeting": "meeting-wireless" })?.description ?? "";
    expect(wirelessMeetingDescription).toContain("APO-DG2");
    expect(wirelessMeetingDescription).not.toContain("APO-DG2-PRO");
    expect(find({ ...mixed, "presentation-meeting": "share-only" })).toContain("SW-220-TX-W");
    const wireless = find({ ...mixed, "presentation-meeting": "meeting-wireless" });
    expect(wireless).toContain("SW-620-TX-W");
    expect(wireless).not.toContain("SW-220-TX-W");
    expect(find({ ...mixed, "presentation-meeting": "meeting-hdmi" })).not.toContain("SW-220-TX-W");
    expect(find({ ...mixed, "presentation-meeting": "meeting-bar" })).toEqual(["APO-VX20-UC-V2"]);
  });

  it("qualifies window capacity, input count and the two-screen MST mode separately", () => {
    const mst = { ...mixed, "presentation-sharing": "presentation-mst" };
    expect(find({ ...mst, "presentation-wired-sources": "6" })).toEqual(["SW-660-TX-W"]);
    expect(find({ ...mst, "presentation-wired-sources": "6", "presentation-usbc-sources": "1" })).toEqual([]);
    expect(find({ ...mst, "presentation-wired-sources": "6", "presentation-usbc-sources": "2" })).toEqual(["SW-660-TX-W"]);
    expect(find({ ...mst, "presentation-wired-sources": "4" })).toContain("SW-640L-TX-W");
    expect(find({ ...mixed, "presentation-sharing": "presentation-multiview-four" })).not.toContain("SW-620-TX-W");
    expect(find({ ...mst, "presentation-wired-video": "4k60" })).toEqual([]);
    expect(find({ ...wired, "presentation-sharing": "presentation-independent", "presentation-wired-video": "4k60" }))
      .toContain("MX-0402-MST-V2");
  });

  it("limits power claims and confirms the single-display HDBaseT route", () => {
    expect(find({ ...mixed, "presentation-charging": "100" })).toEqual(["SW-620-TX-W"]);
    const remote = { ...wired, "presentation-display-link": "remote-hdbaset", "presentation-wired-sources": "4" };
    expect(find(remote)).toContain("MX-0403-H3-MST");
    expect(find(remote)).not.toContain("MX-0402-MST-V2");
    expect(find({ ...remote, "presentation-wired-sources": "2" })).toContain("SW-120-TX3");
    expect(find(wired)).not.toContain("SW-120-TX3");
    expect(find({ "presentation-connection": "presentation-legacy" })).toEqual(["SW-510-TX"]);
    expect(matchPresentationProduct("SW-620L-TX-W", mixed)).toBeUndefined();
  });

  it("reserves large presentation matrices for requirements their inputs and outputs cover", () => {
    expect(find({ ...wired, "presentation-wired-sources": "8", "presentation-sharing": "presentation-independent-four" }).sort())
      .toEqual(["MX-0804-EDC", "MX-1007-HYB"]);
    expect(find({ ...mixed, "presentation-wired-sources": "8" })).toEqual([]);
  });

  it("fills an HDMI input shortfall while retaining laptop MST and wireless conferencing", () => {
    const answers = {
      ...mixed,
      "presentation-sharing": "presentation-mst",
      "presentation-meeting": "meeting-wireless",
      "presentation-wired-sources": "6",
      "presentation-usbc-sources": "1",
      "presentation-wired-video": "4k30",
    };
    expect(find(answers)).toEqual([]);
    const system = recommendPresentationSystem(eligibleSkus, answers);
    expect(system?.sku).toBe("SW-660-TX-W");
    expect(system?.companions).toMatchObject([{ sku: "EXP-SW-0401-H2", connection: expect.stringContaining("2 HDMI sources") }]);
    expect(recommendPresentationSystem(eligibleSkus, {
      ...answers, "presentation-sharing": "presentation-one-at-time", "presentation-display-link": "remote-hdbaset",
    })?.companions).toMatchObject([{ sku: "EXP-SW-0401-H2" }, { sku: "EX3-100-EARC" }]);
    expect(recommendPresentationSystem(eligibleSkus, { ...answers, "presentation-sharing": "presentation-multiview-four" })).toBeUndefined();
    expect(recommendPresentationSystem(eligibleSkus, { ...answers, "presentation-meeting": "meeting-hdmi" })).toBeUndefined();
    expect(recommendPresentationSystem(eligibleSkus, { ...answers, "presentation-charging": "100" })).toBeUndefined();
  });

  it("can extend an HDMI output to a remote screen or mirror it to two local screens", () => {
    const remote = recommendPresentationSystem(eligibleSkus, {
      ...mixed,
      "presentation-meeting": "meeting-wireless",
      "presentation-sharing": "presentation-one-at-time",
      "presentation-display-link": "remote-hdbaset",
    });
    expect(remote?.companions).toMatchObject([{ sku: "EX3-100-EARC", connection: expect.stringContaining("100 m on Cat6a") }]);

    const mirrored = {
      ...mixed, "presentation-wired-sources": "6", "presentation-usbc-sources": "1",
      "presentation-meeting": "share-only", "presentation-sharing": "presentation-mirror",
      "presentation-charging": "100",
    };
    const local = { ...mixed, "presentation-charging": "100", "presentation-sharing": "presentation-mirror" };
    expect(recommendPresentationSystem(eligibleSkus, local)?.companions).toMatchObject([{ sku: "EXP-SP-0102-H2" }]);
    expect(recommendPresentationSystem(eligibleSkus, { ...local, "presentation-sharing": "presentation-independent" })).toBeUndefined();
    expect(recommendPresentationSystem(eligibleSkus, mirrored)).toBeUndefined();
  });

  it("uses affirmative option labels, not helper details or optional wording, for influence", () => {
    const base = {
      "presentation-connection": "presentation-both",
      "presentation-meeting": "meeting-wireless",
      "presentation-sharing": "presentation-mirror",
    };
    const noWirelessMethod = recommendPresentationSystem(eligibleSkus, base);
    expect(noWirelessMethod?.sku).toBe("SW-620-TX-W");
    expect(noWirelessMethod?.weightedRegistryBoost).toBe(0);

    const optionalCharging = recommendPresentationSystem(eligibleSkus, { ...base, "presentation-charging": "no-charging" });
    expect(optionalCharging?.sku).toBe("SW-620-TX-W");
    expect(optionalCharging?.weightedRegistryBoost).toBe(0);

    const dongle = recommendPresentationSystem(eligibleSkus, {
      "presentation-connection": "presentation-mixed",
      "presentation-meeting": "meeting-wireless",
      "presentation-sharing": "presentation-mirror",
      "presentation-wired-sources": "6",
      "presentation-usbc-sources": "2",
      "presentation-wireless-method": "dongle",
    });
    expect(dongle?.sku).toBe("SW-640L-TX-W");
    expect(dongle?.weightedRegistryBoost).toBe(12);
  });

  it("uses registry influence before choosing the presentation system lead", () => {
    // SW-510-TX has less port excess, but the documented SW-220-TX-W
    // combination matches these sharing requirements and takes the lead.
    const system = recommendPresentationSystem(eligibleSkus, {
      "presentation-connection": "presentation-both",
      "presentation-meeting": "share-only",
      "presentation-sharing": "presentation-mirror",
    });
    expect(system?.sku).toBe("SW-220-TX-W");
    expect(system?.weightedRegistryBoost).toBe(12);
    expect(system?.companions).toMatchObject([
      { sku: preferredSkuForCombination("presentation-hdmi-splitter-addon") },
    ]);
  });

  it("chooses presentation companions from the combination registry", () => {
    const answers = {
      ...mixed,
      "presentation-meeting": "meeting-wireless",
      "presentation-sharing": "presentation-one-at-time",
      "presentation-wired-sources": "6",
      "presentation-usbc-sources": "1",
      "presentation-wired-video": "4k30",
      "presentation-display-link": "remote-hdbaset",
    };
    const companions = recommendPresentationSystem(eligibleSkus, answers)?.companions ?? [];
    expect(companions.map(({ sku }) => sku)).toEqual([
      preferredSkuForCombination("presentation-hdmi-switcher-addon"),
      preferredSkuForCombination("long-run-hdmi-extender"),
    ]);
  });
});
