import { createDefaultProjectStore } from "../model/projectDefaults";
import type { ProjectStoreSnapshot } from "../model/projectTypes";
import { decodeProjectStore } from "./projectCodecs";
import { createIndexedDbProjectCacheAdapter, createProjectCache, type ProjectCache, type ProjectCacheScope } from "./projectCache";
import { PROJECT_STORE_EVENT } from "../../../lib/projectStoreEvents";

export { PROJECT_STORE_EVENT };
export const PROJECT_STORE_KEY = "wingman-project-store-v1";
export const PROJECT_STORE_CORRUPT_KEY = `${PROJECT_STORE_KEY}.corrupt-backup`;
export const PROJECT_STORE_CORRUPT_BLOCKED_MESSAGE = "Saved project data is corrupt and could not be backed up. New saves are blocked to protect the stored copy.";

export interface ProjectRepository {
  read(): ProjectStoreSnapshot;
  write(snapshot: ProjectStoreSnapshot): ProjectStoreSnapshot | undefined;
  subscribe(listener: () => void): () => void;
  reset(): void;
  initializeScope?(scope: ProjectCacheScope): Promise<void>;
  releaseScope?(): void;
}

function defaultSnapshot() {
  return createDefaultProjectStore();
}

let activeScope: { cache: ProjectCache; snapshot: ProjectStoreSnapshot } | null = null;
let scopeRevision = 0;
let cacheQueue = Promise.resolve();
let blockedCorruptSnapshot: ProjectStoreSnapshot | null = null;

/**
 * Keep the unreadable browser store before recovering. The raw text moves to a
 * separate key so a later save cannot overwrite the only recoverable copy.
 * When the backup itself cannot be written, saves are blocked instead.
 */
function quarantineCorruptStore(raw: string): ProjectStoreSnapshot {
  try {
    const backupKey = window.localStorage.getItem(PROJECT_STORE_CORRUPT_KEY) === null
      ? PROJECT_STORE_CORRUPT_KEY
      : `${PROJECT_STORE_CORRUPT_KEY}-${Date.now()}`;
    window.localStorage.setItem(backupKey, raw);
    window.localStorage.removeItem(PROJECT_STORE_KEY);
    return defaultSnapshot();
  } catch {
    const snapshot = defaultSnapshot();
    blockedCorruptSnapshot = {
      ...snapshot,
      syncStatus: {
        state: "error",
        message: PROJECT_STORE_CORRUPT_BLOCKED_MESSAGE,
        updatedAt: new Date().toISOString(),
      },
    };
    return blockedCorruptSnapshot;
  }
}

function queueCacheWork(work: () => Promise<void>) {
  const pending = cacheQueue.then(work);
  cacheQueue = pending.catch(() => undefined);
  return pending;
}

function notifyStore() {
  window.dispatchEvent(new CustomEvent(PROJECT_STORE_EVENT));
}

async function initializeScope(scope: ProjectCacheScope) {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") return;
  const revision = ++scopeRevision;
  await queueCacheWork(async () => {
    if (revision !== scopeRevision) return;
    const cache = createProjectCache(scope, createIndexedDbProjectCacheAdapter());
    await cache.migrateLegacySnapshot(window.localStorage);
    const index = await cache.readIndex();
    const projects = (await Promise.all(index.projectIds.map((id) => cache.readProject(id))))
      .filter((project): project is NonNullable<typeof project> => Boolean(project));
    if (revision !== scopeRevision) return;
    activeScope = { cache, snapshot: decodeProjectStore({ ...index, projects }) };
    notifyStore();
  });
}

export const projectRepository: ProjectRepository = {
  read() {
    if (typeof window === "undefined") return defaultSnapshot();
    if (activeScope) return activeScope.snapshot;
    if (blockedCorruptSnapshot) return blockedCorruptSnapshot;

    try {
      const raw = window.localStorage.getItem(PROJECT_STORE_KEY);
      if (!raw) return defaultSnapshot();
      let parsed: ProjectStoreSnapshot;
      let normalized: ProjectStoreSnapshot;
      try {
        const candidate = JSON.parse(raw) as unknown;
        if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
          throw new Error("Invalid project store shape.");
        }
        const projects = (candidate as { projects?: unknown }).projects;
        // `projects: null` is an older empty-store shape and stays readable.
        if ((projects !== null && !Array.isArray(projects)) || (Array.isArray(projects) && projects.some((project) => {
          if (!project || typeof project !== "object" || Array.isArray(project)) return true;
          const id = (project as { id?: unknown }).id;
          return typeof id !== "string" || !id.trim();
        }))) {
          throw new Error("Invalid project store projects.");
        }
        parsed = candidate as ProjectStoreSnapshot;
        normalized = decodeProjectStore(parsed);
      } catch {
        return quarantineCorruptStore(raw);
      }
      if (normalized.projects.some(project => project.videowall?.ownershipMigratedAt && !parsed.projects?.find(previous => previous.id === project.id)?.videowall?.ownershipMigratedAt)) {
        // Keep migration metadata durable without publishing a write during render.
        try { window.localStorage.setItem(PROJECT_STORE_KEY, JSON.stringify(normalized)); } catch { /* The migrated snapshot is still available for this read. */ }
      }
      return normalized;
    } catch {
      return defaultSnapshot();
    }
  },

  write(snapshot) {
    if (typeof window === "undefined") return undefined;
    if (blockedCorruptSnapshot) return undefined;
    const normalized = decodeProjectStore(snapshot);
    const scope = activeScope;
    if (scope) {
      scope.snapshot = normalized;
      void queueCacheWork(async () => {
        const previous = await scope.cache.readIndex();
        const projectIds = normalized.projects.map(({ id }) => id);
        const retained = new Set(projectIds);
        await Promise.all(normalized.projects.map((project) => scope.cache.writeProject(project)));
        await Promise.all(previous.projectIds.filter((id) => !retained.has(id)).map((id) => scope.cache.deleteProject(id)));
        await scope.cache.writeIndex({
          projectIds,
          proposalDrafts: normalized.proposalDrafts,
          activeProjectId: normalized.activeProjectId,
          syncStatus: normalized.syncStatus,
        });
      }).catch((error) => {
        if (scope !== activeScope || scope.snapshot !== normalized) return;
        const quota = error instanceof DOMException && error.name === "QuotaExceededError";
        scope.snapshot = { ...normalized, syncStatus: { state: "error", message: quota ? "Project cache quota was exceeded. Changes remain available in this session." : "Project cache could not save changes. Changes remain available in this session.", updatedAt: new Date().toISOString() } };
        notifyStore();
      });
      notifyStore();
      return normalized;
    }
    window.localStorage.setItem(PROJECT_STORE_KEY, JSON.stringify(normalized));
    notifyStore();
    return normalized;
  },

  subscribe(listener) {
    if (typeof window === "undefined") return () => undefined;
    window.addEventListener(PROJECT_STORE_EVENT, listener);
    window.addEventListener("storage", listener);
    return () => {
      window.removeEventListener(PROJECT_STORE_EVENT, listener);
      window.removeEventListener("storage", listener);
    };
  },

  reset() {
    if (typeof window === "undefined") return;
    blockedCorruptSnapshot = null;
    const scope = activeScope;
    if (scope) {
      scope.snapshot = defaultSnapshot();
      void queueCacheWork(() => scope.cache.clearWorkspace()).catch((error) => {
        console.error("[wingman] projectStore: cache reset failed", error);
      });
      notifyStore();
      return;
    }
    window.localStorage.removeItem(PROJECT_STORE_KEY);
    notifyStore();
  },
  initializeScope,
  releaseScope() {
    scopeRevision += 1;
    if (!activeScope) return;
    activeScope = null;
    notifyStore();
  },
};
