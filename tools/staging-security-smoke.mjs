#!/usr/bin/env node
// Staging security smoke test for CSRF and shared rate limits.
//
// Run it against a deployed Supabase-backed staging API (directly or through
// the frontend proxy) after migration 016 is applied:
//
//   STAGING_BASE_URL=https://<staging-api-or-app> \
//   SUPABASE_URL=https://<ref>.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
//   npm run check:staging-security
//
// Add `--evidence=path/to/evidence.json` (or run the Staging security smoke
// workflow) to save a pass/fail release evidence record. The evidence records
// commit, run metadata, check results and host names, never secret values.
//
// The check has three parts:
//   1. GET /api/ready must report storageMode "supabase-tables" (the only mode
//      that uses the shared limiter).
//   2. CSRF: GET /api/csrf issues a token and cookie. A mutating request with
//      no token is rejected with 403, and the same request with the token and
//      cookie succeeds. Cross-origin login and a cross-site mutating request
//      with a valid token are also rejected with 403.
//   3. Shared rate limit: call the live `wingman_consume_rate_limit` RPC twice
//      with one unique probe key and p_max=1. The first call must succeed and
//      the second must be rejected; this proves the migration's function and
//      table are live. The probe row is deleted in a finally step.
//
// The service-role key is only used against Supabase directly, never logged.
// Exits 2 on missing configuration, 1 on a failed check.

import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

const STORAGE_MODE = "supabase-tables";
const PROBE_WINDOW_MS = 60_000;
const PROBE_MAX = 1;

function normalizeBaseUrl(value) {
  return String(value ?? "").trim().replace(/\/+$/, "");
}

function requireHttpUrl(value, label) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid URL.`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`${label} must start with https:// or http://.`);
  }
  return value;
}

export function resolveStagingSmokeConfig(env = process.env, argv = process.argv.slice(2)) {
  const argBaseUrl = argv.find((arg) => arg.startsWith("--base-url="))?.slice("--base-url=".length) ?? "";
  const baseUrl = normalizeBaseUrl(argBaseUrl || env.STAGING_BASE_URL);
  const supabaseUrl = normalizeBaseUrl(env.SUPABASE_URL);
  const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "").trim();
  const missing = [];
  if (!baseUrl) missing.push("STAGING_BASE_URL (or --base-url=...)");
  if (!supabaseUrl) missing.push("SUPABASE_URL");
  if (!serviceRoleKey) missing.push("SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY)");
  if (missing.length) {
    throw new Error(`Missing required configuration: ${missing.join(", ")}.`);
  }
  return {
    baseUrl: requireHttpUrl(baseUrl, "STAGING_BASE_URL"),
    supabaseUrl: requireHttpUrl(supabaseUrl, "SUPABASE_URL"),
    serviceRoleKey,
  };
}

function urlHost(value) {
  try {
    return new URL(value).host || null;
  } catch {
    return null;
  }
}

export function redactStagingSecretText(message, config = {}) {
  let text = String(message ?? "");
  for (const value of [config.serviceRoleKey, config.supabaseUrl, config.baseUrl]) {
    const secret = String(value ?? "").trim();
    if (secret) text = text.split(secret).join("[redacted]");
  }
  return text;
}

export function buildStagingSecurityEvidence({
  config = {},
  result = null,
  error = null,
  env = process.env,
  now = new Date(),
} = {}) {
  const status = error ? "fail" : "pass";
  const serverUrl = String(env.GITHUB_SERVER_URL || "").replace(/\/+$/, "");
  const repository = env.GITHUB_REPOSITORY || null;
  const runId = env.GITHUB_RUN_ID || null;
  return {
    schemaVersion: 1,
    check: "staging-security-smoke",
    status,
    generatedAt: now.toISOString(),
    commit: env.WINGMAN_RELEASE_COMMIT || env.GITHUB_SHA || null,
    repository,
    runId,
    runAttempt: env.GITHUB_RUN_ATTEMPT || null,
    runUrl: serverUrl && repository && runId ? `${serverUrl}/${repository}/actions/runs/${runId}` : null,
    event: env.GITHUB_EVENT_NAME || null,
    ref: env.GITHUB_REF || null,
    target: {
      stagingHost: urlHost(config.baseUrl),
      supabaseHost: urlHost(config.supabaseUrl),
    },
    result: error ? null : result,
    error: error ? redactStagingSecretText(error instanceof Error ? error.message : error, config) : null,
  };
}

export function writeStagingSecurityEvidence(evidencePath, evidence) {
  const target = String(evidencePath ?? "").trim();
  if (!target) throw new Error("An evidence output path is required.");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  return target;
}

export function normalizeSharedRateLimitResult(data) {
  let value = data;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object" || typeof value.ok !== "boolean") return null;
  const remaining = Number(value.remaining);
  const retryAfterMs = Number(value.retry_after_ms ?? value.retryAfterMs ?? 0);
  if (!Number.isFinite(remaining) || !Number.isFinite(retryAfterMs)) return null;
  return {
    ok: value.ok,
    remaining: Math.max(0, Math.trunc(remaining)),
    retryAfterMs: Math.max(0, Math.ceil(retryAfterMs)),
  };
}

function getSetCookies(headers) {
  if (typeof headers?.getSetCookie === "function") return headers.getSetCookie();
  const single = headers?.get?.("set-cookie");
  return single ? [single] : [];
}

async function readResponse(response) {
  const text = await response.text();
  if (!text) return { json: null, text };
  try {
    return { json: JSON.parse(text), text };
  } catch {
    return { json: null, text };
  }
}

function supabaseHeaders(serviceRoleKey, extra = {}) {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function checkReady({ baseUrl, fetchImpl, log }) {
  const response = await fetchImpl(`${baseUrl}/api/ready`, { headers: { Accept: "application/json" } });
  const { json, text } = await readResponse(response);
  if (response.status !== 200) {
    throw new Error(`GET /api/ready returned HTTP ${response.status}: ${text.slice(0, 200)}`);
  }
  if (json?.ready !== true) {
    throw new Error(`GET /api/ready did not report ready:true (${text.slice(0, 200)}).`);
  }
  if (json.storageMode !== STORAGE_MODE) {
    throw new Error(
      `Staging storageMode is "${json.storageMode ?? "missing"}", expected "${STORAGE_MODE}". ` +
        "Shared rate limits are only used with WINGMAN_STORAGE_MODE=supabase-tables.",
    );
  }
  log(`[staging-security] ready: storageMode=${json.storageMode}`);
}

async function checkCsrf({ baseUrl, fetchImpl, log }) {
  const https = baseUrl.startsWith("https://");
  const issued = await fetchImpl(`${baseUrl}/api/csrf`, { headers: { Accept: "application/json" } });
  const { json: issuedJson, text: issuedText } = await readResponse(issued);
  if (issued.status !== 200) {
    throw new Error(`GET /api/csrf returned HTTP ${issued.status}: ${issuedText.slice(0, 200)}`);
  }
  const token = typeof issuedJson?.token === "string" ? issuedJson.token : "";
  if (!/^[a-f0-9]{32,}$/i.test(token)) {
    throw new Error("GET /api/csrf did not return a valid hex token.");
  }
  const csrfCookie = getSetCookies(issued.headers).find((cookie) => cookie.startsWith("wingman_csrf="));
  if (!csrfCookie) throw new Error("GET /api/csrf did not set the wingman_csrf cookie.");
  const cookiePair = csrfCookie.split(";")[0];
  if (cookiePair !== `wingman_csrf=${token}`) {
    throw new Error("The wingman_csrf cookie does not match the token returned in the body.");
  }
  if (/;\s*httponly(?:;|$)/i.test(csrfCookie)) {
    throw new Error("The wingman_csrf cookie is HttpOnly; the SPA must be able to read it.");
  }
  if (https && !/;\s*secure(?:;|$)/i.test(csrfCookie)) {
    throw new Error("The wingman_csrf cookie is missing Secure on an HTTPS staging URL.");
  }
  if (https && !/;\s*samesite=strict(?:;|$)/i.test(csrfCookie)) {
    throw new Error("The wingman_csrf cookie must use SameSite=Strict on HTTPS staging.");
  }

  const postLogout = (headers) => fetchImpl(`${baseUrl}/api/wingman/auth/logout`, {
    method: "POST",
    headers: { Accept: "application/json", ...headers },
  });

  const rejected = await postLogout({});
  const { json: rejectedJson, text: rejectedText } = await readResponse(rejected);
  if (rejected.status !== 403) {
    throw new Error(`CSRF check failed: POST /api/wingman/auth/logout without a token returned HTTP ${rejected.status}, expected 403 (${rejectedText.slice(0, 200)}).`);
  }
  if (!/CSRF token/i.test(String(rejectedJson?.error ?? ""))) {
    throw new Error("CSRF check failed: the 403 response did not mention the missing CSRF token.");
  }

  const mismatched = await postLogout({
    Cookie: cookiePair,
    "X-CSRF-Token": token === "0".repeat(token.length) ? "1".repeat(token.length) : "0".repeat(token.length),
  });
  const { json: mismatchedJson, text: mismatchedText } = await readResponse(mismatched);
  if (mismatched.status !== 403) {
    throw new Error(`CSRF check failed: POST with a mismatched token returned HTTP ${mismatched.status}, expected 403 (${mismatchedText.slice(0, 200)}).`);
  }
  if (!/CSRF token/i.test(String(mismatchedJson?.error ?? ""))) {
    throw new Error("CSRF check failed: the mismatched-token 403 response did not mention the CSRF token.");
  }

  const accepted = await postLogout({
    Cookie: cookiePair,
    "X-CSRF-Token": token,
  });
  const { json: acceptedJson, text: acceptedText } = await readResponse(accepted);
  if (accepted.status !== 200 || acceptedJson?.ok !== true) {
    throw new Error(`CSRF check failed: POST with the issued token returned HTTP ${accepted.status} ${acceptedText.slice(0, 200)}.`);
  }

  const crossOriginLogin = await fetchImpl(`${baseUrl}/api/wingman/auth/login`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Origin: "https://evil.example",
    },
    body: JSON.stringify({ email: "staging-smoke@example.com", password: "not-a-real-password" }),
  });
  const { json: loginJson, text: loginText } = await readResponse(crossOriginLogin);
  if (crossOriginLogin.status !== 403) {
    throw new Error(`CSRF check failed: cross-origin login returned HTTP ${crossOriginLogin.status}, expected 403 (${loginText.slice(0, 200)}).`);
  }
  if (!/origin/i.test(String(loginJson?.error ?? ""))) {
    throw new Error("CSRF check failed: the cross-origin login 403 response did not mention the origin.");
  }

  const crossSiteWrite = await postLogout({
    Cookie: cookiePair,
    "X-CSRF-Token": token,
    "Sec-Fetch-Site": "cross-site",
  });
  const { json: crossSiteJson, text: crossSiteText } = await readResponse(crossSiteWrite);
  if (crossSiteWrite.status !== 403) {
    throw new Error(`CSRF check failed: cross-site POST with a valid token returned HTTP ${crossSiteWrite.status}, expected 403 (${crossSiteText.slice(0, 200)}).`);
  }
  if (!/cross-site/i.test(String(crossSiteJson?.error ?? ""))) {
    throw new Error("CSRF check failed: the cross-site 403 response did not mention cross-site requests.");
  }
  log("[staging-security] csrf: missing and mismatched tokens, cross-origin login, and cross-site writes rejected with 403; issued token accepted with 200");
}

async function consumeSharedRateLimit({ supabaseUrl, serviceRoleKey, fetchImpl, probeKey }) {
  const response = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/wingman_consume_rate_limit`, {
    method: "POST",
    headers: supabaseHeaders(serviceRoleKey),
    body: JSON.stringify({
      p_key: probeKey,
      p_window_ms: PROBE_WINDOW_MS,
      p_max: PROBE_MAX,
    }),
  });
  const { json, text } = await readResponse(response);
  if (response.status !== 200) {
    throw new Error(
      `wingman_consume_rate_limit RPC returned HTTP ${response.status}: ${text.slice(0, 200)}. ` +
        "Apply migration 016 to staging before relying on shared rate limits.",
    );
  }
  const result = normalizeSharedRateLimitResult(json);
  if (!result) throw new Error(`wingman_consume_rate_limit returned an invalid result: ${text.slice(0, 200)}`);
  return result;
}

export async function runStagingSecuritySmoke({
  baseUrl,
  supabaseUrl,
  serviceRoleKey,
  fetchImpl = fetch,
  log = console.log,
  probeKey = `staging-smoke:${Date.now()}:${randomBytes(8).toString("hex")}`,
} = {}) {
  const config = {
    baseUrl: requireHttpUrl(normalizeBaseUrl(baseUrl), "STAGING_BASE_URL"),
    supabaseUrl: requireHttpUrl(normalizeBaseUrl(supabaseUrl), "SUPABASE_URL"),
    serviceRoleKey: String(serviceRoleKey ?? "").trim(),
  };
  if (!config.serviceRoleKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) is required.");

  let checkError = null;
  let result = null;
  let probeAttempted = false;
  try {
    await checkReady({ ...config, fetchImpl, log });
    await checkCsrf({ ...config, fetchImpl, log });

    probeAttempted = true;
    const first = await consumeSharedRateLimit({ ...config, fetchImpl, probeKey });
    if (first.ok !== true || first.remaining !== 0) {
      throw new Error(`First shared rate-limit consume should succeed with remaining 0, got ${JSON.stringify(first)}.`);
    }
    const second = await consumeSharedRateLimit({ ...config, fetchImpl, probeKey });
    if (second.ok !== false || second.remaining !== 0 || second.retryAfterMs <= 0) {
      throw new Error(`Second shared rate-limit consume should be rejected with a retry delay, got ${JSON.stringify(second)}.`);
    }
    result = {
      ready: { storageMode: STORAGE_MODE },
      csrf: {
        rejectedWithoutToken: 403,
        rejectedWithMismatchedToken: 403,
        rejectedCrossOriginLogin: 403,
        rejectedCrossSiteWrite: 403,
        acceptedWithToken: 200,
      },
      rateLimit: { first, second },
    };
    log(`[staging-security] shared rate limit: first consume ok; second rejected (retry ${second.retryAfterMs} ms)`);
  } catch (error) {
    checkError = error;
  }

  if (probeAttempted) {
    try {
      const cleanup = await fetchImpl(
        `${config.supabaseUrl}/rest/v1/wingman_rate_limit_buckets?bucket_key=eq.${encodeURIComponent(probeKey)}`,
        {
          method: "DELETE",
          headers: supabaseHeaders(config.serviceRoleKey, { Prefer: "return=minimal" }),
        },
      );
      if (cleanup.status !== 204 && cleanup.status !== 200) {
        const { text } = await readResponse(cleanup);
        throw new Error(`HTTP ${cleanup.status}: ${text.slice(0, 200)}`);
      }
    } catch (cleanupError) {
      const message = `Probe cleanup failed for ${probeKey}: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`;
      if (checkError) {
        throw new Error(`${checkError instanceof Error ? checkError.message : String(checkError)} ${message}`);
      }
      throw new Error(message);
    }
  }

  if (checkError) throw checkError;
  log("[staging-security] PASS - CSRF enforcement and shared rate-limit storage are live on staging.");
  return result;
}

export async function runStagingSecurityCli({
  env = process.env,
  argv = process.argv.slice(2),
  fetchImpl = fetch,
  log = console.log,
  errorLog = console.error,
  now = () => new Date(),
} = {}) {
  const evidencePath = argv.find((arg) => arg.startsWith("--evidence="))?.slice("--evidence=".length) ?? "";
  let config;
  try {
    config = resolveStagingSmokeConfig(env, argv);
  } catch (error) {
    errorLog(`[staging-security] ${error instanceof Error ? error.message : String(error)}`);
    errorLog("Usage: STAGING_BASE_URL=https://<staging> SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<key> node tools/staging-security-smoke.mjs [--evidence=path]");
    return 2;
  }

  const writeEvidence = (payload) => {
    if (!evidencePath) return true;
    try {
      writeStagingSecurityEvidence(evidencePath, payload);
      return true;
    } catch (writeError) {
      errorLog(`[staging-security] Could not write release evidence: ${writeError instanceof Error ? writeError.message : String(writeError)}`);
      return false;
    }
  };

  try {
    const result = await runStagingSecuritySmoke({ ...config, fetchImpl, log });
    if (!writeEvidence(buildStagingSecurityEvidence({ config, result, env, now: now() }))) return 1;
    return 0;
  } catch (error) {
    const message = redactStagingSecretText(error instanceof Error ? error.message : error, config);
    writeEvidence(buildStagingSecurityEvidence({ config, error, env, now: now() }));
    errorLog(`[staging-security] FAIL - ${message}`);
    return 1;
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exitCode = await runStagingSecurityCli();
