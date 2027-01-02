/**
 * AV-over-IP switch sizing from governed technical profiles.
 *
 * The switch range is small enough to size deterministically: add up the
 * endpoints, their PoE draw, their access ports and the controller port, then
 * fit them into the governed switch capacities (ports, PoE ports, PoE budget
 * and SFP+ uplinks). When one switch is not enough the plan recommends several
 * switches and the core/uplink layout needed to join local switches to a
 * central rack.
 */
import governedTechnicalProfiles from "../../../data/governance/wyrestorm-technical-profiles.json";
import { resolveDiscoveryExactCounts } from "./discoveryExactCounts";
import { networkHdFamily } from "./productChainValidation";
import type { ProjectDevice, ProjectTopology } from "./projectTopologyTypes";

type UnknownRecord = Record<string, unknown>;
type SwitchFamily = "1GbE" | "10GbE";

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function finiteNumber(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(text(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function positiveCount(value: unknown): number {
  const parsed = finiteNumber(value);
  return parsed !== null && parsed > 0 ? Math.floor(parsed) : 0;
}

const profileBySku = new Map<string, UnknownRecord>();
for (const item of (Array.isArray(asRecord(governedTechnicalProfiles).profiles)
  ? asRecord(governedTechnicalProfiles).profiles as unknown[]
  : [])) {
  const profile = asRecord(item);
  const sku = text(profile.sku).toUpperCase();
  if (sku) profileBySku.set(sku, profile);
}

type SwitchModel = {
  sku: string;
  name: string;
  family: SwitchFamily;
  /** Copper access ports: PoE + non-PoE. For the 24X this is its 24 total ports including the 4 shared SFP+ ports. */
  dataPorts: number;
  poePorts: number;
  sfpPlusPorts: number;
  poeBudgetWatts: number;
};

function buildSwitchModel(sku: string, name: string, family: SwitchFamily): SwitchModel | null {
  const profile = profileBySku.get(sku);
  if (!profile) return null;
  const specs = asRecord(profile.specs);
  const poePorts = positiveCount(specs.poePortCount);
  const nonPoePorts = positiveCount(specs.nonPoePortCount);
  return {
    sku,
    name,
    family,
    dataPorts: poePorts + nonPoePorts,
    poePorts,
    sfpPlusPorts: positiveCount(specs.sfpPlusPortCount),
    poeBudgetWatts: Math.max(0, finiteNumber(specs.poeBudgetWatts) ?? 0),
  };
}

export const SWITCH_MODELS: readonly SwitchModel[] = [
  buildSwitchModel("M4250-GSM4212PX-10P", "Netgear M4250 8-port 1GbE PoE+ switch", "1GbE"),
  buildSwitchModel("M4250-GSM4230PX-26P", "Netgear M4250 24-port 1GbE PoE+ switch", "1GbE"),
  buildSwitchModel("M4250-GSM4248PX-40P", "Netgear M4250 40-port 1GbE PoE+ switch", "1GbE"),
  buildSwitchModel("M4300-XSM4316PA-16X", "Netgear M4300 16-port 10GbE PoE+ switch", "10GbE"),
  buildSwitchModel("M4300-XSM4324CS-24X", "Netgear M4300 24-port 10GbE non-PoE switch", "10GbE"),
].filter((model): model is SwitchModel => Boolean(model));

const modelBySku = new Map(SWITCH_MODELS.map((model) => [model.sku, model]));
const modelsByFamily: Record<SwitchFamily, SwitchModel[]> = {
  "1GbE": SWITCH_MODELS.filter((model) => model.family === "1GbE").sort((a, b) => a.dataPorts - b.dataPorts),
  "10GbE": SWITCH_MODELS.filter((model) => model.family === "10GbE"),
};
const M4300_POE_ACCESS = modelBySku.get("M4300-XSM4316PA-16X")!;
const M4300_FIBRE_CORE = modelBySku.get("M4300-XSM4324CS-24X")!;

export function isAvoipNetworkSwitchSku(sku: string): boolean {
  return modelBySku.has(text(sku).toUpperCase());
}

/** Guidance sentence for a switch product page, generated from the governed model facts. */
export function switchGuidanceForSku(rawSku: string): string | null {
  const model = modelBySku.get(text(rawSku).toUpperCase());
  if (!model) return null;
  if (model.family === "1GbE") {
    const nextStep = model.poePorts >= 40
      ? "if more is needed, it adds another M4250 switch and links local switches to a central core switch with SFP+ fibre"
      : `if not, it steps up to a larger M4250 model or several switches with ${model.sfpPlusPorts} SFP+ fibre uplinks to a core switch`;
    return `Wingman uses the source and display counts from the project and the selected NetworkHD 100, 400 or 500 endpoints to add up ports and PoE draw. It recommends this model when the total fits ${model.poePorts} PoE+ ports and the ${model.poeBudgetWatts}W budget; ${nextStep}.`;
  }
  if (model.sku === M4300_POE_ACCESS.sku) {
    return `Wingman uses the source and display counts from the project and the selected NetworkHD 600 endpoints to add up ports and PoE draw against the ${model.poePorts} PoE+ ports and ${model.poeBudgetWatts}W budget. If one switch is not enough, it recommends extra 16PA switches and an ${M4300_FIBRE_CORE.sku} core switch for the fibre uplink. No customer confirmation of the count is needed.`;
  }
  return `Wingman checks the project's 10G port count and SFP+ fibre links for this non-PoE switch. For PoE endpoints it pairs local ${M4300_POE_ACCESS.sku} switches over 10G copper. The ${model.sfpPlusPorts} SFP+ ports are shared with four copper ports, so the switch has ${model.dataPorts} ports in total.`;
}

/** Shared Discovery count reader so every surface sizes the same project identically. */
export function discoverySourceDisplayCounts(
  brief: { discoveryAnswers?: unknown; roomModel?: unknown } | null | undefined,
): { sourceCount: number | null; displayCount: number | null } {
  if (!brief) return { sourceCount: null, displayCount: null };
  const resolved = resolveDiscoveryExactCounts({
    answers: asRecord(brief.discoveryAnswers),
    roomModel: asRecord(brief.roomModel),
  });
  return {
    sourceCount: resolved.counts.sources.count,
    displayCount: resolved.counts.displays.count,
  };
}

type EndpointLoad = {
  family: SwitchFamily;
  poeWatts: number;
  reservedWatts: number;
  localSupply?: boolean;
  powerIssue?: string;
  needsPoe: boolean;
  fibre: boolean;
  accessPorts: number;
};

const endpointCache = new Map<string, EndpointLoad | null>();

function switchFamilyFromSku(sku: string): SwitchFamily | null {
  const family = networkHdFamily(sku);
  if (!family) return null;
  return family === "600" ? "10GbE" : "1GbE";
}

function hasOnlyFibreNetworkTransport(profile: UnknownRecord | undefined): boolean {
  const networkPorts = Array.isArray(profile?.ports)
    ? (profile.ports as unknown[]).map(asRecord).filter((port) => text(port.category) === "network")
    : [];
  if (!networkPorts.length) return false;
  const hasSfp = networkPorts.some((port) => /sfp/i.test(text(port.connector)));
  const hasCopperTransport = networkPorts.some((port) => {
    const connector = text(port.connector);
    const detail = text(port.detail);
    return /rj-?45|8-pin/i.test(connector) && !/control|management|auxiliary|out-of-band/i.test(detail);
  });
  return hasSfp && !hasCopperTransport;
}

function endpointAccessPorts(profile: UnknownRecord | undefined): number {
  const networkPorts = Array.isArray(profile?.ports)
    ? (profile.ports as unknown[]).map(asRecord).filter((port) => text(port.category) === "network")
    : [];
  let accessPorts = 0;
  for (const port of networkPorts) {
    const detail = text(port.detail).toLowerCase();
    if (!/poe|sdvoe|av transport|main av|dante|1gbe av/.test(detail)) continue;
    if (/control|auxiliary|management|out-of-band/.test(detail)) continue;
    accessPorts = Math.max(accessPorts, Math.max(1, positiveCount(port.count)));
  }
  return Math.max(1, accessPorts);
}

function explicitMaxWatts(powerLines: readonly string[]): number | null {
  const values: number[] = [];
  for (const raw of powerLines) {
    const line = text(raw);
    const maxBefore = line.match(/\bmax(?:imum)?\s*(?:power\s*)?(\d+(?:\.\d+)?)\s*w\b/i);
    const maxAfter = line.match(/\b(\d+(?:\.\d+)?)\s*w\b[^.;]{0,35}\bmax(?:imum)?\b/i);
    const value = maxBefore ? Number(maxBefore[1]) : maxAfter ? Number(maxAfter[1]) : null;
    if (value !== null && Number.isFinite(value) && value > 0) values.push(value);
  }
  return values.length ? Math.max(...values) : null;
}

export function endpointLoadForSku(rawSku: string): EndpointLoad | null {
  const sku = text(rawSku).toUpperCase();
  if (!sku) return null;
  if (endpointCache.has(sku)) return endpointCache.get(sku) ?? null;
  const family = switchFamilyFromSku(sku);
  if (!family || !/-(?:TX|RX|TRXF?|TXRX)(?:-|$)/.test(sku)) {
    endpointCache.set(sku, null);
    return null;
  }

  const profile = profileBySku.get(sku);
  const powerLines = (Array.isArray(profile?.power) ? profile.power : []).map(text).filter(Boolean);
  const specs = asRecord(profile?.specs);
  const powerText = [...powerLines, text(specs.powerSupply), text(specs.poeStandard)].join(" ").toLowerCase();
  const fibre = /TRXF\b/i.test(sku) || hasOnlyFibreNetworkTransport(profile);
  const hasPowerInfo = powerLines.length > 0 || text(specs.powerSupply).length > 0;
  const poeMentioned = specs.poe === true || /\b802\.3af\b|\b802\.3at\b|\bpoe\b|poe\+/.test(powerText);
  const needsPoe = !fibre && (poeMentioned || !hasPowerInfo);
  const familyNumber = networkHdFamily(sku) ?? "500";
  const classWatts = /\b802\.3at\b|poe\+/.test(powerText)
    ? 30
    : /\b802\.3af\b/.test(powerText)
      ? 15.4
      : familyNumber === "100"
        ? 15.4
        : 30;
  const statedWatts = explicitMaxWatts(powerLines.filter(line => !/using DC adapter/i.test(line)));
  const load: EndpointLoad = {
    family,
    poeWatts: needsPoe ? (statedWatts ?? classWatts) : 0,
    reservedWatts: needsPoe ? Math.max(statedWatts ?? 0, classWatts) : 0,
    localSupply: /\bDC\b|\bPSU\b/i.test(powerText),
    needsPoe,
    fibre,
    accessPorts: fibre ? 1 : endpointAccessPorts(profile),
  };
  endpointCache.set(sku, load);
  return load;
}

// Reserve at the switch, including cable losses. Controller AC and 802.3af
// options: https://www.wyrestorm.com/global/product/nhd-ctl-pro-v2/
export function networkPowerLoad(sku: string, power?: ProjectDevice["networkPower"]): EndpointLoad | null {
  const load: EndpointLoad | null = sku === "NHD-CTL-PRO-V2"
    ? { family: "1GbE", accessPorts: 1, needsPoe: true, fibre: false, localSupply: true, poeWatts: 15.4, reservedWatts: 15.4 }
    : endpointLoadForSku(sku);
  if (!load?.needsPoe || !power || power.sku.toUpperCase() !== sku) return load;
  if (power.source === "local" && load.localSupply) return { ...load, needsPoe: false, poeWatts: 0, reservedWatts: 0 };
  if (power.source !== "poe" || power.allocatedWatts === undefined) return load;
  const watts = power.allocatedWatts;
  if (!Number.isFinite(watts) || watts < load.poeWatts || watts > 30) {
    return { ...load, powerIssue: `${sku}: verify the switch allocation. It must cover ${load.poeWatts} W and stay within the 30 W PoE+ port limit.` };
  }
  return { ...load, reservedWatts: watts };
}

export type AvoipSwitchInputProduct = { sku?: string; quantity?: number } | string;

export type AvoipSwitchRecommendation = {
  sku: string;
  name: string;
  quantity: number;
  role: string;
  dataPortsPerUnit: number;
  poePortsPerUnit: number;
  poeBudgetWattsPerUnit: number;
  sfpPlusPortsPerUnit: number;
};

export type AvoipSwitchPlan = {
  family: SwitchFamily;
  endpointCount: number;
  missingEndpointCount: number;
  controllerPorts: number;
  totalPortsNeeded: number;
  poeEndpointCount: number;
  poeLoadWatts: number;
  reservedWatts: number;
  powerIssues: string[];
  inputSource: "selected endpoints" | "discovery counts";
  assumptions: string[];
  selectedSwitches: Array<{ sku: string; quantity: number }>;
  hasSelectedSwitch: boolean;
  selectedTenGigSwitch: boolean;
  selectedSwitchCoversPlan: boolean;
  recommendations: AvoipSwitchRecommendation[];
  summary: string;
  uplinkGuidance: string;
};

type Selection = { sku: string; quantity: number };
type LoadUnit = {
  family: SwitchFamily;
  poeWatts: number;
  needsPoe: boolean;
  fibre: boolean;
};

type SwitchBin = {
  model: SwitchModel;
  portsUsed: number;
  poePortsUsed: number;
  poeLoadWatts: number;
  fibrePortsUsed: number;
  role: string;
  empty: boolean;
};

function normaliseProducts(input: ReadonlyArray<AvoipSwitchInputProduct>): Selection[] {
  const totals = new Map<string, number>();
  for (const item of input) {
    const sku = text(typeof item === "string" ? item : item?.sku).toUpperCase();
    if (!sku) continue;
    const quantity = typeof item === "string" ? 1 : positiveCount(item?.quantity) || 1;
    totals.set(sku, (totals.get(sku) ?? 0) + quantity);
  }
  return [...totals.entries()].map(([sku, quantity]) => ({ sku, quantity }));
}

function createBin(model: SwitchModel, role = ""): SwitchBin {
  return {
    model,
    portsUsed: 0,
    poePortsUsed: 0,
    poeLoadWatts: 0,
    fibrePortsUsed: 0,
    role,
    empty: true,
  };
}

function fibreCapacity(model: SwitchModel): number {
  // The 24X has four SFP+ ports shared with copper ports. Reserve one SFP+
  // port per switch for its fibre uplink so fibre endpoints cannot use all
  // four and leave the switch with no way back to the core.
  if (model.sku === M4300_FIBRE_CORE.sku) return Math.max(0, model.sfpPlusPorts - 1);
  return model.sfpPlusPorts;
}

function canPlace(bin: SwitchBin, unit: LoadUnit): boolean {
  const model = bin.model;
  if (model.family !== unit.family) return false;
  if (bin.portsUsed >= model.dataPorts) return false;
  if (unit.fibre) {
    if (model.sfpPlusPorts <= 0) return false;
    if (bin.fibrePortsUsed >= fibreCapacity(model)) return false;
  }
  if (unit.needsPoe) {
    if (model.poePorts <= 0) return false;
    if (bin.poePortsUsed >= model.poePorts) return false;
    if (bin.poeLoadWatts + unit.poeWatts > model.poeBudgetWatts + 0.001) return false;
  }
  return true;
}

function place(bin: SwitchBin, unit: LoadUnit): void {
  bin.portsUsed += 1;
  bin.empty = false;
  if (unit.needsPoe) {
    bin.poePortsUsed += 1;
    bin.poeLoadWatts += unit.poeWatts;
  }
  if (unit.fibre) bin.fibrePortsUsed += 1;
}

function unitsFitOneModel(model: SwitchModel, units: readonly LoadUnit[]): boolean {
  const bin = createBin(model);
  return units.every((unit) => {
    if (!canPlace(bin, unit)) return false;
    place(bin, unit);
    return true;
  });
}

function fillExistingSwitches(
  units: readonly LoadUnit[],
  existingBins: readonly SwitchBin[],
): { bins: SwitchBin[]; remaining: LoadUnit[] } {
  const remaining = [...units];
  const bins = existingBins.map((bin) => createBin(bin.model));
  for (const bin of bins) {
    let index = 0;
    while (index < remaining.length) {
      const unit = remaining[index];
      if (canPlace(bin, unit)) {
        place(bin, unit);
        remaining.splice(index, 1);
      } else {
        index += 1;
      }
    }
  }
  return { bins, remaining };
}

type Allocation = {
  bins: SwitchBin[];
  coreAdded: boolean;
  total24x: number;
};

function allocate1GbE(units: readonly LoadUnit[]): Allocation {
  if (!units.length) return { bins: [], coreAdded: false, total24x: 0 };
  const models = modelsByFamily["1GbE"];
  const bins: SwitchBin[] = [];
  let remaining = [...units];
  while (remaining.length) {
    const single = models.find((model) => unitsFitOneModel(model, remaining));
    if (single) {
      const bin = createBin(single);
      for (const unit of remaining) place(bin, unit);
      bins.push(bin);
      break;
    }
    const largest = models[models.length - 1];
    const bin = createBin(largest);
    const leftovers: LoadUnit[] = [];
    for (const unit of remaining) {
      if (canPlace(bin, unit)) place(bin, unit);
      else leftovers.push(unit);
    }
    if (bin.empty) break;
    bins.push(bin);
    remaining = leftovers;
  }
  return { bins, coreAdded: false, total24x: 0 };
}

function packSequential(
  units: readonly LoadUnit[],
  model: SwitchModel | null,
): SwitchBin[] {
  const bins: SwitchBin[] = [];
  let current: SwitchBin | null = null;
  if (!model) return bins;
  for (const unit of units) {
    if (!current || !canPlace(current, unit)) {
      current = createBin(model);
      bins.push(current);
    }
    place(current, unit);
  }
  return bins;
}

function allocate10GbE(units: readonly LoadUnit[]): Allocation {
  if (!units.length) return { bins: [], coreAdded: false, total24x: 0 };
  const poeUnits = units.filter((unit) => unit.needsPoe && !unit.fibre);
  const fibreUnits = units.filter((unit) => unit.fibre);
  const plainUnits = units.filter((unit) => !unit.needsPoe && !unit.fibre);

  const poeBins = packSequential(poeUnits, M4300_POE_ACCESS);
  for (const bin of poeBins) bin.role = poeBins.length > 1 ? "local PoE access" : "PoE access";

  const fibreBins = packSequential(fibreUnits, M4300_FIBRE_CORE);

  for (const unit of plainUnits) {
    const existing = [...poeBins, ...fibreBins].find((bin) => canPlace(bin, unit));
    if (existing) {
      place(existing, unit);
      continue;
    }
    const bin = createBin(M4300_POE_ACCESS, "10G access (non-PoE)");
    place(bin, unit);
    poeBins.push(bin);
  }

  let coreAdded = false;
  let total24x = fibreBins.length;
  if (fibreBins.length > 0) {
    const first = fibreBins[0];
    const freeSfp = Math.max(0, first.model.sfpPlusPorts - first.fibrePortsUsed);
    const localLinksNeeded = Math.max(0, poeBins.length) + Math.max(0, fibreBins.length - 1);
    if (localLinksNeeded > freeSfp) coreAdded = true;
  } else if (poeBins.length > 1) {
    coreAdded = true;
  }

  if (coreAdded) {
    total24x += 1;
    fibreBins.push(createBin(M4300_FIBRE_CORE, "core switch with SFP+ fibre uplinks"));
  }

  if (fibreBins.length > 0) {
    const coreIndex = coreAdded ? fibreBins.length - 1 : 0;
    fibreBins.forEach((bin, index) => {
      if (poeBins.length > 1 || coreAdded || poeBins.length > 0 || fibreBins.length > 1) {
        bin.role = index === coreIndex ? "core / fibre aggregation" : "fibre access (non-PoE)";
      } else {
        bin.role = "fibre access and SFP+ uplink (non-PoE)";
      }
    });
  }

  return { bins: [...poeBins, ...fibreBins], coreAdded, total24x };
}

function aggregatePlanBins(bins: readonly SwitchBin[]): AvoipSwitchRecommendation[] {
  const groups = new Map<string, SwitchBin[]>();
  for (const bin of bins) {
    const list = groups.get(bin.model.sku) ?? [];
    list.push(bin);
    groups.set(bin.model.sku, list);
  }
  return [...groups.entries()].map(([sku, list]) => {
    const model = modelBySku.get(sku)!;
    const coreRole = list.map((bin) => bin.role).find((role) => /core/i.test(role));
    return {
      sku,
      name: model.name,
      quantity: list.length,
      role: coreRole ?? list[0]?.role ?? (model.family === "10GbE" ? "10G switch" : "1GbE AV switch"),
      dataPortsPerUnit: model.dataPorts,
      poePortsPerUnit: model.poePorts,
      poeBudgetWattsPerUnit: model.poeBudgetWatts,
      sfpPlusPortsPerUnit: model.sfpPlusPorts,
    };
  }).sort((left, right) => {
    const order = [
      "M4250-GSM4212PX-10P",
      "M4250-GSM4230PX-26P",
      "M4250-GSM4248PX-40P",
      "M4300-XSM4316PA-16X",
      "M4300-XSM4324CS-24X",
    ];
    return order.indexOf(left.sku) - order.indexOf(right.sku);
  });
}

function recommendationReason(recommendation: AvoipSwitchRecommendation, family: SwitchFamily): string {
  const facts = recommendation.poePortsPerUnit > 0
    ? `${recommendation.poePortsPerUnit} PoE+ ports and a ${recommendation.poeBudgetWattsPerUnit} W PoE budget`
    : recommendation.sku === M4300_FIBRE_CORE.sku
      ? "24 x 10G copper ports (non-PoE) and 4 shared SFP+ ports (24 ports in total)"
      : `${recommendation.dataPortsPerUnit} ports`;
  const uplink = recommendation.sfpPlusPortsPerUnit > 0
    ? recommendation.sku === M4300_FIBRE_CORE.sku
      ? "4 SFP+ ports shared with four copper ports, with one shared SFP+ port kept free for the fibre uplink"
      : `${recommendation.sfpPlusPortsPerUnit} SFP+ uplink ports for fibre`
    : "";
  const detail = [facts, uplink].filter(Boolean).join(", ");
  const role = recommendation.role && !/^(PoE access|local PoE access|1GbE AV switch|10G switch)$/i.test(recommendation.role)
    ? ` ${recommendation.role.charAt(0).toUpperCase()}${recommendation.role.slice(1)}.`
    : "";
  const quantityPrefix = recommendation.quantity > 1 ? `${recommendation.quantity} × ` : "";
  return `${quantityPrefix}${recommendation.sku} ${family} AV-over-IP switch: ${detail}.${role}`;
}

function formatWatts(watts: number): string {
  const rounded = Math.round(watts * 10) / 10;
  return `${rounded} W`;
}

function formatRecommendationQuantities(recommendations: readonly AvoipSwitchRecommendation[]): string {
  return recommendations.map((item) => `${item.quantity} × ${item.sku}`).join(" + ");
}

function buildUplinkGuidance(
  family: SwitchFamily,
  allocation: Allocation,
  recommendations: readonly AvoipSwitchRecommendation[],
): string {
  if (family === "1GbE") {
    const quantity = recommendations
      .filter((item) => item.sku.startsWith("M4250"))
      .reduce((total, item) => total + item.quantity, 0);
    if (quantity > 1) {
      return "Put one switch in the central rack as the core switch and link each local switch to it with an SFP+ fibre uplink. Each M4250 switch has SFP+ (1G/10G) uplink ports; choose a core model with at least one SFP+ port for each local switch.";
    }
    return "M4250 switches have SFP+ (1G/10G) uplink ports for a fibre link to a central rack or core switch.";
  }

  const poeAccessCount = allocation.bins.filter((bin) => bin.model.sku === M4300_POE_ACCESS.sku && bin.poePortsUsed > 0).length;
  const has24x = allocation.total24x > 0;
  if (poeAccessCount > 1 || (poeAccessCount >= 1 && has24x)) {
    return "The M4300-XSM4316PA-16X has 16 copper 10G PoE+ ports and no SFP+ ports, so a local 16PA cannot terminate fibre itself. Put an M4300-XSM4324CS-24X in the central rack as the core switch, connect the local XSM4316PA-16X switches to it over 10GBASE-T copper, and use the core's shared SFP+ ports for the fibre uplink. If the local run itself must be fibre, add one XSM4324CS-24X per local rack as the fibre termination and link it to the XSM4316PA-16X over 10G copper (or use a third-party fibre media converter).";
  }
  if (has24x) {
    return "The M4300-XSM4324CS-24X has 4 SFP+ ports shared with four copper ports and 24 ports in total. Each 24X keeps one SFP+ port free for its fibre uplink, so plan up to 3 NHD-600-TRXF fibre endpoints per switch; use the shared SFP+ ports for the fibre link to the central rack.";
  }
  return "The M4300-XSM4316PA-16X has 16 copper 10G PoE+ ports and no SFP+ ports. Use a copper 10G link to the core. For a fibre uplink to the central rack, use an M4300-XSM4324CS-24X as the core switch (or add a third-party fibre media converter).";
}

/**
 * Size AV-over-IP PoE and switch ports from the selected products and, when a
 * switch is in the project without endpoints, from the Discovery source and
 * display counts.
 */
export function planAvoipSwitches(input: {
  products: ReadonlyArray<AvoipSwitchInputProduct>;
  topology?: Pick<ProjectTopology, "devices">;
  sourceCount?: number | null;
  displayCount?: number | null;
}): AvoipSwitchPlan | null {
  const selections = normaliseProducts(input.products);
  const assumptions: string[] = [];
  const devices: Array<EndpointLoad> = [];
  const endpointFamilies = new Set<string>();
  let encoders = 0;
  let decoders = 0;
  let flexible = 0;
  let assumedDrawUsed = false;
  // Only apply evidence if the selected quantity matches the physical inventory.
  const powerFor = (sku: string, quantity: number) => {
    const rows = input.topology?.devices?.filter(device => device.sku?.trim().toUpperCase() === sku) ?? [];
    return rows.reduce((sum, row) => sum + row.quantity, 0) === quantity
      ? rows.flatMap(row => Array.from({ length: row.quantity }, () => row.networkPower)) : [];
  };

  for (const selection of selections) {
    const load = endpointLoadForSku(selection.sku);
    if (!load) continue;
    // The quad encoder occupies one network endpoint for four source feeds.
    if (selection.sku === "NHD-124-TX") encoders += 4 * selection.quantity;
    else if (selection.sku === "NHD-128-NDI-TRX" || /-TX(?:-|$)/.test(selection.sku)) encoders += selection.quantity;
    else if (/-RX(?:-|$)/.test(selection.sku)) decoders += selection.quantity;
    else flexible += selection.quantity;
    endpointFamilies.add(networkHdFamily(selection.sku) ?? "500");
    if (load.needsPoe && load.poeWatts === (networkHdFamily(selection.sku) === "100" ? 15.4 : 30)) assumedDrawUsed = true;
    const power = powerFor(selection.sku, selection.quantity);
    for (let index = 0; index < selection.quantity; index += 1) devices.push(networkPowerLoad(selection.sku, power[index]) ?? load);
  }

  const selectedSwitchCounts = new Map<string, number>();
  const existingBins: SwitchBin[] = [];
  for (const selection of selections) {
    const model = modelBySku.get(selection.sku);
    if (!model) continue;
    selectedSwitchCounts.set(selection.sku, selection.quantity);
    for (let index = 0; index < selection.quantity; index += 1) existingBins.push(createBin(model));
  }
  const selectedSwitches = [...selectedSwitchCounts.entries()].map(([sku, quantity]) => ({ sku, quantity }));

  let family: SwitchFamily | null = null;
  if (devices.length) {
    family = endpointFamilies.has("600") ? "10GbE" : "1GbE";
  } else {
    const switchFamilies = new Set(existingBins.map((bin) => bin.model.family));
    if (switchFamilies.has("10GbE")) family = "10GbE";
    else if (switchFamilies.has("1GbE")) family = "1GbE";
  }
  if (!family) return null;

  let inputSource: AvoipSwitchPlan["inputSource"] = "selected endpoints";
  const sourceCount = positiveCount(input.sourceCount);
  const displayCount = positiveCount(input.displayCount);
  const requestedFromInputs = sourceCount + displayCount;
  if (!devices.length) {
    if (requestedFromInputs <= 0) return null;
    inputSource = "discovery counts";
    const defaultSku = family === "10GbE" ? "NHD-600-TRX" : "NHD-500-RX-V2";
    const fallback = endpointLoadForSku(defaultSku);
    const template: EndpointLoad = fallback ?? {
      family,
      poeWatts: family === "10GbE" ? 24 : 30,
      reservedWatts: 30,
      needsPoe: true,
      fibre: false,
      accessPorts: 1,
    };
    for (let index = 0; index < requestedFromInputs; index += 1) devices.push({ ...template });
    assumptions.push(family === "10GbE"
      ? `The Discovery count (${sourceCount} sources, ${displayCount} displays) is sized with NHD-600-TRX endpoints at 24 W each.`
      : `The Discovery count (${sourceCount} sources, ${displayCount} displays) is sized with NHD-500-TX-V2 encoders and NHD-500-RX-V2 decoders at 30 W each.`);
    assumedDrawUsed = true;
  }

  // Dedicated encoders cannot satisfy a display shortage or vice versa.
  // A transceiver can cover one shortfall, never both.
  const missing = Math.max(0, sourceCount - encoders) + Math.max(0, displayCount - decoders) - flexible;
  if (inputSource === "selected endpoints" && missing > 0) {
    const defaultSku = family === "10GbE" ? "NHD-600-TRX" : "NHD-500-RX-V2";
    const fallback = endpointLoadForSku(defaultSku);
    const template: EndpointLoad = fallback ?? {
      family,
      poeWatts: family === "10GbE" ? 24 : 30,
      reservedWatts: 30,
      needsPoe: true,
      fibre: false,
      accessPorts: 1,
    };
    for (let index = 0; index < missing; index += 1) devices.push({ ...template });
    assumptions.push(`The project inputs ask for ${requestedFromInputs} endpoints (${sourceCount} sources, ${displayCount} displays); the switch plan includes the ${missing} additional endpoint${missing === 1 ? "" : "s"} needed for source and display coverage at the ${family} default PoE draw. Confirm endpoint roles before issue.`);
    assumedDrawUsed = true;
  }

  const endpointUnits: LoadUnit[] = [];
  for (const device of devices) {
    endpointUnits.push({
      family: device.family,
      poeWatts: device.reservedWatts,
      needsPoe: device.needsPoe,
      fibre: device.fibre,
    });
    for (let port = 1; port < device.accessPorts; port += 1) {
      endpointUnits.push({ family: device.family, poeWatts: 0, needsPoe: false, fibre: false });
    }
  }
  const controllerPorts = selections
    .filter((selection) => selection.sku === "NHD-CTL-PRO-V2")
    .reduce((total, selection) => total + selection.quantity, 0);
  const controllerPower = powerFor("NHD-CTL-PRO-V2", controllerPorts);
  const controllers = Array.from({ length: controllerPorts }, (_, i) => networkPowerLoad("NHD-CTL-PRO-V2", controllerPower[i])!);
  const controllerUnits: LoadUnit[] = controllers.map(load => ({ ...load, family, poeWatts: load.reservedWatts }));
  if (controllers.some((_, i) => !controllerPower[i])) assumptions.push("Confirm controller power. Allow 15.4 W per NHD-CTL-PRO-V2 unless local AC is recorded.");
  const allUnits = [...endpointUnits, ...controllerUnits];
  const powerIssues = [...new Set([...devices, ...controllers].flatMap(load => load.powerIssue ? [load.powerIssue] : []))];
  assumptions.push(...powerIssues);
  const reservedWatts = Number(allUnits.reduce((sum, unit) => sum + unit.poeWatts, 0).toFixed(3));

  if (assumedDrawUsed) {
    assumptions.push("Where a device does not state its wattage, Wingman uses the PoE class maximum (30 W for 802.3at/PoE+ and 15.4 W for 802.3af), and a conservative 30 W for NetworkHD 500/600 devices whose PoE class is not stated.");
  }

  const recommendations: AvoipSwitchRecommendation[] = [];
  const guidance: string[] = [];
  let selectedSwitchCoversPlan = true;
  for (const speed of ["1GbE", "10GbE"] as const) {
    const units = allUnits.filter(unit => unit.family === speed);
    if (!units.length) continue;
    const allocation = speed === "10GbE" ? allocate10GbE(units) : allocate1GbE(units);
    const required = aggregatePlanBins(allocation.bins);
    guidance.push(buildUplinkGuidance(speed, allocation, required));
    const selected = existingBins.filter(bin => bin.model.family === speed);
    const coreCount = selectedSwitchCounts.get(M4300_FIBRE_CORE.sku) ?? 0;
    if (!fillExistingSwitches(units, selected).remaining.length && coreCount >= allocation.total24x) continue;

    selectedSwitchCoversPlan = false;
    const gaps = required.map(item => ({
      ...item, quantity: item.quantity - (selectedSwitchCounts.get(item.sku) ?? 0),
    })).filter(item => item.quantity > 0);
    recommendations.push(...(gaps.length ? gaps : required));
  }
  if (guidance.length > 1) {
    assumptions.push("Size 1GbE and 10GbE separately. Controller ports and unassigned endpoints are counted on 10GbE. Verify room assignments, uplinks and interoperability.");
  }

  const endpointCount = devices.length;
  const poeEndpointCount = devices.filter((device) => device.needsPoe).length;
  const poeLoadWatts = devices.reduce((total, device) => total + (device.needsPoe ? device.poeWatts : 0), 0);
  const totalPortsNeeded = endpointUnits.length + controllerPorts;

  const poeSentence = poeEndpointCount > 0
    ? `${formatWatts(poeLoadWatts)} of PoE for ${poeEndpointCount} powered endpoint${poeEndpointCount === 1 ? "" : "s"}`
    : "no PoE load";
  const controllerSentence = controllerPorts > 0
    ? ` plus ${controllerPorts} controller port${controllerPorts === 1 ? "" : "s"}`
    : "";
  const reservation = reservedWatts ? ` Reserve ${formatWatts(reservedWatts)} at the switch including any PoE controllers. Verify PSU budget and per-port allocation.` : "";
  const requirement = `This AV-over-IP design has ${endpointCount} endpoint${endpointCount === 1 ? "" : "s"}${controllerSentence}. It needs ${totalPortsNeeded} switch port${totalPortsNeeded === 1 ? "" : "s"} and ${poeSentence}.${reservation}`;
  const sourcePrefix = inputSource === "discovery counts"
    ? `From the project inputs (${sourceCount} sources, ${displayCount} displays): `
    : "";
  const recommendationList = formatRecommendationQuantities(recommendations);

  let summary: string;
  if (selectedSwitchCoversPlan) {
    summary = `${sourcePrefix}${requirement} ${powerIssues.length ? powerIssues.join(" ") : "The plan fits the selected switch profiles subject to site verification."}`;
  } else if (existingBins.length) {
    summary = `${sourcePrefix}${requirement} Add ${recommendationList} to complete the switch and uplink plan.`;
  } else {
    summary = `${sourcePrefix}${requirement} Recommended: ${recommendationList}.`;
  }

  const uplinkGuidance = guidance.join(" ");

  return {
    family,
    endpointCount,
    missingEndpointCount: Math.max(0, missing),
    controllerPorts,
    totalPortsNeeded,
    poeEndpointCount,
    poeLoadWatts,
    reservedWatts,
    powerIssues,
    inputSource,
    assumptions,
    selectedSwitches,
    hasSelectedSwitch: existingBins.length > 0,
    selectedTenGigSwitch: existingBins.some((bin) => bin.model.family === "10GbE"),
    selectedSwitchCoversPlan: selectedSwitchCoversPlan && !powerIssues.length,
    recommendations,
    summary,
    uplinkGuidance,
  };
}

/** Shared project-to-plan adapter for Recommendations and Product Positioning. */
export function planAvoipSwitchesForProject(input: {
  products: ReadonlyArray<AvoipSwitchInputProduct>;
  brief?: { discoveryAnswers?: unknown; roomModel?: unknown; topology?: ProjectTopology } | null;
}): AvoipSwitchPlan | null {
  const counts = discoverySourceDisplayCounts(input.brief);
  return planAvoipSwitches({
    products: input.products,
    topology: input.brief?.topology,
    sourceCount: counts.sourceCount,
    displayCount: counts.displayCount,
  });
}

export function avoipSwitchRecommendationReason(
  recommendation: AvoipSwitchRecommendation,
  family: SwitchFamily,
): string {
  return recommendationReason(recommendation, modelBySku.get(recommendation.sku)?.family ?? family);
}
