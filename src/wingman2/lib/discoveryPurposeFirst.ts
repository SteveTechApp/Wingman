export const purposeFirstRooms = [
  { market: "corporate", environment: "huddle", name: "Small meeting room", action: "Hold small meetings", description: "Share a screen or bring remote guests into the room." },
  { market: "hospitality", environment: "sports", name: "Sports bar", action: "Show sports and other content in a bar", description: "Show matches, menus or a main event across the venue." },
] as const;
export type PurposeFirstRoom = typeof purposeFirstRooms[number];

export function purposeFirstRoom(answers?: Record<string, unknown>) {
  return purposeFirstRooms.find(room => room.market === answers?.market && room.environment === answers?.environment);
}
