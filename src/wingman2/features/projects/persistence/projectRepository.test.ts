import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROJECT_STORE_CORRUPT_KEY, PROJECT_STORE_EVENT, PROJECT_STORE_KEY, projectRepository } from "./projectRepository";
import { writeProjectStore } from "./projectRuntime";
import * as cacheModule from "./projectCache";
import type { StoredProject } from "../model/projectTypes";

describe("projectRepository", () => {
  beforeEach(() => window.localStorage.clear());

  it("quarantines corrupt JSON and keeps the recovery copy across later saves", () => {
    window.localStorage.setItem(PROJECT_STORE_KEY, "{broken");
    expect(projectRepository.read().projects.map((project) => project.id)).toContain("northbridge-meeting-room-refresh");
    expect(window.localStorage.getItem(PROJECT_STORE_KEY)).toBeNull();
    expect(window.localStorage.getItem(PROJECT_STORE_CORRUPT_KEY)).toBe("{broken");

    projectRepository.write({ projects: [], proposalDrafts: [], activeProjectId: null });
    expect(window.localStorage.getItem(PROJECT_STORE_CORRUPT_KEY)).toBe("{broken");
  });

  it("quarantines valid JSON with a broken store structure", () => {
    window.localStorage.setItem(PROJECT_STORE_KEY, JSON.stringify({ projects: "bad" }));

    expect(projectRepository.read().projects.map((project) => project.id)).toContain("northbridge-meeting-room-refresh");
    expect(window.localStorage.getItem(PROJECT_STORE_KEY)).toBeNull();
    expect(window.localStorage.getItem(PROJECT_STORE_CORRUPT_KEY)).toBe(JSON.stringify({ projects: "bad" }));
  });

  it("blocks saves when corrupt data cannot be backed up", () => {
    window.localStorage.setItem(PROJECT_STORE_KEY, "{broken");
    const originalSetItem = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
      if (String(key).startsWith(PROJECT_STORE_CORRUPT_KEY)) throw new DOMException("Quota exceeded", "QuotaExceededError");
      return originalSetItem.call(this, key, value);
    });
    try {
      const snapshot = projectRepository.read();
      expect(snapshot.syncStatus?.state).toBe("error");
      expect(projectRepository.write({ ...snapshot, activeProjectId: null })).toBeUndefined();
      expect(writeProjectStore({ ...snapshot, activeProjectId: null })).toBe(false);
      expect(window.localStorage.getItem(PROJECT_STORE_KEY)).toBe("{broken");
    } finally {
      spy.mockRestore();
      projectRepository.reset();
    }
  });

  it("normalizes writes and preserves the storage key", () => {
    const result = projectRepository.write({
      projects: [],
      proposalDrafts: [],
      activeProjectId: "missing",
    });
    expect(result?.activeProjectId).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(PROJECT_STORE_KEY) ?? "{}").activeProjectId).toBeNull();
  });

  it("subscribes to same-tab and cross-tab updates and cleans up", () => {
    const listener = vi.fn();
    const unsubscribe = projectRepository.subscribe(listener);
    window.dispatchEvent(new CustomEvent(PROJECT_STORE_EVENT));
    window.dispatchEvent(new StorageEvent("storage", { key: PROJECT_STORE_KEY }));
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    window.dispatchEvent(new CustomEvent(PROJECT_STORE_EVENT));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("resets the persisted snapshot and notifies subscribers", () => {
    window.localStorage.setItem(PROJECT_STORE_KEY, "{}");
    const listener = vi.fn();
    const unsubscribe = projectRepository.subscribe(listener);
    projectRepository.reset();
    expect(window.localStorage.getItem(PROJECT_STORE_KEY)).toBeNull();
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
  });
});

it("persists migrated wall ownership on read and does not restore explicitly cleared owners", () => {
  localStorage.setItem(PROJECT_STORE_KEY, JSON.stringify({ projects: [{ id: "owner", name: "Room", videowall: { wallType: "lcd", summary: {}, savedAt: "2026-10-20" } }], proposalDrafts: [] }));
  const first = projectRepository.read();
  const timestamp = first.projects[0].videowall?.ownershipMigratedAt;
  expect(timestamp).toBeTruthy();
  expect(JSON.parse(localStorage.getItem(PROJECT_STORE_KEY)!).projects[0].videowall.ownershipMigratedAt).toBe(timestamp);
  expect(projectRepository.read().projects[0].videowall?.ownershipMigratedAt).toBe(timestamp);
  first.projects[0].videowall = { ...first.projects[0].videowall!, projectId: undefined, ownershipCleared: true };
  projectRepository.write(first);
  expect(projectRepository.read().projects[0].videowall?.projectId).toBeUndefined();
});

it("persists a queued write only in its original workspace after switching scopes", async () => {
  const adapter = cacheModule.createMemoryProjectCacheAdapter();
  const createAdapter = vi.spyOn(cacheModule, "createIndexedDbProjectCacheAdapter").mockReturnValue(adapter);
  vi.stubGlobal("indexedDB", {});
  const first = { workspaceId: "first", userId: "user" };
  const second = { workspaceId: "second", userId: "user" };
  const firstCache = cacheModule.createProjectCache(first, adapter);
  const secondCache = cacheModule.createProjectCache(second, adapter);
  const project = {
    id: "room", name: "First room", owner: "Owner", stage: "Discovery", status: "alternative", updated: "Now",
    resumeTo: "/wingman/discovery", createdAt: "2026-12-06", updatedAt: "2026-12-06",
  } satisfies StoredProject;
  let releaseWrite!: () => void;
  const delay = new Promise<void>((resolve) => { releaseWrite = resolve; });
  const writeEntry = adapter.set;
  try {
    window.localStorage.clear();
    await firstCache.writeProject({ ...project, id: "removed-room" });
    await secondCache.writeProject({ ...project, id: "removed-room", name: "Second room" });
    await projectRepository.initializeScope!(first);
    adapter.set = vi.fn(async (key, value) => {
      if (key === "workspace:first:user:user:project:room") await delay;
      await writeEntry(key, value);
    });
    projectRepository.write({ projects: [project], proposalDrafts: [], activeProjectId: "room" });
    await vi.waitFor(() => expect(adapter.set).toHaveBeenCalledWith("workspace:first:user:user:project:room", expect.anything()));

    projectRepository.releaseScope!();
    expect(projectRepository.read().projects.some(({ id }) => id === "room")).toBe(false);
    const switchScope = projectRepository.initializeScope!(second);
    releaseWrite();
    await switchScope;
    expect((await firstCache.readIndex()).projectIds).toEqual(["room"]);
    expect((await secondCache.readIndex()).projectIds).toEqual(["removed-room"]);
    expect(projectRepository.read().projects[0].name).toBe("Second room");
  } finally {
    releaseWrite();
    projectRepository.releaseScope!();
    createAdapter.mockRestore();
    vi.unstubAllGlobals();
  }
});
