import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";

export function wmDiscoveryIsUnifiedCommsDetailQuestion(step: DiscoveryQuestion): boolean {
  if (step.id === "uc-purpose") return false;

  const optionalSection = String(
    (step as DiscoveryQuestion & { section?: string }).section ?? "",
  ).toLowerCase();
  const identity = `${step.id} ${step.shortLabel}`.toLowerCase();

  return (
    optionalSection.includes("unified communications") ||
    /(^|[-_ ])(camera|microphone|capture)([-_ ]|$)/.test(identity) ||
    /^uc[-_]/.test(step.id.toLowerCase())
  );
}

export function wmDiscoveryFilterUnifiedCommsQuestions(
  questions: DiscoveryQuestion[],
  answers: DiscoveryAnswers,
): DiscoveryQuestion[] {
  const selectedWorkflows = [answers["uc-purpose"]].flat().map(String).filter(Boolean);

  return questions.filter((step) => {
    if (selectedWorkflows.includes("no-uc")) {
      return step.id === "usb-peripheral-operation" || !wmDiscoveryIsUnifiedCommsDetailQuestion(step);
    }

    if (step.id === "mtr-av-integration") {
      return selectedWorkflows.some(value => value === "video-conferencing" || value === "conferencing-recording");
    }

    return true;
  });
}
