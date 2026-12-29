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
  vi.stubEnv("WINGMAN_CSRF_ENFORCE", env.WINGMAN_CSRF_ENFORCE ?? "");
  vi.stubEnv("WINGMAN_CORS_ALLOW_ORIGIN", env.WINGMAN_CORS_ALLOW_ORIGIN ?? "");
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

  it("binds a CSRF token to the signed-in session", async () => {
    const csrf = await loadCsrf();
    const sessionToken = "session-secret";
    const issued = makeRes();
    csrf.issueCsrf(
      makeReq({ method: "GET", headers: { cookie: `wingman_session=${sessionToken}` } }),
      issued,
      sendJson,
    );
    const token = issued.body.token;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(csrf.csrfTokenMatchesSession(token, sessionToken)).toBe(true);
    expect(csrf.csrfTokenMatchesSession(token, "another-session")).toBe(false);

    const accepted = makeRes();
    expect(
      csrf.enforceCsrf(
        makeReq({
          headers: {
            cookie: `wingman_session=${sessionToken}; wingman_csrf=${token}`,
            "x-csrf-token": token,
          },
        }),
        accepted,
        new URL(REQUEST_URL),
        sendJson,
      ),
    ).toBe(true);
    expect(accepted.statusCode).toBeNull();

    const unbound = csrf.mintCsrfToken();
    const unboundRes = makeRes();
    expect(
      csrf.enforceCsrf(
        makeReq({
          headers: {
            cookie: `wingman_session=${sessionToken}; wingman_csrf=${unbound}`,
            "x-csrf-token": unbound,
          },
        }),
        unboundRes,
        new URL(REQUEST_URL),
        sendJson,
      ),
    ).toBe(false);
    expect(unboundRes.statusCode).toBe(403);

    const otherToken = csrf.mintCsrfToken("another-session");
    const otherRes = makeRes();
    expect(
      csrf.enforceCsrf(
        makeReq({
          headers: {
            cookie: `wingman_session=${sessionToken}; wingman_csrf=${otherToken}`,
            "x-csrf-token": otherToken,
          },
        }),
        otherRes,
        new URL(REQUEST_URL),
        sendJson,
      ),
    ).toBe(false);
    expect(otherRes.statusCode).toBe(403);

    const bearerRes = makeRes();
    csrf.issueCsrf(
      makeReq({ method: "GET", headers: { authorization: "Bearer bearer-session" } }),
      bearerRes,
      sendJson,
    );
    expect(csrf.csrfTokenMatchesSession(bearerRes.body.token, "bearer-session")).toBe(true);
  });

  it("builds an expired CSRF cookie for logout", async () => {
    const csrf = await loadCsrf();
    const cleared = csrf.buildExpiredCsrfCookie();
    expect(cleared).toMatch(/^wingman_csrf=;/);
    expect(cleared).toContain("Path=/");
    expect(cleared).toContain("Max-Age=0");
    expect(cleared).toContain("SameSite=Lax");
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

  it("rejects cross-site state-changing requests even without Origin or a token", async () => {
    const csrf = await loadCsrf();
    for (const pathname of [
      "/api/wingman/auth/login",
      "/api/wingman/auth/signup",
      "/api/wingman/auth/logout",
      "/api/wingman/projects/project-1",
    ]) {
      const reqUrl = new URL(`http://localhost${pathname}`);
      const res = makeRes();
      expect(
        csrf.enforceCsrf(
          makeReq({ method: "POST", headers: { host: "localhost", "sec-fetch-site": "cross-site" } }),
          res,
          reqUrl,
          sendJson,
        ),
        pathname,
      ).toBe(false);
      expect(res.statusCode).toBe(403);
      expect(res.body.error).toMatch(/cross-site/i);
    }

    for (const fetchSite of ["Cross-Site", " same-origin, cross-site ", ["same-origin", "cross-site"]]) {
      const res = makeRes();
      expect(
        csrf.enforceCsrf(
          makeReq({
            method: "POST",
            headers: { host: "localhost", "sec-fetch-site": fetchSite },
          }),
          res,
          new URL("http://localhost/api/wingman/auth/login"),
          sendJson,
        ),
        JSON.stringify(fetchSite),
      ).toBe(false);
      expect(res.statusCode).toBe(403);
    }

    const tokenBytes = "a".repeat(64);
    const withToken = makeReq({
      method: "POST",
      headers: {
        host: "localhost",
        cookie: `wingman_csrf=${tokenBytes}`,
        "x-csrf-token": tokenBytes,
        "sec-fetch-site": "cross-site",
      },
    });
    const disabled = await loadCsrf({ WINGMAN_CSRF_ENFORCE: "false" });
    const disabledRes = makeRes();
    expect(
      disabled.enforceCsrf(withToken, disabledRes, new URL("http://localhost/api/wingman/projects/project-1"), sendJson),
    ).toBe(false);
    expect(disabledRes.statusCode).toBe(403);
  });

  it("allows same-origin, same-site, none and missing Fetch Metadata values", async () => {
    const csrf = await loadCsrf();
    const tokenBytes = "a".repeat(64);
    for (const pathname of [
      "/api/wingman/auth/login",
      "/api/wingman/auth/signup",
      "/api/wingman/auth/logout",
      "/api/wingman/projects/project-1",
    ]) {
      const reqUrl = new URL(`http://localhost${pathname}`);
      for (const fetchSite of ["same-origin", "same-site", "none", ""]) {
        const headers = {
          host: "localhost",
          cookie: `wingman_csrf=${tokenBytes}`,
          "x-csrf-token": tokenBytes,
          ...(fetchSite ? { "sec-fetch-site": fetchSite } : {}),
        };
        const res = makeRes();
        expect(
          csrf.enforceCsrf(makeReq({ method: "POST", headers }), res, reqUrl, sendJson),
          `${pathname} ${fetchSite || "missing"}`,
        ).toBe(true);
        expect(res.statusCode).toBeNull();
      }
    }
  });

  it("allows login and signup from the same, configured, or forwarded origin", async () => {
    const csrf = await loadCsrf({ WINGMAN_CORS_ALLOW_ORIGIN: "https://app.example.com" });
    for (const pathname of ["/api/wingman/auth/login", "/api/wingman/auth/signup"]) {
      const reqUrl = new URL(`http://localhost${pathname}`);
      expect(
        csrf.enforceCsrf(
          makeReq({ headers: { host: "localhost", origin: "http://localhost" } }),
          makeRes(),
          reqUrl,
          sendJson,
        ),
      ).toBe(true);
      expect(
        csrf.enforceCsrf(
          makeReq({ headers: { host: "localhost", origin: "https://app.example.com" } }),
          makeRes(),
          reqUrl,
          sendJson,
        ),
      ).toBe(true);
      expect(
        csrf.enforceCsrf(
          makeReq({
            headers: {
              host: "internal:8787",
              "x-forwarded-host": "wingman.example.com",
              "x-forwarded-proto": "https",
              origin: "https://wingman.example.com",
            },
          }),
          makeRes(),
          new URL(`http://internal:8787${pathname}`),
          sendJson,
        ),
      ).toBe(true);
      expect(
        csrf.enforceCsrf(
          makeReq({ headers: { host: "localhost", referer: "http://localhost/sign-in" } }),
          makeRes(),
          reqUrl,
          sendJson,
        ),
      ).toBe(true);
    }
  });

  it("rejects login and signup from another or malformed origin with 403", async () => {
    const csrf = await loadCsrf({ WINGMAN_CORS_ALLOW_ORIGIN: "https://app.example.com" });
    for (const pathname of ["/api/wingman/auth/login", "/api/wingman/auth/signup"]) {
      const reqUrl = new URL(`http://localhost${pathname}`);
      for (const headers of [
        { host: "localhost", origin: "https://evil.example" },
        { host: "localhost", origin: "null" },
        { host: "localhost", origin: "not-a-url" },
        { host: "localhost", referer: "https://evil.example/phish" },
      ]) {
        const res = makeRes();
        expect(
          csrf.enforceCsrf(makeReq({ headers }), res, reqUrl, sendJson),
          JSON.stringify(headers),
        ).toBe(false);
        expect(res.statusCode).toBe(403);
        expect(res.body.error).toMatch(/origin/i);
      }
    }
  });

  it("keeps login and signup open without Origin or Referer for first sign-in", async () => {
    const csrf = await loadCsrf();
    for (const pathname of ["/api/wingman/auth/login", "/api/wingman/auth/signup"]) {
      const res = makeRes();
      expect(
        csrf.enforceCsrf(
          makeReq({ headers: { host: "localhost" } }),
          res,
          new URL(`http://localhost${pathname}`),
          sendJson,
        ),
      ).toBe(true);
      expect(res.statusCode).toBeNull();
    }
  });

  it("keeps the auth origin check when WINGMAN_CSRF_ENFORCE is false", async () => {
    const csrf = await loadCsrf({ WINGMAN_CSRF_ENFORCE: "false" });
    const res = makeRes();
    expect(
      csrf.enforceCsrf(
        makeReq({ headers: { host: "localhost", origin: "https://evil.example" } }),
        res,
        new URL("http://localhost/api/wingman/auth/login"),
        sendJson,
      ),
    ).toBe(false);
    expect(res.statusCode).toBe(403);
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
