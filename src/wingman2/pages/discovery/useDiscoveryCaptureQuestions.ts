import { useMemo } from "react";
import { orderFocusedDiscoveryQuestions } from "./discoveryQuestions";
import { isExpertSurveyQuestion } from "./expertDiscoverySurvey";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import type { DiscoveryQuestion } from "./discoveryTypes";

export function useDiscoveryRoomGuide(isGuided: boolean, marketId: string, environmentId: string, chosenDesignId?: string) {
  return useMemo(
    () => isGuided ? getDiscoveryRoomGuide(marketId, environmentId, chosenDesignId || undefined) : undefined,
    [chosenDesignId, isGuided, marketId, environmentId],
  );
}

/**
 * Every visible question stays in the essential walk, including conditional
 * follow-ups, so Recommendations cannot list a requirement the wizard never
 * asked. The guided order keeps those follow-ups in their conversational
 * sequence; Expert still applies its own survey filter.
 */
export function useDiscoveryCaptureQuestions(
  questions: DiscoveryQuestion[],
  essentialCapture: boolean,
  isGuided: boolean,
  expertSurvey = false,
) {
  return useMemo(() => {
    if (expertSurvey) return questions.filter(isExpertSurveyQuestion);
    return isGuided ? orderFocusedDiscoveryQuestions(questions, essentialCapture) : questions;
  }, [essentialCapture, expertSurvey, isGuided, questions]);
}
