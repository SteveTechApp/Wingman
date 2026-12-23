/**
 * Labels for the guided Home and the shell's Help controls.
 *
 * The user guide is printed as the in-app Help page, so the names a rep follows
 * in the guide must match the names the app puts on its controls. The components
 * and `guidedHomeHelpContract.test.ts` import these constants directly so a
 * markup change cannot break the wording contract.
 */

export const GURU_ENTRY_NAME = "Ask Guru";
export const GURU_LAUNCHER_LABEL = "Open Guru technical assistant";
export const GURU_DOCKED_LAUNCHER_LABEL = `${GURU_LAUNCHER_LABEL} — ${GURU_ENTRY_NAME}`;
export const SEE_ALL_PROJECTS_LABEL = "See all projects";

export const NAVIGATION_MENU_LABEL = "Wingman navigation";
export const NAVIGATION_OPEN_LABEL = `Open ${NAVIGATION_MENU_LABEL}`;
export const NAVIGATION_CLOSE_LABEL = `Close ${NAVIGATION_MENU_LABEL}`;

export const HELP_CONTROL_LABEL = "Help";
export const HELP_CONTROL_TITLE = "How Wingman works, step by step";
export const HELP_CONTROL_ARIA_LABEL = `${HELP_CONTROL_LABEL}: ${HELP_CONTROL_TITLE.charAt(0).toLowerCase()}${HELP_CONTROL_TITLE.slice(1)}`;

export const HELP_SECTIONS_LABEL = "Guide sections";

/** Label for the Help page's previous or next section button. */
export function helpSectionNavLabel(direction: "previous" | "next", sectionLabel: string) {
  const action = direction === "previous" ? "Previous" : "Next";
  return `${action}: ${sectionLabel}`;
}
