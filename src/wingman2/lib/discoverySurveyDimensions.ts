import { roomDimensions, type RoomDimensions } from "./projectRoomGeometry";

export function discoverySurveyDimensions(answers?: Record<string, string | string[]>, savedSummary?: unknown) {
  const summary = String(savedSummary ?? "").split(" · Room notes:")[0];
  const values = new Map(summary.split(" · ").flatMap((part) => {
    const match = /^(Length|Width|Height):\s*(\d+(?:\.\d+)?)\s*m$/i.exec(part.trim());
    return match ? [[match[1].toLowerCase(), Number(match[2])] as const] : [];
  }));
  const field = (key: string) => {
    const answer = answers?.[`room-${key}`];
    return typeof answer === "string" && answer.trim() ? Number(answer) : values.get(key);
  };
  return roomDimensions({ width: field("width"), depth: field("length"), height: field("height") });
}

export function differentRoomDimensions(a: RoomDimensions | undefined, b: RoomDimensions | undefined) {
  return Boolean(a && b && (a.width !== b.width || a.depth !== b.depth || a.height !== b.height));
}
