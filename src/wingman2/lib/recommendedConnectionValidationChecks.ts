import type {
  ConnectionCheckStatus,
  ConnectionValidationCheck,
  ConnectionValidationDimension,
} from "./recommendedConnectionValidationTypes";
import { unique } from "./recommendedConnectionValidationValues";

export function check(
  dimension: ConnectionValidationDimension,
  status: ConnectionCheckStatus,
  code: string,
  message: string,
  evidence: string[] = [],
  offendingSku?: string,
): ConnectionValidationCheck {
  return { dimension, status, code, message, evidence: unique(evidence), ...(offendingSku ? { offendingSku } : {}) };
}

export function profileName(sku: string | undefined): string {
  return sku || "third-party endpoint";
}

export function unknownProfileChecks(
  dimension: ConnectionValidationDimension,
  missingSkus: string[],
  baseCode: string,
): ConnectionValidationCheck {
  return check(
    dimension,
    "warning",
    baseCode,
    `Governed port data could not be checked for ${missingSkus.join(", ")} because the product profile is missing.`,
    missingSkus.map((sku) => `${sku}: no governed technical profile or ports`),
    missingSkus[0],
  );
}
