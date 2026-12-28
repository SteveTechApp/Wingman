import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import net from "node:net";

// Real HTTP contract for the workspace template-route-review sync store:
// auth gates, input validation, revision conflict, delete and workspace scope.
// The server binds an ephemeral port so a stale or parallel server on a fixed
// port cannot be mistaken for this run's child.
let BASE = "";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wingman-template-review-sync-"));

let child = null;

async function reservePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

async function waitForHealth(timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // Server not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("test server did not become healthy in time");
}

async function request(pathname, { method = "GET", body, cookie } = {}) {
  const headers = { accept: "application/json" };
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON */ }
  const setCookies = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [res.headers.get("set-cookie")].filter(Boolean);
  return { status: res.status, json, setCookies };
}

async function signup(email) {
  const res = await request("/api/wingman/auth/signup", {
    method: "POST",
    body: { name: "Sync Tester", company: `Sync Co ${email}`, email, password: "sync-pass-123" },
  });
  expect(res.status).toBe(200);
  const session = res.setCookies.find((header) => header.startsWith("wingman_session="));
  expect(session, "signup should issue a wingman_session cookie").toBeTruthy();
  return session.split(";")[0];
}

async function inviteReadOnly(ownerCookie, suffix) {
  const invite = await request("/api/wingman/workspace/invitations", {
    method: "POST",
    cookie: ownerCookie,
    body: { email: `sync-readonly-${suffix}@example.com`, role: "customer" },
  });
  expect(invite.status).toBe(200);
  const token = new URL(invite.json?.invitation?.acceptUrl ?? "", BASE).searchParams.get("token");
  expect(token).toBeTruthy();
  const accept = await request("/api/wingman/invitations/accept", {
    method: "POST",
    body: { token, name: "Read Only", password: "readonly-pass-123" },
  });
  expect(accept.status).toBe(200);
  const session = accept.setCookies.find((header) => header.startsWith("wingman_session="));
  expect(session, "accept should issue the member session cookie").toBeTruthy();
  return session.split(";")[0];
}

const topology = (metres) => ({
  locations: [{ id: "room", name: "Room", type: "table" }],
  devices: [],
  connections: [{ id: "video", fromDeviceId: "laptop", toDeviceId: "display", lengthMetres: metres }],
});

beforeAll(async () => {
  const port = await reservePort();
  BASE = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ["server/competitor-lookup-server.mjs"], {
    cwd: projectRoot,
    env: {
      ...process.env,
      PORT: String(port),
      WINGMAN_UI_PORT: "3995",
      WINGMAN_DATA_DIR: dataDir,
      WINGMAN_STORAGE_MODE: "file",
      WINGMAN_CSRF_ENFORCE: "false",
      WINGMAN_SESSION_COOKIE_SECURE: "false",
    },
    stdio: "ignore",
    windowsHide: true,
  });
  await waitForHealth();
}, 30_000);

afterAll(() => {
  if (child) {
    child.kill("SIGTERM");
    child = null;
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("template route review sync routes", () => {
  it("requires an editor session and a valid payload", async () => {
    for (const [method, pathname] of [
      ["GET", "/api/wingman/template-route-review/sync?templateId=t1"],
      ["POST", "/api/wingman/template-route-review/sync"],
      ["DELETE", "/api/wingman/template-route-review/sync?templateId=t1"],
    ]) {
      const unauth = await request(pathname, { method, body: method === "POST" ? { templateId: "t1", topology: topology(2) } : undefined });
      expect([unauth.status, unauth.json?.ok]).toEqual([401, false]);
    }

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const owner = await signup(`sync-owner-${suffix}@example.com`);
    const readonly = await inviteReadOnly(owner, suffix);

    const forbidden = await request("/api/wingman/template-route-review/sync?templateId=t1", { cookie: readonly });
    expect([forbidden.status, forbidden.json?.ok]).toEqual([403, false]);

    const missingId = await request("/api/wingman/template-route-review/sync", {
      method: "POST", cookie: owner, body: { topology: topology(2) },
    });
    expect([missingId.status, missingId.json?.ok]).toEqual([400, false]);
    const missingTopology = await request("/api/wingman/template-route-review/sync", {
      method: "POST", cookie: owner, body: { templateId: "t1" },
    });
    expect([missingTopology.status, missingTopology.json?.ok]).toEqual([400, false]);
    const missingQuery = await request("/api/wingman/template-route-review/sync", { cookie: owner });
    expect([missingQuery.status, missingQuery.json?.ok]).toEqual([400, false]);
  });

  it("stores, replays, conflicts, deletes and isolates workspace records", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const owner = await signup(`sync-owner-a-${suffix}@example.com`);
    const other = await signup(`sync-owner-b-${suffix}@example.com`);
    const pathname = "/api/wingman/template-route-review/sync?templateId=corporate-huddle-apollo";

    const first = await request("/api/wingman/template-route-review/sync", {
      method: "POST", cookie: owner, body: { templateId: "corporate-huddle-apollo", topology: topology(2) },
    });
    expect(first.status).toBe(200);
    expect(first.json).toMatchObject({ ok: true, outcome: "synced", idempotent: false });
    const firstTimestamp = first.json.serverTimestamp;

    const replay = await request("/api/wingman/template-route-review/sync", {
      method: "POST", cookie: owner, body: { templateId: "corporate-huddle-apollo", topology: topology(2) },
    });
    expect(replay.json).toMatchObject({ ok: true, outcome: "synced", idempotent: true, serverTimestamp: firstTimestamp });

    const fetched = await request(pathname, { cookie: owner });
    expect(fetched.status).toBe(200);
    expect(fetched.json).toMatchObject({ ok: true, serverTimestamp: firstTimestamp, topology: { connections: [{ lengthMetres: 2 }] } });

    const stale = await request("/api/wingman/template-route-review/sync", {
      method: "POST", cookie: owner,
      body: { templateId: "corporate-huddle-apollo", topology: topology(9), baseServerTimestamp: "stale" },
    });
    expect(stale.status).toBe(409);
    expect(stale.json).toMatchObject({
      ok: false, outcome: "conflict", serverTimestamp: firstTimestamp,
      topology: { connections: [{ lengthMetres: 2 }] },
    });

    const updated = await request("/api/wingman/template-route-review/sync", {
      method: "POST", cookie: owner,
      body: { templateId: "corporate-huddle-apollo", topology: topology(9), baseServerTimestamp: firstTimestamp },
    });
    expect(updated.status).toBe(200);
    expect(updated.json.serverTimestamp).not.toBe(firstTimestamp);
    expect((await request(pathname, { cookie: owner })).json.topology.connections[0].lengthMetres).toBe(9);

    const isolated = await request(pathname, { cookie: other });
    expect(isolated.status).toBe(200);
    expect(isolated.json).toEqual({ ok: true });

    expect((await request(pathname, { method: "DELETE", cookie: owner })).status).toBe(409);
    const deleted = await request(pathname + "&baseServerTimestamp=" + updated.json.serverTimestamp, { method: "DELETE", cookie: owner });
    expect(deleted.json).toEqual({ ok: true, deleted: true });
    expect((await request(pathname, { cookie: owner })).json).toEqual({ ok: true });
    expect((await request(pathname, { method: "DELETE", cookie: owner })).json).toEqual({ ok: true, deleted: false });
  });
});
