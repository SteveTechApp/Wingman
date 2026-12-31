/**
 * Shared product-fact term matching.
 *
 * The extraction pipeline and the fact-consistency gate both need the same
 * answer to "does this text claim this capability?". Plain substring or word
 * matching gets PoE-family facts wrong because official copy often states them
 * as negations: "24x10G non PoE", "No PoE or PoH", "PoE support: No" and
 * "PoE/PoH: No". Those are the claims that previously put a PoE tag on a
 * non-PoE switch.
 */

function lower(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function escapedTermSource(term) {
  const needle = lower(term);
  if (!needle) return "";
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `(?<![a-z0-9])${escaped}(?![a-z0-9])`;
}

/** Word-boundary term match without negation handling. */
export function matchesTerm(text, term) {
  const source = escapedTermSource(term);
  return Boolean(source) && new RegExp(source).test(lower(text));
}

function wordTokens(value) {
  return lower(value).match(/[a-z0-9]+(?:\+)?/g) ?? [];
}

const NEGATION_WORDS = new Set([
  "no",
  "not",
  "non",
  "without",
  "never",
  "neither",
  "nor",
  "none",
  "unsupported",
  "absent",
  "unavailable",
  "false",
  "disabled",
  "excludes",
  "exclude",
  "excluding",
  "lacks",
  "lack",
  "lacking",
  "omits",
  "omit",
  "omitting",
  "instead",
  "rather",
]);

// Words that may sit between a negation and the term while still negating it
// ("does not support PoE", "not compatible with PoE", "no support for PoE").
// A content word stops the backward walk, so "no external PSU, PoE supported"
// stays positive.
const NEGATION_FILLER = new Set([
  "support",
  "supports",
  "supported",
  "supporting",
  "provide",
  "provides",
  "provided",
  "providing",
  "offer",
  "offers",
  "offered",
  "offering",
  "deliver",
  "delivers",
  "delivered",
  "delivering",
  "have",
  "has",
  "have",
  "had",
  "include",
  "includes",
  "included",
  "including",
  "feature",
  "features",
  "featured",
  "available",
  "availability",
  "compatible",
  "capable",
  "capability",
  "designed",
  "intended",
  "rated",
  "specified",
  "built",
  "equipped",
  "use",
  "uses",
  "used",
  "using",
  "require",
  "requires",
  "required",
  "need",
  "needs",
  "needed",
  "for",
  "of",
  "with",
  "from",
  "than",
  "on",
  "in",
  "by",
  "as",
  "a",
  "an",
  "the",
  "any",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "that",
  "this",
  "which",
  "it",
  "its",
  "also",
  "either",
  "or",
  "and",
  "plus",
  // "only" is deliberately absent: "not only PoE" is not a negative PoE
  // statement, so that phrase must stay positive.
]);

const SUFFIX_FILLER = new Set([
  "support",
  "supports",
  "supported",
  "supporting",
  "available",
  "availability",
  "compliant",
  "capable",
  "capability",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "or",
  "and",
  "plus",
  "the",
  "a",
  "an",
  "any",
  "for",
  "of",
  "with",
  "on",
  "in",
]);

const SUFFIX_NEGATIONS = new Set([
  "no",
  "not",
  "none",
  "never",
  "neither",
  "nor",
  "unsupported",
  "absent",
  "unavailable",
  "false",
  "disabled",
  "off",
  "free",
]);

function relatedTokenSet(terms) {
  const tokens = new Set();
  for (const entry of terms) {
    for (const token of wordTokens(entry)) tokens.add(token);
  }
  return tokens;
}

function negatedBefore(haystack, matchIndex, relatedTokens) {
  const before = haystack.slice(Math.max(0, matchIndex - 96), matchIndex);
  // A sentence boundary starts a new claim; punctuation inside a list does
  // not, so "No PoE, PoH or PoC" keeps the leading negation.
  const clause = before.split(/[.;|!?\n\r]+/).pop() ?? "";
  const tokens = wordTokens(clause);
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const token = tokens[index];
    if (NEGATION_WORDS.has(token)) return true;
    if (NEGATION_FILLER.has(token) || relatedTokens.has(token)) continue;
    return false;
  }
  return false;
}

function negatedAfter(haystack, endIndex, relatedTokens) {
  const after = haystack.slice(endIndex, endIndex + 96).split(/[.;|!?\n\r]+/)[0] ?? "";
  const tokens = wordTokens(after);
  for (const token of tokens) {
    if (SUFFIX_NEGATIONS.has(token)) return true;
    if (SUFFIX_FILLER.has(token) || relatedTokens.has(token)) continue;
    return false;
  }
  return false;
}

/**
 * True when at least one occurrence of `term` is not negated.
 *
 * `relatedTerms` lists the other members of the same term family (for PoE:
 * poe, poh, poc, power over ethernet, power over hdbaset) so a negation can
 * carry across a list ("No PoE or PoH", "PoE/PoH: No").
 */
export function matchesPositiveTerm(text, term, options = {}) {
  return classifyTermClaim(text, term, options) === "positive";
}

/**
 * Classify one term claim as "positive", "negative" or "none".
 *
 * A text with both a positive and a negated mention is positive: the surface
 * does claim the capability somewhere, even if it also disclaims part of it
 * (for example "PoE+ ports and non-PoE access ports").
 */
export function classifyTermClaim(text, term, options = {}) {
  const source = escapedTermSource(term);
  if (!source) return "none";
  const tokens = relatedTokenSet([term, ...(options.relatedTerms ?? [])]);
  return classifyPattern(lower(text), new RegExp(source, "g"), tokens);
}

function classifyPattern(haystack, pattern, relatedTokens) {
  // A positive match returns early, leaving a global regex partway through its input.
  pattern.lastIndex = 0;
  let match;
  let sawMention = false;
  while ((match = pattern.exec(haystack))) {
    sawMention = true;
    if (negatedBefore(haystack, match.index, relatedTokens)) continue;
    if (negatedAfter(haystack, pattern.lastIndex, relatedTokens)) continue;
    return "positive";
  }
  return sawMention ? "negative" : "none";
}

/** Prepare a fixed family once for repeated scans across a catalogue. */
export function compileTermFamily(terms) {
  const sources = terms.map(escapedTermSource).filter(Boolean);
  const patterns = sources.map((source) => new RegExp(source, "g"));
  const relatedTokens = relatedTokenSet(terms);
  return (text) => {
    const haystack = lower(text);
    let state = "none";
    for (const pattern of patterns) {
      const next = classifyPattern(haystack, pattern, relatedTokens);
      if (next === "positive") return "positive";
      if (next === "negative") state = "negative";
    }
    return state;
  };
}

/** Classify a family of related terms as one claim state. */
export function classifyTermClaims(text, terms, options = {}) {
  let state = "none";
  for (const term of terms ?? []) {
    const next = classifyTermClaim(text, term, {
      ...options,
      relatedTerms: options.relatedTerms ?? terms,
    });
    if (next === "positive") return "positive";
    if (next === "negative") state = "negative";
  }
  return state;
}
