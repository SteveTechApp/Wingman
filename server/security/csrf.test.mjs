import { afterEach, describe, expect, it, vi } from "vitest";

const REQUEST_URL = "http://localhost/api/wingman/auth/logout";

function makeReq({ method = "POST", headers = {}, body = null } = {}) {
  return { method, headers, url: REQUEST_URL, _body: body };
}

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

function sendJson(res, status, body) {
  res.statusCode = status;
  res.body = body;
}

async function loadCsrf(env = {}) {
  vi.resetModules();
  vi.stubEnv("WINGMAN_SESSION_COOKIE_SECURE", "false");
  vi.stubEnv("WINGMAN_SESSION_COOKIE_SAMESITE", "Lax");
  if ("WINGMAN_CSRF_ENFORCE" in env) vi.stubEnv("WINGMAN_CSRF_ENFORCE", env.WINGMAN_CSRF_ENFORCE);
  else vi.stubEnv("WINGMAN_CSRF_ENFORCE", "");
  return import("./csrf.mjs");
}

function cookieToken(setCookie) {
  const match = String(setCookie).match(/(?:^|;\s*)wingman_csrf=([^;]+)/);
  return match ? match[1] : "";
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("CSRF protection", () => {
  it("issues a random token in a readable cookie and JSON body", async () => {
    const csrf = await loadCsrf();
    const res = makeRes();
    csrf.issueCsrf(makeReq({ method: "GET" }), res, sendJson);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, header: "X-CSRF-Token" });
    expect(res.body.token).toMatch(/^[a-f0-9]{64}$/);
    const setCookie = res.headers["set-cookie"];
    expect(cookieToken(setCookie)).toBe(res.body.token);
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).not.toContain("HttpOnly");
    expect(setCookie).not.toContain("Secure");
  });

  it("sets Secure on the CSRF cookie when the session cookie is secure", async () => {
    const csrf = await loadCsrf();
    vi.resetModules();
    vi.stubEnv("WINGMAN_SESSION_COOKIE_SECURE", "true");
    vi.stubEnv("WINGMAN_SESSION_COOKIE_SAMESITE", "Strict");
    const secureCsrf = await import("./csrf.mjs");
    const res = makeRes();
    secureCsrf.issueCsrf(makeReq({ method: "GET" }), res, sendJson);

    expect(res.headers["set-cookie"]).toContain("Secure");
    expect(res.headers["set-cookie"]).toContain("SameSite=Strict");
    expect(csrf).toBeDefined();
  });

  it("accepts a mutating request whose header matches its cookie", async () => {
    const csrf = await loadCsrf();
    const res = makeRes();
    const req = makeReq({
      headers: { cookie: "wingman_csrf=abc123", "x-csrf-token": "abc123" },
    });

    expect(csrf.enforceCsrf(req, res, new URL(REQUEST_URL), sendJson)).toBe(true);
    expect(res.statusCode).toBeNull();
  });

  it("rejects a missing or mismatched token with 403", async () => {
    const csrf = await loadCsrf();
    const missingRes = makeRes();
    expect(
      csrf.enforceCsrf(
        makeReq({ headers: { cookie: "wingman_csrf=abc123" } }),
        missingRes,
        new URL(REQUEST_URL),
        sendJson,
      ),
    ).toBe(false);
    expect(missingRes.statusCode).toBe(403);
    expect(missingRes.body.error).toMatch(/CSRF token/);

    const mismatchRes = makeRes();
    expect(
      csrf.enforceCsrf(
        makeReq({ headers: { cookie: "wingman_csrf=abc123", "x-csrf-token": "wrong" } }),
        mismatchRes,
        new URL(REQUEST_URL),
        sendJson,
      ),
    ).toBe(false);
    expect(mismatchRes.statusCode).toBe(403);
  });

  it("lets non-mutating methods and exempt paths pass without a token", async () => {
    const csrf = await loadCsrf();
    expect(csrf.enforceCsrf(makeReq({ method: "GET" }), makeRes(), new URL(REQUEST_URL), sendJson)).toBe(true);
    for (const pathname of [
      "/api/csrf",
      "/api/wingman/auth/login",
      "/api/wingman/auth/signup",
    ]) {
      const res = makeRes();
      expect(
        csrf.enforceCsrf(
          makeReq({ method: "POST" }),
          res,
          new URL(`http://localhost${pathname}`),
          sendJson,
        ),
      ).toBe(true);
      expect(res.statusCode).toBeNull();
    }
  });

  it("is enforced by default when WINGMAN_CSRF_ENFORCE is unset or true", async () => {
    const unset = await loadCsrf();
    expect(unset.CSRF_ENFORCE).toBe(true);
    expect(unset.enforceCsrf(makeReq(), makeRes(), new URL(REQUEST_URL), sendJson)).toBe(false);

    const enabled = await loadCsrf({ WINGMAN_CSRF_ENFORCE: "TRUE" });
    expect(enabled.CSRF_ENFORCE).toBe(true);
  });

  it("turns off only for explicit false, 0, off or no values", async () => {
    for (const value of ["false", "FALSE", "0", "off", "No"]) {
      const csrf = await loadCsrf({ WINGMAN_CSRF_ENFORCE: value });
      expect(csrf.CSRF_ENFORCE, value).toBe(false);
      const res = makeRes();
      expect(csrf.enforceCsrf(makeReq(), res, new URL(REQUEST_URL), sendJson), value).toBe(true);
      expect(res.statusCode).toBeNull();
    }
    const other = await loadCsrf({ WINGMAN_CSRF_ENFORCE: "yes" });
    expect(other.CSRF_ENFORCE).toBe(true);
  });
});
