import type { WingmanProductProfile } from "./productClassificationTypes";
import { networkHdFamily } from "./productChainValidation";
import { affirmativeRequirementLabels, keywordMatches } from "./solutionKeywordMatching";
import type { SolutionRankingInfluence } from "./wyrestormSolutionKnowledge";

export type LeadRankingCandidateProfile = Partial<Pick<
  WingmanProductProfile,
  "inputCount" | "outputCount" | "distanceMeters" | "productClass"
>> & {
  features?: Partial<WingmanProductProfile["features"]>;
};

export type LeadRankingCandidate = {
  sku: string;
  profile?: LeadRankingCandidateProfile;
  warningReasons?: readonly string[];
  /** Product evidence sentences, such as port counts, reach or limits. */
  evidence?: string;
  /** Documented combination that raised this SKU, when one matched. */
  combination?: SolutionRankingInfluence;
};

export type LeadRankingExplanation = {
  sku: string;
  /** Short room or Finder answers considered for the lead. */
  answers: string[];
  /** The subset of answers that matched the combination terms, if any. */
  matchedAnswers: string[];
  /** Requirement terms that matched the documented combination. */
  matchedTerms: string[];
  raisedByCombination: boolean;
  /** True when at least one named answer matched the combination terms. */
  answersMatchCombination: boolean;
  combinationTitle?: string;
  /** Lead product evidence line shown with the explanation when available. */
  evidence?: string;
  next?: {
    sku: string;
    tradeOff: string;
  };
};

type LeadDifferenceCategory = "inputs" | "outputs" | "reach";

type LeadDifference = {
  text: string;
  category?: LeadDifferenceCategory;
};

const LEAD_FEATURE_LABELS: ReadonlyArray<readonly [keyof WingmanProductProfile["features"], string]> = [
  ["wirelessCasting", "wireless sharing"],
  ["mst", "USB-C MST"],
  ["multiview", "multiview"],
  ["videoWall", "video wall"],
  ["seamless", "seamless switching"],
  ["kvm", "USB KVM"],
  ["usb3", "USB 3.x"],
  ["usb2", "USB 2.0"],
  ["dante", "Dante audio"],
  ["dsp", "audio DSP"],
  ["hdbaset3", "HDBaseT 3.0"],
  ["hdbaset", "HDBaseT"],
  ["network10g", "10GbE AV"],
  ["network1g", "1GbE AV"],
  ["audioDeEmbed", "audio de-embed"],
  ["audioEmbed", "audio embedding"],
  ["relay", "relay control"],
  ["rs232", "RS-232 control"],
  ["ir", "IR control"],
  ["telnet", "Telnet control"],
  ["ipControl", "IP control"],
  ["scaling", "scaling"],
  ["phantomPower", "phantom power"],
];

const PRODUCT_CLASS_LABELS: Readonly<Record<string, string>> = {
  "distribution-amplifier": "distribution amplifier",
  "signal-extender-kit": "extender kit",
  transmitter: "transmitter",
  receiver: "receiver",
  "avoip-encoder": "AV-over-IP encoder",
  "avoip-decoder": "AV-over-IP decoder",
  "avoip-transceiver": "AV-over-IP transceiver",
  "matrix-switch": "matrix switcher",
  "presentation-switcher": "presentation switcher",
  "hdmi-switcher": "HDMI switcher",
  "uc-room-core": "UC room core",
  "wireless-presentation": "wireless presentation system",
  camera: "camera",
  "camera-bridge": "camera bridge",
  "video-wall-processor": "video wall processor",
  "multiview-processor": "multiview processor",
  "audio-amplifier": "audio amplifier",
  "audio-dsp": "audio DSP",
  "control-interface": "control interface",
  cable: "cable",
  accessory: "accessory",
  "software-service": "software service",
};

function cleanText(value: string | undefined): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function countPhrase(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function leadSentences(value: string | undefined): string[] {
  return cleanText(value).split(/(?<=[.!?])\s+/).filter(Boolean);
}

function leadLabel(value: string): string {
  const compact = value.replace(/\s+/g, " ").trim();
  return compact.length > 96 ? `${compact.slice(0, 93).trimEnd()}…` : compact;
}

function leadLabelMatchesTerms(label: string, terms: readonly string[]): boolean {
  const lower = label.toLowerCase();
  const compact = lower.replace(/[^a-z0-9]/g, "");
  return terms.some((term) => keywordMatches(term.toLowerCase(), lower, compact) !== "none");
}

function selectLeadAnswers(
  answerLabels: readonly string[],
  terms: readonly string[],
): { answers: string[]; matchedAnswers: string[] } {
  const unique: string[] = [];
  for (const raw of affirmativeRequirementLabels(answerLabels)) {
    const label = leadLabel(raw);
    if (label && !unique.some((entry) => entry.toLowerCase() === label.toLowerCase())) unique.push(label);
  }
  const matched = unique.filter((label) => leadLabelMatchesTerms(label, terms));
  const answers = [...matched, ...unique.filter((label) => !matched.includes(label))].slice(0, 2);
  return { answers, matchedAnswers: matched.slice(0, 2) };
}

function leadEvidenceLine(value: string | undefined): string | undefined {
  const sentence = leadSentences(value)[0];
  return sentence ? leadLabel(sentence) : undefined;
}

type PresentationInputs = { hdmi: number; usbC: number };

function presentationInputs(evidence: string | undefined): PresentationInputs | undefined {
  const match = cleanText(evidence)
    .match(/\b(\d+)\s+HDMI(?:\s+and\s+(\d+)\s+USB-C)?\s+(?:video\s+)?inputs?\b/i);
  if (!match) return undefined;
  return { hdmi: Number(match[1]), usbC: match[2] ? Number(match[2]) : 0 };
}

function presentationOutputs(evidence: string | undefined): number | undefined {
  const match = cleanText(evidence)
    .match(/\b(\d+)\s+(?:local\s+)?HDMI\s+(?:display\s+)?outputs?\b/i);
  return match ? Number(match[1]) : undefined;
}

function inputPhrase(counts: PresentationInputs): string {
  const parts: string[] = [];
  if (counts.hdmi > 0) parts.push(countPhrase(counts.hdmi, "HDMI input"));
  if (counts.usbC > 0) parts.push(countPhrase(counts.usbC, "USB-C input"));
  return parts.join(" and ");
}

function leadProfileDifference(
  count: number | null | undefined,
  otherCount: number | null | undefined,
  noun: string,
  category: LeadDifferenceCategory,
): LeadDifference | undefined {
  if (count == null || otherCount == null || count === otherCount) return undefined;
  return { text: `offers ${countPhrase(count, noun)} instead of ${otherCount}`, category };
}

function leadPortDifference(
  candidate: LeadRankingCandidate,
  other: LeadRankingCandidate,
  kind: "inputs" | "outputs",
): LeadDifference | undefined {
  if (kind === "outputs") {
    const outputs = presentationOutputs(candidate.evidence);
    const otherOutputs = presentationOutputs(other.evidence);
    if (outputs !== undefined && otherOutputs !== undefined) {
      if (outputs === otherOutputs) return undefined;
      return {
        text: `offers ${countPhrase(outputs, "HDMI display output")} instead of ${otherOutputs}`,
        category: "outputs",
      };
    }
    return leadProfileDifference(candidate.profile?.outputCount, other.profile?.outputCount, "output", "outputs");
  }
  const inputs = presentationInputs(candidate.evidence);
  const otherInputs = presentationInputs(other.evidence);
  if (inputs && otherInputs) {
    if (inputs.hdmi === otherInputs.hdmi && inputs.usbC === otherInputs.usbC) return undefined;
    return {
      text: inputs.usbC === otherInputs.usbC
        ? `offers ${countPhrase(inputs.hdmi, "HDMI input")} instead of ${otherInputs.hdmi}`
        : `offers ${inputPhrase(inputs)} instead of ${otherInputs.hdmi} HDMI and ${otherInputs.usbC} USB-C`,
      category: "inputs",
    };
  }
  return leadProfileDifference(candidate.profile?.inputCount, other.profile?.inputCount, "input", "inputs");
}

function leadReachDifference(candidate: LeadRankingCandidate, other: LeadRankingCandidate): LeadDifference | undefined {
  const reach = candidate.profile?.distanceMeters ?? null;
  const otherReach = other.profile?.distanceMeters ?? null;
  if (reach === null || otherReach === null || reach === otherReach) return undefined;
  return { text: `reaches ${reach} m instead of ${otherReach} m`, category: "reach" };
}

function leadFeatureDifference(candidate: LeadRankingCandidate, other: LeadRankingCandidate): LeadDifference | undefined {
  const features = LEAD_FEATURE_LABELS
    .filter(([key]) => Boolean(candidate.profile?.features?.[key]) && !other.profile?.features?.[key])
    .map(([, label]) => label);
  return features.length ? { text: `adds ${features.slice(0, 2).join(" and ")}` } : undefined;
}

function leadDifferences(candidate: LeadRankingCandidate, other: LeadRankingCandidate): LeadDifference[] {
  return [
    leadPortDifference(candidate, other, "inputs"),
    leadPortDifference(candidate, other, "outputs"),
    leadReachDifference(candidate, other),
    leadFeatureDifference(candidate, other),
  ].filter((difference): difference is LeadDifference => difference !== undefined);
}

function leadDifferenceText(parts: readonly LeadDifference[]): string {
  return parts.slice(0, 2).map((part) => part.text).join(" and ");
}

function leadProductClassLabel(value: string): string {
  return PRODUCT_CLASS_LABELS[value] ?? value.replace(/[-_]+/g, " ").toLowerCase();
}

function leadClassDifference(lead: LeadRankingCandidate, next: LeadRankingCandidate): string | undefined {
  const leadClass = lead.profile?.productClass;
  const nextClass = next.profile?.productClass;
  if (!leadClass || !nextClass || leadClass === nextClass || leadClass === "unknown" || nextClass === "unknown") {
    return undefined;
  }
  return `The next alternative is a different product role (${leadProductClassLabel(nextClass)}); the lead is the ${leadProductClassLabel(leadClass)}.`;
}

function leadCaution(candidate: LeadRankingCandidate): string | undefined {
  const warning = (candidate.warningReasons ?? []).map((item) => item.trim()).find(Boolean);
  if (warning) return warning;
  return leadSentences(candidate.evidence).find((sentence) =>
    /\b(?:verify|confirm|check|limited to|does not confirm|conflicting)\b/i.test(sentence),
  );
}

function leadCautionClause(caution: string): string {
  const clean = caution.trim().replace(/[.!?]+$/, "");
  if (/^(?:verify|confirm|check)\b/i.test(clean)) {
    return `its record asks you to ${clean.charAt(0).toLowerCase()}${clean.slice(1)}`;
  }
  return `its record notes: ${clean}`;
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function leadTradeOff(lead: LeadRankingCandidate, next: LeadRankingCandidate): string {
  const leadFamily = networkHdFamily(lead.sku);
  const nextFamily = networkHdFamily(next.sku);
  if (leadFamily && nextFamily && leadFamily !== nextFamily) {
    return `It is a NetworkHD ${nextFamily} product, so do not mix it with the NetworkHD ${leadFamily} system.`;
  }
  const classDifference = leadClassDifference(lead, next);
  if (classDifference) return classDifference;

  const nextDifferences = leadDifferences(next, lead);
  const nextCategories = new Set(
    nextDifferences
      .map((difference) => difference.category)
      .filter((category): category is LeadDifferenceCategory => category !== undefined),
  );
  const leadOnlyDifferences = leadDifferences(lead, next).filter((difference) =>
    !difference.category || !nextCategories.has(difference.category)
  );
  const nextPhrase = leadDifferenceText(nextDifferences);
  const leadPhrase = leadDifferenceText(leadOnlyDifferences);
  const caution = leadCaution(next);
  const cautionClause = caution ? leadCautionClause(caution) : undefined;

  if (nextPhrase) {
    if (cautionClause) return `It ${nextPhrase}, but ${cautionClause}.`;
    if (leadPhrase) return `It ${nextPhrase}, but the lead ${leadPhrase}.`;
    return `It ${nextPhrase}, but it ranks lower for your answers.`;
  }
  if (cautionClause) {
    return leadPhrase
      ? `The lead ${leadPhrase}, but ${cautionClause}.`
      : `${capitalize(cautionClause)}.`;
  }
  if (leadPhrase) return `It has fewer documented capabilities than the lead: the lead ${leadPhrase}.`;
  return "It also fits your answers, but it ranks lower for these answers.";
}

/**
 * Short explanation for the lead product: the answers and documented
 * combination that raised it, plus the main trade-off with the next match.
 */
export function explainLeadRanking(input: {
  lead: LeadRankingCandidate;
  next?: LeadRankingCandidate;
  answerLabels: readonly string[];
}): LeadRankingExplanation {
  const lead = input.lead;
  const terms = [
    ...(lead.combination?.matchedTerms ?? []),
    ...(lead.combination?.matchedHints ?? []),
  ];
  const selected = selectLeadAnswers(input.answerLabels, terms);
  // A documented combination is a claim about captured answers. Suppress it
  // when no affirmative captured answer supports it, and fall back to product
  // evidence instead of showing unmatched requirement terms.
  const answersMatchCombination = Boolean(lead.combination && lead.combination.boost > 0 && selected.matchedAnswers.length > 0);
  const raisedByCombination = answersMatchCombination;
  const matchedTerms = raisedByCombination
    ? Array.from(new Map(terms
      .map((term) => cleanText(term))
      .filter((term) => term && selected.matchedAnswers.some((answer) => leadLabelMatchesTerms(answer, [term])))
      .map((term) => [term.toLowerCase(), term])).values()).slice(0, 4)
    : [];
  const evidence = leadEvidenceLine(lead.evidence);
  return {
    sku: lead.sku,
    answers: selected.answers,
    matchedAnswers: raisedByCombination ? selected.matchedAnswers : [],
    matchedTerms,
    raisedByCombination,
    answersMatchCombination,
    ...(raisedByCombination && lead.combination ? { combinationTitle: lead.combination.combinationTitle } : {}),
    ...(evidence ? { evidence } : {}),
    ...(input.next ? { next: { sku: input.next.sku, tradeOff: leadTradeOff(lead, input.next) } } : {}),
  };
}
