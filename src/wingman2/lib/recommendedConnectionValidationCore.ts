import type { GovernedProductPort, GovernedProductProfile } from "./governedProductTechnicalData";
import { validateUsbPath } from "../logic/usbPathValidator";
import { documentedExtenderReach } from "./avExtenderModes";

/**
 * Governed connection validation.
 *
 * One shared gate validates a connection between governed products from their
 * stored ports and technical profile: connector type, direction, transport,
 * reach, power and USB path. Recommendations use the result for candidate
 * eligibility; quote/export checks use the same result for the design ledger.
 */

export type ConnectionValidationDimension =
  | "connector"
  | "direction"
  | "transport"
  | "reach"
  | "power"
  | "usb";

export type ConnectionCheckStatus = "pass" | "warning" | "blocker";

export type ConnectionValidationCheck = {
  dimension: ConnectionValidationDimension;
  status: ConnectionCheckStatus;
  code: string;
  message: string;
  evidence: string[];
  offendingSku?: string;
};

export type ConnectionValidationStatus = "pass" | "review" | "blocked";

export type RecommendedConnectionInput = {
  id?: string;
  label?: string;
  /** Source product. Omit only for a third-party topology endpoint. */
  fromSku?: string;
  /** Destination product. Omit only for a third-party topology endpoint. */
  toSku?: string;
  /** For an end-to-end extender kit, validate the single kit profile through its TX and RX ports. */
  mode?: "link" | "kit";
  services?: readonly string[];
  transport?: string;
  lengthMetres?: number;
  lengthMode?: "estimated" | "confirmed" | "unknown";
  powerRequired?: boolean;
  powerDirection?: "from-to" | "to-from";
  usbStandard?: string;
};

export type ConnectionValidationResult = {
  id?: string;
  label?: string;
  fromSku?: string;
  toSku?: string;
  status: ConnectionValidationStatus;
  allowed: boolean;
  checks: ConnectionValidationCheck[];
  blockers: ConnectionValidationCheck[];
  warnings: ConnectionValidationCheck[];
  summary: string;
};

type TransportKind =
  | "hdmi"
  | "displayport"
  | "usb-c"
  | "hdbaset"
  | "fibre"
  | "av-over-ip"
  | "ethernet"
  | "usb"
  | "rs232"
  | "ir"
  | "analog-audio"
  | "dante"
  | "unknown";

type Side = "from" | "to";

type ClassifiedTransport = {
  raw: string;
  kind: TransportKind;
  generation3: boolean;
  fibreMode?: "mm" | "sm";
};

export function text(value: unknown): string {
  return String(value ?? "").trim();
}

export function lower(value: unknown): string {
  return text(value).toLowerCase();
}

export function list(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}

export function unique(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

export function profileRole(profile: GovernedProductProfile | undefined): string {
  return lower(`${profile?.role ?? ""} ${profile?.productClass ?? ""} ${profile?.productType ?? ""}`);
}

function profileFields(profile: GovernedProductProfile | undefined): string {
  if (!profile) return "";
  return [
    ...list(profile.transport),
    ...list(profile.video),
    ...list(profile.audio),
    ...list(profile.usb),
    ...list(profile.network),
    ...list(profile.control),
    ...list(profile.power),
    ...list(profile.physical),
    ...profile.ports.flatMap((port) => [port.connector, port.detail, port.category]),
  ].map(lower).join(" ");
}

export function portText(port: GovernedProductPort): string {
  return lower(`${port.connector ?? ""} ${port.detail ?? ""} ${port.category ?? ""} ${port.evidence ?? ""}`);
}

export function describePort(port: GovernedProductPort): string {
  const detail = text(port.detail);
  const connector = text(port.connector) || "connector not named";
  const direction = text(port.direction) || "direction not stated";
  return `${connector} (${direction}${detail ? `: ${detail}` : ""})`;
}

export function portFamilies(port: GovernedProductPort): Set<string> {
  const raw = `${lower(port.connector)} ${lower(port.detail)}`;
  const usbContext = /\busb\b|usb-?[abc]\b/.test(raw) || lower(port.category) === "usb";
  const families = new Set<string>();
  if (/hdmi/.test(raw)) families.add("hdmi");
  if (usbContext) {
    if (/usb[\s-]?c\b/.test(raw)) families.add("usb-c");
    if (/type\s*a\b|usb[\s-]?a\b|\busb a\b/.test(raw)) families.add("usb-a");
    if (/type\s*b\b|usb[\s-]?b\b|\busb b\b/.test(raw)) families.add("usb-b");
    families.add("usb");
  }
  if (/displayport|display port|\bdp\s*1\.[0-9]/.test(raw)) families.add("displayport");
  if (/hdbaset|\bhdbt\b/.test(raw)) families.add("hdbaset");
  if (/\bsfp\b|fibre|fiber|1000base-[sl]x/.test(raw)) families.add("sfp");
  if (/rj-?45|\b8-pin\b|ethernet|base-t|1gbe|10gbe|100base/.test(raw)) families.add("rj45");
  if (/rs-?232|serial/.test(raw)) families.add("rs232");
  if (lower(port.category) === "audio" || /analog audio|analogue audio|3\.5mm|phoenix|line out|line in|toslink|s\/pdif/.test(raw)) families.add("audio");
  if (/\bir\b/.test(raw)) families.add("ir");
  return families;
}

export function isUsbPort(port: GovernedProductPort): boolean {
  const families = portFamilies(port);
  return ["usb", "usb-a", "usb-b", "usb-c"].some((family) => families.has(family));
}

export function isNetworkPort(port: GovernedProductPort): boolean {
  const families = portFamilies(port);
  return families.has("rj45") || families.has("sfp");
}

export function portDirection(port: GovernedProductPort | undefined): string {
  return lower(port?.direction);
}

export function directionAllows(port: GovernedProductPort | undefined, side: Side): boolean {
  const direction = portDirection(port);
  if (!direction) return false;
  if (direction === "bidirectional") return true;
  return side === "from" ? direction === "output" : direction === "input";
}

function directionRank(port: GovernedProductPort, side: Side): number {
  if (directionAllows(port, side)) return 2;
  if (portDirection(port) === "bidirectional") return 1;
  return 0;
}

export function hasUsbService(services: readonly string[]): boolean {
  return services.some((service) => /usb/i.test(service));
}

function requiresUsb3(services: readonly string[], transport: string, usbStandard?: string): boolean {
  return services.some((service) => /usb-?3\b|usb\s*3\b/i.test(service))
    || /usb-?3\b|usb\s*3\b/i.test(transport)
    || /usb\s*3\b/i.test(usbStandard ?? "");
}

function requiresPower(services: readonly string[], input: RecommendedConnectionInput): boolean {
  return input.powerRequired === true || services.some((service) => /^power$/i.test(service));
}

export function hasVideoService(services: readonly string[]): boolean {
  return services.some((service) => /video/i.test(service)) || services.length === 0;
}

export function classifyTransport(rawTransport: string | undefined, services: readonly string[]): ClassifiedTransport {
  const raw = lower(rawTransport);
  const hasAvoipService = services.some((service) => /av-over-ip|avoip/i.test(service));
  if (!raw || ["unknown", "other"].includes(raw)) {
    return { raw, kind: "unknown", generation3: false };
  }
  if (raw === "hdmi") return { raw, kind: "hdmi", generation3: false };
  if (raw === "displayport") return { raw, kind: "displayport", generation3: false };
  if (raw === "usb-c" || raw === "usbc") return { raw, kind: "usb-c", generation3: false };
  if (/hdbaset|\bhdbt\b/.test(raw)) {
    return { raw, kind: "hdbaset", generation3: /hdbaset[\s-]*3|hdbt[\s-]*3/.test(raw) };
  }
  if (/^fibre|^fiber/.test(raw)) {
    const fibreMode = /(?:fibre|fiber)[\s-]*(?:sm|single)|single[\s-]*mode|\bos2\b/.test(raw)
      ? "sm"
      : /(?:fibre|fiber)[\s-]*(?:mm|multi)|multi[\s-]*mode|\bom[1-4]\b/.test(raw)
        ? "mm"
        : undefined;
    return { raw, kind: "fibre", generation3: false, ...(fibreMode ? { fibreMode } : {}) };
  }
  if (["ip-av-vlan", "shared-ip-network"].includes(raw) || raw === "av-over-ip" || raw === "avoip" || (raw === "point-to-point-network" && hasAvoipService)) {
    return { raw, kind: "av-over-ip", generation3: false };
  }
  if (raw === "point-to-point-network" || raw === "ethernet" || raw === "network") {
    return { raw, kind: "ethernet", generation3: false };
  }
  if (/^usb/.test(raw)) return { raw, kind: "usb", generation3: /3/.test(raw) };
  if (/rs-?232|control/.test(raw)) return { raw, kind: "rs232", generation3: false };
  if (/^ir$/.test(raw)) return { raw, kind: "ir", generation3: false };
  if (/analog|analogue|audio/.test(raw)) return { raw, kind: "analog-audio", generation3: false };
  if (/dante|aes67/.test(raw)) return { raw, kind: "dante", generation3: false };
  return { raw, kind: "unknown", generation3: false };
}

export function profileSupportsKind(profile: GovernedProductProfile | undefined, kind: TransportKind): boolean {
  if (!profile) return false;
  const all = profileFields(profile);
  switch (kind) {
    case "hdmi":
      return /\bhdmi\b/.test(all);
    case "displayport":
      return /displayport|display port|\bdp\s*1\.[0-9]/.test(all);
    case "usb-c":
      return /usb[\s-]?c\b/.test(all);
    case "hdbaset":
      return /hdbaset|\bhdbt\b/.test(all);
    case "fibre":
      return /fibre|fiber|\bsfp\b|1000base-[sl]x/.test(all);
    case "av-over-ip":
      return /avoip|av[\s-]?over[\s-]?ip|networkhd|sdvoe|multicast\s*ip|jpeg\s*2000|h\.?264|h\.?265/.test(all);
    case "ethernet":
      return /ethernet|rj-?45|\bsfp\b|1gbe|10gbe|100base|base-t/.test(all);
    case "usb":
      return /\busb\b|type\s*[ab]\b/.test(all);
    case "rs232":
      return /rs-?232|serial/.test(all);
    case "ir":
      return /\bir\b/.test(all);
    case "analog-audio":
      return /audio|analog|analogue/.test(all);
    case "dante":
      return /dante|aes67/.test(all);
    case "unknown":
      return true;
  }
}

export function profileSupportsFibreMode(profile: GovernedProductProfile | undefined, mode: "mm" | "sm"): boolean {
  if (!profile) return false;
  const all = profileFields(profile);
  if (mode === "sm") return /single[\s-]*mode|\bos[12]\b|\bsmf\b|1000base-lx/i.test(all);
  return /multi[\s-]*mode|\bom[1-4]\b|\bmmf\b|1000base-sx/i.test(all);
}

export function avoipSeries(profile: GovernedProductProfile | undefined): string | undefined {
  if (!profile) return undefined;
  const source = [text(profile.role), ...list(profile.transport), ...list(profile.network)].join(" ");
  return source.match(/\bnetworkhd\s*[-_]?\s*(\d+)\b/i)?.[1];
}

export function profileHdBaseT3(profile: GovernedProductProfile | undefined): boolean {
  if (!profile) return false;
  return /hdbt[\s-]*3|hdbaset[\s-]*3(?:\.0)?/i.test(profileFields(profile));
}

export function portSupportsTransport(
  port: GovernedProductPort,
  profile: GovernedProductProfile | undefined,
  transport: ClassifiedTransport,
  services: readonly string[],
): number {
  const portRaw = portText(port);
  const raw = `${lower(port.connector)} ${lower(port.detail)}`;
  const families = portFamilies(port);
  const category = lower(port.category);
  switch (transport.kind) {
    case "hdmi":
      return families.has("hdmi") ? 10 + (category === "video" ? 2 : 0) : 0;
    case "displayport":
      if (families.has("displayport")) return 10;
      if (families.has("usb-c") && /\bdp\b|displayport|alt-mode/.test(raw)) return 6;
      return 0;
    case "usb-c":
      return families.has("usb-c") ? 10 : 0;
    case "hdbaset": {
      const connectorHdbt = /hdbaset|\bhdbt\b/.test(lower(port.connector));
      const detailHdbt = /hdbaset|\bhdbt\b/.test(lower(port.detail));
      if (connectorHdbt) return 14;
      if (detailHdbt) {
        if (/over hdbaset|ethernet.*hdbaset/i.test(lower(port.detail))) return 7;
        return 12 + (category === "video" ? 2 : 0);
      }
      if (families.has("rj45") && category === "video" && profileSupportsKind(profile, "hdbaset")) return 7;
      return 0;
    }
    case "fibre":
      if (families.has("sfp")) return 12 + (category === "network" || category === "video" ? 2 : 0);
      if (/fibre|fiber/.test(raw)) return 10;
      return 0;
    case "av-over-ip":
    case "ethernet":
    case "dante": {
      if (!isNetworkPort(port)) return 0;
      // A USB-extender link in category usb is not a network AV interface.
      if (category === "usb" && !/ethernet|base-t|1gbe|10gbe/.test(raw)) return 0;
      const rj45 = families.has("rj45") ? 10 : 0;
      const sfp = families.has("sfp") ? 7 : 0;
      const networkBonus = category === "network" ? 2 : 0;
      return Math.max(rj45, sfp) + networkBonus;
    }
    case "usb": {
      if (transport.raw === "usb-extender") {
        const linkPort = isUsbPort(port) && /rj-?45|hdbt|hdbaset|link/i.test(raw);
        if (linkPort) return 9;
      }
      if (!isUsbPort(port)) return 0;
      return 8 + (category === "usb" ? 2 : 0);
    }
    case "rs232":
      return families.has("rs232") || (category === "control" && /rs-?232/.test(raw)) ? 10 : 0;
    case "ir":
      return families.has("ir") || (category === "control" && /\bir\b/.test(raw)) ? 10 : 0;
    case "analog-audio":
      return families.has("audio") ? 10 : 0;
    case "unknown": {
      if (hasUsbService(services) && isUsbPort(port)) return 4;
      if (hasVideoService(services) && (category === "video" || families.has("hdmi") || families.has("displayport") || families.has("usb-c"))) return 3;
      if (services.some((service) => /ethernet|network/i.test(service)) && isNetworkPort(port)) return 3;
      if (services.some((service) => /rs-?232|ir|audio/i.test(service)) && ["rs232", "ir", "audio"].some((family) => families.has(family))) return 3;
      return 0;
    }
  }
}

export function selectPort(
  profile: GovernedProductProfile | undefined,
  side: Side,
  transport: ClassifiedTransport,
  services: readonly string[],
  options?: { allowUndefinedDirection?: boolean; categoryFilter?: (port: GovernedProductPort) => boolean },
): { best?: GovernedProductPort; bestScore: number; matches: GovernedProductPort[] } {
  if (!profile) return { bestScore: 0, matches: [] };
  const scored = profile.ports
    .filter((port) => !options?.categoryFilter || options.categoryFilter(port))
    .map((port) => ({
      port,
      score: portSupportsTransport(port, profile, transport, services),
    }))
    .filter((entry) => entry.score > 0);
  if (!scored.length) return { bestScore: 0, matches: [] };
  const sortPorts = (entries: typeof scored) => [...entries].sort((left, right) =>
    right.score - left.score
    || directionRank(right.port, side) - directionRank(left.port, side)
    || Number(lower(right.port.evidence).length > 0) - Number(lower(left.port.evidence).length > 0));
  const highScore = Math.max(...scored.map((entry) => entry.score));
  const top = scored.filter((entry) => entry.score >= Math.max(4, highScore - 4));
  const sorted = sortPorts(top);
  const directional = sorted.find((entry) => options?.allowUndefinedDirection || directionAllows(entry.port, side)) ?? sorted[0];
  return {
    best: directional?.port,
    bestScore: directional?.score ?? 0,
    matches: sortPorts(top).map((entry) => entry.port),
  };
}

export function portConnectorLabel(ports: GovernedProductPort[]): string {
  const connectors = unique(ports.map((port) => text(port.connector) || "unnamed connector"));
  return connectors.length ? connectors.join(", ") : "none recorded";
}

export function check(
  dimension: ConnectionValidationDimension,
  status: ConnectionCheckStatus,
  code: string,
  message: string,
  evidence: string[] = [],
  offendingSku?: string,
): ConnectionValidationCheck {
  return { dimension, status, code, message, evidence: unique(evidence), ...(offendingSku ? { offendingSku } : {}) };
}

export function finalize(
  input: RecommendedConnectionInput,
  checks: ConnectionValidationCheck[],
  fromSku?: string,
  toSku?: string,
): ConnectionValidationResult {
  const orderedDimensions: ConnectionValidationDimension[] = ["connector", "direction", "transport", "reach", "power", "usb"];
  const byDimension = new Map(checks.map((item) => [item.dimension, item]));
  const complete = orderedDimensions.map((dimension) =>
    byDimension.get(dimension) ?? check(dimension, "pass", "not-applicable", "No additional check was needed."));
  const blockers = complete.filter((item) => item.status === "blocker");
  const warnings = complete.filter((item) => item.status === "warning");
  const status: ConnectionValidationStatus = blockers.length ? "blocked" : warnings.length ? "review" : "pass";
  const route = fromSku && toSku && fromSku !== toSku ? `${fromSku} → ${toSku}` : (input.mode === "kit" ? `${fromSku ?? "kit"} kit` : `${fromSku ?? "source"} → ${toSku ?? "destination"}`);
  const summary = `${route}: ${status === "blocked" ? "blocked" : status === "review" ? "review" : "valid"}`
    + `${blockers.length ? ` — ${blockers.length} blocker${blockers.length === 1 ? "" : "s"}` : ""}`
    + `${warnings.length ? `${blockers.length ? "," : " —"} ${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : ""}`;
  return {
    ...(input.id ? { id: input.id } : {}),
    ...(input.label ? { label: input.label } : {}),
    ...(fromSku ? { fromSku } : {}),
    ...(toSku ? { toSku } : {}),
    status,
    allowed: blockers.length === 0,
    checks: complete,
    blockers,
    warnings,
    summary,
  };
}

export function profileName(sku: string | undefined): string {
  return sku || "third-party endpoint";
}

export function unknownProfileChecks(
  dimension: ConnectionValidationDimension,
  missingSkus: string[],
  baseCode: string,
): ConnectionValidationCheck {
  return check(
    dimension,
    "warning",
    baseCode,
    `Governed port data could not be checked for ${missingSkus.join(", ")} because the product profile is missing.`,
    missingSkus.map((sku) => `${sku}: no governed technical profile or ports`),
    missingSkus[0],
  );
}

// ─── Reach ───────────────────────────────────────────────────────────────────

function hasDistance(line: string): boolean {
  return /\d+(?:\.\d+)?\s*(?:m\b|metres?\b|meters?\b|ft\b|feet\b)/i.test(line);
}

function distanceValues(lines: string[]): { min: number; max: number; evidence: string[] } {
  const values: number[] = [];
  const evidence: string[] = [];
  for (const line of lines) {
    const trimmed = text(line);
    if (!trimmed) continue;
    const metric: number[] = [];
    const imperial: number[] = [];
    const pattern = /(\d+(?:\.\d+)?)\s*(m\b|metres?\b|meters?\b|ft\b|feet\b)/gi;
    let match = pattern.exec(trimmed);
    while (match) {
      const rawValue = Number.parseFloat(match[1]);
      const unit = match[2].toLowerCase();
      if (Number.isFinite(rawValue) && rawValue > 0) {
        if (/^ft|^feet/.test(unit)) {
          imperial.push(Math.round((rawValue / 3.28084) * 10) / 10);
        } else {
          metric.push(rawValue);
        }
      }
      match = pattern.exec(trimmed);
    }
    pattern.lastIndex = 0;
    // A line that states both metres and feet uses the metric figure; feet
    // are only a fallback for profiles that publish feet alone.
    const lineValues = metric.length ? metric : imperial;
    if (lineValues.length) {
      values.push(...lineValues);
      evidence.push(trimmed);
    }
  }
  if (!values.length) return { min: 0, max: 0, evidence: [] };
  return { min: Math.min(...values), max: Math.max(...values), evidence: unique(evidence).slice(0, 4) };
}

function reachLinesForProfile(
  profile: GovernedProductProfile | undefined,
  kind: TransportKind,
  usbRequired: boolean,
  matchedPorts: GovernedProductPort[],
): string[] {
  if (!profile) return [];
  const portDetails = matchedPorts.flatMap((port) => [text(port.detail), text(port.connector)]);
  const transport = list(profile.transport);
  const video = list(profile.video);
  const network = list(profile.network);
  const usb = list(profile.usb);
  const control = list(profile.control);
  const audio = list(profile.audio);
  const role = profileRole(profile);
  const extensionRole = /\bextension\b|\bextender\b|\breceiver\b|\btransmitter\b/.test(role);
  const withDistance = (lines: string[], pattern?: RegExp) => lines.filter((line) => hasDistance(line) && (!pattern || pattern.test(line)));
  let contextual: string[] = [];
  if (kind === "hdbaset") {
    const base = /hdbaset|\bhdbt\b|cat\s*[567]|extension|extender|transmis|up to|\.\.\./i;
    const pattern = extensionRole ? /hdbaset|\bhdbt\b|cat\s*[567]|extension|extender|transmis|up to|\b(?:4k|1080p?|uhd|hd)\b/i : base;
    contextual = withDistance([...transport, ...network, ...video], pattern);
  } else if (kind === "fibre") {
    contextual = withDistance([...transport, ...network, ...video], /fibre|fiber|om[1-4]|\bos[12]\b|\bsfp\b|optical|single[\s-]*mode|multi[\s-]*mode|extension|extender|transmis/i);
  } else if (kind === "hdmi" || kind === "displayport" || kind === "usb-c") {
    contextual = withDistance([...transport, ...video], /hdmi|displayport|usb-c|extension|extender|cable|input\/output/i);
  } else if (kind === "av-over-ip" || kind === "ethernet" || kind === "dante") {
    const copper = matchedPorts.length > 0 && matchedPorts.every((port) => !portFamilies(port).has("sfp"));
    contextual = withDistance([...transport, ...network], /network|ethernet|rj-?45|1gbe|10gbe|base-t|cable|cat\s*\d|\bip\b|multicast/i)
      .filter((line) => !copper || !/sfp|fibre|fiber/i.test(line));
  } else if (kind === "usb") {
    contextual = withDistance([...transport, ...usb], /usb|kvm|extension|extender|cable/i);
  } else if (kind === "rs232" || kind === "ir" || kind === "analog-audio") {
    contextual = withDistance([...transport, ...control, ...audio], /cable|run|extension|extender|up to|rs-?232|\bir\b|audio/i);
  } else {
    contextual = withDistance([...transport, ...(usbRequired ? usb : [])], /cable|run|extension|extender|up to|usb/i);
  }
  return unique([...portDetails, ...contextual]);
}

export function buildReachCheck(
  input: RecommendedConnectionInput,
  transport: ClassifiedTransport,
  usbRequired: boolean,
  fromProfile: GovernedProductProfile | undefined,
  toProfile: GovernedProductProfile | undefined,
  fromPort: GovernedProductPort | undefined,
  toPort: GovernedProductPort | undefined,
  mode: "link" | "kit",
): ConnectionValidationCheck {
  const governedSides = [
    { sku: input.fromSku, profile: fromProfile, port: fromPort },
    ...(mode === "kit" ? [] : [{ sku: input.toSku, profile: toProfile, port: toPort }]),
  ].filter((side): side is { sku: string | undefined; profile: GovernedProductProfile; port: GovernedProductPort | undefined } => Boolean(side.profile));
  if (!governedSides.length) {
    return check("reach", "warning", "reach-profile-missing", "No governed product profile is available to check connection reach.");
  }
  const length = typeof input.lengthMetres === "number" && Number.isFinite(input.lengthMetres) && input.lengthMetres > 0
    ? input.lengthMetres
    : undefined;
  if (length === undefined) {
    return check(
      "reach",
      "warning",
      "reach-unconfirmed",
      `Installation length is not confirmed, so reach against the governed ${transport.raw || "connection"} limit could not be verified.`,
      governedSides.map((side) => `${side.sku ?? "product"}: governed ${transport.kind} reach not checked without a route length`),
    );
  }
  const evidence: string[] = [];
  const limits: Array<{ sku?: string; min: number; max: number }> = [];
  for (const side of governedSides) {
    let distances: { min: number; max: number; evidence: string[] };
    const documented = mode === "kit" && side.sku ? documentedExtenderReach(side.sku) : undefined;
    if (documented) {
      distances = {
        min: documented.minMetres,
        max: documented.maxMetres,
        evidence: [`${side.sku}: documented extender mode reach ${documented.minMetres === documented.maxMetres ? `${documented.maxMetres}m` : `${documented.minMetres}m–${documented.maxMetres}m`}`],
      };
    } else {
      const lines = reachLinesForProfile(side.profile, transport.kind, usbRequired, side.port ? [side.port] : []);
      distances = distanceValues(lines);
    }
    if (!distances.max) {
      evidence.push(`${side.sku ?? "product"}: no governed ${transport.raw || transport.kind} reach stated`);
      continue;
    }
    limits.push({ ...(side.sku ? { sku: side.sku } : {}), min: distances.min, max: distances.max });
    evidence.push(`${side.sku ?? "product"}: governed reach ${distances.min === distances.max ? `${distances.max}m` : `${distances.min}m–${distances.max}m`}`);
  }
  if (!limits.length) {
    return check(
      "reach",
      "warning",
      "reach-unproven",
      `The governed ${transport.raw || transport.kind} profiles do not state a numeric reach; confirm the ${length}m route against the datasheet.`,
      evidence,
    );
  }
  const exceeded = limits.find((limit) => length > limit.max + 0.01);
  if (exceeded) {
    return check(
      "reach",
      "blocker",
      "reach-exceeded",
      `The ${length}m route exceeds the governed ${transport.raw || transport.kind} reach of ${exceeded.max}m${exceeded.sku ? ` for ${exceeded.sku}` : ""}.`,
      evidence,
      exceeded.sku,
    );
  }
  const modeDependent = limits.find((limit) => limit.min < limit.max && length > limit.min + 0.01);
  if (modeDependent) {
    return check(
      "reach",
      "warning",
      "reach-mode-dependent",
      `The ${length}m route is within the published ${modeDependent.max}m maximum${modeDependent.sku ? ` for ${modeDependent.sku}` : ""} but exceeds the ${modeDependent.min}m figure published for the higher-resolution mode; confirm the signal timing and cable.`,
      evidence,
    );
  }
  const tightMax = Math.min(...limits.map((limit) => limit.max));
  const tightMin = Math.min(...limits.map((limit) => limit.min));
  return check(
    "reach",
    "pass",
    "reach-verified",
    `The ${length}m route is within the governed ${transport.raw || transport.kind} reach of ${tightMin === tightMax ? `${tightMax}m` : `${tightMin}m–${tightMax}m`}.`,
    evidence,
  );
}

// ─── Power ───────────────────────────────────────────────────────────────────

type PowerFacts = {
  lines: string[];
  hasPowerRecord: boolean;
  poePoh: boolean;
  eitherDirection: boolean;
  suppliesForward: boolean;
  suppliesReverse: boolean;
  acceptsPower: boolean;
  ambiguousPoh: boolean;
};

function powerFacts(profile: GovernedProductProfile | undefined): PowerFacts {
  if (!profile) {
    return {
      lines: [],
      hasPowerRecord: false,
      poePoh: false,
      eitherDirection: false,
      suppliesForward: false,
      suppliesReverse: false,
      acceptsPower: false,
      ambiguousPoh: false,
    };
  }
  const power = list(profile.power);
  const portDetails = profile.ports.flatMap((port) => [port.detail, port.connector]);
  const allLines = [...power, ...list(profile.network), ...portDetails].map(text).filter(Boolean);
  const combined = allLines.join(" ");
  const poePoh = /\bpoh\b|\bpoe\b|802\.3|power over/i.test(combined);
  const eitherDirection = /2-way\s*poh|two-way\s*poh|bidirectional\s*poh|poh.*bidirectional/i.test(combined);
  const explicitForward = /powers the (?:receiver|rx|display|downstream|sink)|1-way\s*poh\s*(?:on|:)?.*(?:outputs?|receiver|display|tx supplies)|poe\s*(?:pse|source|out)|power source/i.test(combined);
  const explicitReverse = /powers the (?:transmitter|tx|source|upstream)|1-way\s*poh\s*:\s*(?:the\s+)?(?:rx|receiver)\s+powers\s+(?:the\s+)?(?:tx|transmitter)/i.test(combined);
  const acceptsPower = poePoh || /powered by|powered through|poe compliant|802\.3af|802\.3at/i.test(combined);
  const ambiguousPoh = /\bpoh\b/i.test(combined) && poePoh && !eitherDirection && !explicitForward && !explicitReverse;
  return {
    lines: unique(allLines),
    hasPowerRecord: power.length > 0 || profile.ports.some((port) => lower(port.category) === "power"),
    poePoh,
    eitherDirection,
    suppliesForward: eitherDirection || explicitForward,
    suppliesReverse: eitherDirection || explicitReverse,
    acceptsPower,
    ambiguousPoh,
  };
}

export function buildPowerCheck(
  input: RecommendedConnectionInput,
  transport: ClassifiedTransport,
  fromProfile: GovernedProductProfile | undefined,
  toProfile: GovernedProductProfile | undefined,
  mode: "link" | "kit",
): ConnectionValidationCheck {
  const services = input.services ?? [];
  const needsPower = requiresPower(services, input);
  const powerDirection = input.powerDirection ?? "from-to";
  const fromFacts = powerFacts(fromProfile);
  const toFacts = powerFacts(toProfile);
  const fromSku = input.fromSku;
  const toSku = input.toSku;
  const evidence = [
    ...(fromProfile ? fromFacts.lines.slice(0, 3).map((line) => `${fromSku}: ${line}`) : []),
    ...(mode === "kit" ? [] : (toProfile ? toFacts.lines.slice(0, 3).map((line) => `${toSku}: ${line}`) : [])),
  ];
  if (!fromProfile && !toProfile) {
    return check("power", "warning", "power-profile-missing", "No governed product profile is available to check power.");
  }
  const powerTransportOk = ["hdbaset", "av-over-ip", "ethernet", "usb-c", "usb", "unknown"].includes(transport.kind);
  if (!needsPower) {
    if (mode === "kit" || !toProfile) {
      if (fromProfile && (fromFacts.hasPowerRecord || fromFacts.poePoh)) {
        return check("power", "pass", "power-not-requested", "No link power delivery is requested; the governed profile records power capability.", evidence);
      }
      return check("power", "warning", "power-source-unconfirmed", "Power source is not recorded in the governed profile; confirm the local supply or link power.", evidence);
    }
    if (toFacts.hasPowerRecord || toFacts.acceptsPower) {
      return check(
        "power",
        "pass",
        "power-not-requested",
        "No link power delivery is requested; the receiving product has a governed power record or local supply.",
        evidence,
      );
    }
    if (!toProfile) {
      return check("power", "warning", "power-source-unconfirmed", `${profileName(toSku)} has no governed power record; confirm its power source.`, evidence);
    }
    return check(
      "power",
      "warning",
      "power-source-unconfirmed",
      `${profileName(toSku)} has no governed power record; confirm whether it uses a local supply or PoE/PoH.`,
      evidence,
      toSku,
    );
  }
  if (!powerTransportOk) {
    return check(
      "power",
      "blocker",
      "power-transport-unsupported",
      `The governed ${transport.raw || transport.kind} connection does not carry link power; a separate power path is required.`,
      evidence,
    );
  }
  if (mode === "kit") {
    if (!fromProfile) return unknownProfileChecks("power", [fromSku ?? "kit"], "power-profile-missing");
    const explicitLinkPower = fromFacts.lines.some((line) => /\bpoh\b|poe\s*(?:pse|source|out)|802\.3at\s*poh/i.test(line));
    const kitCanCarryPower = transport.kind === "hdbaset" || transport.kind === "unknown";
    if (fromFacts.suppliesForward || fromFacts.suppliesReverse || fromFacts.eitherDirection || (fromFacts.poePoh && kitCanCarryPower && explicitLinkPower)) {
      return check("power", "pass", "power-kit-supported", `The governed kit records PoH/PoE power capability for the link.`, evidence);
    }
    return check(
      "power",
      "blocker",
      "power-kit-unproven",
      `${profileName(fromSku)} does not record PoH/PoE power delivery in its governed profile.`,
      evidence,
      fromSku,
    );
  }
  if (!fromProfile || !toProfile) {
    const missing = !fromProfile ? (fromSku ?? "source") : (toSku ?? "destination");
    return check(
      "power",
      "warning",
      "power-endpoint-unverified",
      `Link power includes an ungoverned endpoint (${missing}); confirm power standard, direction and budget.`,
      evidence,
    );
  }
  const sourceIsFrom = powerDirection === "from-to";
  const sourceFacts = sourceIsFrom ? fromFacts : toFacts;
  const destFacts = sourceIsFrom ? toFacts : fromFacts;
  const sourceSku = sourceIsFrom ? fromSku : toSku;
  const destSku = sourceIsFrom ? toSku : fromSku;
  const sourceSupplies = sourceFacts.suppliesForward || sourceFacts.suppliesReverse || sourceFacts.eitherDirection;
  if (!sourceSupplies) {
    if (destFacts.suppliesForward || destFacts.suppliesReverse) {
      return check(
        "power",
        "blocker",
        "power-direction-reversed",
        `Governed power direction is reversed: ${profileName(destSku)} is recorded as powering the other endpoint, not ${profileName(sourceSku)}.`,
        evidence,
        destSku,
      );
    }
    if (sourceFacts.ambiguousPoh) {
      return check(
        "power",
        "warning",
        "power-direction-unconfirmed",
        `${profileName(sourceSku)} lists PoH/PoE but does not state that it supplies power over this link; confirm the power source and direction.`,
        evidence,
      );
    }
    return check(
      "power",
      "blocker",
      "power-supply-unproven",
      `${profileName(sourceSku)} does not have governed PoH/PoE power-source evidence for this connection.`,
      evidence,
      sourceSku,
    );
  }
  if (!destFacts.acceptsPower) {
    return check(
      "power",
      "blocker",
      "power-sink-unproven",
      `${profileName(destSku)} does not record PoE/PoH acceptance in its governed profile.`,
      evidence,
      destSku,
    );
  }
  return check(
    "power",
    "pass",
    "power-path-verified",
    `Governed power evidence supports ${profileName(sourceSku)} supplying link power to ${profileName(destSku)}.`,
    evidence,
  );
}

// ─── USB ─────────────────────────────────────────────────────────────────────

type UsbFacts = {
  ports: GovernedProductPort[];
  evidenceLines: string[];
  hasUsb: boolean;
  usb3: boolean;
  hostRole: boolean;
  deviceRole: boolean;
};

function usbPorts(profile: GovernedProductProfile | undefined): GovernedProductPort[] {
  if (!profile) return [];
  return profile.ports.filter((port) =>
    isUsbPort(port)
    || /usb.*(?:host|device|data|hid|uvc|webcam|charging)|(?:host|device).*usb/i.test(portText(port)));
}

export function usbFacts(profile: GovernedProductProfile | undefined): UsbFacts {
  if (!profile) {
    return { ports: [], evidenceLines: [], hasUsb: false, usb3: false, hostRole: false, deviceRole: false };
  }
  const ports = usbPorts(profile);
  const portLines = ports.map((port) => `${text(port.connector)} ${text(port.detail)} ${text(port.direction)}`);
  const evidenceLines = unique([
    ...list(profile.usb),
    ...list(profile.transport).filter((line) => /usb|kvm/i.test(line)),
    ...portLines,
  ]);
  const usbEvidenceText = [
    ...list(profile.usb),
    ...list(profile.transport).filter((line) => /usb/i.test(line)),
    ...portLines,
  ].join(" ");
  const hasUsb = ports.length > 0 || list(profile.usb).some((line) => /usb|kvm|type\s*[ab]/i.test(line));
  const usb3 = /\busb\s*3(?:\.[0-9x]+)?\b|usb-3\b|\b5\s*gb(?:ps|\/s)\b|\b10\s*gb(?:ps|\/s)\b|superspeed/i.test(usbEvidenceText);
  const role = profileRole(profile);
  const cameraLike = /camera|microphone|speakerphone|uc\b|capture/.test(role);
  const usbProfileText = list(profile.usb).join(" ");
  const hostFacingRole = !cameraLike
    && /\b(?:switcher|switching|matrix|presentation|encoder|transmitter)\b/.test(role)
    && !/\bdecoder\b|\breceiver\b/.test(role);
  const hostRole = ports.some((port) => {
    const detailAndConnector = lower(`${port.connector ?? ""} ${port.detail ?? ""}`);
    if (/\bhost\b|host-computer|assignable usb hosts?|upstream host/.test(detailAndConnector)) return true;
    if (cameraLike) return false;
    return /type\s*b\b|usb[\s-]?b\b|\busb b\b/.test(detailAndConnector)
      || (lower(port.connector) === "usb" && /tx:.*host|usb host/i.test(lower(port.detail)));
  }) || /\bhost\b|host-computer|assignable usb hosts?/i.test(usbProfileText)
    || (hostFacingRole && ports.some((port) => portFamilies(port).has("usb-c") && portDirection(port) === "input"));
  const deviceRole = ports.some((port) => {
    const detailAndConnector = lower(`${port.connector ?? ""} ${port.detail ?? ""}`);
    return /\bdevice\b|\btype\s*a\b|usb[\s-]?a\b|\busb a\b|\bhid\b|\bperipheral\b|\buvc\b|\bwebcam\b|\bcamera\b|\bspeakerphone\b|\btouch\b/.test(detailAndConnector);
  }) || /\bdevice\b|\bperipheral\b|\bhid\b|\buvc\b/i.test(list(profile.usb).join(" "));
  const effectiveDeviceRole = deviceRole || /\b(?:camera|microphone|speakerphone|uc room product)\b/i.test(role);
  return { ports, evidenceLines, hasUsb, usb3, hostRole, deviceRole: effectiveDeviceRole };
}

export function buildUsbCheck(
  input: RecommendedConnectionInput,
  transport: ClassifiedTransport,
  usbRequired: boolean,
  fromProfile: GovernedProductProfile | undefined,
  toProfile: GovernedProductProfile | undefined,
  mode: "link" | "kit",
): ConnectionValidationCheck {
  const services = input.services ?? [];
  if (!usbRequired) {
    return check("usb", "pass", "usb-not-requested", "No USB service is requested on this connection.");
  }
  const fromSku = input.fromSku;
  const toSku = input.toSku;
  const fromFacts = usbFacts(fromProfile);
  const toFacts = mode === "kit" ? fromFacts : usbFacts(toProfile);
  const evidence = [
    ...(fromProfile ? fromFacts.ports.slice(0, 4).map((port) => `${fromSku}: ${describePort(port)}`) : []),
    ...(mode === "kit" ? [] : (toProfile ? toFacts.ports.slice(0, 4).map((port) => `${toSku}: ${describePort(port)}`) : [])),
  ];
  if (!fromProfile && !toProfile) {
    return check("usb", "warning", "usb-profile-missing", "No governed product profile is available to check the USB path.");
  }
  const usb3Requested = requiresUsb3(services, input.transport ?? "", input.usbStandard)
    || (transport.kind === "usb" && transport.generation3);
  const governedEndpoints = [
    ...(fromProfile ? [{ sku: fromSku, facts: fromFacts }] : []),
    ...(mode === "kit" || !toProfile ? [] : [{ sku: toSku, facts: toFacts }]),
  ];
  const missingUsb = governedEndpoints.filter((endpoint) => !endpoint.facts.hasUsb);
  if (missingUsb.length) {
    return check(
      "usb",
      "blocker",
      "usb-endpoint-missing",
      `USB path is not proven: ${missingUsb.map((endpoint) => profileName(endpoint.sku)).join(" and ")} ${missingUsb.length === 1 ? "has" : "have"} no governed USB port for this connection.`,
      evidence,
      missingUsb[0].sku,
    );
  }
  if (mode === "link" && (!fromProfile || !toProfile)) {
    const missing = !fromProfile ? (fromSku ?? "source") : (toSku ?? "destination");
    return check(
      "usb",
      "warning",
      "usb-endpoint-unverified",
      `USB path includes an ungoverned endpoint (${missing}); confirm its USB host/device role and generation.`,
      evidence,
    );
  }
  const carriesUsb = (() => {
    if (transport.kind === "hdbaset" || transport.kind === "av-over-ip" || transport.kind === "usb" || transport.kind === "usb-c") return true;
    if (transport.kind === "ethernet" || transport.kind === "fibre") {
      return governedEndpoints.every((endpoint) =>
        endpoint.facts.hasUsb && endpoint.facts.evidenceLines.some((line) => /\busb\b|kvm/i.test(line)));
    }
    if (transport.kind === "unknown") return true;
    return false;
  })();
  if (transport.kind !== "unknown" && !carriesUsb) {
    return check(
      "usb",
      "blocker",
      "usb-transport-unsupported",
      `The governed ${transport.raw || transport.kind} connection does not carry USB; use an HDBaseT, USB or AV-over-IP USB path.`,
      evidence,
    );
  }
  if (usb3Requested) {
    const notUsb3 = governedEndpoints.filter((endpoint) => !endpoint.facts.usb3);
    if (notUsb3.length) {
      return check(
        "usb",
        "blocker",
        "usb3-not-proven",
        `USB 3.x is requested, but ${notUsb3.map((endpoint) => profileName(endpoint.sku)).join(" and ")} has no governed USB 3.x evidence.`,
        evidence,
        notUsb3[0].sku,
      );
    }
  }
  const hasHost = governedEndpoints.some((endpoint) => endpoint.facts.hostRole);
  const hasDevice = governedEndpoints.some((endpoint) => endpoint.facts.deviceRole);
  if (mode === "kit") {
    if (!hasHost || !hasDevice) {
      return check(
        "usb",
        "blocker",
        "usb-roles-unproven",
        `The governed kit USB ports do not prove both a host-side connection and device-side outputs${!hasHost ? " (missing host port)" : ""}${!hasDevice ? " (missing device port)" : ""}.`,
        evidence,
        fromSku,
      );
    }
  } else if (governedEndpoints.length >= 2 && (!hasHost || !hasDevice)) {
    return check(
      "usb",
      "blocker",
      "usb-roles-unproven",
      `The USB path does not prove both a host-side connection and device-side endpoints${!hasHost ? " (missing host port)" : ""}${!hasDevice ? " (missing device port)" : ""}.`,
      evidence,
    );
  }
  {
    const path = [
      ...(fromSku ? [{ sku: fromSku }] : []),
      ...(mode === "link" && toSku && toSku !== fromSku ? [{ sku: toSku }] : []),
    ];
    if (path.length) {
      const usbResult = validateUsbPath({
        path,
        requestedUsbStandard: usb3Requested ? "USB 3.0" : "USB 2.0",
        includesHdBaseT: transport.kind === "hdbaset",
        strictWyreStormUsbSupport: false,
      });
      const externalBlockers = usbResult.blockers.filter(Boolean);
      if (externalBlockers.length) {
        return check(
          "usb",
          "blocker",
          "usb-path-rule",
          externalBlockers.join(" "),
          [...evidence, ...usbResult.warnings.slice(0, 2)],
        );
      }
      const ruleWarnings = usbResult.warnings.filter((line) =>
        !/hdbt|hdbaset path detected/i.test(line) && !/not in the USB rules table/i.test(line));
      if (ruleWarnings.length) {
        return check(
          "usb",
          "warning",
          "usb-path-review",
          ruleWarnings.slice(0, 2).join(" "),
          evidence,
        );
      }
    }
  }
  return check(
    "usb",
    "pass",
    "usb-path-verified",
    `Governed USB ports prove a ${usb3Requested ? "USB 3.x" : "USB 2.0"} path with host and device-side connections.`,
    evidence,
  );
}

