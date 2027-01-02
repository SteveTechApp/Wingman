import { describe, expect, it } from "vitest";
import { roomTemplates } from "./roomTemplates";
import { fullProductIndexRecords } from "./testHelpers/fullProductIndexRecords";
import { selectWingmanProducts } from "./productSelectorEngine";
import { getWyreStormSkuBusinessStatus } from "./wyrestormSkuBusinessStatus";
import { libraryProductIssue } from "./equipmentLibrary";
import type { StoredDiscoveryBrief } from "../data/projectStore";
import { generateProjectTopologyFromDiscovery } from "./projectTopology";
import { recommendationSlotRequest, resolveRecommendationSystemSlots } from "./recommendationsDecisionBoundary";

describe("current WyreStorm supply across the catalogue and reference rooms", () => {
  it("keeps separate mixed camera groups and their bridge through recommendation", () => {
    const cameraTypes = ["usb-ptz-camera", "hdmi-ptz-camera"];
    const topology = generateProjectTopologyFromDiscovery({ answers: {
      "uc-purpose": ["video-conferencing"], "uc-camera": cameraTypes, "uc-camera-count": "two-cameras",
      "uc-multi-camera-path": "multi-camera-non-ndi",
    } });
    const brief = { topology, roomModel: { cameraTypes, cameraNeeds: "Two cameras" } } as StoredDiscoveryBrief;
    const pool = selectWingmanProducts(fullProductIndexRecords, recommendationSlotRequest());
    const result = resolveRecommendationSystemSlots(brief, pool);
    expect(result.cameraEquipment.map(row => row.device.sku).sort()).toEqual(["CAM-0402-BRG", "CAM-420-PTZ", "CAM-420-PTZ"]);
    expect(result.systemSlots.find(entry => entry.slot.kind === "camera")?.candidates).toEqual([]);
  });
  it.each(["finder", "recommendations"] as const)("keeps retired models out of %s", mode => {
    const decisions = selectWingmanProducts(fullProductIndexRecords, { mode });
    expect(decisions.some(d => d.eligible)).toBe(true);
    const retired = decisions.filter(d => ["discontinued", "do-not-spec"].includes(getWyreStormSkuBusinessStatus(d.sku)));
    expect(retired.map(d => d.sku).filter(sku => !libraryProductIssue({ manufacturer: "WyreStorm", model: sku }))).toEqual([]);
    expect(retired.filter(d => d.eligible).map(d => d.sku)).toEqual([]);
  });

  it("audits every built-in equipment schedule for retired or restricted SKUs", () => {
    const blocked = roomTemplates.flatMap(t => t.bom.filter(row => row.qty > 0 && row.status !== "excluded"
      && ["discontinued", "do-not-spec"].includes(getWyreStormSkuBusinessStatus(row.sku)))
      .map(row => [t.id, row.sku]));
    expect(blocked).toEqual([]);
  });
});
