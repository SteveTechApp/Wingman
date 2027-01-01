import { routeCatalogByKey } from "../../../app/routeCatalog";
import type {
  LocalProjectStorageMode,
  ProjectStorageMode,
  ProjectStoreSnapshot,
  RemoteProjectStorageMode,
  StoredProject,
  StoredProjectSyncStatus,
} from "../model/projectTypes";
import { decodeProjectStore, decodeStoredProject } from "./projectCodecs";
import { PROJECT_STORE_CORRUPT_BLOCKED_MESSAGE, projectRepository, type ProjectRepository } from "./projectRepository";
import { trackJourneyEvent } from "../../../lib/featureAnalytics";

const PROJECT_SYNC_ENDPOINT = "/api/wingman/projects/sync";
const PROJECTS_ENDPOINT = "/api/wingman/projects";
const BACKEND_SYNC_DEBOUNCE_MS = 600;
const PROJECT_SESSION_ENDPOINT = "/api/wingman/auth/session";
const LEGACY_SESSION_BRIDGE_KEY = "wingman.projectSyncToken";
const PROJECT_SYNC_DISABLED_MESSAGE = "Project backend sync is disabled. Projects are saved in this browser.";
const PROJECT_SYNC_SIGN_IN_MESSAGE = "Project backend sync is enabled, but Wingman is not signed in. Local changes are preserved.";
const PROJECT_SYNC_REJECTED_MESSAGE = "Project backend sync was rejected by the server. Local changes are preserved.";
const PROJECT_SYNC_QUOTA_MESSAGE = "Project cache quota was exceeded. Changes remain available in this session.";

// A reviewer can decide while the rep edits a different lane. Keep the
// local work, but take the server's review fields for this exact submission.
function reconcileReview(local: StoredProject, remote?: StoredProject) {
  const proposal = local.proposal;
  const review = remote?.proposal;
  if (!proposal || !review || !proposal.designRevision?.contentHash ||
      proposal.designRevision.contentHash !== review.designRevision?.contentHash ||
      proposal.approvalStatus !== "pending" || proposal.submittedAt !== review.submittedAt ||
      !["pending", "approved", "rejected"].includes(review.approvalStatus ?? "")) return local;
  return { ...local, proposal: {
    ...proposal, approvalStatus: review.approvalStatus, submittedBy: review.submittedBy,
    approvedBy: review.approvedBy, approvedAt: review.approvedAt, approvalComments: review.approvalComments,
    approvedRevisionHash: review.approvedRevisionHash, approvalRevision: review.approvalRevision,
  } };
}

export interface ProjectSyncService {
  enabled(): boolean;
  hasWorkspaceSession(): boolean;
  storageMode(): ProjectStorageMode;
  status(snapshot: ProjectStoreSnapshot): StoredProjectSyncStatus;
  normalizeForStorage(snapshot: ProjectStoreSnapshot): ProjectStoreSnapshot;
  schedule(snapshot: ProjectStoreSnapshot, previousSnapshot: ProjectStoreSnapshot): void;
  hydrate(): Promise<void> | undefined;
  resetSession(): void;
  reconnect(): void;
}

interface ProjectSyncDependencies {
  repository: ProjectRepository;
  backendEnabled: boolean;
  fetchImpl: typeof fetch;
  now: () => string;
  debounceMs?: number;
}

export function createProjectSyncService({
  repository,
  backendEnabled,
  fetchImpl,
  now,
  debounceMs = BACKEND_SYNC_DEBOUNCE_MS,
}: ProjectSyncDependencies): ProjectSyncService {
  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  let syncBaseline: ProjectStoreSnapshot | null = null;
  let pendingSync: { snapshot: ProjectStoreSnapshot; mode: RemoteProjectStorageMode } | null = null;
  let syncing = false;
  let session = new AbortController();
  let hydrationPromise: Promise<void> | null = null;
  let rejectedForSession = false;
  let missingAuth = false;
  let queueKey = repository.initializeScope ? "" : "wingman:pending:local";
  type Pending = { writes: string[]; removals: { id: string; baseRevision: number }[] };
  const readQueue = (): Pending => {
    try {
      const value = queueKey && JSON.parse(localStorage.getItem(queueKey) ?? "null");
      if (Array.isArray(value?.writes) && Array.isArray(value?.removals)) return value;
    } catch { /* Storage may be unavailable. */ }
    return { writes: [], removals: [] };
  };
  function saveQueue(value?: Pending) {
    if (!queueKey) return;
    try {
      if (value) localStorage.setItem(queueKey, JSON.stringify(value));
      else localStorage.removeItem(queueKey);
    } catch { /* The in-memory sync still runs. */ }
  }

  const localMessage = (reason: LocalProjectStorageMode["reason"]) => {
    if (reason === "sync-disabled") return PROJECT_SYNC_DISABLED_MESSAGE;
    if (reason === "remote-rejected") return PROJECT_SYNC_REJECTED_MESSAGE;
    if (reason === "quota-failed") return PROJECT_SYNC_QUOTA_MESSAGE;
    return PROJECT_SYNC_SIGN_IN_MESSAGE;
  };

  const localStatus = (previous?: StoredProjectSyncStatus | null, reason: LocalProjectStorageMode["reason"] = "missing-auth"): StoredProjectSyncStatus => {
    if (previous?.state === "error" && previous.message === PROJECT_STORE_CORRUPT_BLOCKED_MESSAGE) return previous;
    return {
      state: "local",
      message: localMessage(reason),
      updatedAt: previous?.updatedAt ?? now(),
    };
  };

  const storageMode = (): ProjectStorageMode => {
    if (typeof window === "undefined") return { kind: "local", reason: "server" };
    if (!backendEnabled) return { kind: "local", reason: "sync-disabled" };
    if (rejectedForSession) return { kind: "local", reason: "remote-rejected" };
    if (missingAuth) return { kind: "local", reason: "missing-auth" };
    let legacyToken = "";
    try { legacyToken = window.localStorage.getItem(LEGACY_SESSION_BRIDGE_KEY)?.trim() ?? ""; } catch { /* cookie session remains authoritative */ }
    return legacyToken
      ? { kind: "remote", authToken: legacyToken, authSource: "storage-token" }
      : { kind: "remote", authSource: "http-only-cookie" };
  };

  const establishSessionScope = async (mode: RemoteProjectStorageMode, signal: AbortSignal) => {
    if (!repository.initializeScope) return true;
    const headers = new Headers();
    if (mode.authToken) headers.set("Authorization", `Bearer ${mode.authToken}`);
    const response = await fetchImpl(PROJECT_SESSION_ENDPOINT, { method: "GET", credentials: "include", cache: "no-store", headers, signal });
    if (response.status === 401) return false;
    if (!response.ok) throw new Error(`Session lookup failed with status ${response.status}.`);
    const payload = await response.json().catch(() => null);
    const workspaceId = payload?.session?.workspace?.id;
    const userId = payload?.session?.user?.id;
    if (signal.aborted || typeof workspaceId !== "string" || typeof userId !== "string") return false;
    queueKey = "wingman:pending:" + JSON.stringify([workspaceId, userId]);
    await repository.initializeScope({ workspaceId, userId });
    return true;
  };

  const setStatus = (syncStatus: StoredProjectSyncStatus) => {
    if (typeof window === "undefined") return;
    if (syncStatus.state === "error" || syncStatus.state === "conflict") {
      trackJourneyEvent("sync_degraded", { journeyId: "project-sync", stage: "sync", reason: syncStatus.state === "conflict" ? "conflict" : "remote-rejected" });
    }
    repository.write({ ...repository.read(), syncStatus });
  };

  const fromBackend = (value: Record<string, unknown>): StoredProject => decodeStoredProject(value) ?? {
    id: `backend-project-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: "Untitled Project",
    owner: "Wingman user",
    stage: "Discovery",
    status: "alternative",
    updated: "Synced",
    resumeTo: routeCatalogByKey.discovery.path,
    createdAt: now(),
    updatedAt: now(),
  };

  const runSync = async (snapshot: ProjectStoreSnapshot, baseline: ProjectStoreSnapshot, mode: RemoteProjectStorageMode, signal: AbortSignal) => {
    const [hydrationFetch, syncConflict] = await Promise.all([
      import("../../../data/projectHydrationFetch"),
      import("../../../data/projectSyncConflict"),
    ]);
    if (signal.aborted) return;
    const { buildProjectApiRequest } = hydrationFetch;
    const {
      analyzeProjectSyncResponse,
      backendProjectForSync,
      buildProjectPushPlan,
      syncConflictStatusMessage,
    } = syncConflict;
    const store = decodeProjectStore(snapshot);
    const sentProjects = store.projects;
    const queue = readQueue();
    const removed = new Map(queue.removals.map(item => [item.id, item]));
    for (const project of baseline.projects) {
      if (!sentProjects.some(next => next.id === project.id)) {
        removed.set(project.id, { id: project.id, baseRevision: project.syncRevision ?? 0 });
      }
    }
    for (const project of sentProjects) removed.delete(project.id);
    const removals = [...removed.values()];
    const pushPlan = removals.length ? { kind: "snapshot" as const }
      : buildProjectPushPlan(baseline.projects.filter(p => !queue.writes.includes(p.id)), store.projects);
    const send = (endpoint: string, method: "POST" | "PUT", body: unknown) => fetchImpl(endpoint, buildProjectApiRequest({
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    }, mode));
    const results = await Promise.allSettled(pushPlan.kind === "snapshot"
      ? [send(PROJECT_SYNC_ENDPOINT, "POST", { removals, activeProjectId: store.activeProjectId ?? null, projects: store.projects.map(backendProjectForSync) })]
      : pushPlan.projects.map((project) => send(`${PROJECTS_ENDPOINT}/${encodeURIComponent(project.id)}`, "PUT", backendProjectForSync(project))));
    if (signal.aborted) return;
    const responses = results.map((result) => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });

    if (responses.some((response) => response.status === 401)) {
      rejectedForSession = true;
      setStatus({ state: "local", message: PROJECT_SYNC_SIGN_IN_MESSAGE, updatedAt: now() });
      return;
    }
    const failed = responses.find((response) => !response.ok);
    if (failed) {
      syncBaseline = baseline;
      console.error(`[wingman] projectStore: backend sync failed with status ${failed.status}`);
      setStatus({ state: "error", message: `Project sync failed with status ${failed.status}. Local changes were preserved.`, updatedAt: now() });
      return;
    }

    const payloads = await Promise.all(responses.map((response) => response.json().catch(() => null)));
    if (signal.aborted) return;
    const returned = pushPlan.kind === "snapshot" ? payloads[0]?.projects : payloads.map((payload) => payload?.project).filter(Boolean);
    const expected = pushPlan.kind === "snapshot" ? sentProjects : pushPlan.projects;
    if (expected.some(project => !returned?.some((item: StoredProject) => item?.id === project.id))
      || (removals.length && (!Array.isArray(returned) || removals.some(r =>
        returned.some((item: StoredProject) => item?.id === r.id))))) {
      throw new Error("The workspace did not acknowledge all project changes.");
    }
    const reviewed = new Map<string, StoredProject>();
    for (const row of returned ?? []) {
      if (!row.proposal?.submittedAt) continue;
      const project = decodeStoredProject(row);
      if (project) reviewed.set(project.id, project);
    }
    const { revisionById, changedLanesByProjectId } = analyzeProjectSyncResponse(sentProjects, returned);
    if (pendingSync && revisionById.size) {
      pendingSync.snapshot = {
        ...pendingSync.snapshot,
        projects: pendingSync.snapshot.projects.map((entry) => {
          const project = reconcileReview(entry, reviewed.get(entry.id));
          const revision = revisionById.get(project.id);
          return revision !== undefined && revision > (project.syncRevision ?? -1) && !changedLanesByProjectId.get(project.id)?.length
            ? { ...project, syncRevision: revision }
            : project;
        }),
      };
    }
    const conflicted: Array<{ name: string; fields: string[] }> = [];
    if (revisionById.size || changedLanesByProjectId.size) {
      const current = repository.read();
      repository.write({
        ...current,
        projects: current.projects.map((project) => {
          let next = reconcileReview(project, reviewed.get(project.id));
          const revision = revisionById.get(project.id);
          if (revision !== undefined && revision > (project.syncRevision ?? -1)) next = { ...next, syncRevision: revision };
          const lanes = changedLanesByProjectId.get(project.id);
          if (lanes?.length) {
            conflicted.push({ name: project.name, fields: lanes });
            next = { ...next, syncConflict: { fields: lanes, detectedAt: now() } };
          } else if (lanes) {
            next = { ...next };
            delete next.syncConflict;
          }
          return next;
        }),
      });
    }
    if (!pendingSync) {
      if (!conflicted.length) saveQueue();
      setStatus(conflicted.length
        ? { state: "conflict", message: syncConflictStatusMessage(conflicted), updatedAt: now() }
        : { state: "synced", message: "Project changes are synced to the workspace backend.", updatedAt: now() });
    }
  };

  const flushSync = () => {
    if (syncing || !pendingSync || !syncBaseline || storageMode().kind === "local") return;
    const { snapshot, mode } = pendingSync;
    const baseline = syncBaseline;
    const { signal } = session;
    syncing = true;
    pendingSync = null;
    syncBaseline = null;
    void runSync(snapshot, baseline, mode, signal).catch((error) => {
      if (signal.aborted) return;
      syncBaseline = baseline;
      console.error("[wingman] projectStore: backend sync request failed", error);
      setStatus({ state: "error", message: "Project sync failed. Local changes were preserved.", updatedAt: now() });
    }).finally(() => {
      if (signal.aborted) return;
      syncing = false;
      if (!syncTimer) flushSync();
    });
  };

  const hydrateOnce = async (mode: RemoteProjectStorageMode, signal: AbortSignal) => {
    const established = await establishSessionScope(mode, signal);
    if (signal.aborted) return;
    if (!established) {
      missingAuth = true;
      setStatus({ state: "local", message: PROJECT_SYNC_SIGN_IN_MESSAGE, updatedAt: now() });
      return;
    }
    const [hydrationFetch, hydrationMerge] = await Promise.all([
      import("../../../data/projectHydrationFetch"),
      import("../../../data/projectHydrationMerge"),
    ]);
    if (signal.aborted) return;
    const { buildProjectApiRequest, fetchProjectHydration } = hydrationFetch;
    const { buildHydrationSinceManifest, mergeProjectVersionsForHydration } = hydrationMerge;
    const since = buildHydrationSinceManifest(repository.read().projects);
    const result = await fetchProjectHydration(PROJECTS_ENDPOINT, buildProjectApiRequest({
      cache: "no-store",
      headers: { "X-Wingman-Since": JSON.stringify(since) },
      signal,
    }, mode), fetchImpl);
    if (signal.aborted) return;
    if (result.status === 401) {
      rejectedForSession = true;
      setStatus({ state: "local", message: PROJECT_SYNC_SIGN_IN_MESSAGE, updatedAt: now() });
      return;
    }
    if (!result.projects) return;
    const backendProjects = result.projects
      .filter((project): project is Record<string, unknown> => Boolean(project) && typeof project === "object")
      .map(fromBackend);
    const current = repository.read();
    const queued = readQueue();
    // An edit on another device supersedes a pending deletion. Restore
    // the changed row for review instead of retrying the stale delete.
    const remaining = queued.removals.filter(removal => !backendProjects.some(p =>
      p.id === removal.id && (p.syncRevision ?? 0) !== removal.baseRevision));
    let conflictDetected = remaining.length !== queued.removals.length;
    if (conflictDetected) {
      queued.removals = remaining;
      saveQueue(queued);
    }
    const retry = queued.writes.length > 0 || queued.removals.length > 0;
    const localById = new Map(current.projects.map((project) => [project.id, project]));
    const backendIds = new Set(backendProjects.map((project) => project.id));
    const projects = backendProjects.filter(p => !queued.removals.some(r => r.id === p.id)).map((backendProject) => {
      const local = localById.get(backendProject.id);
      if (!local) return backendProject;
      if (queued.writes.includes(local.id)) return reconcileReview(local, backendProject);
      const merged = mergeProjectVersionsForHydration(local, backendProject);
      if (merged.conflict) conflictDetected = true;
      return reconcileReview(merged.project, backendProject);
    });
    current.projects.forEach((project) => { if (!backendIds.has(project.id)) projects.push(project); });
    if (conflictDetected) trackJourneyEvent("sync_degraded", { journeyId: "project-sync", stage: "sync", reason: "conflict" });
    repository.write({
      ...current,
      projects,
      activeProjectId: current.activeProjectId,
      syncStatus: (retry || pendingSync || syncing) && !conflictDetected ? current.syncStatus : conflictDetected
        ? { state: "conflict", message: "A project changed on another device. Review the retained projects before continuing.", updatedAt: now() }
        : { state: "synced", message: "Project data was loaded from the workspace backend.", updatedAt: now() },
    });
    if (retry && !conflictDetected && !pendingSync && !syncing) {
      const snapshot = repository.read();
      if (queued.writes.some(id => !snapshot.projects.some(p => p.id === id))) {
        setStatus({ state: "error", message: "A pending project is unavailable. Check the local cache.", updatedAt: now() });
        return;
      }
      setStatus({ state: "syncing", message: "Retrying unsaved project changes.", updatedAt: now() });
      syncBaseline = snapshot;
      pendingSync = { snapshot, mode };
      flushSync();
    }
  };

  return {
    enabled: () => backendEnabled,
    // A possible HTTP-only cookie allows a session lookup, but survey writes
    // must wait for the authenticated workspace and user to be identified.
    hasWorkspaceSession: () => Boolean(queueKey) && storageMode().kind === "remote",
    storageMode,
    status(snapshot) {
      const mode = storageMode();
      return mode.kind === "local"
        ? localStatus(snapshot.syncStatus, mode.reason)
        : snapshot.syncStatus ?? { state: "local", message: PROJECT_SYNC_SIGN_IN_MESSAGE, updatedAt: now() };
    },
    normalizeForStorage(snapshot) {
      const mode = storageMode();
      return decodeProjectStore({
        ...snapshot,
        syncStatus: mode.kind === "local" ? localStatus(snapshot.syncStatus, mode.reason) : snapshot.syncStatus,
      });
    },
    schedule(snapshot, previousSnapshot) {
      if (typeof window === "undefined") return;
      const mode = storageMode();
      if (mode.kind === "local") {
        if (syncTimer) clearTimeout(syncTimer);
        syncTimer = null;
        pendingSync = null;
        return;
      }
      const queue = readQueue();
      const writes = new Set(queue.writes);
      const removed = new Map(queue.removals.map(item => [item.id, item]));
      for (const prior of previousSnapshot.projects) {
        if (!snapshot.projects.some(p => p.id === prior.id)) {
          removed.set(prior.id, { id: prior.id, baseRevision: prior.syncRevision ?? 0 });
          writes.delete(prior.id);
        }
      }
      for (const project of snapshot.projects) {
        removed.delete(project.id);
        const prior = previousSnapshot.projects.find(p => p.id === project.id);
        if (!prior || JSON.stringify(prior) !== JSON.stringify(project)) writes.add(project.id);
      }
      saveQueue({ writes: [...writes], removals: [...removed.values()] });
      setStatus({ state: "syncing", message: "Saving project changes to the workspace backend...", updatedAt: now() });
      if (syncTimer) clearTimeout(syncTimer);
      syncBaseline ??= previousSnapshot;
      pendingSync = { snapshot, mode };
      syncTimer = setTimeout(() => {
        syncTimer = null;
        flushSync();
      }, debounceMs);
    },
    hydrate() {
      const mode = storageMode();
      if (mode.kind === "local") return undefined;
      const { signal } = session;
      hydrationPromise ??= hydrateOnce(mode, signal).catch((error) => {
        if (!signal.aborted) {
          hydrationPromise = null;
          throw error;
        }
      });
      return hydrationPromise;
    },
    reconnect() {
      if (syncing || pendingSync) return;
      const queue = readQueue();
      if (!queue.writes.length && !queue.removals.length) return;
      hydrationPromise = null;
      void this.hydrate()?.catch(() => {
        setStatus({ state: "error", message: "Reconnect failed. Project changes remain on this device.", updatedAt: now() });
      });
    },
    resetSession() {
      queueKey = "";
      if (typeof window !== "undefined") window.dispatchEvent(new Event("wingman:workspace-reset"));
      session.abort();
      session = new AbortController();
      rejectedForSession = false;
      missingAuth = false;
      hydrationPromise = null;
      syncBaseline = null;
      pendingSync = null;
      syncing = false;
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = null;
      repository.releaseScope?.();
    },
  };
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => projectSyncService.reconnect());
}

export const projectSyncService = createProjectSyncService({
  repository: projectRepository,
  backendEnabled: String(import.meta.env.VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC ?? "").toLowerCase() === "true",
  fetchImpl: (input, init) => fetch(input, init),
  now: () => new Date().toISOString(),
});
