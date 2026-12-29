import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";

// wingman-app-store.mjs dynamically imports this only when Supabase-backed
// storage is actually used; these tests exercise file-mode and fail-closed-
// without-credentials paths, so a mock avoids depending on server/'s
// separately-installed node_modules being present.
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));

const files = new Map();

function makeEnoent() {
  const error = new Error("ENOENT: no such file or directory");
  error.code = "ENOENT";
  return error;
}

vi.mock("node:fs/promises", () => ({
  default: {
    readFile: vi.fn(async (filePath) => {
      const key = String(filePath);
      if (!files.has(key)) throw makeEnoent();
      return files.get(key);
    }),
    writeFile: vi.fn(async (filePath, content) => {
      files.set(String(filePath), String(content));
    }),
    rename: vi.fn(async (from, to) => {
      const key = String(from);
      if (!files.has(key)) throw makeEnoent();
      files.set(String(to), files.get(key));
      files.delete(key);
    }),
    rm: vi.fn(async () => undefined),
    mkdir: vi.fn(async () => undefined),
  },
}));

function makeRes() {
  const headers = {};
  return {
    statusCode: null,
    body: null,
    headers,
    setHeader(name, value) {
      headers[String(name).toLowerCase()] = value;
    },
  };
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.body = payload;
}

async function parseJsonBody(req) {
  return req._body ?? {};
}

function makeReq(body, { ip = "127.0.0.1", headers = {} } = {}) {
  return {
    _body: body,
    headers,
    socket: { remoteAddress: ip },
  };
}

function extractCookie(res, name) {
  const raw = res.headers["set-cookie"];
  const headers = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const header of headers) {
    if (!header.startsWith(`${name}=`)) continue;
    return decodeURIComponent(header.split(";")[0].slice(name.length + 1));
  }
  return "";
}

function extractSessionToken(res) {
  return extractCookie(res, "wingman_session");
}

const SESSION_URL = new URL("http://localhost/api/wingman/workspace");

async function signUp(store, overrides = {}) {
  const res = makeRes();
  await store.handleWingmanAuthSignupPost(
    makeReq({
      name: "Ada",
      company: "Acme AV",
      email: "ada@example.com",
      password: "correct horse battery staple",
      ...overrides,
    }),
    res,
    { sendJson, parseJsonBody },
  );
  return res;
}

describe("wingman-app-store: auth", () => {
  beforeEach(() => {
    files.clear();
    vi.resetModules();
  });

  it("signs up a new user, creates a workspace, and issues a working session token", async () => {
    const store = await import("./wingman-app-store.mjs");
    const res = await signUp(store);

    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.session.workspaceRole).toBe("owner");
    expect(res.body.session.permissions.canManageWorkspace).toBe(true);

    const token = extractSessionToken(res);
    expect(token).toBeTruthy();

    const auth = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { authorization: `Bearer ${token}` } }),
      SESSION_URL,
    );
    expect(auth.ok).toBe(true);
    expect(auth.user.email).toBe("ada@example.com");
    expect(auth.permissions.canManageWorkspace).toBe(true);
  });

  it("rejects a request with no session token", async () => {
    const store = await import("./wingman-app-store.mjs");
    const auth = await store.getWingmanRequestAuth(makeReq(undefined, {}), SESSION_URL);
    expect(auth.ok).toBe(false);
  });

  it("persists validated journey metadata from analytics batches", async () => {
    const store = await import("./wingman-app-store.mjs");
    const signup = await signUp(store);
    const token = extractSessionToken(signup);
    const res = makeRes();
    await store.handleWingmanTelemetryPost(
      makeReq({ kind: "analytics_batch", events: [{ kind: "journey", feature: "design_project_started", timestamp: "2026-09-14T12:00:00.000Z", metadata: { projectId: "p-1", graphHash: "dpg1-12345678", stage: "evidence", outcome: "blocked", blockerCount: 2 } }] }, { headers: { authorization: `Bearer ${token}` } }),
      res,
      new URL("http://localhost/api/wingman/telemetry"),
      { sendJson, parseJsonBody },
    );
    expect(res.body).toEqual({ ok: true, accepted: 1 });
    const dbKey = [...files.keys()].find((key) => String(key).endsWith("wingman-app-db.json"));
    const persisted = JSON.parse(files.get(dbKey));
    expect(persisted.telemetryEvents[0]).toMatchObject({ kind: "journey", message: "design_project_started", feature: "design_project_started", metadata: { projectId: "p-1", graphHash: "dpg1-12345678" } });
  });

  it("bounds operational journey metadata and discards customer narrative", async () => {
    const store = await import("./wingman-app-store.mjs");
    const signup = await signUp(store);
    const token = extractSessionToken(signup);
    const res = makeRes();
    await store.handleWingmanTelemetryPost(
      makeReq({ kind: "analytics_batch", events: [{ kind: "journey", feature: "journey_failed", timestamp: "2026-09-14T12:00:00.000Z", metadata: { journeyId: "design-project", stage: "publication", reason: "validation", customerNarrative: "Private customer detail" } }] }, { headers: { authorization: `Bearer ${token}` } }),
      res,
      new URL("http://localhost/api/wingman/telemetry"),
      { sendJson, parseJsonBody },
    );
    expect(res.body).toEqual({ ok: true, accepted: 1 });
    const dbKey = [...files.keys()].find((key) => String(key).endsWith("wingman-app-db.json"));
    const persisted = JSON.parse(files.get(dbKey));
    expect(persisted.telemetryEvents[0].metadata).toEqual({ journeyId: "design-project", stage: "publication", reason: "validation" });
    expect(JSON.stringify(persisted.telemetryEvents[0])).not.toContain("Private customer detail");
  });

  it("serializes concurrent read-modify-write cycles so no signup is lost", async () => {
    const store = await import("./wingman-app-store.mjs");
    // Two signups racing through the same read-modify-write cycle. Without the
    // store lock the second read can see the first's pre-write state and the
    // second write then overwrites it, silently dropping a user. The lock
    // serializes the cycles so both users must survive.
    const [first, second] = await Promise.all([
      signUp(store, { name: "Racer One", email: "racer1@example.com" }),
      signUp(store, { name: "Racer Two", email: "racer2@example.com" }),
    ]);

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);

    const health = makeRes();
    await store.handleWingmanHealthGet(undefined, health, { sendJson });
    expect(health.body.users).toBe(2);
    expect(health.body.workspaces).toBe(2);
  });

  it("auth gate and session check are pure reads: no snapshot write on read-only requests", async () => {
    const store = await import("./wingman-app-store.mjs");
    const signupRes = await signUp(store);

    // Locate the persisted db file the mocked fs captured during signup.
    const dbKeys = [...files.keys()].filter((key) => String(key).endsWith("wingman-app-db.json"));
    expect(dbKeys.length).toBeGreaterThan(0);
    const dbKey = dbKeys[0];
    const persistedBefore = files.get(dbKey);

    const token = extractSessionToken(signupRes);
    const auth = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { authorization: `Bearer ${token}` } }),
      SESSION_URL,
    );
    expect(auth.ok).toBe(true);

    const sessionRes = makeRes();
    await store.handleWingmanAuthSessionGet(
      makeReq(undefined, { headers: { authorization: `Bearer ${token}` } }),
      sessionRes,
      SESSION_URL,
      { sendJson },
    );
    expect(sessionRes.statusCode).toBe(200);

    // Neither the gate nor the session GET may rewrite the database snapshot:
    // the last-seen touch rides real writes only.
    expect(files.get(dbKey)).toBe(persistedBefore);
  });

  it("rejects a session token that does not match any session", async () => {
    const store = await import("./wingman-app-store.mjs");
    const auth = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { authorization: "Bearer not-a-real-token" } }),
      SESSION_URL,
    );
    expect(auth.ok).toBe(false);
  });

  it("rejects login with the wrong password", async () => {
    const store = await import("./wingman-app-store.mjs");
    await signUp(store);

    const loginRes = makeRes();
    await store.handleWingmanAuthLoginPost(
      makeReq({ email: "ada@example.com", password: "wrong password" }, { ip: "10.0.0.2" }),
      loginRes,
      { sendJson, parseJsonBody },
    );

    expect(loginRes.statusCode).toBe(401);
    expect(loginRes.body.ok).toBe(false);
  });

  it("logs in with the correct password and returns a session usable for auth", async () => {
    const store = await import("./wingman-app-store.mjs");
    await signUp(store);

    const loginRes = makeRes();
    await store.handleWingmanAuthLoginPost(
      makeReq({ email: "ada@example.com", password: "correct horse battery staple" }, { ip: "10.0.0.3" }),
      loginRes,
      { sendJson, parseJsonBody },
    );

    expect(loginRes.statusCode).toBe(200);
    const token = extractSessionToken(loginRes);
    expect(token).toBeTruthy();

    const auth = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { "x-wingman-session": token } }),
      SESSION_URL,
    );
    expect(auth.ok).toBe(true);
  });

  it("revokes the presented session and rotates the CSRF cookie on login and signup", async () => {
    const store = await import("./wingman-app-store.mjs");
    const signup = await signUp(store);
    const signupToken = extractSessionToken(signup);
    const signupCsrf = extractCookie(signup, "wingman_csrf");
    expect(signupToken).toBeTruthy();
    expect(signupCsrf).toMatch(/^[a-f0-9]{64}$/);

    const login = makeRes();
    await store.handleWingmanAuthLoginPost(
      makeReq(
        { email: "ada@example.com", password: "correct horse battery staple" },
        {
          ip: "10.0.0.4",
          headers: { cookie: `wingman_session=${signupToken}; wingman_csrf=${signupCsrf}` },
        },
      ),
      login,
      { sendJson, parseJsonBody },
    );
    expect(login.statusCode).toBe(200);
    const loginToken = extractSessionToken(login);
    const loginCsrf = extractCookie(login, "wingman_csrf");
    expect(loginToken).toBeTruthy();
    expect(loginToken).not.toBe(signupToken);
    expect(loginCsrf).toMatch(/^[a-f0-9]{64}$/);
    expect(loginCsrf).not.toBe(signupCsrf);

    const revokedSignup = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { authorization: `Bearer ${signupToken}` } }),
      SESSION_URL,
    );
    expect(revokedSignup.ok).toBe(false);
    const activeLogin = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { authorization: `Bearer ${loginToken}` } }),
      SESSION_URL,
    );
    expect(activeLogin.ok).toBe(true);

    const otherSignup = makeRes();
    await store.handleWingmanAuthSignupPost(
      makeReq(
        {
          name: "Ben",
          company: "Beta AV",
          email: "ben@example.com",
          password: "correct horse battery staple",
        },
        {
          ip: "10.0.0.5",
          headers: { cookie: `wingman_session=${loginToken}; wingman_csrf=${loginCsrf}` },
        },
      ),
      otherSignup,
      { sendJson, parseJsonBody },
    );
    expect(otherSignup.statusCode).toBe(200);
    const otherToken = extractSessionToken(otherSignup);
    const otherCsrf = extractCookie(otherSignup, "wingman_csrf");
    expect(otherToken).toBeTruthy();
    expect(otherToken).not.toBe(loginToken);
    expect(otherCsrf).toMatch(/^[a-f0-9]{64}$/);
    expect(otherCsrf).not.toBe(loginCsrf);

    const revokedLogin = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { authorization: `Bearer ${loginToken}` } }),
      SESSION_URL,
    );
    expect(revokedLogin.ok).toBe(false);
    const activeOther = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { authorization: `Bearer ${otherToken}` } }),
      SESSION_URL,
    );
    expect(activeOther.ok).toBe(true);
  });

  it("clears the session and CSRF cookies on logout and revokes the session", async () => {
    const store = await import("./wingman-app-store.mjs");
    const signup = await signUp(store);
    const token = extractSessionToken(signup);
    const csrf = extractCookie(signup, "wingman_csrf");

    const res = makeRes();
    await store.handleWingmanAuthLogoutPost(
      makeReq(undefined, {
        headers: { cookie: `wingman_session=${token}; wingman_csrf=${csrf}` },
      }),
      res,
      new URL("http://localhost/api/wingman/auth/logout"),
      { sendJson },
    );

    expect(res.statusCode).toBe(200);
    const raw = res.headers["set-cookie"];
    const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
    expect(cookies.some((header) => header.startsWith("wingman_session=") && header.includes("Max-Age=0"))).toBe(true);
    expect(cookies.some((header) => header.startsWith("wingman_csrf=") && header.includes("Max-Age=0"))).toBe(true);

    const auth = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { authorization: `Bearer ${token}` } }),
      SESSION_URL,
    );
    expect(auth.ok).toBe(false);
  });

  it("rotates session and CSRF cookies on development sign-in and revokes the presented session", async () => {
    const store = await import("./wingman-app-store.mjs");
    const first = makeRes();
    await store.handleWingmanAuthDevSessionPost(
      makeReq(undefined, { ip: "127.0.0.1" }),
      first,
      { sendJson },
    );
    expect(first.statusCode).toBe(200);
    const firstToken = extractSessionToken(first);
    const firstCsrf = extractCookie(first, "wingman_csrf");
    expect(firstToken).toBeTruthy();
    expect(firstCsrf).toMatch(/^[a-f0-9]{64}$/);

    const second = makeRes();
    await store.handleWingmanAuthDevSessionPost(
      makeReq(undefined, {
        ip: "127.0.0.1",
        headers: { cookie: `wingman_session=${firstToken}; wingman_csrf=${firstCsrf}` },
      }),
      second,
      { sendJson },
    );
    expect(second.statusCode).toBe(200);
    expect(extractSessionToken(second)).toBeTruthy();
    expect(extractSessionToken(second)).not.toBe(firstToken);
    expect(extractCookie(second, "wingman_csrf")).toMatch(/^[a-f0-9]{64}$/);
    expect(extractCookie(second, "wingman_csrf")).not.toBe(firstCsrf);

    const revoked = await store.getWingmanRequestAuth(
      makeReq(undefined, { headers: { authorization: `Bearer ${firstToken}` } }),
      SESSION_URL,
    );
    expect(revoked.ok).toBe(false);
  });

  it("sanitizes signed-out runtime telemetry and normalizes the route without writing the workspace store", async () => {
    const store = await import("./wingman-app-store.mjs");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const res = makeRes();
      await store.handleWingmanTelemetryPost(
        makeReq({
          kind: "error",
          message: `Failed for ada@example.com at https://example.test/customer?token=message-secret with password=hunter2 ${"x".repeat(500)}`,
          stack: `Error: ada@example.com\n    at run (https://example.test/app.js?token=stack-secret:1:2) password=stack-pass ${"s".repeat(2500)}`,
          source: "https://example.test/app.js?token=source-secret#frag",
          route: "/wingman/projects/customer-room?project=project-secret#frag",
          line: 12,
          column: 4,
          projectId: "project-secret",
          customer: "Private customer detail",
          metadata: { customerNarrative: "Private customer detail" },
        }, { ip: "192.0.2.40" }),
        res,
        new URL("http://localhost/api/wingman/telemetry"),
        { sendJson, parseJsonBody },
      );
      expect(res.statusCode).toBe(202);
      expect(res.body).toEqual({ ok: true, accepted: 1, anonymous: true });
      expect(files.size).toBe(0);
      const [event] = store.getAnonymousTelemetryBufferForTests();
      expect(event).toMatchObject({
        kind: "error",
        route: "/wingman/projects/:id",
        source: "/app.js",
        line: 12,
        column: 4,
        anonymous: true,
      });
      expect(event.message.length).toBeLessThanOrEqual(300);
      expect(event.message.endsWith("...")).toBe(true);
      expect(event.message).toContain("[email]");
      expect(event.message).not.toContain("ada@example.com");
      expect(event.message).not.toContain("message-secret");
      expect(event.message).not.toContain("hunter2");
      expect(event.stack.length).toBeLessThanOrEqual(2000);
      expect(event.stack).toContain("/app.js");
      expect(event.stack).not.toContain("stack-secret");
      expect(event.stack).not.toContain("stack-pass");
      expect(event.stack).not.toContain("ada@example.com");
      expect(event).not.toHaveProperty("projectId");
      expect(event).not.toHaveProperty("metadata");
      expect(event).not.toHaveProperty("customer");
      expect(JSON.stringify(event)).not.toContain("Private customer detail");
      expect(JSON.stringify(event)).not.toContain("project-secret");
      expect(JSON.stringify(event)).not.toContain("customer-room");
    } finally {
      warn.mockRestore();
    }
  });

  it("strips URL details and secrets and removes direction-control characters", async () => {
    const store = await import("./wingman-app-store.mjs");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const res = makeRes();
      await store.handleWingmanTelemetryPost(
        makeReq({
          kind: "error",
          message: 'GET /api/wingman/projects/customer-room?customer=Private%20Customer#customer-fragment failed \u202Eevil Authorization: Basic dXNlcjpwYXNz {"password":"json-secret"} C:/Users/Alice/app.js',
          stack: "at run (https://user:pass@internal.example.test/src/app.js?session=stack-session:1:2#frag) at //cdn.example.test/lib.js?token=cdn-secret",
          route: "/wingman/projects/customer-room",
        }, { ip: "192.0.2.48" }),
        res,
        new URL("http://localhost/api/wingman/telemetry"),
        { sendJson, parseJsonBody },
      );
      expect(res.statusCode).toBe(202);
      const [event] = store.getAnonymousTelemetryBufferForTests();
      expect(event.message).toContain("/api/wingman/projects/:id failed");
      expect(event.stack).toContain("/src/app.js");
      expect(event.stack).toContain("/lib.js");
      for (const forbidden of [
        "Private%20Customer", "customer=", "customer-fragment", "\u202E", "dXNlcjpwYXNz",
        "json-secret", "Alice", "user:pass", "internal.example.test", "stack-session", "cdn.example.test", "cdn-secret", "customer-room",
      ]) {
        expect(JSON.stringify(event)).not.toContain(forbidden);
      }
      expect(event.message).not.toContain("{\"password\"");
    } finally {
      store.resetAnonymousTelemetryForTests();
      warn.mockRestore();
    }
  });

  it("bounds numeric fields and masks unlisted or non-wingman routes", async () => {
    const store = await import("./wingman-app-store.mjs");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const post = async (body) => {
      store.resetAnonymousTelemetryForTests();
      const res = makeRes();
      await store.handleWingmanTelemetryPost(
        makeReq(body, { ip: "192.0.2.45" }),
        res,
        new URL("http://localhost/api/wingman/telemetry"),
        { sendJson, parseJsonBody },
      );
      expect(res.statusCode).toBe(202);
      return store.getAnonymousTelemetryBufferForTests()[0];
    };
    try {
      const first = await post({ kind: "error", message: { secret: "x" }, line: 999999999, column: "12", route: "/wingman/secret-customer" });
      expect(first.message).toBe("Runtime event");
      expect(first.line).toBeUndefined();
      expect(first.column).toBeUndefined();
      expect(first.route).toBe("/wingman/other");

      const second = await post({ kind: "error", message: "ok", line: 7.9, column: 3, route: "https://evil.test/secret" });
      expect(second.line).toBe(7);
      expect(second.column).toBe(3);
      expect(second.route).toBeUndefined();

      const third = await post({ kind: "info", message: "ok", route: "/wingman/templates/new" });
      expect(third.route).toBe("/wingman/templates/new");

      const root = await post({ kind: "info", message: "ok", route: "/wingman?token=secret" });
      expect(root.route).toBe("/wingman");
    } finally {
      warn.mockRestore();
    }
  });

  it("rejects oversized signed-out telemetry bodies with 413 and forwards the 16 KiB cap", async () => {
    const store = await import("./wingman-app-store.mjs");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const parseWithCap = vi.fn(async (_req, maxBytes) => {
        expect(maxBytes).toBe(16 * 1024);
        const error = new Error("Request body too large.");
        error.statusCode = 413;
        throw error;
      });
      const res = makeRes();
      await store.handleWingmanTelemetryPost(
        makeReq({}, { ip: "192.0.2.46" }),
        res,
        new URL("http://localhost/api/wingman/telemetry"),
        { sendJson, parseJsonBody: parseWithCap },
      );
      expect(parseWithCap).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBe(413);
      expect(res.body.ok).toBe(false);
      expect(store.getAnonymousTelemetryBufferForTests()).toHaveLength(0);
    } finally {
      warn.mockRestore();
    }
  });

  it("logs only sanitized, bounded fields for signed-out telemetry", async () => {
    const store = await import("./wingman-app-store.mjs");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const longPath = `${"a/".repeat(120)}app.js`;
      await store.handleWingmanTelemetryPost(
        makeReq({
          kind: "error",
          message: `Boom ada@example.com\npassword=log-secret ${"m".repeat(500)}`,
          stack: "Error: Private customer detail",
          source: `https://example.test/${longPath}?token=source-secret`,
          route: "/wingman/templates/customer-boardroom?customer=Private%20Customer",
        }, { ip: "192.0.2.47" }),
        makeRes(),
        new URL("http://localhost/api/wingman/telemetry"),
        { sendJson, parseJsonBody },
      );
      expect(warn).toHaveBeenCalledTimes(1);
      const rawLine = String(warn.mock.calls[0][0]);
      expect(rawLine).not.toContain("\n");
      const line = JSON.parse(rawLine);
      expect(line).toMatchObject({ level: "warn", event: "client.runtime.error", anonymous: true });
      expect(line.route).toBe("/wingman/templates/:id");
      expect(line.message.length).toBeLessThanOrEqual(200);
      expect(line.message).toContain("[email]");
      expect(line.message).not.toContain("ada@example.com");
      expect(line.message).not.toContain("log-secret");
      expect(line.source.length).toBeLessThanOrEqual(160);
      expect(line.source).not.toContain("source-secret");
      expect(rawLine).not.toContain("Private customer detail");
      expect(rawLine).not.toContain("customer-boardroom");
      expect(line).not.toHaveProperty("stack");
      expect(line).not.toHaveProperty("id");
    } finally {
      warn.mockRestore();
    }
  });

  it("rejects signed-out telemetry batches and unknown kinds", async () => {
    const store = await import("./wingman-app-store.mjs");
    for (const body of [
      { kind: "analytics_batch", events: [{ kind: "error", message: "boom" }] },
      { kind: "journey", message: "anything" },
      { message: "missing kind" },
    ]) {
      const res = makeRes();
      await store.handleWingmanTelemetryPost(
        makeReq(body, { ip: "192.0.2.41" }),
        res,
        new URL("http://localhost/api/wingman/telemetry"),
        { sendJson, parseJsonBody },
      );
      expect(res.statusCode).toBe(400);
      expect(res.body.ok).toBe(false);
    }
    expect(store.getAnonymousTelemetryBufferForTests()).toEqual([]);
  });

  it("rate limits signed-out runtime telemetry per client address", async () => {
    const previousMax = process.env.WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS;
    process.env.WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS = "2";
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const store = await import("./wingman-app-store.mjs");
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const res = makeRes();
        await store.handleWingmanTelemetryPost(
          makeReq({ kind: "error", message: `Boom ${attempt}` }, { ip: "192.0.2.42" }),
          res,
          new URL("http://localhost/api/wingman/telemetry"),
          { sendJson, parseJsonBody },
        );
        expect(res.statusCode).toBe(202);
      }
      const limited = makeRes();
      const parseBlocked = vi.fn(async () => ({}));
      await store.handleWingmanTelemetryPost(
        makeReq({ kind: "error", message: "Third" }, { ip: "192.0.2.42" }),
        limited,
        new URL("http://localhost/api/wingman/telemetry"),
        { sendJson, parseJsonBody: parseBlocked },
      );
      expect(limited.statusCode).toBe(429);
      expect(Number(limited.headers["retry-after"])).toBeGreaterThanOrEqual(1);
      expect(parseBlocked).not.toHaveBeenCalled();
      expect(store.getAnonymousTelemetryBufferForTests()).toHaveLength(2);
      const rateLimitLog = warn.mock.calls
        .map(([line]) => JSON.parse(String(line)))
        .find((entry) => entry.event === "client.runtime.rate_limited");
      expect(rateLimitLog).toMatchObject({ level: "warn" });
      expect(rateLimitLog.retryAfterSeconds).toBeGreaterThanOrEqual(1);
      expect(JSON.stringify(rateLimitLog)).not.toContain("192.0.2.42");
    } finally {
      warn.mockRestore();
      if (previousMax === undefined) delete process.env.WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS;
      else process.env.WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS = previousMax;
    }
  });

  it("bounds the signed-out telemetry ring buffer", async () => {
    const previousMax = process.env.WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS;
    process.env.WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS = "200";
    vi.resetModules();
    const info = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const store = await import("./wingman-app-store.mjs");
      for (let index = 0; index < 105; index += 1) {
        const res = makeRes();
        await store.handleWingmanTelemetryPost(
          makeReq({ kind: "info", message: `Event ${index}` }, { ip: "192.0.2.44" }),
          res,
          new URL("http://localhost/api/wingman/telemetry"),
          { sendJson, parseJsonBody },
        );
        expect(res.statusCode).toBe(202);
      }
      const buffer = store.getAnonymousTelemetryBufferForTests();
      expect(buffer).toHaveLength(100);
      expect(buffer[0].message).toBe("Event 104");
      expect(buffer[99].message).toBe("Event 5");
    } finally {
      info.mockRestore();
      if (previousMax === undefined) delete process.env.WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS;
      else process.env.WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS = previousMax;
    }
  });

  it("keeps signed-out telemetry out of workspace telemetry reads", async () => {
    const store = await import("./wingman-app-store.mjs");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await store.handleWingmanTelemetryPost(
        makeReq({ kind: "error", message: "Signed out crash" }, { ip: "192.0.2.43" }),
        makeRes(),
        new URL("http://localhost/api/wingman/telemetry"),
        { sendJson, parseJsonBody },
      );
      const signup = await signUp(store);
      const token = extractSessionToken(signup);
      const res = makeRes();
      await store.handleWingmanTelemetryGet(
        makeReq(undefined, { headers: { authorization: `Bearer ${token}` } }),
        res,
        new URL("http://localhost/api/wingman/telemetry"),
        { sendJson },
      );
      expect(res.statusCode).toBe(200);
      expect(res.body.events).toEqual([]);
      expect(store.getAnonymousTelemetryBufferForTests()).toHaveLength(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("rate limits repeated login attempts from the same address", async () => {
    const store = await import("./wingman-app-store.mjs");
    const ip = "10.0.0.9";
    let lastRes;
    for (let attempt = 0; attempt < 9; attempt += 1) {
      lastRes = makeRes();
      await store.handleWingmanAuthLoginPost(
        makeReq({ email: "nobody@example.com", password: "whatever-1234" }, { ip }),
        lastRes,
        { sendJson, parseJsonBody },
      );
    }

    expect(lastRes.statusCode).toBe(429);
  });

  it("does not rate limit attempts from a different address", async () => {
    const store = await import("./wingman-app-store.mjs");
    for (let attempt = 0; attempt < 9; attempt += 1) {
      await store.handleWingmanAuthLoginPost(
        makeReq({ email: "nobody@example.com", password: "whatever-1234" }, { ip: "10.0.0.10" }),
        makeRes(),
        { sendJson, parseJsonBody },
      );
    }

    const otherRes = makeRes();
    await store.handleWingmanAuthLoginPost(
      makeReq({ email: "nobody@example.com", password: "whatever-1234" }, { ip: "10.0.0.11" }),
      otherRes,        { sendJson, parseJsonBody },
    );

    expect(otherRes.statusCode).toBe(401);
  });
});

describe("wingman-app-store: project write safety", () => {
  beforeEach(() => {
    files.clear();
    vi.resetModules();
  });

  async function signedIn(store, overrides = {}) {
    const res = await signUp(store, overrides);
    return { res, token: extractSessionToken(res) };
  }

  async function putProject(store, token, projectId, body) {
    const res = makeRes();
    await store.handleWingmanProjectPut(
      makeReq(body, { headers: { authorization: `Bearer ${token}` } }),
      res,
      new URL(`http://localhost/api/wingman/projects/${projectId}`),
      projectId,
      { sendJson, parseJsonBody },
    );
    return res;
  }

  it("preserves unseen projects and rejects stale explicit deletions", async () => {
    const store = await import("./wingman-app-store.mjs");
    const { token } = await signedIn(store);
    const headers = { authorization: `Bearer ${token}` };
    const sync = async (removals) => {
      const res = makeRes();
      await store.handleWingmanProjectsSyncPost(makeReq({ projects: [], removals }, { headers }), res,
        new URL("http://localhost/api/wingman/projects/sync"), { sendJson, parseJsonBody });
      return res;
    };
    await putProject(store, token, "old", { id: "old", name: "Old", baseRevision: 0 });
    await putProject(store, token, "new", { id: "new", name: "New", baseRevision: 0 });
    expect((await sync(undefined)).body.projects).toHaveLength(2);
    expect((await sync([{ id: "old", baseRevision: 0 }])).statusCode).toBe(409);
    expect((await sync([{ id: "old", baseRevision: 1 }])).body.projects.map(p => p.id)).toEqual(["new"]);
  });

  it("rejects a malformed sync body without deleting saved projects", async () => {
    const store = await import("./wingman-app-store.mjs");
    const { token } = await signedIn(store);
    const syncUrl = new URL("http://localhost/api/wingman/projects/sync");
    const headers = { authorization: `Bearer ${token}` };

    const created = makeRes();
    await store.handleWingmanProjectsSyncPost(
      makeReq({
        activeProjectId: "p1",
        projects: [{ id: "p1", name: "Room A", updatedAt: "2026-01-01T00:00:00.000Z" }],
      }, { headers }),
      created,
      syncUrl,
      { sendJson, parseJsonBody },
    );
    expect(created.statusCode).toBe(200);

    for (const body of [{}, { projects: null }, { projects: "bad" }, { projects: [null] }, { projects: [{}] }]) {
      const rejected = makeRes();
      await store.handleWingmanProjectsSyncPost(
        makeReq(body, { headers }),
        rejected,
        syncUrl,
        { sendJson, parseJsonBody },
      );
      expect(rejected.statusCode).toBe(400);
    }

    const read = makeRes();
    await store.handleWingmanProjectsGet(
      makeReq(undefined, { headers }),
      read,
      new URL("http://localhost/api/wingman/projects"),
      { sendJson },
    );
    expect(read.statusCode).toBe(200);
    expect(read.body.projects).toEqual([expect.objectContaining({ id: "p1", name: "Room A" })]);
  });

  it("does not let a sales editor self-approve, while admin approval still works", async () => {
    const store = await import("./wingman-app-store.mjs");
    const owner = await signedIn(store);

    const invited = makeRes();
    await store.handleWingmanWorkspaceInvitationsPost(
      makeReq({ email: "sam@example.com", role: "sales" }, { headers: { authorization: `Bearer ${owner.token}` } }),
      invited,
      new URL("http://localhost/api/wingman/workspace/invitations"),
      { sendJson, parseJsonBody },
    );
    expect(invited.statusCode).toBe(200);
    const inviteToken = new URL(invited.body.invitation.acceptUrl, "http://localhost").searchParams.get("token");

    const accepted = makeRes();
    await store.handleWingmanInvitationAcceptPost(
      makeReq({ token: inviteToken, name: "Sam Sales", password: "correct horse battery staple" }),
      accepted,
      new URL("http://localhost/api/wingman/invitations/accept"),
      { sendJson, parseJsonBody },
    );
    expect(accepted.statusCode).toBe(200);
    expect(accepted.body.session.workspaceRole).toBe("sales");
    expect(extractCookie(accepted, "wingman_csrf")).toMatch(/^[a-f0-9]{64}$/);
    const salesToken = extractSessionToken(accepted);

    const createdAt = "2026-12-15T12:00:00.000Z";
    const proposal = {
      title: "Boardroom AV",
      summary: "Summary",
      sections: [],
      products: [],
      assumptions: [],
      updatedAt: createdAt,
      designRevision: { schemaVersion: 1, contentHash: "hash-1" },
      approvalStatus: "pending",
      submittedBy: "Sam Sales",
      submittedAt: createdAt,
      submittedRevisionHash: "hash-1",
    };
    const document = (id, overrides = {}) => ({
      id,
      name: "Boardroom",
      owner: "Wingman user",
      stage: "Proposal Builder",
      status: "recommended",
      updated: "Just now",
      resumeTo: "/wingman/proposal",
      createdAt,
      updatedAt: createdAt,
      proposal,
      ...overrides,
    });

    const created = await putProject(store, salesToken, "p-approval", {
      ...document("p-approval"),
      baseRevision: 0,
    });
    expect(created.statusCode).toBe(200);
    expect(created.body.project.proposal.approvalStatus).toBe("pending");

    const later = "2026-12-15T12:05:00.000Z";
    const selfApprove = await putProject(store, salesToken, "p-approval", {
      ...document("p-approval", {
        updatedAt: later,
        proposal: {
          ...proposal,
          updatedAt: later,
          approvalStatus: "approved",
          approvedBy: "Sam Sales",
          approvedAt: later,
          approvedRevisionHash: "hash-1",
        },
      }),
      baseRevision: created.body.project.syncRevision,
    });
    expect(selfApprove.statusCode).toBe(200);
    expect(selfApprove.body.project.proposal.approvalStatus).toBe("pending");
    expect(selfApprove.body.project.proposal.approvedBy).toBe("");

    const forgedNew = await putProject(store, salesToken, "p-forged", {
      ...document("p-forged", {
        proposal: {
          ...proposal,
          approvalStatus: "approved",
          approvedBy: "Sam Sales",
          approvedAt: later,
          approvedRevisionHash: "hash-1",
          submittedRevisionHash: undefined,
        },
      }),
      baseRevision: 0,
    });
    expect(forgedNew.statusCode).toBe(200);
    expect(forgedNew.body.project.proposal.approvalStatus).toBe("draft");
    expect(forgedNew.body.project.proposal.approvedBy).toBe("");

    const decided = makeRes();
    await store.handleWingmanProposalDecisionPost(
      makeReq(
        { expectedRevisionHash: "hash-1", decision: "approve", comment: "" },
        { headers: { authorization: `Bearer ${owner.token}` } },
      ),
      decided,
      new URL("http://localhost/api/wingman/projects/p-approval/proposal-decision"),
      "p-approval",
      { sendJson, parseJsonBody },
    );
    expect(decided.statusCode).toBe(200);
    expect(decided.body.project.proposal.approvalStatus).toBe("approved");
    expect(decided.body.project.proposal.approvedBy).toBe("Ada");
  });

  it("fails closed when the file store is corrupt and does not overwrite it", async () => {
    const store = await import("./wingman-app-store.mjs");
    await signUp(store);
    const dbKey = [...files.keys()].find((key) => String(key).endsWith("wingman-app-db.json"));
    expect(dbKey).toBeTruthy();
    files.set(dbKey, "{broken");

    const health = makeRes();
    await store.handleWingmanHealthGet(undefined, health, { sendJson });
    expect(health.statusCode).toBe(503);
    expect(String(health.body.error)).toMatch(/corrupt/i);
    expect(files.get(dbKey)).toBe("{broken");

    await expect(signUp(store, { email: "second@example.com" })).rejects.toThrow(/corrupt/i);
    expect(files.get(dbKey)).toBe("{broken");
  });
});

describe("wingman-app-store: atomic snapshot commit", () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    files.clear();
    vi.resetModules();
    vi.resetAllMocks();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  function makeTablesClient() {
    const calls = {
      tables: [],
      upserts: [],
      deletes: [],
      rpcs: [],
      rateLimits: [],
    };
    const client = {
      __calls: calls,
      from: (table) => {
        calls.tables.push(table);
        // Read path only: paged select with empty data (fresh database). Any
        // attempt to accumulate a write chain (upsert/delete) is recorded so
        // the test can assert the write path goes exclusively through rpc().
        return {
          select: () => {
            const state = { from: 0, to: 999 };
            const api = {
              range: (start, end) => {
                state.from = start;
                state.to = end;
                return api;
              },
              order: async () => {
                // A full page (1000 rows) retriggers recursion; serve empty so
                // pagination concludes after one request per table.
                if (state.from === 0) return { data: [], error: null };
                return { data: [], error: null };
              },
            };
            return api;
          },
          upsert: async (rows) => {
            calls.upserts.push({ table, rows });
            return { error: null };
          },
          delete: () => {
            calls.deletes.push({ table });
            return {
              not: async () => ({ error: null }),
            };
          },
        };
      },
      rpc: async (fn, args) => {
        if (fn === "wingman_consume_rate_limit") {
          calls.rateLimits.push(args);
          return {
            data: { ok: true, remaining: 19, retry_after_ms: 0 },
            error: null,
          };
        }
        calls.rpcs.push({ fn, args });
        return {
          data: { committed: true, upserted_users: (args?.payload?.users ?? []).length },
          error: null,
        };
      },
    };
    return client;
  }

  it("commits the whole snapshot through one atomic rpc call, never per-table writes", async () => {
    process.env.WINGMAN_STORAGE_MODE = "supabase-tables";
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.WINGMAN_STORAGE_FAIL_CLOSED = "false";

    const client = makeTablesClient();
    vi.mocked(createClient).mockImplementation(() => client);

    const store = await import("./wingman-app-store.mjs");
    const res = makeRes();
    await store.handleWingmanAuthSignupPost(
      makeReq({
        name: "Tabatha",
        company: "Acme AV",
        email: "tabatha@example.com",
        password: "correct horse battery staple",
      }),
      res,
      { sendJson, parseJsonBody },
    );

    expect(res.statusCode).toBe(200);

    // The auth limiter shares its bucket through the Supabase RPC and hashes
    // the address instead of storing it raw.
    expect(client.__calls.rateLimits.length).toBe(1);
    expect(client.__calls.rateLimits[0].p_key).toMatch(/^auth:[a-f0-9]{64}$/);
    expect(client.__calls.rateLimits[0].p_key).not.toContain("127.0.0.1");

    // Exactly ONE write to the database: the atomic RPC commit.
    expect(client.__calls.rpcs.length).toBe(1);
    expect(client.__calls.rpcs[0].fn).toBe("wingman_snapshot_commit");
    expect(client.__calls.upserts.length).toBe(0);
    expect(client.__calls.deletes.length).toBe(0);

    // The payload carries the full normalized snapshot for the new workspace.
    const payload = client.__calls.rpcs[0].args.payload;
    expect(payload.users.length).toBe(1);
    expect(payload.users[0].email).toBe("tabatha@example.com");
    expect(payload.workspaces.length).toBe(1);
    expect(payload.memberships.length).toBe(1);
    expect(payload.sessions.length).toBe(1);
    expect(payload.projects).toEqual([]);
    // Signup records one audit event inside the same atomic commit.
    expect(payload.auditEvents.length).toBe(1);
    expect(payload.auditEvents[0].action).toBe("signup");
    expect(payload.telemetryEvents).toEqual([]);

    // The table reads still flow through the (paginated) select path: the read
    // side uses all eight tables before the first write.
    expect(new Set(client.__calls.tables).size).toBeGreaterThanOrEqual(8);
  });

  it("surfaces an rpc error as a write failure and logs the event class", async () => {
    process.env.WINGMAN_STORAGE_MODE = "supabase-tables";
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.WINGMAN_STORAGE_FAIL_CLOSED = "false";

    const client = makeTablesClient();
    client.rpc = async () => ({ data: null, error: new Error("function wingman_snapshot_commit does not exist") });
    vi.mocked(createClient).mockImplementation(() => client);

    // The rpc failure is logged loudly (error event), even though this
    // fail-open instance then falls back to file storage.
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = await import("./wingman-app-store.mjs");
    const res = makeRes();
    await store.handleWingmanAuthSignupPost(
      makeReq({
        name: "Failing",
        company: "Acme AV",
        email: "failing@example.com",
        password: "correct horse battery staple",
      }),
      res,
      { sendJson, parseJsonBody },
    );

    expect(res.statusCode).toBe(200);
    const errorLines = errorSpy.mock.calls.map((call) => String(call[0]));
    errorSpy.mockRestore();
    const commitLog = errorLines.find((line) => line.includes("storage.snapshot_commit.failed"));
    expect(commitLog).toBeDefined();
    expect(commitLog).toContain("does not exist");
  });
});

describe("wingman-app-store: storage fail-closed behavior", () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    files.clear();
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("fails readiness when the workspace disk cannot be written", async () => {
    process.env.WINGMAN_STORAGE_MODE = "file";
    const fs = await import("node:fs/promises");
    fs.default.writeFile.mockRejectedValueOnce(new Error("disk full"));
    const store = await import("./wingman-app-store.mjs");
    expect(await store.getStorageReadiness()).toMatchObject({ ready: false, mode: "file" });
  });

  it("reports ready for explicit file storage regardless of fail-closed", async () => {
    process.env.WINGMAN_STORAGE_MODE = "file";
    process.env.WINGMAN_STORAGE_FAIL_CLOSED = "true";
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const store = await import("./wingman-app-store.mjs");
    expect(await store.getStorageReadiness()).toEqual({ ready: true, mode: "file" });
  });

  it("starts in production with default local storage and no remote credentials", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.WINGMAN_STORAGE_MODE;
    delete process.env.WINGMAN_STORAGE_FAIL_CLOSED;
    delete process.env.SUPABASE_URL;
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;

    const store = await import("./wingman-app-store.mjs");
    expect(await store.getStorageReadiness()).toEqual({ ready: true, mode: "file" });
  });

  it("still rejects explicitly required remote storage in production without credentials", async () => {
    process.env.NODE_ENV = "production";
    process.env.WINGMAN_STORAGE_MODE = "supabase-tables";
    process.env.WINGMAN_STORAGE_FAIL_CLOSED = "true";
    delete process.env.SUPABASE_URL;
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;

    await expect(import("./wingman-app-store.mjs")).rejects.toThrow(/credentials are missing/i);
  });

  it("fails closed when supabase-tables mode is configured without credentials", async () => {
    process.env.WINGMAN_STORAGE_MODE = "supabase-tables";
    process.env.WINGMAN_STORAGE_FAIL_CLOSED = "true";
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const store = await import("./wingman-app-store.mjs");
    const readiness = await store.getStorageReadiness();
    expect(readiness.ready).toBe(false);
    expect(readiness.mode).toBe("error");
    expect(readiness.error).toMatch(/credentials are missing/i);
  });

  it("silently falls back to file storage when fail-closed is disabled", async () => {
    process.env.WINGMAN_STORAGE_MODE = "supabase-tables";
    process.env.WINGMAN_STORAGE_FAIL_CLOSED = "false";
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const store = await import("./wingman-app-store.mjs");
    expect(await store.getStorageReadiness()).toEqual({ ready: true, mode: "file" });
  });

  it("fails closed in auto mode when nothing is configured and fail-closed is enabled", async () => {
    process.env.WINGMAN_STORAGE_MODE = "auto";
    process.env.WINGMAN_STORAGE_FAIL_CLOSED = "true";
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const store = await import("./wingman-app-store.mjs");
    const readiness = await store.getStorageReadiness();
    expect(readiness.ready).toBe(false);
    expect(readiness.mode).toBe("error");
  });
});
