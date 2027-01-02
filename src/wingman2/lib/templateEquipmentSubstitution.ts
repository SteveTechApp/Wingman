import type { TemplateBomRow } from "./roomTemplates";
import { isWyreStormManufacturer, libraryProductIssue, recordSubstitution, type LibraryEquipment } from "./equipmentLibrary";
import type { SubstitutionConsent } from "./equipmentSubstitution";

export function templateLibraryProduct(item: LibraryEquipment, quantity: number): TemplateBomRow {
  const issue = libraryProductIssue(item);
  if (issue) throw new Error(issue);
  const own = isWyreStormManufacturer(item.manufacturer);
  return {
    id: crypto.randomUUID(), sku: own ? item.model : `BY-OTHERS:${item.model}`, model: item.model, manufacturer: item.manufacturer,
    description: `${item.manufacturer} ${item.model}`, role: item.role, qty: quantity, type: "Validate", status: "validate",
    owner: own ? "wyrestorm" : "integrator", productRelationship: own ? undefined : item.relationship,
    evidence: item.sourceUrl || "Specifications to confirm", sourceUrl: item.sourceUrl,
    sourceCheckedOn: item.checkedOn, specifications: item.specifications,
    notes: [item.description, item.connections, item.specifications, item.accessories, item.notes].filter(Boolean).join("; "),
  };
}

export function replaceTemplateEquipment(row: TemplateBomRow, item: LibraryEquipment, consent: SubstitutionConsent): TemplateBomRow {
  const { sku, manufacturer, model, productRelationship, notes, owner, evidence, sourceUrl, sourceCheckedOn, specifications, status } = row;
  const original = row.substitution?.original ?? {
    name: row.description, sku, manufacturer, model, productRelationship, notes, owner, evidence, sourceUrl,
    sourceCheckedOn, specifications, status, thirdParty: sku.startsWith("BY-OTHERS") || Boolean(manufacturer && !isWyreStormManufacturer(manufacturer)),
  };
  const substitution = recordSubstitution(original, item, consent);
  const next = templateLibraryProduct(item, row.qty);
  return { ...row, ...next, id: row.id, role: row.role, type: row.type, substitution,
    // A named template endpoint retains its routing identity. Its model is a separate field.
    sku: original.sku?.startsWith("BY-OTHERS-") && next.sku.startsWith("BY-OTHERS:") ? original.sku : next.sku,
    owner: owner && owner !== "wyrestorm" ? owner : next.owner,
    notes: `Manual alternative to ${original.model || original.sku || original.name}. Compatibility needs review. Reason: ${consent.reason.trim()}. ${next.notes}`.trim(),
  };
}

export function restoreTemplateEquipment(row: TemplateBomRow): TemplateBomRow {
  const original = row.substitution?.original;
  if (!original) return row;
  return {
    ...row, substitution: undefined, description: original.name,
    sku: original.sku || "TBC", model: original.model, manufacturer: original.manufacturer, owner: original.owner,
    productRelationship: original.productRelationship, status: original.status || "validate",
    notes: original.notes || "", evidence: original.evidence || "Specifications to confirm", sourceUrl: original.sourceUrl,
    sourceCheckedOn: original.sourceCheckedOn, specifications: original.specifications,
  };
}
