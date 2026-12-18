/**
 * Guru formatting for documented WyreStorm product combinations.
 * Kept out of WingmanGuruDrawer.tsx to keep that component within its
 * architecture line budget.
 */
import {
  findSolutionCombinations,
  guidanceForSku,
  solutionProductName,
} from "./wyrestormSolutionKnowledge";

type GuruProductLike = { sku: string; title?: string };

function normaliseSku(sku: string): string {
  return String(sku ?? "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
}

function guruPartnerName(products: readonly GuruProductLike[], sku: string): string {
  const target = normaliseSku(sku);
  const product = products.find((candidate) => normaliseSku(candidate.sku) === target);
  const title = product?.title?.trim();
  return title && title.toUpperCase() !== sku.toUpperCase() ? title : solutionProductName(sku);
}

export function combinationGuidanceLines(
  sku: string,
  products: readonly GuruProductLike[],
  requirementText: string,
): string[] {
  const guidance = guidanceForSku(sku, { requirementText });
  if (!guidance) return [];
  const lines = [guidance.title, guidance.summary];
  if (guidance.partners.length) {
    lines.push("Combines with:");
    for (const partner of guidance.partners.slice(0, 4)) {
      const name = guruPartnerName(products, partner.sku);
      const alternatives = partner.alternatives.length ? ` (or ${partner.alternatives.join(", ")})` : "";
      lines.push(`- ${partner.requirement === "optional" ? "Optional" : "Required"}: ${partner.sku}${alternatives} - ${name}. ${partner.role}. ${partner.reason}`);
    }
  }
  if (guidance.checks.length) {
    lines.push("Checks:", ...guidance.checks.slice(0, 3).map((check) => `- ${check}`));
  }
  return lines;
}

export function answerCombinationQuestion(question: string, products: readonly GuruProductLike[]): string {
  const lower = question.toLowerCase();
  const intent = /\b(?:combine|combines|combining|combination|pair|pairs|paired|works with|work with|together|complete|system|what else|which products|kit|bundle|architecture|components)\b/.test(lower)
    || /\b(?:one|single)\s+(?:display|screen|output)\b/.test(lower)
    || /\b(?:how (?:do|can|to)|show|display|route|switch|send|connect)\b.*\b(?:sources?|cameras?|displays?|screens?|microphones?)\b/.test(lower);
  if (!intent) return "";
  const matches = findSolutionCombinations(question, 2);
  if (!matches.length) return "";
  const lines = ["Documented WyreStorm combination guidance:", ""];
  for (const combination of matches) {
    lines.push(combination.title, combination.summary, "", "Build with:");
    for (const slot of combination.products) {
      const alternatives = (slot.alternatives ?? []).length ? ` (or ${(slot.alternatives ?? []).join(", ")})` : "";
      lines.push(`- ${slot.requirement === "optional" ? "Optional" : "Required"}: ${slot.sku}${alternatives} - ${guruPartnerName(products, slot.sku)}. ${slot.role}. ${slot.reason}`);
    }
    lines.push("", "Checks:");
    for (const check of combination.checks.slice(0, 4)) lines.push(`- ${check}`);
    lines.push("");
  }
  return lines.join("\n").trim();
}
