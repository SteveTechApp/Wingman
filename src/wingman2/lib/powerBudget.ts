import governedTechnicalProfiles from "../../../data/governance/wyrestorm-technical-profiles.json";
import type { StoredProductSelection } from "../data/projectStore";

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function normaliseSku(value: string): string {
  return text(value).toUpperCase().replace(/[^A-Z0-9]+/g, "");
}

const technicalBySku = new Map(
  ((record(governedTechnicalProfiles).profiles as UnknownRecord[]) ?? [])
    .map((profile) => [normaliseSku(text(profile.sku)), profile] as const)
    .filter(([sku]) => Boolean(sku)),
);

/**
 * Extracts a maximum-consumption figure in watts from a governed power string.
 * Handles the real shapes seen in the governed data:
 *   "Max 3.5W" / "Max 24W, average 10W" / "Max 105.4W" -> watts
 *   "12V 2A DC" -> volts * amps
 *   "240W mono" -> watts
 * Returns null when no consumption figure can be proven (the string only
 * describes a PSU, mains presence, or PoE class).
 */
export function wattsFromPowerLine(line: string): number | null {
  const value = text(line);
  if (!value) return null;

  // Prefer explicit "Max X W" / "X W maximum" statements.
  const explicitMax = value.match(/max(?:imum)?\s*(\d+(?:\.\d+)?)\s*w/i);
  if (explicitMax) return Number(explicitMax[1]);

  // "240W mono" / "2×120W stereo" style bare watt figures.
  const bareWatts = value.match(/(\d+(?:\.\d+)?)\s*w\b/i);
  if (bareWatts) return Number(bareWatts[1]);

  // "12V 2A" / "18V DC 1A" -> volts * amps (DC PSU rating, treated as the
  // upper bound). Allow a word like DC/AC between the voltage and current.
  const voltAmp = value.match(/(\d+(?:\.\d+)?)\s*v\w*\s*(?:dc\s*)?(\d+(?:\.\d+)?)\s*a\b/i);
  if (voltAmp) return Number(voltAmp[1]) * Number(voltAmp[2]);

  return null;
}

export type PowerBudgetSummary = {
  sku: string;
  watts: number | null;
  quantity: number;
  totalWatts: number | null;
  powerLines: string[];
};

/**
 * Summarises governed power lines and stated maximum consumption for the
 * printed consumption tables in the proposal exports.
 */
export function powerBudgetSummary(products: StoredProductSelection[]): PowerBudgetSummary[] {
  return products.map((product) => {
    const profile = technicalBySku.get(normaliseSku(product.sku));
    const powerLines = (Array.isArray(profile?.power) ? profile.power : []) as unknown[];
    const watts = powerLines
      .map((line) => wattsFromPowerLine(text(line)))
      .filter((value): value is number => value !== null)
      .reduce((best, value) => Math.max(best, value), 0) || null;
    const quantity = Number.isFinite(Number(product.quantity)) && Number(product.quantity) > 0
      ? Math.floor(Number(product.quantity))
      : 1;

    return {
      sku: text(product.sku).toUpperCase(),
      watts,
      quantity,
      totalWatts: watts === null ? null : watts * quantity,
      powerLines: powerLines.map(text).filter(Boolean),
    };
  });
}
