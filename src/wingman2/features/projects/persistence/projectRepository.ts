import { createDefaultProjectStore } from "../model/projectDefaults";
import type { ProjectStoreSnapshot } from "../model/projectTypes";
import { decodeProjectStore } from "./projectCodecs";
import { createIndexedDbProjectCacheAdapter, createProjectCache, type ProjectCache, type ProjectCacheScope } from "./projectCache";

export const PROJECT_STORE_KEY = "wingman-project-store-v1";
export const PROJECT_STORE_EVENT = "wingman:project-store-updated";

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

    try {
      const raw = window.localStorage.getItem(PROJECT_STORE_KEY);
      if (!raw) return defaultSnapshot();
      const parsed = JSON.parse(raw) as ProjectStoreSnapshot;
      const normalized = decodeProjectStore(parsed);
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
