import { readProjectStore } from "../../data/projectStore";
import { savedHistoryRuns } from "../../lib/compareHistory";

export function savedComparisonRuns() {
  const store = readProjectStore();
  const project = store.projects.find((item) => item.id === store.activeProjectId);
  return savedHistoryRuns(project?.compareRuns ?? []);
}

export function savedComparisonCount(): number {
  return savedComparisonRuns().length;
}
