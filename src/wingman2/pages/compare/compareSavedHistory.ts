import type { StoredCompareRun } from "../../features/projects";
import { readProjectSnapshot } from "../../lib/storeSnapshotReader";
import { savedHistoryRuns } from "../../lib/compareHistory";

export function savedComparisonRuns() {
  const store = readProjectSnapshot();
  const project = store.projects.find((item) => item.id === store.activeProjectId);
  return savedHistoryRuns((project?.compareRuns ?? []) as StoredCompareRun[]);
}

export function savedComparisonCount(): number {
  return savedComparisonRuns().length;
}
