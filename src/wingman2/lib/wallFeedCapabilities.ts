import type { WallRequirements } from "./videowallOptions";

type LayoutKey = Exclude<WallRequirements["layout"], "custom"> | "custom-fixed" | "custom-floating";
const presetWindows: Partial<Record<LayoutKey, number>> = { single: 1, split: 2, quad: 4, eight: 8, nine: 9 };
export const FLOATING_WINDOW_LIMIT = 6;
export const FIXED_WINDOW_LIMIT = 16;
export const MAX_LED_PROCESSOR_INPUTS = 4;

const feedCapabilities = {
  "lcd-tile-input": { layouts: ["single"], designs: ["lcd-tile-input"] },
  "projector-direct-input": { layouts: ["single"], designs: ["projector-direct-input"] },
  "led-processor-inputs": { layouts: ["single", "split", "quad"], designs: ["led-processor-inputs"] },
  "scaling-switch": { layouts: ["single"], designs: ["mx-0404-scl", "mx-0812-scl"] },
  "scl-multiview": { layouts: ["split", "quad"], designs: ["mx-0812-scl"] },
  "avoip-decoder": { layouts: ["single"], designs: ["nhd120", "nhd500"] },
  nhd150: { layouts: ["split", "quad", "eight", "nine", "custom-floating"], designs: ["nhd150"] },
  nhd0401: { layouts: ["split", "quad"], designs: ["hdmi-multiview"] },
  nhd600: { layouts: ["single", "split", "quad", "nine", "custom-fixed"], designs: ["nhd600"] },
  nhd500: { layouts: ["single"], designs: ["nhd500"] },
  "nhd500-multiview": { layouts: ["split", "quad"], designs: ["nhd500-multiview"] },
  "matrix-per-panel": { layouts: ["independent"], designs: ["mx-0404-scl", "mx-0812-scl"] },
  "avoip-per-panel": { layouts: ["independent"], designs: ["nhd120", "nhd500", "nhd600"] },
  "multiview-per-panel": { layouts: ["independent"], designs: ["nhd150", "nhd600"] },
} satisfies Record<string, { layouts: LayoutKey[]; designs: string[] }>;

export type WallFeedPathKey = keyof typeof feedCapabilities;

/** The physical HDMI feeds into one LED processor, separate from source inventory. */
export function wallLedProcessorInputCount(r: WallRequirements, path = r.feedPath): number {
  if (r.application !== "led") return 0;
  const count = r.ledProcessorInputs ?? (path === "led-processor-inputs" ? r.sources : 1);
  return Number.isInteger(count) ? Math.max(1, Math.min(MAX_LED_PROCESSOR_INPUTS, count)) : 1;
}

export function wallFeedAllowsLedInputs(r: WallRequirements, path: WallFeedPathKey): boolean {
  if (path === "led-processor-inputs") {
    return r.application === "led" && r.sources <= MAX_LED_PROCESSOR_INPUTS &&
      (r.ledProcessorInputs === undefined || r.ledProcessorInputs === r.sources);
  }
  return wallLedProcessorInputCount(r, path) <= 1 ||
    path === "scaling-switch" || path === "avoip-decoder" || path === "nhd500" || path === "nhd600";
}

export function isWallFeedPath(value: unknown): value is WallFeedPathKey {
  return typeof value === "string" && Object.hasOwn(feedCapabilities, value);
}

export function restoredWallFeedPath(r: WallRequirements): WallFeedPathKey | undefined {
  if (r.feedPath === "lcd-tile-input" && r.application !== "lcd-loop") return undefined;
  if (r.feedPath === "projector-direct-input" && r.application !== "projection") return undefined;
  if (r.feedPath === "led-processor-inputs" && r.application !== "led") return undefined;
  if (isWallFeedPath(r.feedPath)) return r.feedPath;
  // Older local tiled drafts could save these layouts with multiview off.
  if (!r.pictureGoal && r.network === "none" && r.application === "lcd-loop" && r.multiviewSelected === false &&
    (r.layout === "nine" || (r.layout === "custom" && r.customMode === "floating"))) return "scaling-switch";
  return undefined;
}

export function wallFeedLayoutKey(layout: WallRequirements["layout"], mode?: WallRequirements["customMode"]): LayoutKey {
  return layout === "custom" ? (mode === "floating" ? "custom-floating" : "custom-fixed") : layout;
}

export function wallUsesSdvoeWindowCapacity(r: WallRequirements): boolean {
  return r.application !== "lcd-direct" && wallLedProcessorInputCount(r) <= 1 &&
    (r.feedPath === "nhd600" || (!r.feedPath && r.network === "10g"));
}

export function wallAllowsRepeatedSources(r: WallRequirements, layout: LayoutKey): boolean {
  return layout === "custom-fixed" && wallUsesSdvoeWindowCapacity(r);
}

export function wallFeedWindowLimit(r: WallRequirements, mode: WallRequirements["customMode"]): number {
  const ledInputs = wallLedProcessorInputCount(r);
  if (ledInputs > 1) return Math.min(ledInputs, r.sources);
  if (wallAllowsRepeatedSources(r, wallFeedLayoutKey("custom", mode))) return FIXED_WINDOW_LIMIT;
  return Math.min(r.sources, mode === "floating" ? FLOATING_WINDOW_LIMIT : FIXED_WINDOW_LIMIT);
}

export function wallNhd150PresetLimit(r: WallRequirements): number {
  return r.sourceResolution === "1080p" && (!r.sourceCustom || (r.sourceWidth <= 1920 && r.sourceHeight <= 1080)) ? 9 : 8;
}

export function wallWindowsPerDisplay(r: WallRequirements): number {
  return r.application === "lcd-direct" && r.layout === "independent" ? r.windowsPerDisplay ?? 1 : 1;
}

export function wallFeedMatchesPictureGoal(r: WallRequirements, path: WallFeedPathKey): boolean {
  if (!wallFeedAllowsLedInputs(r, path)) return false;
  if (wallLedProcessorInputCount(r, path) > 1) return r.pictureGoal !== "independent";
  if (wallWindowsPerDisplay(r) > 1) return path === "multiview-per-panel" && (
    r.network === "any" || (r.network === "10g" && r.customMode === "fixed") || (r.network === "1g" &&
      r.sourceResolution !== "4k60" && wallWindowsPerDisplay(r) <= (r.customMode === "floating" ? FLOATING_WINDOW_LIMIT : wallNhd150PresetLimit(r)) &&
      wallWindowsPerDisplay(r) <= r.sources));
  if (path === "multiview-per-panel") return false;
  if (r.pictureGoal === "independent") return path.endsWith("-per-panel");
  if (r.pictureGoal === "single") return (feedCapabilities[path].layouts as LayoutKey[]).includes("single");
  if (r.pictureGoal === "multiple" && r.layout === "custom" && r.customMode === "floating") return path === "nhd150";
  if (r.pictureGoal === "multiple") return (feedCapabilities[path].layouts as LayoutKey[]).some(layout => layout !== "single" && layout !== "independent");
  return true;
}

export function wallFeedAllowsLayout(r: WallRequirements, layout: LayoutKey, windows: number): boolean {
  const ledInputs = wallLedProcessorInputCount(r);
  const processorLayout = ledInputs > 1;
  if (processorLayout && (ledInputs > r.sources || windows > ledInputs || !["single", "split", "quad", "custom-fixed"].includes(layout))) return false;
  if (isWallFeedPath(r.feedPath) && (!wallFeedNetworkFits(r.feedPath, r.network) ||
    (!processorLayout && !(feedCapabilities[r.feedPath].layouts as LayoutKey[]).includes(layout)))) return false;
  if (r.feedPath && (r.application === "lcd-direct") !== (layout === "independent")) return false;
  if (r.feedPath && !wallFeedMatchesPictureGoal(r, r.feedPath)) return false;
  if (r.feedPath === "lcd-tile-input" && (r.application !== "lcd-loop" || r.sources !== 1)) return false;
  if (r.feedPath === "projector-direct-input" && (r.application !== "projection" || (r.projectors ?? 1) > 1 || r.sources !== 1)) return false;
  if (r.feedPath === "scl-multiview" && (r.application !== "lcd-loop" || r.sources > 8)) return false;
  if (r.feedPath === "nhd150" && (r.sourceResolution === "4k60" || windows > wallNhd150PresetLimit(r))) return false;
  if ((r.feedPath === "nhd0401" || r.feedPath === "nhd500-multiview") && r.sources > 4) return false;
  if (layout === "custom-fixed" || layout === "custom-floating") {
    return windows >= 2 && windows <= wallFeedWindowLimit(r, layout === "custom-floating" ? "floating" : "fixed");
  }
  return layout === "independent" || (windows === presetWindows[layout] && windows <= r.sources);
}

export function wallFeedLayoutConflict(r: WallRequirements): boolean {
  return Boolean(r.feedPath) && !wallFeedAllowsLayout(r, wallFeedLayoutKey(r.layout, r.customMode), r.windows);
}

export function wallFeedAllowsDesign(r: WallRequirements, id: string): boolean {
  return !isWallFeedPath(r.feedPath) || (feedCapabilities[r.feedPath].designs as string[]).includes(id);
}

export function wallFeedNetworkFits(path: WallFeedPathKey, network: WallRequirements["network"]): boolean {
  if (network === "any") return true;
  if (path === "avoip-per-panel" || path === "multiview-per-panel") return network === "1g" || network === "10g";
  if (path === "nhd600") return network === "10g";
  if (path === "avoip-decoder" || path === "nhd150" || path === "nhd500" || path === "nhd500-multiview") return network === "1g";
  return network === "none";
}
