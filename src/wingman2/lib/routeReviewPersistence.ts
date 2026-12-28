import type { ProjectTopology } from "./projectTopology";
import {
  nonEmptyTemplateRouteReviewTopology,
  notifyTemplateRouteReview,
  reviewScope, scopedReviewKey, setReviewScope,
  readTemplateRouteReviewTopology,
  TEMPLATE_ROUTE_REVIEW_SYNC_META_KEY,
  templateRouteReviewStorageKey,
} from "./templateRouteReview";

const TEMPLATE_ROUTE_REVIEW_DELETE_QUEUE_KEY = "wingman:template-route-review:deletes:v1";
const TEMPLATE_ROUTE_REVIEW_SYNC_ENDPOINT = "/api/wingman/template-route-review/sync";

type TemplateRouteReviewSyncMeta = Record<string, { serverTimestamp?: string; dirty?: boolean }>;

const pendingPushes = new Map<string, Promise<void>>();
let deleteFlush: Promise<void> | null = null;

function readSyncMeta(): TemplateRouteReviewSyncMeta {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(scopedReviewKey(TEMPLATE_ROUTE_REVIEW_SYNC_META_KEY));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as TemplateRouteReviewSyncMeta : {};
  } catch {
    return {};
  }
}

function writeSyncMeta(meta: TemplateRouteReviewSyncMeta) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(scopedReviewKey(TEMPLATE_ROUTE_REVIEW_SYNC_META_KEY), JSON.stringify(meta));
  } catch {
    // Storage unavailable: the local cache is still the source for this view.
  }
}

function readDeleteQueue(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(scopedReviewKey(TEMPLATE_ROUTE_REVIEW_DELETE_QUEUE_KEY)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
  } catch {
    return [];
  }
}

function writeDeleteQueue(templateIds: string[]) {
  if (typeof window === "undefined") return;
  try {
    if (templateIds.length) window.localStorage.setItem(scopedReviewKey(TEMPLATE_ROUTE_REVIEW_DELETE_QUEUE_KEY), JSON.stringify(templateIds));
    else window.localStorage.removeItem(scopedReviewKey(TEMPLATE_ROUTE_REVIEW_DELETE_QUEUE_KEY));
  } catch {
    // Storage unavailable: the in-memory attempt still runs once.
  }
}

async function pushTemplateRouteReviewTopology(templateId: string, topology: ProjectTopology) {
  if (typeof fetch !== "function") return;
  const owner = reviewScope();
  if (!owner) return;
  const snapshot = JSON.stringify(topology);
  const baseServerTimestamp = readSyncMeta()[templateId]?.serverTimestamp;
  try {
    const response = await fetch(TEMPLATE_ROUTE_REVIEW_SYNC_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Wingman-Review-Scope": owner },
      credentials: "include",
      body: JSON.stringify({
        templateId,
        topology,
        ...(baseServerTimestamp ? { baseServerTimestamp } : {}),
      }),
    });
    const body = await response.json().catch(() => null);
    if (owner !== reviewScope()) return;
    if (response.status === 409) {
      // A newer timestamp is only valid for the matching server document.
      const remote = nonEmptyTemplateRouteReviewTopology(body?.topology);
      if (!remote || !body.serverTimestamp || JSON.stringify(readTemplateRouteReviewTopology(templateId)) !== snapshot) return;
      if (!window.confirm("Another editor changed this review. Replace your local edits with their saved review? Cancel keeps your edits on this device only.")) return;
      window.localStorage.setItem(templateRouteReviewStorageKey(templateId), JSON.stringify(remote));
      writeSyncMeta({ ...readSyncMeta(), [templateId]: { serverTimestamp: body.serverTimestamp, dirty: false } });
      notifyTemplateRouteReview(templateId);
      return;
    }
    if (!response.ok || !body?.ok || typeof body?.serverTimestamp !== "string") return;
    const latestMeta = readSyncMeta();
    const localSnapshot = JSON.stringify(readTemplateRouteReviewTopology(templateId));
    if (!localSnapshot) {
      delete latestMeta[templateId];
      writeSyncMeta(latestMeta);
      return;
    }
    writeSyncMeta({
      ...latestMeta,
      [templateId]: { serverTimestamp: body.serverTimestamp, dirty: localSnapshot !== snapshot },
    });
  } catch {
    // Offline or unavailable endpoint: the local cache remains authoritative.
  }
}

function scheduleTemplateRouteReviewPush(templateId: string, topology: ProjectTopology): Promise<void> {
  const owner = reviewScope();
  const previous = pendingPushes.get(scopedReviewKey(templateId));
  const run = (previous ?? Promise.resolve()).catch(() => undefined)
    .then(() => owner === reviewScope() ? pushTemplateRouteReviewTopology(templateId, topology) : undefined);
  const key = scopedReviewKey(templateId);
  pendingPushes.set(key, run);
  const cleanup = () => {
    if (pendingPushes.get(key) === run) pendingPushes.delete(key);
  };
  void run.then(cleanup, cleanup);
  return run;
}

async function flushPendingTemplateRouteReviewDeletes(): Promise<void> {
  const owner = reviewScope();
  if (!owner) return;
  if (deleteFlush) return deleteFlush;
  if (typeof fetch !== "function") return;
  deleteFlush = (async () => {
    const pending = readDeleteQueue();
    if (!pending.length) return;
    const remaining: string[] = [];
    for (const templateId of pending) {
      try {
        if (reviewScope() !== owner) return;
        const timestamp = readSyncMeta()[templateId]?.serverTimestamp;
        if (!timestamp || readTemplateRouteReviewTopology(templateId)) continue;
        const params = new URLSearchParams({ templateId, baseServerTimestamp: timestamp });
        const response = await fetch(`${TEMPLATE_ROUTE_REVIEW_SYNC_ENDPOINT}?${params.toString()}`, {
          method: "DELETE",
          headers: { "X-Wingman-Review-Scope": owner },
          credentials: "include",
        });
        if (reviewScope() !== owner) return;
        if (!response.ok && response.status !== 409) remaining.push(templateId);
        else if (!readTemplateRouteReviewTopology(templateId)) {
          const meta = readSyncMeta();
          delete meta[templateId];
          writeSyncMeta(meta);
        }
      } catch {
        remaining.push(templateId);
      }
    }
    if (reviewScope() !== owner) return;
    const queuedDuringFlush = readDeleteQueue().filter((templateId) => !pending.includes(templateId));
    writeDeleteQueue([...remaining, ...queuedDuringFlush]);
  })().finally(() => { deleteFlush = null; });
  return deleteFlush;
}

let sessionGeneration = 0;
if (typeof window !== "undefined") window.addEventListener("wingman:workspace-reset", () => { sessionGeneration++; });

export async function syncTemplateRouteReviewFromServer(templateId: string): Promise<ProjectTopology | null> {
  if (!templateId || typeof window === "undefined") return null;
  const generation = sessionGeneration;
  let owner = "";
  try {
    const response = await fetch("/api/wingman/auth/session", { credentials: "include", cache: "no-store" });
    const session = response.ok ? (await response.json()).session : null;
    if (session?.workspace?.id && session?.user?.id) {
      owner = encodeURIComponent(JSON.stringify([session.workspace.id, session.user.id]));
    }
  } catch { return readTemplateRouteReviewTopology(templateId); }
  if (generation !== sessionGeneration) return null;
  setReviewScope(owner);
  if (!owner) return readTemplateRouteReviewTopology(templateId);
  await flushPendingTemplateRouteReviewDeletes();
  if (owner !== reviewScope() || readDeleteQueue().includes(templateId)) return null;
  const local = readTemplateRouteReviewTopology(templateId);
  const meta = readSyncMeta()[templateId];
  if (local && (!meta || meta.dirty || !meta.serverTimestamp)) {
    const pending = pendingPushes.get(scopedReviewKey(templateId));
    if (pending) await pending;
    else await scheduleTemplateRouteReviewPush(templateId, local);
    return readTemplateRouteReviewTopology(templateId);
  }
  if (typeof fetch !== "function") return local;
  try {
    const params = new URLSearchParams({ templateId });
    const response = await fetch(`${TEMPLATE_ROUTE_REVIEW_SYNC_ENDPOINT}?${params.toString()}`, {
      credentials: "include",
      headers: { "X-Wingman-Review-Scope": owner },
    });
    if (owner !== reviewScope()) return null;
    if (!response.ok) return local;
    const body = await response.json().catch(() => null);
    if (owner !== reviewScope()) return null;
    if (!body?.ok) return local;
    const latestMeta = readSyncMeta()[templateId];
    if (latestMeta?.dirty) return readTemplateRouteReviewTopology(templateId);
    const currentLocal = readTemplateRouteReviewTopology(templateId);
    if (!body.topology) {
      if (currentLocal) {
        window.localStorage.removeItem(templateRouteReviewStorageKey(templateId));
        notifyTemplateRouteReview(templateId);
      }
      return null;
    }
    if (currentLocal && latestMeta?.serverTimestamp === body.serverTimestamp) return currentLocal;
    const serverTopology = nonEmptyTemplateRouteReviewTopology(body.topology);
    if (!serverTopology) return currentLocal;
    window.localStorage.setItem(templateRouteReviewStorageKey(templateId), JSON.stringify(serverTopology));
    writeSyncMeta({
      ...readSyncMeta(),
      [templateId]: { serverTimestamp: String(body.serverTimestamp ?? ""), dirty: false },
    });
    notifyTemplateRouteReview(templateId);
    return serverTopology;
  } catch {
    return local;
  }
}

export function deletePersistedTemplateRouteReview(templateId: string) {
  if (!templateId || typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(templateRouteReviewStorageKey(templateId));
  } catch {
    // Nothing to remove.
  }
  const meta = readSyncMeta();
  if (!reviewScope() || !meta[templateId]?.serverTimestamp) return;
  const queue = readDeleteQueue();
  if (!queue.includes(templateId)) writeDeleteQueue([...queue, templateId]);
  notifyTemplateRouteReview(templateId);
  const existingPush = pendingPushes.get(scopedReviewKey(templateId));
  if (existingPush) void existingPush.then(() => flushPendingTemplateRouteReviewDeletes(), () => flushPendingTemplateRouteReviewDeletes());
  else void flushPendingTemplateRouteReviewDeletes();
}
