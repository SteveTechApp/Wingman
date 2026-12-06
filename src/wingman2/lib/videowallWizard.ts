import { wallLayoutChoices, type WallLayoutChoice } from "./videowallDecision";
import { wallFeedAllowsLayout, wallFeedLayoutKey, wallFeedWindowLimit, wallLedProcessorInputCount, wallWindowsPerDisplay } from "./wallFeedCapabilities";
import {
  defaultWallRequirements,
  wallProjectorCount,
  wallSupportsNetworkHdDisplayGroups,
  wallUsesNetworkHdDisplayGroups,
  wallTechnologies,
  wallTechnologyForApplication,
  type WallApplication,
  type WallRequirements,
  type WallTechnology,
} from "./videowallOptions";
import { videowallNetworkChoices, videowallNetworkKeyFor } from "./videowallDraft";
import { wallPhysicalSize } from "./wallPhysicalSize";
import { wallConnectionSummary } from "./wallFeeding";

/**
 * The focused view asks the questions a rep would ask in the room, one screen
 * at a time, then hands the answers to the same decision engine the expert
 * builder uses. This module owns the question order, the answer summary and
 * the constraints that do not change the recommendation but do change the
 * checks a rep must close before quoting.
 */

export type WallWizardStepKey = "picture" | "size" | "sources" | "intent" | "network" | "feeding" | "layout" | "visual" | "detail";
type GuidedWallWizardStepKey = Exclude<WallWizardStepKey, "layout">;

/**
 * The wall's kind is the first question, because it decides which of the others
 * exist at all: a projection screen has projectors and a blend, an LED canvas
 * has a pixel resolution and pitch, and only an LCD wall can be fed a panel at a time.
 * The sources come next, since what the wall has to carry is the thing the
 * design answers. The size comes before the connection because the wall decides
 * the canvas. Connection includes layout choices when the feed supports more
 * than one way to show or switch the picture.
 *
 * The drawing is a reading of those answers rather than a question of its own,
 * so it gets a screen instead of stacking under the size controls that produced
 * it; the wiring is the same reading, and belongs to the result's survey pass.
 */
export const wallWizardSteps: { key: GuidedWallWizardStepKey; label: string }[] = [
  { key: "picture", label: "Wall type" },
  { key: "size", label: "Size and pixels" },
  { key: "sources", label: "Sources" },
  { key: "intent", label: "Picture layout" },
  { key: "network", label: "Network" },
  { key: "feeding", label: "Connection" },
  { key: "visual", label: "The design" },
  { key: "detail", label: "Must-haves" },
];

export type WallWizardAnswer = {
  key: WallWizardStepKey;
  step: number;
  label: string;
  value: string;
};

const STEP_INDEX = Object.fromEntries(wallWizardSteps.map((step, index) => [step.key, index])) as Record<GuidedWallWizardStepKey, number>;

const panelSize = (r: WallRequirements) => (r.displayCustom ? `${r.displayWidth} × ${r.displayHeight}` : r.displayResolution === "1080p" ? "1080p" : "4K");

const sourceTiming = (r: WallRequirements) => (r.sourceCustom ? `${r.sourceWidth} × ${r.sourceHeight}` : r.sourceResolution === "4k60" ? "4K60" : r.sourceResolution === "4k30" ? "4K30" : "1080p60");

export function wallWizardAnswers(r: WallRequirements): WallWizardAnswer[] {
  const panels = r.columns * r.rows;
  const picture = wallTechnologies.find((technology) => technology.value === wallTechnologyForApplication(r.application))?.title ?? r.application;
  const layout = wallWizardLayoutChoicesFor(r).find((choice) => wallWizardLayoutIsSelected(r, choice))?.label ?? r.layout;
  const network = videowallNetworkChoices.find((choice) => choice.key === videowallNetworkKeyFor(r))?.label
    ?? (r.network === "none" ? "No AV network selected" : "Choose a network option");
  const count = `${r.sources} source${r.sources === 1 ? "" : "s"}`;
  const projectors = wallProjectorCount(r);
  // The wall's size is the array and its pixels; the source count and its
  // timing belong to the sources answer, so the box and what it carries are two
  // questions a rep reads back rather than one sentence doing both jobs.
  const size = r.application === "led"
    ? `${r.ledCanvasWidth} × ${r.ledCanvasHeight} LED canvas`
    : r.application === "projection"
      ? projectors > 1
        ? `${projectors} projectors at ${panelSize(r)} each`
        : `One projector at ${panelSize(r)}`
      : `${r.columns} × ${r.rows} (${panels} panels) · ${r.orientation} · ${panelSize(r)} panels`;
  return [
    { key: "picture", step: STEP_INDEX.picture, label: "Wall type", value: picture },
    { key: "size", step: STEP_INDEX.size, label: "Size and pixels", value: `${size} · ${wallPhysicalSize(r).text}` },
    { key: "sources", step: STEP_INDEX.sources, label: "Sources", value: `${count} at ${sourceTiming(r)}` },
    { key: "network", step: STEP_INDEX.network, label: "Network", value: network },
    { key: "feeding", step: STEP_INDEX.feeding, label: "Connection", value: wallConnectionSummary(r) },
    { key: "layout", step: wallWindowsPerDisplay(r) > 1 ? STEP_INDEX.intent : STEP_INDEX.feeding, label: "Layout",
      value: wallWindowsPerDisplay(r) > 1
        ? `${wallWindowsPerDisplay(r)} windows per LCD · ${panels * wallWindowsPerDisplay(r)} window positions · ${r.customMode === "floating" ? "live placement" : "recalled layout"}${r.displayRefresh ? ` · ${r.displayRefresh} Hz display feeds` : ""}`
        : layout },
  ];
}

/** Keep the actual feed architecture separate from the wall technology choice. */
export function wallWizardTechnologyPatch(
  technology: WallTechnology,
  current: WallRequirements,
): Partial<WallRequirements> {
  const currentTechnology = wallTechnologyForApplication(current.application);
  const application: WallApplication = currentTechnology === technology
    ? current.application
    : technology === "lcd"
      ? "lcd-loop"
      : technology;
  // Older LCD and projection drafts can carry an unused LED starting size.
  const useLedDefault = technology === "led" && currentTechnology !== "led"
    && current.ledCanvasWidth === 3840
    && (current.ledCanvasHeight === 1080 || current.ledCanvasHeight === 2160);
  return {
    ...wallWizardApplicationPatch(application, current),
    ...(useLedDefault ? {
      ledCanvasWidth: defaultWallRequirements.ledCanvasWidth,
      ledCanvasHeight: defaultWallRequirements.ledCanvasHeight,
    } : {}),
    ...(currentTechnology !== technology ? { feedPath: undefined, multiviewSelected: false, pictureGoal: undefined, windowsPerDisplay: undefined, displayRefresh: undefined, ledProcessorInputs: undefined } : {}),
  };
}

/**
 * Changing what is on the wall can invalidate the layout answer: a per-panel
 * feed only exists for individually fed LCDs, and free placement only exists on
 * one composed canvas. Keep every other answer intact.
 */
export function wallWizardApplicationPatch(
  application: WallApplication,
  current: Pick<WallRequirements, "layout">,
): Partial<WallRequirements> {
  const dropIndependent = application !== "lcd-direct" && current.layout === "independent";
  const dropCustom = application === "lcd-direct" && current.layout === "custom";
  return {
    application,
    ...(dropIndependent || dropCustom ? { layout: "single" as const, windows: 1 } : {}),
  };
}

export function wallWizardLayoutChoices(application: WallApplication) {
  return wallLayoutChoices.filter((choice) => !choice.applications || choice.applications.includes(application));
}

const networkHdGroupLayout: WallLayoutChoice = {
  key: "networkhd-display-groups",
  value: "independent",
  networkHdDisplayGroups: true,
  label: "Switch sources per screen or by group",
  detail: "Use presets to switch screens separately or spread one picture across a group. Confirm bezel and rotation support for the selected decoder and firmware.",
  windows: 1,
};

const ledThreeWindowLayout: WallLayoutChoice = {
  key: "led-three-windows",
  value: "custom",
  customMode: "fixed",
  label: "Three windows",
  detail: "Show three HDMI inputs together using the processor's layout.",
  windows: 3,
};

export function wallWizardLayoutChoicesFor(requirements: WallRequirements): WallLayoutChoice[] {
  const choices = wallWizardLayoutChoices(requirements.application);
  const ledInputs = wallLedProcessorInputCount(requirements);
  if (ledInputs > 1) return choices.flatMap(choice => choice.key === "custom-fixed"
    ? ledInputs >= 3 ? [ledThreeWindowLayout] : []
    : [choice]);
  return wallSupportsNetworkHdDisplayGroups(requirements) ? [...choices, networkHdGroupLayout] : choices;
}

export function wallWizardLayoutIsSelected(requirements: WallRequirements, choice: WallLayoutChoice): boolean {
  return requirements.layout === choice.value
    && (!choice.customMode || requirements.customMode === choice.customMode)
    && (choice.key !== ledThreeWindowLayout.key || requirements.windows === 3)
    && wallUsesNetworkHdDisplayGroups(requirements) === Boolean(choice.networkHdDisplayGroups);
}

export function wallWizardLayoutPatch(choice: WallLayoutChoice): Partial<WallRequirements> {
  return {
    layout: choice.value,
    networkHdDisplayGroups: choice.networkHdDisplayGroups,
    windows: choice.windows,
    ...(choice.customMode ? { customMode: choice.customMode } : {}),
  };
}

export function wallWizardCompatibleLayouts(requirements: WallRequirements): WallLayoutChoice[] {
  return wallWizardLayoutChoicesFor(requirements)
    .filter(choice => {
      if (requirements.pictureGoal === "single") return choice.value === "single";
      if (requirements.pictureGoal === "independent") return choice.value === "independent";
      if (requirements.pictureGoal !== "multiple") return true;
      if (requirements.layout === "custom" && requirements.customMode === "floating") return choice.customMode === "floating";
      return wallWizardLayoutIsMultiview(choice.value);
    })
    .filter(choice => choice.value !== "eight" || requirements.feedPath === "nhd150")
    .map(choice => choice.customMode
      ? { ...choice, windows: Math.min(choice.windows, wallFeedWindowLimit(requirements, choice.customMode)) }
      : choice)
    .filter(choice => wallFeedAllowsLayout(requirements, wallFeedLayoutKey(choice.value, choice.customMode), choice.windows));
}

export function wallWizardLayoutIsMultiview(layout: WallRequirements["layout"]): boolean {
  return layout !== "single" && layout !== "independent";
}

export function wallWizardLayoutChoiceIsDisabled(choice: WallLayoutChoice, multiviewSelected: boolean): boolean {
  return multiviewSelected && !wallWizardLayoutIsMultiview(choice.value);
}

/**
 * The result is read in three passes instead of one long page: what Wingman
 * decided, what the wall looks like, then how it is wired. Each pass is a real
 * job a rep does before quoting, so no screen has to carry the whole design.
 */
export type WallReviewStageKey = "decision" | "wall" | "transport";

export const wallReviewStages: { key: WallReviewStageKey; label: string; hint: string }[] = [
  { key: "decision", label: "The design", hint: "What Wingman recommends and why" },
  { key: "wall", label: "The wall", hint: "Array, mounting and source mapping" },
  { key: "transport", label: "Transport and survey", hint: "Cable runs and install detail" },
];

/** One line under each stage name, so a rep can pick a pass without opening it. */
export function wallReviewStageStatuses(input: {
  selectedTitle: string | null;
  unblockers: number;
  wall: string;
  links: number;
  gaps: number;
}): Record<WallReviewStageKey, string> {
  const decision = input.selectedTitle
    ?? `${input.unblockers} requirement change${input.unblockers === 1 ? " opens" : "s open"} the field`;
  const transport = input.links === 0
    ? "No cable links in this design"
    : input.gaps === 0
      ? `All ${input.links} links surveyed`
      : `${input.gaps} of ${input.links} links need an install cell`;
  return { decision, wall: input.wall, transport };
}

export type WallDesignBandKey = "start" | "size" | "intent" | "network" | "questions" | "answer" | "options";

/** One page per design decision. The drawing and survey keep their own review passes. */
export const wallDesignBands: {
  key: WallDesignBandKey;
  label: string;
  /** The line on the action that goes to the band after this one. */
  next: string;
  /** The line on the action that returns to the band before this one. */
  back?: string;
}[] = [
  { key: "start", label: "Wall type", next: "Continue to size and sources" },
  { key: "size", label: "Size and sources", next: "Continue to picture layout", back: "Back to wall type" },
  { key: "intent", label: "Picture layout", next: "Continue to network", back: "Back to size and sources" },
  { key: "network", label: "Network", next: "Continue to connection", back: "Back to picture layout" },
  { key: "questions", label: "Connection", next: "See the recommendation", back: "Back to network" },
  { key: "answer", label: "Recommendation", next: "Compare all options", back: "Back to connection" },
  { key: "options", label: "Compare options", next: "Continue to the wall", back: "Back to the recommendation" },
];

export type WallWizardConcern = {
  key: string;
  label: string;
  detail: string;
  /** Added to "Confirm before ordering" and to the saved design. */
  check: string;
  /** Applied while the concern is selected. */
  patch?: Partial<WallRequirements>;
  /** Applied when the concern is cleared again. */
  clear?: Partial<WallRequirements>;
};

export const wallWizardConcerns: WallWizardConcern[] = [
  {
    key: "hdcp",
    label: "HDCP-protected sources",
    detail: "Set-top players, streaming devices or protected media.",
    check: "Confirm HDCP version end to end from each protected source to the wall; a switcher can pass video without passing protected content.",
  },
  {
    key: "always-on",
    label: "Runs unattended",
    detail: "Signage or monitoring that must come back after a power cut.",
    check: "Confirm power recovery, EDID persistence and scheduled reboot behaviour for unattended operation.",
  },
  {
    key: "audio",
    label: "Audio follows the wall",
    detail: "The room must hear whichever source is showing.",
    check: "Confirm audio de-embedding, delay alignment and which source's audio follows the wall.",
  },
  {
    key: "control",
    label: "Third-party control",
    detail: "Crestron, Control4, Q-SYS or a similar system drives the wall.",
    check: "Confirm the control driver, API set and preset recall exposed by the selected design.",
  },
  {
    key: "text",
    label: "Text must stay legible",
    detail: "Dashboards, spreadsheets and small labels on screen.",
    check: "Confirm minimum text size at the farthest viewer and per-window scaling for data sources.",
  },
  {
    key: "portrait",
    label: "Panels are portrait",
    detail: "Rotated panels in a tall array.",
    check: "Confirm rotation is supported on every used output and set panel orientation at commissioning.",
    patch: { orientation: "portrait" },
    clear: { orientation: "landscape" },
  },
];

export function wallWizardConcernChecks(keys: readonly string[]): string[] {
  return wallWizardConcerns.filter((concern) => keys.includes(concern.key)).map((concern) => concern.check);
}
