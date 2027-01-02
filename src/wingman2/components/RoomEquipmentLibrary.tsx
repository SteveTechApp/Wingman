import { lazy, Suspense, useState } from "react";
import type { ProjectTopology } from "../lib/projectTopology";

const RoomLibrary = lazy(() => import("./EquipmentLibraryPanel").then(module => ({ default: module.RoomLibrary })));

export function RoomEquipmentLibrary({ topology, onChange }: { topology: ProjectTopology; onChange: (next: ProjectTopology) => void }) {
  const [open, setOpen] = useState(false);
  const count = topology.devices.filter(device => device.substitution).length;
  return <details className="wm-expert-equipment-library" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Add or replace equipment{count > 0 ? ` · ${count} manual choices to review` : ""}</summary>
    {open && <Suspense fallback={<p role="status">Loading equipment…</p>}>
      <RoomLibrary topology={topology} onChange={onChange} />
    </Suspense>}
  </details>;
}
