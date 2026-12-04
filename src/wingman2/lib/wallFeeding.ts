import { wallLedAspectChecks, wallProjectorCount, wallSingleDecoderAspectChecks, type WallRequirements } from "./videowallOptions";
import { FIXED_WINDOW_LIMIT, wallFeedAllowsLayout, wallFeedLayoutKey, wallFeedMatchesPictureGoal, wallFeedNetworkFits, wallLedProcessorInputCount, wallNhd150PresetLimit, wallWindowsPerDisplay, type WallFeedPathKey } from "./wallFeedCapabilities";

/**
 * How the wall is fed, asked once the wall's size is known: does one canvas
 * arrive and the wall scale it, or does every panel take its own feed, and what
 * produces that canvas? Size comes first because the canvas is a product of it;
 * the connection comes next because it decides who scales, and the layout comes
 * after both because a window count means something only once the wall receives
 * a composed picture.
 *
 * The answer is not a new field on the design: a model is the application the
 * decision engine already reads (`lcd-loop` is one canvas with the panels
 * tiling it, `lcd-direct` is a feed per panel, `projectors` is a blend), and a
 * feed path is the transport the location question already reads. Each choice
 * writes those, so nothing here can disagree with the recommendation.
 */

export type WallFeedingModel = "single-input" | "group" | "per-panel" | "blended";

export type WallFeedingChoice = {
  key: WallFeedingModel;
  label: string;
  detail: string;
  /** Written when the rep chooses it; absent where the build already is this. */
  patch?: Partial<WallRequirements>;
};

export type WallFeedPath = {
  key: WallFeedPathKey;
  label: string;
  detail: string;
  patch: Partial<WallRequirements>;
  /** What choosing it commits the design to, printed under the choices. */
  check: string;
};

/**
 * A composed-LCD model has no room for a feed per panel, so switching to one
 * drops the independent layout with it — the same rule the picture question
 * keeps. A wall already built this way writes nothing.
 */
function toComposedApplication(
  r: WallRequirements,
  target: "lcd-loop" | "lcd-grouped",
): Partial<WallRequirements> | undefined {
  const drops = r.layout === "independent";
  if (target === r.application && !drops) return undefined;
  return { application: target, ...(drops ? { layout: "single" as const, windows: 1 } : {}) };
}

/** The model the design is already built to, so the question opens answered. */
export function wallFeedingKeyFor(r: WallRequirements): WallFeedingModel {
  if (r.application === "projection") return wallProjectorCount(r) > 1 ? "blended" : "single-input";
  if (r.application === "lcd-direct") return "per-panel";
  if (r.application === "lcd-grouped") return "group";
  return "single-input";
}

/**
 * An LED canvas has one processor. A blend is a projection wall with more
 * than one projector. A model that has no home in the design is left out
 * rather than offered as a control that writes nothing.
 */
export function wallFeedingChoices(r: WallRequirements): WallFeedingChoice[] {
  const panels = r.columns * r.rows;
  const projectors = wallProjectorCount(r);
  const choices: WallFeedingChoice[] = [
    {
      key: "single-input",
      label: "One input, the wall scales it",
      detail:
        r.application === "led"
          ? "One canvas arrives at the LED processor, which tiles it across the cabinets."
          : r.application === "projection"
            ? "One projector receives one picture over HDMI."
            : "One canvas arrives once; every panel shows its own slice of it.",
      patch:
        r.application === "projection"
          ? projectors > 1 ? { projectors: 1 } : undefined
          : r.application.startsWith("lcd")
            ? toComposedApplication(r, "lcd-loop")
            : undefined,
    },
  ];
  if (r.application.startsWith("lcd")) {
    if (r.application === "lcd-grouped") choices.push({
      key: "group",
      label: "One feed per group (saved design)",
      detail: "Each looped group of panels tiles its own slice of one feed.",
      patch: undefined,
    });
    choices.push({
      key: "per-panel",
      label: r.network === "none" ? "One matrix output per display" : "One NHD decoder per display",
      detail: r.network === "none"
        ? `${panels} separate outputs feed ${panels} LCD panels.`
        : `${panels} decoders for ${panels} LCD panels; decoder family follows the required picture quality and network speed.`,
      patch: { application: "lcd-direct", layout: "independent", windows: panels },
    });
  }
  if (r.application === "projection") {
    choices.push({
      key: "blended",
      label: "Two or more projectors, blended",
      detail: "One canvas across the projectors, with an overlap at every seam.",
      patch: { projectors: Math.max(2, projectors) },
    });
  }
  if (r.pictureGoal === "independent") return choices.filter(choice => choice.key === "per-panel");
  if (r.pictureGoal && r.application.startsWith("lcd")) return choices.filter(choice => choice.key === wallFeedingKeyFor(r));
  return choices;
}

/** The sentence for a wall whose panels are fed one by one, where that is not this design. */
export function wallFeedingPanelNote(r: WallRequirements): string | null {
  if (r.application === "lcd-direct" && r.network === "10g" &&
    (!r.feedPath || r.feedPath === "avoip-per-panel")) {
    return `A NetworkHD 600 decoder can compose up to ${FIXED_WINDOW_LIMIT} windows for its LCD panel. With one decoder behind each panel, this ${r.columns} × ${r.rows} array has a theoretical capacity of ${r.columns * r.rows * FIXED_WINDOW_LIMIT} window positions. Size the source hardware for the distinct sources in the brief.`;
  }
  if (r.application !== "led" || r.network === "none") return null;
  return "An LED wall fed cabinet by cabinet is a decoder and a sending card per panel on the AV network, not one processor input: this builder models the canvas, so record that design rather than an LED canvas.";
}

/** The processor that composes its own windows instead of taking a composed canvas. */
export function wallFeedingProcessorNote(r: WallRequirements): string | null {
  if (r.application !== "led") return null;
  return "Some LED processors take several HDMI inputs, up to four on supported models. Confirm whether the processor can show several windows at once or switch one full-screen source at a time.";
}

const FEED_PATHS: WallFeedPath[] = [
  {
    key: "scaling-switch",
    label: "Scaling matrix switch",
    detail: "The composed canvas leaves a switcher or scaler and the wall takes it once.",
    patch: { sourceLocation: "local", network: "any" },
    check: "A scaling matrix switch sends one canvas: confirm the output timing it can produce, and expect the wall to rescale whatever arrives — 1:1 pixel mapping is not promised by a switch alone.",
  },
  {
    key: "scl-multiview",
    label: "MX-0812-SCL · preset multiview",
    detail: "Show up to four local sources in a preset layout on one shared LCD canvas.",
    patch: { sourceLocation: "local", network: "none" },
    check: "Use one of mirrored HDMI outputs 1–4. Confirm the selected preset, output timing and LCD tile mode.",
  },
  {
    key: "avoip-decoder",
    label: "AVoIP decoder at the wall",
    detail: "One encoder on the source, one decoder at the wall, over the site's AV network.",
    patch: { sourceLocation: "distributed", network: "1g" },
    check: "NetworkHD 500 can carry 4K60 over 1GbE using JPEG 2000. Confirm the selected endpoints' timing, latency and EDID at the wall.",
  },
  {
    key: "nhd150",
    label: "NHD-150-RX multiview",
    detail: "API-controllable NetworkHD 100 multiview: up to 6 floating windows or 9 preset 1080p windows, then one tiled canvas.",
    patch: { sourceLocation: "distributed", network: "1g" },
    check: "NHD-150-RX is API-controllable and composes windows itself: up to 6 custom floating windows or 9 preset 1080p windows (8 higher-resolution streams). The wall receives one canvas; confirm the input and output timing.",
  },
  {
    key: "nhd0401",
    label: "NHD-0401-MV · fixed local multiview",
    detail: "API-controllable four-input HDMI multiviewer with preset layouts and one composed HDMI output.",
    patch: { sourceLocation: "local", network: "none" },
    check: "NHD-0401-MV is API-controllable, accepts up to four local HDMI sources and offers preset layouts. Confirm that the display or processor accepts the chosen layout and output timing.",
  },
  {
    key: "nhd600",
    label: "NetworkHD 600 · full-screen or multiview",
    detail: `Send a full-screen source or compose up to ${FIXED_WINDOW_LIMIT} windows per decoder over 10GbE.`,
    patch: { sourceLocation: "distributed", network: "10g" },
    check: "Use a compatible NetworkHD 600 receiver for full-screen switching or recalled multiview layouts. Confirm the controller API integration and output timing.",
  },
  {
    key: "nhd500",
    label: "NHD-500, custom canvas",
    detail: "For sources with a supported custom output timing.",
    patch: { sourceLocation: "distributed", network: "1g" },
    check: "NHD-500 supports specific custom timings. Verify resolution, refresh, chroma and mode across the source, encoder, decoder and display or LED processor before specifying native mapping.",
  },
  {
    key: "nhd500-multiview",
    label: "NetworkHD 500 with HDMI multiview",
    detail: "Carry up to four sources over 1GbE, then combine their decoded HDMI feeds into one picture using the NHD-0401-MV.",
    patch: { sourceLocation: "distributed", network: "1g" },
    check: "Allow one decoder per HDMI input on the NHD-0401-MV. Use a preset layout and confirm the composed output timing.",
  },
  {
    key: "matrix-per-panel",
    label: "A matrix output per panel",
    detail: "A fixed matrix gives every panel its own output.",
    patch: { sourceLocation: "local", network: "any" },
    check: "One output per panel: the matrix sizes to the array (a 3 × 3 is nine outputs) and a panel shows one source whole, so nothing can span two panels.",
  },
  {
    key: "avoip-per-panel",
    label: "NHD decoder per display",
    detail: "One API-controllable NetworkHD decoder behind each LCD; the decoder series is matched to source timing and network speed.",
    patch: { sourceLocation: "distributed", network: "1g" },
    check: "One NHD decoder per LCD display: quantity equals the panel array. Match NetworkHD series to source resolution, picture quality, latency and available network speed. The controller can route sources to individual screens or recall configured display groups. Confirm the controller API path and required commands.",
  },
  {
    key: "multiview-per-panel",
    label: "One multiview receiver per display",
    detail: "Each LCD receives its own composed picture. Use a compatible NHD-150-RX on 1GbE or a NetworkHD 600 receiver on 10GbE.",
    patch: { sourceLocation: "distributed", network: "1g" },
    check: "Verify the peak streams at each receiver, source assignments, output timing and layout recall for every LCD.",
  },
  {
    key: "lcd-tile-input",
    label: "Direct HDMI to the LCD wall",
    detail: "One local source feeds the displays' internal tile mode.",
    patch: { sourceLocation: "local", network: "none" },
    check: "Verify the panels' tile mode, loop-through and maximum chain length.",
  },
  {
    key: "led-processor-inputs",
    label: "Direct HDMI to LED processor",
    detail: "Connect local sources directly, one per HDMI input on the processor.",
    patch: { sourceLocation: "local", network: "none" },
    check: "Verify the processor accepts each HDMI timing and supports the required switching or simultaneous windows.",
  },
  {
    key: "projector-direct-input",
    label: "Direct HDMI to projector",
    detail: "Connect a single local source to the projector.",
    patch: { sourceLocation: "local", network: "none" },
    check: "Confirm the projector's accepted input timing and the installed HDMI run.",
  },
];

/** The paths offered for a model: a per-panel wall is fed per panel, nothing else is. */
export function wallFeedPaths(r: WallRequirements, model = wallFeedingKeyFor(r)): WallFeedPath[] {
  const perPanel = model === "per-panel";
  return FEED_PATHS.filter((path) => path.key.endsWith("-per-panel") === perPanel &&
    wallFeedNetworkFits(path.key, r.network) &&
    wallFeedMatchesPictureGoal(r, path.key) &&
    (path.key !== "lcd-tile-input" || (r.application === "lcd-loop" && r.sources === 1)) &&
    (path.key !== "projector-direct-input" || (r.application === "projection" && wallProjectorCount(r) === 1 && r.sources === 1)) &&
    (path.key !== "scl-multiview" || (r.application === "lcd-loop" && r.sources >= 2 && r.sources <= 8)) &&
    (path.key !== "nhd150" || (r.sourceResolution !== "4k60" && r.sources >= 2)) &&
    ((path.key !== "nhd0401" && path.key !== "nhd500-multiview") || (r.sources >= 2 && r.sources <= 4)) &&
    (path.key !== "nhd500" || r.sourceCustom))
    .map((path) => r.network === "none"
      ? { ...path, patch: { ...path.patch, network: "none", networkProvision: undefined } }
      : path.key === "multiview-per-panel"
      ? { ...path, patch: { ...path.patch, network: r.network === "10g" || (r.network === "any" && r.customMode === "fixed" &&
        (r.sourceResolution === "4k60" || wallWindowsPerDisplay(r) > Math.min(r.sources, wallNhd150PresetLimit(r)))) ? "10g" as const : "1g" as const } }
      : path.key === "avoip-per-panel"
      ? { ...path, patch: { ...path.patch, network: r.network === "10g" ? "10g" as const : "1g" as const } }
      : path);
}

export function wallFeedSelectionPatch(path: WallFeedPath): Partial<WallRequirements> {
  return {
    ...path.patch,
    feedPath: path.key,
    multiviewSelected: path.key === "nhd150" || path.key === "nhd0401" || path.key === "nhd500-multiview" || path.key === "scl-multiview",
  };
}

export function wallFeedChoiceFor(r: WallRequirements, model = wallFeedingKeyFor(r)): WallFeedPath | undefined {
  const paths = wallFeedPaths(r, model);
  const selected = r.feedPath ?? (r.multiviewSelected ? wallFeedPathKeyFor(r) : undefined);
  const explicit = paths.find(path => path.key === selected);
  if (explicit || r.feedPath) return explicit ?? (paths.length === 1 ? paths[0] : undefined);
  const directInput = paths.find(path => path.key === "projector-direct-input" || path.key === "lcd-tile-input");
  if (directInput && r.layout === "single") return directInput;
  return paths.find(path => wallFeedAllowsLayout(
    { ...r, ...wallFeedSelectionPatch(path) }, wallFeedLayoutKey(r.layout, r.customMode), r.windows,
  )) ?? paths[0];
}

/**
 * The transport already chosen, read back so an edit from the result opens on
 * the answer in use. Two paths can share a transport (the 1GbE decoder and the
 * 150 series do), so the window count separates them: the receiver is the
 * multi-window answer.
 */
export function wallFeedPathKeyFor(r: WallRequirements): WallFeedPathKey {
  if (r.feedPath) return r.feedPath;
  if (r.application === "lcd-direct") {
    if (wallWindowsPerDisplay(r) > 1) return "multiview-per-panel";
    return r.network === "1g" || r.network === "10g" ? "avoip-per-panel" : "matrix-per-panel";
  }
  if (r.multiviewSelected && r.sourceLocation === "local" && r.network === "none") return "nhd0401";
  if (r.network === "none") return "scaling-switch";
  if (r.sourceCustom) return "nhd500";
  if (r.multiviewSelected && r.network === "10g") return "nhd600";
  if (r.multiviewSelected && r.network === "1g") return "nhd150";
  if (r.network === "10g") return "nhd600";
  if (r.network === "1g") return r.windows > 1 ? "nhd150" : "avoip-decoder";
  return "scaling-switch";
}

/** The model's own constraint, which holds whatever feeds it. */
export function wallFeedingModelCheck(r: WallRequirements, model = wallFeedingKeyFor(r)): string {
  if (model === "per-panel") {
    return "A panel per feed: the head-end grows with the array, and no window can span two panels — a wall that must show one picture across all of them is the single-input model.";
  }
  if (model === "blended") {
    return "Two or more projectors are one canvas: the content has to be authored at the blended resolution with the overlap planned, exactly as any single source across a non-standard aspect ratio. Commission the source, not only the projectors.";
  }
  if (r.application === "lcd-grouped") {
    return "One feed per looped group: each group tiles its own slice, so a group cannot show an independent source.";
  }
  if (r.application === "led") {
    if (r.feedPath === "led-processor-inputs") return "The processor takes the HDMI feeds directly and maps the picture to the LED cabinets.";
    if (wallLedProcessorInputCount(r) > 1) return "Route one HDMI feed to each connected input. The LED processor selects the picture or composes the windows.";
    return "One processor input: the processor resamples the canvas to the cabinet array, so plan text size and 1:1 pixel detail around a wall that scales what it is sent.";
  }
  return "One canvas and the panels tile it: validate the display's loop depth and set panel tile mode at commissioning, because a single feed cannot switch one panel to its own source.";
}

/**
 * What the rep has to close before quoting, in the order the design is
 * affected: the model first, then the box that produces the canvas.
 */
export function wallFeedingChecks(
  r: WallRequirements,
  model = wallFeedingKeyFor(r),
  pathKey: WallFeedPathKey = wallFeedPathKeyFor(r),
): string[] {
  const paths = wallFeedPaths(r, model);
  const path = paths.find((item) => item.key === pathKey) ?? (!r.feedPath ? paths[0] : undefined);
  return path ? [wallFeedingModelCheck(r, model), path.check] : [wallFeedingModelCheck(r, model)];
}

/** One line for the answer summary, read from the design rather than remembered. */
export function wallFeedingAnswer(r: WallRequirements): string {
  const panels = r.columns * r.rows;
  switch (wallFeedingKeyFor(r)) {
    case "blended":
      return `${wallProjectorCount(r)} projectors, one blended canvas`;
    case "per-panel":
      return `${panels} feed${panels === 1 ? "" : "s"}, a panel per feed`;
    case "group":
      return "A feed per looped group";
    default:
      if (r.application === "led") {
        const count = wallLedProcessorInputCount(r);
        if (r.feedPath === "led-processor-inputs") return `${count} direct HDMI ${count === 1 ? "input" : "inputs"} to the LED processor`;
        return count === 1 ? "One HDMI canvas into the LED processor" : `${count} HDMI feeds into the LED processor`;
      }
      if (r.application === "projection") return "One projector, one input";
      return "One canvas, panels tile it";
  }
}

/** The model and actual path together, so a saved answer names both decisions. */
export function wallConnectionSummary(r: WallRequirements): string {
  const pathKey = wallFeedPathKeyFor(r);
  const path = FEED_PATHS.find((item) => item.key === pathKey);
  return [wallFeedingAnswer(r), path?.label].filter(Boolean).join(" · ");
}

export function wallConnectionAspectChecks(r: WallRequirements, key = wallFeedPathKeyFor(r)): string[] {
  if (wallLedProcessorInputCount(r, key) > 1) return [];
  const ledChecks = wallLedAspectChecks(r);
  if (ledChecks.length) return ledChecks;
  if (key !== "avoip-decoder" && key !== "nhd150" && key !== "nhd500" && key !== "nhd600") return [];
  return wallSingleDecoderAspectChecks(r, key === "nhd150");
}
