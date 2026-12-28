export const DISCOVERY_SITE_UNKNOWN = "To confirm during the site survey.";
export const DISCOVERY_SITE_BY_OTHERS = "By others.";
export const DISCOVERY_SITE_BY_OTHERS_DETAILS = "By others: ";
export const DISCOVERY_NO_EXISTING_AV = "No existing AV to keep";

export type DiscoveryExistingAvFacts = {
  existingAv: boolean;
  existingAvAudio: boolean;
  existingAvKnownNone: boolean;
};

/**
 * Reads the recorded existing-AV site field once for the resolver, the site
 * rules and the purpose-first capture surface. Unknown and by-others marks do
 * not assert that equipment exists, and they do not rule it out: they neither
 * add the existing-equipment control option nor remove the baseline existing
 * source or microphone choices. Any explicit "no existing ..." wording is
 * treated as known none so every existing-equipment option is filtered out.
 */
export function readDiscoveryExistingAvFacts(value: unknown): DiscoveryExistingAvFacts {
  const raw = (Array.isArray(value) ? value.map(String).join(" ") : String(value ?? "")).trim();
  const cleaned = raw.replace(/[.!]+$/, "");
  const existingAvKnownNone = /\bno\s+(?:existing|av|equipment|room av)\b/i.test(cleaned)
    || /\bno\s+\w+\s+to\s+keep\b/i.test(cleaned)
    || /\bthere\s+(?:is|are)\s+(?:no|nothing)\b/i.test(cleaned)
    || /^(?:none|nothing)\b/i.test(cleaned);
  const unavailable = !raw
    || /^to confirm during the site survey[.!]?$/i.test(raw)
    || /^by others\b/i.test(raw);
  const existingAv = !unavailable && !existingAvKnownNone;
  const existingAvAudio = existingAv && /audio|sound|speaker|microphone|\bmics?\b|\bdsp\b|amplifiers?|\bamps?\b|mixer|\bpa\b|dante/i.test(raw);
  return { existingAv, existingAvAudio, existingAvKnownNone };
}
