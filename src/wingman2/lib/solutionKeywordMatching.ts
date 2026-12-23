/** True when a match sits after or before a negation such as "without any dante", "no Dante or AES67" or "PoE: No". */
const NEGATION_WORD = /\b(?:no|not|non|without|never|optional|excluded|deferred|unsure|unknown)\b/i;
const OUT_OF_SCOPE = /\b(?:out[\s-]+of[\s-]+scope|by[\s-]+others|not[\s-]+applicable|not[\s-]+included|not[\s-]+in[\s-]+scope|supplied[\s-]+by[\s-]+others|owner[\s-]+supplied|customer[\s-]+supplied)\b/i;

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
  const negation = clauseBefore.match(NEGATION_WORD);
  if (negation) {
    const afterNegation = clauseBefore.slice(negation.index ?? 0);
    if (!/\b(?:but|however|except|instead|unless)\b/i.test(afterNegation)) return true;
  }
  const outOfScope = clauseBefore.match(OUT_OF_SCOPE);
  if (outOfScope) {
    const afterOutOfScope = clauseBefore.slice((outOfScope.index ?? 0) + outOfScope[0].length);
    // "Dante by others and 4K60" keeps 4K60 affirmative.
    if (!/\b(?:and|plus|with|but)\b/i.test(afterOutOfScope)) return true;
  }
  const after = lower.slice(index + termLength);
  if (OUT_OF_SCOPE.test(after.split(/[.;,\n]/, 1)[0] ?? "")) return true;
  return /^\s*(?:support|supported|availability|available|included|is|are|is\s+listed\s+as|is\s+marked\s+as)?\s*[:=-]?\s*(?:no(?=\s*(?:$|[.,;|]|(?:support|availability|inclusion)\b))|none|n\/a|unknown|unsure|never\b|optional\b|excluded\b|deferred\b|absent\b|false\b|unsupported\b|by\s+others\b|handled\s+by\s+others\b|supplied\s+by\s+others\b|(?:has|have)\s+no\s+(?:support|availability|inclusion)\b|does\s+not\s+(?:support|include|provide|apply)\b|not\s+(?:supported|required|needed|available|included|present|applicable|specified|in\s+scope|selected|confirmed|part\s+of)\b|to\s+(?:be\s+)?confirm(?:ed)?\b)/.test(after);
}

function wordVariants(word: string): string[] {
  const variants = [word];
  if (word.length >= 3 && !word.endsWith("s")) {
    variants.push(`${word}s`, `${word}es`);
    if (word.endsWith("y")) variants.push(`${word.slice(0, -1)}ies`);
  }
  return variants;
}

function keywordVariants(term: string): string[] {
  const match = term.match(/^(.*?)([a-z0-9]+)([^a-z0-9]*)$/);
  if (!match) return [term];
  const [, prefix, word, suffix] = match;
  return [...new Set(wordVariants(word).map((variant) => `${prefix}${variant}${suffix}`))];
}

function isBoundedMatch(lower: string, index: number, length: number): boolean {
  const first = lower[index] ?? "";
  const last = lower[index + length - 1] ?? "";
  const before = lower[index - 1] ?? "";
  const after = lower[index + length] ?? "";
  const leftBounded = !before || !/[a-z0-9]/.test(before) || !/[a-z0-9]/.test(first);
  const rightBounded = !after || !/[a-z0-9]/.test(after) || !/[a-z0-9]/.test(last);
  return leftBounded && rightBounded;
}

function hasAffirmativeWord(lower: string, word: string): boolean {
  for (const candidate of wordVariants(word)) {
    let from = 0;
    while (from <= lower.length) {
      const index = lower.indexOf(candidate, from);
      if (index === -1) break;
      if (isBoundedMatch(lower, index, candidate.length) && !isNegatedAt(lower, index, candidate.length)) return true;
      from = index + 1;
    }
  }
  return false;
}

/** Match a keyword as a whole phrase or as its meaningful tokens, ignoring negated hits. */
export function keywordMatches(term: string, lower: string, compactText: string): "full" | "tokens" | "none" {
  if (!term) return "none";
  let foundNegatedFull = false;
  for (const variant of keywordVariants(term)) {
    let index = lower.indexOf(variant);
    while (index !== -1) {
      if (isBoundedMatch(lower, index, variant.length)) {
        if (!isNegatedAt(lower, index, variant.length)) return "full";
        foundNegatedFull = true;
      }
      index = lower.indexOf(variant, index + variant.length);
    }
  }
  if (foundNegatedFull) return "none";
  const words = term.split(/[^a-z0-9]+/).filter((word) => word.length >= 3 || /\d/.test(word))
    .map((word) => word.replace(/[^a-z0-9]/g, ""));
  // Token fallback must still respect negation. The old compact-text check
  // matched "dante amplifier" in "no Dante or AES67 ... amplifier" even though
  // Dante was explicitly excluded.
  void compactText;
  return words.length > 1 && words.every((word) => hasAffirmativeWord(lower, word)) ? "tokens" : "none";
}

/** True when any mention of the term is negated, even if another mention is positive. */
export function keywordHasNegatedMention(term: string, lower: string): boolean {
  const needle = term.toLowerCase();
  if (!needle) return false;
  for (const variant of keywordVariants(needle)) {
    let index = lower.indexOf(variant);
    while (index !== -1) {
      if (isBoundedMatch(lower, index, variant.length) && isNegatedAt(lower, index, variant.length)) return true;
      index = lower.indexOf(variant, index + variant.length);
    }
  }
  return false;
}

const NEGATIVE_REQUIREMENT = /\b(?:no|not|non|without|none|never|unsupported|absent|excluded|optional|unknown|unsure|deferred|out[\s-]of[\s-]scope|by[\s-]others|supplied[\s-]by[\s-]others|handled[\s-]by[\s-]others|owner[\s-]supplied|customer[\s-]supplied|do[\s-]not|does[\s-]not|not[\s-]required|not[\s-]needed|not[\s-]selected|not[\s-]confirmed|not[\s-]yet[\s-]confirmed|not[\s-]applicable|not[\s-]included|not[\s-]specified|not[\s-]in[\s-]scope|not[\s-]part[\s-]of|nothing[\s-]confirmed|to[\s-]be[\s-]confirmed|to[\s-]confirm|n\/a)\b/i;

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
      if (!clean) continue;
      if (!isNegativeRequirementText(clean)) {
        clauses.push(clean);
        continue;
      }
      // "Dante by others and 4K60" states one out-of-scope item and one
      // affirmative item in the same clause. Keep only the affirmative part
      // after an out-of-scope phrase.
      if (!OUT_OF_SCOPE.test(clean) || !/\b(?:and|plus|with)\b/i.test(clean)) continue;
      const parts = clean.split(/\s+(?:and|plus|with)\s+/i).map(cleanText).filter(Boolean);
      let seenOutOfScope = false;
      for (const part of parts) {
        if (isNegativeRequirementText(part)) {
          seenOutOfScope = true;
          continue;
        }
        if (seenOutOfScope) clauses.push(part);
      }
    }
  }
  return clauses.join(" ");
}
