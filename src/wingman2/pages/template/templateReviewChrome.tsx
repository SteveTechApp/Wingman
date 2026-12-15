import type { TemplateBomRow } from "../../lib/roomTemplates";
import { canonicalManufacturerName, isWyreStormManufacturer } from "../../lib/equipmentLibrary";
import { TEMPLATE_DESIGN_STEP_PARAM } from "../../lib/templateDesignStep";

export const tabs = ["Room design", "Drawings", "Proposal"] as const;
export type Tab = (typeof tabs)[number];
export const tabId = (tab: Tab) => tab.toLowerCase().replaceAll(" ", "-");
export const drawingViews = [
  { id: "native", label: "System schematic" },
  { id: "generated", label: "Equipment block diagram" },
  { id: "excalidraw", label: "Reference diagram" },
] as const;

export function normalizeProductIdentity(row: TemplateBomRow): TemplateBomRow {
  if (!row.manufacturer?.trim()) return row;
  const manufacturer = canonicalManufacturerName(row.manufacturer);
  if (isWyreStormManufacturer(manufacturer)) return { ...row, manufacturer, productRelationship: undefined };
  return { ...row, manufacturer, owner: row.owner === "wyrestorm" ? "integrator" : row.owner, productRelationship: row.productRelationship || "complementary" };
}

export function templateTabSearch(search: URLSearchParams, tab: Tab, preIssueStageParam: string): URLSearchParams | null {
  const next = new URLSearchParams(search);
  let changed = false;
  if (tab !== "Proposal" && next.has(preIssueStageParam)) {
    next.delete(preIssueStageParam);
    changed = true;
  }
  if (tab !== "Room design" && next.has(TEMPLATE_DESIGN_STEP_PARAM)) {
    next.delete(TEMPLATE_DESIGN_STEP_PARAM);
    changed = true;
  }
  return changed ? next : null;
}

export function TemplateStepActions({ designStep, onChooseTab, onChooseStep }: {
  designStep: "brief" | "schedule" | "review";
  onChooseTab: (tab: Tab) => void;
  onChooseStep: (step: "brief" | "schedule" | "review") => void;
}) {
  return <div className="wm-review-step-actions">
    {designStep !== "brief" && <button type="button" onClick={() => onChooseStep(designStep === "review" ? "schedule" : "brief")}>Previous step</button>}
    <button type="button" onClick={() => { if (designStep === "review") onChooseTab("Proposal"); else onChooseStep(designStep === "brief" ? "schedule" : "review"); }}>
      {designStep === "brief" ? "Review equipment and services" : designStep === "schedule" ? "Review assumptions and checks" : "Preview proposal"}
    </button>
  </div>;
}
