import type { DiscoverySnapshot } from "../../data/workflowHandoff";
import type { DiscoveryHandoff } from "../../lib/discoveryTemplateHandoff";

export type TemplateRouteReviewRoomBuilderSession = {
  handoff: DiscoveryHandoff;
  stage: "questions" | "equipment" | "review";
  activeStepIndex?: number;
  builderEditScale?: boolean;
};

function draftKey(templateId?: string) { return `wingman:template-builder-draft:${templateId || "new"}`; }
const routeReviewSessionKey = "wingman:template-route-review-room-builder";
export function readTemplateBuilderDraft(templateId?: string): DiscoverySnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(templateId));
    const value = raw ? JSON.parse(raw) : null;
    return value?.state && value?.brief ? value : null;
  } catch { return null; }
}
export function writeTemplateBuilderDraft(snapshot: DiscoverySnapshot, templateId?: string) {
  window.sessionStorage.setItem(draftKey(templateId), JSON.stringify(snapshot));
}
export function clearTemplateBuilderDraft(templateId?: string) {
  window.sessionStorage.removeItem(draftKey(templateId));
}

export function readTemplateRouteReviewRoomBuilderSession(): TemplateRouteReviewRoomBuilderSession | null {
  try {
    const raw = window.sessionStorage.getItem(routeReviewSessionKey);
    const value = raw ? JSON.parse(raw) : null;
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const handoff = value.handoff;
    if (!handoff || typeof handoff !== "object" || Array.isArray(handoff)
      || typeof handoff.routeReviewTemplateId !== "string" || !handoff.routeReviewTemplateId) return null;
    if (value.stage !== "questions" && value.stage !== "equipment" && value.stage !== "review") return null;
    const activeStepIndex = typeof value.activeStepIndex === "number"
      && Number.isFinite(value.activeStepIndex) && value.activeStepIndex >= 0
      ? Math.floor(value.activeStepIndex) : undefined;
    const builderEditScale = typeof value.builderEditScale === "boolean" ? value.builderEditScale : undefined;
    return {
      handoff: handoff as DiscoveryHandoff,
      stage: value.stage,
      ...(activeStepIndex !== undefined ? { activeStepIndex } : {}),
      ...(builderEditScale !== undefined ? { builderEditScale } : {}),
    };
  } catch { return null; }
}

export function writeTemplateRouteReviewRoomBuilderSession(session: TemplateRouteReviewRoomBuilderSession) {
  window.sessionStorage.setItem(routeReviewSessionKey, JSON.stringify(session));
}

export function clearTemplateRouteReviewRoomBuilderSession() {
  window.sessionStorage.removeItem(routeReviewSessionKey);
}
