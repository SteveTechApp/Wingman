import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WhyThisLeadCallout } from "./WhyThisLeadCallout";

describe("WhyThisLeadCallout", () => {
  it("shows only affirmative answers and product evidence when no combination claim applies", () => {
    render(
      <WhyThisLeadCallout
        testId="why-lead"
        variant="finder"
        explanation={{
          sku: "AMP-2120",
          answers: ["No Dante", "Dante by others", "Room audio amplification"],
          matchedAnswers: [],
          matchedTerms: [],
          raisedByCombination: false,
          answersMatchCombination: false,
          combinationTitle: "Room audio amplification with AMP-2120 or AMP-260-DNT",
          evidence: "2 channels at 240 W with built-in DSP.",
        }}
      />,
    );

    const callout = screen.getByTestId("why-lead");
    expect(callout.textContent).toContain("Why this lead");
    expect(callout.textContent).toContain("Your answers (Room audio amplification) match this product’s evidence best.");
    expect(callout.textContent).toContain("Product evidence: 2 channels at 240 W with built-in DSP.");
    expect(callout.textContent).not.toContain("No Dante");
    expect(callout.textContent).not.toContain("Dante by others");
    expect(callout.textContent).not.toContain("documented combination");
  });

  it("suppresses a stale combination claim without a matching answer", () => {
    render(
      <WhyThisLeadCallout
        testId="why-lead"
        variant="recommendation"
        explanation={{
          sku: "NHD-500-TX-V2",
          answers: ["Route sources across a room", "2 displays"],
          matchedAnswers: [],
          matchedTerms: ["networkhd 500"],
          raisedByCombination: true,
          answersMatchCombination: false,
          combinationTitle: "NetworkHD 500 4K60 AV-over-IP over 1GbE",
          evidence: "1 in / 1 out.",
        }}
      />,
    );

    const callout = screen.getByTestId("why-lead");
    expect(callout.textContent).toContain("Room answers (Route sources across a room; 2 displays) match this product’s evidence best.");
    expect(callout.textContent).toContain("Product evidence: 1 in / 1 out.");
    expect(callout.textContent).not.toContain("documented combination");
    expect(callout.textContent).not.toContain("matched these requirement terms");
    expect(callout.textContent).not.toContain("networkhd 500");
  });

  it("shows a matching combination together with the real product evidence", () => {
    render(
      <WhyThisLeadCallout
        testId="why-lead"
        variant="finder"
        explanation={{
          sku: "SW-640L-TX-W",
          answers: ["A WyreStorm USB-C dongle", "No Dante"],
          matchedAnswers: ["A WyreStorm USB-C dongle"],
          matchedTerms: ["dongle"],
          raisedByCombination: true,
          answersMatchCombination: true,
          combinationTitle: "APO-DG2 wireless casting dongle kit",
          evidence: "Accepts 2 HDMI and 2 USB-C video inputs.",
        }}
      />,
    );

    const callout = screen.getByTestId("why-lead");
    expect(callout.textContent).toContain(
      "Your answers (A WyreStorm USB-C dongle) match the documented combination APO-DG2 wireless casting dongle kit.",
    );
    expect(callout.textContent).toContain("Product evidence: Accepts 2 HDMI and 2 USB-C video inputs.");
    expect(callout.textContent).not.toContain("No Dante");
  });

  it("shows the closest product evidence when no affirmative answers remain", () => {
    render(
      <WhyThisLeadCallout
        testId="why-lead"
        variant="recommendation"
        explanation={{
          sku: "MX-0402-MST-V2",
          answers: ["Dante by others", "Video wall out of scope"],
          matchedAnswers: [],
          matchedTerms: [],
          raisedByCombination: false,
          answersMatchCombination: false,
          evidence: "2 HDMI + 2 USB-C inputs.",
        }}
      />,
    );

    const callout = screen.getByTestId("why-lead");
    expect(callout.textContent).toContain("This product has the closest matching product evidence.");
    expect(callout.textContent).toContain("Product evidence: 2 HDMI + 2 USB-C inputs.");
    expect(callout.textContent).not.toContain("Dante by others");
    expect(callout.textContent).not.toContain("out of scope");
  });

  it("does not claim product evidence when none is available", () => {
    render(
      <WhyThisLeadCallout
        testId="why-lead"
        variant="recommendation"
        explanation={{
          sku: "MX-0402-MST-V2",
          answers: [],
          matchedAnswers: [],
          matchedTerms: [],
          raisedByCombination: false,
          answersMatchCombination: false,
        }}
      />,
    );

    const callout = screen.getByTestId("why-lead");
    expect(callout.textContent).toContain("This product is the closest eligible match.");
    expect(callout.textContent).not.toContain("Product evidence:");
    expect(callout.textContent).not.toContain("documented combination");
  });
});
