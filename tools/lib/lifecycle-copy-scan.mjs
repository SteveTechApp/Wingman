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
 *
 * Retired SKUs are also matched as loose spellings (for example "HALO 80" for
 * HALO-80), and distinctive official product names of retired SKUs are scanned
 * too. Product-media display names and alt text are scanned on active records.
 */

const OFFICIAL_NAME_FIELD_BY_SURFACE = {
  storyCopy: new Set(["plainEnglishName"]),
  positioningCopy: new Set(["productName"]),
  callCardCopy: new Set(),
  productMediaCopy: new Set(),
};
const COMPATIBILITY_TAG_PATTERN = /^Compatible\b/i;
const HISTORY_NOTE_FIELD_PATTERN =
  /^(?:history(?:Notes?)?|changeHistory|revisionHistory|provenance|copyRefresh(?:Status|Source|Profile|Rule)|copyRepair(?:Status|Rule)|officialCopyStatus|officialUrl)$/i;

const SURFACE_LABELS = {
  storyCopy: "story copy",
  positioningCopy: "positioning copy",
  callCardCopy: "call-card copy",
  productMediaCopy: "product media copy",
};

const MIN_PRODUCT_NAME_LENGTH = 18;
const MIN_PRODUCT_NAME_WORDS = 3;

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

function loadOfficialProductTitles(root) {
  const file = path.join(root, "data-sources", "wyrestorm", "products.csv");
  if (!fs.existsSync(file)) return new Map();
  const [headers = [], ...rows] = parseCsvRows(fs.readFileSync(file, "utf8"));
  const normalisedHeaders = headers.map((header) => header.trim().toLowerCase());
  const skuIndex = normalisedHeaders.indexOf("sku");
  const nameIndex = normalisedHeaders.indexOf("product_name");
  if (skuIndex < 0 || nameIndex < 0) return new Map();

  const titles = new Map();
  for (const row of rows) {
    const sku = String(row[skuIndex] ?? "").trim().toUpperCase();
    const title = decodeHtmlEntities(row[nameIndex])
      .replace(/\s+-\s+WyreStorm\s*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!sku || !title) continue;
    if (!titles.has(sku)) titles.set(sku, []);
    if (!titles.get(sku).includes(title)) titles.get(sku).push(title);
  }
  return titles;
}

function retiredRows(rows) {
  return [...rows.entries()]
    .filter(([, row]) => RETIRED_LIFECYCLE_STATUSES.has(String(row?.lifecycle_status ?? "").toLowerCase()))
    .map(([sku]) => sku);
}

function retiredSkuPatterns(rows) {
  return retiredRows(rows)
    .sort((a, b) => b.length - a.length || a.localeCompare(b))
    .map((sku) => {
      const parts = sku.split(/[-_ ]+/).filter(Boolean).map(escapeRegExp);
      return {
        sku,
        kind: "sku",
        // Exact and loose spellings share one pattern: optional separators match
        // "HALO-80", "HALO 80", "HALO_80" and "HALO80".
        regex: new RegExp(`(?<![A-Za-z0-9-])${parts.join("[-_ ]*")}(?![A-Za-z0-9-])`, "gi"),
      };
    });
}

function titleTokens(value) {
  return titleKey(value).split(/[^a-z0-9]+/).filter((token) => token.length > 1);
}

function isNearActiveTitle(title, activeTitles) {
  const tokens = new Set(titleTokens(title));
  if (tokens.size === 0) return false;
  for (const activeTitle of activeTitles) {
    const activeTokens = new Set(titleTokens(activeTitle));
    let shared = 0;
    for (const token of tokens) if (activeTokens.has(token)) shared += 1;
    const union = tokens.size + activeTokens.size - shared;
    if (union > 0 && shared / union >= 0.6) return true;
  }
  return false;
}

function retiredProductNamePatterns(root, rows) {
  const titles = loadOfficialProductTitles(root);
  const activeTitleKeys = new Set();
  const activeTitles = [];
  for (const [sku, row] of rows.entries()) {
    if (String(row?.lifecycle_status ?? "").toLowerCase() !== "active") continue;
    for (const title of titles.get(String(sku).toUpperCase()) ?? []) {
      activeTitleKeys.add(titleKey(title));
      activeTitles.push(title);
    }
  }

  const patterns = [];
  for (const sku of retiredRows(rows)) {
    for (const title of titles.get(String(sku).toUpperCase()) ?? []) {
      if (title.length < MIN_PRODUCT_NAME_LENGTH) continue;
      if (title.split(/\s+/).length < MIN_PRODUCT_NAME_WORDS) continue;
      if (activeTitleKeys.has(titleKey(title))) continue;
      if (isNearActiveTitle(title, activeTitles)) continue;
      const pieces = title
        .split(/\s+/)
        .map((part) => escapeRegExp(part).replace(/-/g, "[-–—]"));
      patterns.push({
        sku,
        kind: "product name",
        regex: new RegExp(`(?<![A-Za-z0-9])${pieces.join("(?:\\s|[-–—])+")}(?![A-Za-z0-9])`, "gi"),
      });
    }
  }
  return patterns;
}

function retiredCopyPatterns(root, rows) {
  return [...retiredSkuPatterns(rows), ...retiredProductNamePatterns(root, rows)];
}

function isActiveNameVariant(text, index, ownSku) {
  const ownKey = normaliseSkuKey(ownSku);
  if (!ownKey) return false;
  const tail = text.slice(index).match(/^[A-Za-z0-9]+(?:[-_ ][A-Za-z0-9]+)*/)?.[0];
  if (!tail) return false;
  let key = "";
  for (const part of tail.split(/[-_ ]+/)) {
    key = normaliseSkuKey(key + part);
    if (key === ownKey) return true;
    if (key.length >= ownKey.length) break;
  }
  return false;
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

function productMediaCopyFields(record) {
  const fields = [];
  if (typeof record?.productName === "string") {
    fields.push({ path: ["productName"], value: record.productName });
  }
  if (typeof record?.front?.alt === "string") {
    fields.push({ path: ["front", "alt"], value: record.front.alt });
  }
  if (Array.isArray(record?.gallery)) {
    record.gallery.forEach((media, index) => {
      if (typeof media?.alt === "string") {
        fields.push({ path: ["gallery", `[${index}]`, "alt"], value: media.alt });
      }
    });
  }
  return fields;
}

export function collectLifecycleCopyMentions(root, rows) {
  const patterns = retiredCopyPatterns(root, rows);
  const officialNames = loadOfficialProductNames(root);
  const issues = {
    storyCopy: [],
    positioningCopy: [],
    callCardCopy: [],
    productMediaCopy: [],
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

      const seenSkus = new Set();
      for (const pattern of patterns) {
        pattern.regex.lastIndex = 0;
        let match;
        while ((match = pattern.regex.exec(field.value))) {
          if (seenSkus.has(pattern.sku)) continue;
          if (isActiveNameVariant(field.value, match.index, record.sku)) continue;
          seenSkus.add(pattern.sku);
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

  const productMediaFile = path.join(root, "public", "product-media-index.json");
  if (fs.existsSync(productMediaFile)) {
    const payload = JSON.parse(fs.readFileSync(productMediaFile, "utf8"));
    for (const record of Array.isArray(payload.products) ? payload.products : []) {
      scanRecord("productMediaCopy", record, productMediaCopyFields(record));
    }
  }

  return issues;
}
