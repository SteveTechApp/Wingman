import crypto from "node:crypto";

/**
 * Rate-limit buckets shared across server instances through the
 * `wingman_consume_rate_limit` Supabase RPC when storage is Supabase-backed.
 *
 * Local/file storage keeps buckets in process memory. If the shared RPC is
 * unavailable or fails, the limiter falls back to its in-memory buckets after
 * reporting the error, so a database outage cannot silently disable limits on
 * the instance that is serving traffic.
 */

function sharedBucketKey(namespace, key) {
  const digest = crypto.createHash("sha256").update(`${namespace}:${key}`).digest("hex");
  return `${namespace}:${digest}`;
}

function normalizeSharedResult(data) {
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
  return {
    ok: value.ok,
    remaining: Number.isFinite(remaining) ? Math.max(0, Math.trunc(remaining)) : 0,
    retryAfterMs: Number.isFinite(retryAfterMs) ? Math.max(0, Math.ceil(retryAfterMs)) : 0,
    shared: true,
  };
}

export function createRateLimiter({
  namespace,
  windowMs,
  maxRequests,
  bucketLimit = 10_000,
  getSharedClient = () => null,
  onSharedError = null,
  now = () => Date.now(),
}) {
  if (!namespace) throw new Error("Rate limiter requires a namespace.");
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new Error("Rate limiter requires a positive windowMs.");
  if (!Number.isFinite(maxRequests) || maxRequests <= 0) throw new Error("Rate limiter requires a positive maxRequests.");

  const buckets = new Map();
  let nextPruneAt = 0;

  function reset() {
    buckets.clear();
    nextPruneAt = 0;
  }

  function consumeMemory(key) {
    const nowMs = now();
    if (nowMs >= nextPruneAt) {
      for (const [candidate, bucket] of buckets) {
        if (nowMs - bucket.windowStart >= windowMs) buckets.delete(candidate);
      }
      nextPruneAt = nowMs + windowMs;
    }

    const current = buckets.get(key);
    if (!current || nowMs - current.windowStart >= windowMs) {
      if (!current && buckets.size >= bucketLimit) {
        return { ok: false, remaining: 0, retryAfterMs: windowMs, shared: false };
      }
      buckets.set(key, { windowStart: nowMs, count: 1 });
      return {
        ok: true,
        remaining: Math.max(0, maxRequests - 1),
        retryAfterMs: 0,
        shared: false,
      };
    }

    if (current.count >= maxRequests) {
      return {
        ok: false,
        remaining: 0,
        retryAfterMs: Math.max(0, current.windowStart + windowMs - nowMs),
        shared: false,
      };
    }

    current.count += 1;
    buckets.set(key, current);
    return {
      ok: true,
      remaining: Math.max(0, maxRequests - current.count),
      retryAfterMs: 0,
      shared: false,
    };
  }

  async function consume(key) {
    const localKey = `${namespace}:${String(key ?? "")}`;
    let client = null;
    try {
      client = typeof getSharedClient === "function" ? getSharedClient() : getSharedClient;
    } catch (error) {
      if (onSharedError) onSharedError(error);
    }

    if (client && typeof client.rpc === "function") {
      try {
        const { data, error } = await client.rpc("wingman_consume_rate_limit", {
          p_key: sharedBucketKey(namespace, String(key ?? "")),
          p_window_ms: Math.trunc(windowMs),
          p_max: Math.trunc(maxRequests),
        });
        if (error) throw new Error(error.message || "Shared rate-limit RPC failed.");
        const result = normalizeSharedResult(data);
        if (!result) throw new Error("Shared rate-limit RPC returned an invalid result.");
        return result;
      } catch (error) {
        if (onSharedError) onSharedError(error);
      }
    }

    return consumeMemory(localKey);
  }

  return { consume, reset };
}
