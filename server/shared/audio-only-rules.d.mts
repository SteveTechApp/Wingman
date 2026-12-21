export function isAudioOnlyTechnology(value: unknown): boolean;
export function isAudioOnlyResolution(value: unknown): boolean;
export function isAudioExtenderText(value: unknown): boolean;
export function isAudioOnlyExtender(values: unknown | unknown[]): boolean;
export function isAudioOnlyProductRecord(value: unknown): boolean;
export function isAudioOnlyCompetitorRecord(value: unknown): boolean;
export const isAudioOnlyProductProfile: typeof isAudioOnlyProductRecord;
export const isAudioOnlyCompetitorProfile: typeof isAudioOnlyCompetitorRecord;
export function competitorProfileIsAudioOnly(profile: unknown): boolean;
export function wyrestormProfileIsAudioOnly(profile: unknown): boolean;
export function audioOnlyRelationshipNotes(
  competitorAudioOnly: boolean,
  wyrestormAudioOnly: boolean,
): { matches: string[]; gaps: string[]; verify: string[]; blockers: string[] };
export function audioOnlySortRank(
  competitorAudioOnly: boolean,
  candidateAudioOnly: boolean,
): number;
