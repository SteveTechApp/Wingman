import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const originalFetch = window.fetch;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function installWith(rawFetch: typeof fetch) {
  window.fetch = rawFetch;
  const { installCsrfFetch } = await import("./csrf");
  installCsrfFetch();
}

describe("CSRF fetch wrapper", () => {
  beforeEach(() => {
    vi.resetModules();
    delete (window as unknown as { __wingmanCsrfFetchInstalled?: boolean }).__wingmanCsrfFetchInstalled;
    document.cookie = "wingman_csrf=; Max-Age=0; path=/";
  });

  afterEach(() => {
    window.fetch = originalFetch;
    document.cookie = "wingman_csrf=; Max-Age=0; path=/";
    vi.restoreAllMocks();
  });

  it("refetches the token and retries once after a CSRF 403", async () => {
    document.cookie = "wingman_csrf=stale-token; path=/";
    let csrfFetches = 0;
    const rawFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/csrf") {
        csrfFetches += 1;
        document.cookie = "wingman_csrf=fresh-token; path=/";
        return jsonResponse({ ok: true, token: "fresh-token" });
      }
      const token = new Headers(init?.headers).get("X-CSRF-Token");
      if (token === "fresh-token") return jsonResponse({ ok: true, saved: true });
      return jsonResponse(
        { ok: false, error: "Invalid or missing CSRF token. Fetch /api/csrf and send the value in the X-CSRF-Token header." },
        403,
      );
    });
    await installWith(rawFetch as unknown as typeof fetch);

    const response = await window.fetch("/api/wingman/projects/project-1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Latest" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, saved: true });
    expect(csrfFetches).toBe(1);
    const requests = rawFetch.mock.calls.filter(([input]) => String(input) !== "/api/csrf");
    expect(requests).toHaveLength(2);
    expect(requests[0][1]?.method).toBe("PUT");
    expect(requests[1][1]?.method).toBe("PUT");
    expect(requests[1][1]?.body).toBe(requests[0][1]?.body);
    expect(new Headers(requests[0][1]?.headers).get("X-CSRF-Token")).toBe("stale-token");
    expect(new Headers(requests[1][1]?.headers).get("X-CSRF-Token")).toBe("fresh-token");
  });

  it("deduplicates the token refresh for concurrent rejected requests", async () => {
    document.cookie = "wingman_csrf=old-token; path=/";
    let csrfFetches = 0;
    let releaseRefresh!: () => void;
    const refreshGate = new Promise<void>((resolve) => { releaseRefresh = resolve; });
    const rawFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/csrf") {
        csrfFetches += 1;
        await refreshGate;
        return jsonResponse({ ok: true, token: "fresh-token" });
      }
      const token = new Headers(init?.headers).get("X-CSRF-Token");
      if (token === "fresh-token") return jsonResponse({ ok: true });
      return jsonResponse({ ok: false, error: "Invalid or missing CSRF token." }, 403);
    });
    await installWith(rawFetch as unknown as typeof fetch);

    const first = window.fetch("/api/wingman/projects/one", { method: "POST", body: "{}" });
    const second = window.fetch("/api/wingman/projects/two", { method: "POST", body: "{}" });
    await vi.waitFor(() => {
      const nonCsrfCalls = rawFetch.mock.calls.filter(([input]) => String(input) !== "/api/csrf");
      expect(nonCsrfCalls).toHaveLength(2);
      expect(csrfFetches).toBe(1);
    });
    releaseRefresh();

    const responses = await Promise.all([first, second]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(csrfFetches).toBe(1);
  });

  it("retries only once when the refreshed token is also rejected", async () => {
    document.cookie = "wingman_csrf=old-token; path=/";
    let csrfFetches = 0;
    const rawFetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/csrf") {
        csrfFetches += 1;
        return jsonResponse({ ok: true, token: `token-${csrfFetches}` });
      }
      return jsonResponse({ ok: false, error: "Invalid or missing CSRF token." }, 403);
    });
    await installWith(rawFetch as unknown as typeof fetch);

    const response = await window.fetch("/api/wingman/projects/project-1", { method: "POST", body: "{}" });

    expect(response.status).toBe(403);
    expect(csrfFetches).toBe(1);
    expect(rawFetch).toHaveBeenCalledTimes(3);
  });

  it("does not retry an ordinary authorization 403", async () => {
    document.cookie = "wingman_csrf=token-1; path=/";
    const rawFetch = vi.fn(async () => jsonResponse({ ok: false, error: "Forbidden." }, 403));
    await installWith(rawFetch as unknown as typeof fetch);

    const response = await window.fetch("/api/wingman/projects/project-1", { method: "DELETE" });

    expect(response.status).toBe(403);
    expect(rawFetch).toHaveBeenCalledTimes(1);
  });
});
