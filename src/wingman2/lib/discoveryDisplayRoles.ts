export const DISPLAY_ROLES_QUESTION = "display-roles";

const displayRoles = [
  { value: "zoned-tvs", label: "Zoned TVs for matches and channels", device: "Zoned TV", quantityLabel: "Number of zoned TVs" },
  { value: "menu-signage", label: "Menu boards and digital signage", device: "Menu board / signage display", quantityLabel: "Number of menu boards or signage displays" },
  { value: "main-projector", label: "Main projector", device: "Main projector" },
  { value: "feature-display", label: "Feature flat-panel display", device: "Feature flat-panel display" },
  { value: "operator-displays", label: "Individual operator displays", device: "Operator display", quantityLabel: "Number of operator displays" },
  { value: "status-displays", label: "Shared status and dashboard screens", device: "Shared status display", quantityLabel: "Number of shared status displays" },
  { value: "lcd-wall", label: "LCD video wall", device: "LCD video wall / processor", quantityLabel: "Number of feeds to the LCD wall", wall: "lcd" },
  { value: "led-wall", label: "LED video wall", device: "LED video wall / processor", quantityLabel: "Number of feeds to the LED wall", wall: "led" },
] as const;
type DisplayRole = typeof displayRoles[number];

const sportsRoles = new Set(["zoned-tvs", "menu-signage", "main-projector", "feature-display", "lcd-wall", "led-wall"]);
const operationsRoles = new Set(["operator-displays", "status-displays", "lcd-wall", "led-wall"]);
const operationsRooms = new Set(["energy/control", "corporate/operations", "government/control", "emergency/dispatch", "manufacturing/operations", "transport/operations"]);

export const discoveryDisplayRoleOptions = displayRoles.map(role => ({
  value: role.value,
  label: "wall" in role ? role.label + " for shared viewing" : role.label,
}));
export const displayRoleQuantityField = (id: string) => `display-role-count-${id}`;

export function discoveryDisplayRoleProfile(answers: Record<string, unknown>) {
  const room = `${answers.market}/${answers.environment}`;
  if (room === "hospitality/sports") return "venue";
  if (operationsRooms.has(room)) return "operations";
  if (!answers.environment || answers.environment === "custom-room") {
    if (answers.opportunity === "hospitality" || /\bsports[ -]bar\b/i.test(String(answers["physical-room-type"] ?? ""))) return "venue";
  }
}

export function displayRoleFitsRoom(answers: Record<string, unknown>, role: string) {
  const profile = discoveryDisplayRoleProfile(answers);
  return profile === "venue" ? sportsRoles.has(role) : profile === "operations" && operationsRoles.has(role);
}

export function readDiscoveryDisplayRoles(answers: Record<string, unknown>) {
  const selected = [answers[DISPLAY_ROLES_QUESTION]].flat();
  return displayRoles.filter(role => selected.includes(role.value) && displayRoleFitsRoom(answers, role.value)).map((role: DisplayRole) => {
    const count = "quantityLabel" in role ? Number(answers[displayRoleQuantityField(role.value)]) : 1;
    return {
      ...role,
      quantityLabel: "quantityLabel" in role ? role.quantityLabel : undefined,
      wall: "wall" in role ? role.wall : undefined,
      feeds: Number.isInteger(count) && count >= 1 && count <= 256 ? count : undefined,
    };
  });
}

export function discoveryDisplayRoleLines(answers: Record<string, unknown>) {
  return readDiscoveryDisplayRoles(answers).map(({ label, feeds, quantityLabel, wall }) => {
    if (!quantityLabel) return label;
    if (feeds === undefined) return `${label} — ${wall ? "feed count" : "quantity"} to confirm`;
    return wall ? `${label} — ${feeds} upstream ${feeds === 1 ? "feed" : "feeds"}` : `${label} — ${feeds}`;
  });
}
