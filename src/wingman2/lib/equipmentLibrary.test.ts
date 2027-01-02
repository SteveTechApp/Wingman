import { beforeEach, describe, expect, it } from "vitest";
import { effectiveRoomProducts, manualScopeRows, substitutionForRole } from "./roomEquipmentSchedule";
import { validateProposalExport } from "./proposalExportValidation";
import { roomTemplates } from "./roomTemplates";
import { buildTemplateVisualDiagram } from "./schematic/templateVisualDiagram";
import { addEquipmentToRoom, EQUIPMENT_LIBRARY_KEY, readEquipmentLibrary, removeLibraryEquipment, replaceRoomEquipment, restoreRoomEquipment, saveLibraryEquipment } from "./equipmentLibrary";
import { createBlankProjectTopology, normaliseProjectTopology, type ProjectTopology } from "./projectTopology";
import { projectTopologyTechnicalChecks } from "./projectTopologyReview";
import { refreshRoomLayout, roomTemplateEquipment } from "../pages/discovery/operationalDiscovery";
import { replaceTemplateEquipment, restoreTemplateEquipment, templateLibraryProduct } from "./templateEquipmentSubstitution";

const product = { manufacturer: "Example Audio", model: "Speaker-10", role: "Speaker" as const, relationship: "complementary" as const, description: "Two-way loudspeaker for small teaching rooms.", connections: "Low impedance", specifications: "Recorded from datasheet", accessories: "Wall bracket", sourceUrl: "https://example.com/datasheet", checkedOn: "2026-10-01", notes: "Teaching spaces", preferred: true };
beforeEach(() => localStorage.clear());
describe("reusable equipment", () => {
  it("retains exact identity and evidence and updates an existing manufacturer/model", () => {
    const saved = saveLibraryEquipment(product);
    saveLibraryEquipment({ ...product, accessories: "Ceiling bracket" });
    expect(readEquipmentLibrary()).toEqual([{ ...saved, accessories: "Ceiling bracket" }]);
    removeLibraryEquipment(saved.id);
    expect(readEquipmentLibrary()).toEqual([]);
  });
  it("recovers from corrupted browser data and rejects incomplete identities", () => {
    localStorage.setItem(EQUIPMENT_LIBRARY_KEY, "bad JSON");
    expect(readEquipmentLibrary()).toEqual([]);
    expect(() => saveLibraryEquipment({ ...product, model: " " })).toThrow(/exact model/);
    expect(() => saveLibraryEquipment({ ...product, sourceUrl: "javascript:alert(1)" })).toThrow(/http/);
  });
  it("places equipment without treating recorded specifications as approved and retains connection identity", () => {
    const item = saveLibraryEquipment(product);
    const topology = { ...createBlankProjectTopology(), locations: [{ id: "front", name: "Front wall", type: "display-wall" as const }],
      devices: [{ id: "speaker", name: "Speaker to select", category: "speaker", locationId: "front", quantity: 1, thirdParty: true, status: "assumed" as const }] };
    const next = addEquipmentToRoom(topology, item, "front", 2);
    expect(next.devices).toHaveLength(1);
    expect(next.devices[0]).toMatchObject({ id: "speaker", manufacturer: "Example Audio", sku: "Speaker-10", quantity: 2, status: "assumed" });
    expect(next.devices[0].notes).toContain("Wall bracket");
    expect(() => addEquipmentToRoom(topology, item, "missing", 1)).toThrow(/location/);
    expect(() => addEquipmentToRoom(topology, item, "front", 1.5)).toThrow(/whole-number/);
  });
});

const consent = { author: "A. Designer", reason: "Existing camera on site", acknowledged: true };
const camera = { ...product, role: "Camera" as const, manufacturer: "Other AV", model: "PTZ-X", relationship: "competitor" as const };
function room(): ProjectTopology {
  return {
    ...createBlankProjectTopology(), generatedFromDiscovery: true,
    locations: [{ id: "front", name: "Front wall", type: "display-wall" }],
    devices: [
      { id: "camera", name: "PTZ", manufacturer: "WyreStorm", sku: "CAM-420-PTZ", category: "camera", signalRole: "source",
        locationId: "front", unitLocationIds: { 2: "front" }, quantity: 2, thirdParty: false, ownership: "third-party", status: "confirmed",
        generatedByDiscovery: true, ports: [{ id: "out", name: "HDMI", services: ["video"], direction: "output", status: "confirmed" }] },
      { id: "display", name: "TV", category: "display", locationId: "front", quantity: 1, thirdParty: true, status: "confirmed",
        ports: [{ id: "in", name: "HDMI", services: ["video"], direction: "input", status: "confirmed" }] },
    ],
    connections: [{ id: "link", fromDeviceId: "camera", fromUnit: 2, toDeviceId: "display", fromPort: "out", toPort: "in", services: ["video"],
      status: "confirmed", generatedByDiscovery: true, transport: "hdmi", lengthMetres: 4, lengthMode: "confirmed" }],
  };
}

describe("manual substitutions", () => {
  it("reconciles quantities and keeps the alternative outside WyreStorm supply until review", () => {
    const topology = replaceRoomEquipment(room(), "camera", saveLibraryEquipment(camera), consent);
    const products = [{ sku: "CAM-420-PTZ", quantity: 2, systemRole: "camera" }];
    expect(effectiveRoomProducts(products, topology)).toEqual([]);
    expect(effectiveRoomProducts([{ ...products[0], quantity: 3 }], topology)).toEqual([{ ...products[0], quantity: 1 }]);
    expect(substitutionForRole(topology, "camera", 2)?.sku).toBe(camera.model);
    expect(substitutionForRole(topology, "camera", 3)).toBeUndefined();
    const bomRows = manualScopeRows(topology);
    expect(bomRows).toMatchObject([{ sku: camera.model, qty: 2, manufacturer: camera.manufacturer, type: "Validate" }]);
    expect(bomRows[0].evidence).toContain(consent.reason);
    topology.devices[0].status = topology.connections[0].status = "confirmed";
    expect(validateProposalExport({ topology, products: [], bomRows }).blockers.some(b => b.id === "equipment-change-camera")).toBe(true);
    const review = projectTopologyTechnicalChecks(topology).find(check => check.id === "substitution-camera")!;
    topology.technicalCheckRecords = [{ checkId: review.id, evidenceFingerprint: review.evidenceFingerprint,
      reviewedAt: new Date().toISOString(), evidence: "Confirmed interface and signal format on site" }];
    expect(validateProposalExport({ topology, products: [], bomRows }).blockers.some(b => b.id === "equipment-change-camera")).toBe(false);
    topology.connections[0].lengthMetres = 9;
    expect(validateProposalExport({ topology, products: [], bomRows }).blockers.some(b => b.id === "equipment-change-camera")).toBe(true);
    expect(effectiveRoomProducts(products, restoreRoomEquipment(topology, "camera"))).toEqual(products);
  });

  it("keeps a substituted display visible and connected in the template schematic", () => {
    const template = roomTemplates.find(t => t.id === "corporate-huddle-apollo")!;
    const row = template.bom.find(r => r.sku.startsWith("BY-OTHERS-DISPLAY-"))!;
    const screen = saveLibraryEquipment({ ...product, manufacturer: "Example", role: "Display", model: "LCD-X" });
    const rows = template.bom.map(r => r === row ? replaceTemplateEquipment(r, screen, consent) : r);
    const schematic = buildTemplateVisualDiagram(template, rows).technicalSchematic;
    const display = schematic.nodes.find(n => n.kind === "display" && n.label.includes("LCD-X"));
    expect(display).toBeDefined();
    expect(schematic.connections.some(c => c.to === display?.id)).toBe(true);
  });

  it("replaces the model before deriving WyreStorm accessories without modifying saved selections", () => {
    const original = room();
    original.devices[0].ownership = "wyrestorm";
    const item = saveLibraryEquipment({ ...camera, manufacturer: "WyreStorm", model: "CAM-210-PTZ" });
    const topology = replaceRoomEquipment(original, "camera", item, consent);
    const products = [{ sku: "CAM-420-PTZ", quantity: 2 }];
    expect(effectiveRoomProducts(products, topology)).toMatchObject([{ sku: item.model, quantity: 2 }]);
    expect(manualScopeRows(topology)).toHaveLength(0);
    expect(products[0].sku).toBe("CAM-420-PTZ");
  });
  it("requires a reason, author and explicit acceptance even for a saved competitor", () => {
    const item = saveLibraryEquipment(camera);
    for (const missing of [{ acknowledged: false }, { reason: " " }, { author: "" }]) {
      expect(() => replaceRoomEquipment(room(), "camera", item, { ...consent, ...missing })).toThrow(/acknowledge/);
    }
    expect(addEquipmentToRoom(room(), item, "front", 1, true).devices.at(-1)?.productRelationship).toBe("competitor");
  });

  it("preserves units, supply, intent and measurements and reopens affected evidence after reload and regeneration", () => {
    const original = room();
    const oldCheck = projectTopologyTechnicalChecks(original).find(check => check.id === "compatibility-link")!;
    original.technicalCheckRecords = [{ checkId: oldCheck.id, evidenceFingerprint: oldCheck.evidenceFingerprint, evidence: "Old datasheet", reviewedAt: new Date().toISOString() }];
    expect(projectTopologyTechnicalChecks(original).find(check => check.id === oldCheck.id)?.status).toBe("verified");
    const changed = replaceRoomEquipment(original, "camera", saveLibraryEquipment(camera), consent);
    expect(changed.devices).toHaveLength(2);
    expect(changed.devices[0].ports).toBeUndefined();
    const reopened = normaliseProjectTopology(JSON.parse(JSON.stringify(changed)));
    const refreshed = refreshRoomLayout({ opportunity: "classroom" }, {}, reopened);
    expect(refreshed.devices.filter(device => device.id === "camera")).toEqual([expect.objectContaining({
      manufacturer: "Other AV", sku: "PTZ-X", category: "camera", quantity: 2, ownership: "third-party", signalRole: "source",
      unitLocationIds: { 2: "front" }, productRelationship: "competitor", status: "assumed",
      substitution: expect.objectContaining({ author: consent.author, reason: consent.reason, acknowledgedAt: expect.any(String) }),
    })]);
    const route = refreshed.connections.find(row => row.id === "link")!;
    expect(route.fromPort).toBeUndefined();
    expect(route).toMatchObject({ fromUnit: 2, toPort: "in", lengthMode: "confirmed", lengthMetres: 4, status: "unknown" });
    expect(projectTopologyTechnicalChecks(refreshed)).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: oldCheck.id, status: "open", reopened: true }),
      expect.objectContaining({ id: "substitution-camera", status: "open" }),
    ]));
    expect(roomTemplateEquipment(refreshed)?.find(row => row.id === "camera")).toMatchObject({ model: "PTZ-X", productRelationship: "competitor", substitution: { reason: consent.reason } });
    const restored = restoreRoomEquipment(refreshed, "camera");
    const device = restored.devices.find(row => row.id === "camera")!;
    expect(device).toMatchObject({ sku: "CAM-420-PTZ", manufacturer: "WyreStorm", quantity: 2, status: "assumed", thirdParty: false });
    expect(device.substitution).toBeUndefined();
    expect(device.ports).toBeUndefined();
    expect(projectTopologyTechnicalChecks(restored).find(check => check.id === oldCheck.id)?.status).toBe("open");
  });

  it("restores the original template identity after successive substitutions without changing the row or quantity", () => {
    const own = saveLibraryEquipment({ ...camera, manufacturer: "WyreStorm", model: "CAM-420-PTZ" });
    const row = { ...templateLibraryProduct(own, 2), owner: "customer", role: "Conference camera" };
    const replacement = replaceTemplateEquipment(row, saveLibraryEquipment(camera), consent);
    expect(replacement).toMatchObject({ id: row.id, role: row.role, qty: 2, owner: "customer", model: camera.model, productRelationship: "competitor" });
    const again = replaceTemplateEquipment(replacement, saveLibraryEquipment({ ...camera, model: "PTZ-Y" }), consent);
    expect(restoreTemplateEquipment(again)).toEqual(row);
  });

  it.each(["NONEXISTENT-AUDIT-SKU", "NHD-300-TX"])("blocks unqualified WyreStorm model %s in room and template assignments", model => {
    const item = saveLibraryEquipment({ ...camera, manufacturer: "Wyre Storm", model });
    expect(() => addEquipmentToRoom(room(), item, "front", 1)).toThrow(/catalogue/);
    expect(() => replaceRoomEquipment(room(), "camera", item, consent)).toThrow(/catalogue/);
    expect(() => templateLibraryProduct(item, 1)).toThrow(/catalogue/);
  });
});
