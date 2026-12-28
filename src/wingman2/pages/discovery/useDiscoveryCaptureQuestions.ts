import { useMemo } from "react";
import { orderFocusedDiscoveryQuestions } from "./discoveryQuestions";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import type { DiscoveryQuestion } from "./discoveryTypes";

/** The room guide supplies shared room-profile copy and typical option order for both views. */
export function useDiscoveryRoomGuide(marketId: string, environmentId: string, chosenDesignId?: string) {
  return useMemo(
    () => getDiscoveryRoomGuide(marketId, environmentId, chosenDesignId || undefined),
    [chosenDesignId, marketId, environmentId],
  );
}

/**
 * The shared resolver already decides which questions apply and which options
 * fit the room profile. This hook only orders the same resolved set for the
 * Guided walk; Expert keeps the resolved set and files it by section.
 * The Guided walk keeps conditional follow-ups so Recommendations cannot list a
 * requirement the wizard never asked.
 */
export function useDiscoveryCaptureQuestions(
  questions: DiscoveryQuestion[],
  isGuided: boolean,
) {
  return useMemo(
    () => (isGuided ? orderFocusedDiscoveryQuestions(questions) : questions),
    [isGuided, questions],
  );
}
