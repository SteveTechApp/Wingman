import { describe, expect, it } from "vitest";
import type { DiscoverySnapshot } from "../../data/workflowHandoff";
import type { ProjectStoreSnapshot, StoredProject } from "../../features/projects/model/projectTypes";
import { discoveryEntryDraft } from "./discoveryEntryDraft";

const project = (id: string, name: string, answers?: Record<string, string | string[]>): StoredProject => ({
  id,
  name,
  owner: "Customer",
  stage: "Discovery",
  status: "recommended",
  updated: "Today",
  resumeTo: "/wingman/discovery",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...(answers ? { discoveryBrief: { discoveryAnswers: answers } } : {}),
} as StoredProject);

const draft = (overrides: Partial<DiscoverySnapshot> = {}): DiscoverySnapshot => ({
  activeStepIndex: 0,
  state: { answers: { opportunity: "custom-room" } },
  brief: { savedAt: "2026-12-02T12:00:00.000Z" } as DiscoverySnapshot["brief"],
  savedAt: "2026-12-02T12:00:00.000Z",
  ...overrides,
});

const store = (projects: StoredProject[], activeProjectId?: string): ProjectStoreSnapshot => ({
  projects,
  proposalDrafts: [],
  activeProjectId: activeProjectId ?? null,
});

describe("the draft Discovery opens on", () => {
  it("opens the active project's capture over a draft that names no project", () => {
    const unattached = draft();
    const opened = discoveryEntryDraft({
      snapshot: unattached,
      store: store([project("active", "Boardroom", { opportunity: "meeting-room", "room-occupancy": "12" })], "active"),
    });

    expect(opened?.projectId).toBe("active");
    expect(opened?.state.answers).toMatchObject({ opportunity: "meeting-room", "room-occupancy": "12" });
    // The newest draft is not the rep's room, so it cannot be what the page opens.
    expect(opened?.state.answers).not.toMatchObject({ opportunity: "custom-room" });
  });

  it("keeps the active project's own autosave when the draft is that project's", () => {
    const own = draft({ projectId: "active", state: { answers: { opportunity: "meeting-room", "room-occupancy": "26" } } });
    const opened = discoveryEntryDraft({
      snapshot: own,
      store: store([project("active", "Boardroom", { opportunity: "meeting-room" })], "active"),
    });

    expect(opened).toBe(own);
  });

  it("lets a new-room draft be the draft while no project is active", () => {
    const unattached = draft();
    expect(discoveryEntryDraft({ snapshot: unattached, store: store([]) })).toBe(unattached);
  });

  it("does not hand an unattached draft to a project that has no capture", () => {
    // A project with no brief is still the project the app is on; opening the
    // unnamed draft there would attach another room's answers to it by accident.
    expect(discoveryEntryDraft({
      snapshot: draft(),
      store: store([project("active", "Empty room")], "active"),
    })).toBeNull();
  });

  it("opens the project the address names, not the draft another project left", () => {
    const other = draft({ projectId: "other" });
    const opened = discoveryEntryDraft({
      snapshot: other,
      projectId: "active",
      store: store([project("active", "Boardroom", { opportunity: "meeting-room" })], "other"),
    });

    expect(opened?.projectId).toBe("active");
    expect(opened?.state.answers).toMatchObject({ opportunity: "meeting-room" });
  });

  it("returns nothing when the address names a project that is not in the store", () => {
    expect(discoveryEntryDraft({
      snapshot: draft(),
      projectId: "missing",
      store: store([project("active", "Boardroom", { opportunity: "meeting-room" })], "active"),
    })).toBeNull();
  });
});
