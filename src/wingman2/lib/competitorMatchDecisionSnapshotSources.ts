import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const COMPETITOR_SOURCE_DIR = path.resolve(HERE, "../../../data-sources/competitors");

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function identityKey(manufacturer: string, sku: string): string {
  return `${text(manufacturer).toLowerCase()}::${text(sku).toUpperCase()}`;
}

export function cleanList(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return Array.from(new Set(values.map(text).filter(Boolean)));
}

function parseCsvRows(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  const input = source.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"' && quoted && input[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => text(cell))) rows.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }
  row.push(value);
  if (row.some((cell) => text(cell))) rows.push(row);
  return rows;
}

function normaliseCsvHeader(header: string): string {
  return text(header).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export interface CompetitorSourceFields {
  notesByKey: Map<string, string[]>;
  recommendationsByKey: Map<string, string>;
}

export function readCompetitorSourceFields(directory = COMPETITOR_SOURCE_DIR): CompetitorSourceFields {
  const notesByKey = new Map<string, string[]>();
  const recommendationsByKey = new Map<string, string>();
  let files: string[];
  try {
    files = fs.readdirSync(directory).filter((name) => name.endsWith(".csv")).sort();
  } catch {
    return { notesByKey, recommendationsByKey };
  }
  for (const file of files) {
    const parsed = parseCsvRows(fs.readFileSync(path.join(directory, file), "utf8"));
    if (parsed.length === 0) continue;
    const headers = parsed[0].map(normaliseCsvHeader);
    const manufacturerIndex = headers.indexOf("manufacturer");
    const modelIndex = headers.indexOf("model");
    const notesIndex = headers.indexOf("notes");
    const limitationsIndex = headers.indexOf("known_limitations");
    const recommendationIndex = headers.indexOf("closest_wyrestorm_sku_or_family");
    if (manufacturerIndex < 0 || modelIndex < 0) continue;
    for (const cells of parsed.slice(1)) {
      const manufacturer = text(cells[manufacturerIndex]);
      const model = text(cells[modelIndex]);
      if (!manufacturer || !model) continue;
      const key = identityKey(manufacturer, model);
      notesByKey.set(
        key,
        cleanList([
          notesIndex >= 0 ? cells[notesIndex] : "",
          limitationsIndex >= 0 ? cells[limitationsIndex] : "",
        ]).slice(0, 6),
      );
      recommendationsByKey.set(
        key,
        recommendationIndex >= 0 ? text(cells[recommendationIndex]) : "",
      );
    }
  }
  return { notesByKey, recommendationsByKey };
}

/** Fingerprint notes read directly from the competitor CSV sources. */
export function readCompetitorSourceNotes(directory = COMPETITOR_SOURCE_DIR): Map<string, string[]> {
  return readCompetitorSourceFields(directory).notesByKey;
}
