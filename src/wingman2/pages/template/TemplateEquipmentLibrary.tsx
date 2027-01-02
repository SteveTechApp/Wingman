import { EquipmentLibraryPanel } from "../../components/EquipmentLibraryPanel";
import { projectScopeSection } from "../../lib/projectScope";
import { replaceTemplateEquipment, restoreTemplateEquipment, templateLibraryProduct } from "../../lib/templateEquipmentSubstitution";
import type { TemplateBomRow } from "../../lib/roomTemplates";

export function TemplateEquipmentLibrary({ name, selectedRows, mutateRows }: {
  name: string;
  selectedRows: TemplateBomRow[];
  mutateRows: (update: (current: TemplateBomRow[]) => TemplateBomRow[]) => void;
}) {
  return <EquipmentLibraryPanel locations={[{ id: "room", name: name }]}
  onSelect={(item, _location, quantity) => {
    const added = templateLibraryProduct(item, quantity);
    mutateRows(rows => [...rows, added]);
  }}
  replacement={{
    targets: selectedRows.filter(row => row.qty > 0 && row.status !== "excluded" && !["engineering", "maintenance"].includes(projectScopeSection(row)))
      .map(row => ({ id: row.id, label: `${row.model || row.sku} · ${row.role}`, quantity: row.qty, substitution: row.substitution })),
    onReplace: (id, item, consent) => {
      const updated = replaceTemplateEquipment(selectedRows.find(row => row.id === id)!, item, consent);
      mutateRows(rows => rows.map(row => row.id === id ? updated : row));
    },
    onRestore: id => mutateRows(rows => rows.map(row => row.id === id ? restoreTemplateEquipment(row) : row)),
  }} />;
}
