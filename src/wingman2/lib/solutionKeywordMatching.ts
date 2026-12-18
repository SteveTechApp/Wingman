/** True when a match sits after or before a negation such as "without any dante", "no Dante or AES67" or "PoE: No". */
function isNegatedAt(lower: string, index: number, termLength: number): boolean {
  const before = lower.slice(0, index);
  if (/\b(?:no|not|without|non)(?:[\s-]+(?:any|a|an))?[\s-]+$/.test(before)) return true;
  // A negation earlier in the same clause also covers a coordinated list:
  // "no Dante or AES67" negates both terms, while a comma starts a new clause
  // so "no Dante, 4K60" still keeps 4K60 affirmative.
  const clauseStart = Math.max(
    before.lastIndexOf("."),
    before.lastIndexOf(";"),
    before.lastIndexOf(","),
    before.lastIndexOf("\n"),
  ) + 1;
  const clauseBefore = before.slice(clauseStart);
  const negation = clauseBefore.match(/\b(?:no|not|non|without|never)\b/i);
  if (negation) {
    const afterNegation = clauseBefore.slice(negation.index ?? 0);
    if (!/\b(?:but|however|except|instead|unless)\b/i.test(afterNegation)) return true;
  }
  const after = lower.slice(index + termLength);
  if (/^\s*(?:support|supported|availability|available|included)?\s*[:=-]?\s*(?:no|none|not supported|unsupported|absent|false)\b/.test(after)) {
    return true;
  }
  return /^\s*(?:is|are)?\s*(?:not|never)\s+(?:required|needed|supported|available|included|present)\b/.test(after);
}

function hasAffirmativeWord(lower: string, word: string): boolean {
  const candidates = [word];
  if (word.length >= 3 && !word.endsWith("s")) {
    candidates.push(`${word}s`, `${word}es`);
    if (word.endsWith("y")) candidates.push(`${word.slice(0, -1)}ies`);
  }
  for (const candidate of candidates) {
    let from = 0;
    while (from <= lower.length) {
      const index = lower.indexOf(candidate, from);
      if (index === -1) break;
      const before = index === 0 ? "" : lower[index - 1];
      const after = lower[index + candidate.length] ?? "";
      const bounded = !/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after);
      if (bounded && !isNegatedAt(lower, index, candidate.length)) return true;
      from = index + 1;
    }
  }
  return false;
}

/** Match a keyword as a whole phrase or as its meaningful tokens, ignoring negated hits. */
export function keywordMatches(term: string, lower: string, compactText: string): "full" | "tokens" | "none" {
  if (!term) return "none";
  let index = lower.indexOf(term);
  if (index !== -1) {
    while (index !== -1) {
      if (!isNegatedAt(lower, index, term.length)) return "full";
      index = lower.indexOf(term, index + term.length);
    }
    return "none";
  }
  const words = term.split(/[^a-z0-9]+/).filter((word) => word.length >= 3 || /\d/.test(word))
    .map((word) => word.replace(/[^a-z0-9]/g, ""));
  // Token fallback must still respect negation. The old compact-text check
  // matched "dante amplifier" in "no Dante or AES67 ... amplifier" even though
  // Dante was explicitly excluded.
  void compactText;
  return words.length > 1 && words.every((word) => hasAffirmativeWord(lower, word)) ? "tokens" : "none";
}

const NEGATIVE_REQUIREMENT = /\b(?:no|not|non|without|none|never|unsupported|absent|excluded|optional|unknown|out[\s-]of[\s-]scope|by[\s-]others|do[\s-]not|does[\s-]not|not[\s-]required|not[\s-]needed|not[\s-]selected|not[\s-]confirmed|not[\s-]yet[\s-]confirmed|n\/a)\b/i;

function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** A label or phrase that states an absence, an out-of-scope item or an optional feature. */
export function isNegativeRequirementText(value: string): boolean {
  const clean = cleanText(value);
  return Boolean(clean) && NEGATIVE_REQUIREMENT.test(clean);
}

function flattenStrings(values: readonly unknown[], output: string[] = []): string[] {
  for (const value of values) {
    if (Array.isArray(value)) {
      flattenStrings(value, output);
      continue;
    }
    if (value && typeof value === "object") {
      flattenStrings(Object.values(value as Record<string, unknown>), output);
      continue;
    }
    if (typeof value === "string" || typeof value === "number") {
      const clean = cleanText(String(value));
      if (clean) output.push(clean);
    }
  }
  return output;
}

/**
 * Affirmative answer labels, deduplicated and with negative or out-of-scope
 * answers removed. Use this for ranking hints and for reasons shown to a rep.
 */
export function affirmativeRequirementLabels(values: readonly unknown[]): string[] {
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const raw of flattenStrings(values)) {
    if (isNegativeRequirementText(raw)) continue;
    const key = raw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(raw);
  }
  return labels;
}

/**
 * Affirmative requirement text for keyword matching. Splits prose into clauses
 * so "no Dante, 4K60" keeps the 4K60 requirement while dropping the negated
 * phrase. Structured answer values are passed in; do not pass a whole room
 * model or customer notes.
 */
export function affirmativeRequirementText(values: readonly unknown[]): string {
  const clauses: string[] = [];
  for (const raw of flattenStrings(values)) {
    for (const clause of raw.split(/(?:[.;|](?:\s+|$)|,\s*|\s+but\s+|\n+)/i)) {
      const clean = cleanText(clause);
      if (!clean || isNegativeRequirementText(clean)) continue;
      clauses.push(clean);
    }
  }
  return clauses.join(" ");
}
