/**
 * Read-only slice of the project store for code that runs outside the full
 * project workspace. The project feature registers its richer store reader
 * when loaded; browsers where that chunk has not loaded yet fall back to the
 * persisted snapshot. Keeping this path separate lets Compare read project
 * outcomes and saved history without pulling the project command workspace
 * into its route graph.
 */

import { PROJECT_STORE_EVENT } from "./projectStoreEvents";

const PROJECT_STORE_KEY = "wingman-project-store-v1";

export type ProjectStoreSnapshotProject = {
  id?: unknown;
  name?: unknown;
  isDemo?: unknown;
  dealOutcome?: unknown;
  dealOutcomeWhy?: unknown;
  productSelections?: unknown;
  stage?: unknown;
  compareRuns?: unknown;
};

export type ProjectStoreSnapshotSlice = {
  activeProjectId?: unknown;
  projects: ProjectStoreSnapshotProject[];
};

let registeredReader: (() => unknown) | null = null;
let snapshotRevision = 0;

/** Listen for local store writes and cross-tab storage changes. */
export function subscribeProjectSnapshot(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === PROJECT_STORE_KEY) listener();
  };
  window.addEventListener(PROJECT_STORE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(PROJECT_STORE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

if (typeof window !== "undefined") {
  subscribeProjectSnapshot(() => {
    snapshotRevision += 1;
  });
}

export function registerProjectStoreReader(reader: () => unknown): void {
  registeredReader = reader;
  snapshotRevision += 1;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PROJECT_STORE_EVENT));
}

export function projectSnapshotRevision(): number {
  return snapshotRevision;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeSnapshot(value: unknown): ProjectStoreSnapshotSlice {
  const record = asRecord(value);
  if (!record) return { projects: [] };
  const projects = Array.isArray(record.projects)
    ? record.projects.filter(
        (project): project is ProjectStoreSnapshotProject => asRecord(project) !== null,
      )
    : [];
  return { activeProjectId: record.activeProjectId, projects };
}

export function readProjectSnapshot(): ProjectStoreSnapshotSlice {
  if (registeredReader) {
    try {
      return normalizeSnapshot(registeredReader());
    } catch {
      // Fall through to the persisted snapshot when the live reader fails.
    }
  }

  if (typeof window === "undefined") return { projects: [] };

  try {
    const raw = window.localStorage.getItem(PROJECT_STORE_KEY);
    if (!raw) return { projects: [] };
    return normalizeSnapshot(JSON.parse(raw) as unknown);
  } catch {
    return { projects: [] };
  }
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

export type DealOutcomeRecord = {
  projectId: string;
  projectName: string;
  outcome: "won" | "lost" | "deferred";
  why: string;
  productSkus: string[];
  stage: string;
};

/** Collect all projects with a deal outcome set. */
export function collectDealOutcomes(): DealOutcomeRecord[] {
  const { projects } = readProjectSnapshot();
  const records: DealOutcomeRecord[] = [];

  for (const project of projects) {
    if (project.isDemo || !project.dealOutcome) continue;

    records.push({
      projectId: text(project.id),
      projectName: text(project.name) || "Untitled",
      outcome: project.dealOutcome as "won" | "lost" | "deferred",
      why: text(project.dealOutcomeWhy),
      productSkus: (Array.isArray(project.productSelections) ? project.productSelections : [])
        .map((selection) =>
          selection && typeof selection === "object"
            ? text((selection as { sku?: unknown }).sku).toUpperCase()
            : "",
        )
        .filter(Boolean),
      stage: text(project.stage),
    });
  }

  return records;
}
