import type { HdBaseTGeneration } from "./avCableLimits";
import { AVOIP_CONTROLLER_REVIEW_THRESHOLD, AVOIP_CONTROLLER_SCALE_CHECK, AVOIP_NETWORK_CHECK } from "./avoipSizing";
import { cleanDetailText, type WallLinkDetail } from "./wallLinkDetail";
import type { WallSurveyReview } from "./wallSurveyReview";
import { FIXED_WINDOW_LIMIT, FLOATING_WINDOW_LIMIT, MAX_LED_PROCESSOR_INPUTS, restoredWallFeedPath, wallAllowsRepeatedSources, wallFeedAllowsDesign, wallFeedLayoutConflict, wallFeedLayoutKey, wallFeedNetworkFits, wallLedProcessorInputCount, wallNhd150PresetLimit, wallWindowsPerDisplay, type WallFeedPathKey } from "./wallFeedCapabilities";
export { FIXED_WINDOW_LIMIT, FLOATING_WINDOW_LIMIT } from "./wallFeedCapabilities";
import { wallWindowPlan, type WallWindowPosition } from "./wallWindowPlan";
import { wallSourceSamplePlan, type WallSourceSample, type WallSourceSampleSet } from "./wallSourceSamples";

export type WallApplication = "lcd-direct" | "lcd-grouped" | "lcd-loop" | "led" | "projection";
export type WallTechnology = "lcd" | "led" | "projection";
export type WallLayout = "single" | "split" | "quad" | "eight" | "nine" | "custom" | "independent";
/** How a custom layout is built: a recalled fixed layout, or free floating windows. */
export type WallCustomMode = "fixed" | "floating";

/**
 * What a surveyor writes beside a link on site, beside its measured run: the
 * housing at the display, the termination there and the point the run enters.
 * Mounting is recorded once per display in `displayMounts`, because a mount
 * belongs to the screen rather than each cable that reaches it.
 *
 * `enclosure` is the display housing — the enclosure the screen sits in — and
 * keeps that stored key because saved walls and installation scope lines are
 * filed under it. `entry` is a cell of its own: where the run enters the room
 * or the position (a wall plate, a floor box, a ceiling void). One cell used to
 * ask both questions, so a surveyor wrote one answer into it and an installer
 * had to guess the other. `entry` is last so a sheet printed before it existed
 * still imports its install cells at the same positions.
 */
export {
  WALL_LINK_DETAIL_FIELDS,
  type WallLinkDetail,
  type WallLinkDetailField,
} from "./wallLinkDetail";
export type WallLinkConnection = {
  sourceConnector?: "usb-c";
  extension?: HdBaseTGeneration;
  usbPeripherals?: true;
};

export type WallRequirements = {
  networkHdBuild?: "lite" | "full" | "copper" | "fibre" | "dante" | "unknown";
  feedPath?: WallFeedPathKey;
  surveyDraftOverride?: boolean;
  roomHeightMm?: number;
  panelMassOverride?: { kg: number; model: string; source: string };
  linkConnections?: Record<string, WallLinkConnection>;
  linkTransports?: Record<string, { cable: "fibre"; segments?: number }>;
  mappingHistory?: { appliedAt: string; kind: string; before: Pick<WallRequirements, "ledCanvasWidth" | "ledCanvasHeight" | "sourceCustom" | "sourceWidth" | "sourceHeight">; undoneAt?: string }[];
  application: WallApplication;
  columns: number;
  rows: number;
  /**
   * How many feeds reach a grouped LCD wall's displays. Each feed drives one
   * display or a looped group of them, so the grouping follows the array rather
   * than being typed panel by panel. Unset falls back to one feed per row.
   */
  displayFeeds?: number;
  /** Connected HDMI feeds into one LED processor. */
  ledProcessorInputs?: number;
  /** Require presets for routing to individual NetworkHD decoders or display groups. */
  networkHdDisplayGroups?: true;
  sources: number;
  windows: number;
  windowSources?: Record<string, number>;
  windowPositions?: Record<string, WallWindowPosition>;
  windowLayers?: Record<string, number>;
  sourceSampleSet?: WallSourceSampleSet;
  sourceSamples?: Record<number, WallSourceSample>;
  pictureGoal?: "single" | "multiple" | "independent";
  windowsPerDisplay?: number;
  displayRefresh?: 30 | 60;
  layout: WallLayout;
  customMode: WallCustomMode;
  sourceLocation: "local" | "distributed";
  sourceResolution: "1080p" | "4k30" | "4k60";
  /** Native panel or projector resolution preset. */
  displayResolution: "1080p" | "4k";
  /** Custom panel projector pixels; used instead of the preset when set. */
  displayCustom: boolean;
  displayWidth: number;
  displayHeight: number;
  /** Custom source pixels; used instead of the preset when set. */
  sourceCustom: boolean;
  sourceWidth: number;
  sourceHeight: number;
  /** Pixel canvas fed to the LED processor. */
  ledCanvasWidth: number;
  ledCanvasHeight: number;
  /**
   * Diagonal of one panel (or of the projector screen) in inches. The elevation
   * quotes physical millimetres from it; older saved walls fall back to 55 in.
   */
  panelDiagonalInches?: number;
  /** LED pixel pitch in millimetres. An LED wall's physical size follows it. */
  pixelPitchMm?: number;
  /**
   * Height of the wall's bottom edge above the finished floor, in millimetres.
   * The elevation draws the wall lifted by it and dimensions the gap, because
   * the mounting height, not the wall size, is what has to suit the room.
   * Unset falls back to the planning default of 900 mm; 0 is a floor-standing
   * wall and draws no gap.
   */
  mountingHeightMm?: number;
  /**
   * How many projectors carry the screen. A blended screen is one surface with
   * several images, so both drawings divide it and every projector gets its own
   * transport run; the count is bounded because those runs size from it.
   */
  projectors?: number;
  /**
   * The overlap the surveyor measured where two images meet, in millimetres.
   * Unset means nobody has measured it: the drawing shows a seam and never
   * invents a blend region of its own.
   */
  blendOverlapMm?: number;
  /**
   * Where the boundaries between the images fall, as fractions of the screen
   * width (`[0.42]` for a pair whose first image is the wider one). Unset
   * divides the screen equally, which is what a symmetric pair looks like.
   * A wide and a narrow image meet somewhere other than the middle, so the
   * rep moves the seam rather than the drawing guessing.
   */
  projectorSplits?: number[];
  /**
   * How the rep chose to map the source onto a canvas that is a different
   * shape: `fit` keeps every pixel and leaves bars, `fill` covers the canvas
   * and crops. Unset lets the plan recommend one from the window count.
   */
  mapping?: "fit" | "fill";
  network: "any" | "none" | "1g" | "10g";
  /** Whether the selected AV network speed is already available or needs new switches. */
  networkProvision?: "existing" | "new";
  /** A selected multiview feed path requires a multi-window layout in the next step. */
  multiviewSelected?: boolean;
  orientation: "landscape" | "portrait";
  /**
   * Measured cable run in metres, keyed by transport link id (`source-2`,
   * `display-5`, or `display-12-grouped` for a folded row). A measured run
   * replaces the design allowance for that link; unmeasured links keep it.
   */
  measuredRuns?: Record<string, number>;
  /**
   * Enclosure, mount and termination recorded for a link, keyed by the same
   * transport link ids. A field the surveyor left blank is absent, so a saved
   * design only carries what was actually written on the sheet.
   */
  linkDetails?: Record<string, WallLinkDetail>;
  /** Mount recorded once per display, then shown beside each link that feeds it. */
  displayMounts?: Record<string, string>;
  /**
   * The last worksheet photo review the rep acted on: every row the reader
   * offered, with the run it read and whether the rep took it or cleared it.
   * The design keeps the decision, not only its result, so an applied run can
   * be explained after the sheet has gone back into the folder.
   */
  surveyReview?: WallSurveyReview;
};
export type WallEquipment = { sku: string; quantity: number; role: string };
export type WallOption = {
  sourceEndpointCount?: number;
  switchAllowance?: { endpointPorts: number; speed: "1GbE" | "10GbE"; scope: string };
  id: string; title: string; summary: string; equipment: WallEquipment[];
  path: string[]; checks: string[]; blockers: string[]; sources: { label: string; url: string }[];
};
export const WALL_RESEARCH_DATE = "2026-10-13";

/**
 * The fixed local matrices these designs size. The 16-slot custom chassis is
 * configured card by card, so it is not a fixed design here.
 */
const FIXED_LOCAL_MATRICES = [
  { sku: "MX-0404-SCL", inputs: 4, outputs: 4 },
  { sku: "MX-0812-SCL", inputs: 8, outputs: 12 },
] as const;
export const LARGEST_FIXED_MATRIX_INPUTS = Math.max(...FIXED_LOCAL_MATRICES.map((matrix) => matrix.inputs));
export const LARGEST_FIXED_MATRIX_OUTPUTS = Math.max(...FIXED_LOCAL_MATRICES.map((matrix) => matrix.outputs));
export const wallApplications: { value: WallApplication; title: string; description: string }[] = [
  { value: "lcd-direct", title: "LCD · feed per display", description: "A matrix output or AVoIP receiver drives each panel." },
  { value: "lcd-grouped", title: "LCD · fed in groups", description: "One head-end feed per display or looped group of displays; each group tiles its own slice." },
  { value: "lcd-loop", title: "LCD · looped / tiled", description: "One canvas feeds the wall; the displays perform tiling." },
  { value: "led", title: "LED · processor input", description: "Compose an HDMI feed for a NovaStar-type processor." },
  { value: "projection", title: "Large single projection", description: "Switch full-screen, split-screen and multiview layouts." },
];

/** The display technology, separated from the signal architecture used to feed it. */
export const wallTechnologies: { value: WallTechnology; title: string; description: string }[] = [
  { value: "lcd", title: "LCD video wall", description: "A wall made from flat-panel displays." },
  { value: "led", title: "LED video wall", description: "A seamless LED canvas driven by an LED processor." },
  { value: "projection", title: "Projection wall", description: "One large image, or a blended image from several projectors." },
];

export function wallTechnologyForApplication(application: WallApplication): WallTechnology {
  if (application.startsWith("lcd")) return "lcd";
  return application === "led" ? "led" : "projection";
}
/**
 * Requirements from a saved wall summary. Proposals receive either the stored
 * wrapper (`{ summary: { requirements } }`) or the summary itself, so both
 * shapes resolve here. Anything without a recognised application returns null
 * and the proposal omits the wall drawing.
 */
export function wallRequirementsFromSummary(value: unknown): WallRequirements | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const summary = record.summary && typeof record.summary === "object"
    ? (record.summary as Record<string, unknown>)
    : record;
  const requirements = summary.requirements;
  if (!requirements || typeof requirements !== "object") return null;
  const application = (requirements as Record<string, unknown>).application;
  return application === "lcd-direct" || application === "lcd-grouped" || application === "lcd-loop" || application === "led" || application === "projection"
    ? normalizeWallDesignMetadata(requirements as unknown as WallRequirements)
    : null;
}

/**
 * Planning mounting height: eye level near the centre of a seated viewer, the
 * height most commercial walls are specified at. The rep's measured figure wins
 * over it, and a wall standing on the floor is recorded as 0.
 */
export const DEFAULT_MOUNTING_HEIGHT_MM = 900;
/** Bounds this wall builder's input size. NetworkHD capacity is qualified separately. */
export const MAX_WALL_SOURCES = 1000;
/** A wall has to be reachable and serviceable, so the field is bounded. */
export const MAX_MOUNTING_HEIGHT_MM = 2000;
/** A screen is carried by a few projectors; every one is its own transport run. */
export const MAX_WALL_PROJECTORS = 4;
/**
 * A blend band wider than this is a placement problem rather than an overlap, so
 * the field is bounded instead of letting a mistyped survey swallow the screen.
 */
export const MAX_BLEND_OVERLAP_MM = 1000;
/**
 * No image can be squeezed below this share of the screen: a seam the rep drags
 * has to stop before one image disappears behind its neighbour.
 */
export const MIN_PROJECTOR_IMAGE_SHARE = 0.1;

/**
 * The images a screen carries. Only a projection wall is divided between
 * projectors: every other wall is one surface per output, so a stored count on a
 * wall that has since changed application is not carried along.
 */
export function wallProjectorCount(r: WallRequirements): number {
  if (r.application !== "projection") return 1;
  const value = Math.round(Number(r.projectors) || 1);
  return Math.max(1, Math.min(MAX_WALL_PROJECTORS, value));
}

/**
 * The boundaries between the images, as fractions of the screen width. One per
 * interior boundary: a pair is a single value, a four-projector screen three.
 *
 * A stored boundary is honoured where it still leaves every image at least
 * `MIN_PROJECTOR_IMAGE_SHARE` of the screen; otherwise the equal split stands,
 * because a rotted draft or a hand-edited link must not collapse an image.
 * Unset boundaries fall back to the equal split, so a symmetric screen keeps
 * the midpoints it had before anyone moved a seam.
 */
export function wallProjectorSplits(r: WallRequirements): number[] {
  const count = wallProjectorCount(r);
  if (count < 2) return [];
  const stored = Array.isArray(r.projectorSplits) ? r.projectorSplits : [];
  const splits: number[] = [];
  for (let index = 1; index < count; index += 1) {
    const raw = Number(stored[index - 1]);
    const lower = (splits[index - 2] ?? 0) + MIN_PROJECTOR_IMAGE_SHARE;
    const upper = 1 - (count - index) * MIN_PROJECTOR_IMAGE_SHARE;
    // Four decimals keep a dragged seam a stable number: the wall, the link's
    // token and a saved card all compare these fractions for equality.
    const place = (value: number) => Number(Math.min(upper, Math.max(lower, value)).toFixed(4));
    splits.push(place(Number.isFinite(raw) && raw > 0 && raw < 1 ? raw : index / count));
  }
  return splits;
}

/**
 * The surveyed blend overlap in millimetres; 0 means it has not been measured.
 * A wall that is not divided between projectors has no blend to record.
 */
export function wallBlendOverlapMm(r: WallRequirements): number {
  if (wallProjectorCount(r) < 2) return 0;
  const value = Number(r.blendOverlapMm);
  return Number.isFinite(value) && value > 0 ? Math.min(MAX_BLEND_OVERLAP_MM, Math.round(value)) : 0;
}

export const defaultWallRequirements: WallRequirements = {
  application: "lcd-direct", columns: 2, rows: 2, sources: 4, windows: 1,
  layout: "single", customMode: "fixed", sourceLocation: "local", sourceResolution: "4k60",
  displayResolution: "4k", displayCustom: false, displayWidth: 3840, displayHeight: 2160,
  sourceCustom: false, sourceWidth: 3840, sourceHeight: 2160,
  ledCanvasWidth: 3820, ledCanvasHeight: 2160, panelDiagonalInches: 55, pixelPitchMm: 2.5,
  mountingHeightMm: DEFAULT_MOUNTING_HEIGHT_MM,
  network: "any", orientation: "landscape",
};
const product = (sku: string, quantity: number, role: string): WallEquipment => ({ sku, quantity, role });
const source = (label: string, slug: string) => ({ label, url: `https://www.wyrestorm.com/${slug}` });
const RESOLUTION_PIXELS = {
  "1080p": { width: 1920, height: 1080 },
  "4k": { width: 3840, height: 2160 },
} as const;

function clampCount(value: number, fallback = 1) {
  const number = Number(value);
  return Math.max(1, Math.round(Number.isFinite(number) && number ? number : fallback));
}

/** Native width/height of one display, honouring a custom panel size. */
function nativeDisplayPixels(r: WallRequirements): { width: number; height: number } {
  if (r.displayCustom) {
    return { width: clampCount(r.displayWidth, 3840), height: clampCount(r.displayHeight, 2160) };
  }
  return { ...(RESOLUTION_PIXELS[r.displayResolution] ?? RESOLUTION_PIXELS[defaultWallRequirements.displayResolution]) };
}

/** Pixels of the whole wall canvas actually presented to the displays. */
export function wallCanvasPixels(r: WallRequirements): { width: number; height: number } {
  if (r.application === "led") {
    return { width: clampCount(r.ledCanvasWidth), height: clampCount(r.ledCanvasHeight) };
  }
  const native = nativeDisplayPixels(r);
  // A blended screen is as wide as its images together: each projector throws
  // its own slice, so two 4K projectors carry a 7680 × 2160 canvas.
  if (r.application === "projection") {
    return { width: clampCount(native.width) * wallProjectorCount(r), height: clampCount(native.height) };
  }
  const panel = r.orientation === "portrait"
    ? { width: native.height, height: native.width }
    : { ...native };
  return { width: clampCount(r.columns) * panel.width, height: clampCount(r.rows) * panel.height };
}

/** Pixels of a single panel (or the projector / LED canvas). */
export function wallDisplayPixels(r: WallRequirements): { width: number; height: number } {
  if (r.application === "led") return wallCanvasPixels(r);
  const native = nativeDisplayPixels(r);
  if (r.application === "projection") return { ...native };
  return r.orientation === "portrait" ? { width: native.height, height: native.width } : { ...native };
}

/**
 * A grouped LCD wall is wired as a set of feeds, each driving one display or a
 * looped group of them. The groups start from whole rows — a loop follows the
 * physical rows — so every feed stays rectangular and its slice of the canvas is
 * a real crop rather than a ragged list of panels. The count is a design answer,
 * not a survey figure: it rides in the brief, a saved starting point and a link.
 */
export type WallDisplayFeed = {
  /** 1-based feed number. The transport quotes one head-end link per feed. */
  index: number;
  /** "Feed 2 · panels 4–6": the label every surface prints. */
  label: string;
  /** 1-based panel numbers this feed drives, in reading order. */
  panels: number[];
  /**
   * Pixels this feed's own slice carries. One feed has to fit one head-end
   * output, so the canvas is sized on the largest feed rather than on the array.
   */
  pixels: { width: number; height: number };
};

/** The panels the array holds, whichever application is drawn. */
export function wallSupportsNetworkHdDisplayGroups(r: WallRequirements): boolean {
  return r.application === "lcd-direct" && wallPanelCount(r) > 1
    && (r.network === "1g" || r.network === "10g")
    && wallWindowsPerDisplay(r) === 1 && (!r.feedPath || r.feedPath === "avoip-per-panel")
    && r.sourceLocation === "distributed";
}

export function wallUsesNetworkHdDisplayGroups(r: WallRequirements): boolean {
  return r.networkHdDisplayGroups === true && r.layout === "independent"
    && wallSupportsNetworkHdDisplayGroups(r);
}

export function wallPanelCount(r: WallRequirements): number {
  return clampCount(r.columns) * clampCount(r.rows);
}

/**
 * The feeds a grouped wall is wired on. Unset asks for one feed per row, and a
 * stored count is bounded by the panels the wall actually has, so a rotted draft
 * or a hand-edited link cannot quote feeds for displays that are not there.
 */
export function wallDisplayFeedCount(r: WallRequirements): number {
  const panels = wallPanelCount(r);
  const asked = Number(r.displayFeeds);
  const count = Number.isFinite(asked) && asked >= 1 ? Math.round(asked) : clampCount(r.rows);
  return Math.max(1, Math.min(panels, count));
}

/** A panel set in words: "panels 1–3", or "panel 4" for a single display. */
export function wallPanelRangeText(panels: readonly number[]): string {
  const sorted = [...panels].filter((panel) => Number.isFinite(panel)).sort((a, b) => a - b);
  if (!sorted.length) return "no panels";
  const runs: { start: number; end: number }[] = [];
  for (const panel of sorted) {
    const last = runs[runs.length - 1];
    if (last && panel === last.end + 1) last.end = panel;
    else runs.push({ start: panel, end: panel });
  }
  const text = runs.map((run) => (run.start === run.end ? `${run.start}` : `${run.start}–${run.end}`)).join(", ");
  return `${sorted.length === 1 ? "panel" : "panels"} ${text}`;
}

/** Split a row's columns into `parts` contiguous groups, as even as the count allows. */
function splitRow(columns: number, parts: number): { start: number; size: number }[] {
  const groups: { start: number; size: number }[] = [];
  let start = 0;
  for (let index = 0; index < parts; index += 1) {
    const size = Math.ceil((columns - start) / (parts - index));
    groups.push({ start, size });
    start += size;
  }
  return groups;
}

/**
 * The feeds, in reading order. Fewer feeds than rows merges neighbouring rows;
 * more feeds than rows splits a row down its columns, so a nine-panel wall asked
 * for four feeds gives three feeds of three panels and one split row of two and
 * one — always rectangles, never a diagonal set of displays.
 */
export function wallDisplayFeeds(r: WallRequirements): WallDisplayFeed[] {
  const columns = clampCount(r.columns);
  const rows = clampCount(r.rows);
  const count = wallDisplayFeedCount(r);
  const groups: number[][] = [];
  if (count < rows) {
    let row = 0;
    for (let index = 0; index < count; index += 1) {
      const rowsHere = Math.ceil((rows - row) / (count - index));
      const panels: number[] = [];
      for (let offset = 0; offset < rowsHere; offset += 1) {
        for (let column = 0; column < columns; column += 1) panels.push((row + offset) * columns + column + 1);
      }
      groups.push(panels);
      row += rowsHere;
    }
  } else {
    const base = Math.floor(count / rows);
    const extra = count % rows;
    for (let row = 0; row < rows; row += 1) {
      const parts = Math.min(columns, base + (row < extra ? 1 : 0));
      for (const group of splitRow(columns, parts)) {
        groups.push(Array.from({ length: group.size }, (_, offset) => row * columns + group.start + offset + 1));
      }
    }
  }
  // One panel's own pixels times the rectangle the feed covers: the groups are
  // built from whole rows and column runs, so the feed's slice is a real crop.
  const face = wallDisplayPixels(r);
  return groups.map((panels, index) => {
    const feedRows = new Set(panels.map((panel) => Math.floor((panel - 1) / columns))).size;
    const feedColumns = Math.max(1, Math.round(panels.length / Math.max(1, feedRows)));
    return {
      index: index + 1,
      label: `Feed ${index + 1} · ${wallPanelRangeText(panels)}`,
      panels,
      pixels: { width: face.width * feedColumns, height: face.height * feedRows },
    };
  });
}

/** One line under the feed count, saying what the wiring means in the room. */
export function wallFeedSummaryText(r: WallRequirements): string {
  const panels = wallPanelCount(r);
  const count = wallDisplayFeedCount(r);
  if (count === 1) return "1 feed to the displays: it carries the whole canvas";
  if (count >= panels) return `${count} feeds to the displays: each display gets its own feed`;
  return `${count} feeds to the displays: each driving a group of displays`;
}

export function wallSourcePixels(r: WallRequirements): { width: number; height: number } {
  if (r.sourceCustom) {
    return { width: clampCount(r.sourceWidth, 3840), height: clampCount(r.sourceHeight, 2160) };
  }
  const native = RESOLUTION_PIXELS[r.sourceResolution === "1080p" ? "1080p" : "4k"];
  return { ...native };
}

const SOURCE_RATE_LABELS = { "1080p": "1080p60", "4k30": "4K30", "4k60": "4K60" } as const;
/** Custom sizes keep the selected source timing, so the label names only the size. */
const sourceLabel = (r: WallRequirements) => (r.sourceCustom ? "Custom" : SOURCE_RATE_LABELS[r.sourceResolution]);
const pixels = (size: { width: number; height: number }) => `${size.width} × ${size.height}`;
const scaleLabel = (value: number) => (Math.abs(value - 1) < 0.01 ? "1:1" : `${Number(value.toFixed(2))}×`);

/**
 * How the source resolution maps onto the wall: one source across the whole
 * canvas, or one source per screen. This is the calculation a rep needs before
 * promising "4K on the wall".
 */
export function wallResolutionSummary(r: WallRequirements): {
  canvas: { width: number; height: number };
  display: { width: number; height: number };
  source: { width: number; height: number };
  scale: number;
  native: boolean;
  label: string;
} {
  const canvas = wallCanvasPixels(r);
  const display = wallDisplayPixels(r);
  const source = wallSourcePixels(r);
  const target = r.layout === "independent" ? display : canvas;
  const scaleX = target.width / source.width;
  const scaleY = target.height / source.height;
  const scale = Math.min(scaleX, scaleY);
  const perDisplayWindows = wallWindowsPerDisplay(r);
  const processorInputs = wallLedProcessorInputCount(r);
  const native = processorInputs <= 1 && perDisplayWindows === 1 && target.width === source.width && target.height === source.height;
  const targetLabel = r.layout === "independent"
    ? "each screen"
    : r.application === "projection"
      ? "the projector"
      : r.application === "led"
        ? "the LED canvas"
        : "the wall canvas";
  // A custom pixel size still carries the selected source timing, and that
  // timing is what the design blockers evaluate.
  const sourceText = r.sourceCustom
    ? `${pixels(source)} source (${SOURCE_RATE_LABELS[r.sourceResolution]} timing)`
    : `${pixels(source)} source`;
  const uniform = Math.abs(scaleX - scaleY) < 0.01;
  const mapping = processorInputs > 1
    ? `The LED processor maps ${processorInputs} HDMI feeds onto a ${pixels(canvas)} canvas. Verify each input timing and scaling mode.`
    : perDisplayWindows > 1
    ? `Each LCD receives ${pixels(display)}${r.displayRefresh ? ` at ${r.displayRefresh} Hz` : ""}. Its ${perDisplayWindows} windows each scale to their assigned area.`
    : native
    ? `${sourceText} maps 1:1 to ${targetLabel}.`
    : uniform
      ? `${sourceText} into ${pixels(target)} at ${targetLabel} is a ${scaleLabel(scaleX)} ${scaleX < 1 ? "downscale" : "upscale"}.`
      : `${sourceText} into ${pixels(target)} at ${targetLabel}: ${scaleLabel(scaleX)} horizontally and ${scaleLabel(scaleY)} vertically — the source shape does not match, so content must be authored to the canvas.`;
  return { canvas, display, source, scale, native, label: `${sourceLabel(r)} ${mapping}` };
}

/**
 * The resolution budget a rep quotes: what the wall totals, what each display
 * receives, and how the source maps onto it. Per-panel feeds are not one
 * canvas, so the total is described as the sum of the panel feeds.
 */
export function wallResolutionBudget(r: WallRequirements): {
  canvas: { width: number; height: number };
  display: { width: number; height: number };
  source: { width: number; height: number };
  headline: string;
  mapping: string;
  text: string;
} {
  const summary = wallResolutionSummary(r);
  const perPanel = r.application === "lcd-direct" && r.layout === "independent";
  const headline = r.application === "led"
    ? `LED canvas ${pixels(summary.display)} · source ${pixels(summary.source)}`
    : r.application === "projection"
      ? `Projector ${pixels(summary.display)} · source ${pixels(summary.source)}`
      : perPanel
        ? `Wall total ${pixels(summary.canvas)} · ${clampCount(r.columns) * clampCount(r.rows)} separate panel feeds · each panel ${pixels(summary.display)} · source ${pixels(summary.source)}`
        : `Wall canvas ${pixels(summary.canvas)} · each panel ${pixels(summary.display)} · source ${pixels(summary.source)}`;
  return {
    canvas: summary.canvas,
    display: summary.display,
    source: summary.source,
    headline,
    mapping: summary.label,
    text: `${headline}. ${summary.label}`,
  };
}

export type WallCanvasPlan = {
  /** Canvas pixels to program into the processor, receiving card or projector. */
  canvas: { width: number; height: number };
  /** Exact array total before any scale-down. */
  native: { width: number; height: number };
  /** Pixels each panel receives on the recommended canvas. */
  perPanel: { width: number; height: number } | null;
  source: { width: number; height: number };
  /** True when the array total exceeded a single 4K canvas. */
  scaled: boolean;
  recommended: "per-panel" | "processor" | "match" | "fit" | "fill";
  /** Whole source visible, with bars on the short side. */
  fit: { visible: { width: number; height: number }; bars: { horizontal: number; vertical: number } };
  /** Canvas filled edge to edge, with pixels lost on the long side. */
  fill: { visible: { width: number; height: number }; crop: { horizontal: number; vertical: number } };
  headline: string;
  rationale: string;
  text: string;
};

/** The largest canvas a single 4K output can carry; wider arrays are scaled
 * down while preserving their shape. */
const SINGLE_CANVAS = { width: 3840, height: 2160 };

function aspectRatio(size: { width: number; height: number }) {
  return size.width / size.height;
}

/** Signal canvases are programmed in even pixels. */
const evenPixels = (value: number) => Math.max(2, Math.round(value / 2) * 2);

function sameShape(a: { width: number; height: number }, b: { width: number; height: number }) {
  return Math.abs(aspectRatio(a) - aspectRatio(b)) <= 0.01 * Math.max(aspectRatio(a), aspectRatio(b));
}

/**
 * The canvas a rep should program, and how 16:9 content maps onto a wall that
 * is not 16:9. Arrays wider than a single 4K frame are scaled down to a
 * 3840-wide canvas that keeps their shape; the fit/fill numbers are calculated
 * against that recommended canvas so they match what the processor receives.
 */
export function wallCanvasPlan(r: WallRequirements): WallCanvasPlan {
  const source = wallSourcePixels(r);
  const independent = r.application === "lcd-direct" && r.layout === "independent";
  const perDisplayWindows = wallWindowsPerDisplay(r);
  const processorInputs = wallLedProcessorInputCount(r);
  // A grouped wall programs one canvas per feed, so the plan is sized on the
  // largest feed: that slice is what one head-end output has to carry, and the
  // array total is a number no single output ever sees.
  const feeds = r.application === "lcd-grouped" ? wallDisplayFeeds(r) : [];
  const largestFeed = feeds.reduce<WallDisplayFeed | null>(
    (best, feed) => (!best || feed.pixels.width * feed.pixels.height > best.pixels.width * best.pixels.height ? feed : best),
    null,
  );
  const native = largestFeed ? { ...largestFeed.pixels } : wallCanvasPixels(r);
  const scaleDown = r.application !== "led" && r.application !== "projection" && !independent
    && (native.width > SINGLE_CANVAS.width || native.height > SINGLE_CANVAS.height);
  const factor = scaleDown
    ? Math.min(SINGLE_CANVAS.width / native.width, SINGLE_CANVAS.height / native.height)
    : 1;
  const columns = Math.max(1, Math.round(Number(r.columns) || 1));
  const rows = Math.max(1, Math.round(Number(r.rows) || 1));
  // The feed's own rectangle, so a scaled program divides across the panels that
  // slice carries rather than across the whole array.
  const feedRows = largestFeed ? new Set(largestFeed.panels.map((panel) => Math.floor((panel - 1) / columns))).size : 0;
  const feedColumns = largestFeed ? Math.max(1, Math.round(largestFeed.panels.length / Math.max(1, feedRows))) : 0;
  const perFeedColumns = largestFeed ? feedColumns : columns;
  const perFeedRows = largestFeed ? Math.max(1, feedRows) : rows;
  // Each independent output carries one display raster, including when it composes several windows.
  const canvas = independent
    ? wallDisplayPixels(r)
    : scaleDown
      ? { width: evenPixels(native.width * factor), height: evenPixels(native.height * factor) }
      : { ...native };
  const perPanel = r.application === "led"
    ? null
    : independent
      ? { ...canvas }
      : r.application === "projection"
        ? null
        : scaleDown
          ? { width: evenPixels(canvas.width / perFeedColumns), height: evenPixels(canvas.height / perFeedRows) }
          : wallDisplayPixels(r);

  const fitScale = Math.min(canvas.width / source.width, canvas.height / source.height);
  const fitVisible = { width: Math.round(source.width * fitScale), height: Math.round(source.height * fitScale) };
  const fit = {
    visible: fitVisible,
    bars: {
      horizontal: Math.round((canvas.width - fitVisible.width) / 2),
      vertical: Math.round((canvas.height - fitVisible.height) / 2),
    },
  };
  const fillScale = Math.max(canvas.width / source.width, canvas.height / source.height);
  const fillRendered = { width: Math.round(source.width * fillScale), height: Math.round(source.height * fillScale) };
  const fill = {
    visible: { ...canvas },
    crop: {
      horizontal: Math.round((fillRendered.width - canvas.width) / 2),
      vertical: Math.round((fillRendered.height - canvas.height) / 2),
    },
  };

  // The rep can choose the mapping after seeing both costs; without a choice
  // the window count still picks the safer default.
  const chosen = r.mapping === "fit" || r.mapping === "fill" ? r.mapping : null;
  const recommended: WallCanvasPlan["recommended"] = processorInputs > 1 ? "processor" : independent
    ? "per-panel"
    : sameShape(canvas, source)
      ? "match"
      : chosen ?? (r.windows > 1 ? "fit" : "fill");

  const barsText = fit.bars.horizontal > 0
    ? `${fit.bars.horizontal} px bars left and right`
    : `${fit.bars.vertical} px bars top and bottom`;
  const cropText = fill.crop.vertical > 0
    ? `${fill.crop.vertical} px cropped top and bottom`
    : `${fill.crop.horizontal} px cropped left and right`;
  const panelText = perPanel ? `each panel ${pixels(perPanel)}` : null;
  const headline = recommended === "processor" ? `LED canvas ${pixels(canvas)} · ${processorInputs} HDMI feeds` : recommended === "per-panel"
    ? `Per-panel feeds ${pixels(canvas)} · ${columns * rows} screens`
    : [
      `${largestFeed ? "Programmed feed canvas" : "Recommended canvas"} ${pixels(canvas)}`,
      scaleDown ? `native array ${pixels(native)}` : null,
      panelText,
    ].filter(Boolean).join(" · ");
  const rationale = recommended === "processor"
    ? "Set scaling and input mapping at the LED processor. Confirm the timing and aspect ratio of each connected HDMI feed."
    : recommended === "per-panel"
    ? perDisplayWindows > 1
      ? `Each ${pixels(perPanel!)} LCD feed composes ${perDisplayWindows} windows. Verify fit, crop and legibility in each window.`
      : `Every panel takes its own source, so each one runs at ${pixels(perPanel!)} with no canvas fit or crop.`
    : recommended === "match"
      ? `The canvas and source share the same shape, so a uniform ${scaleLabel(canvas.width / source.width)} scale fills it with no bars or crop.`
      : recommended === "fit"
        ? `Fit the source to keep every pixel visible; it leaves ${barsText}.`
        : fill.crop.vertical > 0
          ? `Fill the canvas edge to edge, cropping ${fill.crop.vertical} px top and bottom.`
          : `Fill the canvas edge to edge, cropping ${fill.crop.horizontal} px left and right.`;
  const text = recommended === "processor" ? `${headline}. ${rationale}` : recommended === "per-panel"
    ? perDisplayWindows > 1
      ? `Run ${columns * rows} separate ${pixels(perPanel!)} panel feeds with ${perDisplayWindows} windows on each LCD.`
      : `Run ${columns * rows} separate panel feeds at ${pixels(perPanel!)} each; no canvas fit or crop.`
    : recommended === "match"
      ? `Program ${pixels(canvas)}${largestFeed ? " per feed" : ""}${scaleDown ? ` (native ${largestFeed ? "feed" : "array"} ${pixels(native)}, ${panelText})` : ""}; the source shape matches, so no bars or crop.`
      : recommended === "fit"
        ? `Program ${pixels(canvas)}${largestFeed ? " per feed" : ""}${scaleDown ? ` (native ${largestFeed ? "feed" : "array"} ${pixels(native)}, ${panelText})` : ""}; fit the source and accept ${barsText}.`
        : `Program ${pixels(canvas)}${largestFeed ? " per feed" : ""}${scaleDown ? ` (native ${largestFeed ? "feed" : "array"} ${pixels(native)}, ${panelText})` : ""}; fill from the source and accept ${cropText}.`;

  return { canvas, native, perPanel, source, scaled: scaleDown, recommended, fit, fill, headline, rationale, text };
}

/**
 * The shape of the whole wall canvas, derived from the panel count and
 * orientation. A square array of 16:9 panels is 16:9; a 4 × 2 array is 32:9.
 * Compare the full canvas with common 16:9 and 16:10 source shapes.
 */
export function wallCanvasAspect(r: WallRequirements): { ratio: number; label: string; standard: boolean } {
  const reduce = (a: number, b: number): number => (!Number.isFinite(a) || !Number.isFinite(b) ? 1 : b === 0 ? a : reduce(b, a % b));
  const { width, height } = wallCanvasPixels(r);
  const divisor = reduce(width, height);
  const ratio = width / height;
  return { ratio, label: `${width / divisor}:${height / divisor}`,
    standard: [16 / 9, 16 / 10].some(standard => Math.abs(ratio - standard) < 0.03) };
}

/** The general stretch warning for a shared LCD canvas. */
export function wallAspectWarning(r: WallRequirements): string | null {
  // A feed per panel keeps every panel at its own native 16:9 shape.
  if (!r.application.startsWith("lcd") || r.layout === "independent") return null;
  const aspect = wallCanvasAspect(r);
  if (aspect.standard) return null;
  const shape = `This ${r.columns} × ${r.rows} array is a ${aspect.label} canvas. Standard 16:9 or 16:10 content needs fitting or cropping.`;
  if (r.windows > 1) {
    return `${shape} Size each multiview window to its source aspect ratio and check the result across the wall.`;
  }
  return `${shape} Do not stretch a 16:9 source across it: fit it with bars or fill it by cropping — the canvas plan below shows the pixels for each choice.`;
}

/** A single decoder output has to map its complete picture to the wall. */
export function wallSingleDecoderAspectChecks(r: WallRequirements, floatingMultiview: boolean): string[] {
  if (wallLedProcessorInputCount(r) > 1) return [];
  const lcd = r.application === "lcd-loop";
  if ((!lcd && r.application !== "led") || r.layout === "independent") return [];
  const { standard, label } = wallCanvasAspect(r);
  if (standard) return [];
  const { width, height } = wallCanvasPixels(r);
  return [
    `The full wall is ${label} (${width} × ${height} pixels). Standard 16:9 or 16:10 video will leave empty space, be cropped or look stretched across it.`,
    "For a picture that fills the wall, use content made for the full wall size.",
    floatingMultiview
      ? "For standard video on the NHD-150-RX, use custom floating windows and size each window to match its source."
      : "",
    lcd ? "For standard video, you can also use one decoder per screen. Compatible presets let you switch screens individually or in groups." : "",
    lcd && r.columns === 4 && r.rows === 2
      ? "A 4 × 2 array can run as eight individual displays, two 2 × 2 groups, or a central 2 × 2 with two screens on each side. Each side can show separate content or form a 1 × 2 signage column."
      : "",
  ].filter(Boolean);
}

export function validateWallRequirements(r: WallRequirements, { allowUnresolvedLayout = false } = {}): string[] {
  const errors: string[] = [];
  const arrayCounts = r.application === "led" ? [] : [["Columns", r.columns, 16], ["Rows", r.rows, 16]] as const;
  // Independent designs can store one window per panel in older and current briefs.
  const maxWindows = r.layout === "independent" ? 16 * 16 : FIXED_WINDOW_LIMIT;
  for (const [label, value, max] of [...arrayCounts, ["Sources", r.sources, MAX_WALL_SOURCES], ["Visible windows", r.windows, maxWindows]] as const) {
    if (!Number.isInteger(value) || value < 1 || value > max) errors.push(`${label} must be a whole number from 1 to ${max}.`);
  }
  if (r.pictureGoal !== undefined && !["single", "multiple", "independent"].includes(r.pictureGoal)) errors.push("Choose a valid picture layout goal.");
  if (r.application === "led" && r.ledProcessorInputs !== undefined) {
    if (!Number.isInteger(r.ledProcessorInputs) || r.ledProcessorInputs < 1 || r.ledProcessorInputs > MAX_LED_PROCESSOR_INPUTS) {
      errors.push("Choose one to four HDMI feeds into the LED processor.");
    } else if (!allowUnresolvedLayout && r.ledProcessorInputs > r.sources) {
      errors.push("Add enough sources for the selected LED processor feeds, or reduce the feed count.");
    }
  }
  if (r.windowsPerDisplay !== undefined && (!Number.isInteger(r.windowsPerDisplay) || r.windowsPerDisplay < 1 || r.windowsPerDisplay > FIXED_WINDOW_LIMIT)) {
    errors.push(`Windows per display must be a whole number from 1 to ${FIXED_WINDOW_LIMIT}.`);
  }
  if (r.displayRefresh !== undefined && r.displayRefresh !== 30 && r.displayRefresh !== 60) errors.push("Choose a display feed refresh rate of 30 or 60 Hz.");
  if (!allowUnresolvedLayout && (r.pictureGoal === "multiple" || wallWindowsPerDisplay(r) > 1) && r.sources < 2) errors.push("Multiview needs at least two captured sources.");
  if (!allowUnresolvedLayout && ((r.pictureGoal === "single" && r.layout !== "single") ||
    (r.pictureGoal === "independent" && r.layout !== "independent"))) errors.push("Choose a layout that fits the picture goal.");
  if (!allowUnresolvedLayout && r.layout !== "independent" && r.windows > r.sources &&
    !wallAllowsRepeatedSources(r, wallFeedLayoutKey(r.layout, r.customMode))) {
    errors.push("Visible windows cannot exceed the available source count.");
  }
  if (r.layout === "custom" && r.customMode === "floating" && r.windows > FLOATING_WINDOW_LIMIT) errors.push(`A floating drag-and-drop layout supports up to ${FLOATING_WINDOW_LIMIT} windows.`);
  for (const [label, value] of [["LED canvas width", r.ledCanvasWidth], ["LED canvas height", r.ledCanvasHeight]] as const) {
    if (!Number.isInteger(value) || value < 1 || value > 16384) errors.push(`${label} must be a whole number from 1 to 16384.`);
  }
  if (!["1080p", "4k"].includes(r.displayResolution)) errors.push("Display resolution must be 1080p or 4K.");
  for (const [label, value] of [["Panel width", r.displayWidth], ["Panel height", r.displayHeight], ["Source width", r.sourceWidth], ["Source height", r.sourceHeight]] as const) {
    if (!Number.isInteger(value) || value < 1 || value > 16384) errors.push(`${label} must be a whole number from 1 to 16384.`);
  }
  // Physical sizes are quoted on the drawing, so a nonsense value has to block.
  if (r.panelDiagonalInches !== undefined && (!Number.isFinite(r.panelDiagonalInches) || r.panelDiagonalInches < 10 || r.panelDiagonalInches > 200)) {
    errors.push("Panel diagonal must be from 10 to 200 inches.");
  }
  if (r.pixelPitchMm !== undefined && (!Number.isFinite(r.pixelPitchMm) || r.pixelPitchMm < 0.5 || r.pixelPitchMm > 20)) {
    errors.push("LED pixel pitch must be from 0.5 to 20 mm.");
  }
  // The elevation dimensions the gap, so an impossible height cannot be drawn.
  if (r.mountingHeightMm !== undefined && (!Number.isFinite(r.mountingHeightMm) || r.mountingHeightMm < 0 || r.mountingHeightMm > MAX_MOUNTING_HEIGHT_MM)) {
    errors.push(`Mounting height must be from 0 to ${MAX_MOUNTING_HEIGHT_MM} mm above the floor.`);
  }
  if (r.mapping !== undefined && r.mapping !== "fit" && r.mapping !== "fill") {
    errors.push("The source mapping must be fit or fill.");
  }
  const expected = { single: 1, split: 2, quad: 4, eight: 8, nine: 9 }[r.layout as "single" | "split" | "quad" | "eight" | "nine"];
  if (expected && r.windows !== expected) errors.push(`This layout needs ${expected} visible windows.`);
  if (r.layout === "independent" && r.application !== "lcd-direct") errors.push("Independent screen sources need a separate feed to each LCD display.");
  // A grouped wall cannot ask for more feeds than it has displays.
  if (r.application === "lcd-grouped" && r.displayFeeds !== undefined
    && (!Number.isInteger(r.displayFeeds) || r.displayFeeds < 1 || r.displayFeeds > wallPanelCount(r))) {
    errors.push(`Feeds to the displays must be a whole number from 1 to ${wallPanelCount(r)}.`);
  }
  return errors;
}

export function wallLedAspectChecks(r: WallRequirements): string[] {
  if (r.application !== "led" || wallCanvasAspect(r).standard) return [];
  if (wallLedProcessorInputCount(r) > 1) return ["Confirm scaling and aspect ratio for each processor input and window, then verify the result on the LED canvas."];
  const nativeContent = r.sourceCustom && r.sourceWidth === r.ledCanvasWidth && r.sourceHeight === r.ledCanvasHeight;
  if (nativeContent) {
    const pixels = r.ledCanvasWidth + " × " + r.ledCanvasHeight;
    return ["The content matches the " + pixels + " LED canvas. Confirm that the source, the processor and any devices between them accept the exact timing and map it 1:1."];
  }
  if (r.windows > 1) return ["Fit each window to its source aspect ratio. Confirm the compositor layout and the processor mapping on the LED canvas."];
  return ["For this non-standard canvas, use content authored to the wall pixels or fit or crop standard content. On 1GbE, verify the exact custom timing, refresh and chroma on both 500-series v2 endpoints and the LED processor."];
}

export function assessVideowallOptions(r: WallRequirements): WallOption[] {
  const invalid = validateWallRequirements(r);
  const panels = r.columns * r.rows;
  const direct = r.application === "lcd-direct";
  const perDisplayWindows = wallWindowsPerDisplay(r);
  const perDisplayMultiview = perDisplayWindows > 1;
  const processorInputs = wallLedProcessorInputCount(r);
  const processorComposes = processorInputs > 1;
  const decoderFeeds = direct ? panels : r.application === "lcd-grouped" ? wallDisplayFeedCount(r) : processorInputs || 1;
  const composed = !direct;
  const multiview = r.windows > 1 && r.layout !== "independent";
  const repeatsSources = multiview && r.windows > r.sources &&
    wallAllowsRepeatedSources(r, wallFeedLayoutKey(r.layout, r.customMode));
  const custom = r.layout === "custom";
  const sourceCustom = r.sourceCustom;
  // A screen carried by several projectors is one surface with an image each, so
  // a design that ends in a single picture cannot give a pair their own halves.
  // It is blocked rather than advertised as a wall it cannot split.
  const projectors = wallProjectorCount(r);
  const divided = r.application === "projection" ? projectors : 1;
  const sliceBlockers = divided > 1
    ? [`${divided} projectors each need their own slice; this design ends in one picture.`]
    : [];
  const destination = r.application === "lcd-grouped" ? `${wallDisplayFeedCount(r)} feeds → ${panels} LCD panels, each loop tiling its own slice`
    : r.application === "lcd-loop" ? "One HDMI canvas → validated display loop / distribution → panel tile mode"
    : r.application === "led" ? "LED processor → receiving cards / LED cabinets"
    : r.application === "projection" ? (divided > 1
      ? `${divided} HDMI outputs → ${divided} projectors, one canvas slice each`
      : "HDMI → one projector") : `${panels} separate HDMI feeds → ${panels} LCD panels`;
  const aspectWarning = wallAspectWarning(r);
  const resolution = wallResolutionSummary(r);
  const requires4k60Lcd = direct && r.layout === "independent" && r.displayRefresh === 60 &&
    (resolution.display.width > 1920 || resolution.display.height > 1080);
  const canvasPlan = wallCanvasPlan(r);
  const common = [
    ...wallLedAspectChecks(r),
    "Confirm sink EDID, resolution, refresh rate, HDCP, cable distances and audio routing.",
    ...(r.pictureGoal === "independent" && !r.displayRefresh ? ["Confirm the required HDMI output timing for each LCD before ordering."] : []),
    ...(r.pictureGoal === "independent" && r.displayCustom ? ["Verify the custom LCD output raster and refresh on the selected device and display EDID."] : []),
    ...(perDisplayMultiview ? [`Confirm ${perDisplayWindows} windows per LCD (${perDisplayWindows * panels} window positions) and map the ${r.sources} captured sources to the layouts. Verify simultaneous stream rates per receiver port and across any inter-switch uplinks.`] : []),
    ...(wallUsesNetworkHdDisplayGroups(r) ? ["Configure NetworkHD controller presets for individual displays and the required display groups. Verify group membership, source switching and any tiled crops at commissioning. Verify bezel compensation where the selected decoder supports it."] : []),
    ...(resolution.native ? [] : [`Resolution check: ${resolution.label}`]),
    ...(canvasPlan.recommended === "match" && !canvasPlan.scaled ? [] : [`Canvas plan: ${canvasPlan.text}`]),
    ...(r.application === "lcd-loop" ? ["Validate the display model's tile mode, loop interface, maximum chain length and bezel setup. One feed cannot independently switch panel sources."] : []),
    ...(r.application === "led" ? ["Confirm the exact LED processor input timing and pixel canvas. The processor retains LED mapping, receiving-card configuration and calibration; a 4K60 source is not proof of 4K60 processor input support."] : []),
    ...(processorComposes ? [`Confirm ${processorInputs} usable HDMI inputs on the selected LED processor. Verify switching and the required simultaneous windows on that model.`] : []),
    ...(r.application === "led" ? ["Confirm the processor's accepted HDMI timing and EDID separately from its cabinet pixel map. Validate the exact decoder mode, refresh and chroma for custom inputs."] : []),
    ...(r.application === "projection" ? ["Match projector native resolution, aspect ratio and text legibility. Lens geometry, warping and edge blending are outside this single-projector design."] : []),
  ];
  function option(id: string, title: string, summary: string, equipment: WallEquipment[], path: string[], checks: string[], blockers: string[], sources: WallOption["sources"]): WallOption {
    const decoderAspectChecks = !processorComposes && ["nhd120", "nhd150", "nhd500", "nhd600"].includes(id)
      ? wallSingleDecoderAspectChecks(r, id === "nhd150")
      : [];
    const canvasChecks = decoderAspectChecks.length ? decoderAspectChecks : aspectWarning ? [aspectWarning] : [];
    const feedBlockers = [
      ...(!wallFeedAllowsDesign(r, id) ? ["Uses a different feed from the one selected in Connection."] : []),
      ...(processorComposes && !["led-processor-inputs", "mx-0404-scl", "mx-0812-scl", "nhd120", "nhd500", "nhd600"].includes(id)
        ? ["This equipment path ends in one HDMI feed. Choose a route with a separate output for each LED processor input."] : []),
      ...(processorComposes && (r.windows > processorInputs || r.layout === "custom" && r.customMode === "floating")
        ? ["Choose a processor layout within the connected HDMI input count."] : []),
      ...(perDisplayMultiview && id !== "nhd150" && id !== "nhd600" ? ["This design cannot compose a separate multiview picture for each LCD."] : []),
      ...(r.pictureGoal === "multiple" && !multiview ? ["Choose a multiview layout in Connection."] : []),
      ...(requires4k60Lcd && id === "nhd120"
        ? ["NHD-120-RX does not provide the required 4K60 display output."] : []),
      ...(repeatsSources && id !== "nhd600" ? ["This layout needs NetworkHD 600 source reuse across windows."] : []),
      ...(wallFeedLayoutConflict(r) ? ["The saved layout is incompatible with the selected feed or source count. Review Layout."] : []),
      ...(r.feedPath && !wallFeedNetworkFits(r.feedPath, r.network) ? ["The selected feed conflicts with the network answer. Review Connection."] : []),
    ];
    const endpointPorts = equipment.filter(item => /-(TX|RX|TRXF?)$/.test(item.sku)).reduce((sum, item) => sum + item.quantity, 0);
    const switchAllowance = id.startsWith("nhd") && r.networkProvision === "new" ? {
      endpointPorts,
      speed: id === "nhd600" ? "10GbE" as const : "1GbE" as const,
      scope: "Supply managed AV switching. A dedicated single switch is suitable when it can serve all endpoints and carry their traffic. Allow separately for controller, management and any uplink ports. Confirm switch model, port media, power and multicast capacity before ordering.",
    } : undefined;
    const networkChecks = id.startsWith("nhd") ? [
      AVOIP_NETWORK_CHECK,
      ...(endpointPorts >= AVOIP_CONTROLLER_REVIEW_THRESHOLD ? [AVOIP_CONTROLLER_SCALE_CHECK] : []),
      ...(switchAllowance ? [`Switch allowance: at least ${endpointPorts} ${switchAllowance.speed} AV endpoint ports. ${switchAllowance.scope}`] : []),
    ] : [];
    const output = r.application === "led" && id !== "led-processor-inputs"
      ? `${processorComposes ? `${processorInputs} HDMI feeds` : "HDMI"} → ${destination}`
      : destination;
    return { id, title, summary, equipment, ...(switchAllowance ? { switchAllowance } : {}), path: [...path, output], checks: [...checks, ...canvasChecks, ...networkChecks, ...common], blockers: [...invalid, ...feedBlockers, ...blockers], sources };
  }
  const directProjector = option("projector-direct-input", "Direct HDMI to projector", "One local source feeds one projector.", [], ["Local HDMI source"],
      ["Verify that the projector accepts the source timing and that the HDMI link meets the installed distance."],
      [...sliceBlockers, ...(r.sources !== 1 || r.layout !== "single" || r.sourceLocation !== "local"
        || r.application !== "projection" || (r.network !== "none" && r.network !== "any")
        ? ["Direct HDMI requires one local source, one projector and a full-screen picture."] : [])], []);
  if (r.feedPath === "projector-direct-input" && r.application === "projection") return [directProjector];
  if (r.feedPath === "lcd-tile-input" && r.application === "lcd-loop") {
    return [option(
      "lcd-tile-input", "Direct HDMI to the LCD wall",
      "One HDMI source connects to the first panel. The LCD panels use their internal tile mode to share the picture.",
      [], ["Local HDMI source"],
      ["Confirm that every panel supports tile mode and that the panel chain accepts the source timing."],
      [...(r.sources !== 1 || r.layout !== "single" ? ["Direct HDMI requires a single source and one full-wall picture."] : []),
        ...(r.sourceLocation !== "local" || (r.network !== "none" && r.network !== "any") ? ["Direct HDMI requires a local source without AV-over-IP."] : [])],
      [],
    )];
  }
  if (r.feedPath === "led-processor-inputs" && r.application === "led") {
    const inputCount = r.sources + " local HDMI " + (r.sources === 1 ? "feed" : "feeds");
    return [option(
      "led-processor-inputs", "Direct HDMI to LED processor",
      multiview ? "The LED processor scales and composes the windows from its own HDMI inputs."
        : r.sources > 1 ? "The LED processor selects one full-screen source from its HDMI inputs."
        : "The source feeds one HDMI input on the LED processor.",
      [], [inputCount],
      ["Confirm the exact processor model, usable HDMI inputs, accepted timings and scaling modes.",
        ...(multiview ? ["Confirm that the processor can display the requested windows simultaneously and scale each window, including picture-in-picture if required."]
          : r.sources > 1 ? ["Confirm the processor can switch between all connected sources at the required timing."] : [])],
      [...(r.sources > MAX_LED_PROCESSOR_INPUTS || r.sources !== processorInputs ? ["Direct HDMI needs one processor input per source. Use upstream switching to serve more sources."] : []),
        ...(r.sourceLocation !== "local" || (r.network !== "none" && r.network !== "any") ? ["Direct HDMI requires local sources without AV-over-IP."] : [])],
      [],
    )];
  }
  function networkBlock(speed: "1g" | "10g") {
    if (r.network === "none") return ["The network answer excludes AV-over-IP."];
    return r.network !== "any" && r.network !== speed
      ? [`This option requires a dedicated ${speed === "1g" ? "1GbE" : "10GbE"} AV network; change the network requirement to consider it.`] : [];
  }
  const matrix = (sku: string, inputs: number, outputs: number): WallOption => option(
    sku.toLowerCase(), sku, processorComposes ? `Route sources to ${processorInputs} HDMI outputs and compose the wall at the LED processor.` : `Local ${inputs}-input / ${outputs}-output scaling matrix with video-wall processing.`,
    [product(sku, 1, r.feedPath === "scl-multiview" ? "Preset multiview on a shared HDMI output" : "Local switching, scaling and wall processing")],
    ["Local HDMI sources", sku + (r.feedPath === "scl-multiview" ? " · use one of mirrored outputs 1–4" : "")],
    [sku === "MX-0812-SCL" ? "Multiview uses up to four sources and is mirrored on outputs 1–4. Rotation is specified on outputs 9–12; validate operating mode and output allocation."
      : "Verify the selected video-wall and multiview modes, output allocation and supported array geometry in the current manual.",
    "Matrix scaling, independent output routing and composing multiple sources into one output are distinct functions."],
    [...(r.sources > inputs ? [`${r.sources} sources exceed ${inputs} physical inputs.`] : []),
      ...(decoderFeeds > outputs ? [`${decoderFeeds} display feeds exceed ${outputs} physical outputs.`] : []),
      ...(r.sourceLocation === "distributed" ? ["Remote source transport is not included in this local HDMI option."] : []),
      ...(r.windows > 4 && multiview ? ["This option is limited to four simultaneous sources."] : []),
      ...(custom && !processorComposes ? ["Free-placement window requirements need model-specific validation; use a native multiview option below."] : []),
      ...(divided > 1 && multiview ? [`${divided} projectors each need their own slice; this local matrix splits one selected picture across its outputs, not a composed multi-window layout.`] : []),
      ...(divided > 1 && divided > outputs ? [`${divided} projectors exceed ${outputs} physical outputs.`] : []),
      ...(direct && multiview ? ["Simultaneous multiview composition and per-panel cropping need a confirmed mode/cascade design. Consider a looped wall or a dedicated composition stage."] : []),
      ...(direct && r.orientation === "portrait" ? ["Confirm rotation support on every used output before selecting this portrait-wall option."] : [])],
    [source(sku, `product/${sku.toLowerCase()}/`)],
  );
  const tx500 = product("NHD-500-E-TX", r.sources, "One JPEG 2000 encoder per source");
  const control = product("NHD-CTL-PRO-V2", 1, "System controller");
  const dedicated = (outputs: 4 | 6) => {
    const sku = outputs === 4 ? "SW-0204-VW" : "SW-0206-VW";
    return option(sku.toLowerCase(), sku, "Dedicated local wall processor for one selected source across the array.",
      [product(sku, 1, "Two alternative HDMI inputs; one cropped output per panel")], ["Selected local HDMI source", sku],
      ["Two selectable inputs do not mean two simultaneous windows or independent sources per panel. Bezel setup and supported array/rotation modes must be confirmed."],
      [...(!direct ? ["This option is for direct LCD panel feeds, not a single composed processor/projector input."] : []),
        ...(panels > outputs ? [`${panels} panels exceed this unit's ${outputs} outputs; cascades require a separate design.`] : []),
        ...(r.sources > 2 ? ["More than two sources need upstream switching."] : []),
        ...(r.layout !== "single" ? ["This option spreads one selected source; it does not provide the requested composition or independent routing."] : []),
        ...(r.sourceLocation !== "local" ? ["Remote-source transport must be designed separately."] : []),
        ...(outputs === 4 && !((r.columns === 2 && r.rows === 2) || (r.columns === 4 && r.rows === 1)) ? ["The verified SW-0204-VW arrays are 2 × 2 or 4 columns × 1 row."] : []),
        ...(r.orientation === "portrait" ? ["Validate this processor's rotation mode with the requested portrait array."] : [])],
      [source(sku, `global/product/${sku.toLowerCase()}/`)]);
  };
  return [
    ...(!r.feedPath && directProjector.blockers.length === 0 ? [directProjector] : []),
    ...FIXED_LOCAL_MATRICES.map(({ sku, inputs, outputs }) => matrix(sku, inputs, outputs)),
    option("nhd500",
      r.application === "led" ? "NetworkHD 500 / 500-E · LED processor feeds" : "NetworkHD 500 · receiver per display",
      r.application === "led" ? "Each NetworkHD decoder sends one HDMI feed to the LED processor over 1GbE." : "A 1GbE distribution design for independent panels or a combined wall image.",
      [tx500, product("NHD-500-E-RX", decoderFeeds, r.application === "led" ? "One JPEG 2000 decoder per LED processor input" : "One JPEG 2000 decoder per display feed"), control],
      ["Source → 500-series encoder", "Managed 1GbE AV network", `${decoderFeeds} × 500-series receivers`],
      ["Published wall capacity is 16 × 16 with bezel adjustment and rotation. Provide a managed AV switch, PoE budget and multicast/uplink design.", "The standard 500-series receiver does not natively compose a multiview canvas.", "NetworkHD 500 endpoints are API-controllable through a supported controller; confirm the customer's API transport and commands."],
      [...networkBlock("1g"), ...(!processorComposes && (multiview || custom) ? ["Add an external multiview stage; a standard NHD-500 receiver alone cannot compose these windows."] : []), ...sliceBlockers],
      [source("NetworkHD 500-E", "global/product/nhd-500-e/"), source("NetworkHD 500 v2", "global/product/nhd-500-tx-rx-v2/")]),
    option("nhd120", r.application === "led" ? "NetworkHD 100 · LED processor feeds" : "NetworkHD 100 · decoder per display",
      r.application === "led" ? "Each receiver sends one HDMI feed to the LED processor." : "A 1GbE decoder path for source timing up to 4K30, with one receiver for each LCD panel.",
      [product("NHD-120-TX", r.sources, "One NetworkHD 100 encoder per source"), product("NHD-120-RX", decoderFeeds,
        r.application === "led" ? "One API-controllable decoder per LED processor input" : "One API-controllable decoder per display feed"), control],
      ["NetworkHD 100 encoders at the sources", "Managed 1GbE AV network", `${decoderFeeds} × NHD-120-RX decoders`],
      ["NetworkHD 100 supports source timing up to 4K30. Published NHD-120-RX bezel and rotation guidance conflicts. Confirm the exact model, firmware and wall mode with WyreStorm. Verify display-side compensation when needed.", "NetworkHD endpoints are API-controllable through a supported controller; confirm the customer's API transport and commands."],
      [...networkBlock("1g"), ...(r.sourceResolution === "4k60" ? ["NHD-120-RX is a 4K30 decoder; it does not meet a 4K60 source requirement."] : []),
        ...(sourceCustom ? ["This decoder path is for standard supported timings; confirm a custom canvas with the selected model before specifying it."] : []),
        ...(!processorComposes && (multiview || custom) ? ["A standard NHD-120-RX decodes one source; use a supported multiview compositor for simultaneous windows."] : []), ...sliceBlockers],
      [source("NHD-120-RX", "global/product/nhd-120-rx/"), source("NHD-120-TX", "global/product/nhd-120-tx/")]),
    option("nhd150", "NHD-150-RX · low-bandwidth multiview", perDisplayMultiview ? `${perDisplayWindows} windows on each of ${panels} independently fed LCDs.` : "A composed output for a tiled LCD loop, LED processor or projector using compatible 120-series sources.",
      [product(r.sourceLocation === "local" ? "NHD-124-TX" : "NHD-120-TX", r.sourceLocation === "local" ? Math.ceil(r.sources / 4) : r.sources, r.sourceLocation === "local" ? "Four local source inputs per encoder" : "One encoder per remote source"), product("NHD-150-RX", perDisplayMultiview ? panels : 1, "Multiview receiver / compositor per display feed"), control],
      ["120-series compatible encoders", "Managed 1GbE AV network", perDisplayMultiview ? `${panels} × NHD-150-RX · one composed HDMI output each` : "NHD-150-RX · one composed HDMI output"],
      ["Use up to six custom floating windows, or up to nine preset windows at 1080p (eight higher-resolution streams); the product description specifies 4K30 input streams. Verify the exact output timing and firmware layout support.", "The NetworkHD 100 controller API can control the multiview receiver; confirm the customer's required commands and integration path.", "Budget for codec latency: published 1080p modes are approximately 80–250 ms; 4K modes approximately 150–300 ms. Test live-camera use.",
        ...(custom && r.customMode === "floating" ? [`Floating windows are moved and sized by drag and drop with ${FLOATING_WINDOW_LIMIT} windows as the working maximum; confirm the saved layout recalls as expected.`] : [])],
      [...networkBlock("1g"), ...(!perDisplayMultiview && (!composed || decoderFeeds > 1) ? ["This one-output design requires one shared feed and display-owned tiling."] : []),
      ...sliceBlockers,
      ...(custom && r.customMode === "fixed" ? ["The 150-series canvas places windows as floating drag-and-drop windows; a recalled fixed layout at X/Y pixel positions is a 600-series design."] : []),
      ...(r.sourceResolution === "4k60" ? ["The selected 120-series encoder path does not support 4K60 sources at their requested rate."] : []),
      ...(perDisplayMultiview && (resolution.display.width > 3840 || resolution.display.height > 2160) ? ["NHD-150-RX does not provide the requested per-display resolution beyond 3840 × 2160."] : []),
      ...((perDisplayMultiview ? perDisplayWindows : r.windows) > (perDisplayMultiview && r.customMode === "floating" ? FLOATING_WINDOW_LIMIT : wallNhd150PresetLimit(r)) ? ["Visible windows exceed the NHD-150-RX limit for this source resolution and layout mode."] : []),
      ...(perDisplayMultiview && perDisplayWindows > r.sources ? ["NHD-150-RX needs a distinct source for each requested window on a display."] : [])],
      [source("NHD-150-RX", "global/product/nhd-150-rx/"), source("NHD-124-TX", "global/product/nhd-124-tx/")]),
    { ...option("nhd600",
      processorComposes ? "NetworkHD 600 · LED processor feeds" : r.application === "led" && r.layout === "single" ? "NetworkHD 600 · single picture" : "NetworkHD 600 · SDVoE multiview",
      processorComposes ? "Each 10GbE receiver sends one routed HDMI feed to the LED processor." : r.application === "led" && r.layout === "single" ? "A 10GbE design with one HDMI feed to the LED processor." : perDisplayMultiview
        ? `${perDisplayWindows} windows on each of ${panels} independently fed LCDs.` : `A 10GbE option for source routing and up to ${FIXED_WINDOW_LIMIT} windows per decoder HDMI output.`,
      [product("NHD-600-TRX", r.sources + decoderFeeds, `${r.sources} source units + ${decoderFeeds} dedicated receiver units`), control],
      ["600-series source units", "Managed 10GbE AV network", `${decoderFeeds} dedicated receive units`],
      [processorComposes ? "Confirm the output timing of each receive unit at the processor's HDMI input."
        : `Validate stream scaling, window geometry and processing latency against the exact firmware when using up to ${FIXED_WINDOW_LIMIT} windows per decoder.`,
        ...(repeatsSources ? [`Confirm the source assignments and preset recall for ${r.windows} windows using ${r.sources} distinct sources.`] : []),
        ...(direct ? [`${panels} independent LCD feeds provide theoretical capacity for ${panels * FIXED_WINDOW_LIMIT} window positions at up to ${FIXED_WINDOW_LIMIT} per decoder. Size encoders from the distinct source count. Confirm any per-panel multiview presets and source assignments.`] : []),
        ...(processorComposes ? ["Route a source to each receiver and verify the processor input assignment and source switching with the controller."] : []),
        "Use dedicated TX and RX roles for this estimate; do not rely on simultaneous encoding while decoding multiview. Confirm supported wall dimensions, synchronisation and rotation for a per-panel build.", "The NetworkHD 600 API can control the transceivers; confirm the customer's API integration and required commands.",
        ...(!processorComposes && custom && r.customMode === "fixed" ? ["Window placement is recalled from a fixed layout using X/Y pixel coordinates; confirm the saved-layout workflow on the exact 600-series unit."] : [])],
      [...networkBlock("10g"), ...(!processorComposes && decoderFeeds > 1 && (multiview || custom) ? ["A synchronised multiview canvas spanning multiple decoder feeds needs a validated composition/distribution design."] : []),
      ...sliceBlockers,
      ...(perDisplayMultiview && (resolution.display.width > 4096 || resolution.display.height > 2160) ? ["This NetworkHD 600 build does not provide the requested per-display resolution beyond 4096 × 2160."] : []),
      ...((custom || perDisplayMultiview) && r.customMode === "floating" ? ["NetworkHD 600 uses configured window positions in recalled layouts. Choose NHD-150-RX for live floating windows."] : [])],
      [source("NHD-600-TRX", "product/nhd-600-trx/")]), sourceEndpointCount: r.sources },
    option("hdmi-multiview", "NHD-0401-MV · local HDMI layouts", "Four local HDMI inputs and one composed output; a simple option for switchable presentation layouts.",
      [product("NHD-0401-MV", 1, "Four-input HDMI multiview switcher")], ["Up to four local HDMI sources", "NHD-0401-MV"],
      ["Six API-controllable preset layouts; validate the chosen split / picture-in-picture preset. This is an HDMI device, not an AVoIP decoder."],
      [...(!composed || decoderFeeds > 1 ? ["One HDMI output cannot directly drive multiple display feeds; use display tiling or a separate wall-distribution stage."] : []),
      ...sliceBlockers,
      ...(r.sources > 4 ? ["More than four local sources require upstream switching."] : []),
      ...(r.windows > 4 ? ["At most four simultaneous windows."] : []),
      ...(r.sourceLocation === "distributed" ? ["Remote sources require receivers or other HDMI transport."] : []),
      ...(custom ? ["Uses preset layouts; arbitrary window placement is not established."] : [])],
      [source("NHD-0401-MV", "product/nhd-0401-mv/")]),
    option("nhd500-multiview", "NetworkHD 500 + HDMI multiview", "Add a four-window composition stage to a 500-series source network.",
      [tx500, product("NHD-500-E-RX", Math.min(r.sources, 4), "One decoder for each multiview HDMI input"), product("NHD-0401-MV", 1, "Composes decoded HDMI sources"), control],
      ["500-series encoders", "Managed 1GbE AV network", "Up to four 500-series decoders → NHD-0401-MV"],
      ["The multiviewer's Ethernet connection is for control. Its four HDMI inputs need decoded video; do not connect it as a native IP stream receiver."],
      [...networkBlock("1g"), ...(!composed || decoderFeeds > 1 ? ["This option ends in one canvas. Multiple display feeds require a separate distribution design."] : []),
      ...sliceBlockers,
      ...(r.windows > 4 || custom ? ["This composition stage supports up to four sources in preset layouts."] : [])],
      [source("NetworkHD 500-E", "global/product/nhd-500-e/"), source("NetworkHD 500 v2", "global/product/nhd-500-tx-rx-v2/"), source("NHD-0401-MV", "product/nhd-0401-mv/")]),
    dedicated(4),
    dedicated(6),
  ];
}

/** Optional design evidence from older or damaged storage must not break exports. */
export function normalizeWallDesignMetadata(requirements: WallRequirements): WallRequirements {
  const mass = requirements.panelMassOverride;
  const panelMassOverride = mass && Number.isFinite(mass.kg) && mass.kg > 0 && typeof mass.model === "string" && mass.model.trim() && typeof mass.source === "string" && mass.source.trim()
    ? { kg: mass.kg, model: mass.model.trim(), source: mass.source.trim() } : undefined;
  const mappingHistory = Array.isArray(requirements.mappingHistory) ? requirements.mappingHistory.filter((entry) => entry && typeof entry.appliedAt === "string" && Number.isFinite(Date.parse(entry.appliedAt)) && typeof entry.kind === "string" && entry.before && [entry.before.ledCanvasWidth, entry.before.ledCanvasHeight, entry.before.sourceWidth, entry.before.sourceHeight].every((value) => Number.isFinite(value) && value > 0) && typeof entry.before.sourceCustom === "boolean").map((entry) => ({ ...entry, undoneAt: typeof entry.undoneAt === "string" && Number.isFinite(Date.parse(entry.undoneAt)) ? entry.undoneAt : undefined })) : undefined;
  const linkConnections = Object.fromEntries(Object.entries(requirements.linkConnections ?? {}).flatMap(([id, value]) => {
    if (!value || typeof value !== "object") return [];
    const sourceConnector = id.startsWith("source-") && value.sourceConnector === "usb-c" ? value.sourceConnector : undefined;
    const extension = value.extension === "hdbaset-2" || value.extension === "hdbaset-3" ? value.extension : undefined;
    const usbPeripherals: true | undefined = extension && value.usbPeripherals === true ? true : undefined;
    return sourceConnector || extension ? [[id, { sourceConnector, extension, usbPeripherals }]] : [];
  }));
  const linkTransports = requirements.linkTransports && typeof requirements.linkTransports === "object" ? Object.fromEntries(Object.entries(requirements.linkTransports).filter(([, value]) => value && value.cable === "fibre").map(([id, value]) => [id, { cable: "fibre" as const, segments: Number.isFinite(value.segments) ? Math.max(1, Math.min(1000, Math.round(value.segments!))) : 1 }])) : undefined;
  const displayMounts = requirements.displayMounts && typeof requirements.displayMounts === "object"
    ? Object.fromEntries(Object.entries(requirements.displayMounts).flatMap(([id, value]) => {
      // One cleaning rule for every install cell: a mount saved here is held to
      // the same length as the housing, termination and entry beside it, so a
      // dictated note is not cut short on the way into the store.
      const text = cleanDetailText(value);
      return /^display-\d+$/.test(id) && text ? [[id, text]] : [];
    }))
    : undefined;
  // Older walls kept mount text on each cable link. Promote the first recorded
  // mount for a display, then remove the duplicate link fields.
  const legacyDetails = requirements.linkDetails && typeof requirements.linkDetails === "object"
    ? Object.fromEntries(Object.entries(requirements.linkDetails).flatMap(([id, detail]) => {
      if (!/^display-\d+$/.test(id) || !detail || typeof detail !== "object") return [];
      const mount = cleanDetailText((detail as Record<string, unknown>).mount);
      return mount ? [[id, mount]] : [];
    }))
    : {};
  const normalizedDisplayMounts = { ...legacyDetails, ...displayMounts };
  const linkDetails = requirements.linkDetails && typeof requirements.linkDetails === "object"
    ? Object.fromEntries(Object.entries(requirements.linkDetails).map(([id, detail]) => {
      const { mount: _legacyMount, ...remaining } = (detail ?? {}) as WallLinkDetail & { mount?: string };
      return [id, remaining];
    }))
    : requirements.linkDetails;
  // A count and a measured overlap are only meaningful on a screen divided
  // between projectors, so they are dropped from a wall that is not one rather
  // than carried along as a number nothing draws.
  const projectors = requirements.application === "projection"
    ? Math.max(1, Math.min(MAX_WALL_PROJECTORS, Math.round(Number(requirements.projectors) || 1)))
    : undefined;
  const blendOverlapMm = projectors && projectors > 1 && Number.isFinite(requirements.blendOverlapMm) && requirements.blendOverlapMm! > 0
    ? Math.min(MAX_BLEND_OVERLAP_MM, Math.round(requirements.blendOverlapMm!))
    : undefined;
  // The seams are design answers, not survey figures: they keep the equal split
  // only while the screen is divided, and a stored boundary is clamped to the
  // range `wallProjectorSplits` would honour anyway.
  const divided = projectors ?? 1;
  const splits = divided > 1 ? wallProjectorSplits({ ...requirements, projectors: divided }) : [];
  // An equal split is the default, so it is stored as nothing at all: a shared
  // link and a saved card stay as short as the design they describe.
  const projectorSplits = splits.some((split, index) => Math.abs(split - (index + 1) / divided) > 0.0001)
    ? splits
    : undefined;
  // The feed count belongs to a grouped wall; any other application drops it
  // rather than carrying a number nothing draws or quotes.
  const displayFeeds = requirements.application === "lcd-grouped"
    ? Math.min(wallPanelCount(requirements), Math.max(1, Math.round(Number(requirements.displayFeeds) || clampCount(requirements.rows))))
    : undefined;
  return { ...requirements, ...wallWindowPlan(requirements), ...wallSourceSamplePlan(requirements), feedPath: restoredWallFeedPath(requirements), linkDetails, displayMounts: Object.keys(normalizedDisplayMounts).length ? normalizedDisplayMounts : undefined, displayFeeds, projectors, blendOverlapMm, projectorSplits, mapping: requirements.mapping === "fit" || requirements.mapping === "fill" ? requirements.mapping : undefined, panelMassOverride, mappingHistory, linkTransports, linkConnections: Object.keys(linkConnections).length ? linkConnections : undefined, surveyDraftOverride: requirements.surveyDraftOverride === true, roomHeightMm: Number.isFinite(requirements.roomHeightMm) && requirements.roomHeightMm! > 0 ? requirements.roomHeightMm : undefined };
}
