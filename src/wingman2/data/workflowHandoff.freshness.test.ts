import { beforeEach, describe, expect, it } from "vitest";
import { PROJECT_STORE_KEY } from "../features/projects/persistence/projectRepository";
import { DISCOVERY_BRIEF_KEY, DISCOVERY_SNAPSHOT_KEY, readLatestDiscoveryBrief } from "./workflowHandoff";

const projectRecord = (savedAt: string) => ({
  projects: [{
    id: "room-a",
    name: "Room A",
    owner: "Customer",
    stage: "Discovery",
    status: "recommended",
    updated: "Today",
    resumeTo: "/wingman/recommendations",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: savedAt,
    discoveryBrief: { savedAt, roomModel: { customer: "Room A", sourceCount: "One source" } },
  }],
  proposalDrafts: [],
  activeProjectId: "room-a",
});

describe("latest Discovery brief selection", () => {
  beforeEach(() => window.localStorage.clear());

  it("uses a newer autosaved Discovery draft instead of the older project brief", () => {
    window.localStorage.setItem(PROJECT_STORE_KEY, JSON.stringify(projectRecord("2026-11-04T10:00:00.000Z")));
    window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
      projectId: "room-a",
      activeStepIndex: 4,
      state: { answers: { sources: "five-eight-sources" } },
      brief: { savedAt: "2026-11-04T10:05:00.000Z", roomModel: { sourceCount: "5-8 sources" } },
      savedAt: "",
    }));

    expect(readLatestDiscoveryBrief()?.roomModel?.sourceCount).toBe("5-8 sources");
  });

  it("keeps the saved project brief when the browser draft is older", () => {
    window.localStorage.setItem(PROJECT_STORE_KEY, JSON.stringify(projectRecord("2026-11-04T10:05:00.000Z")));
    window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
      projectId: "room-a",
      activeStepIndex: 4,
      state: {},
      brief: { savedAt: "2026-11-04T10:00:00.000Z", roomModel: { sourceCount: "One source" } },
      savedAt: "",
    }));

    expect(readLatestDiscoveryBrief()?.roomModel?.sourceCount).toBe("One source");
  });

  it("keeps the project's own brief over a newer draft that names no project", () => {
    window.localStorage.setItem(PROJECT_STORE_KEY, JSON.stringify(projectRecord("2026-11-04T10:00:00.000Z")));
    window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
      activeStepIndex: 2,
      state: { answers: { sources: "one-source" } },
      brief: { savedAt: "2026-11-04T10:30:00.000Z", roomModel: { sourceCount: "5-8 sources" } },
      savedAt: "",
    }));

    expect(readLatestDiscoveryBrief()?.roomModel?.sourceCount).toBe("One source");
  });

  it("does not use another project's snapshot when the active project has no brief", () => {
    const savedAt = "2026-11-04T10:00:00.000Z";
    window.localStorage.setItem(PROJECT_STORE_KEY, JSON.stringify({
      projects: [
        {
          id: "room-a", name: "Room A", owner: "Customer A", stage: "Discovery", status: "recommended",
          updated: "Today", resumeTo: "/wingman/recommendations", createdAt: savedAt, updatedAt: savedAt,
          discoveryBrief: { savedAt, roomModel: { customer: "Room A", sourceCount: "5-8 sources" } },
        },
        {
          id: "room-b", name: "Room B", owner: "Customer B", stage: "Discovery", status: "alternative",
          updated: "Today", resumeTo: "/wingman/discovery", createdAt: savedAt, updatedAt: savedAt,
        },
      ],
      proposalDrafts: [],
      activeProjectId: "room-b",
    }));
    window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
      projectId: "room-a",
      activeStepIndex: 4,
      state: {},
      brief: { savedAt: "2026-11-04T10:05:00.000Z", roomModel: { sourceCount: "5-8 sources" } },
      savedAt: "",
    }));

    expect(readLatestDiscoveryBrief()).toBeNull();
  });

  it("does not use an unattached draft or legacy brief when the active project has no brief", () => {
    const savedAt = "2026-11-04T10:00:00.000Z";
    window.localStorage.setItem(PROJECT_STORE_KEY, JSON.stringify({
      projects: [{
        id: "room-b", name: "Room B", owner: "Customer B", stage: "Discovery", status: "alternative",
        updated: "Today", resumeTo: "/wingman/discovery", createdAt: savedAt, updatedAt: savedAt,
      }],
      proposalDrafts: [],
      activeProjectId: "room-b",
    }));
    window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
      activeStepIndex: 2,
      state: {},
      brief: { savedAt: "2026-11-04T10:30:00.000Z", roomModel: { sourceCount: "5-8 sources" } },
      savedAt: "",
    }));
    window.localStorage.setItem(DISCOVERY_BRIEF_KEY, JSON.stringify({
      savedAt: "2026-11-04T10:30:00.000Z", roomModel: { sourceCount: "9+" },
    }));

    expect(readLatestDiscoveryBrief()).toBeNull();
  });

  it("ignores a snapshot naming a missing project when no project is open", () => {
    window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify({
      projectId: "deleted-room",
      activeStepIndex: 1,
      state: {},
      brief: { savedAt: "2026-11-04T10:00:00.000Z", roomModel: { sourceCount: "5-8 sources" } },
      savedAt: "",
    }));

    expect(readLatestDiscoveryBrief()).toBeNull();
  });
});
