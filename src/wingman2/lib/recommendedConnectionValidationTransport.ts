import type { GovernedProductPort, GovernedProductProfile } from "./governedProductTechnicalData";
import type { ClassifiedTransport, Side, TransportKind } from "./recommendedConnectionValidationTypes";
import { list, lower, text } from "./recommendedConnectionValidationValues";
import {
  directionAllows,
  hasUsbService,
  hasVideoService,
  isNetworkPort,
  isUsbPort,
  portDirection,
  portFamilies,
  profileFields,
} from "./recommendedConnectionValidationPorts";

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

function directionRank(port: GovernedProductPort, side: Side): number {
  if (directionAllows(port, side)) return 2;
  if (portDirection(port) === "bidirectional") return 1;
  return 0;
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
