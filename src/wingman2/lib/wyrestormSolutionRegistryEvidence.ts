import type { GovernedProductProfile } from "./governedProductTechnicalData";
import type { SolutionCombination, SolutionProductSlot } from "./wyrestormSolutionCombinations";

export type SolutionLifecycleEvidence = {
  recommendable?: boolean;
  status?: string;
  supersededBy?: string;
  adminBlocked?: boolean;
};

export type SolutionRegistryEvidenceDependencies = {
  getProfile: (sku: string) => GovernedProductProfile | undefined;
  getLifecycle: (sku: string) => SolutionLifecycleEvidence | undefined;
};

export type SolutionEvidenceCategory =
  | "lifecycle"
  | "ports"
  | "transport"
  | "reach"
  | "power"
  | "usb";

export type SolutionEvidenceViolation = {
  combinationId: string;
  slotSku: string;
  sku: string;
  category: SolutionEvidenceCategory;
  message: string;
};

export type SolutionRegistryEntry = {
  combinationId: string;
  slotSku: string;
  sku: string;
  isAlternative: boolean;
};

type PortLike = NonNullable<GovernedProductProfile["ports"]>[number];

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

const NUMBER_TOKEN = "(?:\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
const NUMERIC_PORT_SOURCE = `\\b(${NUMBER_TOKEN})\\s+(?:(?:additional|extra|total|separate|dedicated)\\s+)?(HDMI|USB-C|USB|HDBaseT(?:\\s*3(?:\\.0)?)?|DisplayPort|VGA)(?:\\s+\\d(?:\\.\\d)?)?(?:\\s+(?:zone|video|routed|local|mirrored|loop(?:-?out)?|additional|extra))*\\s+(inputs?|outputs?)\\b`;
const PAIRED_PORT_SOURCE = `\\b(${NUMBER_TOKEN})\\s*x?\\s*HDMI(?:\\s+\\d(?:\\.\\d)?)?\\s*(?:and|&|\\+)\\s*(${NUMBER_TOKEN})\\s*x?\\s*USB-C\\s+(?:video\\s+)?(inputs?|outputs?)\\b`;
const PAIRED_GENERIC_USB_PORT_SOURCE = `\\b(${NUMBER_TOKEN})\\s*x?\\s*HDMI(?:\\s+\\d(?:\\.\\d)?)?\\s*(?:and|&|\\+)\\s*(${NUMBER_TOKEN})\\s*x?\\s*USB\\s+(?:video\\s+)?(inputs?|outputs?)\\b`;
const CONNECTOR_LIST_SOURCE = "((?:(?:HDMI|USB-C|USB-A|USB|DisplayPort|VGA|HDBaseT(?:\\s*3(?:\\.0)?)?)\\s*(?:,|/|&|\\+|\\band\\b)\\s*)+(?:HDMI|USB-C|USB-A|USB|DisplayPort|VGA|HDBaseT(?:\\s*3(?:\\.0)?)?))\\s+(?:video\\s+)?(inputs?|outputs?)\\b";

function normaliseSku(sku: string): string {
  return String(sku ?? "").trim().toUpperCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function skuRegex(sku: string): RegExp {
  return new RegExp(`(?<![A-Z0-9-])${escapeRegExp(sku)}(?![A-Z0-9-])`, "i");
}

function allSkuRegex(skus: readonly string[]): RegExp {
  const alternatives = [...skus]
    .sort((left, right) => right.length - left.length)
    .map(escapeRegExp)
    .join("|");
  return new RegExp(`(?<![A-Z0-9-])(?:${alternatives})(?![A-Z0-9-])`, "gi");
}

function skuMentions(text: string, allSkus: readonly string[]): Array<{ sku: string; index: number; end: number }> {
  if (!text || !allSkus.length) return [];
  const regex = allSkuRegex(allSkus);
  return [...text.matchAll(regex)].map((match) => ({
    sku: match[0],
    index: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
}

function hasSkuMention(text: string, sku: string): boolean {
  return skuRegex(sku).test(text);
}

function splitSemicolonSegments(text: string | undefined): string[] {
  return String(text ?? "").split(/;\s*/).map((part) => part.trim()).filter(Boolean);
}

function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim()).filter(Boolean);
}

function toNumber(token: string): number {
  const key = token.toLowerCase();
  return WORD_NUMBERS[key] ?? Number.parseInt(token, 10);
}

function cleanWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").replace(/^[,;:\s]+|[,;:\s]+$/g, "").trim();
}

function stripPrimaryAlternatives(text: string, sku: string, allSkus: readonly string[], siblingHintText: string): string {
  let cleaned = text.replace(/\([^)]*\)/g, (match) => {
    const inner = match.slice(1, -1);
    if (allSkus.some((other) => normaliseSku(other) !== normaliseSku(sku) && hasSkuMention(inner, other))) return "";
    if (/^\s*or\b/i.test(inner)) return "";
    return match;
  });
  const optionalTerms: Array<[RegExp, RegExp]> = [
    [/\s+or\s+fib(?:re|er)\b[^.;,]*/gi, /fib(?:re|er)/i],
    [/\s+or\s+\bndi\b[^.;,]*/gi, /\bndi\b/i],
    [/\s+or\s+\bdante\b[^.;,]*/gi, /\bdante\b/i],
    [/\s+or\s+\baes67\b[^.;,]*/gi, /\baes67\b/i],
  ];
  for (const [phrase, hintPattern] of optionalTerms) {
    if (hintPattern.test(siblingHintText)) cleaned = cleaned.replace(phrase, "");
  }
  return cleanWhitespace(cleaned);
}

function localClauseForAlternative(clause: string, sku: string, allSkus: readonly string[]): string | undefined {
  const mentions = skuMentions(clause, allSkus);
  const target = mentions.find((mention) => normaliseSku(mention.sku) === normaliseSku(sku));
  if (!target) return undefined;

  const beforeTarget = clause.slice(0, target.index);
  const delimiterRegex = /(?:[,;:]|\.(?=\s)|\band\b|\bor\b)/gi;
  let start = 0;
  for (const delimiter of beforeTarget.matchAll(delimiterRegex)) {
    start = (delimiter.index ?? 0) + delimiter[0].length;
  }
  const nextMention = mentions.find((mention) => mention.index > target.index);
  const end = nextMention ? nextMention.index : clause.length;
  return cleanWhitespace(clause.slice(start, end));
}

function removeOtherSkuTokens(text: string, sku: string, allSkus: readonly string[]): string {
  let cleaned = text;
  for (const other of allSkus) {
    if (normaliseSku(other) === normaliseSku(sku)) continue;
    cleaned = cleaned.replace(
      new RegExp(`(?<![A-Z0-9-])${escapeRegExp(other)}(?![A-Z0-9-])`, "gi"),
      " ",
    );
  }
  return cleanWhitespace(cleaned);
}

function canonicalConnectorName(connector: string): string {
  const normalized = connector.replace(/\s+/g, " ").trim();
  const lower = normalized.toLowerCase();
  if (lower.startsWith("hdmi")) return "HDMI";
  if (lower.startsWith("usb-c")) return "USB-C";
  if (lower.startsWith("usb-a")) return "USB-A";
  if (lower === "usb") return "USB";
  if (lower.startsWith("displayport")) return "DisplayPort";
  if (lower.startsWith("vga")) return "VGA";
  const hdbaset = /^hdbaset(?:\s*(3(?:\.0)?))?/i.exec(normalized);
  if (hdbaset) return `HDBaseT${hdbaset[1] ? ` ${hdbaset[1]}` : ""}`;
  return normalized;
}

function claimClausesForSku(
  combination: SolutionCombination,
  slot: SolutionProductSlot,
  sku: string,
  isAlternative: boolean,
  allSkus: readonly string[],
): string[] {
  const singleProductCombination = combination.products.length === 1 && (combination.products[0].alternatives ?? []).length === 0;
  const clauses: string[] = [];
  const add = (value: string | undefined) => {
    const cleaned = cleanWhitespace(String(value ?? ""));
    if (cleaned) clauses.push(cleaned);
  };
  add(slot.role);

  const slotClauses = splitSemicolonSegments(slot.reason);
  if (isAlternative) {
    for (const clause of slotClauses) {
      add(localClauseForAlternative(clause, sku, allSkus));
    }
    const hints = slot.alternativeKeywords?.[sku] ?? [];
    if (hints.length) add(hints.join(", "));
  } else {
    const siblingHintText = (slot.alternatives ?? [])
      .filter((alternative) => normaliseSku(alternative) !== normaliseSku(sku))
      .flatMap((alternative) => slot.alternativeKeywords?.[alternative] ?? [])
      .join(" ");
    if (slotClauses[0]) add(stripPrimaryAlternatives(slotClauses[0], sku, allSkus, siblingHintText));
    for (const clause of slotClauses.slice(1)) {
      if (!hasSkuMention(clause, sku)) continue;
      const others = skuMentions(clause, allSkus).filter((mention) => normaliseSku(mention.sku) !== normaliseSku(sku));
      if (others.length === 0) add(stripPrimaryAlternatives(clause, sku, allSkus, siblingHintText));
    }
  }

  for (const raw of [combination.summary, ...combination.checks]) {
    for (const segment of splitSemicolonSegments(raw)) {
      for (const sentence of splitSentences(segment)) {
        const mentions = skuMentions(sentence, allSkus);
        if (mentions.length === 0) {
          // A single-product combination's unqualified factual checks describe
          // that one product. Advice that names other products is not a claim.
          const isGenericFact = !/\b(?:confirm|verify|check|consider|choose|use|move to|instead of|whether|before|when|if|add|design|pair|need|needs|required|requires|plan|match|escalate|for more than)\b/i.test(sentence);
          if (singleProductCombination && !isAlternative && isGenericFact) add(sentence);
          continue;
        }
        if (!hasSkuMention(sentence, sku)) continue;
        const mentioned = new Set(mentions.map((mention) => normaliseSku(mention.sku)));
        // Shared copy that names several products can attribute a capability
        // to the wrong one. Only unambiguous single-SKU copy is a SKU claim.
        if (mentioned.size !== 1) continue;
        add(sentence);
      }
    }
  }

  return clauses;
}

function hasPositiveTerm(text: string, pattern: RegExp): boolean {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  const regex = new RegExp(pattern.source, flags);
  for (const match of text.matchAll(regex)) {
    const index = match.index ?? 0;
    const before = text.slice(0, index);
    const boundary = Math.max(
      before.lastIndexOf("."),
      before.lastIndexOf(";"),
      before.lastIndexOf(":"),
    );
    const localBefore = before.slice(boundary + 1);
    if (/\b(?:no|not|non|without|never|neither|nor)\b|n't\b/i.test(localBefore)) continue;
    const after = text.slice(index + match[0].length, index + match[0].length + 40).split(/[.;,]/)[0] ?? "";
    if (/\b(?:not supported|not included|unsupported|absent|is not|are not|isn't|aren't)\b/i.test(after)) continue;
    return true;
  }
  return false;
}

function profilePositiveText(profile: GovernedProductProfile): string {
  const values: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === "string") {
      const text = value.trim();
      if (text) values.push(text);
    } else if (Array.isArray(value)) {
      for (const item of value) push(item);
    }
  };

  push(profile.productType);
  push(profile.role);
  push(profile.productClass);
  push(profile.transport);
  push(profile.video);
  push(profile.audio);
  push(profile.usb);
  push(profile.network);
  push(profile.control);
  push(profile.power);
  push(profile.physical);
  push(profile.dependencies);
  push(profile.compatibleFamilies);

  for (const port of profile.ports ?? []) {
    push(port.connector);
    push(port.detail);
    push(port.evidence);
    push(port.category);
  }
  for (const [key, value] of Object.entries(profile.features ?? {})) {
    if (value === true) push(key.replace(/([a-z])([A-Z])/g, "$1 $2"));
    else if (typeof value === "string") push(value);
  }
  for (const [key, value] of Object.entries(profile.specs ?? {})) {
    if (value === true) push(key.replace(/([a-z])([A-Z])/g, "$1 $2"));
    else if (typeof value === "string") push(value);
  }
  return values.join(" \n ").toLowerCase();
}

function collectPowerStrings(profile: GovernedProductProfile, includeConnectorProse: boolean): string {
  const raw: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === "string") {
      const text = value.trim();
      if (text) raw.push(text);
    } else if (Array.isArray(value)) {
      for (const item of value) push(item);
    }
  };

  push(profile.power);
  push(profile.network);
  if (includeConnectorProse) {
    push(profile.transport);
    push(profile.usb);
    for (const port of profile.ports ?? []) {
      push(port.connector);
      push(port.detail);
      push(port.evidence);
    }
    for (const item of profile.evidence ?? []) push(item?.note);
  }
  for (const [key, value] of Object.entries(profile.features ?? {})) {
    if (value === true) push(key.replace(/([a-z])([A-Z])/g, "$1 $2"));
  }
  for (const [key, value] of Object.entries(profile.specs ?? {})) {
    if (value === true) push(key.replace(/([a-z])([A-Z])/g, "$1 $2"));
    else if (typeof value === "string") push(value);
  }

  return raw
    .flatMap((line) => line.split(/[.;\n]+/))
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => !/\b(?:confirm|verify|check|unknown|unsupported|not supported|cannot|without|never|optional)\b/i.test(line))
    .filter((line) => !/\b(?:no|not)\b/i.test(line))
    .join(" \n ")
    .toLowerCase();
}

function structuredPowerEvidenceText(profile: GovernedProductProfile): string {
  return collectPowerStrings(profile, false);
}

function chargingPowerEvidenceText(profile: GovernedProductProfile): string {
  return collectPowerStrings(profile, true);
}

function usbEvidenceText(profile: GovernedProductProfile): string {
  const values: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === "string") {
      const text = value.trim();
      if (text) values.push(text);
    } else if (Array.isArray(value)) {
      for (const item of value) push(item);
    }
  };
  push(profile.productType);
  push(profile.role);
  push(profile.transport);
  push(profile.usb);
  push(profile.video);
  for (const port of profile.ports ?? []) {
    push(port.connector);
    push(port.detail);
    push(port.evidence);
  }
  for (const [key, value] of Object.entries(profile.features ?? {})) {
    if (value === true) push(key.replace(/([a-z])([A-Z])/g, "$1 $2"));
    else if (typeof value === "string") push(value);
  }
  for (const [key, value] of Object.entries(profile.specs ?? {})) {
    if (typeof value === "string" && /usb/i.test(key)) push(value);
    else if (value === true && /usb/i.test(key)) push(key.replace(/([a-z])([A-Z])/g, "$1 $2"));
  }
  return values.join(" \n ").toLowerCase();
}

function hasCheckableFacts(profile: GovernedProductProfile): boolean {
  return Boolean(
    profile.ports?.length ||
    profile.transport?.length ||
    profile.video?.length ||
    profile.network?.length ||
    profile.usb?.length ||
    profile.power?.length ||
    Object.keys(profile.features ?? {}).length ||
    Object.keys(profile.specs ?? {}).length,
  );
}

function connectorRegex(connector: string): RegExp {
  const key = connector.toLowerCase();
  if (key.startsWith("hdmi")) return /^hdmi\b/i;
  if (key.startsWith("usb-c")) return /^usb[-\s]?c\b/i;
  if (key.startsWith("usb-a")) return /^usb[-\s]?a\b/i;
  if (key === "usb") return /^usb\b/i;
  if (key.startsWith("displayport")) return /^displayport\b|^dp\b/i;
  if (key.startsWith("vga")) return /^vga\b/i;
  return /^hdbaset\b|^hdbt\b/i;
}

function portFamilyMatches(port: PortLike, connector: string): boolean {
  const connectorText = String(port.connector ?? "").toLowerCase();
  const detailText = String(port.detail ?? "").toLowerCase();
  if (connector.toLowerCase().startsWith("hdbaset")) {
    return /hdbaset|\bhdbt\b/.test(connectorText) || /hdbaset|\bhdbt\b/.test(detailText);
  }
  if (connector.toLowerCase().startsWith("displayport")) {
    return /displayport|\bdp\b/.test(connectorText) || /displayport/.test(detailText);
  }
  if (connector.toLowerCase().startsWith("vga")) {
    return /\bvga\b/.test(connectorText) || /\bvga\b/.test(detailText);
  }
  return connectorRegex(connector).test(connectorText);
}

function portCount(profile: GovernedProductProfile, connector: string, direction: "input" | "output"): number {
  const matching = (profile.ports ?? []).filter((port) =>
    String(port.direction ?? "").toLowerCase() === direction && portFamilyMatches(port, connector),
  );
  const videoOnly = matching.filter((port) => String(port.category ?? "").toLowerCase() === "video");
  const selected = videoOnly.length ? videoOnly : matching;
  return selected.reduce((total, port) => total + (Number(port.count) || 1), 0);
}

function profileMatrixInputs(profile: GovernedProductProfile): number | undefined {
  if (typeof profile.inputCount === "number" && Number.isFinite(profile.inputCount)) return profile.inputCount;
  const routed = profile.features?.routedInputCount;
  if (typeof routed === "number" && Number.isFinite(routed)) return routed;
  const total = (profile.ports ?? [])
    .filter((port) => String(port.direction ?? "").toLowerCase() === "input")
    .filter((port) => ["hdmi", "usb-c", "displayport", "hdbaset"].some((name) => portFamilyMatches(port, name)))
    .reduce((sum, port) => sum + (Number(port.count) || 1), 0);
  return total || undefined;
}

function profileMatrixOutputs(profile: GovernedProductProfile): number | undefined {
  if (typeof profile.outputCount === "number" && Number.isFinite(profile.outputCount)) return profile.outputCount;
  const routed = profile.features?.routedOutputCount;
  if (typeof routed === "number" && Number.isFinite(routed)) return routed;
  const total = (profile.ports ?? [])
    .filter((port) => String(port.direction ?? "").toLowerCase() === "output")
    .filter((port) => ["hdmi", "usb-c", "displayport", "hdbaset"].some((name) => portFamilyMatches(port, name)))
    .reduce((sum, port) => sum + (Number(port.count) || 1), 0);
  return total || undefined;
}

function formatClaimSnippet(clause: string): string {
  return clause.length > 140 ? `${clause.slice(0, 137)}...` : clause;
}

export function solutionRegistryEntries(combinations: readonly SolutionCombination[]): SolutionRegistryEntry[] {
  return combinations.flatMap((combination) => {
    const entries: SolutionRegistryEntry[] = [];
    for (const slot of combination.products) {
      for (const sku of [slot.sku, ...(slot.alternatives ?? [])]) {
        entries.push({
          combinationId: combination.id,
          slotSku: slot.sku,
          sku: normaliseSku(sku),
          isAlternative: normaliseSku(sku) !== normaliseSku(slot.sku),
        });
      }
    }
    return entries;
  });
}

export function auditSolutionRegistryEvidence(
  combinations: readonly SolutionCombination[],
  dependencies: SolutionRegistryEvidenceDependencies,
): SolutionEvidenceViolation[] {
  const violations: SolutionEvidenceViolation[] = [];
  const seen = new Set<string>();
  const record = (
    combinationId: string,
    slotSku: string,
    sku: string,
    category: SolutionEvidenceCategory,
    message: string,
  ) => {
    const key = [combinationId, slotSku, sku, category, message].join("|");
    if (seen.has(key)) return;
    seen.add(key);
    violations.push({ combinationId, slotSku, sku, category, message });
  };

  for (const combination of combinations) {
    const allSkus = [...new Set(combination.products.flatMap((slot) => [slot.sku, ...(slot.alternatives ?? [])]))];

    for (const slot of combination.products) {
      for (const rawSku of [slot.sku, ...(slot.alternatives ?? [])]) {
        const sku = normaliseSku(rawSku);
        const isAlternative = sku !== normaliseSku(slot.sku);
        const lifecycle = dependencies.getLifecycle(sku);
        if (!lifecycle) {
          record(combination.id, slot.sku, sku, "lifecycle", `${sku}: no lifecycle record`);
        } else if (!lifecycle.recommendable) {
          const detail = [
            lifecycle.status ?? "not recommendable",
            lifecycle.supersededBy ? `replaced by ${lifecycle.supersededBy}` : "",
            lifecycle.adminBlocked ? "admin blocked" : "",
          ].filter(Boolean).join(", ");
          record(combination.id, slot.sku, sku, "lifecycle", `${sku}: lifecycle is not recommendable (${detail})`);
        }

        const profile = dependencies.getProfile(sku);
        if (!profile) {
          record(combination.id, slot.sku, sku, "lifecycle", `${sku}: no governed technical profile`);
          continue;
        }
        if (!hasCheckableFacts(profile)) {
          record(combination.id, slot.sku, sku, "ports", `${sku}: governed profile has no checkable evidence`);
          continue;
        }
        for (const port of profile.ports ?? []) {
          const count = Number(port.count);
          if (!Number.isFinite(count) || count <= 0 || !String(port.connector ?? "").trim()) {
            record(combination.id, slot.sku, sku, "ports", `${sku}: governed profile has an invalid port entry`);
          }
        }

        const clauses = claimClausesForSku(combination, slot, rawSku, isAlternative, allSkus);
        const positiveText = profilePositiveText(profile);
        const structuredPowerText = structuredPowerEvidenceText(profile);
        const chargingPowerText = chargingPowerEvidenceText(profile);
        const usbText = usbEvidenceText(profile);
        const fullProfileText = JSON.stringify(profile ?? {}).toLowerCase();

        for (const clause of clauses) {
          const claimClause = removeOtherSkuTokens(clause, rawSku, allSkus);
          const claim = claimClause.toLowerCase();
          const snippet = formatClaimSnippet(clause);

          // Ports: numeric counts, connector lists and matrix shape.
          const pairedRules: Array<{ source: string; usbConnector: string }> = [
            { source: PAIRED_PORT_SOURCE, usbConnector: "USB-C" },
            { source: PAIRED_GENERIC_USB_PORT_SOURCE, usbConnector: "USB" },
          ];
          for (const pairedRule of pairedRules) {
            const pairedRegex = new RegExp(pairedRule.source, "gi");
            for (const match of claim.matchAll(pairedRegex)) {
              const hdmiCount = toNumber(match[1]);
              const usbCount = toNumber(match[2]);
              const direction = match[3].startsWith("output") ? "output" : "input";
              const profileHdmi = portCount(profile, "HDMI", direction);
              const profileUsb = portCount(profile, pairedRule.usbConnector, direction);
              if (profileHdmi !== hdmiCount) {
                record(combination.id, slot.sku, sku, "ports", `${sku}: claims ${hdmiCount} HDMI ${direction === "output" ? "outputs" : "inputs"}, profile has ${profileHdmi} [${snippet}]`);
              }
              if (profileUsb !== usbCount) {
                record(combination.id, slot.sku, sku, "ports", `${sku}: claims ${usbCount} ${pairedRule.usbConnector} ${direction === "output" ? "outputs" : "inputs"}, profile has ${profileUsb} [${snippet}]`);
              }
            }
          }
          const numericRegex = new RegExp(NUMERIC_PORT_SOURCE, "gi");
          for (const match of claim.matchAll(numericRegex)) {
            const claimedCount = toNumber(match[1]);
            const connector = canonicalConnectorName(match[2]);
            const direction = match[3].startsWith("output") ? "output" : "input";
            const actual = portCount(profile, connector, direction);
            if (actual !== claimedCount) {
              record(combination.id, slot.sku, sku, "ports", `${sku}: claims ${claimedCount} ${connector} ${direction === "output" ? "output(s)" : "input(s)"}, profile has ${actual} [${snippet}]`);
            }
          }
          const listRegex = new RegExp(CONNECTOR_LIST_SOURCE, "gi");
          for (const match of claim.matchAll(listRegex)) {
            const connectors = match[1].match(/HDMI|USB-C|USB-A|USB|DisplayPort|VGA|HDBaseT(?:\s*3(?:\.0)?)?/gi) ?? [];
            const direction = match[2].startsWith("output") ? "output" : "input";
            for (const rawConnector of connectors) {
              const connector = canonicalConnectorName(rawConnector);
              if (portCount(profile, connector, direction) < 1) {
                record(combination.id, slot.sku, sku, "ports", `${sku}: claims ${connector} ${direction === "output" ? "output" : "input"}, profile has no such port [${snippet}]`);
              }
            }
          }
          if (/\b(?:matrix|switcher|kit|multiview)\b/i.test(claim) && !/\b(?:video wall|wall processor|layout)\b/i.test(claim)) {
            const shape = /\b(\d{1,2})\s*x\s*(\d{1,2})\b/i.exec(claimClause);
            if (shape) {
              const claimedInputs = Number(shape[1]);
              const claimedOutputs = Number(shape[2]);
              const profileInputs = profileMatrixInputs(profile);
              const profileOutputs = profileMatrixOutputs(profile);
              if (profileInputs !== claimedInputs) {
                record(combination.id, slot.sku, sku, "ports", `${sku}: claims ${claimedInputs}x${claimedOutputs} matrix, profile has ${profileInputs ?? 0} inputs [${snippet}]`);
              }
              if (profileOutputs !== claimedOutputs) {
                record(combination.id, slot.sku, sku, "ports", `${sku}: claims ${claimedInputs}x${claimedOutputs} matrix, profile has ${profileOutputs ?? 0} outputs [${snippet}]`);
              }
            }
          }
          const interfaceRules: Array<{ name: string; claim: RegExp; evidence: RegExp }> = [
            { name: "HDMI", claim: /\bhdmi\b/i, evidence: /\bhdmi\b/i },
            { name: "USB-C", claim: /\busb[-\s]?c\b/i, evidence: /usb[-\s]?c\b/i },
            { name: "USB-A", claim: /\busb[-\s]?a\b/i, evidence: /usb[-\s]?a\b/i },
            { name: "Mini-USB", claim: /\bmini[-\s]?usb\b/i, evidence: /usb/i },
            { name: "DisplayPort", claim: /\bdisplayport\b/i, evidence: /displayport/i },
            { name: "VGA", claim: /\bvga\b/i, evidence: /\bvga\b/i },
            { name: "Ethernet/RJ45", claim: /\bethernet\b|\brj-?45\b/i, evidence: /ethernet|rj-?45/i },
          ];
          for (const rule of interfaceRules) {
            if (!hasPositiveTerm(claimClause, rule.claim)) continue;
            if (!rule.evidence.test(positiveText)) {
              record(combination.id, slot.sku, sku, "ports", `${sku}: claims ${rule.name} interface without profile evidence [${snippet}]`);
            }
          }

          // Transport evidence.
          const transportRules: Array<{ name: string; claim: RegExp; evidence: RegExp }> = [
            { name: "HDBaseT", claim: /\bhdbt\b|\bhdbaset\b/i, evidence: /hdbaset|\bhdbt\b/i },
            { name: "HDBaseT 3.0", claim: /hdbaset\s*3(?:\.0)?|\bhdbt\s*3/i, evidence: /hdbaset\s*3(?:\.0)?|hdbaset3|\bhdbt\s*3/i },
            { name: "fibre/SFP", claim: /\bfib(?:re|er)\b|\bsfp\+?\b/i, evidence: /fib(?:re|er)|\bsfp\b/i },
            { name: "Dante", claim: /\bdante\b/i, evidence: /\bdante\b/i },
            { name: "AES67", claim: /\baes67\b/i, evidence: /\baes67\b/i },
            { name: "NDI", claim: /\bndi\b/i, evidence: /\bndi\b/i },
            { name: "wireless presentation", claim: /\bwireless\b|\bairplay\b|\bmiracast\b|\bwi-?fi\b/i, evidence: /\bwireless\b|\bairplay\b|\bmiracast\b|\bwi-?fi\b/i },
          ];
          for (const rule of transportRules) {
            if (!hasPositiveTerm(clause, rule.claim)) continue;
            if (!rule.evidence.test(positiveText)) {
              record(combination.id, slot.sku, sku, "transport", `${sku}: claims ${rule.name} without profile transport evidence [${snippet}]`);
            }
          }
          const clauseWithoutNetworkInfrastructure = claimClause.replace(/\b(?:managed\s+)?10\s*g(?:b(?:e|ps)?|ig)?\s+(?:av\s+)?(?:network|ethernet)\b/gi, "");
          if (hasPositiveTerm(clauseWithoutNetworkInfrastructure, /\b10\s*g(?:b(?:e|ps)?|ig)?\b|\bsdvoe\b|\b10gbe\b/i)
            && !/\b10\s*g(?:b(?:e|ps)?|ig)?\b|\bsdvoe\b|\b10gbe\b|10gbps/i.test(positiveText)) {
            record(combination.id, slot.sku, sku, "transport", `${sku}: claims 10GbE/SDVoE without profile transport evidence [${snippet}]`);
          }
          if (hasPositiveTerm(claimClause, /\b1\s*g(?:b(?:e|ps)?|ig)\b|\b1gbe\b|\bgigabit\b/i)
            && !/\b1\s*g(?:b(?:e|ps)?|ig)?\b|\b1gbe\b|\bgigabit\b|1000base/i.test(positiveText)) {
            record(combination.id, slot.sku, sku, "transport", `${sku}: claims 1GbE without profile transport evidence [${snippet}]`);
          }
          const seriesMatch = /\bnetworkhd\s*(100|500|600)\b/i.exec(claimClause);
          if (seriesMatch && hasPositiveTerm(claimClause, new RegExp(`\\bnetworkhd\\s*${seriesMatch[1]}\\b`, "i"))
            && !new RegExp(`networkhd\\s*${seriesMatch[1]}\\b`, "i").test(positiveText)) {
            record(combination.id, slot.sku, sku, "transport", `${sku}: claims NetworkHD ${seriesMatch[1]} without profile evidence [${snippet}]`);
          }

          // Reach: each claimed distance must exist in the governed profile.
          const distanceRegex = new RegExp(`\\b(\\d{1,4})\\s*(?:m|metres?|meters?)\\b`, "gi");
          for (const match of claimClause.matchAll(distanceRegex)) {
            const metres = Number(match[1]);
            const index = match.index ?? 0;
            const prefix = claimClause.slice(Math.max(0, index - 28), index);
            if (/\b(?:no|not|non|without|never)\b/i.test(prefix)) continue;
            const profileDistance = new RegExp(`\\b${metres}\\s*(?:m|metres?|meters?)\\b`, "i");
            if (!profileDistance.test(fullProfileText)) {
              record(combination.id, slot.sku, sku, "reach", `${sku}: claims ${metres} m reach without profile evidence [${snippet}]`);
            }
          }

          // Power: PoE/PoE+, PoH, charging and power supply claims.
          if (hasPositiveTerm(claimClause, /\bpoe\s*\+|\bpoe\s+plus\b|802\.3at/i)
            && !/802\.3at|poe\s*\+|poe\s+plus|poeplus/i.test(structuredPowerText)) {
            record(combination.id, slot.sku, sku, "power", `${sku}: claims PoE+ without profile power evidence [${snippet}]`);
          }
          if (hasPositiveTerm(claimClause, /\bpoe\b|802\.3af/i)
            && !/\bpoe\b|802\.3af|802\.3at|poe\s*\+|poeplus/i.test(structuredPowerText)) {
            record(combination.id, slot.sku, sku, "power", `${sku}: claims PoE without profile power evidence [${snippet}]`);
          }
          if (hasPositiveTerm(claimClause, /\bpoh\b|power[- ]over[- ]hdbaset/i)
            && !/\bpoh\b|power[- ]over[- ]hdbaset/i.test(structuredPowerText)) {
            record(combination.id, slot.sku, sku, "power", `${sku}: claims PoH without profile power evidence [${snippet}]`);
          }
          if (hasPositiveTerm(claimClause, /\b(?:usb-c\s+)?charging\b|power delivery|\busb-c\s+pd\b/i)) {
            const wattages = [...claimClause.matchAll(/\b(\d{1,3})\s*w\b/gi)].map((match) => Number(match[1]));
            for (const watts of wattages) {
              if (!new RegExp(`\\b${watts}\\s*w\\b`, "i").test(chargingPowerText)) {
                record(combination.id, slot.sku, sku, "power", `${sku}: claims ${watts} W charging without profile power evidence [${snippet}]`);
              }
            }
            if (!/charg|power delivery|\bpd\b|poe|poh/i.test(chargingPowerText)) {
              record(combination.id, slot.sku, sku, "power", `${sku}: claims charging without profile power evidence [${snippet}]`);
            }
          }
          if (hasPositiveTerm(claimClause, /\b(?:external|internal)?\s*(?:power supply|power adapter|psu)\b/i)) {
            if (!/power|adapter|\bpsu\b|dc|ac\b|volt|\d+\s*v\b/i.test(structuredPowerText)) {
              record(combination.id, slot.sku, sku, "power", `${sku}: claims a power supply without profile power evidence [${snippet}]`);
            }
            for (const match of claimClause.matchAll(/\b(\d{1,3})\s*v\b/gi)) {
              if (!new RegExp(`\\b${match[1]}\\s*v\\b`, "i").test(structuredPowerText)) {
                record(combination.id, slot.sku, sku, "power", `${sku}: claims ${match[1]} V power without profile power evidence [${snippet}]`);
              }
            }
          }

          // USB: generation, connector and KVM evidence.
          if (hasPositiveTerm(claimClause, /\busb\s*3(?:\.[012])?(?:\s*gen\s*\d)?|\busb\s*3\.x\b|\busb3\b/i)
            && !/usb\s*3(?:\.[0-9x]+)?|\busb3\b/i.test(usbText)) {
            record(combination.id, slot.sku, sku, "usb", `${sku}: claims USB 3.x without profile USB evidence [${snippet}]`);
          }
          if (hasPositiveTerm(claimClause, /\busb\s*2(?:\.0)?\b/i)
            && !/usb\s*2(?:\.0)?\b/i.test(usbText)) {
            record(combination.id, slot.sku, sku, "usb", `${sku}: claims USB 2.0 without profile USB evidence [${snippet}]`);
          }
          if (hasPositiveTerm(claimClause, /\busb[-\s]?c\b/i)
            && !/usb[-\s]?c\b/i.test(usbText)) {
            record(combination.id, slot.sku, sku, "usb", `${sku}: claims USB-C without profile USB evidence [${snippet}]`);
          }
          if (hasPositiveTerm(claimClause, /\busb\b/i) && !/usb/i.test(usbText)) {
            record(combination.id, slot.sku, sku, "usb", `${sku}: claims USB without profile USB evidence [${snippet}]`);
          }
          if (hasPositiveTerm(claimClause, /\bkvm\b/i) && !/kvm/i.test(positiveText)) {
            record(combination.id, slot.sku, sku, "usb", `${sku}: claims KVM without profile USB/KVM evidence [${snippet}]`);
          }
        }
      }
    }
  }

  return violations;
}
