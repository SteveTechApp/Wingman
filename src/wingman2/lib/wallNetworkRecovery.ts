import { FIXED_WINDOW_LIMIT, FLOATING_WINDOW_LIMIT, wallNhd150PresetLimit } from "./wallFeedCapabilities";
import { wallLocalCapacityNote, wallLocalCapacityRecovery, type WallRecoveryAction } from "./wallLocalCapacity";
import type { WallRequirements } from "./videowallOptions";

export type WallNetworkRecoveryAction = WallRecoveryAction;

export type WallNetworkRecovery = {
  patch: Partial<WallRequirements>;
  /** What changed beyond the network answer, so the step can say it rather than silently rewrite the design. */
  note?: string;
  /** A material timing change the user should choose, not one this step applies for them. */
  action?: WallNetworkRecoveryAction;
};

function presetWindows(windows: number): { layout: WallRequirements["layout"]; windows: number } | undefined {
  if (windows >= 9) return { layout: "nine", windows: 9 };
  if (windows >= 8) return { layout: "eight", windows: 8 };
  if (windows >= 4) return { layout: "quad", windows: 4 };
  if (windows >= 2) return { layout: "split", windows: 2 };
  return undefined;
}

/**
 * Changing the network can strand a window answer that the old network could
 * carry. A 10GbE NHD-600 layout is recalled and fixed, while a 1GbE NHD-150
 * layout is either a preset or a live float. Removing AVoIP instead leaves a
 * local matrix with one output per display, so a per-display multiview answer
 * has to become one source per display. The old windows count is not a reason
 * to leave Connection with no layout and a dead Continue.
 *
 * Reconcile the smallest part of the answer that makes the network choice
 * valid, and return the sentence that explains it. The count is preserved
 * where the new network supports it; otherwise it is capped to the decoder's
 * own limit, or to the single output a local matrix gives each display.
 */
export function reconcileWallNetworkChoice(
  requirements: WallRequirements,
  networkPatch: Partial<WallRequirements>,
): WallNetworkRecovery {
  const previousProvision = requirements.network === "1g" ? requirements.networkProvision ?? "existing" : undefined;
  const patch: Partial<WallRequirements> = {
    ...networkPatch,
    feedPath: undefined,
    multiviewSelected: false,
  };
  const next = { ...requirements, ...patch };
  const notes: string[] = [];

  if (next.network === "10g") {
    if (next.customMode === "floating") {
      patch.customMode = "fixed";
      notes.push("10GbE uses recalled fixed layouts, so floating placement changed to fixed.");
    }
    if (next.layout === "custom" && next.windows > FIXED_WINDOW_LIMIT) {
      patch.windows = FIXED_WINDOW_LIMIT;
      notes.push(`10GbE supports up to ${FIXED_WINDOW_LIMIT} windows, so the window count was reduced from ${next.windows} to ${FIXED_WINDOW_LIMIT}.`);
    }
    if (next.layout === "independent" && (next.windowsPerDisplay ?? 0) > FIXED_WINDOW_LIMIT) {
      patch.windowsPerDisplay = FIXED_WINDOW_LIMIT;
      notes.push(`10GbE supports up to ${FIXED_WINDOW_LIMIT} windows per display, so the window count was reduced from ${next.windowsPerDisplay} to ${FIXED_WINDOW_LIMIT}.`);
    }
  }

  if (next.network === "none" && next.layout === "independent") {
    const perDisplay = next.windowsPerDisplay ?? 1;
    if (perDisplay > 1) {
      // A local matrix gives a display one output, not a composed multiview
      // picture. Keep the per-display architecture, but drop it to one source
      // so Connection still has a path.
      patch.windowsPerDisplay = 1;
      notes.push(`Without AVoIP, each display takes one local matrix output, so the ${perDisplay}-window per-display layout changed to one source per display.`);
    }
  }

  let action: WallNetworkRecoveryAction | undefined;
  if (next.network === "none") {
    const capacity = wallLocalCapacityNote(next);
    if (capacity) {
      notes.push(capacity);
      action = wallLocalCapacityRecovery(next, previousProvision);
    }
  }
  if (next.network === "1g") {
    const perDisplay = next.layout === "independent" ? next.windowsPerDisplay ?? 1 : 1;
    // NHD-150 is the only 1GbE multiview path for these answers, and it does
    // not carry 4K60 at all. Do not quietly downgrade a contractual 4K60
    // source; offer 4K30 as an explicit action and size the windows for it.
    const needsNhd150 = perDisplay > 1 || next.layout === "custom" || next.layout === "eight" || next.layout === "nine";
    const timingConflict = next.sourceResolution === "4k60" && needsNhd150;
    if (timingConflict) {
      notes.push("NHD-150 cannot carry 4K60. Use 4K30 for this design, or choose a 10GbE network.");
    }
    const effective = timingConflict
      ? { ...next, sourceResolution: "4k30" as const }
      : next;
    const limit = wallNhd150PresetLimit(effective);
    if (next.layout === "nine" && limit < 9) {
      patch.layout = "eight";
      patch.windows = 8;
      notes.push("NHD-150 supports up to 8 windows at 4K30, so the nine-window preset changed to eight.");
    }
    if (perDisplay > 1) {
      const target = Math.max(1, Math.min(perDisplay, limit, next.sources));
      if (target !== perDisplay) {
        patch.windowsPerDisplay = target;
        notes.push(`NHD-150 supports up to ${limit} windows per display on 1GbE, so the window count was reduced from ${perDisplay} to ${target}.`);
      }
      if (next.customMode === "floating" && target > FLOATING_WINDOW_LIMIT) {
        patch.customMode = "fixed";
        notes.push(`NHD-150 supports up to ${FLOATING_WINDOW_LIMIT} live windows per display, so live placement changed to recalled layouts.`);
      }
    } else if (next.layout === "custom" && next.customMode === "floating") {
      const target = Math.max(1, Math.min(next.windows, FLOATING_WINDOW_LIMIT, next.sources));
      if (target !== next.windows) {
        patch.windows = target;
        notes.push(`NHD-150 supports up to ${FLOATING_WINDOW_LIMIT} live windows on 1GbE, so the window count was reduced from ${next.windows} to ${target}.`);
      }
    } else if (next.layout === "custom" && next.customMode === "fixed") {
      const target = Math.min(Math.max(1, next.windows), limit, next.sources);
      const preset = presetWindows(target);
      if (preset) {
        patch.layout = preset.layout;
        patch.windows = preset.windows;
        notes.push(`NHD-150 uses preset windows rather than a fixed custom layout, so the ${next.windows}-window layout changed to ${preset.windows} windows.`);
      }
    }
    if (timingConflict) {
      action = {
        label: "Use 4K30",
        patch: { ...patch, sourceResolution: "4k30" },
        note: "Source timing changed to 4K30.",
      };
    }
  }

  return { patch, note: notes.length ? notes.join(" ") : undefined, action };
}
