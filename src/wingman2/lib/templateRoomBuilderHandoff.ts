import type { RoomTemplate, TemplateBomRow } from "./roomTemplates";
import type { CustomRoomTemplate } from "./customRoomTemplates";
import { buildDiscoveryHandoffFromTemplate } from "./discoveryTemplateHandoff";
import { normaliseProjectTopology } from "./projectTopology";
import { isWyreStormManufacturer } from "./equipmentLibrary";
import { roomRouteReviewFor } from "./roomRouteReview";
import { readTemplateRouteReviewTopology } from "./templateRouteReview";

export function templateRoomBuilderHandoff(template: RoomTemplate | CustomRoomTemplate, rows: TemplateBomRow[]) {
  const handoff = buildDiscoveryHandoffFromTemplate(template);
  const customRoom = template as Partial<CustomRoomTemplate>;
  const review = roomRouteReviewFor(customRoom.sourceTemplateId || handoff.sourceTemplateId || template.id,
    customRoom.discoveryAnswers ?? handoff.answers);
  const needsReview = review || rows.some(row => row.substitution && row.qty > 0 && row.status !== "excluded");
  const reviewedTopology = needsReview ? readTemplateRouteReviewTopology(template.id) : null;
  const topology = normaliseProjectTopology(reviewedTopology ?? handoff.topology);
  const routeReviewTemplateId = needsReview ? template.id : undefined;
  if (!topology.locations.length) topology.locations = [{ id: "template-room", name: "Room — positions to confirm", type: "unknown" }];
  const previousById = new Map(topology.devices.map(device => [device.id, device]));
  const replacedIds = new Set<string>();
  const templateRowIds = new Set(template.bom.map(row => row.id));
  const selectedRowIds = new Set(rows.map(row => row.id));
  const reviewedExtras = reviewedTopology
    ? topology.devices.filter(device => !templateRowIds.has(device.id) && !selectedRowIds.has(device.id))
    : [];
  topology.devices = [
    ...rows.filter(row => row.qty > 0 && row.status !== "excluded").map(row => {
      const previous = previousById.get(row.id);
      const thirdParty = row.sku.startsWith("BY-OTHERS") || Boolean(row.manufacturer && !isWyreStormManufacturer(row.manufacturer));
      const manufacturer = row.manufacturer || (thirdParty ? "" : "WyreStorm");
      const sku = row.model || row.sku;
      const productChanged = Boolean(previous && (previous.sku !== sku || (previous.manufacturer ?? "") !== manufacturer));
      if (productChanged) replacedIds.add(row.id);
      const retained = productChanged ? undefined : previous;
      const signalRole = row.sku.startsWith("BY-OTHERS-SOURCE-") ? "source"
        : row.sku.startsWith("BY-OTHERS-DISPLAY-") ? "destination"
        : ["Local routing core", "Local UC core"].includes(row.role) ? "processor" : "other";
      const status = reviewedTopology && !productChanged ? previous?.status ?? "assumed" : "assumed";
      return { ...retained, id: row.id, name: row.description, category: row.role,
        locationId: previous?.locationId || topology.locations[0].id,
        manufacturer, sku, productRelationship: row.productRelationship, substitution: row.substitution,
        ...(row.substitution || previous?.substitution ? {
          unitLocationIds: previous?.unitLocationIds, unitRackMounts: previous?.unitRackMounts,
          signalRole: previous?.signalRole ?? signalRole,
        } : {}),
        quantity: row.qty, thirdParty, status, notes: row.notes,
        ...(review && {
          signalRole: (row.substitution ? previous : retained)?.signalRole ?? signalRole,
          ownership: retained?.ownership ?? (thirdParty ? "third-party" : "wyrestorm"),
        } as const) };
    }),
    ...reviewedExtras,
  ];
  const ids = new Set(topology.devices.map(device => device.id));
  topology.connections = topology.connections
    .filter(connection => ids.has(connection.fromDeviceId) && ids.has(connection.toDeviceId))
    .map(connection => {
      const fromReplaced = replacedIds.has(connection.fromDeviceId);
      const toReplaced = replacedIds.has(connection.toDeviceId);
      if (!fromReplaced && !toReplaced) return connection;
      const cleared = { ...connection, status: "assumed" as const };
      if (fromReplaced) {
        delete cleared.fromPort;
        delete cleared.fromInputPortIds;
      }
      if (toReplaced) delete cleared.toPort;
      return cleared;
    });
  topology.signalRequirements = (topology.signalRequirements ?? []).filter(path => ids.has(path.fromDeviceId) && ids.has(path.toDeviceId));
  topology.signalExclusions = (topology.signalExclusions ?? []).filter(path => ids.has(path.fromDeviceId) && ids.has(path.toDeviceId));
  if (review === "divisible-boardroom" && !topology.operatingModes?.length) {
    topology.operatingModes = [
      { id: "partition-open", name: "Combined boardroom", partitionState: "open" },
      { id: "partition-closed", name: "Independent halves", partitionState: "closed" },
    ];
    const display = topology.devices.find(device => device.signalRole === "destination" && device.quantity === 2);
    const sources = topology.devices.filter(device => device.signalRole === "source" && device.quantity === 2);
    if (display) {
      const independentPaths = sources.flatMap(source => [1, 2].map(unit => ({
        id: `independent-${source.id}-${unit}`,
        fromDeviceId: source.id, fromUnit: unit, toDeviceId: display.id, toUnit: unit,
        services: ["video" as const], operatingModeIds: ["partition-closed"],
      })));
      topology.signalRequirements = independentPaths;
      topology.signalExclusions = independentPaths.map(path => ({ ...path, id: `isolate-${path.id}`, toUnit: 3 - path.toUnit }));
    }
  }
  return { ...handoff, topology, ...(routeReviewTemplateId && { routeReviewTemplateId }) };
}
