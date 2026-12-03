import type { WallOption, WallRequirements } from "./videowallOptions";

/**
 * The build a design is ordered in.
 *
 * A catalogue design is an architecture, not a part number: the 500 series
 * ships as the full pair and as the Lite (-E) pair, and the 600 series ships on
 * copper and on fibre. They are the same signal path with a different connector
 * set, so a rep reading "NetworkHD 500" needs to see which build the room
 * actually needs before the schedule is quoted.
 *
 * A variant is a swap on the design's own schedule, never a second design: it
 * keeps the design's id, so the recommendation, the saved wall and a shared
 * pick all still name one architecture — only the order lines and the one check
 * that build brings along differ.
 */
export type WallVariant = {
  /** Stable build id used by the picker and the saved design. */
  id: string;
  label: string;
  /** What this build is, in the room's terms. */
  summary: string;
  /** SKUs swapped on the design's schedule; absent on the catalogue build. */
  skus?: Record<string, string>;
  endpointPair?: { encoder: string; decoder: string; sources: WallOption["sources"] };
  /** The check that travels with this build, added to the design's own. */
  check?: string;
};

export const WALL_BASE_VARIANT = "";

function withEndpointPair(option: WallOption, pair: NonNullable<WallVariant["endpointPair"]>): WallOption {
  const sources = option.sourceEndpointCount;
  if (sources === undefined) return option;
  return {
    ...option,
    equipment: option.equipment.flatMap(item => item.sku === "NHD-600-TRX" ? [
      { sku: pair.encoder, quantity: sources, role: "One encoder per source" },
      { sku: pair.decoder, quantity: item.quantity - sources, role: "One decoder per destination" },
    ] : [item]),
    sources: pair.sources,
  };
}

const NETWORKHD_500_BUILDS: WallVariant[] = [
  {
    id: "lite",
    label: "500-E · Lite pair",
    summary:
      "NHD-500-E-TX/RX is the standard HDMI-over-1GbE pair. It provides balanced audio de-embedding at the encoder and RS-232 at the decoder.",
  },
  {
    id: "full",
    label: "500 · full pair",
    summary:
      "NHD-500-TX/RX adds USB/KVM, analogue audio input at the encoder and output at the decoder, HDMI loop-out and SFP.",
    skus: { "NHD-500-E-TX": "NHD-500-TX", "NHD-500-E-RX": "NHD-500-RX" },
    check: "Confirm which endpoints need the full pair's USB/KVM, analogue audio, HDMI loop-out or SFP.",
  },
];

const VARIANTS: Record<string, WallVariant[]> = {
  nhd500: NETWORKHD_500_BUILDS,
  "nhd500-multiview": NETWORKHD_500_BUILDS,
  nhd600: [
    {
      id: WALL_BASE_VARIANT,
      label: "600 · copper",
      summary: "NHD-600-TRX: 10GbE over RJ45 copper, with a separate 1GbE control port on the same unit.",
    },
    {
      id: "fibre",
      label: "600 · fibre",
      summary:
        "NHD-600-TRXF: the same transceiver with a 10Gb SFP+ cage — 300 m on OM3 multi-mode, up to 10 km on single-mode.",
      skus: { "NHD-600-TRX": "NHD-600-TRXF" },
      check:
        "NHD-600-TRXF takes a 10Gb SFP+ module or lead: confirm the fibre type, the connectors and the ordering code with the local catalogue.",
    },
    {
      id: "dante",
      label: "610 · Dante/AES67",
      summary: "NHD-610-TX v2 adds Dante/AES67 audio at the source. NHD-610-RX provides full-screen switching and multiview at the display.",
      endpointPair: {
        encoder: "NHD-610-TX-V2",
        decoder: "NHD-610-RX",
        sources: [
          { label: "NHD-610-TX v2", url: "https://www.wyrestorm.com/product/nhd-610-tx-v2/" },
          { label: "NHD-610-RX", url: "https://www.wyrestorm.com/product/nhd-610/" },
        ],
      },
      check: "Confirm Dante/AES67 network integration and any USB peripheral requirements. The v2 encoder supports USB 1.1 HID.",
    },
  ],
};

/**
 * The builds a design ships in, catalogue build first. A design with one build
 * returns nothing rather than one chip nobody can act on.
 */
export function wallOptionVariants(optionId: string): WallVariant[] {
  return VARIANTS[optionId] ?? [];
}

export function wallQualifiedBuildId(optionId: string, answer: WallRequirements["networkHdBuild"]): string {
  return wallOptionVariants(optionId).find((build) => build.id === answer)?.id ?? WALL_BASE_VARIANT;
}

/** The named build, or the default build when it has a named catalogue pair. */
export function wallVariantFor(optionId: string, variantId: string | null | undefined): WallVariant | null {
  const builds = wallOptionVariants(optionId);
  const named = variantId ? builds.find((variant) => variant.id === variantId) : undefined;
  return named ?? (builds === NETWORKHD_500_BUILDS ? NETWORKHD_500_BUILDS[0] : null);
}

/** What a saved design should say about its build: the label, or nothing at all. */
export function wallVariantLabel(optionId: string, variantId: string | null | undefined): string | null {
  return wallVariantFor(optionId, variantId)?.label ?? null;
}

/**
 * The design as it would be ordered: the chosen build's SKUs on the schedule and
 * its check beside the design's own.
 *
 * A variant id the design does not offer is ignored, so a stale draft or a
 * hand-edited record cannot put another build's parts on this wall.
 */
export function wallOptionWithVariant(option: WallOption, variantId?: string | null, buildUnconfirmed = false): WallOption {
  const variant = wallVariantFor(option.id, variantId);
  const qualificationCheck = buildUnconfirmed && wallOptionVariants(option.id).length
    ? "Confirm the NetworkHD endpoint interfaces or network medium before ordering this provisional build."
    : undefined;
  if (!variant?.skus && !variant?.check && !qualificationCheck) return option;
  if (variant?.endpointPair) option = withEndpointPair(option, variant.endpointPair);
  const equipment = variant?.skus
    ? option.equipment.map((item) => {
      const sku = variant.skus![item.sku];
      return sku ? { ...item, sku } : item;
    })
    : option.equipment;
  return {
    ...option,
    equipment,
    checks: [...option.checks, ...[variant?.check, qualificationCheck].filter((check): check is string => Boolean(check))],
  };
}
