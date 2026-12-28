import profiles from "../../../data/governance/wyrestorm-technical-profiles.json" with { type: "json" };
import type { ProjectConnection } from "./projectTopologyTypes";
import { AV_VIDEO_TIMINGS } from "./avCableLimits";

export function streamTimings() {
  return [...AV_VIDEO_TIMINGS, { value: "4k30-420", label: "4K30 4:2:0" }] as const;
}
export const streamCodecs = {
  other: "Automatic from encoder", h264: "H.264", h265: "H.265", jpeg2000: "JPEG 2000",
  sdvoe: "SDVoE", nhd: "NetworkHD gateway output", ndi: "NDI main output", custom: "Other codec",
};
type Rate = { mbps?: number; basis?: string; conflict?: string; fixed?: boolean; source?: string };
type Profile = { sku: string; status?: string; checks?: string[]; warnings?: string[]; network?: string[]; video?: string[]; evidence?: { sourceUrl?: string }[] };
let verified: Map<string, Profile> | undefined;
function verifiedProfile(sku: string) {
  if (!verified) {
    verified = new Map<string, Profile>();
    for (const profile of profiles.profiles as Profile[]) {
      if (profile.status === "verified") verified.set(profile.sku, profile);
    }
  }
  return verified.get(sku);
}

// Exact product pages supplement profiles where the importer truncated the rate table.
// Do not extend this table by matching a series prefix or copying a sibling revision.
const sdvoePages = new Map([
  ["NHD-600-TRX", "nhd-600-trx"], ["NHD-600-TRXF", "nhd-600-trxf"],
  ["NHD-600-E-TX", "nhd-600-e-tx-rx"],
  ["NHD-610-TX", "nhd-610"], ["NHD-610-TX-V2", "nhd-610-tx-v2"],
]);
const eightBitMbps = { "1080p60": 3400, "4k30": 6400, "4k60-444": 8700 };
const jpegEncoders = new Set(["NHD-500-DNT-TX", "NHD-500-E-TX", "NHD-500-IW-TX-V2", "NHD-500-TX-V2", "NHD-510-TX"]);

export function governedVideoRate(route: ProjectConnection, sourceSku?: string): Rate {
  const sku = sourceSku?.trim().toUpperCase() ?? "";
  const p = verifiedProfile(sku);
  if (!p || !(route.services.includes("video") || route.services.includes("av-over-ip"))) return {};
  const timing = route.bandwidth?.streamTiming ?? route.videoTiming;
  const codec = route.bandwidth?.codec ?? "other";
  if (codec === "custom") return {};
  const source = p.evidence?.[0]?.sourceUrl;
  const conflict = { conflict: `${sku} does not support the selected stream setting (${streamCodecs[codec]}, ${timing ?? "timing unconfirmed"}). Check the encoder profile.` };
  const ceiling = (mbps: number, label: string): Rate => ({
    mbps, source, basis: `${sku} · ${label} maximum`,
  });
  const page = sdvoePages.get(sku);
  if (page) {
    if (codec !== "other" && codec !== "sdvoe") return conflict;
    if (!timing || !(timing in eightBitMbps)) return {};
    return {
      mbps: eightBitMbps[timing as keyof typeof eightBitMbps], fixed: true,
      basis: `${sku} · SDVoE ${timing} 8-bit${timing === "4k60-444" ? " with light compression" : ""}`,
      source: sku === "NHD-600-E-TX" ? "https://www.wyrestorm.com/product/nhd-600-e-tx-rx/" : `https://www.wyrestorm.com/global/product/${page}/`,
    };
  }
  if (jpegEncoders.has(sku)) {
    if (codec !== "other" && codec !== "jpeg2000") return conflict;
    if (sku === "NHD-500-TX-V2") return { ...ceiling(850, "JPEG 2000"), source: "https://www.wyrestorm.com/global/product/nhd-500-tx-rx-v2/" };
    const rate = p.warnings?.join(" ").match(/JPEG 2000 (?:at )?up to (\d+)\s*Mbps/i);
    return rate ? ceiling(Number(rate[1]), "JPEG 2000") : {};
  }
  if (sku === "NHD-300-TX") {
    if ((codec !== "other" && codec !== "h264") || (timing && timing !== "1080p60")) return conflict;
    const rate = p.network?.join(" ").match(/H\.264 at 16 Kbps to (\d+) Mbps/i);
    return rate ? ceiling(Number(rate[1]), "H.264") : {};
  }
  if (sku === "NHD-120-IW-TX") {
    if (!["other", "h264", "h265"].includes(codec) || (timing && !["1080p60", "4k30-420"].includes(timing))) return conflict;
    const rate = p.checks?.join(" ").match(/H\.264 or H\.265 selectable, up to (\d+)Mbps/i);
    return rate ? ceiling(Number(rate[1]), codec === "other" ? "H.264/H.265" : streamCodecs[codec]) : {};
  }
  if (sku === "NHD-128-NDI-TRX") {
    if (timing?.startsWith("4k60")) return conflict;
    if (codec === "other") return {};
    if (codec !== "nhd" && codec !== "ndi") return conflict;
    const video = p.video?.join(" ");
    const rate = codec === "ndi" ? video?.match(/NDI main stream in:[^;]+; out up to (\d+)Mbps/i)
      : video?.match(/NHD in\/out:[^,]+, up to (\d+)Mbps/i);
    return rate ? ceiling(Number(rate[1]), streamCodecs[codec]) : {};
  }
  return {};
}
