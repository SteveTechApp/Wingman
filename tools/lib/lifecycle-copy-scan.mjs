import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { RETIRED_LIFECYCLE_STATUSES, resolveSkuStatus } from "./sku-lifecycle.mjs";

/**
 * Free-text retired-SKU scanning for active story, positioning and call-card
 * records.
 *
 * Structured SKU fields are checked by the reconciliation surfaces. This scan
 * reads the copy fields of records whose own SKU is active, and reports any
 * retired (discontinued or do-not-spec) SKU mention that remains.
 *
 * Explicit exemptions:
 * - Story and positioning title fields (`plainEnglishName`, `productName`).
 *   Call-card display `name` fields are Wingman copy and stay scanned; they must
 *   use active SKUs.
 * - Call-card tags that match the active product's official product name in
 *   `products.csv`, compared after decoding HTML entities and dropping the
 *   trailing " - WyreStorm".
 * - Active-name variants: a retired SKU followed by a version suffix that names
 *   the active record's own SKU (for example "NHD-CTL-PRO v2" for NHD-CTL-PRO-V2).
 * - Compatibility tags: call-card tags that start with "Compatible".
 * - History notes: fields that hold history, provenance or copy-refresh
 *   metadata rather than current customer-facing copy.
 */

const OFFICIAL_NAME_FIELD_BY_SURFACE = {
  storyCopy: new Set(["plainEnglishName"]),
  positioningCopy: new Set(["productName"]),
  callCardCopy: new Set(),
};
const COMPATIBILITY_TAG_PATTERN = /^Compatible\b/i;
const HISTORY_NOTE_FIELD_PATTERN =
  /^(?:history(?:Notes?)?|changeHistory|revisionHistory|provenance|copyRefresh(?:Status|Source|Profile|Rule)|copyRepair(?:Status|Rule)|officialCopyStatus|officialUrl)$/i;

const SURFACE_LABELS = {
  storyCopy: "story copy",
  positioningCopy: "positioning copy",
  callCardCopy: "call-card copy",
};

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normaliseSkuKey(value) {
  return String(value ?? "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
}

function decodeHtmlEntities(value) {
  return String(value ?? "")
    .replace(/&#0*38;/g, "&")
    .replace(/&#x0*26;/gi, "&")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function titleKey(value) {
  return decodeHtmlEntities(value)
    .replace(/\s+-\s+WyreStorm\s*$/i, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;
  const source = String(text ?? "").replace(/^\uFEFF/, "");

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    const next = source[index + 1];
    if (character === '"' && quoted && next === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && next === "\n") index += 1;
      row.push(value);
      value = "";
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
    } else {
      value += character;
    }
  }
  row.push(value);
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

function loadOfficialProductNames(root) {
  const file = path.join(root, "data-sources", "wyrestorm", "products.csv");
  if (!fs.existsSync(file)) return new Map();
  const [headers = [], ...rows] = parseCsvRows(fs.readFileSync(file, "utf8"));
  const normalisedHeaders = headers.map((header) => header.trim().toLowerCase());
  const skuIndex = normalisedHeaders.indexOf("sku");
  const nameIndex = normalisedHeaders.indexOf("product_name");
  if (skuIndex < 0 || nameIndex < 0) return new Map();

  const names = new Map();
  for (const row of rows) {
    const sku = String(row[skuIndex] ?? "").trim().toUpperCase();
    const name = titleKey(row[nameIndex]);
    if (!sku || !name) continue;
    if (!names.has(sku)) names.set(sku, new Set());
    names.get(sku).add(name);
  }
  return names;
}

function retiredSkuPatterns(rows) {
  const retiredSkus = [];
  for (const [sku, row] of rows.entries()) {
    const status = String(row?.lifecycle_status ?? "").toLowerCase();
    if (RETIRED_LIFECYCLE_STATUSES.has(status)) retiredSkus.push(sku);
  }
  return retiredSkus
    .sort((a, b) => b.length - a.length || a.localeCompare(b))
    .map((sku) => ({
      sku,
      regex: new RegExp(`(?<![A-Za-z0-9-])${escapeRegExp(sku)}(?![A-Za-z0-9-])`, "gi"),
    }));
}

function isActiveNameVariant(text, index, length, ownSku) {
  const after = text.slice(index + length, index + length + 10);
  const suffix = after.match(/^\s*-?\s*v\d+\b/i)?.[0];
  if (!suffix) return false;
  return normaliseSkuKey(text.slice(index, index + length) + suffix) === normaliseSkuKey(ownSku);
}

function isOfficialNameTag(value, record, officialNames) {
  const key = titleKey(value);
  if (!key) return false;
  const names = officialNames.get(String(record.sku ?? "").trim().toUpperCase());
  return Boolean(names?.has(key));
}

function parseSourceFile(file) {
  if (!fs.existsSync(file)) return null;
  return ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""),
    ts.ScriptTarget.Latest,
    true,
  );
}

function objectRecord(node, nameProperty) {
  if (!ts.isObjectLiteralExpression(node)) return null;
  let sku = "";
  let hasName = false;
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    const name =
      ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)
        ? property.name.text
        : property.name.getText();
    if (name === "sku" && ts.isStringLiteral(property.initializer)) {
      sku = property.initializer.text;
    }
    if (name === nameProperty) hasName = true;
  }
  return sku && hasName ? { sku, node } : null;
}

function collectSourceRecords(files, nameProperty) {
  const records = [];
  for (const file of files) {
    const sourceFile = parseSourceFile(file);
    if (!sourceFile) continue;
    const visit = (node) => {
      const record = objectRecord(node, nameProperty);
      if (record) records.push(record);
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return records;
}

function stringFields(node, fieldPath = []) {
  const fields = [];
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    fields.push({ path: fieldPath, value: node.text });
  } else if (ts.isObjectLiteralExpression(node)) {
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const name =
        ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)
          ? property.name.text
          : property.name.getText();
      fields.push(...stringFields(property.initializer, [...fieldPath, name]));
    }
  } else if (ts.isArrayLiteralExpression(node)) {
    node.elements.forEach((element, index) =>
      fields.push(...stringFields(element, [...fieldPath, `[${index}]`])),
    );
  }
  return fields;
}

function jsonStringFields(value, fieldPath = []) {
  if (typeof value === "string") return [{ path: fieldPath, value }];
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => jsonStringFields(entry, [...fieldPath, `[${index}]`]));
  }
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, entry]) => jsonStringFields(entry, [...fieldPath, key]));
  }
  return [];
}

function fieldName(fieldPath) {
  for (let index = fieldPath.length - 1; index >= 0; index -= 1) {
    if (!/^\[\d+\]$/.test(fieldPath[index])) return fieldPath[index];
  }
  return "";
}

function displayPath(fieldPath) {
  return fieldPath.join(".").replace(/\.\[/g, "[");
}

export function collectLifecycleCopyMentions(root, rows) {
  const patterns = retiredSkuPatterns(rows);
  const officialNames = loadOfficialProductNames(root);
  const issues = {
    storyCopy: [],
    positioningCopy: [],
    callCardCopy: [],
  };

  const scanRecord = (surface, record, fields) => {
    if (resolveSkuStatus(record.sku, rows) !== "active") return;
    const label = SURFACE_LABELS[surface];

    for (const field of fields) {
      const pathName = fieldName(field.path);
      if (OFFICIAL_NAME_FIELD_BY_SURFACE[surface].has(pathName)) continue;
      if (HISTORY_NOTE_FIELD_PATTERN.test(pathName)) continue;
      if (surface === "callCardCopy" && pathName === "tags") {
        if (COMPATIBILITY_TAG_PATTERN.test(field.value.trim())) continue;
        if (isOfficialNameTag(field.value, record, officialNames)) continue;
      }

      for (const pattern of patterns) {
        pattern.regex.lastIndex = 0;
        let match;
        while ((match = pattern.regex.exec(field.value))) {
          if (isActiveNameVariant(field.value, match.index, match[0].length, record.sku)) continue;
          issues[surface].push({
            sku: pattern.sku,
            where: `${label} (${record.sku}.${displayPath(field.path)})`,
          });
        }
      }
    }
  };

  const storyFiles = [
    path.join(root, "src", "wingman2", "data", "productStories.ts"),
    path.join(root, "src", "wingman2", "data", "productStoriesRoster2026.ts"),
  ];
  for (const record of collectSourceRecords(storyFiles, "plainEnglishName")) {
    scanRecord("storyCopy", record, stringFields(record.node));
  }

  const positioningFile = path.join(root, "src", "wingman2", "data", "productPositioningCards.ts");
  for (const record of collectSourceRecords([positioningFile], "productName")) {
    scanRecord("positioningCopy", record, stringFields(record.node));
  }

  const callCardFile = path.join(root, "public", "product-call-card-products.json");
  if (fs.existsSync(callCardFile)) {
    const payload = JSON.parse(fs.readFileSync(callCardFile, "utf8"));
    const records = Array.isArray(payload) ? payload : payload.products ?? [];
    for (const record of records) {
      scanRecord("callCardCopy", record, jsonStringFields(record));
    }
  }

  return issues;
}
