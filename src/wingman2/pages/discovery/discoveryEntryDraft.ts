import type { DiscoverySnapshot } from "../../data/workflowHandoff";
import type { ProjectStoreSnapshot, StoredProject } from "../../features/projects/model/projectTypes";
import { getCurrentWorkflowProjectFromSnapshot } from "../../features/projects/model/projectSelectors";
import { discoverySnapshotFromProject } from "./discoverySnapshotFromProject";

/**
 * The draft Discovery opens on, chosen from the address and the project store.
 *
 * The address naming a project decides it: that project's own autosave when the
 * stored draft is the same project's, its saved brief otherwise. With no project
 * in the address, the active project still wins over a draft that names no
 * project — the newest snapshot is otherwise whatever ran last, and a live check
 * would open the rep's own room over a capture that belongs to someone else. A
 * draft that names no project is a room the rep has not attached yet, so it is
 * the draft only while there is no project to prefer; it survives in storage and
 * is not the reason a saved project's capture disappears.
 */
export function discoveryEntryDraft({
  snapshot,
  projectId,
  store,
}: {
  snapshot: DiscoverySnapshot | null;
  projectId?: string | null;
  store: ProjectStoreSnapshot;
}): DiscoverySnapshot | null {
  if (projectId) {
    const project = store.projects.find((candidate) => candidate.id === projectId);
    if (!project) return null;
    return snapshot?.projectId === projectId ? snapshot : discoverySnapshotFromProject(project);
  }

  const active: StoredProject | null = getCurrentWorkflowProjectFromSnapshot(store);
  if (!active) return snapshot;
  if (snapshot?.projectId === active.id) return snapshot;
  return active.discoveryBrief ? discoverySnapshotFromProject(active) : null;
}
