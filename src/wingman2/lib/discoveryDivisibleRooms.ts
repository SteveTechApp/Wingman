export type DivisibleModeState = {
  id?: string;
  name?: string;
  partitionState?: string;
};

const DIVISIBLE_ROOM_TEXT = /divisible|movable partition|folding partition|operable partition|operable wall|movable wall|room partition|partitioned room|closed[- ]partition|combined[- ]mode|each half|combine rooms/i;

export function hasSeparateAndCombinedModes(operatingModes: readonly DivisibleModeState[] | undefined): boolean {
  const modes = operatingModes ?? [];
  return modes.some(mode => mode.partitionState === "open")
    && modes.some(mode => mode.partitionState === "closed");
}

export function isMultiWayDivisible(operatingModes: readonly DivisibleModeState[] | undefined): boolean {
  const modes = operatingModes ?? [];
  return modes.filter(mode => mode.partitionState === "closed").length > 2
    || modes.length > 3
    || modes.some(mode => /\b(3|three|third)\b|multi/i.test(`${mode.id ?? ""} ${mode.name ?? ""}`));
}

export function isDivisibleRoom({
  environment,
  roomText,
  operatingModes,
}: {
  environment?: unknown;
  roomText?: string;
  operatingModes?: readonly DivisibleModeState[];
}): boolean {
  const environments = Array.isArray(environment) ? environment : [environment];
  return environments.some(value => String(value ?? "").trim().toLowerCase() === "divisible")
    || DIVISIBLE_ROOM_TEXT.test(roomText ?? "")
    || hasSeparateAndCombinedModes(operatingModes);
}
