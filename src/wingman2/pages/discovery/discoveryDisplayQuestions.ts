import { DISPLAY_ROLES_QUESTION, discoveryDisplayRoleOptions } from "../../lib/discoveryDisplayRoles";
import type { DiscoveryQuestion } from "./discoveryTypes";

export const displayRolesQuestion: DiscoveryQuestion = {
  id: DISPLAY_ROLES_QUESTION,
  shortLabel: "Display roles",
  section: "Sources & displays",
  question: "Which displays and viewing areas does this room need?",
  prompt: "Select each display role that applies. Enter quantities you know and leave the others open for confirmation.",
  why: "Zoned displays, signage and a focal output have different source, routing and control requirements.",
  required: true,
  selectionMode: "multiple",
  exclusiveValues: ["unknown-display-roles"],
  capturePlaceholder: "Example: Bar TVs show separate matches, menu boards show scheduled content, and the main projector shows the headline match.",
  options: [...discoveryDisplayRoleOptions, { value: "unknown-display-roles", label: "Not yet confirmed — display mix" }],
};
