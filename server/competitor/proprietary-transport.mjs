import { normaliseProductTechnology } from "./technology-normalizer.mjs";

function collectText(value, depth = 0) {
  if (depth > 3 || value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map((item) => collectText(item, depth + 1)).join(" ");
  if (typeof value === "object") return Object.values(value).map((item) => collectText(item, depth + 1)).join(" ");
  return "";
}

function productFields(input) {
  if (typeof input === "string") {
    return { raw: input, manufacturer: "", sku: "", model: "", summary: input };
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { raw: collectText(input), manufacturer: "", sku: "", model: "", summary: "" };
  }
  const read = (...keys) => {
    for (const key of keys) {
      const value = input[key];
      if (typeof value === "string" && value.trim()) return value.trim();
      if (typeof value === "number") return String(value);
    }
    return "";
  };
  const raw = collectText(input);
  return {
    raw,
    manufacturer: read("manufacturer", "brand", "vendor"),
    sku: read("sku", "model", "partNumber"),
    model: read("sku", "model", "partNumber"),
    summary: read("summary", "title", "name", "description", "text", "originalInput", "rawText") || raw,
  };
}

function extractExtronDtpModel(text) {
  const match = String(text).match(
    /\bDTP(?:2|3)?[\s-]*(?:CROSSPOINT[\s-]+\d+(?:[\s-]+4K)?|[TR][\s-]+\d+(?:[\s-]+(?:EU\/MK|D|FB)(?![A-Za-z0-9]))?)/i,
  );
  return match?.[0] ?? "";
}

function hasExplicitHdbasetCompatibility(text) {
  const cleaned = text.replace(/\bnot\s+hdbaset\b|\bnon[- ]?hdbaset\b|\bdoes not interoperate with hdbaset\b/gi, " ");
  return /\bhdbaset(?:[\s-]+standard)?[\s-]+(?:compatible|compliant|certified)\b|\bconfigurable for compatibility with hdbaset\b|\buses? hdbaset\b/i.test(
    cleaned,
  );
}

export function isDocumentedHdbasetNativeTransport(input) {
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

export function detectProprietaryHdbasetLikeTransport(input) {
  const fields = productFields(input);
  const raw = fields.raw;
  const manufacturerText = `${fields.manufacturer} ${raw}`;

  const extronContext = /extron/i.test(manufacturerText);
  const dtpModel = extractExtronDtpModel(raw);
  const dtpHint = Boolean(dtpModel) || (extronContext && /\bdtp(?:2|3)?\b/i.test(raw));
  if (dtpHint) {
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
    (/\bcyp\b/i.test(manufacturerText) && /proprietary\s+cat|avx/i.test(raw))
  ) {
    return {
      vendorTechnology: "CYP AVX",
      kind: "hdbaset-like",
      transportValue: "hdbaset-like",
      label: "CYP AVX (proprietary CAT)",
    };
  }

  const hasNdiHx = /\bndi[\s|/-]*hx\b/i.test(raw);
  const syContext = /\b(?:sy\s+electronics|sy|xcalibur)\b/i.test(manufacturerText);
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

  const amxContext = /\bamx\b/i.test(manufacturerText);
  const dxlinkHint = /\bdxlink\b/i.test(raw) || (amxContext && /\b(?:dvx|dgx)\b/i.test(raw));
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

  if (/twisted[- ]pair\s+av/i.test(raw) && /proprietary/i.test(raw)) {
    return {
      vendorTechnology: "Proprietary twisted-pair AV",
      kind: "hdbaset-like",
      transportValue: "hdbaset-like",
      label: "Proprietary twisted-pair AV (HDBaseT-like)",
    };
  }

  return null;
}

export function proprietaryHdbasetLikeNote(transport) {
  const name = transport.kind === "dtp" ? "Extron DTP" : transport.vendorTechnology;
  return `Similar technology: ${name} is proprietary twisted-pair extension technology that behaves like HDBaseT. It is not plug-compatible with standard HDBaseT by default; confirm a documented compatibility mode or replace both link ends.`;
}
