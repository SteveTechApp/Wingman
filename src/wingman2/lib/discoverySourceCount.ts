import { readDiscoverySourceInputs, roomAvOutputTypes } from "./discoverySourceInputs";

export function sourceQuantityKey(type: string): string {
  return `source-type-quantity-${type}`;
}

export function discoverySourceQuantity(answers: Record<string, unknown>, type: string): number {
  const count = Number(answers[sourceQuantityKey(type)]);
  return Number.isInteger(count) && count >= 1 && count <= 256 ? count : 1;
}

export function listedDiscoverySourceTypes(answers: Record<string, unknown>): string[] {
  const value = answers["source-device-workflows"];
  const types = [...new Set([value].flat().filter((type): type is string => typeof type === "string" && type.length > 0))];
  return types.includes("unknown-source-devices") ? [] : types.filter(type => !roomAvOutputTypes.has(type));
}

export function listedDiscoverySourceCount(answers: Record<string, unknown>): number | undefined {
  const rows = readDiscoverySourceInputs(answers["physical-source-inputs"]).filter(row => row.name.trim() || row.type);
  if (rows.length) return rows.filter(row => !roomAvOutputTypes.has(row.type)).length;
  const types = listedDiscoverySourceTypes(answers);
  return types.length ? types.reduce((count, type) => count + discoverySourceQuantity(answers, type), 0) : undefined;
}
