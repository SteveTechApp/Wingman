import { readProjectStore, saveProposalVisualAsset, type StoredProject } from "../../../features/projects";
import { differentRoomDimensions, discoverySurveyDimensions } from "../../../lib/discoverySurveyDimensions";
import { hasDrawnCablePath, type VisualDesign } from "../../../lib/visualDesign";
import { cableTag } from "./schematicLayout";

export const DRAWINGS = {
  schematic: { id: "discovery-connectivity-schematic", label: "Schematic", title: "connectivity schematic", kind: "technical-schematic" },
  "3d": { id: "discovery-room-model", label: "3D room model", title: "3D room model", kind: "room-concept" },
} as const;
export type DrawingMode = keyof typeof DRAWINGS;

export function drawingSvg(canvas: SVGSVGElement, mode: DrawingMode) {
  const clone = canvas.cloneNode(true) as SVGSVGElement;
  const live = canvas.viewBox.baseVal;
  const width = Math.round(mode === "3d" ? live.width : Number(clone.getAttribute("width")));
  const height = Math.round(mode === "3d" ? live.height : Number(clone.getAttribute("height")));
  if (!width || !height) return null;
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
  clone.removeAttribute("class");
  clone.removeAttribute("style");
  clone.querySelectorAll("[data-editor-only]").forEach((element) => element.remove());
  clone.querySelectorAll('[role="button"]').forEach((element) => {
    for (const attribute of ["role", "tabindex", "aria-pressed", "style"]) element.removeAttribute(attribute);
  });
  return { markup: new XMLSerializer().serializeToString(clone), width, height };
}

export function saveDiscoveryDrawing(project: StoredProject, design: VisualDesign, canvas: SVGSVGElement, mode: DrawingMode) {
  const drawing = drawingSvg(canvas, mode);
  if (!drawing) return null;
  const { id, title, kind } = DRAWINGS[mode];
  const { markup, width, height } = drawing;
  const brief = project.discoveryBrief;
  const sizeConflict = differentRoomDimensions(
    discoverySurveyDimensions(brief?.discoveryAnswers, brief?.roomModel?.roomDimensions), brief?.topology?.roomPlan?.dimensions,
  );
  const warnings = mode === "schematic" ? [
    ...(!design.runs.length ? ["Cable connections are open."] : []),
    ...design.runs.flatMap((run, index) => {
      const open = [!run.fromPort || !run.toPort ? "endpoint ports" : "", run.transport === "unknown" ? "transport" : "",
        !run.services.length ? "signal services" : "", !run.measured ? "measured length" : ""].filter(Boolean);
      return open.length ? [`${cableTag(run, index)}: confirm ${open.join(", ")}.`] : [];
    }),
  ] : [
    ...(sizeConflict ? ["The room planner and site survey have different dimensions. Review both before issue."] : []),
    ...design.devices.filter((device) => device.positionOpen).map((device) => `${device.name}: position open.`),
    ...design.runs.flatMap((run, index) => hasDrawnCablePath(run) ? [] : [`${cableTag(run, index)}: physical route open.`]),
  ];
  const siteConditions = project.discoveryBrief?.roomModel?.siteConditions;
  const siteFields = {
    "site-room-structure": "Fixing support", "site-wall-construction": "Wall fixings", "site-ceiling-construction": "Overhead access",
    "site-view-obstructions": "Sightlines", "site-containment-type": "Containment", "site-cable-route": "Route constraints",
    "site-power-rack": "Power and equipment space", "site-electrical-capacity": "Electrical capacity and interference",
    "site-installation-logistics": "Installation access", "site-access-constraints": "Site restrictions",
  };
  const siteNotes = siteConditions && typeof siteConditions === "object" ? Object.entries(siteFields).flatMap(([key, label]) => {
    const value = (siteConditions as Record<string, unknown>)[key];
    return typeof value === "string" && value.trim() ? [`Discovery · ${label}: ${value.trim()}`] : [];
  }) : [];
  const asset = saveProposalVisualAsset(project.id, {
    id, kind, title: `${project.name} ${title}`, purpose: "proposal", status: "review-required",
    source: { productSkus: [...new Set(design.devices.flatMap((item) => item.sku ? [item.sku] : []))] },
    render: { svg: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`, width, height },
    caption: "Generated from the saved Discovery brief.",
    assumptions: [mode === "3d" ? "Furniture and equipment shapes are indicative." : "The schematic shows signal flow. Review physical routes in Discovery."],
    warnings: [...warnings, ...siteNotes],
  });
  const stored = readProjectStore().projects.find((item) => item.id === project.id)?.visualAssets?.find((item) => item.id === id);
  return asset?.revision === stored?.revision ? asset : null;
}
