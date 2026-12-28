import { useMemo } from "react";
import { generateNetworkArchitecture } from "../lib/networkArchitecture";
import { createBlankProjectTopology, type ProjectTopology } from "../lib/projectTopology";

export function NetworkArchitecture({ topology, products }: {
  topology?: ProjectTopology;
  products?: { sku?: string; quantity?: number }[];
}) {
  const plan = useMemo(() => generateNetworkArchitecture(topology ?? createBlankProjectTopology(), products), [topology, products]);
  if (!plan) return null;
  return <details className="wm-ui-card rounded-2xl border p-4">
    <summary className="font-semibold">Proposed network · {plan.access.length} access switches · {plan.cores.length} cores</summary>
    <p className="my-2 text-sm">Planning estimate based on recorded locations and traffic. Each 10G uplink allows 9 Gbps for streams. {plan.cores.length > 0 && "Each core is sized for the full load."} Review before adding equipment.</p>
    {plan.access.map(sw => <details className="border-t py-2" key={sw.id}>
      <summary>{sw.id} · {sw.rack.name} · {sw.model.sku}</summary>
      <p>{sw.ports} endpoint ports · {sw.poePorts} powered · {sw.watts} / {sw.model.poeBudgetWatts} W</p>
      <p>{sw.usedPorts} / {sw.model.dataPorts} access or shared ports · {sw.usedSfp} / {sw.model.sfpPlusPorts} SFP+ in use</p>
      <p>{sw.fibrePorts} optical endpoint ports · {sw.mbps} Mbps peak per direction · {sw.uplinks} × 10G to each core</p>
      <ul>{sw.units.map(unit => <li key={unit.key}>{unit.label} · {unit.sku} · {unit.poeWatts} W PoE</li>)}</ul>
    </details>)}
    {plan.cores.map(core => <details className="border-t py-2" key={core.id}>
      <summary>Core {core.id} · {core.rack.name} · {core.model?.sku ?? "Engineering review required"}</summary>
      <p>{core.ports} × 10G including {core.sfp} SFP+ ports, with one peer link reserved</p>
      <ul>{core.paths.map(path => <li key={path.access}>{path.access} · {path.quantity} × {path.medium}</li>)}</ul>
    </details>)}
    <h4 className="mt-3 font-semibold">Equipment requirements</h4>
    <p>{plan.fibreLinks} duplex fibre trunks · {plan.fibreLinks * 2} optical ends · {plan.converters} external copper-to-fibre terminations</p>
    {plan.equipment.map(row => <p key={row.sku}>{row.quantity} × {row.sku} · {row.available} available · {row.additional} to place or add</p>)}
    <h4 className="mt-3 font-semibold">Checks before issue</h4>
    <ul className="list-disc pl-5">{plan.checks.map(line => <li key={line}>{line}</li>)}</ul>
  </details>;
}
