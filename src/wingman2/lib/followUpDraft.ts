/**
 * Follow-up draft — a short customer message built from the saved project.
 *
 * Reads the saved room decision, selected products, open checks and the
 * proposal's next action. Every open check is written as a question so a detail
 * that is still being verified is never stated as a fact.
 */
import type { StoredProductSelection, StoredProject } from "../data/projectStore";

const PLACEHOLDER_SKU = /^(?:BY-OTHERS|TBC-|CABLE-INFRA|NETWORK-INFRA|SPEAKER-REQ)/i;

function clean(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function lowerFirstWord(text: string): string {
  const firstWord = text.split(/\s+/)[0] ?? "";
  // Keep acronyms such as USB and AV as written.
  if (/^[A-Z0-9]{2,}/.test(firstWord)) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function stripEnd(text: string): string {
  return text.replace(/[.;:,]+$/g, "").trim();
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const text = clean(value);
    if (!text) continue;
    const key = text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
}

/**
 * Checks written for the rep's own review, not for the customer. They stay in
 * the proposal and the recommendation panel; the follow-up draft leaves them out
 * rather than turning them into customer questions.
 */
function isInternalCheck(value: string): boolean {
  const text = clean(value);
  if (!text) return true;
  if (/^(?:dependency check|product-family caution|product-family score|technical evidence required)\b/i.test(text)) {
    return true;
  }
  if (/^(?:do not|don['’]t|never|avoid)\b/i.test(text)) return true;
  if (/^(?:validate|verify|check|confirm)\b.*\b(?:datasheet|datasheets|lifecycle|firmware)\b/i.test(text)) {
    return true;
  }
  return false;
}

/**
 * Split a check that carries more than one sentence into separate checks so
 * each one becomes its own question.
 */
function splitCheckSentences(value: string): string[] {
  const text = clean(value);
  if (!text) return [];
  const parts: string[] = [];
  let start = 0;
  for (let index = 0; index < text.length - 1; index += 1) {
    if (/[.!?]/.test(text[index]) && /\s/.test(text[index + 1])) {
      const rest = text.slice(index + 2);
      if (/^[A-Z0-9“"'(]/.test(rest)) {
        parts.push(text.slice(start, index + 1).trim());
        start = index + 2;
      }
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

function questionForVerb(verb: string, rest: string): string {
  const object = rest.replace(/^[\s,:–—-]+/, "").trim();
  if (!object) return "";
  if (
    /^(?:confirm|clarify|answer|advise|provide|share|add|classify|supply|select|measure|list|name|contact|ask|identify|document|mark|flag|test)$/.test(
      verb,
    )
  ) {
    return `Can you ${verb} ${object}?`;
  }
  if (verb === "ensure") return `Can we confirm ${object}?`;
  return `Can we ${verb} ${object}?`;
}

/**
 * Turn one saved check into a question. An instruction such as "Confirm the
 * cable distance" becomes "Can you confirm the cable distance?", and a noun
 * phrase such as "USB host ownership" becomes "Can you confirm USB host
 * ownership?".
 */
export function toFollowUpQuestion(value: string): string {
  let text = clean(value).replace(/^[-•*]\s*/, "");
  if (!text) return "";
  text = text.replace(/[.;:]+$/g, "").trim();
  if (!text) return "";
  text = text.replace(/^please\s+/i, "").trim();
  if (!text) return "";
  if (isInternalCheck(text)) return "";

  if (/\?$/.test(text)) return capitalise(text);

  if (/^(?:what|which|where|when|who|whom|whose|why|how|do|does|did|can|could|is|are|was|were|will|would|should|shall|has|have|had)\b/i.test(text)) {
    return `${capitalise(text)}?`;
  }

  const imperative = text.match(
    /^(validate|verify|check|review|confirm|clarify|answer|agree|ensure|define|provide|share|record|decide|advise|add|classify|schedule|measure|select|count|size|route|include|supply|list|name|test|contact|ask|discuss|plan|prepare|complete|resolve|finalise|finalize|compare|identify|document|mark|flag|update|extend|reduce|remove|replace|use|cover|install|set|issue|deliver)\b[\s,:–—-]*(.*)$/i,
  );
  if (imperative) {
    return questionForVerb(imperative[1].toLowerCase(), imperative[2]);
  }

  const leadingClause = text.match(/^(.+?),\s+(confirm|validate|verify|check|review)\b\s*(.+)$/i);
  if (leadingClause) {
    const verb = leadingClause[2].toLowerCase();
    const question = questionForVerb(verb, leadingClause[3]);
    if (!question) return "";
    return `${leadingClause[1]}, ${lowerFirstWord(question)}`;
  }

  if (/^(?:whether|if)\b/i.test(text)) return `Can you confirm ${lowerFirstWord(text)}?`;
  if (/^(?:the|this|that|these|those|there|it)\b/i.test(text)) {
    return `Can you confirm that ${lowerFirstWord(text)}?`;
  }
  return `Can you confirm ${lowerFirstWord(text)}?`;
}

function recommendationEvidenceFor(project: StoredProject): Array<NonNullable<StoredProject["recommendationEvidence"]>> {
  return [project.recommendationEvidence, project.discoveryBrief?.recommendationEvidence].filter(
    (item): item is NonNullable<StoredProject["recommendationEvidence"]> => Boolean(item),
  );
}

/**
 * The open checks carried by the saved project, each written as a question.
 * Deduplicated so the same check from two sources is asked once.
 */
export function followUpOpenQuestions(project: StoredProject): string[] {
  const roomDecision = project.discoveryBrief?.roomDecision;
  const evidence = recommendationEvidenceFor(project);
  const raw: Array<string | undefined> = [
    ...(roomDecision?.verifyOnSite ?? []),
    ...(roomDecision?.unresolved?.length ? ["Confirm which room type fits best."] : []),
    ...(project.discoveryBrief?.missingInformation ?? []),
    ...evidence.flatMap((item) => item.missingInformation ?? []),
    ...evidence.flatMap((item) => item.quoteChecks ?? []),
    ...evidence.map((item) => item.nextBestQuestion),
    project.discoveryBrief?.nextBestQuestion,
    ...(project.proposal?.governedDependencies ?? []).map((item) => item.validationQuestion),
  ];

  const questions: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const text = clean(item);
    if (!text || isInternalCheck(text)) continue;
    for (const sentence of splitCheckSentences(text)) {
      const question = toFollowUpQuestion(sentence);
      if (!question) continue;
      const key = question.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      questions.push(question);
    }
  }
  return questions;
}

function productLine(qty: number, sku: string, description: string): string {
  const count = Number.isFinite(qty) && qty > 0 ? Math.round(qty * 100) / 100 : 1;
  return description && description.toUpperCase() !== sku.toUpperCase()
    ? `${count} × ${sku} — ${description}`
    : `${count} × ${sku}`;
}

function isOmittedSelection(project: StoredProject, sku: string, addedAt?: string): boolean {
  const match = (project.productOmissions ?? []).find(
    (item) => clean(item.sku).toUpperCase() === sku.toUpperCase(),
  );
  if (!match) return false;
  if (!match.at) return true;
  const added = addedAt ? Date.parse(addedAt) : Number.NaN;
  const omitted = Date.parse(match.at);
  return !(Number.isFinite(added) && Number.isFinite(omitted) && added > omitted);
}

function selectedProductLines(project: StoredProject, selections: StoredProductSelection[]): string[] {
  return dedupe(
    selections
      .filter((selection) => {
        const sku = clean(selection.sku);
        return (
          Boolean(sku) &&
          (selection.quantity ?? 1) > 0 &&
          !PLACEHOLDER_SKU.test(sku) &&
          !isOmittedSelection(project, sku, selection.addedAt)
        );
      })
      .map((selection) => productLine(selection.quantity ?? 1, clean(selection.sku), clean(selection.title))),
  );
}

function followUpProducts(project: StoredProject): string[] {
  const fromBom = dedupe(
    (project.proposal?.bomRows ?? [])
      .filter(
        (row) =>
          row.qty > 0 &&
          clean(row.status).toLowerCase() !== "excluded" &&
          clean(row.type).toLowerCase() !== "optional" &&
          !PLACEHOLDER_SKU.test(clean(row.sku)),
      )
      .map((row) => productLine(row.qty, clean(row.sku), clean(row.description))),
  );
  if (fromBom.length > 0) return fromBom;

  const fromSelections = selectedProductLines(project, project.productSelections ?? []);
  if (fromSelections.length > 0) return fromSelections;

  return selectedProductLines(project, project.proposal?.products ?? []);
}

function asCustomerSentence(value: string): string {
  const trimmed = clean(value);
  if (!trimmed) return "";
  if (/[?!]$/.test(trimmed)) return capitalise(trimmed);

  const sentence = capitalise(stripEnd(trimmed));
  const imperative = sentence.match(
    /^(send|share|review|call|book|schedule|confirm|validate|present|follow up|contact|email|agree|arrange|prepare|issue|deliver|open|walk|discuss|finalise|finalize|check)\b/i,
  );
  if (imperative) {
    return `We will ${lowerFirstWord(stripEnd(trimmed))}.`;
  }
  return `${sentence}.`;
}

function followUpNextStep(project: StoredProject, hasOpenQuestions: boolean): string {
  const raw = clean(project.proposal?.outputPurpose?.nextAction);
  if (raw) {
    const lower = raw.toLowerCase();
    // Known proposal next actions are written for the rep; state them for the
    // customer instead of pasting UI instructions into the message.
    if (/^open recommendations\b/.test(lower) || /\bproposal builder\b/.test(lower)) {
      return "I will finish the WyreStorm product selection and share a draft proposal for your review.";
    }
    if (/^validate the match evidence\b/.test(lower)) {
      return "We will check the comparison evidence, then share the WyreStorm replacement path and the assumptions behind it.";
    }
    const items = raw.match(/^validate architecture-sensitive items:\s*(.+)$/i);
    if (items) {
      return `We will validate these design details with you: ${stripEnd(items[1])}.`;
    }
    if (/^confirm the outcome, signal path, distance\b/.test(lower)) {
      return "We will confirm the outcome, signal path, distance and USB, audio and control needs, then share the recommended product.";
    }
    if (/^adjust quantities and optional rows\b/.test(lower)) {
      return "We will adjust the quantities and optional items, then validate the site-specific details before issuing the final proposal.";
    }
    const sentence = asCustomerSentence(raw);
    if (sentence) return sentence;
  }

  if (hasOpenQuestions) {
    return "Please share your answers to the open questions above so we can finalise the design.";
  }
  if (project.proposal) {
    return "Please review the proposal and let me know a good time to walk through it.";
  }
  return "I will follow up with the next step for your project.";
}

/**
 * Build the customer follow-up draft from the saved project.
 */
export function buildFollowUpDraft(project: StoredProject): string {
  const roomModel = (project.discoveryBrief?.roomModel ?? {}) as Record<string, unknown>;
  const roomDecision = project.discoveryBrief?.roomDecision;
  const roomNeedsConfirmation = (roomDecision?.unresolved?.length ?? 0) > 0;
  const roomTitle =
    clean(roomDecision?.roomType) || clean(roomModel.application) || clean(roomModel.roomType);
  const roomSummary = clean(roomDecision?.summary) || clean(roomModel.summary);
  const requirements = dedupe(
    (roomDecision?.requirements ?? []).map((requirement) => {
      const label = clean(requirement.label);
      const quantity = clean(requirement.quantity);
      if (label && quantity) return `${label}: ${quantity}`;
      return label || quantity;
    }),
  );

  const products = followUpProducts(project);
  const questions = followUpOpenQuestions(project);
  const nextStep = followUpNextStep(project, questions.length > 0);
  const contactName = clean(roomModel.contactName);
  const repName = clean(project.proposal?.preparedBy) || clean(project.owner);

  const lines: string[] = [
    `Subject: ${clean(project.name) || "Project"} — follow-up`,
    "",
    contactName ? `Hi ${contactName},` : "Hello,",
    "",
    "Thank you for your time. Here is a short summary of the room we discussed and the next step.",
  ];

  const roomHeading = [roomTitle, roomSummary].filter(Boolean).join(" — ");
  if (roomHeading || requirements.length > 0) {
    lines.push("", roomNeedsConfirmation ? "Room (to confirm)" : "Room");
    if (roomHeading) lines.push(roomHeading);
    for (const requirement of requirements) lines.push(`- ${requirement}`);
  }

  if (products.length > 0) {
    lines.push("", "Selected products");
    for (const product of products) lines.push(`- ${product}`);
  }

  if (questions.length > 0) {
    lines.push("", "Open questions");
    for (const question of questions) lines.push(`- ${question}`);
  }

  if (nextStep) {
    lines.push("", "Next step", nextStep);
  }

  if (repName) {
    lines.push("", "Best regards,", repName);
  }

  return lines.join("\n");
}
