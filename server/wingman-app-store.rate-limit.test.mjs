import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function loginStatus(peer, reportedClient) {
  const { handleWingmanAuthLoginPost } = await import("./wingman-app-store.mjs");
  const respond = vi.fn();
  await handleWingmanAuthLoginPost(
    { socket: { remoteAddress: peer }, headers: { "x-real-ip": reportedClient } },
    { setHeader: vi.fn() },
    { sendJson: respond, parseJsonBody: async () => ({}) },
  );
  return respond.mock.calls[0][1];
}

function configure(trustedPeers = "") {
  vi.stubEnv("WINGMAN_STORAGE_MODE", "file");
  vi.stubEnv("WINGMAN_AUTH_RATE_LIMIT_MAX_REQUESTS", "1");
  vi.stubEnv("WINGMAN_AUTH_RATE_LIMIT_WINDOW_MS", "5000");
  vi.stubEnv("WINGMAN_TRUSTED_AUTH_PROXY_PEERS", trustedPeers);
  vi.useFakeTimers();
  vi.resetModules();
}

it("uses the socket address for direct requests and expires their rate limit", async () => {
  configure();
  expect(await loginStatus("192.0.2.10", "198.51.100.2")).toBe(400);
  expect(await loginStatus("192.0.2.10", "198.51.100.3")).toBe(429);
  vi.setSystemTime(Date.now() + 5001);
  expect(await loginStatus("192.0.2.10", "198.51.100.3")).toBe(400);
});

it("uses the verified client address when the socket peer is a configured proxy", async () => {
  configure("192.0.2.10");
  expect(await loginStatus("::ffff:192.0.2.10", "198.51.100.2")).toBe(400);
  expect(await loginStatus("192.0.2.10", "198.51.100.3")).toBe(400);
  expect(await loginStatus("192.0.2.10", "198.51.100.2")).toBe(429);
});

it("ignores an unconfigured X-Real-IP header for the signed-out telemetry limit", async () => {
  configure("");
  vi.stubEnv("WINGMAN_ANONYMOUS_TELEMETRY_RATE_LIMIT_MAX_REQUESTS", "1");
  const { handleWingmanTelemetryPost } = await import("./wingman-app-store.mjs");
  async function postWithHeader(reportedClient) {
    const respond = vi.fn();
    await handleWingmanTelemetryPost(
      { socket: { remoteAddress: "192.0.2.70" }, headers: { "x-real-ip": reportedClient } },
      { setHeader: vi.fn() },
      new URL("http://localhost/api/wingman/telemetry"),
      { sendJson: respond, parseJsonBody: async () => ({ kind: "error", message: "Boom" }) },
    );
    return respond.mock.calls[0][1];
  }
  expect(await postWithHeader("198.51.100.10")).toBe(202);
  expect(await postWithHeader("198.51.100.11")).toBe(429);
});
