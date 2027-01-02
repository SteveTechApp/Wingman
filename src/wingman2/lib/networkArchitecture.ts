import { endpointLoadForSku, networkPowerLoad, SWITCH_MODELS, isAvoipNetworkSwitchSku } from "./avoipSwitchSizing";
import { effectiveStreamMbps, isAvVideo, isNetworkRoute, multicastKey } from "./networkBandwidth";
import { projectDeviceLocationId, type ProjectTopology, type ProjectLocation } from "./projectTopology";

type Model = typeof SWITCH_MODELS[number];
type Endpoint = NonNullable<ReturnType<typeof endpointLoadForSku>> & {
  key: string; sku: string; label: string; rack: ProjectLocation; controller: boolean;
};
type Bank = { model: Model; units: Endpoint[] };
type Selection = { sku?: string; quantity?: number };
const physical = (id: string, unit = 1) => JSON.stringify([id, unit]);
const code = (sku?: string) => sku?.trim().toUpperCase() ?? "";
const controller = "NHD-CTL-PRO-V2";

// Pack indivisible flows, not just their sum. Three 6.4 Gbps streams need three
// 10G paths even though the aggregate is below 20 Gbps.
function lanes(rates: number[]) {
  const bins: number[] = [];
  for (const rate of rates.sort((a, b) => b - a)) {
    const slot = bins.findIndex(load => load + rate <= 9000);
    if (slot < 0) bins.push(rate);
    else bins[slot] += rate;
  }
  return bins.length;
}

function counts(units: Endpoint[]) {
  return {
    ports: units.reduce((sum, unit) => sum + unit.accessPorts, 0),
    poePorts: units.filter(unit => unit.needsPoe).length,
    watts: Number(units.reduce((sum, unit) => sum + unit.reservedWatts, 0).toFixed(3)),
    fibrePorts: units.filter(unit => unit.fibre).length,
  };
}

export function generateNetworkArchitecture(topology: ProjectTopology, products: readonly Selection[] = []) {
  const checks = new Set<string>();
  const check = (message: string) => checks.add(message);
  const locations = new Map(topology.locations.map(location => [location.id, location]));
  const central = topology.locations.filter(location => location.type === "central-rack");
  const pending: ProjectLocation = { id: "", type: "unknown", name: "Rack unassigned" };
  function rackFor(location?: ProjectLocation) {
    if (!location || location.type === "unknown") return pending;
    if (["central-rack", "room-rack", "local-cupboard"].includes(location.type)) return location;
    const racks = topology.locations.filter(candidate => location.roomId && candidate.roomId === location.roomId
      && candidate.buildingId === location.buildingId && ["room-rack", "local-cupboard"].includes(candidate.type));
    if (racks.length === 1) return racks[0];
    check(`Confirm the serving rack for ${location.name}.`);
    return location;
  }
  const endpoints: Endpoint[] = [];
  const placed = new Map<string, number>();
  const installed = new Map<string, Map<string, number>>();
  const selected = new Map<string, number>();
  const add = (map: Map<string, number>, sku: string, qty: number) => map.set(sku, (map.get(sku) ?? 0) + qty);
  for (const product of products) add(selected, code(product.sku), Number.isSafeInteger(product.quantity) && product.quantity! > 0 ? product.quantity! : 1);
  const assigned = new Set<string>();
  function assign(sku: string, key: string, label: string, location?: ProjectLocation, power?: ProjectTopology["devices"][number]["networkPower"]) {
    const load = networkPowerLoad(sku, power);
    if (!load) return;
    if (load.powerIssue) check(load.powerIssue);
    if (load.needsPoe) check("Verify the installed PSU budget, power allocation per port and cable losses. Unknown supplies reserve the full PoE class at the switch.");
    if (sku === controller && !power) check("Confirm controller AC or PoE. Allow 15.4 W until AC is recorded.");
    if (assigned.has(key)) { check(`Duplicate physical unit ${label}. Confirm inventory.`); return; }
    assigned.add(key);
    const rack = rackFor(location);
    if (!rack.id) check("Assign unplaced equipment to rooms before relying on shared switch capacity.");
    endpoints.push({ ...load, key, sku, label, rack, controller: sku === controller });
  }
  for (const device of topology.devices) {
    const sku = code(device.sku);
    if (!sku) continue;
    add(placed, sku, device.quantity);
    for (let i = 1; i <= device.quantity; i++) {
      const location = locations.get(projectDeviceLocationId(device, i));
      if (isAvoipNetworkSwitchSku(sku)) {
        const byRack = installed.get(sku) ?? new Map<string, number>();
        add(byRack, rackFor(location).id, 1);
        installed.set(sku, byRack);
      }
      assign(sku, physical(device.id, i), `${device.name} #${i}${location ? " · " + location.name : ""}`, location, device.networkPower);
    }
  }
  for (const [sku, qty] of selected) {
    if (sku !== controller && !endpointLoadForSku(sku)) continue;
    for (let i = placed.get(sku) ?? 0; i < qty; i++) assign(sku, JSON.stringify([sku, "unplaced", i]), `${sku} #${i + 1}`);
  }
  if (!endpoints.some(unit => !unit.controller)) return null;
  const modes = topology.operatingModes?.length ? topology.operatingModes.map(mode => mode.id) : [""];
  const devices = new Map(topology.devices.map(device => [device.id, device]));
  const routes = topology.connections.filter(isNetworkRoute).map(route => ({
    route, from: physical(route.fromDeviceId, route.fromUnit), to: physical(route.toDeviceId, route.toUnit),
    rate: effectiveStreamMbps(route, devices.get(route.fromDeviceId)?.sku),
  }));
  for (const { route, from, to } of routes) {
    if (isAvVideo(route) && (!assigned.has(from) || !assigned.has(to))) {
      check("Some network routes lack direct, identified endpoints. Verify equipment and traffic through intermediate switches.");
    }
  }
  const mapped = new Set(routes.filter(item => item.rate && isAvVideo(item.route)).flatMap(item => [item.from, item.to]));
  const peak = (units: Endpoint[]) => {
    const keys = new Set(units.map(unit => unit.key));
    const unknown = units.filter(unit => !unit.controller && !mapped.has(unit.key));
    const reserve = unknown.map(unit => unit.family === "10GbE" ? 10000 : 1000);
    let mbps = 0;
    let links = 1;
    for (const mode of modes) {
      const directions = [new Map<string, number>(), new Map<string, number>()];
      for (const [index, { route, from, to, rate }] of routes.entries()) {
        if (mode && route.operatingModeIds?.length && !route.operatingModeIds.includes(mode)) continue;
        if (keys.has(from) === keys.has(to)) continue;
        const flows = directions[keys.has(from) ? 0 : 1];
        const key = route.bandwidth?.delivery === "unicast" || (!isAvVideo(route) && !route.bandwidth?.multicastGroup) ? String(index) : multicastKey(route);
        const value = rate ?? 10000;
        if (!rate && (!mapped.has(keys.has(from) ? from : to))) continue;
        flows.set(key, Math.max(flows.get(key) ?? 0, value));
      }
      for (const flows of directions) {
        const rates = [...flows.values(), ...reserve];
        mbps = Math.max(mbps, rates.reduce((sum, rate) => sum + rate, 0));
        links = Math.max(links, lanes(rates));
      }
    }
    return { mbps, links, unknown: unknown.length };
  };

  // A larger trunk cannot repair an overloaded encoder or decoder socket.
  for (const unit of endpoints) {
    if (!mapped.has(unit.key)) continue;
    const limit = unit.family === "10GbE" ? 10000 : 1000;
    const { mbps } = peak([unit]);
    if (mbps > limit) check(`${unit.label} requires ${mbps} Mbps through a ${limit} Mbps access link. Reassign streams or change the endpoint.`);
  }

  // Keep all sockets of one appliance together. Reserve the full number of
  // links to each core before accepting the next appliance.
  const banks: Bank[] = [];
  function fit(units: Endpoint[]) {
    const { ports, poePorts, watts, fibrePorts } = counts(units);
    const { links } = peak(units);
    const family = units.find(unit => !unit.controller)?.family ?? "1GbE";
    return SWITCH_MODELS.find(model => model.family === family && model.poePorts >= poePorts
      && model.poeBudgetWatts >= watts && model.sfpPlusPorts >= fibrePorts
      && (family === "1GbE" ? ports <= model.dataPorts && links * 2 <= model.sfpPlusPorts
        : ports + links * 2 <= model.dataPorts));
  }
  for (const unit of endpoints.sort((x, y) => Number(x.controller) - Number(y.controller) || y.reservedWatts - x.reservedWatts)) {
    let allocated = false;
    for (const bank of banks) {
      if (bank.units[0].rack.id !== unit.rack.id || (!unit.controller && (bank.model.family !== unit.family || bank.units[0].fibre !== unit.fibre))) continue;
      const model = fit([...bank.units, unit]);
      if (!model) continue;
      bank.model = model;
      bank.units.push(unit);
      allocated = true;
      break;
    }
    if (!allocated) {
      const model = fit([unit]);
      if (model) banks.push({ model, units: [unit] });
      else check(`No governed access switch fits ${unit.label}. Engineer a dedicated path.`);
    }
  }
  const required = new Map<string, number>();
  const dual = banks.length > 1 || Boolean(topology.operatingModes?.some(mode => /backup|failover|standby/i.test(mode.name)));
  const access = banks.map(({ model, units }, index) => {
    add(required, model.sku, 1);
    const rack = units[0].rack;
    const load = peak(units);
    if (load.unknown) check("Unmapped endpoints reserve full access speed. Confirm routes, codec and peak rates before issue.");
    const uplinks = dual ? load.links : 0;
    const usedPorts = counts(units).ports + (model.family === "10GbE" ? 2 * uplinks : 0);
    const usedSfp = counts(units).fibrePorts + (model.family === "1GbE" ? 2 * uplinks : 0);
    if (uplinks > 1) check("Verify flow distribution across parallel links and supported failover behaviour. Link aggregation alone cannot guarantee placement.");
    return { id: `Access ${index + 1}`, rack, model, units, usedPorts, usedSfp, ...counts(units), ...load, uplinks };
  });
  const coreModel = SWITCH_MODELS.find(model => model.sku === "M4300-XSM4324CS-24X");
  let fibreLinks = 0;
  let converters = 0;
  const cores = dual ? ["A", "B"].map((id, index) => {
    const rack = central[index] ?? central[0] ?? pending;
    let sfp = 0;
    const paths = access.map(sw => {
      const remote = !rack.id || sw.rack.id !== rack.id;
      const optic = remote || sw.model.family === "1GbE";
      if (optic) sfp += sw.uplinks;
      if (remote) {
        fibreLinks += sw.uplinks;
        if (sw.model.family === "10GbE") converters += sw.uplinks;
      }
      return { access: sw.id, quantity: sw.uplinks, medium: remote ? "duplex fibre" : optic ? "SFP+ DAC" : "10GBASE-T" };
    });
    const ports = 1 + access.reduce((sum, sw) => sum + sw.uplinks, 0);
    if (central.length > 1) sfp++;
    const model = coreModel && ports <= coreModel.dataPorts && sfp <= coreModel.sfpPlusPorts ? coreModel : undefined;
    if (model) add(required, model.sku, 1);
    else check(`Core ${id} requires a larger switch with at least ${ports} ports including ${sfp} SFP+. No governed match.`);
    return { id, rack, ports, sfp, model, paths };
  }) : [];
  if (dual) {
    if (central.length < 2) check("Confirm independent core racks, power supplies and physically diverse paths.");
    if (central.length > 1) fibreLinks++;
    check("Verify the reserved core peer link, multicast control, failover protocol and switch fabric capacity. Access switches remain single points of failure.");
  } else check("Single access switch. No switch redundancy.");
  if (converters) check(`Provide ${converters} external 10G copper-to-fibre terminations for copper uplinks, with independent power.`);
  if (fibreLinks) check("Survey each fibre run and verify fibre grade, optics, reach and loss budget at both ends.");
  if (routes.some(item => !item.rate || item.rate > 9000)) check("Verify unknown or over-budget flows against usable 10G lane capacity.");
  const allocation = [...access, ...cores].filter(sw => sw.model);
  for (const [sku, byRack] of installed) {
    for (const [rackId, quantity] of byRack) {
      const local = allocation.filter(sw => sw.model?.sku === sku && sw.rack.id === rackId).length;
      if (local < quantity) check(`Review ${quantity - local} × ${sku} at ${locations.get(rackId)?.name ?? "unassigned rack"} for relocation or spare stock.`);
    }
  }
  const equipment = [...required].map(([sku, quantity]) => {
    const unassigned = Math.max(0, (selected.get(sku) ?? 0) - (placed.get(sku) ?? 0));
    const byRack = installed.get(sku) ?? new Map<string, number>();
    let available = unassigned;
    for (const [rackId, count] of byRack) {
      const local = allocation.filter(sw => sw.model?.sku === sku && sw.rack.id === rackId).length;
      available += Math.min(count, local);
    }
    return { sku, quantity, available, additional: Math.max(0, quantity - available) };
  });
  return { access, cores, equipment, fibreLinks, converters, checks: [...checks] };
}
