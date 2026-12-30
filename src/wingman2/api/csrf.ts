/**
 * Client-side CSRF wiring.
 *
 * Installs a thin wrapper around window.fetch that attaches the `X-CSRF-Token`
 * header to state-changing requests aimed at the Wingman API (`/api/*`). The
 * token is fetched from `GET /api/csrf` and cached (the server also sets a
 * readable `wingman_csrf` cookie used as a fallback).
 *
 * If a mutating request receives a CSRF 403, the wrapper refetches
 * `/api/csrf` and retries that request once with the fresh token. This keeps
 * saves working after token rotation or after another tab changes the cookie.
 *
 * The server guard is enabled by default, so mutating calls carry the token on
 * first use. When the server explicitly disables enforcement
 * (`WINGMAN_CSRF_ENFORCE=false`), the extra header is simply ignored.
 *
 * Call installCsrfFetch() once at app startup (see main.tsx).
 */

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const HEADER_NAME = "X-CSRF-Token";

let cachedToken = "";
let inflight: Promise<string> | null = null;

function readCsrfCookie(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)wingman_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

function fetchToken(rawFetch: typeof fetch): Promise<string> {
  if (!inflight) {
    inflight = rawFetch("/api/csrf", { credentials: "include", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { token?: string } | null) => {
        cachedToken = (data && typeof data.token === "string" ? data.token : "") || readCsrfCookie();
        return cachedToken;
      })
      .catch(() => {
        cachedToken = readCsrfCookie();
        return cachedToken;
      })
      .finally(() => {
        inflight = null;
      });
  }

  return inflight;
}

async function ensureToken(rawFetch: typeof fetch): Promise<string> {
  if (cachedToken) return cachedToken;

  const fromCookie = readCsrfCookie();
  if (fromCookie) {
    cachedToken = fromCookie;
    return cachedToken;
  }

  return fetchToken(rawFetch);
}

async function refreshToken(rawFetch: typeof fetch, rejectedToken: string): Promise<string> {
  // A concurrent request in this tab may already have stored the fresh token.
  if (cachedToken && cachedToken !== rejectedToken) return cachedToken;
  cachedToken = "";
  return fetchToken(rawFetch);
}

async function isCsrfRejection(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  try {
    const body = await response.clone().json() as { error?: unknown } | null;
    return typeof body?.error === "string" && /csrf token/i.test(body.error);
  } catch {
    return false;
  }
}

function describeRequest(
  input: RequestInfo | URL,
  init?: RequestInit,
): { method: string; isApi: boolean } {
  const method = String(
    init?.method ?? (input instanceof Request ? input.method : "GET"),
  ).toUpperCase();

  let raw: string;
  if (typeof input === "string") {
    raw = input;
  } else if (input instanceof URL) {
    raw = input.href;
  } else {
    raw = input.url;
  }

  let isApi = false;
  try {
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost";
    isApi = new URL(raw, origin).pathname.startsWith("/api/");
  } catch {
    isApi = false;
  }

  return { method, isApi };
}

function withToken(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  token: string,
  replace: boolean,
): RequestInit {
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined),
  );
  if (replace || !headers.has(HEADER_NAME)) headers.set(HEADER_NAME, token);
  return { ...init, headers, credentials: init?.credentials ?? "include" };
}

export function installCsrfFetch(): void {
  if (typeof window === "undefined" || typeof window.fetch !== "function") {
    return;
  }

  const flagged = window as unknown as { __wingmanCsrfFetchInstalled?: boolean };
  if (flagged.__wingmanCsrfFetchInstalled) {
    return;
  }
  flagged.__wingmanCsrfFetchInstalled = true;

  const rawFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let method = "GET";
    let isApi = false;
    try {
      ({ method, isApi } = describeRequest(input, init));
    } catch {
      // Never block a request because of CSRF wiring.
    }

    if (!isApi || !MUTATING_METHODS.has(method)) {
      return rawFetch(input as RequestInfo, init);
    }

    let requestInit = init;
    let sentToken = "";
    try {
      const token = await ensureToken(rawFetch);
      if (token) {
        requestInit = withToken(input, init, token, false);
        sentToken = new Headers(requestInit.headers).get(HEADER_NAME) ?? "";
      }
    } catch {
      // Never block a request because of CSRF wiring.
    }

    let retryInput = input;
    if (input instanceof Request) {
      try {
        retryInput = input.clone();
      } catch {
        retryInput = input;
      }
    }

    const response = await rawFetch(input as RequestInfo, requestInit);
    if (!(await isCsrfRejection(response))) return response;

    try {
      const token = await refreshToken(rawFetch, sentToken);
      if (!token) return response;
      return await rawFetch(retryInput as RequestInfo, withToken(input, requestInit, token, true));
    } catch {
      return response;
    }
  };
}
