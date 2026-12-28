import { routeCatalogByKey } from "../app/routeCatalog";
import { normaliseProjectTopology, type ProjectTopology } from "./projectTopology";
import { TEMPLATE_PRE_ISSUE_STAGE_PARAM } from "./templatePreIssuePass";

/**
 * The routes and evidence a rep recorded for a template's room route review.
 *
 * A built-in template has no saved project, so the reviewed topology belongs to
 * the template itself. Keeping it under the template id lets the review page
 * revalidate the same routes the builder wrote back.
 *
 * The local cache is the fast copy; the workspace server store lets another
 * browser open the same template and see the saved review.
 */
export const TEMPLATE_ROUTE_REVIEW_KEY_PREFIX = "wingman:template-route-review:v1";
export const TEMPLATE_ROUTE_REVIEW_EVENT = "wingman:template-route-review-updated";
export const TEMPLATE_ROUTE_REVIEW_SYNC_META_KEY = "wingman:template-route-review:sync:v1";

let scope = "";
export const reviewScope = () => scope;
export const scopedReviewKey = (key: string) => scope ? key + ":" + scope : key;

export function setReviewScope(next: string) {
  if (scope === next) return;
  scope = next;
  notifyTemplateRouteReview("");
}

if (typeof window !== "undefined") {
  window.addEventListener("wingman:workspace-reset", () => setReviewScope(""));
}

export function templateRouteReviewStorageKey(templateId: string) {
  return scopedReviewKey(`${TEMPLATE_ROUTE_REVIEW_KEY_PREFIX}:${templateId}`);
}

export function nonEmptyTemplateRouteReviewTopology(value: unknown): ProjectTopology | null {
  const topology = normaliseProjectTopology(value);
  const hasContent = topology.locations.length > 0 || topology.devices.length > 0 || topology.connections.length > 0
    || Boolean(topology.signalRequirements?.length) || Boolean(topology.operatingModes?.length)
    || Boolean(topology.signalExclusions?.length) || Boolean(topology.technicalCheckRecords?.length);
  return hasContent ? topology : null;
}

export function notifyTemplateRouteReview(templateId: string) {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  try {
    window.dispatchEvent(new CustomEvent(TEMPLATE_ROUTE_REVIEW_EVENT, { detail: { templateId } }));
  } catch {
    // Older runtimes without CustomEvent need no notification.
  }
}

export function readTemplateRouteReviewTopology(templateId: string): ProjectTopology | null {
  if (!templateId || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(templateRouteReviewStorageKey(templateId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return nonEmptyTemplateRouteReviewTopology(parsed);
  } catch {
    return null;
  }
}

function markTemplateRouteReviewDirty(templateId: string) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(scopedReviewKey(TEMPLATE_ROUTE_REVIEW_SYNC_META_KEY));
    const parsed = raw ? JSON.parse(raw) : {};
    const meta = parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, { serverTimestamp?: string; dirty?: boolean }>
      : {};
    meta[templateId] = { ...meta[templateId], dirty: true };
    window.localStorage.setItem(scopedReviewKey(TEMPLATE_ROUTE_REVIEW_SYNC_META_KEY), JSON.stringify(meta));
  } catch {
    // Storage unavailable: the local cache is still the source for this view.
  }
}

export function writeTemplateRouteReviewTopology(templateId: string, topology: unknown): ProjectTopology {
  const normalised = normaliseProjectTopology(topology);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(templateRouteReviewStorageKey(templateId), JSON.stringify(normalised));
    markTemplateRouteReviewDirty(templateId);
    notifyTemplateRouteReview(templateId);
  }
  return normalised;
}

export function deleteTemplateRouteReview(templateId: string) {
  if (!templateId || typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(templateRouteReviewStorageKey(templateId));
  } catch {
    // Nothing to remove.
  }
  notifyTemplateRouteReview(templateId);
  const owner = scope;
  void import("./routeReviewPersistence")
    .then((module) => { if (scope === owner) module.deletePersistedTemplateRouteReview(templateId); })
    .catch(() => undefined);
}

export async function syncTemplateRouteReview(templateId: string): Promise<ProjectTopology | null> {
  if (!templateId || typeof window === "undefined") return null;
  try {
    const module = await import("./routeReviewPersistence");
    return await module.syncTemplateRouteReviewFromServer(templateId);
  } catch {
    return readTemplateRouteReviewTopology(templateId);
  }
}

/** The template page's Proposal tab, opened on the technical-checks stage. */
export function templateRouteReviewReturnUrl(templateId: string): string {
  const params = new URLSearchParams({ [TEMPLATE_PRE_ISSUE_STAGE_PARAM]: "blockers" });
  return `${routeCatalogByKey.templates.path}/${encodeURIComponent(templateId)}?${params}`;
}
