/**
 * Competitor catalogue lookup and SpecSheet normaliser for Compare.
 *
 * Extracted from compareSpecEngine so the engine stays within the production
 * file-size limit. The engine re-exports these functions for existing callers.
 */

import competitorCatalogRaw from "../../../data/catalog/competitor-products.generated.json";
import { resolutionRank as rankResolution, chromaRank as rankChroma } from "./compareResolution";
import {
  capabilitiesFromEvidence,
  classFromText,
  connectionItems,
  detectAudioReturn,
  emptyConnections,
  isAudioOnlyExtender,
  isAudioOnlyResolution,
  isAudioOnlyTechnology,
  key,
  num,
  parseDistanceM,
  rankUsb,
  roleFromText,
  text,
  transportFrom,
  uniq,
} from "./compareSpecShared";
import type { Citation, SpecClass, SpecSheet } from "./compareSpecShared";
import { normaliseProductTechnology } from "./technologyNormalizer";

/* --------------------------------------------- competitor catalogue access */

export type CompetitorEntry = Record<string, unknown> & {
  sku?: string;
  brand?: string;
  aliases?: string[];
};

const COMPETITOR_CATALOG: CompetitorEntry[] = Array.isArray(competitorCatalogRaw)
  ? (competitorCatalogRaw as CompetitorEntry[])
  : [];

export function findCompetitorCatalogEntry(brand: string, sku: string): CompetitorEntry | null {
  const skuKey = key(sku);
  const brandKey = key(brand);
  if (!skuKey) return null;

  let best: CompetitorEntry | null = null;
  for (const entry of COMPETITOR_CATALOG) {
    const entrySku = key(entry.sku);
    const aliases = Array.isArray(entry.aliases) ? entry.aliases.map(key) : [];
    const skuHit = entrySku === skuKey || aliases.includes(skuKey);
    if (!skuHit) continue;
    const entryBrand = key(entry.brand);
    if (!brandKey || entryBrand === brandKey) return entry;
    // SKU matched but brand differs — keep as fallback only.
    best = best ?? entry;
  }
  return best;
}

/* --------------------------------------------------- competitor normaliser */

function classFromDeclaredCategory(category: string): SpecClass {
  switch (category.trim().toLowerCase()) {
    case "avoip":
      return "AVOIP";
    case "hdbaset":
      return "HDBASET";
    case "matrix":
      return "MATRIX";
    case "distribution":
      return "DISTRIBUTION";
    case "switcher":
    case "uc":
      return "PRESENTATION";
    case "video wall":
      return "VIDEO_WALL";
    case "extender":
      return "EXTENDER";
    case "wireless presentation":
      return "WIRELESS_PRESENTATION";
    case "audio":
      return "AUDIO";
    case "control":
      return "CONTROL";
    case "camera":
      return "CAMERA";
    default:
      return "UNKNOWN";
  }
}

type PortLike = { type?: unknown; count?: unknown };

function countPorts(list: unknown, match: RegExp): number | null {
  if (!Array.isArray(list)) return null;
  let total = 0;
  let seen = false;
  for (const port of list as PortLike[]) {
    const type = text(port?.type);
    if (match.test(type)) {
      seen = true;
      total += num(port?.count) ?? 0;
    }
  }
  return seen ? total : null;
}

function bandwidthGbps(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const match = String(value ?? "").match(/^\s*(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

function countAllPorts(list: unknown): number | null {
  if (!Array.isArray(list)) return null;
  let total = 0;
  let seen = false;
  for (const port of list as PortLike[]) {
    const count = num(port?.count);
    if (count == null) continue;
    seen = true;
    total += count;
  }
  return seen ? total : null;
}

export function normalizeCompetitor(entry: CompetitorEntry): SpecSheet {
  const category = text(entry.category);
  const technology = text(entry.technology);
  const subcategory = text(entry.subcategory);
  const roleText = text(entry.role);
  const summary = text(entry.summary);
  const specs = (entry.specs ?? {}) as Record<string, unknown>;
  const video = (entry.video ?? (specs.video as Record<string, unknown>) ?? {}) as Record<string, unknown>;
  const specVideo = (specs.video ?? {}) as Record<string, unknown>;

  // The curated category is a governed product-purpose field. Capability
  // prose can mention NDI, HDBaseT, a matrix, a paired receiver, or a control
  // processor without changing what the product itself is. Only fall back to
  // broad text inference when the catalogue category is not governed.
  const declaredClass = classFromDeclaredCategory(category);
  const specClass = declaredClass !== "UNKNOWN"
    ? declaredClass
    : classFromText([technology, subcategory, summary].join(" "));
  // Product identity must come from structured identity fields. Descriptive
  // prose routinely mentions the *other* endpoint ("pairs with a receiver")
  // and previously let that incidental word turn a TX-only product into a
  // complete extender kit. Use prose only when the catalogue has no usable
  // role/SKU/name evidence at all.
  const identityRole = roleFromText([
    roleText,
    text(entry.sku),
    text(entry.name),
    subcategory,
  ].join(" "));
  const role = identityRole !== "unknown" ? identityRole : roleFromText(summary);
  const networkSpeed = text(specs.networkSpeed);
  const rawTransport = transportFrom(specClass, [
    text(entry.transport),
    technology,
    category,
    networkSpeed,
    summary,
  ]);
  // A vendor-proprietary transport must not be flattened into HDBaseT just
  // because the source row is filed in the HDBaseT class. Extron DTP is
  // proprietary unless the governance registry lists the model as HDBaseT
  // compatible. Keep local HDMI/USB-C matrices on their primary transport.
  const technologyProfile = normaliseProductTechnology({
    manufacturer: text(entry.brand),
    sku: text(entry.sku),
    model: text(entry.model) || text(entry.name),
    family: text(entry.family),
    productClass: category,
    transport: text(entry.transport),
    technology,
    summary,
    features: entry.features,
    specs: entry.specs,
    sourceUrl: text(entry.sourceUrl) || text(entry.evidenceSource),
  });
  const proprietaryDtp =
    technologyProfile.vendorTechnology === "Extron DTP" &&
    technologyProfile.canonicalTransport !== "HDBaseT" &&
    technologyProfile.standardRelationship === "proprietary" &&
    (rawTransport.transport === "hdbaset" || specClass === "HDBASET" || specClass === "EXTENDER");
  const { transport, label: transportLabel } = proprietaryDtp
    ? { transport: "dtp" as const, label: "Extron DTP (proprietary)" }
    : rawTransport;

  const resolutionLabel =
    text(video.maxResolution) || text(specVideo.maxResolution) || "";
  const chroma = text(video.chroma) || text(specVideo.chroma) || "";
  const hdrRaw = video.hdr ?? specVideo.hdr;
  const bandwidth =
    bandwidthGbps(video.bandwidthGbps) ?? bandwidthGbps(specVideo.bandwidthGbps) ?? null;

  const hdmiIn = countPorts(entry.inputs, /hdmi/i);
  const hdmiOut = countPorts(entry.outputs, /hdmi/i);
  const routedIn = num(entry.routedInputCount) ?? num(entry.matrixInputs) ?? hdmiIn;
  const routedOut = num(entry.routedOutputCount) ?? num(entry.matrixOutputs) ?? hdmiOut;
  const physicalOut = num(entry.physicalOutputCount) ?? countAllPorts(entry.outputs);
  const mirroredOut = num(entry.mirroredOutputCount)
    ?? (specClass === "DISTRIBUTION" ? physicalOut : null);

  const featureText = Array.isArray(entry.features) ? (entry.features as unknown[]).map(text).join(" ") : "";
  const audioReturn = detectAudioReturn([
    text(entry.name),
    summary,
    ...(Array.isArray(entry.audio) ? (entry.audio as unknown[]) : []),
    ...(Array.isArray(entry.features) ? (entry.features as unknown[]) : []),
  ]);
  const audioOnly = isAudioOnlyExtender([category, subcategory, text(entry.name), summary])
    || isAudioOnlyTechnology(technology)
    || isAudioOnlyResolution(resolutionLabel);
  const usbSource = `${featureText} ${summary}`;
  const usbVersion = /usb\s*3[.x]?\d?/i.exec(usbSource)?.[0]
    ?? /usb\s*2\.0|usb\s*2/i.exec(usbSource)?.[0]
    ?? (/\busb\b/i.test(usbSource) ? "USB" : "");

  const distance =
    parseDistanceM(featureText) ?? parseDistanceM(summary) ?? null;

  const poeMatch = /poe\+\+|poe\+|802\.3bt|802\.3at|802\.3af|\bpoe\b|\bpoh\b/i.exec(
    `${featureText} ${summary} ${text((specs.power as Record<string, unknown> | undefined)?.poe)}`,
  );

  const sourceUrl = text(entry.sourceUrl) || text(entry.evidenceSource);
  const citations: Citation[] = [];
  if (sourceUrl) {
    citations.push({
      label: `${text(entry.brand)} datasheet / specification`,
      url: sourceUrl,
      detail: text(entry.lastReviewed) ? `Reviewed ${text(entry.lastReviewed)}` : undefined,
    });
  }

  // Provenance for the competitor side: a human-approved curated fingerprint
  // or official-page source is verified; a bare SKU seed / raw feed row is at
  // best inferred. Values missing on a field are stamped unverified later.
  const competitorStatus = text(entry.status).toLowerCase();
  const sourceTier = text(entry.sourceTier).toLowerCase();
  const verificationStatus: SpecSheet["verificationStatus"] =
    competitorStatus === "approved" &&
    /curated-fingerprint|official-structured|official-product-page|official-manufacturer|reviewed-import|official-product-guide|official-product-library|official-product-brochure/.test(sourceTier)
      ? "verified"
      : competitorStatus === "approved"
        ? "verified-with-warning"
        : competitorStatus === "review" || competitorStatus === "draft"
          ? "inferred"
          : undefined;

  const connections = emptyConnections();
  connections.videoInputs = connectionItems(entry.inputs);
  connections.videoOutputs = connectionItems(entry.outputs);
  const structuredConnectionItems = [...connections.videoInputs, ...connections.videoOutputs];
  connections.usb = structuredConnectionItems.filter((item) => /usb/i.test(item.type));
  connections.network = structuredConnectionItems.filter((item) => /ethernet|rj-?45|\blan\b|\bgbe\b/i.test(item.type));
  connections.videoInputs = connections.videoInputs.filter((item) => !/usb(?!-c)|ethernet|rj-?45|\blan\b/i.test(item.type));
  connections.videoOutputs = connections.videoOutputs.filter((item) => !/usb(?!-c)|ethernet|rj-?45|\blan\b/i.test(item.type));
  const capabilities = capabilitiesFromEvidence([
    ...(Array.isArray(entry.features) ? entry.features as unknown[] : []),
    specs.capabilities,
  ]);

  return {
    sku: text(entry.sku),
    brand: text(entry.brand),
    name: text(entry.name) || text(entry.sku),
    family: text(entry.family) || category,
    summary,
    specClass,
    role,
    transport,
    transportLabel,
    maxResolutionLabel: resolutionLabel,
    resolutionRank: rankResolution(`${resolutionLabel} ${chroma}`),
    chroma,
    chromaRank: rankChroma(chroma || resolutionLabel),
    hdr: typeof hdrRaw === "boolean" ? hdrRaw : null,
    bandwidthGbps: bandwidth,
    hdmiIn,
    hdmiOut,
    routedIn,
    routedOut,
    physicalOut,
    mirroredOut,
    usbVersion: usbVersion || "",
    usbRank: rankUsb(usbVersion || ""),
    audioOptions: uniq(Array.isArray(entry.audio) ? (entry.audio as unknown[]).map(text) : []),
    controlOptions: uniq(Array.isArray(entry.control) ? (entry.control as unknown[]).map(text) : []),
    audioReturn,
    audioOnly,
    distanceM: distance,
    poe: poeMatch ? poeMatch[0].toUpperCase() : "",
    connections,
    capabilities,
    verificationStatus,
    citations,
  };
}
