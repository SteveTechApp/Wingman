/**
 * API contract check — the CI pin for the declarative route table.
 *
 * Boots the REAL competitor-lookup server on a dedicated port (file-mode
 * store, no Supabase), then drives it over real HTTP:
 *
 *   1. Public surfaces answer with uniform envelopes and status codes.
 *   2. The permission gate is uniform: protected routes 401 without a session,
 *      admin-only routes 403 for a fresh sales session.
 *   3. A throwaway workspace signup issues a session cookie, and the authed
 *      surfaces keep the {ok:true} envelope contract.
 *   4. Business outcomes are status-code honest: resolveMatch no-match is a
 *      200 with ok:false, never a 400.
 *   5. Unknown routes fall through to the uniform 404 envelope.
 *
 * WINGMAN_DATA_DIR points the server's whole writable sandbox (runtime DBs,
 * approvals, live-lookup records) at a throwaway directory outside the repo,
 * so this check never writes into the working tree's data/ at all. Exit code
 * is non-zero on any contract violation, so CI fails loudly.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
// Distinct from check:workflow's 8899 so the two spawn-server checks can run
// side by side without colliding.
const port = 8898;
const base = `http://127.0.0.1:${port}`;
// Throwaway writable data root (gitignored .freebuff area). Wiped before the
// boot so every run seeds from the committed catalog afresh.
const throwawayDataDir = path.join(projectRoot, ".freebuff", "tmp", "api-contract-data");
fs.rmSync(throwawayDataDir, { recursive: true, force: true });

const errors = [];
const passed = [];

function assert(name, condition, detail) {
  if (condition) {
    passed.push(name);
    console.log(`  ✓ ${name}`);
  } else {
    errors.push(name);
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function waitForHealth() {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {
      // server not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("Backend health endpoint did not become ready.");
}

const csrfStates = new Map();
async function ensureCsrf(sessionCookie = "") {
  const key = String(sessionCookie || "");
  if (csrfStates.has(key)) return csrfStates.get(key);
  const response = await fetch(`${base}/api/csrf`, {
    headers: { accept: "application/json", ...(key ? { cookie: key } : {}) },
  });
  if (!response.ok) throw new Error(`[api-contract] /api/csrf returned HTTP ${response.status}.`);
  const data = await response.json();
  const csrfHeader = (response.headers.getSetCookie?.() || []).find((header) => header.startsWith("wingman_csrf="));
  const state = {
    token: String(data?.token ?? ""),
    cookie: csrfHeader ? csrfHeader.split(";")[0] : "",
  };
  if (!state.token) throw new Error("[api-contract] /api/csrf did not return a token.");
  csrfStates.set(key, state);
  return state;
}

async function request(pathname, { method = "GET", body, cookie } = {}) {
  const csrf = await ensureCsrf(cookie);
  const headers = { "Content-Type": "application/json", "X-CSRF-Token": csrf.token };
  const cookies = [csrf.cookie, cookie].filter(Boolean);
  if (cookies.length) headers.Cookie = cookies.join("; ");
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    // non-JSON responses (e.g. OPTIONS 204) leave json null
  }
  return {
    status: response.status,
    json,
    setCookie: response.headers.get("set-cookie"),
  };
}

const child = spawn(process.execPath, ["server/competitor-lookup-server.mjs"], {
  cwd: projectRoot,
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    NODE_ENV: "production",
    WINGMAN_ALLOW_LOCAL_INTELLIGENCE_DRAFT_BYPASS: "true",
    WINGMAN_SESSION_COOKIE_SECURE: "false",
    WINGMAN_STORAGE_MODE: "file",
    PORT: String(port),
    WINGMAN_UI_PORT: "3998",
    WINGMAN_DATA_DIR: throwawayDataDir,
  },
  stdio: "ignore",
  windowsHide: true,
});

try {
  await waitForHealth();

  // --- 1. Public surfaces: uniform envelopes, no session needed ---
  const health = await request("/api/health");
  assert(
    "GET /api/health → 200 {status:\"ok\"}",
    health.status === 200 && health.json?.status === "ok",
    `${health.status} ${JSON.stringify(health.json)?.slice(0, 120)}`,
  );

  const ready = await request("/api/ready");
  assert(
    "GET /api/ready → 200 {ready:true}",
    ready.status === 200 && ready.json?.ready === true,
    `${ready.status} ${JSON.stringify(ready.json)?.slice(0, 120)}`,
  );

  // --- 2. The permission gate is uniform: protected routes 401 without a session ---
  const unauthChecks = [
    ["POST", "/api/competitor/resolveMatch", { manufacturer: "Extron", model: "IN1608" }],
    ["POST", "/api/competitor-lookup", { brand: "Extron", sku: "IN1608", query: "Extron IN1608" }],
    ["POST", "/api/wingman/competitor-lookup", { brand: "Extron", sku: "IN1608", query: "Extron IN1608" }],
    ["POST", "/api/compare/match", { input: "Extron IN1608" }],
    ["GET", "/api/wingman/projects"],
    ["GET", "/api/intelligence/drafts"],
    ["GET", "/api/governance/live-research/queue"],
    ["GET", "/api/governance/competitor-decisions/queue"],
    ["POST", "/api/governance/competitor-decisions/override", { competitorManufacturer: "Extron", competitorSku: "IN1608" }],
  ];
  for (const [method, pathname, body] of unauthChecks) {
    const response = await request(pathname, { method, body });
    assert(
      `${method} ${pathname} → 401 {ok:false}`,
      response.status === 401 && response.json?.ok === false,
      `${response.status} ${JSON.stringify(response.json)?.slice(0, 120)}`,
    );
  }

  // --- 3. Unknown routes fall through to the uniform 404 envelope ---
  const missing = await request("/api/does-not-exist");
  assert(
    "GET /api/does-not-exist → 404 {ok:false, route}",
    missing.status === 404 && missing.json?.ok === false && typeof missing.json?.route === "string",
    `${missing.status} ${JSON.stringify(missing.json)?.slice(0, 120)}`,
  );

  // --- 4. Signup a throwaway workspace and capture the session cookie ---
  const email = `contract-${Date.now()}@wingman.test`;
  const signup = await request("/api/wingman/auth/signup", {
    method: "POST",
    body: { name: "Contract Test", company: "Contract Workspace", email, password: "contract-pass-123" },
  });
  assert(
    "POST /api/wingman/auth/signup → 200 {ok:true}",
    signup.status === 200 && signup.json?.ok === true,
    `${signup.status} ${JSON.stringify(signup.json)?.slice(0, 120)}`,
  );
  const cookie = (signup.setCookie || "").split(";")[0];
  assert(
    "signup issues a wingman_session cookie",
    cookie.startsWith("wingman_session="),
    signup.setCookie || "no set-cookie header",
  );

  const session = await request("/api/wingman/auth/session", { cookie });
  assert(
    "GET /api/wingman/auth/session → 200 {ok:true}",
    session.status === 200 && session.json?.ok === true,
    `${session.status} ${JSON.stringify(session.json)?.slice(0, 120)}`,
  );

  // --- 5. Authed envelope contracts ---
  const compare = await request("/api/compare/match", {
    method: "POST",
    body: { input: "Kramer VS-42H" },
    cookie,
  });
  assert(
    "POST /api/compare/match → 200 {ok:true, competitor, matches}",
    compare.status === 200 &&
      compare.json?.ok === true &&
      typeof compare.json?.competitor === "object" &&
      Array.isArray(compare.json?.matches),
    `${compare.status} ${JSON.stringify(compare.json)?.slice(0, 140)}`,
  );

  const analyze = await request("/api/compare/analyze?input=Kramer%20VS-42H", { cookie });
  assert(
    "GET /api/compare/analyze → 200 {ok:true, competitor}",
    analyze.status === 200 && analyze.json?.ok === true && typeof analyze.json?.competitor === "object",
    `${analyze.status} ${JSON.stringify(analyze.json)?.slice(0, 140)}`,
  );

  // Business outcome, not a client error: resolveMatch with empty input
  // returns the ok:false shape at 200 (the synthetic fallback can resolve
  // unknown models, so the no-match branch is forced with empty input).
  const noMatch = await request("/api/competitor/resolveMatch", {
    method: "POST",
    body: { manufacturer: "", model: "" },
    cookie,
  });
  assert(
    "POST /api/competitor/resolveMatch no-match → 200 {ok:false} (not 400)",
    noMatch.status === 200 && noMatch.json?.ok === false,
    `${noMatch.status} ${JSON.stringify(noMatch.json)?.slice(0, 140)}`,
  );

  // --- 6. Admin-only routes return the uniform 403 for a non-admin member ---
  // The signup user is the workspace OWNER (admin), so a real second member is
  // invited as "sales" and accepts, giving a session scoped to the workspace
  // without canManageWorkspace.
  const memberEmail = `member-${Date.now()}@wingman.test`;
  const invite = await request("/api/wingman/workspace/invitations", {
    method: "POST",
    body: { email: memberEmail, role: "sales" },
    cookie,
  });
  // The raw token is not exposed directly; it rides inside invitation.acceptUrl.
  const inviteAcceptUrl = invite.json?.invitation?.acceptUrl;
  const inviteToken = inviteAcceptUrl ? new URL(inviteAcceptUrl, base).searchParams.get("token") : null;
  assert(
    "POST /api/wingman/workspace/invitations → 200 {ok:true, invitation.acceptUrl}",
    invite.status === 200 && invite.json?.ok === true && typeof inviteToken === "string" && inviteToken.length > 0,
    `${invite.status} ${JSON.stringify(invite.json)?.slice(0, 160)}`,
  );

  const accept = await request("/api/wingman/invitations/accept", {
    method: "POST",
    body: { token: inviteToken, name: "Member Test", password: "member-pass-123" },
  });
  const memberCookie = (accept.setCookie || "").split(";")[0];
  assert(
    "POST /api/wingman/invitations/accept → 200 {ok:true} with a member session cookie",
    accept.status === 200 && accept.json?.ok === true && memberCookie.startsWith("wingman_session="),
    `${accept.status} ${JSON.stringify(accept.json)?.slice(0, 140)}`,
  );

  const adminOnly = await request("/api/governance/competitor-decisions/approve", {
    method: "POST",
    body: { manufacturer: "Extron", model: "IN1608" },
    cookie: memberCookie,
  });
  assert(
    "POST /api/governance/competitor-decisions/approve (sales member) → 403 {ok:false}",
    adminOnly.status === 403 && adminOnly.json?.ok === false,
    `${adminOnly.status} ${JSON.stringify(adminOnly.json)?.slice(0, 140)}`,
  );

  const memberOverride = await request("/api/governance/competitor-decisions/override", {
    method: "POST",
    body: {
      competitorManufacturer: "Extron",
      competitorSku: "IN1608",
      reviewer: "Member Test",
      evidenceUrl: "https://example.com/evidence",
      reviewedOverride: {
        decisionType: "review-required",
        wyrestormSku: null,
        reason: "Contract check",
      },
    },
    cookie: memberCookie,
  });
  assert(
    "POST /api/governance/competitor-decisions/override (sales member) → 403 {ok:false}",
    memberOverride.status === 403 && memberOverride.json?.ok === false,
    `${memberOverride.status} ${JSON.stringify(memberOverride.json)?.slice(0, 140)}`,
  );

  // The owner passes the admin permission gate and reaches override-specific
  // validation: reviewer + evidence are valid, but no override action is given.
  // The handler rejects this before any ledger read or write, so the committed
  // ledger file is never touched.
  const ownerOverrideValidation = await request("/api/governance/competitor-decisions/override", {
    method: "POST",
    body: {
      competitorManufacturer: "Extron",
      competitorSku: "IN1608",
      reviewer: "Contract Test",
      evidenceUrl: "https://example.com/evidence",
    },
    cookie,
  });
  assert(
    "POST /api/governance/competitor-decisions/override (owner, missing override action) → 400 {ok:false, error}",
    ownerOverrideValidation.status === 400 &&
      ownerOverrideValidation.json?.ok === false &&
      /structured reviewedOverride|clearReviewedOverride/i.test(String(ownerOverrideValidation.json?.error ?? "")),
    `${ownerOverrideValidation.status} ${JSON.stringify(ownerOverrideValidation.json)?.slice(0, 140)}`,
  );

  const anonymousProposalDecision = await request("/api/wingman/projects/contract-project/proposal-decision", {
    method: "POST",
    body: { expectedRevisionHash: "revision-1", decision: "approve", approvedBy: "Request Body Manager" },
  });
  assert(
    "POST proposal-decision (anonymous) → 401 {ok:false}",
    anonymousProposalDecision.status === 401 && anonymousProposalDecision.json?.ok === false,
    `${anonymousProposalDecision.status} ${JSON.stringify(anonymousProposalDecision.json)?.slice(0, 140)}`,
  );

  const memberProposalDecision = await request("/api/wingman/projects/contract-project/proposal-decision", {
    method: "POST",
    body: { expectedRevisionHash: "revision-1", decision: "approve", approvedBy: "Request Body Manager" },
    cookie: memberCookie,
  });
  assert(
    "POST proposal-decision (sales member) → 403 {ok:false}",
    memberProposalDecision.status === 403 && memberProposalDecision.json?.ok === false,
    `${memberProposalDecision.status} ${JSON.stringify(memberProposalDecision.json)?.slice(0, 140)}`,
  );

  // --- 7. Authed data surfaces keep the envelope contract ---
  const projects = await request("/api/wingman/projects", { cookie });
  assert(
    "GET /api/wingman/projects → 200 {ok:true}",
    projects.status === 200 && projects.json?.ok === true,
    `${projects.status} ${JSON.stringify(projects.json)?.slice(0, 140)}`,
  );

  const queue = await request("/api/governance/competitor-decisions/queue", { cookie });
  assert(
    "GET /api/governance/competitor-decisions/queue → 200 {ok:true}",
    queue.status === 200 && queue.json?.ok === true,
    `${queue.status} ${JSON.stringify(queue.json)?.slice(0, 140)}`,
  );

  const memberQueue = await request("/api/governance/competitor-decisions/queue", { cookie: memberCookie });
  assert(
    "GET /api/governance/competitor-decisions/queue (sales member) → 403 {ok:false}",
    memberQueue.status === 403 && memberQueue.json?.ok === false,
    `${memberQueue.status} ${JSON.stringify(memberQueue.json)?.slice(0, 140)}`,
  );
} finally {
  child.kill("SIGTERM");
}

if (errors.length) {
  console.error(`\n[api-contract] FAILED ${errors.length} of ${errors.length + passed.length} checks:`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`\n[api-contract] All ${passed.length} contract checks passed (server booted on :${port}, throwaway workspace, real HTTP).`);
