import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ client: null }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => mock.client }));

afterEach(() => vi.unstubAllEnvs());

describe("Supabase project PUT storage", () => {
  it("scopes reads to the session and workspace and re-reads the project after a stale revision", async () => {
    const token = "synthetic-project-session";
    const project = { id: "project-1", name: "Boardroom", syncRevision: 3 };
    const tables = {
      wingman_sessions: [{
        id: "session-1", token_hash: createHash("sha256").update(token).digest("hex"),
        user_id: "user-1", workspace_id: "workspace-1", expires_at: "2099-01-01T00:00:00Z",
      }],
      wingman_users: [{ id: "user-1", name: "Sales rep", email: "rep@example.test" }],
      wingman_workspaces: [{ id: "workspace-1", name: "Team", slug: "team", owner_user_id: "user-1" }],
      wingman_workspace_members: [{ workspace_id: "workspace-1", user_id: "user-1", role: "owner" }],
      wingman_projects: [{ workspace_id: "workspace-1", id: project.id, payload: project }],
    };
    const reads = [];
    const rpc = vi.fn()
      .mockImplementationOnce(async () => {
        project.syncRevision = 4;
        return { data: { committed: false, stale: true, current_revision: 4 }, error: null };
      })
      .mockResolvedValueOnce({ data: { committed: true }, error: null });
    mock.client = {
      from: (table) => ({
        select: (_columns, options) => {
          const filters = {};
          const execute = () => {
            reads.push({ table, filters });
            const rows = tables[table].filter((row) => Object.entries(filters).every(([key, value]) => row[key] === value));
            return options?.head
              ? { count: rows.length, error: null }
              : { data: rows[0] ?? null, error: null };
          };
          const query = {
            eq(key, value) {
              filters[key] = value;
              return query;
            },
            maybeSingle: async () => execute(),
            then: (resolve) => Promise.resolve(execute()).then(resolve),
          };
          return query;
        },
      }),
      rpc,
    };
    vi.stubEnv("WINGMAN_STORAGE_MODE", "supabase-tables");
    vi.stubEnv("SUPABASE_URL", "https://project.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-test-key");
    vi.resetModules();
    const { handleWingmanProjectPut } = await import("./wingman-app-store.mjs");
    const respond = vi.fn();
    const res = {};
    await handleWingmanProjectPut(
      { headers: { authorization: `Bearer ${token}` } },
      res,
      new URL("http://localhost/api/wingman/projects/project-1"),
      project.id,
      { parseJsonBody: async () => ({ id: project.id, name: "Boardroom AV", baseRevision: 3 }), sendJson: respond },
    );

    expect(reads.every(({ filters }) => Object.keys(filters).length > 0)).toBe(true);
    expect(reads.filter(({ table }) => table === "wingman_projects")).toEqual([
      { table: "wingman_projects", filters: { workspace_id: "workspace-1", id: project.id } },
      { table: "wingman_projects", filters: { workspace_id: "workspace-1", id: project.id } },
    ]);
    expect(rpc.mock.calls.map(([name, args]) => [name, args.p_expected_revision]))
      .toEqual([["wingman_project_put", 3], ["wingman_project_put", 4]]);
    expect(respond).toHaveBeenCalledWith(res, 200, expect.objectContaining({
      ok: true, workspace: expect.objectContaining({ id: "workspace-1", memberCount: 1 }),
      project: expect.objectContaining({ id: project.id }),
    }));
  });
});
