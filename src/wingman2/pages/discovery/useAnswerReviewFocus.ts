import { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from "react";

type AnswerReview = { advice: string[]; apply: () => void };

/** The heading a surface marks as the place focus belongs when the opener is gone. */
export const answerReviewFallbackProps = {
  "data-answer-review-fallback": "",
} as const;

const answerReviewFocusFallbacks = [
  "[data-answer-review-fallback]",
  "#discovery-simple-question-title",
  "[data-testid='discovery-room-wizard'] h2",
  "#expert-survey-section-title",
  "#discovery-follow-up",
] as const;

function activeAnswerReviewOpener(): HTMLElement | null {
  const activeElement = document.activeElement;
  return activeElement instanceof HTMLElement &&
    activeElement !== document.body &&
    activeElement !== document.documentElement
    ? activeElement
    : null;
}

/**
 * Focus the live surface's marked heading. The guided walk marks its current
 * question or completion heading, so this hook never has to choose between
 * them; other surfaces keep their own selector in the list.
 */
export function focusAnswerReviewFallback(): void {
  for (const selector of answerReviewFocusFallbacks) {
    const target = document.querySelector<HTMLElement>(selector);
    if (!target) continue;
    if (document.activeElement !== target) target.focus({ preventScroll: true });
    if (document.activeElement === target) return;
  }
}

/**
 * Captures the control that opened an answer review and restores focus after
 * the review closes. Apply can replace the question, so fall back to the
 * reading that replaced it rather than dropping focus onto the document.
 */
export function useAnswerReviewFocus(
  answerReview: AnswerReview | null,
  setAnswerReview: Dispatch<SetStateAction<AnswerReview | null>>,
) {
  const openerRef = useRef<HTMLElement | null>(null);
  const restoreRef = useRef(false);

  useLayoutEffect(() => {
    if (answerReview || !restoreRef.current) return;
    restoreRef.current = false;
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener?.isConnected) {
      opener.focus({ preventScroll: true });
      if (document.activeElement === opener) return;
    }
    focusAnswerReviewFallback();
  }, [answerReview]);

  const close = (apply: boolean) => {
    if (!answerReview) return;
    // The review unmounts on the next render; focus its opener after that
    // render instead of a control inside the removed panel.
    restoreRef.current = true;
    if (apply) answerReview.apply();
    else setAnswerReview(null);
  };

  return {
    capture(): void {
      // Capture before the panel moves focus into itself. A replacement review
      // recaptures unless focus is already inside the panel.
      const opener = activeAnswerReviewOpener();
      if (!answerReview || (opener && !opener.closest(".wm-discovery-answer-review"))) {
        openerRef.current = opener;
      }
    },
    keep: () => close(false),
    apply: () => close(true),
  };
}
