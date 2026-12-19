#!/usr/bin/env node
// Keeps Dockerfile.server able to run the canonical product-data compiler.
//
// build-product-data-sources.mjs runs inside the backend image during the
// Docker build. Any local helper it imports, directly or through another
// helper, must be copied to the matching /app/tools/... path before that RUN
// step. A missing or misplaced COPY only fails later in Docker CI, so this
// check reads the import graph and the Dockerfile directly.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..");
export const BUILD_SCRIPT_PATH = "tools/build-product-data-sources.mjs";
export const DOCKERFILE_PATH = "Dockerfile.server";

function codeTokens(source) {
  const text = String(source);
  const tokens = [];
  let index = 0;

  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === "/" && next === "/") {
      index += 2;
      while (index < text.length && text[index] !== "\n") index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      index += 2;
      while (index < text.length && !(text[index] === "*" && text[index + 1] === "/")) index += 1;
      index += 2;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      const quote = char;
      let value = "";
      index += 1;
      while (index < text.length && text[index] !== quote) {
        if (text[index] === "\\" && index + 1 < text.length) {
          value += text[index + 1];
          index += 2;
          continue;
        }
        value += text[index];
        index += 1;
      }
      index += 1;
      tokens.push({ type: "string", value });
      continue;
    }
    if (/[A-Za-z_$]/.test(char)) {
      let value = char;
      index += 1;
      while (index < text.length && /[A-Za-z0-9_$]/.test(text[index])) {
        value += text[index];
        index += 1;
      }
      tokens.push({ type: "identifier", value });
      continue;
    }
    tokens.push({ type: "punctuation", value: char });
    index += 1;
  }

  return tokens;
}

/** Relative module specifiers imported by a source file, in source order. */
export function localImportSpecifiers(source) {
  const tokens = codeTokens(source);
  const specifiers = [];

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const next = tokens[index + 1];
    const afterNext = tokens[index + 2];
    let candidate = null;

    if (token.type === "identifier" && token.value === "from" && next?.type === "string") {
      candidate = next.value;
    } else if (token.type === "identifier" && token.value === "import") {
      if (next?.type === "string") candidate = next.value;
      else if (next?.value === "(" && afterNext?.type === "string") candidate = afterNext.value;
    }
    if (candidate?.startsWith(".") && !specifiers.includes(candidate)) specifiers.push(candidate);
  }

  return specifiers;
}

function resolveImport(fromPath, specifier) {
  return path.posix.normalize(path.posix.join(path.posix.dirname(fromPath), specifier));
}

/** Every local helper reachable from the build script through relative imports. */
export function importedLocalHelpers(rootDir = REPO_ROOT, entryPath = BUILD_SCRIPT_PATH) {
  const seen = new Set([entryPath]);
  const helpers = new Set();
  const queue = [entryPath];

  while (queue.length) {
    const current = queue.shift();
    const source = readFileSync(path.join(rootDir, current), "utf8");
    for (const specifier of localImportSpecifiers(source)) {
      const dependency = resolveImport(current, specifier);
      if (seen.has(dependency)) continue;
      seen.add(dependency);
      helpers.add(dependency);
      queue.push(dependency);
    }
  }

  return [...helpers].sort();
}

function dockerfileLines(dockerfile) {
  return String(dockerfile)
    .replace(/\\\r?\n/g, " ")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

function parseCopyInstruction(line) {
  let rest = line.replace(/^COPY\s+/i, "").trim();
  while (rest.startsWith("--")) {
    const argumentEnd = rest.search(/\s/);
    if (argumentEnd === -1) return null;
    rest = rest.slice(argumentEnd).trim();
  }
  if (rest.startsWith("[")) {
    try {
      const parts = JSON.parse(rest);
      if (Array.isArray(parts) && parts.length >= 2 && parts.every((part) => typeof part === "string")) {
        return { sources: parts.slice(0, -1), destination: parts.at(-1) };
      }
    } catch {
      return null;
    }
  }
  const args = rest.split(/\s+/).filter(Boolean);
  if (args.length < 2) return null;
  return { sources: args.slice(0, -1), destination: args.at(-1) };
}

function resolveContainerPath(workdir, value) {
  const normalised = value.replaceAll("\\", "/");
  return normalised.startsWith("/")
    ? path.posix.normalize(normalised)
    : path.posix.normalize(path.posix.join(workdir, normalised));
}

function normalizeSource(source) {
  const normalised = source.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
  return normalised || ".";
}

function copiedContainerPath(copy, sourcePath, helperPath) {
  const source = normalizeSource(sourcePath);
  const destinationIsDirectory = copy.destination.endsWith("/") || copy.sources.length > 1;

  if (source === ".") return path.posix.join(copy.destinationPath, helperPath);
  if (source === helperPath) {
    return destinationIsDirectory
      ? path.posix.join(copy.destinationPath, path.posix.basename(helperPath))
      : copy.destinationPath;
  }
  if (helperPath.startsWith(`${source}/`)) {
    return path.posix.join(copy.destinationPath, helperPath.slice(source.length + 1));
  }
  return null;
}

/**
 * Helpers that Dockerfile.server does not copy to the expected /app/tools/...
 * path before the command that runs build-product-data-sources.mjs.
 */
export function missingDockerfileCopies(dockerfile, helperPaths, entryPath = BUILD_SCRIPT_PATH) {
  const copies = [];
  let workdir = "/";
  let buildWorkdir = null;

  for (const line of dockerfileLines(dockerfile)) {
    const keyword = line.split(/\s+/, 1)[0].toUpperCase();
    if (keyword === "WORKDIR") {
      workdir = resolveContainerPath(workdir, line.slice("WORKDIR".length).trim());
      continue;
    }
    if (keyword === "RUN" && line.includes(entryPath)) {
      buildWorkdir = workdir;
      break;
    }
    if (keyword === "COPY") {
      const copy = parseCopyInstruction(line);
      if (copy) {
        copies.push({
          ...copy,
          destinationPath: resolveContainerPath(workdir, copy.destination),
        });
      }
    }
  }

  const expectedBase = buildWorkdir ?? workdir;
  return helperPaths.filter((helperPath) => {
    const expectedPath = path.posix.join(expectedBase, helperPath);
    return !copies.some((copy) =>
      copy.sources.some(
        (sourcePath) => copiedContainerPath(copy, sourcePath, helperPath) === expectedPath,
      ),
    );
  });
}

export function checkServerDockerHelpers(rootDir = REPO_ROOT) {
  const helpers = importedLocalHelpers(rootDir);
  const dockerfile = readFileSync(path.join(rootDir, DOCKERFILE_PATH), "utf8");
  return { helpers, missing: missingDockerfileCopies(dockerfile, helpers) };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    const { helpers, missing } = checkServerDockerHelpers();
    if (missing.length) {
      console.error(
        `[server-docker-helpers] ${DOCKERFILE_PATH} must copy every local helper imported by ${BUILD_SCRIPT_PATH} to /app/tools/... before its RUN step:`,
      );
      for (const helper of missing) console.error(`  - ${helper}`);
      process.exit(1);
    }
    console.log(
      `[server-docker-helpers] OK - ${DOCKERFILE_PATH} copies all ${helpers.length} local helpers imported by ${BUILD_SCRIPT_PATH}.`,
    );
  } catch (caught) {
    console.error(
      `[server-docker-helpers] ${caught instanceof Error ? caught.message : String(caught)}`,
    );
    process.exit(1);
  }
}
