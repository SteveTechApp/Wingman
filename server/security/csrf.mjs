/**
 * Stateless double-submit CSRF protection.
 *
 * Design:
 *  - GET /api/csrf issues a random token in a readable (non-HttpOnly) cookie
 *    `wingman_csrf` and also returns it in the JSON body.
 *  - The browser client echoes that token in the `X-CSRF-Token` header on every
 *    state-changing request. The server checks the header equals the cookie.
 *  - This is defence-in-depth on top of the SameSite=Strict session cookie,
 *    which already blocks cross-site cookie use in production.
 *
 * SAFETY: enforcement is ON by default. Set `WINGMAN_CSRF_ENFORCE=false` (or
 * `0`, `off`, `no`) only as an explicit escape hatch for local tests or a
 * temporary rollback. Every state-changing API request must carry a token
 * that matches the `wingman_csrf` cookie.
 */

import crypto from "node:crypto";

const COOKIE_NAME = "wingman_csrf";
const HEADER_NAME = "x-csrf-token"; // Node lower-cases request header names
const TOKEN_TTL_SECONDS = Number(process.env.WINGMAN_CSRF_TTL_SECONDS || 12 * 60 * 60);

const COOKIE_SECURE = !["0", "false", "off", "no"].includes(
  String(
    process.env.WINGMAN_SESSION_COOKIE_SECURE ??
      (process.env.NODE_ENV === "production" ? "true" : "false"),
  ).toLowerCase(),
);

const COOKIE_SAMESITE = (() => {
  const value = String(
    process.env.WINGMAN_SESSION_COOKIE_SAMESITE ??
      (process.env.NODE_ENV === "production" ? "Strict" : "Lax"),
  ).trim();
  return ["Strict", "Lax", "None"].includes(value) ? value : "Lax";
})();

const DISABLED_VALUES = new Set(["0", "false", "off", "no"]);

/** Whether CSRF checks are actively enforced. Default: true unless explicitly disabled. */
export const CSRF_ENFORCE = !DISABLED_VALUES.has(
  String(process.env.WINGMAN_CSRF_ENFORCE ?? "").trim().toLowerCase(),
);

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Paths exempt from the CSRF token (token bootstrap + unauthenticated auth entry points). */
const EXEMPT_PATHS = new Set([
  "/api/csrf",
  "/api/wingman/auth/login",
  "/api/wingman/auth/signup",
]);

/** Exempt auth paths still validate Origin/Referer when a browser sends one. */
const AUTH_ORIGIN_PATHS = new Set([
  "/api/wingman/auth/login",
  "/api/wingman/auth/signup",
]);

export function mintCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

function readCookie(req, name) {
  const header = typeof req?.headers?.cookie === "string" ? req.headers.cookie : "";
  if (!header) return "";

  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      return part.slice(index + 1).trim();
    }
  }
  return "";
}

export function buildCsrfCookie(token) {
  const parts = [
    `${COOKIE_NAME}=${token}`,
    "Path=/",
    `Max-Age=${TOKEN_TTL_SECONDS}`,
    `SameSite=${COOKIE_SAMESITE}`,
  ];
  if (COOKIE_SECURE) parts.push("Secure");
  // Intentionally NOT HttpOnly: the SPA must read it to echo in the header.
  return parts.join("; ");
}

function tokensMatch(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length === 0 || a.length !== b.length) {
    return false;
  }
  try {
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

function headerValue(req, name) {
  const value = req?.headers?.[name];
  if (Array.isArray(value)) return String(value[0] ?? "").trim();
  return typeof value === "string" ? value.trim() : "";
}

function normalizeOrigin(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw.toLowerCase() === "null") return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.origin.toLowerCase();
  } catch {
    return "";
  }
}

function allowedAuthOrigins(req, url) {
  const allowed = new Set();
  const add = (value) => {
    const origin = normalizeOrigin(value);
    if (origin) allowed.add(origin);
  };
  add(process.env.WINGMAN_CORS_ALLOW_ORIGIN);
  if (url?.origin) add(url.origin);

  const forwardedHost = headerValue(req, "x-forwarded-host").split(",")[0].trim();
  const host = forwardedHost || headerValue(req, "host");
  if (host) {
    const forwardedProto = headerValue(req, "x-forwarded-proto").split(",")[0].trim().toLowerCase();
    const proto = forwardedProto === "https" || forwardedProto === "http"
      ? forwardedProto
      : req?.socket?.encrypted || url?.protocol === "https:"
        ? "https"
        : "http";
    add(`${proto}://${host}`);
  }
  return allowed;
}

/**
 * Fetch Metadata check for every state-changing API request. Browsers send
 * Sec-Fetch-Site even when privacy settings strip Origin and Referer, so a
 * cross-site request is rejected before the CSRF or auth origin checks. A
 * missing header stays allowed for non-browser clients and older browsers.
 */
export function enforceFetchMetadata(req, res, sendJson) {
  const raw = req?.headers?.["sec-fetch-site"];
  const values = (Array.isArray(raw) ? raw : [raw]).flatMap((value) =>
    typeof value === "string" ? value.split(",") : [],
  );
  const crossSite = values.some((value) => value.trim().toLowerCase() === "cross-site");
  if (!crossSite) return true;

  sendJson(res, 403, {
    ok: false,
    error: "Cross-site requests are not allowed.",
  });
  return false;
}

/**
 * Origin check for token-exempt login/signup. Browsers send Origin (and
 * Referer) on these POSTs, so a different site cannot sign the rep in as the
 * attacker. Requests with neither header are allowed for first sign-in and
 * non-browser clients.
 */
export function enforceAuthOrigin(req, res, url, sendJson) {
  const originHeader = headerValue(req, "origin");
  const refererHeader = headerValue(req, "referer");
  if (!originHeader && !refererHeader) return true;

  let candidate = "";
  if (originHeader) {
    candidate = normalizeOrigin(originHeader);
  } else {
    try {
      candidate = normalizeOrigin(new URL(refererHeader).origin);
    } catch {
      candidate = "";
    }
  }

  if (candidate && allowedAuthOrigins(req, url).has(candidate)) return true;

  sendJson(res, 403, {
    ok: false,
    error: "Request origin is not allowed.",
  });
  return false;
}

/** GET /api/csrf — issue a token cookie and return it in the body. */
export function issueCsrf(req, res, sendJson) {
  const token = mintCsrfToken();
  res.setHeader("Set-Cookie", buildCsrfCookie(token));
  sendJson(res, 200, { ok: true, token, header: "X-CSRF-Token" });
}

/**
 * Guard for state-changing requests. Returns true if the request may proceed;
 * if it returns false it has already sent a 403 response.
 */
export function enforceCsrf(req, res, url, sendJson) {
  const method = String(req?.method || "GET").toUpperCase();
  if (!MUTATING_METHODS.has(method)) return true;
  if (!enforceFetchMetadata(req, res, sendJson)) return false;
  if (url && AUTH_ORIGIN_PATHS.has(url.pathname)) {
    return enforceAuthOrigin(req, res, url, sendJson);
  }
  if (!CSRF_ENFORCE) return true;
  if (url && EXEMPT_PATHS.has(url.pathname)) return true;

  const cookieToken = readCookie(req, COOKIE_NAME);
  const headerToken = req?.headers?.[HEADER_NAME];
  const headerValue = Array.isArray(headerToken) ? headerToken[0] : headerToken;

  if (tokensMatch(cookieToken, headerValue)) return true;

  sendJson(res, 403, {
    ok: false,
    error: "Invalid or missing CSRF token. Fetch /api/csrf and send the value in the X-CSRF-Token header.",
  });
  return false;
}
