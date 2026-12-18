import type { StoredProject } from "../data/projectStore";

/** Same age limit as the quote safety dashboard's stale count. */
export const PROJECT_STALE_DAYS = 14;

/** Whole days since the project was last updated; a bad updatedAt falls back to createdAt. */
export function projectDaysSinceUpdate(
  project: Pick<StoredProject, "updatedAt" | "createdAt">,
  now: Date = new Date(),
): number {
  const updated = Date.parse(project.updatedAt || "");
  const created = Date.parse(project.createdAt || "");
  const stamp = Number.isFinite(updated) ? updated : created;
  if (!Number.isFinite(stamp)) return 0;
  const elapsed = now.getTime() - stamp;
  return elapsed > 0 ? Math.floor(elapsed / 86_400_000) : 0;
}
