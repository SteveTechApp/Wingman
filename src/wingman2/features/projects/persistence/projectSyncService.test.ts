import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectStoreSnapshot, StoredProject } from "../model/projectTypes";
import { createDefaultProjectStore } from "../model/projectDefaults";
import { PROJECT_STORE_CORRUPT_BLOCKED_MESSAGE, type ProjectRepository } from "./projectRepository";
import { createProjectSyncService } from "./projectSyncService";

// Analytics starts a batch interval on the first event, which would keep fake
// timers spinning forever in these retry tests.
vi.mock("../../../lib/featureAnalytics", () => ({ trackJourneyEvent: vi.fn() }));

const NOW = "2026-09-11T12:00:00.000Z";

function project(overrides: Partial<StoredProject> = {}): StoredProject {
  return {
    id: "project-1",
    name: "Project one",
    owner: "Owner",
    stage: "Discovery",
    status: "alternative",
    updated: "Now",
    resumeTo: "/wingman/discovery",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function snapshot(projects: StoredProject[] = []): ProjectStoreSnapshot {
  return { projects, proposalDrafts: [], activeProjectId: projects[0]?.id ?? null };
}

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>((complete) => { resolve = complete; });
  return { pending, resolve };
}

function memoryRepository(initial: ProjectStoreSnapshot): ProjectRepository & { current: ProjectStoreSnapshot } {
  return {
    current: initial,
    read() { return this.current; },
    write(next) { this.current = next; return next; },
    subscribe() { return () => undefined; },
    reset() { this.current = snapshot(); },
  };
}

describe("projectSyncService", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("retries a failed project creation after reload before reporting synced", async () => {
    const repository = memoryRepository(snapshot([project()]));
    const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ projects: [] }))
      .mockResolvedValueOnce(Response.json({ project: project({ syncRevision: 1 }) }));
    const start = () => createProjectSyncService({ repository, backendEnabled: true, fetchImpl, now: () => NOW });
    start().schedule(repository.current, snapshot());
    await vi.runAllTimersAsync();
    await vi.dynamicImportSettled();
    expect(repository.current.syncStatus?.state).toBe("error");
    await start().hydrate();
    await vi.dynamicImportSettled();
    expect(fetchImpl.mock.calls[2][1].method).toBe("PUT");
  });

  it("sends the revision of only the explicitly removed project", async () => {
    const prior = snapshot([project({ syncRevision: 4 })]);
    const repository = memoryRepository(snapshot());
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ projects: [] }));
    const service = createProjectSyncService({ repository, backendEnabled: true, fetchImpl, now: () => NOW });
    service.schedule(repository.current, prior);
    await vi.runAllTimersAsync();
    await vi.dynamicImportSettled();
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).removals).toEqual([{ id: "project-1", baseRevision: 4 }]);
  });

  it("keeps disabled sync local and never schedules a request", async () => {
    const repository = memoryRepository(snapshot());
    const fetchImpl = vi.fn();
    const service = createProjectSyncService({ repository, backendEnabled: false, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => NOW, debounceMs: 10 });
    service.schedule(snapshot([project()]), snapshot());
    await vi.runAllTimersAsync();
    expect(service.storageMode()).toEqual({ kind: "local", reason: "sync-disabled" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("uses the HTTP-only session contract and debounces writes without changing the payload", async () => {
    const previous = snapshot([project({ syncRevision: 2 })]);
    const repository = memoryRepository(previous);
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ project: { ...project({ name: "Latest", syncRevision: 3 }), customer: "Owner" } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    const service = createProjectSyncService({ repository, backendEnabled: true, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => NOW, debounceMs: 10 });
    service.schedule(snapshot([project({ name: "First", syncRevision: 2 })]), previous);
    service.schedule(snapshot([project({ name: "Latest", syncRevision: 2 })]), previous);
    await vi.runAllTimersAsync();
    await vi.dynamicImportSettled();
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/wingman/projects/project-1");
    expect(new Headers(init.headers).get("Authorization")).toBeNull();
    expect(init.credentials).toBe("include");
    expect(JSON.parse(String(init.body))).toMatchObject({ id: "project-1", name: "Latest", customer: "Owner", baseRevision: 2 });
  });

  it("preserves newer local lanes and reports a hydration conflict", async () => {
    const local = project({
      syncRevision: 1,
      discoveryBrief: { roomModel: { customer: "Local" }, savedAt: "2026-09-11T12:00:00.000Z" },
    });
    const backend = project({
      syncRevision: 2,
      discoveryBrief: { roomModel: { customer: "Backend" }, savedAt: "2026-09-11T11:00:00.000Z" },
    });
    const repository = memoryRepository(snapshot([local]));
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ projects: [backend] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    const service = createProjectSyncService({ repository, backendEnabled: true, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => NOW });
    await service.hydrate();
    expect(repository.current.projects[0].discoveryBrief?.roomModel?.customer).toBe("Local");
    expect(repository.current.syncStatus?.state).toBe("conflict");
  });

  it("signs in over the seeded starter examples without reporting a conflict over demo data", async () => {
    // The second machine seeds the samples as the page loads; the workspace
    // already holds the same samples, saved earlier and with a revision.
    const seeded = createDefaultProjectStore(() => NOW).projects;
    const workspaceCopies = seeded.map((project) => ({
      ...project,
      createdAt: "2026-09-10T09:00:00.000Z",
      updatedAt: "2026-09-10T09:00:00.000Z",
      syncRevision: 3,
    }));
    const repository = memoryRepository(snapshot(seeded));
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ projects: workspaceCopies }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    const service = createProjectSyncService({ repository, backendEnabled: true, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => NOW });

    await service.hydrate();

    expect(repository.current.syncStatus?.state).toBe("synced");
    expect(repository.current.projects.every((project) => project.syncConflict === undefined)).toBe(true);
    expect(repository.current.projects[0].updatedAt).toBe("2026-09-10T09:00:00.000Z");
    expect(repository.current.projects[0].syncRevision).toBe(3);
  });

  it("hydrates once per session and can be reset for a later session", async () => {
    const repository = memoryRepository(snapshot());
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ projects: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    const service = createProjectSyncService({ repository, backendEnabled: true, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => NOW });
    await Promise.all([service.hydrate(), service.hydrate()]);
    expect(fetchImpl).toHaveBeenCalledOnce();
    service.resetSession();
    await service.hydrate();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("drops a completed hydration after the session is reset", async () => {
    const repository = memoryRepository(snapshot());
    const previous = deferredResponse();
    const fetchImpl = vi.fn<typeof fetch>()
      .mockReturnValueOnce(previous.pending)
      .mockResolvedValueOnce(Response.json({ projects: [project({ id: "second-room" })] }));
    const service = createProjectSyncService({ repository, backendEnabled: true, fetchImpl, now: () => NOW });

    const oldHydration = service.hydrate();
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledOnce());
    service.resetSession();
    await service.hydrate();
    previous.resolve(Response.json({ projects: [project({ id: "first-room" })] }));
    await oldHydration;

    expect(fetchImpl.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(repository.current.projects.map(({ id }) => id)).toEqual(["second-room"]);
  });

  it("drops a completed push after switching workspace sessions", async () => {
    const repository = memoryRepository(snapshot([project({ syncRevision: 2 })]));
    const previous = deferredResponse();
    const fetchImpl = vi.fn<typeof fetch>().mockReturnValueOnce(previous.pending);
    const service = createProjectSyncService({ repository, backendEnabled: true, fetchImpl, now: () => NOW, debounceMs: 10 });

    service.schedule(snapshot([project({ name: "Previous edit", syncRevision: 2 })]), repository.current);
    await vi.runAllTimersAsync();
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledOnce());
    service.resetSession();
    const next = snapshot([project({ name: "Another workspace", syncRevision: 1 })]);
    repository.write(next);
    previous.resolve(Response.json({ project: project({ name: "Previous edit", syncRevision: 3 }) }));
    await vi.runAllTimersAsync();

    expect(fetchImpl.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(repository.current).toEqual(next);
  });

  it("waits for the current push and uses its accepted revision in the queued push", async () => {
    const original = snapshot([project({ syncRevision: 2 })]);
    const repository = memoryRepository(original);
    const first = deferredResponse();
    const second = deferredResponse();
    const fetchImpl = vi.fn<typeof fetch>().mockReturnValueOnce(first.pending).mockReturnValueOnce(second.pending);
    const service = createProjectSyncService({ repository, backendEnabled: true, fetchImpl, now: () => NOW, debounceMs: 10 });

    const firstEdit = snapshot([project({ name: "First edit", syncRevision: 2 })]);
    repository.write(firstEdit);
    service.schedule(firstEdit, original);
    await vi.runAllTimersAsync();
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledOnce());
    const secondEdit = snapshot([project({ name: "Second edit", syncRevision: 2 })]);
    repository.write(secondEdit);
    service.schedule(secondEdit, firstEdit);
    await vi.runAllTimersAsync();
    expect(fetchImpl).toHaveBeenCalledOnce();

    first.resolve(Response.json({ project: project({ name: "First edit", syncRevision: 3 }) }));
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(fetchImpl.mock.calls[1][1]?.body))).toMatchObject({ name: "Second edit", baseRevision: 3 });
    second.resolve(Response.json({ project: project({ name: "Second edit", syncRevision: 4 }) }));
    await vi.waitFor(() => expect(repository.current.projects[0].syncRevision).toBe(4));
    expect(repository.current.projects[0].name).toBe("Second edit");
  });

  it("keeps a blocked corrupt-store error visible in local mode", () => {
    const blocked = { state: "error" as const, message: PROJECT_STORE_CORRUPT_BLOCKED_MESSAGE, updatedAt: NOW };
    const repository = memoryRepository({ ...snapshot(), syncStatus: blocked });
    const service = createProjectSyncService({ repository, backendEnabled: false, fetchImpl: vi.fn() as unknown as typeof fetch, now: () => NOW });

    expect(service.status(repository.read())).toEqual(blocked);
    expect(service.normalizeForStorage(repository.read()).syncStatus).toEqual(blocked);
  });

  it("recovers from a rejected session after re-authentication", async () => {
    const repository = memoryRepository(snapshot()) as ReturnType<typeof memoryRepository> & { initializeScope: ReturnType<typeof vi.fn> };
    repository.initializeScope = vi.fn().mockResolvedValue(undefined);
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ session: { workspace: { id: "workspace-1" }, user: { id: "user-1" } } }), { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ projects: [] }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const service = createProjectSyncService({ repository, backendEnabled: true, fetchImpl: fetchImpl as unknown as typeof fetch, now: () => NOW });
    expect(service.hasWorkspaceSession()).toBe(false);
    await service.hydrate();
    expect(service.hasWorkspaceSession()).toBe(false);
    expect(service.storageMode()).toEqual({ kind: "local", reason: "missing-auth" });
    service.resetSession();
    const hydration = service.hydrate();
    expect(service.hasWorkspaceSession()).toBe(false);
    await hydration;
    expect(service.hasWorkspaceSession()).toBe(true);
    expect(repository.initializeScope).toHaveBeenCalledWith({ workspaceId: "workspace-1", userId: "user-1" });
    expect(service.storageMode()).toEqual({ kind: "remote", authSource: "http-only-cookie" });
  });
});
