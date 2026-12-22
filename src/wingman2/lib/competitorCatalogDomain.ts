import type { CompetitorTechnologyClass } from "./competitorProductIntelligence";
import type { CompareSpecFacts } from "./compareSpecFacts";
import type { CompareEndpointRole, CompareTransportClass } from "./competitorMatchDecisionLedger";
import {
  classifyCatalogCategory,
  classifyCompareTransport,
  endpointRoleFromSpecRole,
  roleFromText,
  type ControlCategoryScope,
  type SpecClass,
  type SpecRole,
  type TransportClassEvidence,
} from "./compareRoleClassification";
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

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function lower(value: unknown): string {
  return text(value).toLowerCase();
}

export function catalogEntryIsAudioOnly(entry: CatalogEntry): boolean {
  return isAudioOnlyTechnology(entry.technology) || isAudioOnlyResolution(entry.video?.maxResolution)
    || isAudioOnlyExtender([entry.name, entry.summary, entry.category, entry.subcategory, entry.role, entry.technology, entry.transport]);
}

function catalogProductHasMatrixPurpose(entry: CatalogEntry): boolean {
  // Explicit PRESENTATION-only technology stays in the presentation lane even
  // when the name mentions a matrix. "Presentation Matrix" already matched the
  // tech.includes("matrix") check before this fallback.
  if (/presentation/i.test(String(entry.technology ?? ""))) return false;
  const purposeText = [entry.name, entry.category, entry.subcategory, entry.role]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");
  const topology = String(entry.topology ?? "").toLowerCase();
  const explicitOutputs = Number(entry.matrixOutputs ?? entry.routedOutputCount);
  const routedOutputs = Number.isFinite(explicitOutputs)
    ? explicitOutputs
    : countCatalogPorts(entry.outputs, CATALOG_VIDEO_PORT);
  // A matrix needs proven routed output capacity: single-output multiviewers
  // and rows without output counts stay in the MULTIVIEW lane.
  if (routedOutputs === undefined || routedOutputs < 2) return false;
  return /\bmatrix\b/.test(purposeText) ||
    topology === "matrix" ||
    /\bmany[- ]to[- ]many\b/.test(topology);
}

/**
 * Shared product classification used by the Compare page, the spec engine and
 * the decision ledger.
 *
 * `specClass` is the canonical lane used by the spec engine and ledger
 * fingerprint. `domain`, `specRole` and `displayRole` are the page/engine role
 * and domain vocabularies derived from that same decision so one catalogue row
 * cannot be a matrix on the page and a multiview processor in the ledger.
 */
export type CompetitorProductClassification = {
  specClass: SpecClass;
  domain?: CompetitorTechnologyClass;
  specRole: SpecRole;
  displayRole?: string;
  endpointRole: CompareEndpointRole;
  controlCategoryScope?: ControlCategoryScope;
  promotedMatrixMultiviewer: boolean;
};

function competitorSpecRole(entry: CatalogEntry): SpecRole {
  const identityText = [entry.role, entry.sku, entry.name, entry.subcategory]
    .map(text)
    .join(" ");
  const identityRole = roleFromText(identityText);
  let role: SpecRole = identityRole !== "unknown" ? identityRole : roleFromText(text(entry.summary));
  // An adapter or endpoint can mention the cameras it connects in prose; that
  // does not make the adapter itself a camera endpoint.
  if (identityRole === "unknown" && role === "camera" && /\b(?:adapter|endpoint)\b/i.test(identityText)) {
    role = "unknown";
  }
  return role;
}

function catalogDomainFor(
  entry: CatalogEntry,
  specClass: SpecClass,
  audioOnly: boolean,
): CompetitorTechnologyClass | undefined {
  if (specClass === "UNKNOWN") return undefined;
  if (audioOnly) return "AUDIO_EXTENSION";
  switch (specClass) {
    case "AVOIP":
      return "AVOIP";
    case "HDBASET":
      return "HDBASET";
    case "MATRIX":
      return "MATRIX";
    case "DISTRIBUTION":
      return "DISTRIBUTION";
    case "PRESENTATION":
      return "PRESENTATION";
    case "VIDEO_WALL":
      return "VIDEO_WALL";
    case "MULTIVIEW":
      return "MULTIVIEW";
    case "EXTENDER":
      return /usb extension/i.test(text(entry.technology)) ? "USB_EXTENSION" : "HDBASET";
    case "USB_EXTENSION":
      return "USB_EXTENSION";
    case "WIRELESS_PRESENTATION":
      return lower(entry.technology).includes("wireless") &&
        /accessor/.test(lower(entry.role)) &&
        /\bdongle\b/.test(lower(entry.summary))
        ? "WIRELESS_CASTING"
        : "WIRELESS_PRESENTATION";
    case "AUDIO":
      return "AUDIO";
    case "CONTROL":
      return "CONTROL";
    case "CAMERA":
      return /\bndi\b/i.test(text(entry.transport)) ? "NDI_CAMERA" : "PTZ_CAMERA";
    default:
      return undefined;
  }
}

function catalogDisplayRole(entry: CatalogEntry, domain: CompetitorTechnologyClass): string | undefined {
  const role = lower(entry.role).replace(/[-_]+/g, " ").trim();
  const direction = lower(entry.directionality);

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

export function classifyCompetitorProduct(entry: CatalogEntry): CompetitorProductClassification {
  const declared = classifyCatalogCategory(text(entry.category));
  let specClass = declared.specClass;
  const specRole = competitorSpecRole(entry);

  // A matrix-capable multiviewer is a routing matrix first: matrix purpose
  // plus at least two routed outputs outrank the declared "Multiview
  // Processor" category. Single-output multiviewers keep the MULTIVIEW lane.
  if (specClass === "MULTIVIEW" && catalogProductHasMatrixPurpose(entry)) {
    specClass = "MATRIX";
  }
  // Wireless conferencing hubs declared as UC are wireless presentation
  // products, not wired presentation switchers (soundbars and video bars stay
  // in the presentation lane). Read both structured technology and role so a
  // hub whose role label omits "wireless" still follows the wireless lane.
  const ucWireless = /wireless/.test(`${lower(entry.technology)} ${lower(entry.role)}`);
  if (
    specClass === "PRESENTATION" &&
    lower(entry.category) === "uc" &&
    ucWireless &&
    !/soundbar|video[- ]?bar/.test(lower(entry.role))
  ) {
    specClass = "WIRELESS_PRESENTATION";
  }

  const promotedMatrixMultiviewer =
    declared.specClass === "MULTIVIEW" &&
    specClass === "MATRIX" &&
    /\bvideo[\s-]+wall\b/i.test(
      `${text(entry.name)} ${text(entry.summary)} ${text(entry.subcategory)} ${
        Array.isArray(entry.features) ? (entry.features as unknown[]).map(text).join(" ") : ""
      }`,
    );
  const domain = catalogDomainFor(entry, specClass, catalogEntryIsAudioOnly(entry));
  const displayRole = domain ? catalogDisplayRole(entry, domain) : undefined;
  return {
    specClass,
    domain,
    specRole,
    displayRole,
    endpointRole: endpointRoleFromSpecRole(specRole),
    controlCategoryScope: declared.controlCategoryScope,
    promotedMatrixMultiviewer,
  };
}

/**
 * Canonical ledger/Compare fingerprint identity. Both the Compare page
 * fingerprint row and the decision ledger fingerprint consume this function,
 * so product class, endpoint role and transport class cannot drift between
 * surfaces.
 */
export type CompetitorFingerprintIdentity = {
  productClass: SpecClass;
  endpointRole: CompareEndpointRole;
  transportClass: CompareTransportClass;
};

export function competitorFingerprintIdentity(entry: CatalogEntry | Record<string, unknown>): CompetitorFingerprintIdentity {
  const catalogEntry = entry as CatalogEntry;
  const classification = classifyCompetitorProduct(catalogEntry);
  return {
    productClass: classification.specClass,
    endpointRole: classification.endpointRole,
    transportClass: classifyCompareTransport(catalogEntry as unknown as TransportClassEvidence, "catalogue"),
  };
}

// Backwards-compatible catalogue projection helpers. Both delegate to the
// shared classifier above so older callers cannot reintroduce a second rule set.
export function catalogDomain(entry: CatalogEntry): CompetitorTechnologyClass | undefined {
  return classifyCompetitorProduct(entry).domain;
}

export function catalogRole(entry: CatalogEntry, _domain?: CompetitorTechnologyClass): string | undefined {
  return classifyCompetitorProduct(entry).displayRole;
}

export function countCatalogPorts(ports: CatalogPort[] | undefined, matcher: RegExp): number | undefined {
  if (!Array.isArray(ports)) return undefined;
  const total = ports
    .filter((port) => matcher.test(String(port.type ?? "")))
    .reduce((sum, port) => sum + (Number.isFinite(Number(port.count)) ? Number(port.count) : 0), 0);
  return total > 0 ? total : undefined;
}
