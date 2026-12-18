import { useMemo } from "react";
import { basicQuestionIds } from "./discoveryProgressiveDisclosure";
import { orderFocusedDiscoveryQuestions } from "./discoveryQuestions";
import { isExpertSurveyQuestion } from "./expertDiscoverySurvey";
import { getDiscoveryRoomGuide, type DiscoveryRoomGuide } from "./discoveryRoomGuide";
import type { DiscoveryQuestion } from "./discoveryTypes";

export function useDiscoveryRoomGuide(isGuided: boolean, marketId: string, environmentId: string, chosenDesignId?: string) {
  return useMemo(
    () => isGuided ? getDiscoveryRoomGuide(marketId, environmentId, chosenDesignId || undefined) : undefined,
    [chosenDesignId, isGuided, marketId, environmentId],
  );
}

/**
 * Essential capture asks the basic questions plus the follow-ups the named
 * room promotes. The room's guide only narrows the essential walk; the full
 * interview and Expert still read the whole visible question set.
 */
export function useDiscoveryCaptureQuestions(
  questions: DiscoveryQuestion[],
  essentialCapture: boolean,
  isGuided: boolean,
  roomGuide: DiscoveryRoomGuide | undefined,
  expertSurvey = false,
) {
  return useMemo(() => {
    const selected = essentialCapture
      ? questions.filter(question => basicQuestionIds.has(question.id) || roomGuide?.questions[question.id])
      : questions;
    if (expertSurvey) return selected.filter(isExpertSurveyQuestion);
    return isGuided ? orderFocusedDiscoveryQuestions(selected, essentialCapture) : selected;
  }, [essentialCapture, expertSurvey, isGuided, questions, roomGuide]);
}
