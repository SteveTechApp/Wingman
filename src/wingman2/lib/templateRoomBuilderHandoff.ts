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
  const reviewedTopology = review ? readTemplateRouteReviewTopology(template.id) : null;
  const topology = normaliseProjectTopology(reviewedTopology ?? handoff.topology);
  const routeReviewTemplateId = review ? template.id : undefined;
  if (!topology.locations.length) topology.locations = [{ id: "template-room", name: "Room — positions to confirm", type: "unknown" }];
  const previousById = new Map(topology.devices.map(device => [device.id, device]));
  const templateRowIds = new Set(template.bom.map(row => row.id));
  const selectedRowIds = new Set(rows.map(row => row.id));
  const reviewedExtras = reviewedTopology
    ? topology.devices.filter(device => !templateRowIds.has(device.id) && !selectedRowIds.has(device.id))
    : [];
  topology.devices = [
    ...rows.filter(row => row.qty > 0 && row.status !== "excluded").map(row => {
      const previous = previousById.get(row.id);
      const thirdParty = row.sku.startsWith("BY-OTHERS") || Boolean(row.manufacturer && !isWyreStormManufacturer(row.manufacturer));
      const signalRole = row.sku.startsWith("BY-OTHERS-SOURCE-") ? "source"
        : row.sku.startsWith("BY-OTHERS-DISPLAY-") ? "destination"
        : ["Local routing core", "Local UC core"].includes(row.role) ? "processor" : "other";
      return { ...previous, id: row.id, name: row.description, category: row.role,
        locationId: previous?.locationId || topology.locations[0].id,
        manufacturer: row.manufacturer || (thirdParty ? "" : "WyreStorm"), sku: row.model || row.sku,
        quantity: row.qty, thirdParty, status: reviewedTopology ? previous?.status ?? "assumed" : "assumed" as const, notes: row.notes,
        ...(review && {
          signalRole: previous?.signalRole ?? signalRole,
          ownership: previous?.ownership ?? (thirdParty ? "third-party" : "wyrestorm"),
        } as const) };
    }),
    ...reviewedExtras,
  ];
  const ids = new Set(topology.devices.map(device => device.id));
  topology.connections = topology.connections.filter(connection => ids.has(connection.fromDeviceId) && ids.has(connection.toDeviceId));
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
