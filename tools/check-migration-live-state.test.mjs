import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runToolBare } from "./test-spawn-guard.mjs";
import {
  extractMigrationObjects,
  listServerMigrationFiles,
  migrationManifest,
  postgresArrayIncludes,
  queryRowsFromBody,
  uncoveredMigrationFiles,
  uncoveredMigrationObjects,
} from "./check-migration-live-state.mjs";

// Pins queryRowsFromBody to the ACTUAL response shapes of the Supabase
// Management API:
//   - /database/query/read-only (what the tool calls) returns the BARE SELECT
//     rows directly: [{ col: value, ... }, ...] or [] for an empty result.
//   - the sibling /database/query endpoint returns one ENVELOPE per
//     statement: [{ type: 'SELECT', rows: [...], ... }, ...].
// This regression test exists because 301ff764 shipped a parser that only
// understood the envelope shape and silently coerced every bare-rows response
// into [] - so a perfectly healthy schema read as 98 drifts. The tool could
// never catch it in CI because the token gate ran before the probe; a live run
// with a real token did.
describe("queryRowsFromBody", () => {
  it("passes bare row arrays through unchanged (read-only endpoint shape)", () => {
    const rows = [
      { tablename: "wingman_app_state" },
      { tablename: "wingman_users" },
    ];
    expect(queryRowsFromBody(rows)).toEqual(rows);
  });

  it("passes a single bare row object through", () => {
    const rows = [{ tablename: "wingman_sessions" }];
    expect(queryRowsFromBody(rows)).toEqual(rows);
  });

  it("returns [] for an empty result set (still an array)", () => {
    expect(queryRowsFromBody([])).toEqual([]);
  });

  it("flattens envelope-shaped responses (non-read-only endpoint shape)", () => {
    const body = [
      { type: "SELECT", rows: [{ count: 12 }] },
      { type: "SELECT", rows: [{ count: 0 }] },
    ];
    expect(queryRowsFromBody(body)).toEqual([{ count: 12 }, { count: 0 }]);
  });

  it("handles a single statement envelope", () => {
    const body = [{ type: "SELECT", rows: [{ x: 1 }] }];
    expect(queryRowsFromBody(body)).toEqual([{ x: 1 }]);
  });

  it("accepts a top-level object carrying rows", () => {
    const body = { rows: [{ x: 1 }], type: "SELECT" };
    expect(queryRowsFromBody(body)).toEqual([{ x: 1 }]);
  });

  it("throws on an unrecognized shape instead of silently returning []", () => {
    // An unrecognized shape must NEVER read as "no rows": the old parser's
    // silent [] made every expected object absent and reported total drift.
    expect(() => queryRowsFromBody({ message: "boom" })).toThrow(/Unexpected response shape/);
    expect(() => queryRowsFromBody("not json")).toThrow(/Unexpected response shape/);
    expect(() => queryRowsFromBody(null)).toThrow(/Unexpected response shape/);
  });

  it("distinguishes a bare scalar row from an envelope (column named type)", () => {
    // A SELECT that returns a column literally named `type` with a string
    // value and a column named `rows` would look envelope-ish only if `rows`
    // is an ARRAY; a scalar `rows` value must not be misclassified.
    const body = [{ type: "SELECT", rows: "not-an-array" }];
    expect(queryRowsFromBody(body)).toEqual(body);
  });
});

describe("migration manifest", () => {
  it("requires migration 014's constraints and migration 015's function", () => {
    const entriesFor = (migration) => migrationManifest
      .filter((entry) => entry.migration === migration)
      .map((entry) => `${entry.kind}:${entry.name}`)
      .sort();
    expect(entriesFor("014_project_stage_status_dictionary.sql")).toEqual([
      "constraint:wingman_projects_stage_check",
      "constraint:wingman_projects_status_check",
    ]);
    expect(entriesFor("015_per_project_guarded_commit.sql")).toEqual([
      "function:wingman_project_put",
    ]);
    const stageConstraint = migrationManifest.find(
      (entry) => entry.kind === "constraint" && entry.name === "wingman_projects_stage_check",
    );
    expect(stageConstraint).toMatchObject({ table: "wingman_projects", expected: "present" });
  });

  it("requires every object created by migration 016", () => {
    const entries = migrationManifest
      .filter((entry) => entry.migration === "016_rate_limit_buckets.sql")
      .map((entry) => `${entry.kind}:${entry.name}`)
      .sort();
    expect(entries).toEqual([
      "function:wingman_consume_rate_limit",
      "index:idx_wingman_rate_limit_window_start",
      "policy:service_role_all",
      "rls:wingman_rate_limit_buckets",
      "table:wingman_rate_limit_buckets",
    ]);
    const policy = migrationManifest.find(
      (entry) => entry.migration === "016_rate_limit_buckets.sql" && entry.kind === "policy",
    );
    expect(policy?.table).toBe("wingman_rate_limit_buckets");
    expect(policy?.expected).toBe("present");
  });
});

describe("migration manifest coverage", () => {
  it("leaves no current server migration or object without a manifest entry", () => {
    expect(uncoveredMigrationFiles()).toEqual([]);
    expect(uncoveredMigrationObjects()).toEqual([]);
  });

  it("flags a new server migration that has no manifest entry", () => {
    const files = [...listServerMigrationFiles(), "017_unmanifested_change.sql"];
    expect(uncoveredMigrationFiles(migrationManifest, files)).toEqual(["017_unmanifested_change.sql"]);
  });

  it("flags a new migration object missing from the manifest even when the file has an entry", () => {
    const objects = [
      { file: "017_new_objects.sql", kind: "table", name: "wingman_new_table" },
      { file: "017_new_objects.sql", kind: "index", name: "idx_wingman_new_table" },
    ];
    const entries = [
      ...migrationManifest,
      { kind: "table", name: "wingman_new_table", expected: "present", migration: "017_new_objects.sql" },
    ];
    expect(uncoveredMigrationObjects(entries, objects)).toEqual([
      expect.objectContaining({ file: "017_new_objects.sql", kind: "index", name: "idx_wingman_new_table" }),
    ]);
  });

  it("runs the manifest guard without live credentials", () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const result = runToolBare(
      process.execPath,
      ["tools/check-migration-live-state.mjs", "--check-manifest"],
      "migration-manifest-guard",
      {
        cwd: root,
        env: { ...process.env, SUPABASE_URL: "", SUPABASE_ACCESS_TOKEN: "" },
        encoding: "utf8",
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Manifest coverage OK/);
  });

  it("extracts created and dropped migration objects", () => {
    const objects = extractMigrationObjects(`
      create table if not exists public.wingman_new_table (id text primary key);
      create unique index if not exists idx_wingman_new_table on public.wingman_new_table(id);
      alter table public.wingman_new_table enable row level security;
      create policy service_role_all on public.wingman_new_table for all to service_role using (true) with check (true);
      alter table public.wingman_new_table add constraint wingman_new_table_check check (id <> '');
      create or replace function public.wingman_new_put(p_row jsonb) returns jsonb language sql as $$ select p_row $$;
      create extension if not exists pg_cron;
      select cron.schedule('new-cleanup-job', '0 * * * *', 'select 1');
      drop function if exists public.wingman_old_put(jsonb);
      drop policy if exists service_role_all on public.wingman_old_table;
      alter table public.wingman_old_table drop constraint wingman_old_table_check;
      do $$ begin alter table public.wingman_projects add constraint wingman_projects_extra_check check (true); end $$;
    `);
    expect(objects).toEqual(expect.arrayContaining([
      { kind: "table", name: "wingman_new_table" },
      { kind: "index", name: "idx_wingman_new_table" },
      { kind: "rls", name: "wingman_new_table", table: "wingman_new_table" },
      { kind: "policy", name: "service_role_all", table: "wingman_new_table" },
      { kind: "constraint", name: "wingman_new_table_check", table: "wingman_new_table" },
      { kind: "function", name: "wingman_new_put" },
      { kind: "extension", name: "pg_cron" },
      { kind: "cron", name: "new-cleanup-job" },
      { kind: "function", name: "wingman_old_put" },
      { kind: "policy", name: "service_role_all", table: "wingman_old_table" },
      { kind: "constraint", name: "wingman_old_table_check", table: "wingman_old_table" },
      { kind: "constraint", name: "wingman_projects_extra_check", table: "wingman_projects" },
    ]));
  });
});

describe("postgresArrayIncludes", () => {
  it("accepts the PostgreSQL text representation returned for pg_policies.roles", () => {
    expect(postgresArrayIncludes("{service_role}", "service_role")).toBe(true);
  });

  it("also accepts decoded arrays", () => {
    expect(postgresArrayIncludes(["authenticated", "service_role"], "service_role")).toBe(true);
  });

  it("rejects missing roles and unexpected values", () => {
    expect(postgresArrayIncludes("{authenticated}", "service_role")).toBe(false);
    expect(postgresArrayIncludes(null, "service_role")).toBe(false);
  });
});

it.each([
  ["server/migrations/015_per_project_guarded_commit.sql", "wingman_project_put(jsonb, bigint, jsonb)"],
  ["supabase/migrations/20260903_per_project_guarded_commit.sql", "wingman_project_put(jsonb, bigint, jsonb)"],
  ["server/migrations/016_rate_limit_buckets.sql", "wingman_consume_rate_limit(text, bigint, bigint)"],
  ["supabase/migrations/20261228_rate_limit_buckets.sql", "wingman_consume_rate_limit(text, bigint, bigint)"],
])("restricts the RPC in %s despite Supabase default grants", (file, signature) => {
  const sql = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  expect(sql).toContain("revoke execute on function public." + signature + " from public, anon, authenticated;");
  expect(sql).toContain("grant execute on function public." + signature + " to service_role;");
});
