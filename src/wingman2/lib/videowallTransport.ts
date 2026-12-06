import { COPPER_ETHERNET_CHANNEL_METRES, PASSIVE_HDMI_PLANNING_METRES, HD_BASE_T_PROFILES, hdBaseTCheck, type AvVideoTiming } from "./avCableLimits";
import { wallOptionWithVariant, wallQualifiedBuildId } from "./wallVariants";
import { decideVideowall } from "./videowallDecision";
import { wallLedProcessorInputCount, wallWindowsPerDisplay } from "./wallFeedCapabilities";
import {
  wallCanvasPlan,
  normalizeWallDesignMetadata,
  wallDisplayFeeds,
  wallDisplayPixels,
  wallPanelCount,
  wallProjectorCount,
  wallSourcePixels,
  type WallRequirements,
  type WallOption,
} from "./videowallOptions";

/**
 * Transport estimate for a wall design: how much video bandwidth each link has
 * to carry, how far that transport can go, and which links exceed a practical
 * limit. The displayed bandwidth is the uncompressed 24-bit active picture.
 * Network transport is assessed separately against the selected endpoint.
 *
 * Cable length is either a run measured on site (`measured`) or a design
 * allowance from the captured answers (`allowance`). A measured run replaces the
 * allowance for that exact link, so the over-limit flag names the run that
 * breaches the limit rather than a blanket estimate.
 */

export type WallTransportStatus = "ok" | "watch" | "limit";
export type WallTransportBasis = "measured" | "allowance";

export type WallTransportLink = {
  id: string;
  group: "source" | "display";
  label: string;
  /** Pixels and refresh the link carries, e.g. "3840 × 2160 @ 60 Hz". */
  resolution: string;
  /** Uncompressed 24-bit payload, one decimal place. */
  bandwidth: string;
  bandwidthGbps: number;
  cable: string;
  /** The cable schedule measures the main run; endpoint leads are shown in order. */
  signalPath?: string;
  extensionEligible?: boolean;
  extensionEquipment?: readonly string[];
  /** Estimated or measured run and the transport limit it is compared against. */
  length: string;
  /** Metres checked against the limit; the per-hop run for a loop-through link. */
  runMetres: number;
  /** Design allowance this link would use when no measured run is entered. */
  allowanceMetres: number;
  /** Practical limit for this cable at this timing. */
  limitMetres: number;
  /** "measured" when the run came from the survey, otherwise a design allowance. */
  basis: WallTransportBasis;
  status: WallTransportStatus;
  /** Why this link is watched or over a limit; empty when it fits. */
  note: string;
  /** Endpoint timing to confirm when the cable itself is within limits. */
  networkTimingCheck?: string;
  /** Link ids this row covers; a folded row lists every member. */
  memberIds: string[];
};

export type WallTransportPlan = {
  /** Read-only rows: a large array is folded into one grouped row. */
  links: WallTransportLink[];
  /** Every link, never folded — what a site survey has to measure. */
  allLinks: WallTransportLink[];
  headline: string;
  counts: Record<WallTransportStatus, number>;
  sourceCount: number;
  displayCount: number;
  /** One sentence per distinct limit, with the affected links grouped. */
  flags: string[];
  assumptions: string[];
  /** How many links use a measured run instead of the design allowance. */
  measuredCount: number;
};

/** Practical limits reused by the cable schedule language in this repo. */
export const TRANSPORT_LIMITS = {
  /** Passive HDMI copper at 4K60 4:4:4. */
  hdmiPassive4k60: PASSIVE_HDMI_PLANNING_METRES["4k60-444"],
  /** Passive HDMI copper at 1080p60. */
  hdmiPassive1080p: PASSIVE_HDMI_PLANNING_METRES["1080p60"],
  /** A single fibre HDMI extender run. */
  fibre: 300,
  /** Cat6A copper drop at 1GbE or 10GbE. */
  copperDrop: COPPER_ETHERNET_CHANNEL_METRES,
} as const;

/** Usable payload after Ethernet framing, not the headline line rate. */
export const NETWORK_PAYLOAD_GBPS = { "1g": 0.95, "10g": 9.5 } as const;
// NetworkHD 500-E and 500 v2 publish the same JPEG 2000 encoding ceiling.
const NHD500_VIDEO_GBPS = 0.85;
const FIBRE_PAYLOAD_GBPS = 14.4;
const RACK_RUN_METRES = 2;
const WALL_RUN_METRES = 5;
const LOOP_HOP_METRES = 3;
const MAX_TABLE_ROWS = 12;
const DISPLAY_HZ = 60;
const SOURCE_HZ: Record<WallRequirements["sourceResolution"], number> = {
  "1080p": 60,
  "4k30": 30,
  "4k60": 60,
};

type Pixels = { width: number; height: number };
type Speed = keyof typeof NETWORK_PAYLOAD_GBPS | "fibre";

const severity: Record<WallTransportStatus, number> = { ok: 0, watch: 1, limit: 2 };

const worstStatus = (left: WallTransportStatus, right: WallTransportStatus) => (severity[right] > severity[left] ? right : left);

const distanceStatus = (runMetres: number, limitMetres: number): WallTransportStatus => (
  runMetres > limitMetres ? "limit" : runMetres >= limitMetres ? "watch" : "ok"
);

/**
 * The requirements a transport estimate can be built from, or null when the
 * saved answers predate the layout fields. A design without source count,
 * location, timing or display dimensions cannot be costed. Callers treat
 * null as "no transport estimate"
 * rather than a plan that happens to read as within limits.
 */
export function wallTransportRequirements(value: unknown): WallRequirements | null {
  if (!value || typeof value !== "object") return null;
  const requirements = value as Record<string, unknown>;
  const dimensions = requirements.application === "led"
    ? [requirements.ledCanvasWidth, requirements.ledCanvasHeight]
    : [requirements.columns, requirements.rows];
  const counted = [...dimensions, requirements.sources]
    .every((count) => Number.isFinite(Number(count)) && Number(count) > 0);
  return counted
    && typeof requirements.sourceLocation === "string"
    && typeof requirements.sourceResolution === "string"
    ? normalizeWallDesignMetadata(value as WallRequirements)
    : null;
}

/** A positive measured run from the saved answers, or null when none was entered. */
export function measuredRun(value: unknown) {
  const metres = Number(value);
  return Number.isFinite(metres) && metres > 0 ? metres : null;
}

/**
 * Merge one measured run into the saved map. A null or non-positive value
 * removes the measurement, so the link falls back to its design allowance.
 */
export function withMeasuredRun(
  measuredRuns: Record<string, number> | undefined,
  id: string,
  metres: number | null,
) {
  const next = { ...(measuredRuns ?? {}) };
  if (metres != null && Number.isFinite(metres) && metres > 0) next[id] = metres;
  else delete next[id];
  return next;
}

/** Apply one measured run to every link a row covers (a folded row has several). */
export function withMeasuredRuns(
  measuredRuns: Record<string, number> | undefined,
  ids: string[],
  metres: number | null,
) {
  return ids.reduce((next, id) => withMeasuredRun(next, id, metres), measuredRuns);
}

/**
 * The warning a run written by hand earns when it sits far from the design
 * allowance printed beside it.
 *
 * A sheet is filled in the room, so a run a metre past the allowance is ordinary
 * site variance and a run at least twice it is a decimal point or a row typed
 * into the wrong box. One rule serves both entry points — the paper sheet import
 * and the photo review's typed rows — so neither can call a run far that the
 * other accepts.
 */
export function runAllowanceWarning(metres: unknown, allowanceMetres: unknown): string | null {
  const run = Number(metres);
  const allowance = Number(allowanceMetres);
  if (!Number.isFinite(run) || !Number.isFinite(allowance) || run <= 0 || allowance <= 0) return null;
  return run >= allowance * 2
    ? `${run} m against ≈${allowance} m — at least twice the printed allowance`
    : null;
}

/* The survey cells themselves live in ./wallLinkDetail so a command can read
   and merge them without the transport model; re-exported here because the
   transport tables and their print/export callers have always read them from
   this module. */
export {
  DETAIL_TEXT_LIMIT,
  WALL_LINK_DETAIL_FIELDS,
  cleanDetailText,
  hasWallLinkDetail,
  normalizeLinkDetails,
  normalizeWallLinkDetail,
  wallLinkDetailText,
  withWallLinkDetail,
  withWallLinkDetails,
} from "./wallLinkDetail";
export type { WallLinkDetail, WallLinkDetailField } from "./wallLinkDetail";

/** Uncompressed 24-bit payload in Gbps, rounded to one decimal. */
export function wallLinkBandwidthGbps(pixels: Pixels, refreshHz: number) {
  const gbps = (pixels.width * pixels.height * refreshHz * 24) / 1e9;
  return Math.round(gbps * 10) / 10;
}

const rateText = (gbps: number) => `${gbps.toFixed(1)} Gbps`;
const resolutionText = (pixels: Pixels, refreshHz: number) => `${pixels.width} × ${pixels.height} @ ${refreshHz} Hz`;
const runText = (metres: number, basis: WallTransportBasis) => (basis === "measured" ? `${metres} m measured` : `≈${metres} m`);

function formatRatio(ratio: number) {
  return `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}:1`;
}

/** The transport the captured answers imply for a link of this payload. */
function speedFor(r: WallRequirements, bandwidthGbps: number, networkHD500: boolean): Speed {
  if (r.network === "none") return "fibre";
  if (r.network === "10g") return "10g";
  if (r.network === "1g" || networkHD500) return "1g";
  // "Compare all options": carry 1080p-class on 1GbE and anything larger on 10GbE.
  return bandwidthGbps > 4.5 ? "10g" : "1g";
}

function hdmiDistanceNote(runMetres: number, limitMetres: number, status: WallTransportStatus, basis: WallTransportBasis) {
  if (status === "ok") return "";
  // A measured link names its run; an allowance reads as "this run" so the
  // sentence does not repeat the same allowance twice.
  const run = basis === "measured"
    ? `The measured ${runMetres} m run`
    : status === "watch" ? "This run" : `The ${runMetres} m run`;
  return status === "limit"
    ? `${run} exceeds the ${limitMetres} m passive HDMI limit at this timing; use an active cable, fibre or an extender.`
    : `${run} sits at the ${limitMetres} m passive HDMI limit at this timing; specify an active or fibre cable for headroom.`;
}

function copperDistanceNote(runMetres: number, limitMetres: number, status: WallTransportStatus) {
  return status === "limit"
    ? `The measured ${runMetres} m drop exceeds the ${limitMetres} m copper limit; add a fibre segment or an intermediate switch.`
    : `The measured ${runMetres} m drop sits at the ${limitMetres} m copper limit; confirm the cable grade and termination.`;
}

function fibreDistanceNote(runMetres: number, limitMetres: number, status: WallTransportStatus) {
  return status === "limit"
    ? `The measured ${runMetres} m run exceeds the ${limitMetres} m fibre extender limit; add a second hop.`
    : `The measured ${runMetres} m run sits at the ${limitMetres} m fibre extender limit; confirm the extender and fibre grade.`;
}

function hdmiLink(args: {
  id: string;
  group: WallTransportLink["group"];
  label: string;
  pixels: Pixels;
  refreshHz: number;
  /** Design allowance for this run; ignored when a measured run is supplied. */
  runMetres: number;
  measured?: number | null;
  chainMetres?: number;
  cable?: string;
}): WallTransportLink {
  const bandwidthGbps = wallLinkBandwidthGbps(args.pixels, args.refreshHz);
  const limitMetres = bandwidthGbps > 8 ? TRANSPORT_LIMITS.hdmiPassive4k60 : TRANSPORT_LIMITS.hdmiPassive1080p;
  const basis: WallTransportBasis = args.measured != null ? "measured" : "allowance";
  const runMetres = args.measured ?? args.runMetres;
  const status = distanceStatus(runMetres, limitMetres);
  return {
    id: args.id,
    group: args.group,
    label: args.label,
    resolution: resolutionText(args.pixels, args.refreshHz),
    bandwidth: rateText(bandwidthGbps),
    bandwidthGbps,
    cable: args.cable ?? "HDMI 2.0 copper (passive)",
    length: args.chainMetres
      ? `${runText(runMetres, basis)} per hop · ≈${args.chainMetres} m chain · ${limitMetres} m limit per hop`
      : `${runText(runMetres, basis)} · ${limitMetres} m passive limit`,
    runMetres,
    allowanceMetres: args.runMetres,
    limitMetres,
    basis,
    status,
    note: hdmiDistanceNote(runMetres, limitMetres, status, basis),
    memberIds: [args.id],
  };
}

function networkLink(args: {
  id: string;
  group: WallTransportLink["group"];
  label: string;
  pixels: Pixels;
  refreshHz: number;
  speed: keyof typeof NETWORK_PAYLOAD_GBPS;
  networkHD500: boolean;
  networkHD600?: boolean;
  optical?: boolean;
  measured?: number | null;
}): WallTransportLink {
  const bandwidthGbps = wallLinkBandwidthGbps(args.pixels, args.refreshHz);
  const capacity = NETWORK_PAYLOAD_GBPS[args.speed];
  const { width, height } = args.pixels;
  const standardTiming = (width === 1920 && height === 1080)
    || ((width === 3840 || width === 4096) && height === 2160);
  const jpeg2000Fits = args.networkHD500 && args.speed === "1g" && standardTiming
    && args.refreshHz <= 60 && NHD500_VIDEO_GBPS <= capacity;
  const sdvoeFits = args.networkHD600 && args.speed === "10g" && standardTiming && args.refreshHz <= 60;
  const speedLabel = args.speed === "1g" ? "1GbE" : "10GbE";
  const timing = resolutionText(args.pixels, args.refreshHz);
  const timingCheck = args.speed === "1g" && !jpeg2000Fits && (args.networkHD500 || bandwidthGbps > capacity)
    ? args.networkHD500
      ? `Confirm that the NetworkHD 500 endpoints support ${timing} over 1GbE.`
      : `Confirm that the selected AVoIP endpoints support ${timing} and that their encoded stream fits 1GbE.`
    : args.speed === "10g" && !sdvoeFits && (args.networkHD600 || bandwidthGbps > capacity)
      ? `Confirm ${timing} and the actual stream rate on the selected ${args.networkHD600 ? "NetworkHD 600" : "10GbE AVoIP"} endpoints.`
      : "";
  const bandwidthStatus: WallTransportStatus = timingCheck ? "watch" : "ok";
  const basis: WallTransportBasis = args.measured != null ? "measured" : "allowance";
  const limitMetres = args.optical ? TRANSPORT_LIMITS.fibre : TRANSPORT_LIMITS.copperDrop;
  const medium = args.optical ? "OM3 fibre" : "copper";
  // An unmeasured drop carries the design ceiling pending a site survey.
  const runMetres = args.measured ?? limitMetres;
  const distance = basis === "measured" ? distanceStatus(runMetres, limitMetres) : "ok";
  const status = worstStatus(args.optical ? worstStatus(bandwidthStatus, "watch") : bandwidthStatus, distance);
  return {
    id: args.id,
    group: args.group,
    label: args.label,
    resolution: timing,
    bandwidth: rateText(bandwidthGbps),
    bandwidthGbps,
    cable: args.optical ? "10GbE fibre · SFP+" : `Cat6A · ${speedLabel}`,
    length: `${basis === "measured" ? `${runMetres} m measured drop · ${limitMetres} m ${medium} limit` : `≤${limitMetres} m drop`}`,
    runMetres,
    allowanceMetres: limitMetres,
    limitMetres,
    basis,
    status,
    note: [
      distance === "ok" ? timingCheck : args.optical
        ? fibreDistanceNote(runMetres, limitMetres, distance)
        : copperDistanceNote(runMetres, limitMetres, distance),
      args.optical ? "Confirm matching SFP+ optics and OM3 fibre. Qualify longer runs and single-mode optics separately." : "",
    ].filter(Boolean).join(" "),
    ...(distance === "ok" && timingCheck ? { networkTimingCheck: timingCheck } : {}),
    memberIds: [args.id],
  };
}

function fibreLink(args: {
  id: string;
  group: WallTransportLink["group"];
  label: string;
  pixels: Pixels;
  refreshHz: number;
  measured?: number | null;
}): WallTransportLink {
  const bandwidthGbps = wallLinkBandwidthGbps(args.pixels, args.refreshHz);
  const ratio = bandwidthGbps / FIBRE_PAYLOAD_GBPS;
  const bandwidthStatus: WallTransportStatus = ratio > 1 ? "watch" : "ok";
  const basis: WallTransportBasis = args.measured != null ? "measured" : "allowance";
  const limitMetres = TRANSPORT_LIMITS.fibre;
  const runMetres = args.measured ?? limitMetres;
  const distance = basis === "measured" ? distanceStatus(runMetres, limitMetres) : "ok";
  const status = worstStatus(bandwidthStatus, distance);
  const bandwidthNote = bandwidthStatus === "watch"
    ? `The fibre extender carries ${rateText(bandwidthGbps)} with ${formatRatio(ratio)} compression; confirm the extender's HDMI 2.0 support.`
    : "";
  return {
    id: args.id,
    group: args.group,
    label: args.label,
    resolution: resolutionText(args.pixels, args.refreshHz),
    bandwidth: rateText(bandwidthGbps),
    bandwidthGbps,
    cable: "HDMI-to-fibre extender",
    length: `${basis === "measured" ? `${runMetres} m measured · ${limitMetres} m fibre limit` : `≤${limitMetres} m`}`,
    runMetres,
    allowanceMetres: limitMetres,
    limitMetres,
    basis,
    status,
    note: distance === "ok" ? bandwidthNote : fibreDistanceNote(runMetres, limitMetres, distance),
    memberIds: [args.id],
  };
}

/** "Panel 1, Panel 2, Panel 3" becomes "Panels 1–3"; other labels stay listed. */
function labelRange(labels: string[]) {
  if (labels.length === 1) return labels[0];
  const numbers = labels.map((label) => Number(label.match(/(\d+)$/)?.[1] ?? Number.NaN));
  if (numbers.every(Number.isFinite)) {
    const sorted = [...numbers].sort((a, b) => a - b);
    const contiguous = sorted.every((value, index) => index === 0 || value === sorted[index - 1] + 1);
    if (contiguous) return `${labels[0].replace(/\s*\d+$/, "")}s ${sorted[0]}–${sorted[sorted.length - 1]}`;
  }
  return labels.join(", ");
}

/**
 * Merge identical limit notes so four panels produce one flag, not four.
 * A measured link is always named on its own: the flag has to identify the
 * exact run that breaches a limit, not a range of allowances.
 */
function groupedFlags(links: WallTransportLink[]) {
  const groups: { key: string; note: string; labels: string[] }[] = [];
  for (const link of links) {
    if (link.status === "ok" || !link.note) continue;
    const key = link.basis === "measured" ? `measured:${link.id}` : `${link.group}:${link.note}`;
    const existing = groups.find((group) => group.key === key);
    if (existing) existing.labels.push(link.label);
    else groups.push({ key, note: link.note, labels: [link.label] });
  }
  return groups.map((group) => `${labelRange(group.labels)} — ${group.note}`);
}

/** Keep a large array readable: eleven rows, then one grouped row. */
function foldLinks(links: WallTransportLink[]) {
  if (links.length <= MAX_TABLE_ROWS) return links;
  const head = links.slice(0, MAX_TABLE_ROWS - 1);
  const tail = links.slice(MAX_TABLE_ROWS - 1);
  const first = tail[0];
  // The grouped row reports the worst link in the tail, so a single measured
  // over-limit run is not hidden by the rows folded with it.
  const worst = tail.reduce((best, link) => (severity[link.status] > severity[best.status] ? link : best), tail[0]);
  const prefix = first.label.replace(/\s*\d+$/, "");
  return [...head, {
    ...worst,
    id: `${first.id}-grouped`,
    signalPath: undefined,
    extensionEligible: false,
    label: `${prefix} ${Number(first.label.match(/(\d+)$/)?.[1] ?? MAX_TABLE_ROWS)}–${links.length}`,
    memberIds: tail.flatMap((link) => link.memberIds),
  }];
}

/**
 * Per-link transport estimate for the wall: every source entering the head end
 * and every display leaving it, with the bandwidth, cable run, transport limit
 * and status for that link. A measured run in `measuredRuns` replaces the
 * design allowance for that link id.
 */
export function wallTransportPlan(r: WallRequirements, selected?: WallOption | null): WallTransportPlan {
  const recommended = selected === undefined ? decideVideowall(r).recommended?.option : selected;
  const explicitFeed = "feedPath" in r && Boolean(r.feedPath);
  const useEquipment = selected !== undefined || Boolean(r.networkHdBuild) || explicitFeed
    || r.sourceLocation === "distributed" || !recommended?.id.startsWith("nhd") || recommended?.id === "nhd150";
  const design = useEquipment && recommended
    ? (selected === undefined ? wallOptionWithVariant(recommended, wallQualifiedBuildId(recommended.id, r.networkHdBuild)) : recommended)
    : null;
  const option = design?.id;
  const networkHD500 = option === "nhd500" || option === "nhd500-multiview";
  const networkHD600 = option === "nhd600";
  const networkDesign = networkHD500 || option === "nhd120" || option === "nhd150" || networkHD600;
  const distributed = design ? networkDesign : r.sourceLocation === "distributed";
  const plannedSpeed = option === "nhd600" ? "10g" : networkDesign ? "1g" : undefined;
  const fibreEndpoints = design?.equipment.some(item => item.sku === "NHD-600-TRXF");
  const sourceUnit = design?.equipment.find(item => /-(TX|TRXF?)$/.test(item.sku))?.sku ?? "AVoIP encoder (confirm model)";
  const quadEncoders = design?.equipment.find(item => item.sku === "NHD-124-TX")?.quantity ?? 0;
  const receiveUnit = design?.equipment.find(item => /-(RX|TRXF?)$/.test(item.sku))?.sku ?? "AVoIP decoder (confirm model)";
  const localUnit = design?.equipment[0]?.sku ?? "Video equipment (confirm model)";
  const sourcePixels = wallSourcePixels(r);
  const sourceRefresh = SOURCE_HZ[r.sourceResolution] ?? 60;
  const displayPixels = wallDisplayPixels(r);
  const canvasPixels = wallCanvasPlan(r).canvas;
  const sourceCount = Math.max(1, r.sources);
  // Every panel of a direct, looped or grouped wall gets its own link: a grouped
  // panel is either a feed's head end or a loop hop inside one.
  const directProcessor = r.application === "led" && (option ?? r.feedPath) === "led-processor-inputs";
  const processorInputs = wallLedProcessorInputCount(r);
  const multiInput = processorInputs > 1;
  const directLcd = r.application === "lcd-loop" && (option ?? r.feedPath) === "lcd-tile-input";
  const directProjector = r.application === "projection" && (option ?? r.feedPath) === "projector-direct-input";
  const displayCount = directProcessor ? 0 : r.application === "projection"
    ? wallProjectorCount(r)
    : r.application === "lcd-direct" || r.application === "lcd-loop" || r.application === "lcd-grouped"
      ? wallPanelCount(r)
      : processorInputs;
  const measuredFor = (id: string) => measuredRun(r.measuredRuns?.[id]);

  /** A decoder or matrix output at the wall: short HDMI locally, a drop when distributed. */
  function headEnd(base: { id: string; label: string }, pixels: Pixels, refreshHz: number) {
    const measured = measuredFor(base.id);
    if (!distributed || option === "nhd500-multiview") return hdmiLink({ ...base, group: "display", pixels, refreshHz, runMetres: WALL_RUN_METRES, measured });
    const networkPixels = option === "nhd150" ? sourcePixels : pixels;
    const networkRefresh = option === "nhd150" ? sourceRefresh : refreshHz;
    const bandwidthGbps = wallLinkBandwidthGbps(networkPixels, networkRefresh);
    const speed = plannedSpeed ?? speedFor(r, bandwidthGbps, networkHD500);
    const full = { ...base, group: "display" as const, pixels: networkPixels, refreshHz: networkRefresh, measured };
    const link = speed === "fibre"
      ? fibreLink(full)
      : networkLink({ ...full, speed, networkHD500, networkHD600, optical: fibreEndpoints });
    const perDisplayWindows = wallWindowsPerDisplay(r);
    if (perDisplayWindows === 1) return link;
    return { ...link, resolution: `${resolutionText(pixels, refreshHz)} HDMI output`, bandwidth: "Verify stream rates",
      bandwidthGbps: 0, status: worstStatus(link.status, "watch"),
      note: [link.note, `Check the aggregate bitrate of the streams selected for ${perDisplayWindows} windows on this receiver.`].filter(Boolean).join(" ") };
  }

  const sourceLinks = Array.from({ length: directLcd || directProjector ? 0 : directProcessor ? processorInputs : sourceCount }, (_, index) => {
    const base = { id: quadEncoders ? `source-hdmi-${index + 1}` : `source-${index + 1}`,
      label: directProcessor ? `Source ${index + 1} to LED processor${multiInput ? ` input ${index + 1}` : ""}` : `Source ${index + 1}` };
    const measured = measuredFor(base.id);
    if (!distributed || quadEncoders) return hdmiLink({ ...base, group: "source", pixels: sourcePixels, refreshHz: sourceRefresh, runMetres: RACK_RUN_METRES, measured });
    const speed = plannedSpeed ?? speedFor(r, wallLinkBandwidthGbps(sourcePixels, sourceRefresh), networkHD500);
    return speed === "fibre"
      ? fibreLink({ ...base, group: "source", pixels: sourcePixels, refreshHz: sourceRefresh, measured })
      : networkLink({ ...base, group: "source", pixels: sourcePixels, refreshHz: sourceRefresh, speed, networkHD500, networkHD600, optical: fibreEndpoints, measured });
  });

  const encoderLinks = Array.from({ length: quadEncoders }, (_, index) => {
    const id = `quad-encoder-${index + 1}`;
    const link = networkLink({ id, label: `Quad encoder ${index + 1}`, group: "source", pixels: sourcePixels,
      refreshHz: sourceRefresh, speed: "1g", networkHD500: false, measured: measuredFor(id) });
    return { ...link, resolution: "Up to four encoded streams", bandwidth: "Check configured rates",
      bandwidthGbps: 0, status: link.networkTimingCheck ? "ok" as const : link.status,
      note: link.networkTimingCheck ? "" : link.note, networkTimingCheck: undefined };
  });

  if (option === "nhd500-multiview") {
    const decoderCount = design?.equipment.find(item => item.sku === receiveUnit)?.quantity ?? Math.min(sourceCount, 4);
    for (let index = 1; index <= decoderCount; index += 1) {
      const id = `multiview-input-${index}`;
      sourceLinks.push(networkLink({
        id, label: `Multiview input ${index}`, group: "source", pixels: sourcePixels,
        refreshHz: sourceRefresh, speed: "1g", networkHD500: true, measured: measuredFor(id),
      }));
    }
  }

  const displayLinks: WallTransportLink[] = [];
  if (r.application === "lcd-direct") {
    for (let index = 0; index < displayCount; index += 1) {
      displayLinks.push(headEnd({ id: `display-${index + 1}`, label: `Panel ${index + 1}` }, displayPixels, r.displayRefresh ?? DISPLAY_HZ));
    }
  } else if (r.application === "lcd-grouped") {
    // One head end per feed, then the rest of that feed's panels looped off it.
    // A feed carries its own slice of the canvas, so the whole group is wired
    // like a small loop rather than a composed surface.
    for (const feed of wallDisplayFeeds(r)) {
      displayLinks.push(headEnd({ id: `feed-${feed.index}`, label: feed.label }, canvasPixels, DISPLAY_HZ));
      feed.panels.slice(1).forEach((panel, position) => {
        const id = `display-${panel}`;
        const measured = measuredFor(id);
        const hop = measured ?? LOOP_HOP_METRES;
        const chainMetres = (distributed ? RACK_RUN_METRES : WALL_RUN_METRES) + hop * position;
        displayLinks.push(hdmiLink({
          id,
          group: "display",
          label: `Panel ${panel}`,
          pixels: canvasPixels,
          refreshHz: DISPLAY_HZ,
          runMetres: LOOP_HOP_METRES,
          measured,
          chainMetres,
          cable: "HDMI loop-through (panel to panel)",
        }));
      });
    }
  } else if (r.application === "lcd-loop") {
    displayLinks.push(headEnd({ id: "display-1", label: directLcd ? "Source to Panel 1" : "Panel 1" }, directLcd ? sourcePixels : canvasPixels, directLcd ? sourceRefresh : DISPLAY_HZ));
    for (let index = 2; index <= displayCount; index += 1) {
      const id = `display-${index}`;
      const measured = measuredFor(id);
      // A measured hop also moves the chain allowance that follows it.
      const hop = measured ?? LOOP_HOP_METRES;
      const chainMetres = (distributed ? RACK_RUN_METRES : WALL_RUN_METRES) + hop * (index - 1);
      displayLinks.push(hdmiLink({
        id,
        group: "display",
        label: `Panel ${index}`,
        pixels: canvasPixels,
        refreshHz: DISPLAY_HZ,
        runMetres: LOOP_HOP_METRES,
        measured,
        chainMetres,
        cable: "HDMI loop-through (panel to panel)",
      }));
    }
  } else if (r.application === "projection") {
    for (let index = 0; index < displayCount; index += 1) {
      displayLinks.push(headEnd({ id: `display-${index + 1}`, label: `Projector ${index + 1}` }, directProjector ? sourcePixels : displayPixels, directProjector ? sourceRefresh : DISPLAY_HZ));
    }
  } else if (r.application === "led" && !directProcessor) {
    for (let index = 1; index <= displayCount; index += 1) {
      displayLinks.push(headEnd({ id: `display-${index}`, label: multiInput ? `LED processor input ${index}` : "LED processor" },
        multiInput ? sourcePixels : displayPixels, multiInput ? sourceRefresh : DISPLAY_HZ));
    }
  }

  for (const link of [...sourceLinks, ...encoderLinks, ...displayLinks]) {
    const connection = r.linkConnections?.[link.id];
    const override = r.linkTransports?.[link.id];
    const isSource = link.id.startsWith("source-");
    const compositorInput = link.id.startsWith("multiview-input-");
    const isLoop = link.cable.includes("loop-through");
    const ethernet = /Cat6|Ethernet|GbE/i.test(link.cable);
    const hdmi = link.cable.includes("(passive)");
    const inputIndex = quadEncoders && isSource ? Number(link.id.split("-").at(-1)) - 1 : null;
    const destination = directProcessor ? link.label.replace(/^Source \d+ to /, "") : inputIndex !== null
      ? `${sourceUnit} ${Math.floor(inputIndex / 4) + 1} · HDMI input ${inputIndex % 4 + 1}`
      : link.group === "display" ? link.label : distributed ? sourceUnit : localUnit;
    const from = directProcessor ? `Source ${link.id.split("-").at(-1)}` : isSource ? link.label
      : isLoop ? "Previous panel"
      : directProjector || (directLcd && link.id === "display-1") ? "Source 1"
      : option === "nhd500-multiview" ? "NHD-0401-MV"
      : localUnit;
    const usbC = (isSource || directProjector || (directLcd && link.id === "display-1")) && connection?.sourceConnector === "usb-c";
    const sourceLead = usbC ? "USB-C video → USB-C-to-HDMI adapter" : "HDMI";
    const extension = hdmi && !override && connection?.extension;
    link.extensionEligible = hdmi && !override;
    if (extension) {
      const profile = HD_BASE_T_PROFILES[extension];
      const input = usbC && profile.inputUsbC ? "USB-C video" : sourceLead;
      link.signalPath = `${from} → ${input} → ${profile.transmitter} → Cat6A → ${profile.receiver} → HDMI → ${destination}`;
      if (connection.usbPeripherals) {
        link.signalPath += usbC && profile.inputUsbC
          ? ". USB: computer on the USB-C lead, peripheral on a receiver USB device port."
          : ". USB: computer → USB host lead at the transmitter, peripheral → receiver USB device port.";
      }
      link.extensionEquipment = profile.equipment;
      const timing: AvVideoTiming | undefined = link.resolution.startsWith("1920 × 1080") ? "1080p60"
        : /^(3840|4096) × 2160 /.test(link.resolution)
          ? (link.resolution.endsWith("30 Hz") ? "4k30" : "4k60-444") : undefined;
      const fit = hdBaseTCheck(extension, timing, "Cat6A");
      link.cable = `Cat6A · ${extension === "hdbaset-2" ? "HDBaseT 2.0" : "HDBaseT 3.0"}`;
      link.limitMetres = profile.limitMetres;
      link.allowanceMetres = profile.limitMetres;
      if (link.basis === "allowance") link.runMetres = profile.limitMetres;
      const distance = link.basis === "measured" ? distanceStatus(link.runMetres, profile.limitMetres) : "ok";
      link.status = worstStatus(distance, fit.incompatible ? "limit" : timing ? "ok" : "watch");
      link.length = link.basis === "measured"
        ? `${link.runMetres} m measured · ${profile.limitMetres} m channel ceiling`
        : `≤${profile.limitMetres} m channel · measure on site`;
      link.note = [distance === "limit" ? `The run exceeds the ${profile.limitMetres} m HDBaseT channel ceiling.` : "",
        fit.incompatible || !timing ? fit.detail : "",
        usbC ? "Confirm the source supports USB-C video and the selected lead or adapter supports the timing." : "",
        connection.usbPeripherals ? "Verify the computer and peripheral positions and their USB 2.0 bandwidth requirements." : "",
      ].filter(Boolean).join(" ");
      if (link.note && link.status === "ok") link.status = "watch";
      continue;
    }

    const networkLead = override || fibreEndpoints ? "10GbE fibre" : link.cable.includes("10GbE") ? "10GbE Cat6A" : "1GbE Cat6A";
    if (link.id.startsWith("quad-encoder-")) {
      link.signalPath = `${sourceUnit} ${link.id.split("-").at(-1)} → ${networkLead} → Managed AV switch`;
    } else if (ethernet) {
      link.signalPath = isSource
        ? `${from} → ${sourceLead} (short lead) → ${sourceUnit} → ${networkLead} → Managed AV switch`
        : `Managed AV switch → ${networkLead} → ${receiveUnit} → short HDMI → ${compositorInput ? "NHD-0401-MV" : destination}`;
    } else if (override || link.cable.includes("HDMI-to-fibre")) {
      link.signalPath = `${from} → ${sourceLead} → Fibre transmitter → Fibre → Fibre receiver → HDMI → ${destination}`;
    } else {
      link.signalPath = `${from} → ${sourceLead} → ${destination}`;
    }
    if (usbC) {
      link.note = [link.note, "Use a video-capable USB-C port and a USB-C-to-HDMI adapter rated for the timing. Plan USB peripheral data on its own supported path."].filter(Boolean).join(" ");
      if (link.status === "ok") link.status = "watch";
    }

    if (override?.cable !== "fibre") continue;
    delete link.networkTimingCheck;
    const segments = Number.isFinite(override.segments) ? Math.max(1, Math.min(1000, Math.round(override.segments!))) : 1;
    const networkLink = ethernet;
    link.cable = `${networkLink ? "10GbE fibre network link (matched 10GbE encoder/decoder and optical interfaces)" : "Fibre HDMI extender"}${segments > 1 ? ` · ${segments} regenerated segments` : ""}`;
    link.limitMetres = TRANSPORT_LIMITS.fibre * segments;
    link.length = `${runText(link.runMetres, link.basis)} · ${link.limitMetres} m total fibre limit${segments > 1 ? ` across ${segments} segments` : ""}`;
    const ratio = link.bandwidthGbps / FIBRE_PAYLOAD_GBPS;
    const bandwidthStatus: WallTransportStatus = networkLink || ratio > 1 ? "watch" : "ok";
    link.status = worstStatus(distanceStatus(link.runMetres, link.limitMetres), bandwidthStatus);
    const equipment = networkLink ? "Provide compatible 10GbE encoders, decoders and optical interfaces at both ends." : "Provide fibre HDMI transmitter and receiver; confirm timing support.";
    const compression = networkLink ? " Confirm the supported timing and actual stream rate on the replacement endpoints."
      : ratio > 1 ? ` Confirm support for the timing and the required bandwidth reduction (at least ${formatRatio(ratio)}).` : "";
    link.note = `${segments > 1 ? `Provide ${segments - 1} powered regeneration points; each segment must be at most ${TRANSPORT_LIMITS.fibre} m. ` : ""}${equipment}${compression}`;
  }
  const allLinks = [...sourceLinks, ...encoderLinks, ...displayLinks];
  const counts = allLinks.reduce<Record<WallTransportStatus, number>>(
    (totals, link) => ({ ...totals, [link.status]: totals[link.status] + 1 }),
    { ok: 0, watch: 0, limit: 0 },
  );
  const links = [...foldLinks(sourceLinks), ...foldLinks(encoderLinks), ...foldLinks(displayLinks)];
  const sourceLinkCount = sourceLinks.length + encoderLinks.length;
  const linkSummary = `${sourceLinkCount} source link${sourceLinkCount === 1 ? "" : "s"} and ${displayCount} display link${displayCount === 1 ? "" : "s"}`;
  const measuredCount = allLinks.filter((link) => link.basis === "measured").length;
  const cableAssumption = measuredCount === 0
    ? "Cable lengths are design allowances from these answers, not measured runs; confirm them on site."
    : measuredCount === allLinks.length
      ? "Every link uses the cable run measured on site."
      : `${measuredCount} of ${allLinks.length} links use a cable run measured on site; the rest are design allowances to confirm.`;

  return {
    links,
    allLinks,
    headline: counts.limit
      ? `${linkSummary}. ${counts.limit} exceed${counts.limit === 1 ? "s" : ""} a transport limit.`
      : counts.watch
        ? `${linkSummary}. ${counts.watch} need${counts.watch === 1 ? "s" : ""} a closer look.`
        : `${linkSummary}. Runs are within the planning limits shown.`,
    counts,
    sourceCount,
    displayCount,
    flags: groupedFlags(allLinks),
    assumptions: [
      "Raw video estimates the uncompressed 24-bit active picture. Actual Ethernet traffic depends on the endpoint mode and the streams in use."
        + (networkHD500 ? " NetworkHD 500 uses JPEG 2000 at up to 850 Mbps per encoded video stream. Check combined traffic on shared uplinks." : ""),
      ...(networkHD600 ? ["NetworkHD 600 carries video uncompressed when it fits and uses light pixel-pipeline compression when the format needs it. Check actual video, scaled multiview, audio and data traffic on shared uplinks."] : []),
      cableAssumption,
      ...(quadEncoders ? ["Each quad encoder shares one Ethernet drop across up to four inputs. Confirm the concurrent encoded stream rates for that port and every shared uplink. Existing per-source Ethernet measurements need to be rechecked against the physical quad encoder drops."] : []),
      ...(distributed ? ["Measure each copper Ethernet channel separately, including patch cords, with a 100 m ceiling per channel. Survey shared switch uplinks separately. Short HDMI endpoint leads are separate from the measured network channels."] : []),
      ...(!design ? ["The signal path is provisional until an equipment design is selected."] : []),
      "Passive HDMI copper is treated as reliable to 5 m at 4K60 and 15 m at 1080p.",
    ],
    measuredCount,
  };
}

/**
 * What the one-tap cable change is called for this link.
 *
 * The design can only cost the fixes it models, and every one of them is fibre:
 * an HDMI-to-fibre extender over a passive run, a 10GbE optical link where the
 * cable was already Ethernet, and extra regenerated segments past one fibre
 * span. The builder's table and the proposal's gate name the action with this
 * one function, so the button a rep presses says what the design will become.
 */
export function wallTransportFixLabel(link: Pick<WallTransportLink, "runMetres" | "cable">): string {
  if (link.runMetres > TRANSPORT_LIMITS.fibre) return "Split into regenerated fibre segments";
  return /Ethernet|GbE/i.test(link.cable) ? "Use 10GbE fibre link" : "Use fibre extender";
}

/** Persist a cable change without altering the surveyed end-to-end distance. */
export function applyWallTransportFix(requirements: WallRequirements, linkId: string, plan = wallTransportPlan(requirements)): WallRequirements {
  const link = plan.allLinks.find((item) => item.id === linkId);
  if (!link || link.status !== "limit" || link.extensionEquipment?.length) return requirements;
  return { ...requirements, linkTransports: { ...requirements.linkTransports, [linkId]: { cable: "fibre", segments: Math.max(1, Math.ceil(link.runMetres / TRANSPORT_LIMITS.fibre)) } } };
}
