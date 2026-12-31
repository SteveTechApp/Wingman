import governedTechnicalProfilesRaw from "../../../data/governance/wyrestorm-technical-profiles.json";
import { resolutionRank as rankResolution, chromaRank as rankChroma } from "./compareResolution";
import type {
  Citation,
  ReviewerEvidence,
  SpecPort,
  SpecSheet,
} from "./compareSpecShared";
import {
  capabilitiesFromFeatureRecord,
  classFromText,
  connectionsFromPorts,
  detectAudioReturn,
  isAudioOnlyExtender,
  isAudioOnlyResolution,
  key,
  num,
  roleFromText,
  text,
  transportFrom,
} from "./compareSpecShared";

type GovernedBattleProfile = {
  sku?: unknown;
  status?: unknown;
  productClass?: unknown;
  role?: unknown;
  productType?: unknown;
  transport?: unknown;
  maxResolution?: unknown;
  chroma?: unknown;
  inputCount?: unknown;
  outputCount?: unknown;
  ports?: unknown;
  audio?: unknown;
  control?: unknown;
  power?: unknown;
  features?: unknown;
  specs?: unknown;
  evidence?: unknown;
};

export const GOVERNED_BATTLE_PROFILES: GovernedBattleProfile[] = Array.isArray(
  (governedTechnicalProfilesRaw as { profiles?: unknown }).profiles,
)
  ? ((governedTechnicalProfilesRaw as { profiles: GovernedBattleProfile[] }).profiles)
  : [];

// Preserve the first catalogue entry when punctuation variants share a key.
const profilesBySku = new Map<string, GovernedBattleProfile>();
for (const profile of GOVERNED_BATTLE_PROFILES) {
  const id = key(profile.sku);
  if (!profilesBySku.has(id)) profilesBySku.set(id, profile);
}

export function governedBattleProfileFor(sku: unknown) {
  return profilesBySku.get(key(sku));
}

function governedValue(record: Record<string, unknown>, name: string): unknown {
  return record[name];
}

/** Latest evidence entry's reviewer trail (source URL, reviewer, date) if one exists. */
export function reviewerEvidenceFromProfile(profile: GovernedBattleProfile | undefined): ReviewerEvidence | undefined {
  const evidence = Array.isArray(profile?.evidence) ? (profile.evidence as Array<Record<string, unknown>>) : [];
  const latest = evidence[evidence.length - 1] ?? {};
  const url = text(latest.sourceUrl);
  if (!url) return undefined;
  return {
    url,
    reviewer: text(latest.reviewer) || "Human reviewer",
    reviewedOn: text(latest.reviewedOn),
  };
}

function governedPortCount(
  ports: SpecPort[],
  direction: "input" | "output",
  category: string,
  connectorPattern?: RegExp,
): number {
  return ports.reduce((total, port) => {
    if (text(port.direction).toLowerCase() !== direction) return total;
    if (text(port.category).toLowerCase() !== category) return total;
    if (connectorPattern && !connectorPattern.test(text(port.connector))) return total;
    return total + (num(port.count) ?? 0);
  }, 0);
}

function governedPortSummary(
  ports: SpecPort[],
  direction: "input" | "output",
  category: string,
): string {
  const grouped = new Map<string, number>();

  for (const port of ports) {
    if (text(port.direction).toLowerCase() !== direction) continue;
    if (text(port.category).toLowerCase() !== category) continue;

    const connector = text(port.connector)
      .replace(/\s+Type\s+A$/i, "")
      .replace(/^3-pin Phoenix$/i, "analogue")
      .trim();

    if (!connector) continue;
    grouped.set(connector, (grouped.get(connector) ?? 0) + (num(port.count) ?? 0));
  }

  return Array.from(grouped.entries())
    .map(([connector, count]) => `${count} x ${connector}`)
    .join(" · ");
}

export function normalizeGovernedBattleCard(entry: Record<string, unknown>): SpecSheet | null {
  const sku = text(entry.sku);
  const profile = governedBattleProfileFor(sku);
  if (!profile) return null;

  const features = (
    profile.features && typeof profile.features === "object" && !Array.isArray(profile.features)
      ? profile.features
      : {}
  ) as Record<string, unknown>;

  if (governedValue(features, "battleCardApproved") !== true) return null;

  const ports = Array.isArray(profile.ports)
    ? (profile.ports as SpecPort[])
    : [];

  const evidence = Array.isArray(profile.evidence)
    ? (profile.evidence as Array<Record<string, unknown>>)
    : [];

  const citations: Citation[] = evidence
    .map((item) => ({
      label: text(item.sourceType) || "WyreStorm governed technical source",
      url: text(item.sourceUrl) || undefined,
      detail: [
        text(item.reviewedOn) ? `Reviewed ${text(item.reviewedOn)}` : "",
        text(item.reviewer),
        text(item.note),
      ].filter(Boolean).join(" · ") || undefined,
    }))
    .filter((item) => item.url || item.detail);

  const transportValues = Array.isArray(profile.transport)
    ? (profile.transport as unknown[]).map(text).filter(Boolean)
    : [];

  const maxResolutionLabel = text(profile.maxResolution);
  const chroma = text(profile.chroma);
  const audioOptions = Array.isArray(profile.audio)
    ? (profile.audio as unknown[]).map(text).filter(Boolean)
    : [];
  const controlOptions = Array.isArray(profile.control)
    ? (profile.control as unknown[]).map(text).filter(Boolean)
    : [];
  const powerText = Array.isArray(profile.power)
    ? (profile.power as unknown[]).map(text).join(" ")
    : "";
  const audioReturn = detectAudioReturn([
    text(entry.name),
    text(entry.summary),
    text(profile.productType),
    ...audioOptions,
  ]);
  const audioOnly = isAudioOnlyExtender([
    text(entry.name),
    text(entry.summary),
    text(profile.productType),
  ]) || isAudioOnlyResolution(maxResolutionLabel);

  const routedIn = num(governedValue(features, "routedInputCount"))
    ?? num(profile.inputCount)
    ?? governedPortCount(ports, "input", "video");

  const routedOut = num(governedValue(features, "routedOutputCount"))
    ?? num(profile.outputCount)
    ?? governedPortCount(ports, "output", "video");

  const mirroredOutputCount = num(governedValue(features, "mirroredOutputCount")) ?? 0;
  const physicalOutputCount = governedPortCount(ports, "output", "video") || null;
  const loopOutputCount = num(governedValue(features, "loopOutputCount")) ?? 0;
  const status = text(profile.status).toLowerCase();
  const capabilities = capabilitiesFromFeatureRecord(features);

  return {
    sku,
    brand: "WyreStorm",
    name: text(profile.productType) || text(entry.name) || sku,
    family: text(entry.primarySystemFamily) || text(entry.category) || "WyreStorm",
    summary: text(entry.summary) || text(entry.description) || text(profile.productType),
    specClass: classFromText(text(profile.productClass) || text(profile.productType)),
    role: roleFromText(text(profile.role) || text(profile.productType)),
    transport: transportFrom(
      classFromText(text(profile.productClass) || text(profile.productType)),
      transportValues,
    ).transport,
    transportLabel: transportValues.join(" · ") || "Verified governed profile",
    maxResolutionLabel,
    resolutionRank: rankResolution(`${maxResolutionLabel} ${chroma}`),
    chroma,
    chromaRank: rankChroma(chroma || maxResolutionLabel),
    hdr: /hdr|dolby vision|hlg/i.test(
      Array.isArray(profile.transport)
        ? JSON.stringify(profile)
        : text(profile.productType),
    ) ? true : null,
    bandwidthGbps: num(
      profile.specs && typeof profile.specs === "object"
        ? (profile.specs as Record<string, unknown>).bandwidthGbps
        : null,
    ),
    hdmiIn: governedPortCount(ports, "input", "video", /hdmi/i) || null,
    hdmiOut: governedPortCount(ports, "output", "video", /hdmi/i) || null,
    routedIn,
    routedOut,
    physicalOut: physicalOutputCount,
    mirroredOut: mirroredOutputCount || null,
    usbVersion: "",
    usbRank: 0,
    audioOptions,
    controlOptions,
    audioReturn,
    audioOnly,
    distanceM: null,
    poe: /\bpoe\b|\bpoh\b/i.test(powerText) && !/\bno\s+(?:poe|poh)\b/i.test(powerText)
      ? "PoE/PoH"
      : "",
    connections: connectionsFromPorts(ports),
    capabilities,
    inputSummary: governedPortSummary(ports, "input", "video"),
    routedOutputSummary: governedPortSummary(ports, "output", "video"),
    mirroredOutputSummary: mirroredOutputCount > 0
      ? `${mirroredOutputCount} x HDMI mirrored`
      : "",
    loopOutputSummary: loopOutputCount > 0
      ? `${loopOutputCount} x local loop output`
      : "",
    audioSummary: governedPortSummary(ports, "output", "audio"),
    controlSummary: controlOptions
      .filter((item) => !/front[- ]panel/i.test(item))
      .map((item) => item.replace(/\s+API$/i, ""))
      .join(" · "),
    matrixSize: text(governedValue(features, "matrixSize"))
      || (routedIn && routedOut ? `${routedIn}x${routedOut}` : ""),
    verificationStatus:
      status === "verified"
        ? "verified"
        : status === "verified-with-warning"
          ? "verified-with-warning"
          : "inferred",
    citations,
    reviewerEvidence: reviewerEvidenceFromProfile(profile),
  };
}
