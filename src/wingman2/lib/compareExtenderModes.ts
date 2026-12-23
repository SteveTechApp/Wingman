/**
 * Convert documented extender operating modes into Compare sheet fields.
 *
 * A single mode is one manufacturer-documented operating point. Comparing a
 * maximum from one row with a distance from another would overstate what the
 * product can carry in any one mode, so resolution, chroma, bandwidth,
 * distance, USB and audio are always taken together from one selected row.
 */

import {
  documentedExtenderModes,
  EXTENDER_VIDEO_FORMATS,
  type ExtenderOperatingMode,
  type ExtenderService,
  type ExtenderUsb,
  type ExtenderVideoFormat,
} from "./avExtenderModes";
import { chromaRank, resolutionRank } from "./compareResolution";
import { rankUsb, uniq } from "./compareSpecShared";
import type {
  AudioReturnSupport,
  ExtenderOperatingModeSpec,
  SpecSheet,
} from "./compareSpecShared";

// Standard HDMI payload rates for the documented formats, in Gbps. Unknown
// formats stay null: the transport name alone never proves a bandwidth.
const FORMAT_BANDWIDTH_GBPS: Partial<Record<ExtenderVideoFormat, number>> = {
  hd: 4.46,
  uhd30: 10.2,
  uhd60: 10.2,
  uhdFull: 18,
  uhd120: 48,
  wide5k: 18,
  ultra8k: 48,
};

const USB_VERSIONS: Record<ExtenderUsb, string> = {
  "usb-hid": "USB HID",
  "usb-two": "USB 2.0",
  "usb-three": "USB 3.0",
  "usb-ten": "USB 10Gbps",
};

const AUDIO_SERVICE_LABELS: Partial<Record<ExtenderService, string>> = {
  "line-audio": "Analog audio pass-through",
  breakout: "Audio breakout",
  spdif: "Optical audio (S/PDIF)",
  arc: "ARC",
  earc: "eARC",
};

function highestVideoFormat(mode: ExtenderOperatingMode): ExtenderVideoFormat | undefined {
  let best: ExtenderVideoFormat | undefined;
  for (const format of mode.video ?? []) {
    if (!best) {
      best = format;
      continue;
    }
    const label = EXTENDER_VIDEO_FORMATS[format];
    const bestLabel = EXTENDER_VIDEO_FORMATS[best];
    const rankDelta = resolutionRank(label) - resolutionRank(bestLabel);
    if (rankDelta > 0 || (rankDelta === 0 && chromaRank(label) > chromaRank(bestLabel))) {
      best = format;
    }
  }
  return best;
}

function usbForMode(mode: ExtenderOperatingMode): { version: string; rank: number } {
  let best: { version: string; rank: number } = { version: "", rank: 0 };
  for (const key of mode.usb ?? []) {
    const version = USB_VERSIONS[key];
    const rank = rankUsb(version);
    if (rank > best.rank) best = { version, rank };
  }
  return best;
}

function modeToSpec(
  mode: ExtenderOperatingMode,
  base: SpecSheet,
): ExtenderOperatingModeSpec {
  const videoFormat = highestVideoFormat(mode);
  const maxResolutionLabel = videoFormat ? EXTENDER_VIDEO_FORMATS[videoFormat] : "";
  const chroma = chromaRank(maxResolutionLabel) === 3
    ? "4:4:4"
    : chromaRank(maxResolutionLabel) === 2
      ? "4:2:2"
      : chromaRank(maxResolutionLabel) === 1
        ? "4:2:0"
        : "";
  const formatBandwidth = videoFormat ? FORMAT_BANDWIDTH_GBPS[videoFormat] ?? null : null;
  const bandwidthGbps = videoFormat
    ? formatBandwidth != null && base.bandwidthGbps != null
      ? Math.min(formatBandwidth, base.bandwidthGbps)
      : formatBandwidth ?? base.bandwidthGbps ?? null
    : null;

  const services = mode.services ?? [];
  const audioOptions = uniq([
    ...services
      .map((service) => AUDIO_SERVICE_LABELS[service])
      .filter((label): label is string => Boolean(label)),
    // Product-wide embedded HDMI audio formats belong to video modes only;
    // audio-only modes must not inherit eARC-oriented formats into an S/PDIF row.
    ...(mode.video?.length ? base.audioOptions : []),
  ]);
  const audioReturn: AudioReturnSupport = services.includes("earc")
    ? "eARC"
    : services.includes("arc")
      ? "ARC"
      : null;
  const modeUsb = usbForMode(mode);
  const baseUsbMatchesMode = modeUsb.rank > 0 && rankUsb(base.usbVersion) === modeUsb.rank;
  const usb = baseUsbMatchesMode
    ? { version: base.usbVersion, rank: rankUsb(base.usbVersion) }
    : modeUsb;

  return {
    metres: mode.metres,
    maxResolutionLabel,
    resolutionRank: resolutionRank(maxResolutionLabel),
    chroma,
    chromaRank: chromaRank(chroma || maxResolutionLabel),
    bandwidthGbps,
    usbVersion: usb.version,
    usbRank: usb.rank,
    audioOptions,
    audioReturn,
  };
}

/** Build the comparison modes for a WyreStorm SKU, or [] when none are documented. */
export function buildExtenderOperatingModes(
  sku: string,
  base: SpecSheet,
): ExtenderOperatingModeSpec[] {
  return documentedExtenderModes(sku).map((mode) => modeToSpec(mode, base));
}

/** The mode used when a sheet is viewed without a competitor to match against. */
export function defaultExtenderOperatingMode(
  modes: readonly ExtenderOperatingModeSpec[],
): ExtenderOperatingModeSpec | undefined {
  return [...modes].sort((left, right) =>
    right.resolutionRank - left.resolutionRank ||
    right.chromaRank - left.chromaRank ||
    (right.bandwidthGbps ?? 0) - (left.bandwidthGbps ?? 0) ||
    right.usbRank - left.usbRank ||
    right.audioOptions.length - left.audioOptions.length ||
    right.metres - left.metres
  )[0];
}

/** Apply one operating mode's six comparison fields to a copy of the sheet. */
export function applyExtenderOperatingMode(
  sheet: SpecSheet,
  mode: ExtenderOperatingModeSpec,
): SpecSheet {
  return {
    ...sheet,
    maxResolutionLabel: mode.maxResolutionLabel,
    resolutionRank: mode.resolutionRank,
    chroma: mode.chroma,
    chromaRank: mode.chromaRank,
    bandwidthGbps: mode.bandwidthGbps,
    distanceM: mode.metres,
    usbVersion: mode.usbVersion,
    usbRank: mode.usbRank,
    evidenceUsbVersion: mode.usbVersion,
    audioOptions: mode.audioOptions,
    audioReturn: mode.audioReturn,
  };
}

export type OperatingModeFit = {
  comparable: number;
  gaps: number;
  rating: number;
};

export type SelectedOperatingMode<T extends OperatingModeFit> = {
  sheet: SpecSheet;
  result: T;
};

function betterModeFit<T extends OperatingModeFit>(
  left: SelectedOperatingMode<T>,
  right: SelectedOperatingMode<T>,
): boolean {
  if (left.result.rating !== right.result.rating) return left.result.rating > right.result.rating;
  if (left.result.gaps !== right.result.gaps) return left.result.gaps < right.result.gaps;
  if (left.result.comparable !== right.result.comparable) {
    return left.result.comparable > right.result.comparable;
  }
  if (left.sheet.resolutionRank !== right.sheet.resolutionRank) {
    return left.sheet.resolutionRank > right.sheet.resolutionRank;
  }
  if ((left.sheet.bandwidthGbps ?? 0) !== (right.sheet.bandwidthGbps ?? 0)) {
    return (left.sheet.bandwidthGbps ?? 0) > (right.sheet.bandwidthGbps ?? 0);
  }
  if ((left.sheet.distanceM ?? 0) !== (right.sheet.distanceM ?? 0)) {
    return (left.sheet.distanceM ?? 0) > (right.sheet.distanceM ?? 0);
  }
  if (left.sheet.usbRank !== right.sheet.usbRank) return left.sheet.usbRank > right.sheet.usbRank;
  return left.sheet.audioOptions.length > right.sheet.audioOptions.length;
}

/**
 * Score every documented mode and return the best fit. When `prefer` is given,
 * a mode that passes the hard blockers outranks every rejected mode; if no
 * mode passes, the best overall mode is returned so the product is still
 * reported as rejected for the right blocker.
 */
export function selectBestExtenderOperatingMode<T extends OperatingModeFit>(
  sheet: SpecSheet,
  evaluate: (candidate: SpecSheet) => T,
  prefer: (candidate: SpecSheet) => boolean = () => true,
): SelectedOperatingMode<T> | undefined {
  if (!sheet.operatingModes?.length) return undefined;
  let best: SelectedOperatingMode<T> | null = null;
  let fallback: SelectedOperatingMode<T> | null = null;
  for (const mode of sheet.operatingModes) {
    const candidate = applyExtenderOperatingMode(sheet, mode);
    const scored = { sheet: candidate, result: evaluate(candidate) };
    if (!fallback || betterModeFit(scored, fallback)) fallback = scored;
    if (prefer(candidate) && (!best || betterModeFit(scored, best))) best = scored;
  }
  return best ?? fallback ?? undefined;
}
