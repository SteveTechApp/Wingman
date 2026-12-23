/**
 * The room-design step a template link asks for.
 *
 * A template's equipment schedule is one step inside its Room design tab, not a
 * separate route. Simplified Discovery links to it by name so "Use this
 * template" opens the schedule rather than the room brief. The address is
 * checked, so an unknown or hand-edited step opens the brief.
 */
export const TEMPLATE_DESIGN_STEP_PARAM = "step";

export type TemplateDesignStep = "brief" | "schedule" | "review";

const templateDesignSteps: readonly TemplateDesignStep[] = ["brief", "schedule", "review"];

export function templateDesignStepFromSearch(search: URLSearchParams | string): TemplateDesignStep | null {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const step = params.get(TEMPLATE_DESIGN_STEP_PARAM);
  return templateDesignSteps.includes(step as TemplateDesignStep) ? step as TemplateDesignStep : null;
}

/** The address with this step on it; the brief is the default, so its name is removed. */
export function templateDesignStepSearch(
  search: URLSearchParams | string,
  step: TemplateDesignStep,
): URLSearchParams {
  const next = new URLSearchParams(search);
  if (step === "brief") next.delete(TEMPLATE_DESIGN_STEP_PARAM);
  else next.set(TEMPLATE_DESIGN_STEP_PARAM, step);
  return next;
}
