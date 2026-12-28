import {
  evaluateDiscoveryDecisionIntegrity,
  type DiscoveryDecisionIntegrity,
  type DiscoveryDecisionIssue,
} from "../../lib/discoveryDecisionIntegrity";
import type { RoomDecision } from "../../lib/roomBrief";
import { canonicalDiscoveryQuestions } from "./discoveryQuestionCatalog";
import { isLegacyHiddenQuestion } from "./discoveryQuestions";
import { discoverySiteSurveyApplicability, readDiscoverySiteValue } from "./discoverySiteSurveyRules";
import { deriveDiscoveryRoomDecision } from "./discoveryBriefBuilder";
import { discoveryAnswerSiteChecks } from "./discoverySiteChecks";
import { wmDiscoveryAnswerToText } from "./discoveryAnswerUtils";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";

export type DiscoveryReviewItemKind = "missing-answer" | "contradiction" | "site-check";

/**
 * One item in the shared Discovery review. Every item names the governed
 * question that owns its answer so Simplified, Guided and Expert can offer the
 * same way back to it.
 */
export type DiscoveryReviewItem = {
  id: string;
  kind: DiscoveryReviewItemKind;
  title: string;
  detail: string;
  questionIds: string[];
  ownerQuestionId?: string;
  ownerLabel?: string;
  nextQuestion: string;
};

export type DiscoveryReviewNextQuestion = {
  id: string;
  question: string;
  reason: string;
  source: DiscoveryReviewItemKind;
  ownerQuestionId?: string;
  ownerLabel?: string;
  questionIds?: string[];
};

export type DiscoveryReviewModel = {
  missingAnswers: DiscoveryReviewItem[];
  contradictions: DiscoveryReviewItem[];
  siteChecks: DiscoveryReviewItem[];
  nextQuestions: DiscoveryReviewNextQuestion[];
  canProceedToRecommendation: boolean;
  /** The same room reading the views render, carried from the page. */
  roomDecision?: RoomDecision;
};

export type DiscoveryReviewModelInput = {
  /** Resolved applicable question set. Every view reads the same list. */
  questions: DiscoveryQuestion[];
  answers: DiscoveryAnswers;
  notes?: DiscoveryNotes;
  /** Full visible set scanned for hidden stranded answers. Defaults to questions. */
  strandedQuestions?: DiscoveryQuestion[];
  appliedDefaults?: Partial<DiscoveryAnswers> | null;
  seedProvenance?: { application: string; answers: DiscoveryAnswers } | null;
  /** Decision already derived for the same answers, when a view holds it. */
  roomDecision?: RoomDecision | null;
  /** Integrity result the page already uses for gating and the saved brief. */
  integrity?: DiscoveryDecisionIntegrity;
  /** Additional issues supplied by a view, such as a focused review fixture. */
  issues?: DiscoveryDecisionIssue[];
};

function roomContradictionOwnerIds(line: string): string[] {
  if (/partition|movable/i.test(line) || /space will the AV cover/i.test(line)) return ["scale"];
  if (/How the room is used|what does this room have to do|purpose/i.test(line)) return ["opportunity"];
  if (/seat|occupancy|How many people/i.test(line)) return ["scale", "site-survey"];
  // Check the network question before the display question: its wording also
  // names the screen that shows content from another room.
  if (/network|crosses between rooms|another room|\breach\b/i.test(line)) return ["network-path"];
  if (/screen|display/i.test(line)) return ["display-behaviour"];
  // Do not match the shared "this capture allows" wording on every room line.
  if (/travel into or out of this room|far.?end|\brecord(?:ed|ing)?\b|\bstream(?:ed|ing|s)?\b|camera/i.test(line)) {
    return ["uc-purpose"];
  }
  if (/operator|staffed|Who works the room/i.test(line)) return ["control"];
  return ["scale"];
}

function siteCheckOwnerIds(line: string): string[] {
  if (/stream|encoder|upload|platform|audience/i.test(line)) {
    if (/audience|platform|private network|receiving service/i.test(line)) {
      return ["stream-audience", "stream-feed", "uc-purpose"];
    }
    return ["stream-feed", "uc-purpose"];
  }
  return ["site-survey"];
}

function asQuestion(detail: string): string {
  const clean = detail.trim();
  if (!clean) return "";
  if (clean.endsWith("?")) return clean;
  const withoutEnd = clean.replace(/[.!]+$/g, "");
  const body = withoutEnd.replace(/^(confirm|verify|check|record|measure|validate|review|identify)\s+/i, "");
  return `Can you confirm ${body.charAt(0).toLowerCase()}${body.slice(1)}?`;
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";
}

/**
 * Build the one review and validation reading for a room.
 *
 * The page builds this once from the resolved question set and its integrity
 * result, and hands the same model to Simplified, Guided and Expert. The pure
 * builder is also the fallback for a view rendered on its own, so the four
 * review groups never drift apart: missing answers, contradictions, site
 * checks and the next questions they raise. Each entry carries its owning
 * question id and all candidate question ids for the view's own link.
 */
export function buildDiscoveryReviewModel(input: DiscoveryReviewModelInput): DiscoveryReviewModel {
  const questions = input.questions.filter((question) => !isLegacyHiddenQuestion(question.id));
  const strandedQuestions = (input.strandedQuestions ?? input.questions)
    .filter((question) => !isLegacyHiddenQuestion(question.id));
  const notes = input.notes ?? {};
  const integrity = input.integrity ?? evaluateDiscoveryDecisionIntegrity(
    questions,
    input.answers,
    notes,
    strandedQuestions,
    input.appliedDefaults ?? null,
    input.seedProvenance ?? null,
  );
  const roomDecision = input.roomDecision === undefined
    ? deriveDiscoveryRoomDecision(input.answers)
    : input.roomDecision ?? undefined;

  const questionById = new Map<string, DiscoveryQuestion>();
  for (const question of canonicalDiscoveryQuestions) questionById.set(question.id, question);
  for (const question of input.questions) questionById.set(question.id, question);

  const visibleQuestionIds = new Set(questions.map((question) => question.id));
  const ownerFor = (questionIds: string[]): Pick<DiscoveryReviewItem, "ownerQuestionId" | "ownerLabel"> => {
    const ids = questionIds.filter(Boolean);
    const ownerId = ids.find((id) => visibleQuestionIds.has(id)) ?? ids[0];
    if (!ownerId) return {};
    return {
      ownerQuestionId: ownerId,
      ownerLabel: questionById.get(ownerId)?.shortLabel ?? ownerId,
    };
  };

  // Explicit issues (for example a focused view fixture) win over generated
  // issues for the same question scope. Within each source, keep distinct
  // issues even when they share a question set; only exact repeats merge.
  const scopeKey = (issue: DiscoveryDecisionIssue) =>
    `${issue.kind}|${[...issue.questionIds].sort().join(",")}`;
  const contentKey = (issue: DiscoveryDecisionIssue) =>
    `${scopeKey(issue)}|${issue.title}|${issue.detail}|${issue.followUpQuestion}`;
  const suppliedIssues = input.issues ?? [];
  const suppliedScopes = new Set(suppliedIssues.map(scopeKey));
  const seenIssueContent = new Set<string>();
  const rawIssues: DiscoveryDecisionIssue[] = [];
  for (const [issue, supplied] of [
    ...suppliedIssues.map((issue) => [issue, true] as const),
    ...integrity.issues.map((issue) => [issue, false] as const),
  ]) {
    if (!supplied && suppliedScopes.has(scopeKey(issue))) continue;
    const key = contentKey(issue);
    if (seenIssueContent.has(key)) continue;
    seenIssueContent.add(key);
    rawIssues.push(issue);
  }

  const itemForIssue = (issue: DiscoveryDecisionIssue, index: number): DiscoveryReviewItem => {
    const kind: DiscoveryReviewItemKind = issue.kind === "underspecified" ? "missing-answer" : "contradiction";
    const owner = ownerFor(issue.questionIds);
    return {
      id: `${issue.kind}-${issue.questionIds.join("-") || index}-${slug(issue.title)}`,
      kind,
      title: issue.title,
      detail: issue.detail,
      questionIds: [...issue.questionIds],
      ...owner,
      nextQuestion: issue.followUpQuestion || asQuestion(issue.title),
    };
  };

  const issueItems = rawIssues.map(itemForIssue);
  const missingAnswers = issueItems.filter((item) => item.kind === "missing-answer");
  const issueContradictions = issueItems.filter((item) => item.kind === "contradiction");
  const contradictions = [...issueContradictions];

  for (const [index, line] of (roomDecision?.contradictions ?? []).entries()) {
    const detail = line.trim();
    if (!detail || contradictions.some((item) => item.detail === detail)) continue;
    const ownerIds = roomContradictionOwnerIds(detail);
    const owner = ownerFor(ownerIds);
    contradictions.push({
      id: `room-decision-contradiction-${index}-${slug(detail)}`,
      kind: "contradiction",
      title: "Answer does not fit the room decision",
      detail,
      questionIds: ownerIds,
      ...owner,
      nextQuestion: "Which room answer should change so the room decision fits every recorded fact?",
    });
  }

  const siteChecks: DiscoveryReviewItem[] = [];
  const addSiteCheck = (item: Omit<DiscoveryReviewItem, "kind">) => {
    const detail = item.detail.trim();
    if (!detail || siteChecks.some((existing) => existing.detail === detail)) return;
    siteChecks.push({ ...item, detail, kind: "site-check" });
  };

  for (const [index, line] of (roomDecision?.verifyOnSite ?? []).entries()) {
    const detail = line.trim();
    if (!detail) continue;
    const ownerIds = siteCheckOwnerIds(detail);
    const owner = ownerFor(ownerIds);
    addSiteCheck({
      id: `room-site-check-${index}-${slug(detail)}`,
      title: "Site check",
      detail,
      questionIds: ownerIds,
      ...owner,
      nextQuestion: asQuestion(detail),
    });
  }

  const hasSiteSurvey = questions.some((question) => question.id === "site-survey")
    || Boolean(wmDiscoveryAnswerToText(input.answers["site-survey"]).trim());
  if (hasSiteSurvey) {
    const applicability = discoverySiteSurveyApplicability(input.answers);
    const missingSiteLabels = applicability.fields
      .filter(({ field, applies }) => {
        if (!applies) return false;
        const value = readDiscoverySiteValue(input.answers[field.id]);
        return value.status === "empty" || value.status === "unknown"
          || /to confirm during the site survey/i.test(value.raw);
      })
      .map(({ field }) => field.label);
    if (missingSiteLabels.length) {
      const owner = ownerFor(["site-survey"]);
      addSiteCheck({
        id: "site-survey-open-fields",
        title: "Site survey details to confirm",
        detail: `Confirm these site details during the site survey: ${missingSiteLabels.join("; ")}.`,
        questionIds: ["site-survey"],
        ...owner,
        nextQuestion: "Who will confirm the open site details during the site survey?",
      });
    }
  }

  for (const check of discoveryAnswerSiteChecks(input.answers)) {
    addSiteCheck({
      id: check.id,
      title: check.title,
      detail: check.detail,
      questionIds: check.questionIds,
      ...ownerFor(check.questionIds),
      nextQuestion: check.nextQuestion,
    });
  }

  const nextQuestions: DiscoveryReviewNextQuestion[] = [];
  const seenNextQuestions = new Set<string>();
  const addNextQuestion = (item: DiscoveryReviewItem) => {
    const question = item.nextQuestion.trim();
    if (!question) return;
    const key = `${item.ownerQuestionId ?? ""}|${question.toLowerCase().replace(/\s+/g, " ")}`;
    if (seenNextQuestions.has(key)) return;
    seenNextQuestions.add(key);
    nextQuestions.push({
      id: `${item.id}-next`,
      question,
      reason: item.title,
      source: item.kind,
      ...(item.ownerQuestionId ? { ownerQuestionId: item.ownerQuestionId } : {}),
      ...(item.ownerLabel ? { ownerLabel: item.ownerLabel } : {}),
      ...(item.questionIds.length ? { questionIds: [...item.questionIds] } : {}),
    });
  };
  for (const item of issueItems) addNextQuestion(item);
  for (const item of contradictions.slice(issueContradictions.length)) addNextQuestion(item);
  for (const item of siteChecks) addNextQuestion(item);

  return {
    missingAnswers,
    contradictions,
    siteChecks,
    nextQuestions,
    canProceedToRecommendation: integrity.canProceedToRecommendation,
    ...(roomDecision ? { roomDecision } : {}),
  };
}

/** Total open items across the three review groups shown in the shared panel. */
export function countDiscoveryReviewItems(
  model: Pick<DiscoveryReviewModel, "missingAnswers" | "contradictions" | "siteChecks">,
): number {
  return model.missingAnswers.length + model.contradictions.length + model.siteChecks.length;
}
