import type { ProposalVisualAsset, StoredProposalVisualBlock } from "./projectTypes";

export function proposalVisualBlockFromAsset(asset: ProposalVisualAsset): StoredProposalVisualBlock {
  return {
    id: `visual-block-${asset.id}`,
    assetId: asset.id,
    kind: asset.kind,
    title: asset.title,
    summary: asset.caption,
    proposalUse: asset.purpose,
    exportLabel: `Revision ${asset.revision}`,
    renderSrc: asset.render.svg || asset.render.pngDataUrl || asset.render.thumbnailDataUrl,
  };
}

export function mergeProposalVisualBlocks(
  assets: readonly ProposalVisualAsset[] = [],
  blocks: readonly StoredProposalVisualBlock[] = [],
): StoredProposalVisualBlock[] {
  const savedIds = new Set(assets.map((asset) => asset.id));
  return [
    ...assets.map(proposalVisualBlockFromAsset),
    ...blocks.filter((block) => !block.assetId || !savedIds.has(block.assetId)),
  ];
}
