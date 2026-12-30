import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  buildStagingSecurityEvidence,
  normalizeSharedRateLimitResult,
  redactStagingSecretText,
  resolveStagingSmokeConfig,
  runStagingSecurityCli,
  runStagingSecuritySmoke,
  writeStagingSecurityEvidence,
} from "./staging-security-smoke.mjs";

const CONFIG = {
  baseUrl: "https://staging.example.test",
  supabaseUrl: "https://project.supabase.co",
  serviceRoleKey: "service-role-key",
};

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function happyFetch({ ready = { ready: true, storageMode: "supabase-tables" }, rpcResults = [
  { ok: true, remaining: 0, retry_after_ms: 0 },
  { ok: false, remaining: 0, retry_after_ms: 30_000 },
], cleanupStatus = 204 } = {}) {
  const token = "a".repeat(64);
  let rpcCalls = 0;
  const calls = [];
  const fetchImpl = vi.fn(async (url, options = {}) => {
    const method = options.method ?? "GET";
    calls.push({ url, method, headers: options.headers ?? {}, body: options.body });
    if (url.endsWith("/api/ready")) return jsonResponse(ready);
    if (url.endsWith("/api/csrf")) {
      return jsonResponse(
        { ok: true, token, header: "X-CSRF-Token" },
        { headers: { "Set-Cookie": `wingman_csrf=${token}; Path=/; Max-Age=3600; Secure; SameSite=Strict` } },
      );
    }
    if (url.endsWith("/api/wingman/auth/login")) {
      const headers = options.headers ?? {};
      if (headers.Origin && headers.Origin !== CONFIG.baseUrl) {
        return jsonResponse({ ok: false, error: "Request origin is not allowed." }, { status: 403 });
      }
      return jsonResponse({ ok: false, error: "Email or password is incorrect." }, { status: 401 });
    }
    if (url.endsWith("/api/wingman/auth/logout")) {
      const headers = options.headers ?? {};
      if (headers["Sec-Fetch-Site"] === "cross-site") {
        return jsonResponse({ ok: false, error: "Cross-site requests are not allowed." }, { status: 403 });
      }
      if (headers["X-CSRF-Token"] === token && headers.Cookie === `wingman_csrf=${token}`) {
        return jsonResponse({ ok: true });
      }
      return jsonResponse(
        { ok: false, error: "Invalid or missing CSRF token. Fetch /api/csrf and send the value in the X-CSRF-Token header." },
        { status: 403 },
      );
    }
    if (url.endsWith("/rest/v1/rpc/wingman_consume_rate_limit")) {
      rpcCalls += 1;
      return jsonResponse(rpcResults[rpcCalls - 1] ?? rpcResults[0]);
    }
    if (method === "DELETE" && url.includes("/rest/v1/wingman_rate_limit_buckets?bucket_key=eq.")) {
      return new Response(null, { status: cleanupStatus });
    }
    return new Response("not found", { status: 404 });
  });
  return { fetchImpl, calls, token };
}

describe("staging-security-smoke", () => {
  it("checks CSRF and the shared rate-limit RPC, then deletes the probe bucket", async () => {
    const { fetchImpl, calls, token } = happyFetch();
    const logs = [];
    const result = await runStagingSecuritySmoke({
      ...CONFIG,
      fetchImpl,
      log: (line) => logs.push(line),
      probeKey: "staging-smoke:test",
    });

    expect(result.ready.storageMode).toBe("supabase-tables");
    expect(result.csrf).toEqual({
      rejectedWithoutToken: 403,
      rejectedWithMismatchedToken: 403,
      rejectedCrossOriginLogin: 403,
      rejectedCrossSiteWrite: 403,
      acceptedWithToken: 200,
    });
    const crossOriginLogin = calls.find((call) => call.url.endsWith("/api/wingman/auth/login"));
    expect(crossOriginLogin?.headers.Origin).toBe("https://evil.example");
    const crossSiteWrite = calls.find(
      (call) => call.url.endsWith("/api/wingman/auth/logout") && call.headers["Sec-Fetch-Site"] === "cross-site",
    );
    expect(crossSiteWrite?.headers["X-CSRF-Token"]).toBe(token);
    expect(result.rateLimit.first.ok).toBe(true);
    expect(result.rateLimit.second).toEqual({ ok: false, remaining: 0, retryAfterMs: 30_000 });

    const rpcCalls = calls.filter((call) => call.url.endsWith("/rest/v1/rpc/wingman_consume_rate_limit"));
    expect(rpcCalls).toHaveLength(2);
    expect(rpcCalls[0].headers.apikey).toBe(CONFIG.serviceRoleKey);
    expect(JSON.parse(rpcCalls[0].body)).toEqual({
      p_key: "staging-smoke:test",
      p_window_ms: 60_000,
      p_max: 1,
    });
    const cleanup = calls.find((call) => call.method === "DELETE");
    expect(cleanup?.url).toBe(`${CONFIG.supabaseUrl}/rest/v1/wingman_rate_limit_buckets?bucket_key=eq.staging-smoke%3Atest`);
    expect(logs.join("\n")).toMatch(/PASS/);
  });

  it("fails when staging is not in supabase-tables mode", async () => {
    const { fetchImpl, calls } = happyFetch({ ready: { ready: true, storageMode: "file" } });
    await expect(runStagingSecuritySmoke({ ...CONFIG, fetchImpl, log: () => {} })).rejects.toThrow(/supabase-tables/);
    expect(calls.some((call) => call.url.includes("wingman_consume_rate_limit"))).toBe(false);
  });

  it("fails when a mutating request without a CSRF token is accepted", async () => {
    const { fetchImpl } = happyFetch();
    const wrapped = vi.fn(async (url, options) => {
      if (url.endsWith("/api/wingman/auth/logout") && !(options?.headers ?? {})["X-CSRF-Token"]) {
        return jsonResponse({ ok: true });
      }
      return fetchImpl(url, options);
    });
    await expect(runStagingSecuritySmoke({ ...CONFIG, fetchImpl: wrapped, log: () => {} })).rejects.toThrow(/expected 403/);
  });

  it("fails when a mismatched CSRF token is accepted", async () => {
    const { fetchImpl, token } = happyFetch();
    const wrapped = vi.fn(async (url, options) => {
      const headers = options?.headers ?? {};
      if (
        url.endsWith("/api/wingman/auth/logout") &&
        headers["X-CSRF-Token"] &&
        headers["X-CSRF-Token"] !== token
      ) {
        return jsonResponse({ ok: true });
      }
      return fetchImpl(url, options);
    });
    await expect(runStagingSecuritySmoke({ ...CONFIG, fetchImpl: wrapped, log: () => {} })).rejects.toThrow(/mismatched token/);
  });

  it("fails when cross-origin login is accepted", async () => {
    const { fetchImpl } = happyFetch();
    const wrapped = vi.fn(async (url, options) => {
      if (url.endsWith("/api/wingman/auth/login")) return jsonResponse({ ok: true });
      return fetchImpl(url, options);
    });
    await expect(runStagingSecuritySmoke({ ...CONFIG, fetchImpl: wrapped, log: () => {} })).rejects.toThrow(/cross-origin login returned HTTP 200/);
  });

  it("fails when a cross-site mutating request is accepted", async () => {
    const { fetchImpl } = happyFetch();
    const wrapped = vi.fn(async (url, options) => {
      if (url.endsWith("/api/wingman/auth/logout") && options?.headers?.["Sec-Fetch-Site"] === "cross-site") {
        return jsonResponse({ ok: true });
      }
      return fetchImpl(url, options);
    });
    await expect(runStagingSecuritySmoke({ ...CONFIG, fetchImpl: wrapped, log: () => {} })).rejects.toThrow(/cross-site POST with a valid token returned HTTP 200/);
  });

  it("requires a Secure, SameSite=Strict CSRF cookie on HTTPS staging", async () => {
    for (const [cookieSuffix, expected] of [
      ["Path=/; SameSite=Strict", /missing Secure/],
      ["Path=/; Secure; SameSite=Lax", /SameSite=Strict/],
    ]) {
      const token = "a".repeat(64);
      const fetchImpl = vi.fn(async (url) => {
        if (url.endsWith("/api/csrf")) {
          return jsonResponse(
            { ok: true, token },
            { headers: { "Set-Cookie": `wingman_csrf=${token}; ${cookieSuffix}` } },
          );
        }
        return jsonResponse({ ready: true, storageMode: "supabase-tables" });
      });
      await expect(runStagingSecuritySmoke({ ...CONFIG, fetchImpl, log: () => {} })).rejects.toThrow(expected);
    }
  });

  it("reports a missing RPC and still attempts probe cleanup", async () => {
    const { fetchImpl, calls } = happyFetch();
    const wrapped = vi.fn(async (url, options) => {
      if (url.endsWith("/rest/v1/rpc/wingman_consume_rate_limit")) {
        return new Response("function not found", { status: 404 });
      }
      return fetchImpl(url, options);
    });
    await expect(
      runStagingSecuritySmoke({ ...CONFIG, fetchImpl: wrapped, log: () => {}, probeKey: "staging-smoke:missing" }),
    ).rejects.toThrow(/Apply migration 016/);
    const cleanup = calls.find((call) => call.method === "DELETE");
    expect(cleanup).toBeDefined();
  });

  it("fails when cleanup cannot remove the probe bucket", async () => {
    const { fetchImpl } = happyFetch({ cleanupStatus: 500 });
    await expect(
      runStagingSecuritySmoke({ ...CONFIG, fetchImpl: fetchImpl, log: () => {}, probeKey: "staging-smoke:cleanup" }),
    ).rejects.toThrow(/Probe cleanup failed/);
  });

  it("normalizes RPC result strings and rejects malformed values", () => {
    expect(normalizeSharedRateLimitResult('{"ok":true,"remaining":2,"retry_after_ms":0}')).toEqual({
      ok: true,
      remaining: 2,
      retryAfterMs: 0,
    });
    expect(normalizeSharedRateLimitResult({ ok: false, remaining: 0 })).toEqual({
      ok: false,
      remaining: 0,
      retryAfterMs: 0,
    });
    expect(normalizeSharedRateLimitResult("not json")).toBeNull();
    expect(normalizeSharedRateLimitResult({ remaining: 1 })).toBeNull();
  });

  it("builds and writes release evidence without secret values", () => {
    const result = {
      ready: { storageMode: "supabase-tables" },
      csrf: { rejectedWithoutToken: 403, rejectedWithMismatchedToken: 403, acceptedWithToken: 200 },
      rateLimit: { first: { ok: true, remaining: 0, retryAfterMs: 0 }, second: { ok: false, remaining: 0, retryAfterMs: 30_000 } },
    };
    const evidence = buildStagingSecurityEvidence({
      config: CONFIG,
      result,
      env: {
        GITHUB_SHA: "abc123",
        GITHUB_REPOSITORY: "org/wingman",
        GITHUB_RUN_ID: "42",
        GITHUB_RUN_ATTEMPT: "1",
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_EVENT_NAME: "workflow_dispatch",
        GITHUB_REF: "refs/heads/main",
      },
      now: new Date("2026-12-29T06:00:00.000Z"),
    });
    expect(evidence).toMatchObject({
      schemaVersion: 1,
      check: "staging-security-smoke",
      status: "pass",
      generatedAt: "2026-12-29T06:00:00.000Z",
      commit: "abc123",
      runUrl: "https://github.com/org/wingman/actions/runs/42",
      target: { stagingHost: "staging.example.test", supabaseHost: "project.supabase.co" },
      result,
      error: null,
    });
    expect(JSON.stringify(evidence)).not.toContain(CONFIG.serviceRoleKey);
    expect(JSON.stringify(evidence)).not.toContain("https://staging.example.test");

    const failure = buildStagingSecurityEvidence({
      config: CONFIG,
      error: new Error(`Failed against ${CONFIG.baseUrl} with ${CONFIG.serviceRoleKey}`),
    });
    expect(failure.status).toBe("fail");
    expect(failure.result).toBeNull();
    expect(failure.error).toContain("[redacted]");
    expect(failure.error).not.toContain(CONFIG.serviceRoleKey);
    expect(failure.error).not.toContain(CONFIG.baseUrl);

    const dir = mkdtempSync(join(tmpdir(), "wingman-staging-evidence-"));
    try {
      const file = join(dir, "nested", "evidence.json");
      writeStagingSecurityEvidence(file, evidence);
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(evidence);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("requires the staging URL, Supabase URL and service-role key", () => {
    expect(() => resolveStagingSmokeConfig({}, [])).toThrow(/STAGING_BASE_URL/);
    expect(
      resolveStagingSmokeConfig(
        {
          STAGING_BASE_URL: "https://staging.example.test/",
          SUPABASE_URL: "https://project.supabase.co/",
          SUPABASE_SECRET_KEY: " secret ",
        },
        [],
      ),
    ).toEqual({
      baseUrl: "https://staging.example.test",
      supabaseUrl: "https://project.supabase.co",
      serviceRoleKey: "secret",
    });
  });

  it("redacts the service key and target URLs from error text", () => {
    const text = redactStagingSecretText(
      `failed ${CONFIG.serviceRoleKey} at ${CONFIG.baseUrl} and ${CONFIG.supabaseUrl}`,
      CONFIG,
    );
    expect(text).not.toContain(CONFIG.serviceRoleKey);
    expect(text).not.toContain(CONFIG.baseUrl);
    expect(text).not.toContain(CONFIG.supabaseUrl);
    expect(text).toContain("[redacted]");
  });

  it("CLI writes pass evidence and returns 0", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wingman-staging-cli-pass-"));
    try {
      const evidencePath = join(dir, "evidence.json");
      const { fetchImpl } = happyFetch();
      const code = await runStagingSecurityCli({
        env: {
          STAGING_BASE_URL: CONFIG.baseUrl,
          SUPABASE_URL: CONFIG.supabaseUrl,
          SUPABASE_SERVICE_ROLE_KEY: CONFIG.serviceRoleKey,
        },
        argv: [`--evidence=${evidencePath}`],
        fetchImpl,
        log: () => {},
        errorLog: () => {},
        now: () => new Date("2026-12-29T06:00:00.000Z"),
      });
      expect(code).toBe(0);
      const evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
      expect(evidence.status).toBe("pass");
      expect(evidence.generatedAt).toBe("2026-12-29T06:00:00.000Z");
      expect(JSON.stringify(evidence)).not.toContain(CONFIG.serviceRoleKey);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("CLI redacts failures in both evidence and logs, then returns 1", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wingman-staging-cli-fail-"));
    try {
      const evidencePath = join(dir, "evidence.json");
      const errorLogs = [];
      const code = await runStagingSecurityCli({
        env: {
          STAGING_BASE_URL: CONFIG.baseUrl,
          SUPABASE_URL: CONFIG.supabaseUrl,
          SUPABASE_SERVICE_ROLE_KEY: CONFIG.serviceRoleKey,
        },
        argv: [`--evidence=${evidencePath}`],
        fetchImpl: async () => {
          throw new Error(`request failed with ${CONFIG.serviceRoleKey} against ${CONFIG.baseUrl} and ${CONFIG.supabaseUrl}`);
        },
        log: () => {},
        errorLog: (line) => errorLogs.push(line),
      });
      expect(code).toBe(1);
      const evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
      expect(evidence.status).toBe("fail");
      expect(evidence.error).toContain("[redacted]");
      expect(JSON.stringify(evidence)).not.toContain(CONFIG.serviceRoleKey);
      expect(errorLogs.join("\n")).toContain("FAIL - ");
      expect(errorLogs.join("\n")).not.toContain(CONFIG.serviceRoleKey);
      expect(errorLogs.join("\n")).not.toContain(CONFIG.baseUrl);
      expect(errorLogs.join("\n")).not.toContain(CONFIG.supabaseUrl);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("CLI returns 2 for missing config and 1 when evidence cannot be written", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wingman-staging-cli-write-"));
    try {
      const errors = [];
      const missing = await runStagingSecurityCli({
        env: {},
        argv: [join(dir, "evidence.json")],
        log: () => {},
        errorLog: (line) => errors.push(line),
      });
      expect(missing).toBe(2);
      expect(errors.join("\n")).toContain("Missing required configuration");

      const { fetchImpl } = happyFetch();
      const code = await runStagingSecurityCli({
        env: {
          STAGING_BASE_URL: CONFIG.baseUrl,
          SUPABASE_URL: CONFIG.supabaseUrl,
          SUPABASE_SERVICE_ROLE_KEY: CONFIG.serviceRoleKey,
        },
        argv: [`--evidence=${dir}`],
        fetchImpl,
        log: () => {},
        errorLog: (line) => errors.push(line),
      });
      expect(code).toBe(1);
      expect(errors.join("\n")).toContain("Could not write release evidence");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("workflow preserves failure signal and uploads retained evidence", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const source = readFileSync(join(root, ".github/workflows/staging-security-smoke.yml"), "utf8");
    expect(source).toContain("    environment: staging");
    expect(source).not.toMatch(/secrets\.SUPABASE_/);
    for (const secret of ["STAGING_BASE_URL", "STAGING_SUPABASE_URL", "STAGING_SUPABASE_SECRET_KEY"]) {
      expect(source).toContain(`secrets.${secret}`);
    }
    expect(source).toContain("set -o pipefail");
    expect(source).toContain("--evidence=docs/release-evidence/staging-security-smoke/latest/evidence.json");
    expect(source.match(/if:\s*always\(\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(source).toContain("path: docs/release-evidence/staging-security-smoke/latest/");
    expect(source).toContain("retention-days: 90");
  });

  it("workflow files or updates a failure issue with the run evidence", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const source = readFileSync(join(root, ".github/workflows/staging-security-smoke.yml"), "utf8");
    expect(source).toMatch(/issues:\s*write/);
    expect(source).toContain("if: failure()");
    expect(source).toContain("GH_TOKEN: ${{ github.token }}");
    expect(source).toContain("gh issue list --state open --search \"Staging security smoke failed in:title\"");
    expect(source).toContain("gh issue comment \"$existing\"");
    expect(source).toContain("gh issue create --title \"Staging security smoke failed\"");
    expect(source).toContain("actions/runs/$GITHUB_RUN_ID");
    expect(source).toContain("docs/release-evidence/staging-security-smoke/latest/evidence.json");
    expect(source).toContain("docs/release-evidence/staging-security-smoke/latest/smoke.log");
  });
});
