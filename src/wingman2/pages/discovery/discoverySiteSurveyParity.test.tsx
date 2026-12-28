import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createBlankProjectTopology } from "../../lib/projectTopology";
import { DiscoveryEssentialCapture } from "./DiscoveryEssentialCapture";
import { DiscoveryExpertBuilder } from "./DiscoveryExpertBuilder";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import type { DiscoveryAnswers } from "./discoveryTypes";

const simpleStatusLabels = [
  "I have added what I know", "A site visit is still needed", "Facilities or the installer will check the site",
];
const expertStatusLabels = [
  "I have added the room details I know", "These details need an onsite check",
  "The facilities or installation team will survey the site",
];
const notApplicableHuddle = [
  "Design coordination and responsibilities", "Overall building construction",
  "Floor type", "Ceiling construction and overhead access", "Electrical capacity and interference",
];

const fixtures: ReadonlyArray<{ name: string; answers: DiscoveryAnswers; notApplicable: string[] }> = [
  {
    name: "huddle room",
    answers: { market: "corporate", environment: "huddle", opportunity: "meeting-room", scale: "single-small-room" },
    notApplicable: notApplicableHuddle,
  },
  {
    name: "incident command room",
    answers: { market: "emergency", environment: "incident", opportunity: "av-over-ip", scale: "single-room" },
    notApplicable: [],
  },
  {
    name: "blank room",
    answers: {},
    notApplicable: [],
  },
  {
    name: "custom room",
    answers: { market: "corporate", environment: "custom-room", opportunity: "meeting-room" },
    notApplicable: [],
  },
];

function siteSurveySnapshot(root: HTMLElement) {
  const conditions = root.querySelector(".wm-site-conditions") as HTMLElement;
  const spaces = root.querySelector(".wm-expert-layout-facts") as HTMLElement;
  const status = root.querySelector(".wm-expert-survey-status") as HTMLElement;
  expect(conditions, "conditions block").not.toBeNull();
  expect(spaces, "spaces block").not.toBeNull();
  expect(status, "status block").not.toBeNull();
  return {
    headings: ["People and spaces", "Room dimensions and seating", "Room and site conditions", "Site survey"]
      .filter(title => within(root).queryByRole("heading", { name: title })),
    spacesFields: Array.from(spaces.querySelectorAll(".wm-room-wizard-fields label"))
      .map(label => label.textContent?.replace(/\s+/g, " ").trim()),
    layoutFeatures: Array.from(spaces.querySelectorAll(".wm-expert-space-features label"))
      .map(label => label.textContent?.trim()),
    dimensionFields: Array.from(root.querySelectorAll(".wm-room-dimensions-fields label, .wm-room-dimensions-capture > label"))
      .map(label => label.textContent?.replace(/\s+/g, " ").trim()),
    conditionsSections: Array.from(conditions.querySelectorAll(".wm-site-conditions-section > summary"))
      .map(summary => summary.textContent?.trim()),
    fields: Array.from(conditions.querySelectorAll(".wm-site-condition")).map(node => ({
      name: (node.querySelector(":scope > strong")?.textContent
        ?? node.querySelector(":scope > label")?.textContent ?? "").trim(),
      notApplicable: node.classList.contains("is-not-applicable"),
      reason: node.querySelector(":scope > p.wm-ui-copy")?.textContent?.trim() ?? "",
    })),
    statusOptions: Array.from(status.querySelectorAll("[data-answer-value]")).map(button => ({
      value: button.getAttribute("data-answer-value"),
      disabled: (button as HTMLButtonElement).disabled,
    })),
  };
}

function statusLabels(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll(".wm-expert-survey-status [data-answer-value]"))
    .map(button => button.textContent?.trim() ?? "");
}

describe("shared virtual site survey", () => {
  it.each(fixtures)("renders the same spaces, dimensions, conditions and status rules for a $name in Simplified and Expert", ({ answers, notApplicable }) => {
    const application = String(answers.opportunity ?? "");
    const resolved = resolveDiscovery(answers, { application });
    const simplified = render(<DiscoveryEssentialCapture
      questions={resolved.questions.filter(question => question.id === "site-survey")}
      answers={answers} notes={{}} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onChanged={vi.fn()} onSave={vi.fn()} onContinue={vi.fn()} onDetails={vi.fn()} />);
    const simplifiedRoot = screen.getByTestId("discovery-brief-question-site-survey");
    const simplifiedSnapshot = siteSurveySnapshot(simplifiedRoot);
    expect(statusLabels(simplifiedRoot)).toEqual(simpleStatusLabels);
    simplified.unmount();

    render(<DiscoveryExpertBuilder questions={resolved.questions} roomProfile={resolved.profile}
      answers={answers} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()}
      onTopologyChange={vi.fn()} onSave={vi.fn()} onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);
    const expertRoot = screen.getByTestId("discovery-expert-builder");
    const expertSnapshot = siteSurveySnapshot(expertRoot);
    expect(statusLabels(expertRoot)).toEqual(expertStatusLabels);

    expect(expertSnapshot).toEqual(simplifiedSnapshot);
    expect(simplifiedSnapshot.headings).toHaveLength(4);
    expect(simplifiedSnapshot.statusOptions).toEqual([
      { value: "site-details-recorded", disabled: true },
      { value: "site-visit-needed", disabled: false },
      { value: "site-visit-by-others", disabled: false },
    ]);
    expect(simplifiedSnapshot.fields.filter(field => field.notApplicable).map(field => field.name)).toEqual(notApplicable);
  });
});
