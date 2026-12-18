import { FIXED_WINDOW_LIMIT, FLOATING_WINDOW_LIMIT, wallFeedAllowsLayout, wallFeedMatchesPictureGoal, wallWindowsPerDisplay } from "./wallFeedCapabilities";
import type { WallRequirements } from "./videowallOptions";

/** Percent of the composed output, measured from its top-left corner. */
export type WallWindowPosition = [left: number, top: number, width: number, height: number];

export function wallWindowKey(independent: boolean, panel: number, slot: number): string {
  return independent ? `${panel}.${slot}` : `s${slot}`;
}

export function* wallWindowKeys(r: WallRequirements): Iterable<string> {
  const independent = r.layout === "independent";
  const slots = independent ? wallWindowsPerDisplay(r) : r.windows;
  const panels = independent ? r.columns * r.rows : 1;
  for (let panel = 0; panel < Math.min(256, panels); panel++) {
    for (let slot = 0; slot < Math.min(FIXED_WINDOW_LIMIT, slots); slot++) yield wallWindowKey(independent, panel, slot);
  }
}

export function wallWindowPosition(position: unknown): WallWindowPosition | undefined {
  if (!Array.isArray(position) || position.length !== 4 || !position.every(Number.isFinite)) return;
  const [left, top, width, height] = position;
  if (left < 0 || top < 0 || width < 1 || height < 1 || left + width > 100 || top + height > 100) return;
  return [left, top, width, height];
}

export function wallUsesFloatingWindows(r: WallRequirements): boolean {
  if (r.customMode !== "floating") return false;
  if (r.layout === "custom") {
    return (!r.feedPath || r.feedPath === "nhd150")
      && wallFeedAllowsLayout({ ...r, feedPath: "nhd150" }, "custom-floating", r.windows);
  }
  return r.network === "1g" && wallWindowsPerDisplay(r) > 1
    && (!r.feedPath || r.feedPath === "multiview-per-panel")
    && wallFeedMatchesPictureGoal(r, "multiview-per-panel");
}

function wallWindowGeometryMode(r: WallRequirements) {
  if (wallUsesFloatingWindows(r)) return "floating";
  return r.layout === "custom" && r.customMode !== "floating" ? "fixed" : undefined;
}

export function wallWindowPositionsForLayout(r: WallRequirements): WallRequirements["windowPositions"] {
  const mode = wallWindowGeometryMode(r);
  // Saved fixed layouts with live layers carry a floating window plan.
  if (!mode || (mode === "fixed" && Object.keys(r.windowLayers ?? {}).length)) return;
  return r.windowPositions;
}

export function wallLayoutChangePatch(current: WallRequirements, patch: Partial<WallRequirements>): Partial<WallRequirements> {
  const next = { ...current, ...patch };
  if (wallWindowGeometryMode(next) === wallWindowGeometryMode(current) || next.windowPositions !== current.windowPositions) return patch;
  return { ...patch, windowPositions: undefined, windowLayers: undefined };
}

export function wallWindowLayer(layer: unknown, fallback: number): number {
  return typeof layer === "number" && Number.isInteger(layer) && layer >= 1 && layer <= FLOATING_WINDOW_LIMIT ? layer : fallback;
}

export function wallDragWindow(
  [left, top, width, height]: WallWindowPosition,
  horizontal: number,
  vertical: number,
  resize: boolean,
): WallWindowPosition {
  const bound = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  if (resize) return [left, top, bound(width + horizontal, 1, 100 - left), bound(height + vertical, 1, 100 - top)];
  return [bound(left + horizontal, 0, 100 - width), bound(top + vertical, 0, 100 - height), width, height];
}

/** Keep a saved plan scoped to the current displays, windows and available sources. */
export function wallWindowPlan(r: WallRequirements): Pick<WallRequirements, "windowSources" | "windowPositions" | "windowLayers"> {
  if (!r.windowSources && !r.windowPositions && !r.windowLayers) {
    return { windowSources: undefined, windowPositions: undefined, windowLayers: undefined };
  }
  // Keep saved geometry when a floating layout is retained for review.
  const floating = r.customMode === "floating" && (r.layout === "custom" || r.layout === "independent");
  const layoutPositions = floating ? r.windowPositions : wallWindowPositionsForLayout(r);
  const sources: NonNullable<WallRequirements["windowSources"]> = {};
  const positions: NonNullable<WallRequirements["windowPositions"]> = {};
  const layers: NonNullable<WallRequirements["windowLayers"]> = {};
  for (const key of wallWindowKeys(r)) {
    const source = r.windowSources?.[key];
    if (source !== undefined && Number.isInteger(source) && source >= 0) sources[key] = source <= r.sources ? source : 0;
    const position = wallWindowPosition(layoutPositions?.[key]);
    if (position) positions[key] = position;
    const layer = floating ? wallWindowLayer(r.windowLayers?.[key], 0) : 0;
    if (layer) layers[key] = layer;
  }
  return {
    windowSources: Object.keys(sources).length ? sources : undefined,
    windowPositions: Object.keys(positions).length ? positions : undefined,
    windowLayers: Object.keys(layers).length ? layers : undefined,
  };
}
