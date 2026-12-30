import { describe, expect, it } from "vitest";

import lifecycleCsv from "../../../data-sources/wyrestorm/lifecycle.csv?raw";
import manualDecisions from "../../../data/wyrestorm-lifecycle-manual-decisions.json";
import adminProductDb from "../../../data/admin/wingman-product-admin-db.json";
import { getAdminProductOverride, isSkuAdminBlocked } from "./adminProductOverrides";
import {
  normaliseSkuKey,
  resolveWyrestormSkuAlias,
  WYRESTORM_CANONICAL_SKU_ALIASES,
} from "./skuAliasResolver";
import {
  getWyreStormSupersession,
  resolveProductLifecycle,
  WYRESTORM_SUPERSESSIONS,
} from "./wyrestormProductLifecycle";
import {
  getWyreStormSkuBusinessStatus,
  type WyreStormSkuBusinessStatus,
} from "./wyrestormSkuBusinessStatus";

type LifecycleRow = {
  sku: string;
  lifecycle_status: string;
  business_status: string;
  successor: string;
};

type AdminRecord = {
  sku: string;
  statusOverride: string;
  doNotUse: boolean;
  visibility: "default" | "hidden";
};

const DEFINITIVE_STATUSES = new Set<WyreStormSkuBusinessStatus>([
  "active",
  "discontinued",
  "do-not-spec",
  "cable",
]);

function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"' && quoted && source[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && source[index + 1] === "\n") index += 1;
      row.push(value);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }

  row.push(value);
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

const [headers = [], ...rawRows] = parseCsv(lifecycleCsv);
const lifecycleRows: LifecycleRow[] = rawRows
  .map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])) as LifecycleRow,
  )
  .filter((row) => row.sku);
const csvByKey = new Map(lifecycleRows.map((row) => [normaliseSkuKey(row.sku), row]));

function csvStatus(row: LifecycleRow | undefined): WyreStormSkuBusinessStatus {
  if (!row) return "unlisted";
  if (String(row.business_status).toLowerCase() === "cable") return "cable";
  const lifecycleStatus = String(row.lifecycle_status).toLowerCase();
  if (["discontinued", "eol", "superseded", "archive"].includes(lifecycleStatus)) return "discontinued";
  if (lifecycleStatus === "do-not-spec") return "do-not-spec";
  if (lifecycleStatus === "active") return "active";
  return "unlisted";
}

function expectedStatus(row: LifecycleRow): WyreStormSkuBusinessStatus {
  const rawStatus = csvStatus(row);
  if (DEFINITIVE_STATUSES.has(rawStatus)) return rawStatus;
  const aliasRow = csvByKey.get(normaliseSkuKey(resolveWyrestormSkuAlias(row.sku)));
  return aliasRow ? csvStatus(aliasRow) : "unlisted";
}

const manualKeep = new Set(manualDecisions.keep.map((sku) => normaliseSkuKey(sku)));
const manualDoNotUse = new Set(manualDecisions.doNotUse.map((sku) => normaliseSkuKey(sku)));

const adminRecords = Object.values((adminProductDb as { records?: Record<string, AdminRecord> }).records ?? {});
const adminByKey = new Map(adminRecords.map((record) => [normaliseSkuKey(record.sku), record]));

function expectedAdminRecord(sku: string): AdminRecord | null {
  const exact = adminByKey.get(normaliseSkuKey(sku));
  if (exact) return exact;
  const canonical = adminByKey.get(normaliseSkuKey(resolveWyrestormSkuAlias(sku)));
  return canonical ?? null;
}

function isBlockedRecord(record: AdminRecord | null): boolean {
  return Boolean(record?.doNotUse) || record?.visibility === "hidden";
}

describe("WyreStorm lifecycle status parity", () => {
  it("matches runtime status with lifecycle.csv and alias resolution for every row", () => {
    const problems: string[] = [];

    for (const row of lifecycleRows) {
      const expected = expectedStatus(row);
      const runtimeStatus = getWyreStormSkuBusinessStatus(row.sku);
      const lifecycle = resolveProductLifecycle(row.sku);
      const aliasSku = resolveWyrestormSkuAlias(row.sku);
      const aliasRow = csvByKey.get(normaliseSkuKey(aliasSku));

      if (runtimeStatus !== expected) {
        problems.push(`${row.sku}: lifecycle.csv/alias expects ${expected}, runtime reports ${runtimeStatus}`);
      }
      if (lifecycle.status !== runtimeStatus) {
        problems.push(`${row.sku}: lifecycle facade reports ${lifecycle.status}, business status reports ${runtimeStatus}`);
      }
      if (normaliseSkuKey(aliasSku) !== normaliseSkuKey(row.sku)) {
        if (!aliasRow) {
          problems.push(`${row.sku}: alias target ${aliasSku} has no lifecycle.csv row`);
        } else if (!DEFINITIVE_STATUSES.has(csvStatus(aliasRow))) {
          problems.push(`${row.sku}: alias target ${aliasSku} has non-definitive status ${csvStatus(aliasRow)}`);
        }
      }
    }

    expect(problems).toEqual([]);
  });

  it("resolves every canonical alias and its aliases consistently with lifecycle.csv", () => {
    const problems: string[] = [];

    for (const entry of WYRESTORM_CANONICAL_SKU_ALIASES) {
      const canonicalRow = csvByKey.get(normaliseSkuKey(entry.canonicalSku));
      if (!canonicalRow || !DEFINITIVE_STATUSES.has(csvStatus(canonicalRow))) {
        problems.push(
          `alias canonical ${entry.canonicalSku} must have a definitive lifecycle.csv status, found ${
            canonicalRow ? csvStatus(canonicalRow) : "no row"
          }`,
        );
        continue;
      }

      for (const alias of entry.aliases) {
        const aliasRow = csvByKey.get(normaliseSkuKey(alias));
        const rawStatus = csvStatus(aliasRow);
        const expected = DEFINITIVE_STATUSES.has(rawStatus) ? rawStatus : csvStatus(canonicalRow);
        const runtimeStatus = getWyreStormSkuBusinessStatus(alias);

        if (normaliseSkuKey(resolveWyrestormSkuAlias(alias)) !== normaliseSkuKey(entry.canonicalSku)) {
          problems.push(`${alias}: alias resolver did not return ${entry.canonicalSku}`);
        }
        if (runtimeStatus !== expected) {
          problems.push(`${alias}: alias status expected ${expected}, runtime reports ${runtimeStatus}`);
        }
      }
    }

    expect(problems).toEqual([]);
  });

  it("keeps lifecycle.csv successor rows, supersession tables and runtime lifecycle aligned", () => {
    const problems: string[] = [];
    const tableByKey = new Map(
      WYRESTORM_SUPERSESSIONS.map((entry) => [normaliseSkuKey(entry.predecessor), entry]),
    );

    for (const entry of WYRESTORM_SUPERSESSIONS) {
      const predecessorRow = csvByKey.get(normaliseSkuKey(entry.predecessor));
      const successorRow = csvByKey.get(normaliseSkuKey(entry.successor));

      if (!predecessorRow) {
        problems.push(`${entry.predecessor}: supersession predecessor has no lifecycle.csv row`);
      }
      if (!successorRow) {
        problems.push(`${entry.successor}: supersession successor has no lifecycle.csv row`);
      }
      if (predecessorRow && csvStatus(predecessorRow) === "active") {
        problems.push(`${entry.predecessor}: supersession predecessor is active in lifecycle.csv`);
      }
      if (successorRow && csvStatus(successorRow) !== "active") {
        problems.push(`${entry.successor}: supersession successor is ${csvStatus(successorRow)} in lifecycle.csv`);
      }
      if (getWyreStormSkuBusinessStatus(entry.successor) !== "active") {
        problems.push(`${entry.successor}: supersession successor is not active at runtime`);
      }
      if (predecessorRow?.successor && normaliseSkuKey(predecessorRow.successor) !== normaliseSkuKey(entry.successor)) {
        problems.push(
          `${entry.predecessor}: lifecycle.csv successor ${predecessorRow.successor} differs from table successor ${entry.successor}`,
        );
      }
    }

    for (const row of lifecycleRows) {
      const key = normaliseSkuKey(row.sku);
      const tableEntry = tableByKey.get(key);
      const runtimeEntry = getWyreStormSupersession(row.sku);
      const lifecycle = resolveProductLifecycle(row.sku);
      const csvSuccessor = row.successor.trim();

      if (tableEntry) {
        if (!runtimeEntry || normaliseSkuKey(runtimeEntry.successor) !== normaliseSkuKey(tableEntry.successor)) {
          problems.push(`${row.sku}: runtime supersession does not match the table`);
        }
        if (lifecycle.supersededBy !== tableEntry.successor) {
          problems.push(`${row.sku}: lifecycle facade supersededBy is ${lifecycle.supersededBy ?? "missing"}`);
        }
      } else if (lifecycle.supersededBy) {
        problems.push(`${row.sku}: lifecycle facade has supersededBy ${lifecycle.supersededBy} without a table entry`);
      }

      if (csvSuccessor) {
        const successorRow = csvByKey.get(normaliseSkuKey(csvSuccessor));
        if (!successorRow) {
          problems.push(`${row.sku}: lifecycle.csv successor ${csvSuccessor} has no row`);
        } else if (csvStatus(successorRow) !== "active") {
          problems.push(`${row.sku}: lifecycle.csv successor ${csvSuccessor} is ${csvStatus(successorRow)}`);
        }
        if (getWyreStormSkuBusinessStatus(csvSuccessor) !== "active") {
          problems.push(`${row.sku}: lifecycle.csv successor ${csvSuccessor} is not active at runtime`);
        }
        if (expectedStatus(row) === "active") {
          problems.push(`${row.sku}: active row declares lifecycle.csv successor ${csvSuccessor}`);
        }
        if (!tableEntry) {
          problems.push(`${row.sku}: lifecycle.csv successor ${csvSuccessor} is missing from WYRESTORM_SUPERSESSIONS`);
        } else if (normaliseSkuKey(tableEntry.successor) !== normaliseSkuKey(csvSuccessor)) {
          problems.push(
            `${row.sku}: table successor ${tableEntry.successor} differs from lifecycle.csv successor ${csvSuccessor}`,
          );
        }
      }
    }

    expect(problems).toEqual([]);
  });

  it("keeps manual decisions and admin overrides aligned with runtime lifecycle for every row", () => {
    const problems: string[] = [];

    for (const sku of manualKeep) {
      if (manualDoNotUse.has(sku)) {
        problems.push(`${sku}: manual decisions contain both keep and doNotUse`);
      }
    }

    for (const row of lifecycleRows) {
      const key = normaliseSkuKey(row.sku);
      const lifecycle = resolveProductLifecycle(row.sku);
      const expectedRecord = expectedAdminRecord(row.sku);
      const runtimeRecord = getAdminProductOverride(row.sku);
      const blocked = isBlockedRecord(expectedRecord);
      const status = expectedStatus(row);

      if (lifecycle.adminBlocked !== blocked) {
        problems.push(`${row.sku}: adminBlocked expected ${blocked}, runtime reports ${lifecycle.adminBlocked}`);
      }
      if (isSkuAdminBlocked(row.sku) !== blocked) {
        problems.push(`${row.sku}: isSkuAdminBlocked expected ${blocked}, runtime reports ${isSkuAdminBlocked(row.sku)}`);
      }
      if ((runtimeRecord?.sku ?? null) !== (expectedRecord?.sku ?? null)) {
        problems.push(
          `${row.sku}: admin override record expected ${expectedRecord?.sku ?? "none"}, runtime returned ${
            runtimeRecord?.sku ?? "none"
          }`,
        );
      }
      if (expectedRecord?.statusOverride === "do-not-use" && !lifecycle.adminBlocked) {
        problems.push(`${row.sku}: admin statusOverride is do-not-use but runtime is not blocked`);
      }
      if (expectedRecord?.statusOverride === "live" && lifecycle.adminBlocked) {
        problems.push(`${row.sku}: admin statusOverride is live but runtime is blocked`);
      }
      if (expectedRecord?.statusOverride === "live" && lifecycle.status !== "active") {
        problems.push(`${row.sku}: admin statusOverride is live but lifecycle status is ${lifecycle.status}`);
      }
      if (blocked && lifecycle.recommendable) {
        problems.push(`${row.sku}: admin-blocked SKU is still recommendable`);
      }

      if (manualDoNotUse.has(key)) {
        if (status === "active") {
          problems.push(`${row.sku}: manual doNotUse SKU is active in lifecycle.csv`);
        }
        if (lifecycle.recommendable) {
          problems.push(`${row.sku}: manual doNotUse SKU is recommendable at runtime`);
        }
      }
      if (manualKeep.has(key)) {
        if (blocked) {
          problems.push(`${row.sku}: manual keep SKU is blocked by an admin override`);
        }
        if (manualDoNotUse.has(key)) {
          problems.push(`${row.sku}: manual keep SKU is also marked doNotUse`);
        }
      }
    }

    for (const sku of manualDoNotUse) {
      const lifecycle = resolveProductLifecycle(sku);
      if (getWyreStormSkuBusinessStatus(sku) === "active" || lifecycle.recommendable) {
        problems.push(`${sku}: manual doNotUse SKU is active or recommendable at runtime`);
      }
    }

    for (const record of adminRecords) {
      const lifecycle = resolveProductLifecycle(record.sku);
      const blocked = isBlockedRecord(record);

      if (record.statusOverride === "live") {
        if (blocked) {
          problems.push(`${record.sku}: admin live override carries blocking flags`);
        }
        if (lifecycle.adminBlocked) {
          problems.push(`${record.sku}: admin live override resolves as blocked`);
        }
      } else if (lifecycle.adminBlocked !== blocked) {
        problems.push(`${record.sku}: admin override block state does not match runtime`);
      }
      if (record.statusOverride === "do-not-use" && !lifecycle.adminBlocked) {
        problems.push(`${record.sku}: admin do-not-use override is not blocked at runtime`);
      }
      if (blocked && lifecycle.recommendable) {
        problems.push(`${record.sku}: admin override blocks SKU but runtime still recommends it`);
      }
    }

    expect(problems).toEqual([]);
  });
});
