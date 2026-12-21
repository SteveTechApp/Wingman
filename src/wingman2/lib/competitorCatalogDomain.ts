import type { CompetitorTechnologyClass } from "./competitorProductIntelligence";
import type { CompareSpecFacts } from "./compareSpecFacts";
import {
  isAudioOnlyExtender,
  isAudioOnlyResolution,
  isAudioOnlyTechnology,
} from "./compareSpecShared";

export type CatalogPort = { type?: string; count?: number };
export type CatalogEntry = {
  sku?: string;
  name?: string;
  brand?: string;
  category?: string;
  subcategory?: string;
  technology?: string;
  topology?: string;
  role?: string;
  directionality?: string;
  transport?: string;
  summary?: string;
  sourceUrl?: string;
  inputs?: CatalogPort[];
  outputs?: CatalogPort[];
  control?: string[];
  audio?: string[];
  features?: string[] | Record<string, boolean>;
  video?: { maxResolution?: string; hdmi?: string; hdr?: boolean };
  matrixInputs?: number;
  matrixOutputs?: number;
  routedInputCount?: number;
  routedOutputCount?: number;
  approvalStatus?: "approved" | "review" | "draft" | "needs-evidence";
  sourceTier?: string;
  aliases?: string[];
  specs?: CompareSpecFacts & { video?: unknown };
};

export const CATALOG_VIDEO_PORT = /(hdmi|hdbaset|displayport|\bdp\b|dtp\d?|\bdm\b|tpx|modular|analog video|av input)/i;

export function catalogEntryIsAudioOnly(entry: CatalogEntry): boolean {
  return isAudioOnlyTechnology(entry.technology) || isAudioOnlyResolution(entry.video?.maxResolution)
    || isAudioOnlyExtender([entry.name, entry.summary, entry.category, entry.subcategory, entry.role, entry.technology, entry.transport]);
}

function catalogProductHasMatrixPurpose(entry: CatalogEntry): boolean {
  // Explicit PRESENTATION-only technology stays in the presentation lane even
  // when the name mentions a matrix. "Presentation Matrix" already matched the
  // tech.includes("matrix") check before this fallback.
  if (/presentation/i.test(String(entry.technology ?? ""))) return false;
  const purposeText = [entry.name, entry.category, entry.subcategory, entry.role, entry.summary]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");
  const topology = String(entry.topology ?? "").toLowerCase();
  const explicitOutputs = Number(entry.matrixOutputs ?? entry.routedOutputCount);
  const routedOutputs = Number.isFinite(explicitOutputs)
    ? explicitOutputs
    : countCatalogPorts(entry.outputs, CATALOG_VIDEO_PORT);
  // Single-output multiviewers can mention matrix switching in their copy;
  // they are not routing matrices. When output capacity is known, require at
  // least two independently routed outputs.
  if (routedOutputs !== undefined && routedOutputs <= 1) return false;
  return /\bmatrix\b/.test(purposeText) ||
    topology === "matrix" ||
    /\bmany[- ]to[- ]many\b/.test(topology);
}

export function catalogDomain(entry: CatalogEntry): CompetitorTechnologyClass | undefined {
  const tech = String(entry.technology ?? "").toLowerCase();
  const category = String(entry.category ?? "").toLowerCase();
  const subcategory = String(entry.subcategory ?? "").toLowerCase();
  const role = String(entry.role ?? "").toLowerCase();
  const topology = String(entry.topology ?? "").toLowerCase();
  const summary = String(entry.summary ?? "").toLowerCase();
  const endpointRole = /\b(?:transmitter|receiver|encoder|decoder|tx|rx|extender)\b/.test(role);

  if (catalogEntryIsAudioOnly(entry)) return "AUDIO_EXTENSION";
  if (tech.includes("usb extension")) return "USB_EXTENSION";
  if (tech.includes("avoip") || category === "avoip") return "AVOIP";
  if (tech === "camera" || category === "camera") {
    return /\bndi\b/i.test(entry.transport ?? "") ? "NDI_CAMERA" : "PTZ_CAMERA";
  }
  if (tech.includes("wireless") && /accessor/.test(role) && /\bdongle\b/.test(summary)) return "WIRELESS_CASTING";

  // Purpose and routing topology outrank transport. Matrices, presentation
  // switchers and distribution amplifiers commonly carry HDBaseT without
  // becoming point-to-point extenders.
  if (
    category === "presentation" ||
    (category === "switcher" && !endpointRole) ||
    role.includes("presentation switcher") ||
    subcategory.includes("presentation switcher")
  ) return "PRESENTATION";
  if (tech.includes("video wall") || category === "video wall") return "VIDEO_WALL";
  if (
    tech.includes("matrix") ||
    category === "matrix" ||
    role.includes("matrix switcher") ||
    topology === "matrix" ||
    catalogProductHasMatrixPurpose(entry)
  ) return "MATRIX";
  if (
    tech.includes("multiview") ||
    tech.includes("multi-view") ||
    category.includes("multiview") ||
    subcategory.includes("multiview") ||
    role.includes("multiview")
  ) return "MULTIVIEW";
  if (tech.includes("wireless") || category === "wireless presentation") return "WIRELESS_PRESENTATION";
  if (tech.includes("control") || category === "control") return "CONTROL";
  if (
    tech.includes("distribution") ||
    category === "distribution" ||
    role.includes("distribution amplifier") ||
    topology === "splitter"
  ) return "DISTRIBUTION";
  if (tech.includes("presentation") || tech.includes("unified communications") || (category === "switcher" && !endpointRole) || category === "uc") {
    return "PRESENTATION";
  }
  if (tech.includes("hdbaset") || category === "extender" || category === "hdbaset") return "HDBASET";
  return undefined;
}

export function catalogRole(entry: CatalogEntry, domain: CompetitorTechnologyClass): string | undefined {
  const role = String(entry.role ?? "").toLowerCase().replace(/[-_]+/g, " ").trim();
  const direction = String(entry.directionality ?? "").toLowerCase();

  if (domain === "WIRELESS_CASTING") return "casting dongle";
  if (domain === "AUDIO_EXTENSION") {
    if (role === "tx" || direction === "tx") return "transmitter";
    if (role === "rx" || direction === "rx") return "receiver";
    if (/\b(?:kit|extender|set|pair)\b/.test(role) || !role || role === "accessory") return "extender kit";
  }
  if (!role || role === "accessory") return undefined;
  if (role === "endpoint") {
    if (direction === "tx") return "encoder";
    if (direction === "rx") return "decoder";
    return "transceiver";
  }
  if (role === "tx") return "transmitter";
  if (role === "rx") return "receiver";
  if (role === "extender" || role === "extender kit") return "transmitter";
  if (role === "matrix switcher") return "matrix";
  if (domain === "MATRIX" && /\b(?:matrix|multi[\s-]*view(?:er)?)\b/.test(role)) return "matrix";
  if (role === "distribution amplifier") return "distribution amplifier";
  if (role.startsWith("wireless")) return "wireless presentation";
  if (role === "video bar") return "presentation switcher";
  return role;
}

export function countCatalogPorts(ports: CatalogPort[] | undefined, matcher: RegExp): number | undefined {
  if (!Array.isArray(ports)) return undefined;
  const total = ports
    .filter((port) => matcher.test(String(port.type ?? "")))
    .reduce((sum, port) => sum + (Number.isFinite(Number(port.count)) ? Number(port.count) : 0), 0);
  return total > 0 ? total : undefined;
}
