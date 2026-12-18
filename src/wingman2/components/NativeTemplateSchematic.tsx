import { useMemo } from "react";
import type { RoomTemplate, TemplateBomRow } from "../lib/roomTemplates";
import { buildTemplateVisualDiagram } from "../lib/schematic/templateVisualDiagram";
import { downloadBlob } from "../lib/downloadBlob";
import { TechnicalSchematic } from "./TechnicalSchematic";

export function NativeTemplateSchematic({ template, rows, onEditEquipment, onReviewConnections }: { template: RoomTemplate; rows: TemplateBomRow[]; onEditEquipment?: () => void; onReviewConnections?: () => void }) {
  const model = useMemo(() => buildTemplateVisualDiagram(template, rows), [template, rows]);
  async function exportConceptVisio() {
    const { buildVsdxBlob } = await import("../lib/visioExport");
    downloadBlob(await buildVsdxBlob(model), `${model.id}-equipment-concept.vsdx`);
  }
  return <TechnicalSchematic model={model.technicalSchematic} onExportConceptVisio={exportConceptVisio} onEditEquipment={onEditEquipment} onReviewConnections={onReviewConnections} />;
}
