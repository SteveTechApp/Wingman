import {
  LARGEST_FIXED_MATRIX_INPUTS,
  LARGEST_FIXED_MATRIX_OUTPUTS,
  assessVideowallOptions,
  wallDisplayFeedCount,
  wallPanelCount,
  type WallRequirements,
} from "./videowallOptions";

export type WallRecoveryAction = {
  label: string;
  patch: Partial<WallRequirements>;
  note: string;
};

/** True when the fixed local matrices cannot carry the sources or display feeds. */
export function wallLocalCapacityBlocksLocalDesign(requirements: WallRequirements): boolean {
  return wallLocalCapacityNote(requirements) !== null;
}

/**
 * The fixed local matrices in the wall range top out at eight inputs and
 * twelve outputs. A wall beyond either count cannot be driven by one of them,
 * even when the rest of the brief fits. A custom 16-slot chassis is a
 * card-level design rather than a fixed matrix, so it is outside this check.
 *
 * The sentence is deliberately only the capacity fact: the network step owns
 * the recovery button, and the result screen has no action to offer.
 */
export function wallLocalCapacityNote(requirements: WallRequirements): string | null {
  const sources = requirements.sources;
  const feeds = requirements.application === "lcd-direct"
    ? wallPanelCount(requirements)
    : requirements.application === "lcd-grouped"
      ? wallDisplayFeedCount(requirements)
      : 1;
  const sourcesOver = sources > LARGEST_FIXED_MATRIX_INPUTS;
  const feedsOver = feeds > LARGEST_FIXED_MATRIX_OUTPUTS;
  if (!sourcesOver && !feedsOver) return null;

  const feedLabel = requirements.application === "lcd-direct" ? "panel feeds" : "display feeds";
  const needed = [
    sourcesOver ? `${sources} sources` : null,
    feedsOver ? `${feeds} ${feedLabel}` : null,
  ].filter((part): part is string => Boolean(part)).join(" and ");
  return `A fixed local matrix takes up to ${LARGEST_FIXED_MATRIX_INPUTS} sources and drives up to ${LARGEST_FIXED_MATRIX_OUTPUTS} display feeds. This wall has ${needed}, so no fixed-matrix local design fits these answers. A custom chassis is a separate card-level design.`;
}

/**
 * The smallest recovery that keeps the room: AVoIP sizes to the sources and
 * panels the fixed local matrix cannot. Offered only when the 1GbE design the
 * builder would recommend actually survives the change. A provision already
 * known to exist is carried through, so the recovery does not add switch cost
 * the room does not need.
 */
export function wallLocalCapacityRecovery(
  requirements: WallRequirements,
  provision: WallRequirements["networkProvision"] = "new",
): WallRecoveryAction | undefined {
  if (!wallLocalCapacityNote(requirements)) return undefined;
  const build = requirements.networkHdBuild;
  const staleBuild = build === "copper" || build === "fibre" || build === "dante";
  const patch: Partial<WallRequirements> = {
    sourceLocation: "distributed",
    network: "1g",
    networkProvision: provision,
    networkHdBuild: staleBuild ? undefined : build,
    feedPath: undefined,
    multiviewSelected: false,
    ...(requirements.layout === "independent" ? { windowsPerDisplay: 1 } : {}),
  };
  const next = { ...requirements, ...patch };
  if (!assessVideowallOptions(next).some((option) => option.blockers.length === 0)) return undefined;
  return {
    label: provision === "existing"
      ? "Allow 1GbE AVoIP on the existing network"
      : "Allow 1GbE AVoIP with new switches",
    patch,
    note: `The wall is now carried on the ${provision === "existing" ? "existing" : "new"} 1GbE AV network, which can size to these sources and display feeds.`,
  };
}
