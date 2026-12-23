import { routeCatalogByKey } from "../app/routeCatalog";
import { normaliseProjectTopology, type ProjectTopology } from "./projectTopology";
import { TEMPLATE_PRE_ISSUE_STAGE_PARAM } from "./templatePreIssuePass";

/**
 * The routes and evidence a rep recorded for a template's room route review.
 *
 * A built-in template has no saved project, so the reviewed topology belongs to
 * the template itself. Keeping it under the template id lets the review page
 * revalidate the same routes the builder wrote back.
 */
export const TEMPLATE_ROUTE_REVIEW_KEY_PREFIX = "wingman:template-route-review:v1";

export function templateRouteReviewStorageKey(templateId: string) {
  return `${TEMPLATE_ROUTE_REVIEW_KEY_PREFIX}:${templateId}`;
}

export function readTemplateRouteReviewTopology(templateId: string): ProjectTopology | null {
  if (!templateId || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(templateRouteReviewStorageKey(templateId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const topology = normaliseProjectTopology(parsed);
    const hasContent = topology.locations.length > 0 || topology.devices.length > 0 || topology.connections.length > 0
      || Boolean(topology.signalRequirements?.length) || Boolean(topology.operatingModes?.length)
      || Boolean(topology.signalExclusions?.length) || Boolean(topology.technicalCheckRecords?.length);
    return hasContent ? topology : null;
  } catch {
    return null;
  }
}

export function writeTemplateRouteReviewTopology(templateId: string, topology: unknown): ProjectTopology {
  const normalised = normaliseProjectTopology(topology);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(templateRouteReviewStorageKey(templateId), JSON.stringify(normalised));
  }
  return normalised;
}

/** The template page's Proposal tab, opened on the technical-checks stage. */
export function templateRouteReviewReturnUrl(templateId: string): string {
  const params = new URLSearchParams({ [TEMPLATE_PRE_ISSUE_STAGE_PARAM]: "blockers" });
  return `${routeCatalogByKey.templates.path}/${encodeURIComponent(templateId)}?${params}`;
}
