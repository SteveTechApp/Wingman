import type { StoredNetworkSchedule, StoredProject, StoredProposalBomRow } from "../features/projects";
import { generateNetworkArchitecture } from "./networkArchitecture";
import { createBlankProjectTopology, projectDeviceLocationId } from "./projectTopology";
import { discoveryNetworkDistributionExcluded } from "./discoveryNetworkScope";
import type { SalesBomRow } from "./salesReadiness";

const code = (sku: string) => sku.trim().toUpperCase();
export const networkRole = "Generated network infrastructure";

type Inputs = Pick<StoredProject, "discoveryBrief" | "productSelections" | "productOmissions">;

// Derive the issue snapshot from authored rows only. Never feed a previous
// generated quantity back into the inventory when an allocation shrinks.
function authoredRows<T extends StoredProposalBomRow>(rows: readonly T[]): T[] {
  return rows.filter(row => row.role !== networkRole).map(row => {
    if (row.networkBaseQty === undefined) return row;
    const original = { ...row, qty: row.networkBaseQty };
    delete original.networkBaseQty;
    return original;
  });
}

export function networkProposal(project: Inputs, rows: readonly StoredProposalBomRow[]) {
  const authored = authoredRows(rows);
  const additions: SalesBomRow[] = [];
  const empty = { additions, schedule: undefined };
  if (discoveryNetworkDistributionExcluded(project.discoveryBrief?.roomModel ?? {})) return empty;
  const topology = project.discoveryBrief?.topology ?? createBlankProjectTopology();
  const omissions = new Set(project.productOmissions?.map(item => code(item.sku)));
  const included = authored.filter(row => row.status !== "excluded" && (!row.type || row.type === "Required"));
  const quantities = new Map<string, number>();
  for (const row of included) quantities.set(code(row.sku), (quantities.get(code(row.sku)) ?? 0) + row.qty);
  const products = [...quantities].map(([sku, quantity]) => ({ sku, quantity }));
  for (const item of project.productSelections ?? []) {
    if (!quantities.has(code(item.sku)) && !omissions.has(code(item.sku))) products.push({ sku: item.sku, quantity: item.quantity ?? 1 });
  }
  const plan = generateNetworkArchitecture(topology, products);
  if (!plan) return empty;
  const schedule: StoredNetworkSchedule = { diagram: [], racks: [], cables: [], checks: [...plan.checks], frames: [] };
  const checks = new Set(schedule.checks);
  const supply = (sku: string, description: string, count: number) => {
    const qty = count - (quantities.get(code(sku)) ?? 0);
    if (qty <= 0) return;
    if (omissions.has(code(sku)) || authored.some(row => code(row.sku) === code(sku) && row.status === "excluded")) {
      checks.add(`${qty} × ${sku} omitted. Confirm alternative supply.`);
      return;
    }
    additions.push({ item: authored.length + additions.length + 1, sku, description, qty, type: "Required",
      role: networkRole, status: "proposed", evidence: "Calculated from the current rack and connection schedule.",
      notes: "Planning quantity. Verify installation, existing equipment and supply before issue." });
  };
  const occupied = new Map<string, Set<number>>();
  const installed = new Map<string, { id: string; unit: number; position?: string }[]>();
  for (const device of topology.devices) {
    for (let unit = 1; unit <= device.quantity; unit++) {
      const rack = projectDeviceLocationId(device, unit);
      const mount = device.unitRackMounts?.[unit];
      const used = occupied.get(rack) ?? new Set<number>();
      if (mount && mount.locationId === rack) {
        for (let j = 0; j < mount.height; j++) used.add(mount.unit + j);
      }
      occupied.set(rack, used);
      if (!device.sku) continue;
      const key = JSON.stringify([rack, code(device.sku)]);
      const list = installed.get(key) ?? [];
      list.push({ id: device.id, unit, position: mount?.locationId === rack
        ? `U${mount.unit + mount.height - 1}${mount.height > 1 ? "–U" + mount.unit : ""} · recorded` : undefined });
      installed.set(key, list);
    }
  }
  const existingSupply = new Set(topology.devices.filter(device => device.thirdParty || device.ownership === "third-party").map(device => device.id));
  const bindings = new Map<string, { id: string; unit: number }>();
  const endpointCounts = new Map<string, number>();
  for (const sw of plan.access) {
    for (const unit of sw.units) {
      const [id, number] = JSON.parse(unit.key);
      if (typeof number === "number" && existingSupply.has(id)) continue;
      endpointCounts.set(unit.sku, (endpointCounts.get(unit.sku) ?? 0) + 1);
    }
  }
  for (const [sku, qty] of endpointCounts) supply(sku, "Network endpoint · " + sku, qty);
  const switches = [...plan.cores.map(core => ({ ...core, id: "Core " + core.id })), ...plan.access];
  const racks = [...new Map(switches.map(sw => [sw.rack.id, sw.rack])).values()];
  const rackName = (rack: typeof racks[number]) => racks.some(other => other.id !== rack.id && other.name === rack.name)
    ? `${rack.name} (${rack.id})` : rack.name;
  for (const rack of racks) {
    if (rack.rackUnits) schedule.frames?.push({ name: rackName(rack), height: rack.rackUnits, occupied: [...(occupied.get(rack.id) ?? [])] });
  }
  for (const sw of switches) {
    const sku = sw.model?.sku ?? "Core model to confirm";
    const existing = installed.get(JSON.stringify([sw.rack.id, sku]))?.shift();
    if (existing) bindings.set(sw.id, existing);
    let position = existing?.position;
    if (!position && sw.rack.rackUnits && sw.model) {
      const used = occupied.get(sw.rack.id) ?? new Set<number>();
      for (let unit = sw.rack.rackUnits; unit > 0; unit--) {
        if (used.has(unit)) continue;
        position = `U${unit} · provisional`;
        used.add(unit);
        occupied.set(sw.rack.id, used);
        break;
      }
      if (!position) checks.add(`${sw.rack.name} has no free rack unit for ${sw.id}.`);
    }
    if (!position) checks.add(`Confirm the mounting position of ${sw.id} in ${sw.rack.name}.`);
    schedule.racks.push([rackName(sw.rack), position ?? "Unplaced", sw.id, sku,
      "watts" in sw ? `${sw.watts} W PoE reserved · ${sw.ports} endpoint ports` : `${sw.ports} × 10G · ${sw.sfp} SFP+`]);
  }
  const rackUnit = (position: string) => Number(position.match(/^U(\d+)/)?.[1] ?? 0);
  schedule.racks.sort((a, b) => a[0].localeCompare(b[0], "en") || rackUnit(b[1]) - rackUnit(a[1]));
  if (schedule.racks.some(row => row[1].includes("provisional"))) checks.add("Allow one rack unit per proposed switch. Verify chassis dimensions, cooling and power.");
  for (const item of plan.equipment) {
    const model = switches.find(sw => sw.model?.sku === item.sku)?.model;
    const installedCount = switches.filter(sw => sw.model?.sku === item.sku && existingSupply.has(bindings.get(sw.id)?.id ?? "")).length;
    supply(item.sku, model?.name ?? item.sku, item.quantity - installedCount);
  }
  const missing = plan.cores.filter(core => !core.model);
  if (missing.length) supply("BY-OTHERS-NET-CORE", "Core switch to engineer against the port schedule", missing.length);
  const routes = new Set<string>();
  const media = new Map<string, number>();
  const cable = (from: string, to: string, medium: string, source: string, target: string) => {
    const first = bindings.get(source);
    const last = bindings.get(target);
    const recorded = first && last && topology.connections.find(route => {
      if (routes.has(route.id)) return false;
      const match = (a: { id: string; unit: number }, b: { id: string; unit: number }) => route.fromDeviceId === a.id && (route.fromUnit ?? 1) === a.unit
        && route.toDeviceId === b.id && (route.toUnit ?? 1) === b.unit;
      return match(first, last) || match(last, first);
    });
    if (recorded) routes.add(recorded.id);
    const length = recorded?.lengthMetres !== undefined ? `${recorded.lengthMetres} m · ${recorded.lengthMode}` : "Survey required";
    schedule.cables.push([`NET-${String(schedule.cables.length + 1).padStart(3, "0")}`, from, to, medium, length]);
    media.set(medium, (media.get(medium) ?? 0) + 1);
  };
  for (const access of plan.access) {
    let port = 0;
    for (const unit of access.units) {
      const [id, number] = JSON.parse(unit.key);
      if (typeof number === "number") bindings.set(unit.key, { id, unit: number });
      for (let i = 1; i <= unit.accessPorts; i++) {
        const end = `${access.id} · port ${++port}`;
        const medium = unit.fibre ? "Endpoint fibre" : unit.family === "10GbE" ? "10GBASE-T" : "1GbE copper";
        cable(unit.label, end, medium, unit.key, access.id);
      }
    }
    const peers = plan.cores.map(core => `Core ${core.id} · ${access.uplinks} × 10G`);
    schedule.diagram.push([`${access.units.length} endpoints`, `${access.id} · ${rackName(access.rack)}`, peers[0] ?? "Local only", peers[1] ?? "No standby"]);
  }
  for (const core of plan.cores) {
    let port = 0;
    for (const path of core.paths) {
      for (let i = 1; i <= path.quantity; i++) {
        cable(`${path.access} · uplink ${core.id}${i}`, `Core ${core.id} · link ${++port}`, path.medium, path.access, "Core " + core.id);
      }
    }
  }
  if (plan.cores.length === 2) {
    const [a, b] = plan.cores;
    cable("Core A", "Core B", a.rack.id === b.rack.id ? "10GBASE-T" : "duplex fibre", "Core A", "Core B");
  }
  for (const [medium, count] of media) supply("BY-OTHERS-NET-" + medium.toUpperCase().replace(/[^A-Z0-9]+/g, "-"), medium + " cable runs", count);
  supply("BY-OTHERS-NET-OPTICS", "10G optical terminations for fibre trunks", plan.fibreLinks * 2);
  supply("BY-OTHERS-NET-ENDPOINT-OPTICS", "Optical terminations for endpoint runs", (media.get("Endpoint fibre") ?? 0) * 2);
  supply("BY-OTHERS-NET-CONVERTERS", "10G copper-to-fibre conversion", plan.converters);
  schedule.checks = [...checks];
  return { schedule, additions };
}

export function networkBom<T extends StoredProposalBomRow>(rows: T[], additions: SalesBomRow[]) {
  const result: (T | SalesBomRow)[] = authoredRows(rows);
  for (const extra of additions) {
    const index = result.findIndex(row => code(row.sku) === code(extra.sku) && row.status !== "excluded"
      && (!row.type || row.type === "Required"));
    if (index < 0) result.push(extra);
    else {
      const row = result[index];
      result[index] = { ...row, networkBaseQty: row.qty, qty: row.qty + extra.qty };
    }
  }
  return result.map((row, i) => ({ ...row, item: i + 1 }));
}

export function networkSections(network?: StoredNetworkSchedule) {
  if (!network) return [];
  return [
    { title: "Network schematic", columns: ["Endpoints", "Access switch", "Path A", "Path B"], rows: network.diagram },
    { title: "Network rack elevations", columns: ["Rack", "Position", "Switch", "Model", "Capacity"], rows: network.racks },
    { title: "Network cable schedule", columns: ["Run", "From", "To", "Medium", "Length"], rows: network.cables },
    { title: "Network installation checks", columns: ["Confirm before installation"], rows: network.checks.map(line => [line]) },
  ].filter(section => section.rows.length);
}

function label(value: string, max = 38) {
  const short = value.length > max ? value.slice(0, max - 1) + "…" : value;
  return short.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Small sheets keep large venues legible in Word and on printed A4 pages.
export function networkDrawings(network?: StoredNetworkSchedule) {
  const images: { title: string; url: string }[] = [];
  if (!network) return images;
  function sheet(title: string, height: number, body: string) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${height}" viewBox="0 0 960 ${height}">
      <rect width="960" height="${height}" fill="white"/><g font-family="Arial,sans-serif" font-size="16" fill="#16344b">
      <text x="20" y="30" font-size="21" font-weight="bold">${label(title, 74)}</text>${body}</g></svg>`;
    images.push({ title, url: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg) });
  }
  const cores = network.racks.filter(row => row[2].startsWith("Core ")).sort((a,b) => a[2].localeCompare(b[2]));
  for (let start = 0; start < network.diagram.length; start += 7) {
    const rows = network.diagram.slice(start, start + 7);
    const height = Math.max(235, 64 + 76 * rows.length);
    let body = "";
    cores.forEach(([rack, , id, sku], i) => {
      const y = i ? height - 92 : 52;
      const bus = 594 + i * 36;
      const color = i ? "#31588b" : "#087568";
      body += `<path stroke="${color}" stroke-width="3" fill="none" d="M${bus} 61 V${height - 22} M${bus} ${y + 38} H663"/>
        <rect x="663" y="${y}" rx="6" width="282" height="74" fill="${color}"/>
        <g fill="white"><text x="677" y="${y+21}" font-weight="bold">${label(id)} · ${label(rack, 17)}</text>
        <text x="677" y="${y+47}">${label(sku, 26)}</text></g>`;
    });
    if (cores.length === 2) body += `<path d="M805 126 V${height-92}" stroke="#31588b" stroke-dasharray="5 3" stroke-width="2"/>`;
    rows.forEach(([units, name, path], i) => {
      const y = 51 + i * 76;
      body += `<rect x="16" y="${y}" width="153" height="58" rx="5" fill="#eef3f7"/>
        <text x="26" y="${y+34}">${label(units)}</text><path d="M169 ${y+29} h27" stroke="#436679" stroke-width="2"/>
        <rect x="196" y="${y}" width="332" height="58" rx="5" fill="#d9eeea"/>
        <text x="207" y="${y+23}" font-weight="bold">${label(name, 32)}</text>
        <text x="207" y="${y+46}">${label(path.replace("Core A · ", ""))}${cores.length ? " per core" : ""}</text>`;
      cores.forEach((_, j) => {
        const cy = y + 19 + 20 * j;
        body += `<path d="M528 ${cy} H${594 + j * 36}" stroke="${j ? "#31588b" : "#087568"}" stroke-width="3"/>
          <circle cx="${594 + j * 36}" cy="${cy}" r="4" fill="${j ? "#31588b" : "#087568"}"/>`;
      });
    });
    sheet("Proposed network · access and core links", height, body);
  }
  for (const frame of network.frames ?? []) {
    const switches = network.racks.filter(row => row[0] === frame.name);
    for (let top = frame.height; top > 0; top -= 20) {
      const count = Math.min(20, top);
      let body = "";
      for (let i = 0; i < count; i++) {
        const unit = top - i;
        const row = switches.find(item => item[1].startsWith(`U${unit} `) || item[1].startsWith(`U${unit}–`));
        const y = 48 + 30 * i;
        const occupied = frame.occupied.includes(unit);
        const fill = row ? occupied ? "#cddfed" : "#c6e9df" : occupied ? "#e1e5e8" : "#f5f8fa";
        body += `<rect x="20" y="${y}" width="920" height="28" fill="${fill}"/>
          <text x="34" y="${y+20}">U${unit}</text><text x="108" y="${y+20}">${row ? label(row[2] + " · " + row[3] + " · " + row[1], 76) : occupied ? "Occupied" : ""}</text>`;
      }
      sheet("Rack elevation · " + frame.name, 60 + count * 30, body);
    }
  }
  return images;
}
