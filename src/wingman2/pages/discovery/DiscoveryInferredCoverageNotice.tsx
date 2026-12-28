import { discoveryCoverageDescription, discoveryScaleIsInferred } from "./discoveryMarketContext";
import type { DiscoveryAnswers } from "./discoveryTypes";

/**
 * Shared starting-coverage note for Simplified and the full room builder
 * review. It names the inferred coverage and offers the one action that edits
 * the governed scale answer.
 */
export function DiscoveryInferredCoverageNotice({
  answers,
  onChangeRoomSize,
}: {
  answers: DiscoveryAnswers;
  onChangeRoomSize: () => void;
}) {
  const coverage = discoveryScaleIsInferred(answers) ? discoveryCoverageDescription(answers.scale) : undefined;
  if (!coverage) return null;
  return (
    <p>
      This room covers {coverage}.{" "}
      <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={onChangeRoomSize}>
        Change room size
      </button>
    </p>
  );
}
