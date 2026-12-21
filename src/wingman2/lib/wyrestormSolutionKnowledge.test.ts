import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { StoredProductSelection, StoredDiscoveryBrief } from "../data/projectStore";
import { detectMissingAccessories, generateSuggestedKits } from "./suggestedKit";
import { suggestComplementaryProducts } from "./systemBundler";
import {
  SOLUTION_RANKING_POLICY,
  WYRESTORM_SOLUTION_COMBINATIONS,
  auditSolutionCombination,
  findSolutionCombinations,
  guidanceForSku,
  guidanceForSystem,
  parseDistanceMetres,
  preferredSkuForCombination,
  registeredSkuForCombination,
  registryRoleFitsSlot,
  skusForCombinationRole,
  solutionRankingInfluence,
  sw130ReceiverChoice,
  weightedSolutionRankingBoost,
} from "./wyrestormSolutionKnowledge";

const { products } = JSON.parse(readFileSync("public/product-intelligence-summary.json", "utf8")) as {
  products: Array<{ sku: string; lifecycleStatus?: string }>;
};
const activeSkus = new Set(
  products
    .filter((product) => String(product.lifecycleStatus ?? "").toLowerCase() === "active")
    .map((product) => String(product.sku).toUpperCase()),
);

const selection = (sku: string, quantity = 1) => ({ sku, quantity } as StoredProductSelection);
const brief = (roomModel: Record<string, unknown>) => ({ roomModel } as unknown as StoredDiscoveryBrief);

function registrySkus(): string[] {
  return WYRESTORM_SOLUTION_COMBINATIONS.flatMap((combination) =>
    combination.products.flatMap((slot) => [slot.sku, ...(slot.alternatives ?? [])]),
  );
}

describe("WyreStorm solution knowledge", () => {
  it("references only active catalogue SKUs", () => {
    for (const sku of registrySkus()) {
      expect(activeSkus.has(sku.toUpperCase()), `${sku} is not active`).toBe(true);
    }
  });

  it("keeps alternative keyword hints tied to declared alternatives and registry copy", () => {
    for (const combination of WYRESTORM_SOLUTION_COMBINATIONS) {
      for (const slot of combination.products) {
        for (const alternative of slot.alternatives ?? []) {
          const terms = slot.alternativeKeywords?.[alternative] ?? [];
          expect(terms.length, `${combination.id}:${slot.sku}:${alternative}`).toBeGreaterThan(0);
        }
        for (const [alternative, terms] of Object.entries(slot.alternativeKeywords ?? {})) {
          const label = `${combination.id}:${slot.sku}:${alternative}`;
          expect(slot.alternatives ?? [], label).toContain(alternative);
          expect(terms.length, label).toBeGreaterThan(0);
          const copy = [combination.title, combination.summary, slot.role, slot.reason, ...combination.checks]
            .join(" ").toLowerCase().replace(/[^a-z0-9]/g, "");
          const grounded = terms.some((term) => {
            const compact = term.toLowerCase().replace(/[^a-z0-9]/g, "");
            return compact.length > 0 && copy.includes(compact);
          });
          expect(grounded, label).toBe(true);
        }
      }
    }
  });

  it("keeps paired alternatives tied to the declared combination slots", () => {
    for (const combination of WYRESTORM_SOLUTION_COMBINATIONS) {
      const skus = new Set(combination.products.flatMap((slot) => [slot.sku, ...(slot.alternatives ?? [])]));
      for (const slot of combination.products) {
        for (const [pairedWith, alternative] of Object.entries(slot.pairedAlternatives ?? {})) {
          const label = `${combination.id}:${slot.sku}:${pairedWith}->${alternative}`;
          expect(slot.alternatives ?? [], label).toContain(alternative);
          expect(skus.has(pairedWith), label).toBe(true);
          expect(pairedWith, label).not.toBe(alternative);
        }
      }
    }
  });

  it("does not mention the retired APO-DG1 or APO-DG2-PRO in combination copy", () => {
    const copy = JSON.stringify(WYRESTORM_SOLUTION_COMBINATIONS);
    expect(copy).not.toContain("APO-DG1");
    expect(copy).not.toContain("APO-DG2-PRO");
  });

  it("matches source-combination requirements to the multiview and 10G combinations", () => {
    const fourSources = findSolutionCombinations("combine four HDMI sources on one display", 2);
    expect(fourSources[0]?.id).toBe("nhd-0401-mv-multiview");

    const tenG = findSolutionCombinations("10G SDVoE video wall", 2);
    expect(tenG[0]?.id).toBe("nhd-600-sdvoe");
  });

  it("gives product-specific combination guidance", () => {
    const switcher = guidanceForSku("SW-640L-TX-W");
    expect(switcher?.partners.map((partner) => partner.sku)).toEqual(expect.arrayContaining(["APO-DG2", "SYN-TOUCH10-V3"]));
    expect(switcher?.checks.join(" ")).toContain("2 HDMI + 2 USB-C inputs");

    const multiviewDecoder = guidanceForSku("NHD-150-RX");
    expect(multiviewDecoder?.partners.map((partner) => partner.sku)).toEqual(expect.arrayContaining(["NHD-120-TX", "NHD-CTL-PRO-V2"]));

    const standaloneMultiview = guidanceForSku("NHD-0401-MV");
    expect(standaloneMultiview?.checks.join(" ")).toContain("Standalone use does not require a NetworkHD controller");

    expect(guidanceForSku("UNKNOWN-SKU")).toBeUndefined();
  });

  it("covers additional active room combinations and combines system checks", () => {
    const guides: Array<[string, string]> = [
      ["SW-0402N-INK", "sw-0402n-ink-multiview"],
      ["MX-0804-EDC", "mx-0804-edc-matrix"],
      ["EXP-SW-0401-H2", "presentation-hdmi-switcher-addon"],
      ["EXP-SP-0102-H2", "presentation-hdmi-splitter-addon"],
      ["EX-100-KVM", "usb-kvm-extension"],
      ["AMP-2120", "room-dante-amplification"],
    ];
    for (const [sku, id] of guides) {
      expect(guidanceForSku(sku)?.combinationId, sku).toBe(id);
    }
    expect(guidanceForSku("RX-70-4K")?.combinationId).toBe("synergy-sw130-hdbaset");
    expect(guidanceForSku("TX-H2X-HDBT")?.combinationId).toBe("synergy-sw130-hdbaset");
    const tx70Guidance = guidanceForSku("TX-70-4K");
    expect(tx70Guidance?.combinationId).toBe("chart-tx70-hdbaset");
    expect(tx70Guidance?.partners[0]?.sku).toBe("RX-70-4K");
    expect(tx70Guidance?.partners[0]?.alternatives).toContain("TX-H2X-HDBT");
    expect(guidanceForSku("RX-500")?.partners.length).toBeGreaterThan(0);
    expect(findSolutionCombinations("hdbt switching receiver relays", 2)[0]?.id).toBe("synergy-sw515-receiver");

    const systemGuidance = guidanceForSystem(["SW-620-TX-W", "EXP-SW-0401-H2", "EXP-SP-0102-H2", "EX3-100-EARC"]);
    const checks = systemGuidance?.checks.join(" ") ?? "";
    expect(checks).toContain("EXP-SW-0401-H2 switches four HDMI sources");
    expect(checks).toContain("EXP-SP-0102-H2 sends one HDMI source");
  });

  it("recognises standalone and combined multiview on NHD-0401-MV", () => {
    expect(auditSolutionCombination([selection("NHD-0401-MV")], { requirementText: "four HDMI sources on one display" }))
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "networkhd-controller-missing" })]));
    expect(auditSolutionCombination([selection("NHD-0401-MV"), selection("NHD-500-RX-V2")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "networkhd-controller-missing", severity: "blocker" })]));
    expect(auditSolutionCombination([selection("NHD-0401-MV"), selection("NHD-120-TX")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "nhd-0401-mv-series", severity: "blocker" })]));
    expect(auditSolutionCombination([selection("NHD-0401-MV"), selection("NHD-500-RX-V2")]))
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "nhd-0401-mv-series" })]));
  });

  it("blocks NetworkHD series mixing and pairs endpoints inside one series", () => {
    const mixed = auditSolutionCombination([selection("NHD-120-TX"), selection("NHD-500-RX-V2")]);
    expect(mixed).toEqual(expect.arrayContaining([expect.objectContaining({ id: "networkhd-series-mix", severity: "blocker" })]));

    const fiveHundred = auditSolutionCombination([selection("NHD-500-TX-V2")]);
    expect(fiveHundred).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "networkhd-500-decoder-missing", suggestion: expect.objectContaining({ sku: "NHD-500-RX-V2" }) }),
      expect.objectContaining({ id: "networkhd-controller-missing", suggestion: expect.objectContaining({ sku: "NHD-CTL-PRO-V2" }) }),
    ]));

    const oneTransceiver = auditSolutionCombination([selection("NHD-600-TRX")]);
    expect(oneTransceiver).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "networkhd-600-endpoint-pair-missing", suggestion: expect.objectContaining({ sku: "NHD-610-RX" }) }),
    ]));
    expect(auditSolutionCombination([selection("NHD-600-TRX"), selection("NHD-610-RX"), selection("NHD-CTL-PRO-V2"), selection("M4300-XSM4316PA-16X")]))
      .toEqual([]);
    expect(auditSolutionCombination([selection("NHD-600-TRX"), selection("NHD-610-RX"), selection("NHD-CTL-PRO-V2")]))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "network-switch-plan-m4300-xsm4316pa-16x", severity: "blocker", suggestion: expect.objectContaining({ sku: "M4300-XSM4316PA-16X" }) }),
      ]));

    const tenGEncoder = auditSolutionCombination([selection("NHD-610-TX-V2")]);
    expect(tenGEncoder).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "networkhd-600-decoder-missing", suggestion: expect.objectContaining({ sku: "NHD-610-RX" }) }),
    ]));
    expect(auditSolutionCombination([selection("NHD-600-E-RX")]))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "networkhd-600-encoder-missing", suggestion: expect.objectContaining({ sku: "NHD-600-E-TX" }) }),
      ]));
    expect(auditSolutionCombination([selection("NHD-600-E-TX")]))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "networkhd-600-decoder-missing", suggestion: expect.objectContaining({ sku: "NHD-600-E-RX" }) }),
      ]));
  });

  it("pairs HDBaseT 3.0 transmitters and matrix outputs with RX3-100", () => {
    expect(auditSolutionCombination([selection("SW-120-TX3")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-120-receiver-missing", suggestion: expect.objectContaining({ sku: "RX3-100" }) })]));
    expect(auditSolutionCombination([selection("SW-120-TX3-UK"), selection("RX3-100")])).toEqual([]);
    expect(auditSolutionCombination([selection("SW-120-TX3"), selection("MX-1007-HYB")])).toEqual([]);

    expect(auditSolutionCombination([selection("MX-0403-H3-MST")], { requirementText: "HDBaseT output to a remote display" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "mx-0403-receiver-missing", suggestion: expect.objectContaining({ sku: "RX3-100" }) })]));
    expect(auditSolutionCombination([selection("MX-0403-H3-MST")], { requirementText: "local HDMI displays" }))
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "mx-0403-receiver-missing" })]));
  });

  it("chooses the SW-130-TX-UK receiver by distance and flags an RX-500 shortfall", () => {
    expect(parseDistanceMetres("The screen is 60 metres away")).toBe(60);
    expect(sw130ReceiverChoice(20).sku).toBe("RX-500");
    expect(sw130ReceiverChoice(60).sku).toBe("RX-700");
    expect(sw130ReceiverChoice(null).sku).toBe("RX-700");

    expect(auditSolutionCombination([selection("SW-130-TX-UK")], { requirementText: "20m run to the display" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ suggestion: expect.objectContaining({ sku: "RX-500" }) })]));
    expect(auditSolutionCombination([selection("SW-130-TX-UK")], { requirementText: "60m run to the display" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ suggestion: expect.objectContaining({ sku: "RX-700" }) })]));
    expect(auditSolutionCombination([selection("SW-130-TX-UK"), selection("RX-500")], { requirementText: "100m run to the display" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-130-rx500-distance", suggestion: expect.objectContaining({ sku: "RX-700" }) })]));
    expect(auditSolutionCombination([selection("SW-130-TX-UK"), selection("RX-700")])).toEqual([]);
  });

  it("aligns HDBaseT receiver pairing with the governed compatibility chart", () => {
    expect(auditSolutionCombination([selection("SW-510-TX")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-510-receiver-missing", suggestion: expect.objectContaining({ sku: "SW-515-RX" }) })]));
    expect(auditSolutionCombination([selection("SW-510-TX"), selection("SW-515-RX")])).toEqual([]);
    expect(auditSolutionCombination([selection("SW-510-TX"), selection("RX-700")])).toEqual([]);
    expect(auditSolutionCombination([selection("SW-510-TX"), selection("TX-H2X-HDBT")])).toEqual([]);
    expect(auditSolutionCombination([selection("SW-510-TX"), selection("RX-500")], { requirementText: "50m run" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-510-distance-check", suggestion: expect.objectContaining({ sku: "RX-700" }) })]));
    expect(auditSolutionCombination([selection("SW-510-TX"), selection("TX-H2X-HDBT")], { requirementText: "90m run" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-510-distance-check", suggestion: expect.objectContaining({ sku: "RX-700" }) })]));
    expect(auditSolutionCombination([selection("SW-510-TX"), selection("RX-500"), selection("TX-H2X-HDBT")], { requirementText: "60m run" }))
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-510-distance-check" })]));

    expect(auditSolutionCombination([selection("SW-120-TX3"), selection("RX-700")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-120-receiver-missing", suggestion: expect.objectContaining({ sku: "RX3-100" }) })]));
    expect(auditSolutionCombination([selection("SW-120-TX3-UK"), selection("RX3-100")])).toEqual([]);
    expect(auditSolutionCombination([selection("SW-120-TX3"), selection("MX-1007-HYB")])).toEqual([]);

    for (const receiver of ["RX-700", "RX-500", "SW-515-RX", "RX-70-4K", "TX-H2X-HDBT"]) {
      expect(auditSolutionCombination([selection("SW-130-TX-UK"), selection(receiver)]), receiver).toEqual([]);
    }
    expect(auditSolutionCombination([selection("SW-130-TX-US"), selection("TX-H2X-HDBT")])).toEqual([]);
    expect(auditSolutionCombination([selection("SW-130-TX-UK"), selection("RX3-100")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-130-receiver-missing", suggestion: expect.objectContaining({ sku: "RX-700" }) })]));
    expect(auditSolutionCombination([selection("SW-130-TX-UK"), selection("RX-500")], { requirementText: "60m run" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-130-rx500-distance", suggestion: expect.objectContaining({ sku: "RX-700" }) })]));
    expect(auditSolutionCombination([selection("SW-130-TX-UK"), selection("RX-70-4K")], { requirementText: "90m run" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-130-rx70-distance", suggestion: expect.objectContaining({ sku: "RX-700" }) })]));
    expect(auditSolutionCombination([selection("SW-130-TX-UK"), selection("TX-H2X-HDBT")], { requirementText: "90m run" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "sw-130-rx70-distance", suggestion: expect.objectContaining({ sku: "RX-700" }) })]));

    expect(auditSolutionCombination([selection("TX-70-4K")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "tx-70-receiver-missing", suggestion: expect.objectContaining({ sku: "RX-70-4K" }) })]));
    expect(auditSolutionCombination([selection("TX-70-4K"), selection("RX-70-4K")])).toEqual([]);
    expect(auditSolutionCombination([selection("TX-70-4K"), selection("TX-H2X-HDBT")])).toEqual([]);
    expect(auditSolutionCombination([selection("TX-70-4K"), selection("SW-515-RX")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "tx-70-receiver-missing" })]));
    expect(auditSolutionCombination([selection("TX-70-4K"), selection("RX-70-4K")], { requirementText: "90m run" }))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "tx-70-distance-check", severity: "warning" })]));

    expect(auditSolutionCombination([selection("TX-35-IW"), selection("SW-515-RX")])).toEqual([]);
    expect(auditSolutionCombination([selection("TX-35-IW-KVM")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "tx-35-receiver-missing", suggestion: expect.objectContaining({ sku: "RX-500" }) })]));
    expect(auditSolutionCombination([selection("TX-35-IW-KVM"), selection("RX-500")])).toEqual([]);
    expect(auditSolutionCombination([selection("TX-35-IW-KVM"), selection("RX-35-POH")])).toEqual([]);
  });

  it("pairs in-wall TX-35 transmitters and does not invent receivers for extender sets", () => {
    expect(auditSolutionCombination([selection("TX-35-IW")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "tx-35-receiver-missing", suggestion: expect.objectContaining({ sku: "RX-35-POH" }) })]));
    expect(auditSolutionCombination([selection("TX-35-IWC-KVM"), selection("RX-35-POH")])).toEqual([]);
    expect(auditSolutionCombination([selection("EX-70-H2")])).toEqual([]);
    expect(auditSolutionCombination([selection("EX3-100-EARC")])).toEqual([]);
  });

  it("checks Apollo cameras, microphones and dongle compatibility", () => {
    const camera = auditSolutionCombination([selection("APO-210-UC")], { requirementText: "Teams video conferencing with a room camera" });
    expect(camera).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "apo-210-camera-missing", suggestion: expect.objectContaining({ sku: "CAM-210-PTZ" }) }),
    ]));
    expect(auditSolutionCombination([selection("APO-210-UC"), selection("CAM-210-PTZ")])).toEqual([]);
    expect(auditSolutionCombination([selection("APO-210-UC")], { requirementText: "4K camera for video calls" }))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "apo-210-camera-missing", suggestion: expect.objectContaining({ sku: "CAM-420-PTZ" }) }),
      ]));

    const dongleCheck = auditSolutionCombination([selection("APO-210-UC"), selection("APO-DG2")]);
    expect(dongleCheck).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "apo-210-dg2-check", severity: "warning" }),
    ]));
    expect(dongleCheck.every((issue) => issue.severity !== "blocker")).toBe(true);

    const ceilingMic = auditSolutionCombination([selection("APO-VX20-UC-V2"), selection("APO-SKY-MIC")]);
    expect(ceilingMic).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "apollo-sky-mic-extender", suggestion: expect.objectContaining({ sku: "APO-MIC-EXT" }) }),
    ]));
    expect(auditSolutionCombination([selection("APO-SKY-MIC"), selection("COM-MIC-HUB")]))
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "apollo-sky-mic-extender" })]));

    expect(auditSolutionCombination([selection("APO-VX20-UC-V2")])).toEqual([]);
  });

  it("requires the Synergy Flow controller and does not force a keypad on every UC room", () => {
    expect(auditSolutionCombination([selection("SYN-TP10-B")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "syn-flow-controller-missing", suggestion: expect.objectContaining({ sku: "SYN-CTL-FL10" }) })]));
    expect(auditSolutionCombination([selection("SYN-CTL-FL10"), selection("SYN-TP10-B")])).toEqual([]);
    expect(auditSolutionCombination([selection("APO-VX20-UC-V2")])).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ suggestion: expect.objectContaining({ sku: "SYN-KEY10" }) }),
    ]));
    const flowKit = generateSuggestedKits([], brief({ application: "Meeting room", controlNeeds: ["Synergy Flow room control"] }));
    expect(flowKit.find((kit) => kit.id === "meeting-room-kit")?.products.map((product) => product.sku))
      .toEqual(expect.arrayContaining(["SYN-CTL-FL10", "SYN-TP10-B"]));
  });

  it("returns only active SKUs from bundler suggestions and room kits", () => {
    const boms: StoredProductSelection[][] = [
      [selection("NHD-500-TX-V2")],
      [selection("NHD-610-TX-V2")],
      [selection("SW-130-TX-UK")],
      [selection("SW-120-TX3")],
      [selection("TX-35-IW")],
      [selection("APO-210-UC")],
      [selection("APO-VX20-UC-V2"), selection("APO-SKY-MIC")],
      [selection("SYN-TP10-B")],
      [selection("NHD-0401-MV")],
    ];
    for (const bom of boms) {
      for (const suggestion of suggestComplementaryProducts(bom, "camera conferencing HDBaseT multiview")) {
        expect(activeSkus.has(suggestion.sku), `${suggestion.sku} from bundler is not active`).toBe(true);
      }
    }

    const roomBriefs: StoredDiscoveryBrief[] = [
      brief({ application: "Meeting room" }),
      brief({ application: "Meeting room", unifiedCommunicationsRequirement: "Microsoft Teams", controlNeeds: ["Touch control"] }),
      brief({ application: "Classroom", sourceCount: "3", cableRun: "60m to the projector" }),
      brief({ application: "Hospitality", displayCount: "6" }),
      brief({ application: "Distributed AV", displayCount: "10", sourceCount: "4" }),
      brief({ application: "Meeting room", unifiedCommunicationsRequirement: "Microsoft Teams", cameraNeeds: ["PTZ camera"] }),
    ];
    for (const room of roomBriefs) {
      for (const kit of generateSuggestedKits([], room)) {
        for (const product of kit.products) {
          expect(activeSkus.has(product.sku), `${product.sku} from kit ${kit.id} is not active`).toBe(true);
          expect(["CABLE-INFRA", "NETWORK-INFRA", "SWITCH-AV", "SPEAKER-REQ", "speakers", "receivers"]).not.toContain(product.sku);
        }
      }
    }
  });

  it("builds accurate room kits instead of stale heuristic defaults", () => {
    const meeting = generateSuggestedKits([], brief({ application: "Meeting room" }));
    const meetingKit = meeting.find((kit) => kit.id === "meeting-room-kit");
    expect(meetingKit?.products.map((product) => product.sku)).toEqual(["SW-620-TX-W"]);
    expect(JSON.stringify(meeting)).not.toContain("RX-70-4K");
    expect(JSON.stringify(meeting)).not.toContain("SYN-KEY10");

    const classroom = generateSuggestedKits([], brief({ application: "Classroom", sourceCount: "3", cableRun: "60m to the projector" }));
    expect(classroom.find((kit) => kit.id === "classroom-kit")?.products.map((product) => product.sku))
      .toEqual(["SW-130-TX-UK", "RX-700"]);
    const classroomFour = generateSuggestedKits([], brief({ application: "Classroom", sourceCount: "4", cableRun: "60m to the projector" }));
    expect(classroomFour.find((kit) => kit.id === "classroom-kit")?.products.map((product) => product.sku))
      .toEqual(["MX-0403-H3-MST", "RX3-100"]);
    const classroomSix = generateSuggestedKits([], brief({ application: "Classroom", sourceCount: "6", cableRun: "100m to the projector" }));
    expect(classroomSix.find((kit) => kit.id === "classroom-kit")?.products.map((product) => product.sku))
      .toEqual(["MX-1007-HYB", "RX3-100"]);

    const ucMeeting = generateSuggestedKits([], brief({ application: "Meeting room", unifiedCommunicationsRequirement: "Microsoft Teams" }));
    expect(ucMeeting.find((kit) => kit.id === "uc-kit")?.products.map((product) => product.sku)).toEqual(["APO-VX20-UC-V2"]);
    expect(ucMeeting.find((kit) => kit.id === "meeting-room-kit")).toBeUndefined();

    const hospitality = generateSuggestedKits([], brief({ application: "Hospitality", displayCount: "6" }));
    expect(hospitality.find((kit) => kit.id === "hospitality-kit")?.products.map((product) => product.sku)).toEqual(["MX-0808-KIT-V2"]);
    expect(generateSuggestedKits([], brief({ application: "Hospitality", displayCount: "9" }))).toEqual([]);
  });

  it("uses audit findings for AVoIP, UC and complete-system kits", () => {
    const avoip = generateSuggestedKits([selection("NHD-500-TX-V2")], brief({ application: "Distributed AV" }));
    const avoipKit = avoip.find((kit) => kit.id === "avoip-kit");
    expect(avoipKit?.products.map((product) => product.sku)).toEqual(expect.arrayContaining(["NHD-500-RX-V2", "NHD-CTL-PRO-V2"]));
    expect(JSON.stringify(avoip)).not.toContain("SWITCH-AV");
    expect(JSON.stringify(avoip)).not.toContain("NHD-510-RX");

    const standaloneMultiview = generateSuggestedKits([selection("NHD-0401-MV")], brief({ application: "Distributed AV" }));
    expect(JSON.stringify(standaloneMultiview)).not.toContain("NHD-CTL-PRO-V2");

    const cameraKit = generateSuggestedKits(
      [selection("APO-210-UC")],
      brief({ application: "Meeting room", unifiedCommunicationsRequirement: "Microsoft Teams", cameraNeeds: ["PTZ camera"] }),
    );
    expect(cameraKit.find((kit) => kit.id === "uc-kit")?.products.map((product) => product.sku)).toEqual(["CAM-210-PTZ"]);

    const complete = generateSuggestedKits([selection("TX-35-IW")], brief({ application: "Meeting room" }));
    expect(complete.find((kit) => kit.id === "complete-system-kit")?.products.map((product) => product.sku)).toContain("RX-35-POH");
  });

  it("surfaces non-addable compatibility checks in bundler and missing-accessory prompts", () => {
    const mixed = [selection("NHD-120-TX"), selection("NHD-500-RX-V2")];
    const bundles = suggestComplementaryProducts(mixed);
    expect(bundles).toEqual(expect.arrayContaining([
      expect.objectContaining({ sku: "NHD-120-TX", name: "Compatibility check", severity: "blocker", actionable: false }),
    ]));
    expect(bundles.some((item) => item.actionable === false && item.reason.includes("Do not mix NetworkHD"))).toBe(true);
    expect(suggestComplementaryProducts([selection("NHD-500-TX-V2")]))
      .toEqual(expect.arrayContaining([expect.objectContaining({ sku: "NHD-500-RX-V2", actionable: true })]));

    expect(detectMissingAccessories([selection("NHD-0401-MV")], brief({}))).toEqual([]);
    expect(detectMissingAccessories([selection("EX-70-H2")], brief({}))).toEqual([]);
    expect(detectMissingAccessories([selection("NHD-500-TX-V2")], brief({})))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ sku: "NHD-500-RX-V2", severity: "blocker", actionable: true }),
        expect.objectContaining({ sku: "NHD-CTL-PRO-V2", severity: "blocker", actionable: true }),
      ]));
    expect(detectMissingAccessories(mixed, brief({})))
      .toEqual(expect.arrayContaining([expect.objectContaining({ sku: "NHD-120-TX", severity: "blocker", actionable: false })]));
    expect(detectMissingAccessories([selection("APO-210-UC"), selection("APO-DG2")], brief({})))
      .toEqual(expect.arrayContaining([expect.objectContaining({ sku: "APO-210-UC", name: "Compatibility check", actionable: false })]));
  });

  it("derives ranking influence and companion choice from the combination registry", () => {
    const generic = solutionRankingInfluence("room audio amplification with passive loudspeakers", 1);
    expect(generic.get("AMP-2120")).toMatchObject({
      boost: 4,
      combinationId: "room-dante-amplification",
      combinationTitle: "Room audio amplification with AMP-2120 or AMP-260-DNT",
      role: "Room audio amplifier",
    });
    expect(generic.get("AMP-260-DNT")?.boost).toBe(2);

    const dante = solutionRankingInfluence("room audio amplification with a dante amplifier", 1);
    expect(dante.get("AMP-260-DNT")?.boost).toBeGreaterThan(dante.get("AMP-2120")?.boost ?? 0);

    const usb3 = solutionRankingInfluence("USB 3.0 KVM extender over Cat6", 1);
    expect(usb3.get("EX-100-USB3")?.boost).toBeGreaterThan(usb3.get("EX-100-KVM")?.boost ?? 0);

    const usbcEncoder = solutionRankingInfluence("NetworkHD 500 encoder with USB-C and local loop-out", 3);
    expect(usbcEncoder.get("NHD-510-TX")?.boost).toBeGreaterThan(usbcEncoder.get("NHD-500-TX-V2")?.boost ?? 0);

    const ndiEncoder = solutionRankingInfluence("NetworkHD 100 encoder with NDI inputs", 3);
    expect(ndiEncoder.get("NHD-128-NDI-TRX")?.boost).toBeGreaterThan(ndiEncoder.get("NHD-120-TX")?.boost ?? 0);

    const shortExtender = solutionRankingInfluence("HDMI extender set for a 35 m short run", 3);
    expect(shortExtender.get("EX-35-H2")?.boost).toBeGreaterThan(shortExtender.get("EX3-100-EARC")?.boost ?? 0);

    const ceilingMic = solutionRankingInfluence("ceiling microphone for room audio coverage", 3);
    expect(ceilingMic.get("APO-SKY-MIC")?.boost).toBeGreaterThan(ceilingMic.get("APO-COM-MIC")?.boost ?? 0);

    const videoBar = solutionRankingInfluence("all-in-one video bar for a wireless dongle", 3);
    expect(videoBar.get("APO-VX20-UC-V2")?.boost).toBeGreaterThan(videoBar.get("SW-640L-TX-W")?.boost ?? 0);

    const singleGang = solutionRankingInfluence("display-end switching with a single-gang in-wall transmitter", 3);
    expect(singleGang.get("TX-35-IW")?.boost).toBeGreaterThan(singleGang.get("SW-130-TX-UK")?.boost ?? 0);

    const fiberTransceiver = solutionRankingInfluence("NetworkHD 600 fiber transceiver", 3);
    expect(fiberTransceiver.get("NHD-600-TRXF")?.boost).toBeGreaterThan(fiberTransceiver.get("NHD-600-TRX")?.boost ?? 0);

    expect(registeredSkuForCombination("synergy-sw120-hdbaset", "transmitter", { requirementText: "UK transmitter" })).toBe("SW-120-TX3-UK");
    expect(registeredSkuForCombination("synergy-sw130-hdbaset", "receiver", { requirementText: "70 m 4K receiver" })).toBe("RX-70-4K");
    expect(registeredSkuForCombination("nhd-500-distribution", "encoder", { requirementText: "USB-C encoder" })).toBe("NHD-510-TX");
    expect(registeredSkuForCombination("nhd-500-distribution", "encoder", { requirementText: "Dante audio encoder" })).toBe("NHD-500-DNT-TX");
    expect(registeredSkuForCombination("nhd-500-distribution", "encoder", { requirementText: "PoE-only encoder" })).toBe("NHD-500-TX");
    expect(registeredSkuForCombination("nhd-500-distribution", "decoder", { requirementText: "PoE-only decoder" })).toBe("NHD-500-RX");
    expect(registeredSkuForCombination("nhd-600-sdvoe", "encoder", { requirementText: "fiber transceiver" })).toBe("NHD-600-TRXF");
    expect(registeredSkuForCombination("nhd-600-sdvoe", "encoder", { requirementText: "300 m transceiver" })).toBe("NHD-600-TRXF");
    expect(registeredSkuForCombination("nhd-600-sdvoe", "encoder", { requirementText: "SFP transceiver" })).toBe("NHD-600-TRXF");
    expect(registeredSkuForCombination("long-run-hdmi-extender", undefined, { requirementText: "35 m short run" })).toBe("EX-35-H2");

    const avoip = solutionRankingInfluence("AV over IP distribution", 1);
    expect(avoip.get("NHD-120-TX")?.boost).toBe(4);
    expect(avoip.get("NHD-120-IW-TX")?.boost).toBe(2);

    expect(preferredSkuForCombination("presentation-hdmi-switcher-addon")).toBe("EXP-SW-0401-H2");
    expect(preferredSkuForCombination("presentation-hdmi-splitter-addon")).toBe("EXP-SP-0102-H2");
    expect(preferredSkuForCombination("long-run-hdmi-extender")).toBe("EX3-100-EARC");
    expect(preferredSkuForCombination("synergy-sw510-hdbaset", "receiver")).toBe("SW-515-RX");
    expect(preferredSkuForCombination("synergy-sw120-hdbaset", "receiver")).toBe("RX3-100");
    expect(preferredSkuForCombination("not-a-real-combination")).toBeUndefined();
    expect(() => registeredSkuForCombination("not-a-real-combination")).toThrow();
    expect(() => skusForCombinationRole("not-a-real-combination")).toThrow();
  });

  it("records which requirement terms and alternative hints raised a SKU", () => {
    const dongle = solutionRankingInfluence("A WyreStorm USB-C dongle", 1);
    const host = dongle.get("SW-640L-TX-W");
    expect(host).toMatchObject({ combinationId: "apo-dg2-wireless-dongle", boost: 4 });
    expect(host?.matchedTerms).toContain("dongle");
    expect(host?.matchedHints).toEqual([]);

    const videoBar = solutionRankingInfluence("USB-C dongle, wireless dongle, casting dongle, press to share, all-in-one video bar", 1);
    expect(videoBar.get("APO-VX20-UC-V2")).toMatchObject({
      combinationId: "apo-dg2-wireless-dongle",
      boost: 6,
      matchedHints: ["video bar", "all-in-one"],
    });
  });

  it("owns surface boost weights and slot role resolution in one policy", () => {
    expect(SOLUTION_RANKING_POLICY.combinationRankWeights).toEqual([4, 2, 1]);
    expect(SOLUTION_RANKING_POLICY.matchedAlternativeBonus).toBe(2);
    expect(SOLUTION_RANKING_POLICY.registryBoostWeights).toEqual({
      productFinder: 4,
      presentation: 3,
      recommendations: 4,
    });
    expect(SOLUTION_RANKING_POLICY.defaultInfluenceLimit).toBe(3);
    expect(SOLUTION_RANKING_POLICY.recommendationSlotInfluenceLimit).toBe(2);

    const influence = solutionRankingInfluence("room audio amplification with passive loudspeakers", 1);
    expect(weightedSolutionRankingBoost(influence, "amp-2120", "productFinder")).toBe(16);
    expect(weightedSolutionRankingBoost(influence, "AMP-2120", "presentation")).toBe(12);
    expect(weightedSolutionRankingBoost(influence, "AMP-2120", "recommendations")).toBe(16);
    expect(weightedSolutionRankingBoost(influence, "AMP-260-DNT", "productFinder")).toBe(8);
    expect(weightedSolutionRankingBoost(influence, "AMP-260-DNT", "presentation")).toBe(6);
    expect(weightedSolutionRankingBoost(undefined, "AMP-2120", "productFinder")).toBe(0);

    expect(registryRoleFitsSlot("Room audio amplifier", "room-audio")).toBe(true);
    expect(registryRoleFitsSlot("AV over IP encoder", "room-audio")).toBe(false);
    expect(registryRoleFitsSlot("AV over IP encoder", "avoip-encoder")).toBe(true);
    expect(registryRoleFitsSlot("Presentation switcher", "presentation-core")).toBe(true);
    expect(registryRoleFitsSlot("USB extender receiver", "extension")).toBe(true);
    expect(registryRoleFitsSlot("Room touch controller", "control")).toBe(true);
  });

  it("selects suggested-kit leads and companions from registry preferences", () => {
    expect(preferredSkuForCombination("sw-620-byod-wireless")).toBe("SW-620-TX-W");
    const meeting = generateSuggestedKits([], brief({ application: "Meeting room" }));
    expect(meeting.find((kit) => kit.id === "meeting-room-kit")?.products[0]?.sku).toBe("SW-620-TX-W");

    const remoteMeeting = generateSuggestedKits([], brief({ application: "Meeting room", cableRun: "60m to the projector" }));
    const remoteSkus = remoteMeeting.find((kit) => kit.id === "meeting-room-kit")?.products.map((product) => product.sku) ?? [];
    expect(remoteSkus).toEqual(expect.arrayContaining(["SW-620-TX-W", "EX3-100-EARC"]));

    expect(preferredSkuForCombination("synergy-sw120-hdbaset", "transmitter")).toBe("SW-120-TX3");
    expect(preferredSkuForCombination("synergy-sw120-hdbaset", "receiver")).toBe("RX3-100");
    const classroom = generateSuggestedKits([], brief({ application: "Classroom", sourceCount: "2", cableRun: "60m to the projector" }));
    const classroomSkus = classroom.find((kit) => kit.id === "classroom-kit")?.products.map((product) => product.sku);
    expect(classroomSkus).toEqual(["SW-120-TX3", "RX3-100"]);
  });
});
