import type { StoredProductSelection } from "../data/projectStore";
import type { ProjectDevice, ProjectTopology } from "./projectTopologyTypes";
import type { SalesBomRow } from "./salesReadiness";

export const manualSource = "Room equipment substitution";

function replacement(device: ProjectDevice): StoredProductSelection {
  const change = device.substitution!;
  const supply = device.ownership === "third-party" ? "Supplied by others" :
    device.ownership === "wyrestorm" ? "Project supply" : "Confirm supplier";
  return {
    sku: change.model, title: device.name, category: device.category, quantity: device.quantity,
    source: manualSource, systemRole: device.category,
    evidence: [`Replaces ${change.original.sku || change.original.name}. ${supply}. Reason: ${change.reason}`],
    cautions: [device.status === "confirmed" ? "Manual substitution. Check the recorded connection evidence." :
      "Manual substitution. Verify compatibility, power, control, signal format and cable reach before issue."],
  };
}

export function substitutionForRole(topology: ProjectTopology | undefined, role: string, quantity: number) {
  const changed = topology?.devices.filter(d => d.substitution && d.category === role) ?? [];
  if (!changed.length || changed.reduce((sum, d) => sum + d.quantity, 0) < quantity) return;
  const products = changed.map(replacement);
  return { ...products[0], sku: products.map(p => p.sku).join(" + "), quantity,
    title: products.map(p => p.title).join(" + ") };
}

// Project selections remain available for Restore. Compute the effective order
// before dependencies and assurance so the replaced SKU cannot add accessories.
export function effectiveRoomProducts(products: StoredProductSelection[], topology?: ProjectTopology) {
  const changed = topology?.devices.filter(d => d.substitution) ?? [];
  if (!changed.length) return products;
  const result = products.filter(p => p.source !== manualSource).map(p => ({ ...p }));
  for (const device of changed) {
    const original = device.substitution!.original;
    const previous = result.find(p => p.systemRole === device.id)
      ?? result.find(p => p.sku.toUpperCase() === original.sku?.toUpperCase())
      ?? result.find(p => p.systemRole === device.category);
    if (previous) {
      const remaining = (previous.quantity ?? 1) - device.quantity;
      if (remaining > 0) previous.quantity = remaining;
      else result.splice(result.indexOf(previous), 1);
    }
  }
  for (const device of changed) {
    if (device.thirdParty || device.ownership === "third-party") continue;
    const product = replacement(device);
    const existing = result.find(p => p.sku.toUpperCase() === product.sku.toUpperCase());
    if (!existing) result.push(product);
    else {
      existing.quantity = (existing.quantity ?? 1) + device.quantity;
      existing.evidence = [...product.evidence!, ...(existing.evidence ?? [])];
      existing.cautions = [...product.cautions!, ...(existing.cautions ?? [])];
    }
  }
  return result;
}

export function manualScopeRows(topology?: ProjectTopology): SalesBomRow[] {
  return (topology?.devices ?? []).filter(d => d.substitution && (d.thirdParty || d.ownership === "third-party"))
    .map((device, index) => {
      const product = replacement(device);
      return {
        item: index + 1, sku: product.sku, role: device.category, description: device.name,
        qty: device.quantity, manufacturer: device.manufacturer, model: product.sku,
        type: "Validate", status: device.status, evidence: product.evidence![0], notes: product.cautions![0],
      };
    });
}
