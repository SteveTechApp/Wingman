import { describe, expect, it } from "vitest";
import { discoveryBriefToFinderNeed } from "../data/workflowHandoff";
import type { StoredDiscoveryBrief } from "../features/projects/model/projectTypes";
import {
  classifyWingmanProduct,
  isWingmanProductEligibleForFinderNeed,
  matchedGateReasons,
  micFeedGateReason,
  resolutionGateReason,
} from "./productClassification";
import { filterRecommendationNetworkScope, recommendationLaptopInputFits, recommendationSlotRequest, resolveRecommendationSystemSlots } from "./recommendationsDecisionBoundary";
import { buildDiscoveryBriefFromState } from "../data/workflowHandoff";
import { signalQualityTags } from "../pages/discovery/discoveryAnswerUtils";
import type { SystemSlotKind } from "./discoverySystemDesign";
import { laptopConnectionMethods } from "./discoveryLaptopConnections";
import { selectWingmanProducts } from "./productSelectorEngine";
import { fullProductIndexRecords } from "./testHelpers/fullProductIndexRecords";
import { registryRoleFitsSlot, solutionRankingInfluence } from "./wyrestormSolutionKnowledge";

// The three Discovery answers that used to reach nothing: picture quality, the
// multiview destinations, and the microphone feed count. Each one is asserted
// where a rep meets it — the selector's eligibility and the role shortlist.

function brief(roomModel: Record<string, unknown>): StoredDiscoveryBrief {
  return {
    savedAt: "2026-10-31T00:00:00.000Z",
    capturedPercent: 100,
    inference: {},
    roomModel,
  } as StoredDiscoveryBrief;
}

function product(sku: string) {
  const found = fullProductIndexRecords.find((entry) => String(entry.sku) === sku);
  expect(found, `${sku} is a real catalogue row`).toBeTruthy();
  return found as Record<string, unknown>;
}

const routingRoom = {
  roomType: "Multi-room routing",
  application: "Multi-room routing",
  outcome: "Route several sources to several displays across zones.",
  sourceCount: "5-8 sources",
  displayCount: "3-8 displays / outputs",
  displayBehaviour: "Different content by display or zone",
  cableRun: "35-70m",
};

function slotsFor(roomModel: Record<string, unknown>) {
  const pool = selectWingmanProducts(fullProductIndexRecords as never, recommendationSlotRequest());
  return resolveRecommendationSystemSlots(brief(roomModel), pool as never).systemSlots;
}

type SlotPoolDecision = ReturnType<typeof selectWingmanProducts>[number];

function candidatesFor(
  roomModel: Record<string, unknown>,
  prepare: (decision: SlotPoolDecision) => SlotPoolDecision,
  kind: SystemSlotKind,
) {
  const pool = selectWingmanProducts(fullProductIndexRecords as never, recommendationSlotRequest());
  const slots = resolveRecommendationSystemSlots(brief(roomModel), pool.map(prepare) as never).systemSlots;
  return slots.find(({ slot }) => slot.kind === kind)?.candidates.map(({ sku }) => sku) ?? [];
}

function withInputCount(decision: SlotPoolDecision, inputCount: number): SlotPoolDecision {
  return { ...decision, profile: { ...decision.profile, inputCount } };
}

describe("Discovery answers reach the product selector", () => {
  it("requires MST at the laptop input while retaining downstream matrix and encoder choices", () => {
    for (const networkPathSelection of ["no-network-distribution", "dedicated-av-lan"]) {
      const slots = slotsFor({
        ...routingRoom,
        application: networkPathSelection === "dedicated-av-lan" ? "AV over IP distributed system" : "Meeting room",
        networkPathSelection,
        laptopConnectionMethods: ["byod-usbc-mst"],
      });
      const input = slots.find(({ slot }) => slot.label === "Laptop input stage");
      expect(input?.candidates.some(({ sku }) => /^MX-0402-MST(?:-V2)?$/.test(sku))).toBe(true);
      expect(input?.candidates.map(({ sku }) => sku)).not.toContain("NHD-500-E-TX");
      const downstream = slots.find(({ slot }) => slot.kind === (networkPathSelection === "dedicated-av-lan" ? "avoip-encoder" : "matrix"));
      expect(downstream?.candidates.length).toBeGreaterThan(0);
      expect(downstream?.candidates.some(({ sku }) => !sku.includes("MST"))).toBe(true);
    }
  });

  it("requires a documented HDMI input and USB host port for the combined laptop connection", () => {
    const pool = selectWingmanProducts(["MX-0402-MST", "NHD-500-E-TX"].map(product) as never, recommendationSlotRequest());
    const needsHost = laptopConnectionMethods({ laptopConnectionMethods: ["byod-hdmi-usb-host"] });
    expect(pool.filter((decision) => recommendationLaptopInputFits(decision, needsHost))
      .map(({ sku }) => sku)).toEqual(["MX-0402-MST"]);
  });

  it("preserves the network exclusion and keeps local HDMI hardware in the candidate pool", () => {
    const local = brief({
      ...routingRoom,
      recommendedProductPath: "Matrix or NetworkHD direction",
      networkPathSelection: "no-network-distribution",
      network: "Managed AV network",
      avoipProfile: "NetworkHD 600",
    });
    const need = discoveryBriefToFinderNeed(local);
    expect(need).toMatchObject({ productPath: "Matrix / routing", network: "No AV network", avoipProfile: "" });
    expect(need?.processing).not.toBe("AVoIP routing");
    const products = ["NHD-0401-MV", "NHD-500-TX", "NHD-150-RX", "MX-0402-MST"].map(product);
    const pool = selectWingmanProducts(products as never, recommendationSlotRequest());
    expect(filterRecommendationNetworkScope(local, pool as never).map(({ sku }) => sku).sort())
      .toEqual(["MX-0402-MST", "NHD-0401-MV"]);
  });

  it("keeps a presentation-only laptop out of camera, peripheral USB and room-audio selection", () => {
    const need = discoveryBriefToFinderNeed(brief({
      application: "Meeting room",
      outcome: "Staff presentations",
      devices: ["Local laptop connection (BYOD) with USB-C video"],
      ucPurpose: "No camera or microphone requirements",
      usbNeeds: ["No USB transport required"],
      audioNeeds: ["No separate room sound"],
      controlNeeds: ["No user control needed"],
    }));

    expect(need).toMatchObject({
      usb: "No USB",
      signalType: "HDMI video",
      audio: "No audio requirement",
      control: "No control",
    });
    expect(need?.productPath).not.toBe("NDI / camera");
  });

  it("carries picture quality, multiview destinations and microphone feeds into the need", () => {
    const need = discoveryBriefToFinderNeed(
      brief({
        ...routingRoom,
        signalStandard: "Premium 4K with HDR (4K60 HDR / HDCP-sensitive)",
        multiviewDestinations: ["LCD video wall", "Confidence or operator monitor"],
        multiviewOperation: ["Fixed named layouts or presets"],
        microphoneCount: "5–8 feeds or pickup zones",
      }),
    );

    // HDR is an HDR/HDCP demand on top of 4K60, not a 4:4:4-only path: 10-bit
    // HDR fits the same 18Gbps ceiling most 4K60 switchers evidence.
    expect(need?.resolution).toBe("4K60");
    expect(need?.processing).toBe("Multiview");
    // A band is a ceiling, so the need carries its floor.
    expect(need?.microphones).toBe("5");
  });

  it("carries the premium picture-quality answer's checks into the evidence", () => {
    const briefFor = (signalStandard: string) =>
      buildDiscoveryBriefFromState(
        {
          outcome: "Teaching room",
          signalStandard,
          downstreamQualityTags: signalQualityTags(signalStandard),
        },
        { designDirection: "Matrix routing", confidence: "medium", missingItems: [], capturedPercent: 100 },
      );

    // The option prints "4K60 HDR / HDCP-sensitive", never "HDR10", which is
    // why these checks were reachable from no answer at all.
    expect(briefFor("Premium 4K with HDR (4K60 HDR / HDCP-sensitive)").inference?.evidence)
      .toContain("Validate HDMI bandwidth / 18Gbps-class or better");
    expect(briefFor("Standard 4K (4K60 / standard 4K)").inference?.evidence)
      .not.toContain("Validate HDMI bandwidth / 18Gbps-class or better");
  });

  it("leaves a dimension unanswered instead of inventing a requirement", () => {
    const need = discoveryBriefToFinderNeed(
      brief({
        ...routingRoom,
        signalStandard: "Unknown — picture quality",
        multiviewDestinations: ["Not yet confirmed — multiview destination"],
        multiviewOperation: ["Not yet confirmed — multiview operation"],
        microphoneCount: "Not yet confirmed — microphone count",
      }),
    );

    expect(need?.resolution).toBe("Unknown");
    // The room's own routing, not composition: an unanswered multiview question
    // is not a request for a multiview processor.
    expect(need?.processing).toBe("Matrix / routing");
    expect(need?.microphones).toBe("");
  });

  it("drops a 1080p-only extender from a 4K room and keeps it for an HD room", () => {
    const hdExtender = product("EX-40-G3");

    expect(isWingmanProductEligibleForFinderNeed(hdExtender, { resolution: "4K60" })).toBe(false);
    expect(isWingmanProductEligibleForFinderNeed(hdExtender, { resolution: "1080p" })).toBe(true);
    expect(resolutionGateReason(classifyWingmanProduct(hdExtender), "4K60")).toContain("HD (1080p)");
  });

  it("never drops a product whose signal capacity is unevidenced", () => {
    const unevidenced = fullProductIndexRecords
      .map((entry) => classifyWingmanProduct(entry as never))
      .find((profile) => profile.resolutionRank === null);

    expect(unevidenced, "the catalogue holds rows with no stated ceiling").toBeTruthy();
    expect(resolutionGateReason(unevidenced!, "4K60 4:4:4")).toBe("");
  });

  it("says why a product passed the picture-quality gate", () => {
    const matrix = selectWingmanProducts([product("MX-0404-SCL")] as never, {
      mode: "recommendations",
      resolution: "4K60",
    })[0];

    expect(matrix.eligible).toBe(true);
    expect(matchedGateReasons(matrix.profile, { resolution: "4K60" }).join(" "))
      .toContain("Resolution gate passed");
  });

  it("rejects a room device that cannot host the microphone feeds, and ignores an amplifier's paging inputs", () => {
    const videoBar = classifyWingmanProduct(product("APO-210-UC"));
    const amplifier = classifyWingmanProduct(product("AMP-2120"));

    expect(videoBar.micFeeds).toBe(4);
    expect(micFeedGateReason(videoBar, "5")).toContain("4 mic feeds");
    expect(micFeedGateReason(videoBar, "2")).toBe("");
    // Two paging inputs on an amplifier say nothing about the room's pickup.
    expect(micFeedGateReason(amplifier, "5")).toBe("");
  });

  it("lets the multiview answer decide which matrix switcher fills the role", () => {
    const withMultiview = slotsFor({
      ...routingRoom,
      sourceCount: 2, displayCount: 2,
      signalStandard: "Standard 4K (4K60 / standard 4K)",
      multiviewDestinations: ["LCD video wall"],
    });
    const withoutMultiview = slotsFor({
      ...routingRoom,
      sourceCount: 2, displayCount: 2,
      signalStandard: "Standard 4K (4K60 / standard 4K)",
    });

    const matrix = (slots: ReturnType<typeof slotsFor>) =>
      slots.find((entry) => entry.slot.kind === "matrix")?.candidates.map((candidate) => candidate.sku) ?? [];

    expect(matrix(withoutMultiview)).toContain("EXP-MX-0402-H2");
    // A switcher that cannot compose does not answer a room that asked where
    // its multiview must appear.
    expect(matrix(withMultiview)).not.toContain("EXP-MX-0402-H2");
    expect(matrix(withMultiview)).toContain("MX-0404-SCL");
  });

  it("sizes matrix slots by independently routed sources and displays", () => {
    const slot = slotsFor({ ...routingRoom, sourceCount: 5, displayCount: 5 })
      .find(entry => entry.slot.kind === "matrix");
    expect(slot?.candidates.length).toBeGreaterThan(0);
    expect(slot?.candidates.every(({ profile }) => (profile.inputCount ?? 0) >= 5 && (profile.outputCount ?? 0) >= 5)).toBe(true);
  });

  it("offers a fibre extension for a measured long 4K room link", () => {
    const slot = slotsFor({ sourceCount: 1, displayCount: 1, cableRun: "120 m", signalStandard: "4K60 4:4:4" })
      .find(entry => entry.slot.kind === "extension");
    expect(slot?.candidates.map(({ sku }) => sku)).toContain("EXF-300-H2");
    expect(slot?.candidates.map(({ sku }) => sku)).not.toContain("EX-40-H2-ARC");
  });

  it("keeps one UC bar from covering a microphone role it cannot serve", () => {
    const manyFeeds = slotsFor({
      ...routingRoom,
      unifiedCommunicationsRequirement: "Video conferencing",
      microphoneNeeds: ["Ceiling microphones"],
      microphoneCount: "5–8 feeds or pickup zones",
    });
    const oneFeed = slotsFor({
      ...routingRoom,
      unifiedCommunicationsRequirement: "Video conferencing",
      microphoneNeeds: ["Ceiling microphones"],
      microphoneCount: "One microphone feed or integrated device",
    });

    const microphone = (slots: ReturnType<typeof slotsFor>) =>
      slots.find((entry) => entry.slot.kind === "microphone");

    expect(microphone(manyFeeds)?.slot.derivedFrom.join(" ")).toContain("5–8 feeds or pickup zones");
    expect(microphone(manyFeeds)?.ucCovered).toBeFalsy();
    expect(microphone(manyFeeds)?.candidates.length).toBeGreaterThan(0);
    // One feed is what an integrated bar already provides.
    expect(microphone(oneFeed)?.ucCovered).toBe(true);
  });

  it("uses the combination registry to choose the room audio lead before the slot is shown", () => {
    const audioCandidates = (roomModel: Record<string, unknown>, scores: Record<string, number>) => candidatesFor(
      roomModel,
      (decision) => scores[decision.sku] === undefined ? decision : { ...decision, score: scores[decision.sku] },
      "room-audio",
    );

    const generic = audioCandidates({
      ...routingRoom,
      audioNeeds: "Room speakers need an amplifier",
      audioPath: "Room speakers / amplifier",
    }, { "AMP-2120": 100, "AMP-260-DNT": 107 });
    expect(generic[0]).toBe("AMP-2120");

    const dante = audioCandidates({
      ...routingRoom,
      audioNeeds: "Room speakers need an amplifier",
      audioPath: "Room speakers / amplifier",
      audioRoute: "Dante network audio",
    }, { "AMP-2120": 107, "AMP-260-DNT": 100 });
    expect(dante).toContain("AMP-2120");
    expect(dante).toContain("AMP-260-DNT");
    expect(dante[0]).toBe("AMP-260-DNT");
    expect(dante.indexOf("AMP-260-DNT")).toBeLessThan(dante.indexOf("AMP-2120"));
  });

  it("scopes room and slot registry boosts to matching slot roles", () => {
    // The room text matches the video-bar combination, but its
    // "UC video bar and room switcher" role does not fit a camera slot.
    expect(solutionRankingInfluence("Video conferencing").get("APO-VX20-UC-V2")?.role)
      .toBe("UC video bar and room switcher");
    expect(registryRoleFitsSlot("UC video bar and room switcher", "camera")).toBe(false);
    const camera = candidatesFor(
      { ...routingRoom, unifiedCommunicationsRequirement: "Video conferencing", microphoneNeeds: "No microphones" },
      (decision) => decision.sku === "CAM-210-PTZ" ? { ...decision, score: 1000 }
        : decision.sku === "APO-VX20-UC-V2" ? { ...decision, score: 999 } : decision,
      "camera",
    );
    expect(camera.slice(0, 2)).toEqual(["CAM-210-PTZ", "APO-VX20-UC-V2"]);

    // "Program audio only" does not match the audio combination, but the
    // room-audio slot purpose mentions "speakers". The matching role receives
    // the slot-level boost and moves AMP-2120 ahead.
    expect(solutionRankingInfluence("Program audio only").get("AMP-2120")).toBeUndefined();
    const audio = candidatesFor(
      { ...routingRoom, audioNeeds: "Program audio only" },
      (decision) => decision.sku === "AMP-2120" ? { ...decision, score: 1000 }
        : decision.sku === "AMP-260-DNT" ? { ...decision, score: 1007 } : decision,
      "room-audio",
    );
    expect(audio.slice(0, 2)).toEqual(["AMP-2120", "AMP-260-DNT"]);

    // The presentation-core slot text includes generated "visitor BYOD devices"
    // wording. That matches the SW-620 combination's optional APO-DG2 role
    // "Wireless casting dongle", which does not fit presentation-core. Give
    // the dongle an eligible input count so only the role gate is under test.
    expect(solutionRankingInfluence("visitor BYOD devices").get("APO-DG2")?.role)
      .toBe("Wireless casting dongle");
    expect(registryRoleFitsSlot("Wireless casting dongle", "presentation-core")).toBe(false);
    const presentation = candidatesFor(
      {
        application: "Meeting room",
        outcome: "Staff presentations",
        sourceCount: "2",
        displayCount: "1",
        fixedRoomDevices: ["Display"],
        visitorByodDevices: ["Guest laptops"],
      },
      (decision) => decision.sku === "SW-640L-TX-W" ? { ...decision, score: 1000 }
        : decision.sku === "APO-DG2" ? { ...withInputCount(decision, 2), score: 999 }
          : decision,
      "presentation-core",
    );
    expect(presentation.slice(0, 2)).toEqual(["SW-640L-TX-W", "APO-DG2"]);
  });
});
