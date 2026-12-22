import type { ProjectStoreSnapshot } from "../model/projectTypes";
import { getCurrentWorkflowProjectFromSnapshot } from "../model/projectSelectors";
import { projectRepository } from "./projectRepository";
import { projectSyncService } from "./projectSyncService";
import { registerProjectStoreReader } from "../../../lib/storeSnapshotReader";

export function readProjectStore(): ProjectStoreSnapshot { return projectRepository.read(); }

export function writeProjectStore(snapshot: ProjectStoreSnapshot, options: { syncBackend?: boolean } = {}) {
  const previousStore = readProjectStore();
  const store = projectSyncService.normalizeForStorage(snapshot);
  if (!projectRepository.write(store)) return false;
  if (options.syncBackend !== false) projectSyncService.schedule(store, previousStore);
  return true;
}

export function getCurrentWorkflowProject(snapshot: ProjectStoreSnapshot = readProjectStore()) {
  return getCurrentWorkflowProjectFromSnapshot(snapshot);
}

export function clearActiveProject() {
  const snapshot = readProjectStore();
  writeProjectStore({ ...snapshot, activeProjectId: null });
}

registerProjectStoreReader(() => readProjectStore());
