import { describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "./rate-limit-store.mjs";

describe("rate-limit-store", () => {
  it("limits in memory and expires buckets after the window", async () => {
    let now = 1_000;
    const limiter = createRateLimiter({ namespace: "test", windowMs: 5_000, maxRequests: 2, now: () => now });
    expect(await limiter.consume("client-a")).toMatchObject({ ok: true, remaining: 1, shared: false });
    expect(await limiter.consume("client-a")).toMatchObject({ ok: true, remaining: 0, shared: false });
    expect(await limiter.consume("client-a")).toMatchObject({ ok: false, remaining: 0, retryAfterMs: 5_000, shared: false });
    now += 5_001;
    expect(await limiter.consume("client-a")).toMatchObject({ ok: true, remaining: 1 });
  });

  it("uses the shared Supabase RPC with a hashed key and reports its decision", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ok: true, remaining: 4, retry_after_ms: 0 },
      error: null,
    });
    const limiter = createRateLimiter({
      namespace: "auth",
      windowMs: 60_000,
      maxRequests: 5,
      getSharedClient: () => ({ rpc }),
    });
    expect(await limiter.consume("login:192.0.2.10")).toEqual({
      ok: true,
      remaining: 4,
      retryAfterMs: 0,
      shared: true,
    });
    expect(rpc).toHaveBeenCalledWith("wingman_consume_rate_limit", {
      p_key: expect.stringMatching(/^auth:[a-f0-9]{64}$/),
      p_window_ms: 60_000,
      p_max: 5,
    });
    expect(rpc.mock.calls[0][1].p_key).not.toContain("192.0.2.10");
  });

  it("falls back to memory and reports the error when the shared RPC fails", async () => {
    const onSharedError = vi.fn();
    const limiter = createRateLimiter({
      namespace: "lookup",
      windowMs: 5_000,
      maxRequests: 1,
      getSharedClient: () => ({ rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "offline" } }) }),
      onSharedError,
    });
    expect(await limiter.consume("adapter")).toMatchObject({ ok: true, shared: false });
    expect(await limiter.consume("adapter")).toMatchObject({ ok: false, shared: false });
    expect(onSharedError).toHaveBeenCalledTimes(2);
  });
});
