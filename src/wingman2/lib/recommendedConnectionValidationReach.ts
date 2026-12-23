import type { GovernedProductPort, GovernedProductProfile } from "./governedProductTechnicalData";
import { documentedExtenderReach } from "./avExtenderModes";
import type {
  ClassifiedTransport,
  ConnectionValidationCheck,
  RecommendedConnectionInput,
  TransportKind,
} from "./recommendedConnectionValidationTypes";
import { check } from "./recommendedConnectionValidationChecks";
import { portFamilies, profileRole } from "./recommendedConnectionValidationPorts";
import { list, text, unique } from "./recommendedConnectionValidationValues";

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
  const length = input.lengthMode !== "unknown"
    && typeof input.lengthMetres === "number"
    && Number.isFinite(input.lengthMetres)
    && input.lengthMetres > 0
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
