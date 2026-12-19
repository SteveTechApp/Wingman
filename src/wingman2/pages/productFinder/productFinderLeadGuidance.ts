import { explainLeadRanking } from "../../lib/leadRankingExplanation";
import { affirmativeRequirementText } from "../../lib/solutionKeywordMatching";
import { guidanceForSku, guidanceForSystem } from "../../lib/wyrestormSolutionKnowledge";
import { readMatrixCount } from "./productFinderMatrix";
import type { recommendPresentationSystem } from "./productFinderPresentation";
import type { RankedFinderProduct } from "./productFinderRanking";
import type { FinderWorkflowQuestion } from "./productFinderWorkflows";

type PresentationSystem = NonNullable<ReturnType<typeof recommendPresentationSystem>>;

type FinderLeadGuidanceInput = {
  lead: RankedFinderProduct | undefined;
  next: RankedFinderProduct | undefined;
  system: PresentationSystem | undefined;
  needLabel: string;
  workflowQuestions: FinderWorkflowQuestion[];
  workflowAnswers: Record<string, string>;
  workflowSummary: string[];
  splitterRequirements: string[];
  groupRequirements: string[];
  connectionLabels: string[];
};

export function buildFinderLeadGuidance({
  lead,
  next,
  system,
  needLabel,
  workflowQuestions,
  workflowAnswers,
  workflowSummary,
  splitterRequirements,
  groupRequirements,
  connectionLabels,
}: FinderLeadGuidanceInput) {
  const workflowAnswerLabels = workflowQuestions.flatMap((question) => {
    const answer = workflowAnswers[question.id];
    const optionLabel = question.options.find((option) => option.id === answer)?.label;
    if (!optionLabel) return [];
    if (question.id === "presentation-wired-sources") return [`${optionLabel} wired sources`];
    if (question.id === "presentation-usbc-sources") return [`${optionLabel} USB-C sources`];
    return [optionLabel];
  });
  const guidanceText = affirmativeRequirementText([
    needLabel,
    ...workflowSummary,
    ...splitterRequirements,
    ...groupRequirements,
    ...connectionLabels,
  ]);
  const leadGuidance = lead ? guidanceForSku(lead.sku, { requirementText: guidanceText }) : undefined;
  const systemGuidance = system
    ? guidanceForSystem([system.sku, ...system.companions.map((companion) => companion.sku)], { requirementText: guidanceText })
    : undefined;
  const leadEvidence = (candidate: RankedFinderProduct | undefined) => {
    if (!candidate) return undefined;
    const specific = candidate.presentationEvidence ?? candidate.extensionMode
      ?? (candidate.splitterCapabilities.length ? candidate.splitterCapabilities.join(". ") : undefined);
    if (specific) return specific;
    const spec = candidate.profile.specEvidence;
    const usb = spec.usb ? (/^usb\b/i.test(spec.usb) ? spec.usb : `USB ${spec.usb}`) : null;
    const parts = [spec.io, usb, spec.reach].filter(Boolean);
    return parts.length ? parts.join(". ") : undefined;
  };
  const leadExplanation = lead
    ? explainLeadRanking({
        lead: {
          sku: lead.sku,
          profile: lead.profile,
          warningReasons: lead.warningReasons,
          evidence: leadEvidence(lead),
          combination: lead.solutionInfluence,
        },
        next: next
          ? {
              sku: next.sku,
              profile: next.profile,
              warningReasons: next.warningReasons,
              evidence: leadEvidence(next),
              combination: next.solutionInfluence,
            }
          : undefined,
        answerLabels: [
          ...workflowAnswerLabels,
          ...workflowQuestions.flatMap((question) => (question.counts ?? []).flatMap(({ id, label }) => {
            const count = readMatrixCount(workflowAnswers[id]);
            return count ? [`${label} ${count}`] : [];
          })),
          ...splitterRequirements,
          ...groupRequirements,
          ...connectionLabels,
        ],
      })
    : undefined;
  return { leadGuidance, systemGuidance, leadExplanation };
}
