/**
 * Input revision locks for saved results.
 *
 * A saved ranking, explanation, readiness score or approval is only true for
 * the Discovery brief and governed product data it was computed from. This
 * module produces one comparable lock and tells callers whether a saved result
 * has drifted. It is deterministic and side-effect free so it can run on load,
 * after a product correction and in tests.
 */
import { PRODUCT_DATA_MANIFEST, productDataManifestHash } from "./productDataRevision";
import { normaliseProjectTopology } from "./projectTopology";
import { sha256Hex } from "./sha256";
import type { StoredProject } from "../data/projectStore";

export type ResultRevisionLock = {
  briefRevision: string;
  productDataVersion: string;
  /** Requirements and product selections that also drive readiness and design. */
  projectInputsRevision?: string;
};

export type RevisionDriftKind = "brief" | "product-data" | "project-inputs";

export type RevisionEvaluation = {
  stale: boolean;
  kinds: RevisionDriftKind[];
  reasons: string[];
  saved: ResultRevisionLock | null;
  current: ResultRevisionLock;
};

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stable(item === undefined ? null : item)).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined && typeof item !== "function")
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

let cachedProductDataVersion: string | null = null;

/**
 * The governed product-data version: the tracked product-data manifest plus the
 * governed technical profiles digest recorded in that manifest. Any port,
 * power, lifecycle or profile change moves this value.
 */
export function governedProductDataVersion(): string {
  if (cachedProductDataVersion) return cachedProductDataVersion;
  const manifestPart = productDataManifestHash().slice(0, 12);
  const profilePart = (PRODUCT_DATA_MANIFEST.governance?.contentDigest ?? "").slice(0, 12);
  cachedProductDataVersion = `pd1-${manifestPart}-${profilePart}`;
  return cachedProductDataVersion;
}

function projectInputsRevision(
  project: Pick<StoredProject, "requirements" | "productSelections"> | null | undefined,
): string | undefined {
  if (!project) return undefined;
  const requirements = (project.requirements ?? [])
    .map((item) => ({
      id: item.id,
      label: item.label,
      value: item.value,
      category: item.category,
      source: item.source,
      status: item.status,
      whyItMatters: item.whyItMatters,
    }))
    .sort((a, b) => `${a.id}|${a.label}|${a.value}`.localeCompare(`${b.id}|${b.label}|${b.value}`));
  const productSelections = (project.productSelections ?? [])
    .map((item) => ({
      sku: item.sku,
      quantity: item.quantity ?? 1,
      title: item.title ?? "",
      category: item.category ?? "",
      family: item.family ?? "",
      systemRole: item.systemRole ?? "",
      status: item.status ?? "alternative",
    }))
    .sort((a, b) => `${a.sku}|${a.systemRole ?? ""}`.localeCompare(`${b.sku}|${b.systemRole ?? ""}`));
  return `pi1-${sha256Hex(stable({ requirements, productSelections })).slice(0, 16)}`;
}

/** Stable revision of the structured brief inputs that drive recommendations and design. */
export function briefRevision(brief: StoredProject["discoveryBrief"] | null | undefined): string {
  if (!brief) return "brief:none";
  const payload = {
    roomModel: brief.roomModel ?? null,
    // Match project persistence before comparing captured and reopened designs.
    topology: brief.topology ? normaliseProjectTopology(brief.topology) : null,
    discoveryAnswers: brief.discoveryAnswers ?? null,
    discoveryNotes: brief.discoveryNotes ?? null,
    roomDecision: brief.roomDecision ?? null,
  };
  return `br1-${sha256Hex(stable(payload)).slice(0, 16)}`;
}

/** The lock a result computed now should carry. */
export function currentResultRevision(
  brief: StoredProject["discoveryBrief"] | null | undefined,
  project?: Pick<StoredProject, "requirements" | "productSelections"> | null,
): ResultRevisionLock {
  const inputs = projectInputsRevision(project);
  return {
    briefRevision: briefRevision(brief),
    productDataVersion: governedProductDataVersion(),
    ...(inputs ? { projectInputsRevision: inputs } : {}),
  };
}

export function normalizeResultRevisionLock(value: unknown): ResultRevisionLock | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const savedBrief = String(record.briefRevision ?? "").trim();
  const savedProductData = String(record.productDataVersion ?? "").trim();
  const savedInputs = String(record.projectInputsRevision ?? "").trim();
  if (!savedBrief || !savedProductData) return undefined;
  return {
    briefRevision: savedBrief,
    productDataVersion: savedProductData,
    ...(savedInputs ? { projectInputsRevision: savedInputs } : {}),
  };
}

export function evaluateSavedRevision(
  saved: ResultRevisionLock | null | undefined,
  current: ResultRevisionLock,
): RevisionEvaluation {
  const normalized = normalizeResultRevisionLock(saved) ?? null;
  if (!normalized) {
    return { stale: false, kinds: [], reasons: [], saved: null, current };
  }
  const kinds: RevisionDriftKind[] = [];
  const reasons: string[] = [];
  if (normalized.briefRevision !== current.briefRevision) {
    kinds.push("brief");
    reasons.push("Discovery brief changed since this result was saved.");
  }
  if (normalized.productDataVersion !== current.productDataVersion) {
    kinds.push("product-data");
    reasons.push("Governed product data changed since this result was saved.");
  }
  // Compare project inputs only when both locks recorded them. Results saved
  // from a brief-only surface keep working; once recomputed with a project they
  // carry the inputs lock and later requirement or selection changes expire them.
  if (normalized.projectInputsRevision && current.projectInputsRevision
    && normalized.projectInputsRevision !== current.projectInputsRevision) {
    kinds.push("project-inputs");
    reasons.push("Project requirements or product selections changed since this result was saved.");
  }
  return { stale: kinds.length > 0, kinds, reasons, saved: normalized, current };
}

/** True when a saved lock is absent (legacy) or still matches the project inputs. */
export function savedRevisionIsCurrent(
  saved: ResultRevisionLock | null | undefined,
  brief: StoredProject["discoveryBrief"] | null | undefined,
  project?: Pick<StoredProject, "requirements" | "productSelections"> | null,
): boolean {
  if (!normalizeResultRevisionLock(saved)) return true;
  return !evaluateSavedRevision(saved, currentResultRevision(brief, project)).stale;
}

/** True when saved recommendation evidence carries a stale flag or its lock drifted. */
export function recommendationEvidenceIsStale(
  evidence: Pick<NonNullable<StoredProject["recommendationEvidence"]>, "inputRevision" | "stale"> | null | undefined,
  brief: StoredProject["discoveryBrief"] | null | undefined,
  project?: Pick<StoredProject, "requirements" | "productSelections"> | null,
): boolean {
  if (!evidence) return false;
  if (evidence.stale) return true;
  if (!normalizeResultRevisionLock(evidence.inputRevision)) return false;
  return !savedRevisionIsCurrent(evidence.inputRevision, brief, project);
}

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

/**
 * Mark saved results on a project as stale when their brief or governed
 * product-data lock has moved. Expired approvals go back to draft so an old
 * approval cannot be issued against new inputs. The design revision itself is
 * recomputed by the design refresh/compile path.
 */
export function markProjectResultStaleness(project: StoredProject): StoredProject {
  const current = currentResultRevision(project.discoveryBrief, project);
  let nextProject = project;

  const evidence = project.recommendationEvidence;
  if (evidence && normalizeResultRevisionLock(evidence.inputRevision)) {
    const evaluation = evaluateSavedRevision(evidence.inputRevision, current);
    nextProject = {
      ...nextProject,
      recommendationEvidence: {
        ...evidence,
        stale: evaluation.stale,
        staleKinds: evaluation.stale ? evaluation.kinds : undefined,
        staleReasons: evaluation.stale ? evaluation.reasons : undefined,
      },
    };
  }

  // Discovery saves evidence on the brief itself; expire it too so the brief
  // panel and any downstream reader cannot present an old recommendation as current.
  const briefEvidence = project.discoveryBrief?.recommendationEvidence;
  if (project.discoveryBrief && briefEvidence && normalizeResultRevisionLock(briefEvidence.inputRevision)) {
    const evaluation = evaluateSavedRevision(briefEvidence.inputRevision, current);
    nextProject = {
      ...nextProject,
      discoveryBrief: {
        ...project.discoveryBrief,
        recommendationEvidence: {
          ...briefEvidence,
          stale: evaluation.stale,
          staleKinds: evaluation.stale ? evaluation.kinds : undefined,
          staleReasons: evaluation.stale ? evaluation.reasons : undefined,
        },
      },
    };
  }

  if (project.proposal) {
    const proposal = project.proposal;
    const readinessEvaluation = proposal.readinessRevision
      ? evaluateSavedRevision(proposal.readinessRevision, current)
      : null;
    const designRevisionEvaluation = proposal.designRevision?.sourceRevision
      ? evaluateSavedRevision(proposal.designRevision.sourceRevision, current)
      : null;
    const approvalSaved = proposal.approvalRevision ?? proposal.designRevision?.sourceRevision ?? proposal.readinessRevision;
    const approvalEvaluation = approvalSaved ? evaluateSavedRevision(approvalSaved, current) : null;
    const approvalLocks = [
      proposal.approvalRevision ? evaluateSavedRevision(proposal.approvalRevision, current) : null,
      designRevisionEvaluation,
      readinessEvaluation,
    ].filter((evaluation): evaluation is RevisionEvaluation => Boolean(evaluation));
    const approvalPending = proposal.approvalStatus === "approved" || proposal.approvalStatus === "pending";
    const approvalExpired = approvalPending && approvalLocks.some((evaluation) => evaluation.stale);
    const staleEvaluations = [
      readinessEvaluation,
      designRevisionEvaluation,
      approvalExpired ? approvalEvaluation : null,
    ].filter((evaluation): evaluation is RevisionEvaluation => Boolean(evaluation?.stale));
    const stale = staleEvaluations.length > 0;
    const kinds = unique<RevisionDriftKind>(staleEvaluations.flatMap((evaluation) => evaluation.kinds));
    const reasons = unique([
      ...staleEvaluations.flatMap((evaluation) => evaluation.reasons),
      ...(approvalExpired ? ["Approval expired because the Discovery brief or governed product data changed. Refresh the design and submit it again."] : []),
    ]);
    const legacyStale = Boolean(proposal.stale && !proposal.readinessRevision && !proposal.designRevision?.sourceRevision);

    if (approvalExpired) {
      nextProject = {
        ...nextProject,
        proposal: {
          ...proposal,
          approvalStatus: "draft",
          submittedBy: undefined,
          submittedAt: undefined,
          submittedRevisionHash: undefined,
          approvedBy: undefined,
          approvedAt: undefined,
          approvedRevisionHash: undefined,
          approvalRevision: undefined,
          approvalComments: "Approval expired because the Discovery brief or governed product data changed. Refresh the design and submit it again.",
          stale: true,
          staleKinds: kinds,
          staleReasons: reasons,
        },
      };
    } else if (readinessEvaluation || designRevisionEvaluation || legacyStale) {
      const nextProposalStale = stale || legacyStale;
      const nextKinds = unique<RevisionDriftKind>([
        ...kinds,
        ...(nextProposalStale && !stale ? (proposal.staleKinds ?? []) : []),
      ]);
      const nextReasons = unique([
        ...reasons,
        ...(nextProposalStale && !stale ? (proposal.staleReasons ?? []) : []),
      ]);
      nextProject = {
        ...nextProject,
        proposal: {
          ...proposal,
          stale: nextProposalStale,
          staleKinds: nextProposalStale ? (nextKinds.length ? nextKinds : kinds) : undefined,
          staleReasons: nextProposalStale ? (nextReasons.length ? nextReasons : reasons) : undefined,
        },
      };
    }
  }

  return nextProject;
}

/** Product-data version parts exposed for display and tests; never includes generatedAt. */
export function governedProductDataVersionParts() {
  return {
    manifestHashShort: productDataManifestHash().slice(0, 12),
    schemaVersion: PRODUCT_DATA_MANIFEST.schemaVersion,
    profileCount: PRODUCT_DATA_MANIFEST.governance?.profileCount ?? 0,
  };
}
