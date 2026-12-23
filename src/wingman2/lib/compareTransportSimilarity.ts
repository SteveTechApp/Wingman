import { normaliseProductTechnology } from "./technologyNormalizer";

export type SimilarTransportKind = "dtp" | "hdbaset-like";

export type ProprietaryHdbasetLikeTransport = {
  vendorTechnology: string;
  kind: SimilarTransportKind;
  transportValue: SimilarTransportKind;
  label: string;
};

type LooseRecord = Record<string, unknown>;

function collectText(value: unknown, depth = 0): string {
  if (depth > 3 || value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map((item) => collectText(item, depth + 1)).join(" ");
  if (typeof value === "object") {
    return Object.values(value as LooseRecord).map((item) => collectText(item, depth + 1)).join(" ");
  }
  return "";
}

function productFields(input: unknown): {
  raw: string;
  manufacturer: string;
  sku: string;
  productClass: string;
  transport: string;
  technology: string;
  summary: string;
} {
  if (typeof input === "string") {
    const raw = input;
    return {
      raw,
      manufacturer: "",
      sku: "",
      productClass: "",
      transport: "",
      technology: "",
      summary: raw,
    };
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { raw: collectText(input), manufacturer: "", sku: "", productClass: "", transport: "", technology: "", summary: "" };
  }
  const record = input as LooseRecord;
  const read = (...keys: string[]) => {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) return value.trim();
      if (typeof value === "number") return String(value);
    }
    return "";
  };
  const raw = collectText(record);
  return {
    raw,
    manufacturer: read("manufacturer", "brand", "vendor"),
    sku: read("sku", "model", "partNumber"),
    productClass: read("productClass", "category", "domain", "specClass"),
    transport: read("transport", "transportLabel"),
    technology: read("technology", "technologyType"),
    summary: read("summary", "title", "name", "description", "text", "originalInput", "rawText") || raw,
  };
}

function extractExtronDtpModel(text: string): string {
  const match = text.match(
    /\bDTP(?:2|3)?[\s-]*(?:CROSSPOINT[\s-]+\d+(?:[\s-]+4K)?|[TR][\s-]+\d+(?:[\s-]+(?:EU\/MK|D|FB)(?![A-Za-z0-9]))?)/i,
  );
  return match?.[0] ?? "";
}

function hasExplicitHdbasetCompatibility(text: string): boolean {
  const cleaned = text.replace(/\bnot\s+hdbaset\b|\bnon[- ]?hdbaset\b|\bdoes not interoperate with hdbaset\b/gi, " ");
  return /\bhdbaset(?:[\s-]+standard)?[\s-]+(?:compatible|compliant|certified)\b|\bconfigurable for compatibility with hdbaset\b|\buses? hdbaset\b/i.test(
    cleaned,
  );
}

/**
 * Detect vendor-proprietary twisted-pair extension transports that behave like
 * HDBaseT (Extron DTP, CYP AVX, SY HX, AMX DXLink, and similar proprietary CAT
 * transports). A documented HDBaseT-compatible model returns null: it is native
 * HDBaseT for comparison purposes, not merely similar.
 */
export function detectProprietaryHdbasetLikeTransport(
  input: unknown,
): ProprietaryHdbasetLikeTransport | null {
  const fields = productFields(input);
  const raw = fields.raw;
  const lowerRaw = raw.toLowerCase();

  // DTP model tokens are specific enough to identify Extron DTP without the
  // brand in the input (for example a bare "DTP2 R 211" search or SKU).
  const extronContext = /extron/i.test(`${fields.manufacturer} ${raw}`);
  const dtpModel = extractExtronDtpModel(raw);
  const dtpHint = Boolean(dtpModel) || (extronContext && /\bdtp(?:2|3)?\b/i.test(raw));
  if (dtpHint) {
    // Use only Extron identity and the extracted model here. Competitor profile
    // metadata can contain registry evidence prose such as "models listed as
    // HDBaseT compatible", which must not upgrade an unlisted DTP model.
    const sku = dtpModel || (fields.manufacturer ? fields.sku : "");
    const profile = normaliseProductTechnology({
      manufacturer: "Extron",
      sku,
      model: sku,
      technology: "DTP",
    });
    if (profile.vendorTechnology === "Extron DTP" && profile.canonicalTransport === "HDBaseT") {
      return null;
    }
    return {
      vendorTechnology: "Extron DTP",
      kind: "dtp",
      transportValue: "dtp",
      label: "Extron DTP (proprietary)",
    };
  }

  if (
    /\bavx(?:-\d|[-_ ]|$)/i.test(raw) ||
    (/\bcyp\b/i.test(`${fields.manufacturer} ${raw}`) && /proprietary\s+cat|avx/i.test(raw))
  ) {
    return {
      vendorTechnology: "CYP AVX",
      kind: "hdbaset-like",
      transportValue: "hdbaset-like",
      label: "CYP AVX (proprietary CAT)",
    };
  }

  const hasNdiHx = /\bndi[\s|/-]*hx\b/i.test(raw);
  const syContext = /\b(?:sy\s+electronics|sy|xcalibur)\b/i.test(`${fields.manufacturer} ${raw}`);
  const syHxHint =
    !hasNdiHx &&
    (/\bhx\s+over\s+cat\b/i.test(raw) ||
      /\bproprietary\s+hx\b/i.test(raw) ||
      (syContext && (/\bhx\b/i.test(raw) || /\bxcalibur\b/i.test(raw))));
  if (syHxHint) {
    return {
      vendorTechnology: "SY HX",
      kind: "hdbaset-like",
      transportValue: "hdbaset-like",
      label: "SY HX (proprietary CAT)",
    };
  }

  const amxContext = /\bamx\b/i.test(`${fields.manufacturer} ${raw}`);
  const dxlinkHint =
    /\bdxlink\b/i.test(raw) || (amxContext && /\b(?:dvx|dgx)\b/i.test(raw));
  const hasCopperDxlink = /\b(?:twisted[- ]pair|cat\s*\d?[a-z]?|cat6a?|cat5e?|copper)\b/i.test(raw);
  const dxlinkFiberOnly =
    /\bdxf(?:p)?-(?:tx|rx)/i.test(raw) ||
    (/\b(?:fiber|fibre)\b/i.test(raw) && !hasCopperDxlink);
  if (dxlinkHint && !dxlinkFiberOnly) {
    return {
      vendorTechnology: "AMX DXLink",
      kind: "hdbaset-like",
      transportValue: "hdbaset-like",
      label: "AMX DXLink (proprietary twisted pair)",
    };
  }

  if (hasExplicitHdbasetCompatibility(raw) && !/\bproprietary\b/i.test(raw)) return null;

  if (/\bproprietary\s+(?:cat\w*|copper|twisted[- ]pair)\b/i.test(raw)) {
    const brand = fields.manufacturer.trim();
    return {
      vendorTechnology: brand ? `${brand} proprietary twisted-pair AV` : "Proprietary twisted-pair AV",
      kind: "hdbaset-like",
      transportValue: "hdbaset-like",
      label: brand ? `${brand} proprietary CAT (HDBaseT-like)` : "Proprietary CAT (HDBaseT-like)",
    };
  }

  // Last resort for generic profile text that names the proprietary CAT
  // transport without a recognised vendor token.
  if (/twisted[- ]pair\s+av/i.test(lowerRaw) && /proprietary/i.test(lowerRaw)) {
    return {
      vendorTechnology: "Proprietary twisted-pair AV",
      kind: "hdbaset-like",
      transportValue: "hdbaset-like",
      label: "Proprietary twisted-pair AV (HDBaseT-like)",
    };
  }

  return null;
}

/** True when the model is explicitly listed in the technology registry as HDBaseT-compatible. */
export function isDocumentedHdbasetNativeTransport(input: unknown): boolean {
  const fields = productFields(input);
  const dtpModel = extractExtronDtpModel(fields.raw);
  if (!dtpModel) return false;
  const profile = normaliseProductTechnology({
    manufacturer: "Extron",
    sku: dtpModel,
    model: dtpModel,
    technology: "DTP",
  });
  return (
    profile.vendorTechnology === "Extron DTP" &&
    profile.canonicalTransport === "HDBaseT" &&
    profile.standardRelationship !== "proprietary"
  );
}

export function proprietaryHdbasetLikeNote(transport: ProprietaryHdbasetLikeTransport): string {
  const name = transport.kind === "dtp" ? "Extron DTP" : transport.vendorTechnology;
  return `Similar technology: ${name} is proprietary twisted-pair extension technology that behaves like HDBaseT. It is not plug-compatible with standard HDBaseT by default; confirm a documented compatibility mode or replace both link ends.`;
}

function standardHdbasetEvidence(input: unknown): boolean {
  const fields = productFields(input);
  const combined = [fields.transport, fields.raw].filter(Boolean).join(" ");
  if (!/\bhdbaset\b|\bhdbt\b/i.test(combined)) return false;
  if (/not\s+hdbaset\b|\bnon[- ]?hdbaset\b|does not interoperate with hdbaset/i.test(combined)) return false;
  // A candidate whose only transport evidence is the competitor's proprietary
  // label is not standard HDBaseT.
  return true;
}

/**
 * Return the similarity note when either side uses a proprietary
 * HDBaseT-like twisted-pair technology and the other side is standard HDBaseT.
 * Returns null for all other transport pairs so ordinary gap/match logic holds.
 */
export function hdbasetSimilarityNoteForPair(
  left: unknown,
  right: unknown,
): { note: string; proprietary: ProprietaryHdbasetLikeTransport; side: "left" | "right" } | null {
  const leftProprietary = detectProprietaryHdbasetLikeTransport(left);
  const rightProprietary = detectProprietaryHdbasetLikeTransport(right);
  if (leftProprietary && !rightProprietary && standardHdbasetEvidence(right)) {
    return { note: proprietaryHdbasetLikeNote(leftProprietary), proprietary: leftProprietary, side: "left" };
  }
  if (rightProprietary && !leftProprietary && standardHdbasetEvidence(left)) {
    return { note: proprietaryHdbasetLikeNote(rightProprietary), proprietary: rightProprietary, side: "right" };
  }
  return null;
}

export function isHdbasetLikeProprietaryTransport(input: unknown): boolean {
  return Boolean(detectProprietaryHdbasetLikeTransport(input));
}
