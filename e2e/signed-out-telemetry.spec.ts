import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Route } from "@playwright/test";

// The production API runs in its own process, so a browser test cannot read
// its in-memory signed-out telemetry ring. Point only the CSRF and telemetry
// calls at a small in-process server that uses the real handler and CSRF
// guard. The browser still runs the app's installed fetch wrapper.
const TELEMETRY_RATE_LIMIT = 2;
const TELEMETRY_MAX_BODY_BYTES = 16 * 1024;
let testApiBase = "";
let server: http.Server;
let store: typeof import("../server/wingman-app-store.mjs");
let csrf: typeof import("../server/security/csrf.mjs");

function sendJson(res: http.ServerResponse, statusCode: number, payload: unknown) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

async function readBody(req: http.IncomingMessage) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > TELEMETRY_MAX_BODY_BYTES) {
      const error = new Error("Request body too large.") as Error & { statusCode?: number };
      error.statusCode = 413;
      throw error;
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

test.beforeAll(async () => {
  process.env.WINGMAN_STORAGE_MODE = "file";
  process.env.WINGMAN_CSRF_ENFORCE = "true";
  process.env.WINGMAN_SESSION_COOKIE_SECURE = "false";
  process.env.WINGMAN_SESSION_COOKIE_SAMESITE = "Lax";
  process.env.WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS = String(TELEMETRY_RATE_LIMIT);

  store = await import("../server/wingman-app-store.mjs");
  csrf = await import("../server/security/csrf.mjs");

  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (req.method === "GET" && url.pathname === "/api/csrf") {
        csrf.issueCsrf(req, res, sendJson);
        return;
      }
      if (!csrf.enforceCsrf(req, res, url, sendJson)) return;
      if (req.method === "POST" && url.pathname === "/api/wingman/telemetry") {
        await store.handleWingmanTelemetryPost(req, res, url, {
          sendJson,
          parseJsonBody: async (request: http.IncomingMessage) => {
            const text = await readBody(request);
            return text ? JSON.parse(text) : {};
          },
        });
        return;
      }
      sendJson(res, 404, { ok: false, error: "Route not found." });
    } catch {
      sendJson(res, 500, { ok: false, error: "Test API failed." });
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  testApiBase = `http://127.0.0.1:${address.port}`;
});

test.beforeEach(() => {
  store.resetAnonymousTelemetryForTests();
});

test.afterAll(async () => {
  store?.resetAnonymousTelemetryForTests();
  if (server) {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

async function routeToTestApi(route: Route) {
  const browserRequest = route.request();
  const headers = await browserRequest.allHeaders();
  delete headers.host;
  delete headers["content-length"];
  const response = await route.fetch({
    url: `${testApiBase}${new URL(browserRequest.url()).pathname}`,
    headers,
  });
  await route.fulfill({ response });
}

test("signed-out runtime error sends sanitized telemetry through the CSRF wrapper and is rate-limited", async ({ page, baseURL }) => {
  await page.route("**/api/csrf", routeToTestApi);
  await page.route("**/api/wingman/telemetry", routeToTestApi);

  await page.goto(`${baseURL}/wingman`, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    window.history.replaceState({}, "", "/wingman/projects/customer-room?token=query-secret");
  });

  const csrfRequest = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/csrf");
  const telemetryRequest = page.waitForRequest(
    (request) => new URL(request.url()).pathname === "/api/wingman/telemetry" && request.method() === "POST",
  );
  const telemetryResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/wingman/telemetry" && response.request().method() === "POST",
  );

  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error("Signed-out boom ada@example.com password=secret https://example.test/customer?token=query-secret");
    }, 0);
  });

  await csrfRequest;
  const request = await telemetryRequest;
  expect(request.headers()["x-csrf-token"]).toMatch(/^[a-f0-9]{64}$/);
  const payload = JSON.parse(request.postData() ?? "{}");
  expect(payload).toMatchObject({
    kind: "error",
    handled: false,
    route: "/wingman/projects/customer-room",
  });
  expect(payload.route).not.toContain("?");
  expect(payload).not.toHaveProperty("projectId");
  expect((await telemetryResponse).status()).toBe(202);

  await expect.poll(() => store.getAnonymousTelemetryBufferForTests().length).toBe(1);
  const [event] = store.getAnonymousTelemetryBufferForTests();
  expect(event).toMatchObject({
    kind: "error",
    anonymous: true,
    handled: false,
    route: "/wingman/projects/:id",
  });
  expect(event.message).toContain("Signed-out boom [email] password= [redacted] /customer");
  const storedText = JSON.stringify(event);
  for (const raw of ["ada@example.com", "password=secret", "query-secret"]) {
    expect(storedText).not.toContain(raw);
  }

  const second = await page.evaluate(async () => {
    const response = await fetch("/api/wingman/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "error", message: "Second signed-out failure" }),
    });
    return response.status;
  });
  expect(second).toBe(202);
  await expect.poll(() => store.getAnonymousTelemetryBufferForTests().length).toBe(2);

  const limited = await page.evaluate(async () => {
    const response = await fetch("/api/wingman/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "error", message: "Third signed-out failure" }),
    });
    return {
      status: response.status,
      retryAfter: response.headers.get("retry-after"),
      body: await response.json(),
    };
  });
  expect(limited.status).toBe(429);
  expect(Number(limited.retryAfter)).toBeGreaterThanOrEqual(1);
  expect(limited.body.error).toMatch(/Too many runtime telemetry/i);
  expect(store.getAnonymousTelemetryBufferForTests()).toHaveLength(2);
});

test("signed-out telemetry rejects an oversized payload and stores no event", async ({ page, baseURL }) => {
  await page.route("**/api/csrf", routeToTestApi);
  await page.route("**/api/wingman/telemetry", routeToTestApi);
  await page.goto(`${baseURL}/wingman`, { waitUntil: "networkidle" });

  const status = await page.evaluate(async () => {
    const response = await fetch("/api/wingman/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "error", message: "x".repeat(17 * 1024) }),
    });
    return response.status;
  });

  expect(status).toBe(413);
  expect(store.getAnonymousTelemetryBufferForTests()).toHaveLength(0);
});
