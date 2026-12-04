import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  answerReviewFallbackProps,
  useAnswerReviewFocus,
} from "./useAnswerReviewFocus";

function ReplacementHarness() {
  const [review, setReview] = useState<{ advice: string[]; apply: () => void } | null>(null);
  const focus = useAnswerReviewFocus(review, setReview);

  return (
    <div>
      {!review && (
        <button
          type="button"
          onClick={() => {
            focus.capture();
            setReview({ advice: ["The answer changes"], apply: () => {} });
          }}
        >
          Open review
        </button>
      )}
      {review ? (
        <button type="button" onClick={focus.keep}>Keep</button>
      ) : (
        <h2 {...answerReviewFallbackProps} tabIndex={-1}>Current heading</h2>
      )}
    </div>
  );
}

describe("useAnswerReviewFocus", () => {
  it("restores a replaced opener to the marked heading", () => {
    render(<ReplacementHarness />);

    const opener = screen.getByRole("button", { name: "Open review" });
    opener.focus();
    expect(opener).toHaveFocus();
    fireEvent.click(opener);

    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(screen.getByRole("heading", { name: "Current heading" })).toHaveFocus();
  });
});