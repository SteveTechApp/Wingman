export const MAX_RACK_UNITS = 60;
export const RACK_SIDES = { full: "Full width", left: "Left half", right: "Right half" } as const;
export type RackMount = { unit: number; height: number; side: keyof typeof RACK_SIDES };

export function isRackLocation(type: string) {
  return type === "room-rack" || type === "central-rack";
}

export function rackUnitNumber(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_RACK_UNITS ? value : undefined;
}

export function readRackMount(value: unknown): RackMount | undefined {
  if (!value || typeof value !== "object") return undefined;
  const fields = value as Record<string, unknown>;
  const unit = rackUnitNumber(fields.unit);
  const height = rackUnitNumber(fields.height);
  if (!unit || !height) return undefined;
  const side = fields.side;
  return { unit, height, side: side === "left" || side === "right" ? side : "full" };
}
