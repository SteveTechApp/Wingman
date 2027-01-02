import type { RecommendationDecision, resolveRecommendationSystemSlots } from "../../features/recommendations";

type System = ReturnType<typeof resolveRecommendationSystemSlots>;

export function wholeSystemSelections(filled: System["systemSlots"], captured: System["cameraEquipment"]) {
  const selectionsBySku = new Map<string, {
    decision: RecommendationDecision;
    quantity: number;
    slotEvidence: string[];
    systemRole: string;
  }>();

  for (const entry of filled) {
    const decision = entry.candidates[0];
    const existing = selectionsBySku.get(decision.sku);
    const slotEvidence = `Fills the ${entry.slot.label} slot (qty ${entry.slot.quantity}): ${entry.slot.purpose}`;

    if (existing) {
      existing.quantity += entry.slot.quantity;
      existing.slotEvidence.push(slotEvidence);
    } else {
      selectionsBySku.set(decision.sku, {
        decision,
        quantity: entry.slot.quantity,
        slotEvidence: [slotEvidence],
        systemRole: entry.slot.kind,
      });
    }
  }

  for (const { decision, device } of captured) {
    const existing = selectionsBySku.get(decision.sku);
    if (existing) existing.quantity += device.quantity;
    else selectionsBySku.set(decision.sku, {
      decision, quantity: device.quantity, systemRole: device.id,
      slotEvidence: [device.notes || "Confirm the camera connections and bridge capacity."],
    });
  }
  return selectionsBySku;
}
