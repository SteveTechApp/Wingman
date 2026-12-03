import governedTechnicalProfiles from "../../../data/governance/wyrestorm-technical-profiles.json";
import type { StoredProductSelection } from "../data/projectStore";
import type { DesignAssuranceItem } from "./productAssurance";
import { normaliseProjectTopology } from "./projectTopology";
import type { WallRequirements } from "./videowallOptions";
import { assessVideowallOptions } from "./videowallOptions";

type UnknownRecord = Record<string, unknown>;

export type ProductChainValidationInput = {
  /** The governed product selections making up the proposed BOM. */
  products: StoredProductSelection[];
  /** The captured project topology, when available. */
  topology?: unknown;
  /** Requirement text used for signal-capability checks (e.g. 4K60 4:4:4). */
  requirementText?: string;
  wallRequirements?: WallRequirements | null;
};

function record(value: unknown): UnknownRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function normaliseSku(value: string): string {
  return text(value).toUpperCase().replace(/[^A-Z0-9]+/g, "");
}

const technicalBySku = new Map(
  ((record(governedTechnicalProfiles).profiles as UnknownRecord[]) ?? [])
    .map((profile) => [normaliseSku(text(profile.sku)), profile] as const)
    .filter(([sku]) => Boolean(sku)),
);

function skuOf(product: StoredProductSelection): string {
  return normaliseSku(product.sku);
}

/** Raw (non-normalised) SKU for suffix/prefix pattern matching. */
function rawSku(product: StoredProductSelection): string {
  return text(product.sku).toUpperCase();
}

// Role tokens appear as prefixes (RX-700), suffixes (SW-130-TX-UK, with the
// regional marker after the role) or embedded segments (NHD-500-RX). Match any
// whole hyphen-delimited segment so every real form is recognised.
const ROLE_SEGMENT = /(?:^|-)(TX|TRX|TRXF|RX)(?:-|\s|$)/;

function roleToken(sku: string): string | null {
  const match = sku.toUpperCase().match(ROLE_SEGMENT);
  return match?.[1] ?? null;
}

function isTxLike(sku: string): boolean {
  return roleToken(sku) === "TX";
}

function isTrxLike(sku: string): boolean {
  const token = roleToken(sku);
  return token === "TRX" || token === "TRXF";
}

function isRxLike(sku: string): boolean {
  return roleToken(sku) === "RX";
}

function isMatrixLike(sku: string, profile?: UnknownRecord): boolean {
  return /^MX-/.test(sku) && /MATRIX/.test(text(profile?.productClass));
}

function profileOf(sku: string): UnknownRecord | undefined {
  return technicalBySku.get(skuOf({ sku })) ?? technicalBySku.get(sku);
}

function transportText(profile: UnknownRecord | undefined): string {
  return ((Array.isArray(profile?.transport) ? profile.transport : []) as unknown[])
    .map(text)
    .join(" ")
    .toLowerCase();
}

function usbText(profile: UnknownRecord | undefined): string {
  return ((Array.isArray(profile?.usb) ? profile.usb : []) as unknown[])
    .map(text)
    .join(" ")
    .toLowerCase();
}

export function networkHdFamily(sku: string): string | null {
  // Expects the raw (hyphenated) SKU form, e.g. NHD-500-TX.
  const match = sku.toUpperCase().match(/^NHD-([12456]\d{2})(?:-|$)/);
  if (!match) return null;
  return `${match[1][0]}00`;
}

function connectionHasUsb3(topology: ReturnType<typeof normaliseProjectTopology>): boolean {
  return topology.connections.some((connection) => connection.services.includes("usb-3"));
}

function selectedUsbGenerations(products: StoredProductSelection[]): { sku: string; usb3: boolean }[] {
  return products.map((product) => {
    const profile = profileOf(product.sku);
    const usb = usbText(profile);
    return {
      sku: text(product.sku).toUpperCase(),
      // usbText() is lowercased, so match lowercase forms only.
      usb3: /\busb\s*3\.|\busb 3\b|usb 3\.x|5gbps|10gbps/.test(usb),
    };
  });
}

/**
 * Validates that the products selected for a BOM work together as a signal
 * chain. This is the "what does product A do to product B" layer: a governed
 * profile alone can be perfect, but the BOM can still be broken by mixing
 * NetworkHD generations, pairing a TX with no RX, or sending USB 3.x through
 * a USB 2.0-only path.
 *
 * Results are structured as assurance items (blockers / warnings) so they can
 * be folded into the same release ledger as lifecycle and governed-profile
 * checks, and surface on the proposal's technical release gate.
 */
export function buildNetworkHdChainAssurance(input: ProductChainValidationInput): DesignAssuranceItem[] {
  const items: DesignAssuranceItem[] = [];
  const families = new Map<string, { tx: number; rx: number; unassigned: number }>();
  // Standalone transmit SKUs beside the counts, so a missing receive side can
  // name the part the rep selected instead of only naming the family.
  const familyTransmitters = new Map<string, Set<string>>();
  const topology = normaliseProjectTopology(input.topology);
  const devices = new Map(topology.devices.map(device => [device.id, device]));
  const ipTransports = ["ip-av-vlan", "shared-ip-network", "point-to-point-network"];
  const networkLinks = topology.connections.filter(link => ipTransports.includes(link.transport) &&
    (link.services.includes("av-over-ip") || link.services.includes("video")));
  const documentedFamilies = new Set<string>();
  const txUnits = new Map<string, Set<string>>();
  const rxUnits = new Map<string, Set<string>>();
  const registerUnit = (units: Map<string, Set<string>>, id: string, unit = 1) => {
    const sku = devices.get(id)?.sku;
    if (!sku || !networkHdFamily(sku)) return;
    const key = normaliseSku(sku);
    const assigned = units.get(key) ?? new Set<string>();
    assigned.add(`${id}:${unit}`);
    units.set(key, assigned);
  };
  for (const link of networkLinks) {
    const from = devices.get(link.fromDeviceId)?.sku ?? "";
    const to = devices.get(link.toDeviceId)?.sku ?? "";
    const fromFamily = networkHdFamily(from);
    const toFamily = networkHdFamily(to);
    registerUnit(txUnits, link.fromDeviceId, link.fromUnit);
    registerUnit(rxUnits, link.toDeviceId, link.toUnit);
    if (!fromFamily || !toFamily) continue;
    const sameUnit = link.fromDeviceId === link.toDeviceId && (link.fromUnit ?? 1) === (link.toUnit ?? 1);
    if (fromFamily === toFamily && !sameUnit && !isRxLike(from) && !isTxLike(to)) {
      documentedFamilies.add(fromFamily);
      continue;
    }
    items.push({
      id: `chain-networkhd-route-${link.id}`, severity: "blocker", domain: "network",
      message: `${from} → ${to} cannot carry this NetworkHD stream. Check endpoint roles and use a compatible same-family pair. For cross-family video, record the HDMI connection from a decoder to the next encoder.`,
    });
  }
  for (const route of topology.signalRequirements ?? []) {
    if (!route.services.includes("av-over-ip")) continue;
    const from = devices.get(route.fromDeviceId)?.sku ?? "";
    const to = devices.get(route.toDeviceId)?.sku ?? "";
    const fromFamily = networkHdFamily(from);
    const toFamily = networkHdFamily(to);
    if (fromFamily && toFamily && fromFamily !== toFamily) {
      items.push({
        id: `chain-networkhd-required-stream-${route.id}`, severity: "blocker", domain: "network",
        message: `The required NetworkHD stream from ${from} to ${to} crosses families. Specify compatible stream legs joined by an HDMI decoder-to-encoder handoff.`,
      });
    }
  }
  // A named segment can record a compatible stream through managed switches
  // without inventing a direct cable between the encoder and decoder.
  for (const start of networkLinks) {
    const encoder = devices.get(start.fromDeviceId)?.sku ?? "";
    const family = networkHdFamily(encoder);
    if (!family || isRxLike(encoder) || !start.networkSegmentId || documentedFamilies.has(family)) continue;
    const pending = [start.toDeviceId];
    const visited = new Set<string>();
    for (const id of pending) {
      if (visited.has(id)) continue;
      visited.add(id);
      const device = devices.get(id);
      const sku = device?.sku ?? "";
      if (networkHdFamily(sku) === family && !isTxLike(sku)) {
        documentedFamilies.add(family);
        break;
      }
      if (device?.signalRole !== "infrastructure") continue;
      for (const link of networkLinks) {
        if (link.fromDeviceId === id && link.networkSegmentId === start.networkSegmentId) pending.push(link.toDeviceId);
      }
    }
  }
  const wall = input.wallRequirements;
  const wallUnits = wall && (wall.network === "10g" || wall.network === "any")
    ? assessVideowallOptions(wall).find(option => option.id === "nhd600" && !option.blockers.length)
      ?.equipment.find(equipment => equipment.sku === "NHD-600-TRX")?.quantity
    : undefined;
  for (const product of input.products) {
    const sku = rawSku(product);
    const family = networkHdFamily(sku);
    if (!family || !roleToken(sku)) continue;
    const roles = families.get(family) ?? { tx: 0, rx: 0, unassigned: 0 };
    const quantity = product.quantity ?? 1;
    if (isTxLike(sku) || sku === "NHD-128-NDI-TRX" || product.systemRole === "avoip-encoder") {
      roles.tx += quantity;
      if (isTxLike(sku) && !isTrxLike(sku)) {
        const transmitters = familyTransmitters.get(family) ?? new Set<string>();
        transmitters.add(sku.toUpperCase());
        familyTransmitters.set(family, transmitters);
      }
    } else if (isRxLike(sku) || product.systemRole === "avoip-decoder") roles.rx += quantity;
    else if (isTrxLike(sku)) {
      if (wall && wallUnits && /^NHD-600-TRXF?$/.test(sku) && quantity >= wallUnits) {
        roles.tx += wall.sources;
        roles.rx += wallUnits - wall.sources;
      } else {
        const tx = txUnits.get(skuOf(product)) ?? new Set<string>();
        const rx = rxUnits.get(skuOf(product)) ?? new Set<string>();
        if (new Set([...tx, ...rx]).size <= quantity) {
          roles.tx += tx.size;
          roles.rx += rx.size;
          roles.unassigned += Math.max(0, quantity - new Set([...tx, ...rx]).size);
        } else roles.unassigned += quantity;
      }
    }
    families.set(family, roles);
  }
  if (families.size > 1 && [...families.keys()].some(family => !documentedFamilies.has(family))) {
    items.push({
      id: "chain-networkhd-generation-mix",
      severity: "blocker",
      domain: "network",
      message: "This design uses multiple NetworkHD families. Document each same-family stream path and any HDMI decoder-to-encoder handoff between families.",
    });
  }
  for (const [family, roles] of families) {
    if (!roles.tx || !roles.rx || roles.unassigned) {
      const transmitters = [...(familyTransmitters.get(family) ?? [])];
      const namedTransmitter = transmitters.length
        ? transmitters.join(", ")
        : "";
      const message = roles.tx && !roles.rx && namedTransmitter
        ? `${namedTransmitter} ${transmitters.length === 1 ? "is a" : "are"} transmitter${transmitters.length === 1 ? "" : "s"} with no receiver or transceiver in the BOM. Add the matching receive-side endpoint before quoting.`
        : `Verify the NetworkHD ${family} transmit and receive roles. Assign each transceiver and identify the compatible endpoint at the other end of each stream.`;
      items.push({
        id: `chain-networkhd-endpoint-roles-${family}`, severity: "blocker", domain: "network",
        message,
      });
    } else if (families.size === 1 && !documentedFamilies.has(family) && !wall) {
      items.push({
        id: `chain-networkhd-route-open-${family}`, severity: "warning", domain: "network",
        message: `Confirm the NetworkHD ${family} endpoint pairing on each installed stream path.`,
      });
    }
  }
  return items;
}

export function buildProductChainAssurance(input: ProductChainValidationInput): DesignAssuranceItem[] {
  const items = buildNetworkHdChainAssurance(input);

  // A standalone HDBaseT transmitter with no receiver, transceiver or matrix
  // output to terminate the path cannot deliver video to a display.
  const conventionalProducts = input.products.filter(product => !networkHdFamily(rawSku(product)));
  const hasTrx = conventionalProducts.some((product) => isTrxLike(rawSku(product)));
  const hasRx = conventionalProducts.some((product) => isRxLike(rawSku(product)));
  const hasMatrixOutput = input.products.some((product) => {
    const profile = profileOf(product.sku);
    const transport = transportText(profile);
    // A matrix with an HDBaseT output terminates a TX path; an HDMI-only
    // matrix ("no HDBaseT outputs") does not. Match the positive evidence and
    // exclude the explicit negation before trusting it.
    const hdbtProven = /hdbaset/.test(transport) && !/no hdbaset|no hdbt|without hdbaset/.test(transport);
    return isMatrixLike(product.sku, profile) || (hdbtProven && /matrix|output/.test(transport));
  });
  const standaloneTx = conventionalProducts.filter(
    (product) => isTxLike(rawSku(product)) && !isTrxLike(rawSku(product)),
  );

  for (const tx of standaloneTx) {
    const terminated = hasTrx || hasRx || hasMatrixOutput;
    if (terminated) continue;
    items.push({
      id: `chain-tx-without-rx-${skuOf(tx)}`,
      severity: "blocker",
      domain: "signal",
      sku: text(tx.sku).toUpperCase(),
      message: `${text(tx.sku).toUpperCase()} is a transmitter with no receiver, transceiver or HDBaseT matrix output selected to terminate the path. Add the matching receive side before quoting.`,
    });
  }

  // A receiver with no transmitter and no matrix input path is equally dead.
  if (hasRx && !hasTrx && !standaloneTx.length && !hasMatrixOutput) {
    const rx = conventionalProducts.find((product) => isRxLike(rawSku(product)));
    if (rx) {
      items.push({
        id: `chain-rx-without-tx-${skuOf(rx)}`,
        severity: "blocker",
        domain: "signal",
        sku: text(rx.sku).toUpperCase(),
        message: `${text(rx.sku).toUpperCase()} is a receiver with no transmitter or matrix output selected to feed it. Add the matching transmit side before quoting.`,
      });
    }
  }

  // USB 3.x bandwidth cannot survive a USB 2.0-only extender. When the
  // topology requires a USB 3.x service, every governed product on the USB
  // path must prove USB 3.x.
  const topology = normaliseProjectTopology(input.topology);
  const topologyNeedsUsb3 = connectionHasUsb3(topology);
  const usbGenerations = selectedUsbGenerations(input.products);
  const usb3Capable = usbGenerations.some((item) => item.usb3);
  const usb2OnlyExtender = input.products.some((product) => {
    const profile = profileOf(product.sku);
    const usb = usbText(profile);
    const extensionRole = /extender|extension|kvm|usb routing/.test(`${text(profile?.role)} ${text(profile?.productType)} ${transportText(profile)}`);
    // usbText() is lowercased, so match lowercase forms only.
    return extensionRole && /\busb\s*2\.0\b|usb2\.0/.test(usb) && !/\busb\s*3\./.test(usb);
  });

  if ((topologyNeedsUsb3 || usb3Capable) && usb2OnlyExtender) {
    items.push({
      id: "chain-usb3-through-usb2-extender",
      severity: "blocker",
      domain: "usb",
      message: "The design requires USB 3.x bandwidth, but a USB 2.0-only extender/extension product is in the BOM. USB 3.x will fall back to USB 2.0 speeds - select a USB 3.x-rated extension path or confirm the fallback is acceptable.",
    });
  }

  // Signal capability: 4K60 4:4:4 cannot be claimed over an HDBaseT 2.0 /
  // Class B (10.2Gbps) path. The governed transport strings distinguish the
  // classes, so this check is evidence-based rather than a keyword guess.
  const requirementText = (input.requirementText ?? "").toLowerCase();
  const needs444 = /4k60\s*4:4:4|4:4:4\s*4k60|4k60 4:4:4|4:4:4 @ ?4k60|4k60.*444/.test(requirementText);
  if (needs444) {
    const hdbtProfiles = input.products
      .map((product) => ({ sku: text(product.sku).toUpperCase(), profile: profileOf(product.sku) }))
      .filter((item) => /hdbaset/.test(transportText(item.profile)));
    const onlyClassB = hdbtProfiles.length > 0 && hdbtProfiles.every((item) =>
      /class b|10\.2gbps|hdbaset 2\.0/.test(transportText(item.profile)) &&
      !/class a|18gbps|hdbaset 3\.0/.test(transportText(item.profile)),
    );
    if (onlyClassB) {
      items.push({
        id: "chain-4k60-444-over-classb",
        severity: "blocker",
        domain: "signal",
        message: "The requirement asks for 4K60 4:4:4, but the selected HDBaseT path only proves Class B / 10.2Gbps (HDBaseT 2.0). 4K60 4:4:4 needs an 18Gbps-capable path - confirm the resolution/chroma actually required or upgrade the transport.",
      });
    }
  }

  const hdbtRuns = topology.connections.filter(({ transport, lengthMetres }) =>
    (transport === "hdbaset-2" || transport === "hdbaset-3") &&
    typeof lengthMetres === "number" && Number.isFinite(lengthMetres),
  );
  if (hdbtRuns.length) {
    const skuByDevice = new Map(topology.devices.map(({ id, sku }) => [id, normaliseSku(sku ?? "")]));
    const hdbtProfiles = input.products
      .map((product) => ({ sku: rawSku(product), transport: transportText(profileOf(product.sku)) }))
      .filter((item) => /hdbaset/.test(item.transport));
    for (const item of hdbtProfiles) {
      const reachMatch = item.transport.match(/(\d{2,3})m/);
      if (!reachMatch) continue;
      const reach = Number(reachMatch[1]);
      const sku = normaliseSku(item.sku);
      const longest = Math.max(0, ...hdbtRuns.map((run) => {
        const from = skuByDevice.get(run.fromDeviceId);
        const to = skuByDevice.get(run.toDeviceId);
        // A legacy survey can omit both SKUs. Only infer a match when the BOM
        // names a single HDBaseT product and there is no other endpoint evidence.
        const matches = from === sku || to === sku || (!from && !to && hdbtProfiles.length === 1);
        return matches ? (run.lengthMetres ?? 0) : 0;
      }));
      if (longest > reach) {
        items.push({
          id: `chain-distance-exceeds-${item.sku}`,
          severity: "blocker",
          domain: "signal",
          sku: item.sku,
          message: `${item.sku} has a governed HDBaseT reach of ${reach}m, but its recorded HDBaseT run is ${longest}m. Confirm cable grade and distance or select a longer-reach product.`,
        });
      }
    }
  }

  return items;
}
