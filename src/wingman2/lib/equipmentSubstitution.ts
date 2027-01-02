/** Only the product changes. Location, role, quantity and route intent belong to the room. */
export type EquipmentIdentity = {
  name: string;
  manufacturer?: string;
  sku?: string;
  thirdParty: boolean;
  productRelationship?: "competitor" | "complementary";
  notes?: string;
  model?: string;
  owner?: string;
  evidence?: string;
  sourceUrl?: string;
  sourceCheckedOn?: string;
  specifications?: string;
  status?: string;
};

export type SubstitutionConsent = { author: string; reason: string; acknowledged: boolean };
export type EquipmentSubstitution = {
  original: EquipmentIdentity;
  manufacturer: string;
  model: string;
  reason: string;
  author: string;
  acknowledgedAt: string;
};

export function readSubstitution(value: unknown): EquipmentSubstitution | undefined {
  if (!value || typeof value !== "object") return;
  const { original, manufacturer, model, reason, author, acknowledgedAt } = value as EquipmentSubstitution;
  if (!original || typeof original.name !== "string" || typeof original.thirdParty !== "boolean" ||
      ![manufacturer, model, reason, author, acknowledgedAt].every(item => typeof item === "string" && item.trim()) ||
      !Number.isFinite(Date.parse(acknowledgedAt))) return;
  const snapshot: EquipmentIdentity = { name: original.name, thirdParty: original.thirdParty };
  for (const key of ["manufacturer", "sku", "notes", "model", "owner", "evidence", "sourceUrl", "sourceCheckedOn", "specifications", "status"] as const) {
    if (typeof original[key] === "string") snapshot[key] = original[key];
  }
  if (original.productRelationship === "competitor" || original.productRelationship === "complementary") {
    snapshot.productRelationship = original.productRelationship;
  }
  return { original: snapshot, manufacturer, model, reason, author, acknowledgedAt };
}
