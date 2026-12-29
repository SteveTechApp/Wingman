import type { SpecSheet, ShowdownMatch, ShowdownDecision } from "./compareSpecEngine";
import { essentialsLineTiebreak } from "./compareEligibilityFit";

export function rankShowdownMatches(matches: ShowdownMatch[], competitor: SpecSheet, matrixFitBySku: ReadonlyMap<string, number>) {
  const decisionOrder: Record<ShowdownDecision, number> = {
    "confirmed-equivalent": 0,
    "closest-technical-match": 1,
    "architecture-alternative": 2,
  };
  const transportRank = (match: ShowdownMatch): number => {
    const verdict = match.verdicts.find((entry) => entry.field === "transport")?.verdict;
    return verdict === "match" ? 0 : verdict === "similar" ? 1 : verdict === "exceeds" ? 2 : 3;
  };
  // Matrices and presentation switchers use their routed count when the
  // competitor declares routed inputs; other classes use HDMI outputs.
  const outputField =
    (competitor.specClass === "MATRIX" || competitor.specClass === "PRESENTATION") && competitor.routedIn != null
      ? "routedOut"
      : "hdmiOut";
  const outputVerdict = (match: ShowdownMatch) =>
    match.verdicts.find((entry) => entry.field === outputField)?.verdict;

  matches.sort((a, b) => {
    // An audio-only extender carries no video, so a video-only candidate cannot
    // outrank an audio-only extension even when its rating is higher. Keep the
    // video candidates as lower alternatives, but let audio-only products lead.
    if (competitor.audioOnly) {
      const audioOnlyRank = (match: ShowdownMatch): number => (match.sheet.audioOnly ? 0 : 1);
      if (audioOnlyRank(a) !== audioOnlyRank(b)) return audioOnlyRank(a) - audioOnlyRank(b);
    }

    if (competitor.specClass === "CAMERA") {
      const resolutionDistance = (match: ShowdownMatch): number => {
        if (competitor.resolutionRank <= 0) return 0;
        if (match.sheet.resolutionRank <= 0) return 10000;
        if (match.sheet.resolutionRank < competitor.resolutionRank) {
          return 5000 + competitor.resolutionRank - match.sheet.resolutionRank;
        }
        return match.sheet.resolutionRank - competitor.resolutionRank;
      };
      const resolutionDelta = resolutionDistance(a) - resolutionDistance(b);
      if (resolutionDelta !== 0) return resolutionDelta;
      const wantsNdi = /\bndi\b/i.test(`${competitor.name} ${competitor.summary}`);
      const isNdiSheet = (sheet: SpecSheet): boolean => /\bndi\b/i.test(`${sheet.name} ${sheet.sku} ${sheet.summary}`);
      const aNdi = isNdiSheet(a.sheet);
      const bNdi = isNdiSheet(b.sheet);
      if (aNdi !== bNdi) return wantsNdi ? (aNdi ? -1 : 1) : (aNdi ? 1 : -1);
    }
    if (competitor.specClass === "DISTRIBUTION") {
      if (a.gapFields !== b.gapFields) return a.gapFields - b.gapFields;

      const fanout = (sheet: SpecSheet): number | null =>
        sheet.mirroredOut ?? sheet.physicalOut ?? sheet.hdmiOut;
      const fanoutDistance = (match: ShowdownMatch): number => {
        const required = fanout(competitor);
        const offered = fanout(match.sheet);
        if (required == null) return 0;
        if (offered == null || offered < required) return Number.MAX_SAFE_INTEGER;
        return offered - required;
      };
      const fanoutDelta = fanoutDistance(a) - fanoutDistance(b);
      if (fanoutDelta !== 0) return fanoutDelta;

      const resolutionDistance = (match: ShowdownMatch): number => {
        if (competitor.resolutionRank <= 0) return 0;
        if (match.sheet.resolutionRank <= 0) return 10000;
        if (match.sheet.resolutionRank < competitor.resolutionRank) {
          return 5000 + competitor.resolutionRank - match.sheet.resolutionRank;
        }
        return match.sheet.resolutionRank - competitor.resolutionRank;
      };
      const resolutionDelta = resolutionDistance(a) - resolutionDistance(b);
      if (resolutionDelta !== 0) return resolutionDelta;
    }
    if (decisionOrder[a.decision] !== decisionOrder[b.decision]) {
      return decisionOrder[a.decision] - decisionOrder[b.decision];
    }
    if (competitor.specClass === "MATRIX") {
      // Chassis capacity alone does not supply the installed input and output cards.
      const emptyChassis = (m: ShowdownMatch) => /empty.*chassis/i.test(m.sheet.summary);
      if (emptyChassis(a) !== emptyChassis(b)) return emptyChassis(a) ? 1 : -1;
    }
    if (b.rating !== a.rating) return b.rating - a.rating;
    if (a.gapFields !== b.gapFields) return a.gapFields - b.gapFields;
    // An exact transport match outranks a wider transport that merely exceeds
    // it; otherwise a 10GbE candidate with one more comparable field can lead
    // a 1GbE competitor ahead of the matching 1GbE candidate.
    if (transportRank(a) !== transportRank(b)) return transportRank(a) - transportRank(b);
    if (matrixFitBySku.size) {
      const fitDelta = (matrixFitBySku.get(a.sheet.sku) ?? 0) - (matrixFitBySku.get(b.sheet.sku) ?? 0);
      if (fitDelta !== 0) return fitDelta;
    }
    if (competitor.specClass === "EXTENDER" && competitor.distanceM != null) {
      // An equal score can hide an undersized run. Prefer proven reach, then
      // the closest sufficient length and the requested peripheral functions.
      const required = competitor.distanceM;
      const reach = (m: ShowdownMatch) => m.sheet.distanceM != null && m.sheet.distanceM >= required
        ? m.sheet.distanceM - required : Infinity;
      if (reach(a) !== reach(b)) return reach(a) < reach(b) ? -1 : 1;
      const extra = (m: ShowdownMatch) => Number(!competitor.usbRank && Boolean(m.sheet.usbRank))
        + Number(!competitor.audioReturn && Boolean(m.sheet.audioReturn));
      if (extra(a) !== extra(b)) return extra(a) - extra(b);
    }
    if (a.comparableFields !== b.comparableFields) return b.comparableFields - a.comparableFields;
    const linePreference = essentialsLineTiebreak(a.sheet.sku) - essentialsLineTiebreak(b.sheet.sku);
    return linePreference;
  });

  // A missing output reading is not a pass. Within one transport tier, keep a
  // known output gap ahead of an unverified output count; the unverified count
  // shrinks the comparable-field denominator and can otherwise lead on rating.
  // Swap only adjacent same-transport pairs so a wider-transport gap cannot
  // displace a closer transport match.
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = 0; index < matches.length - 1; index += 1) {
      const earlier = matches[index];
      const later = matches[index + 1];
      if (
        transportRank(earlier) === transportRank(later) &&
        outputVerdict(earlier) === "unverified" &&
        outputVerdict(later) === "gap"
      ) {
        matches[index] = later;
        matches[index + 1] = earlier;
        changed = true;
        index += 1;
      }
    }
  }
}
