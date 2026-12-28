import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const toolsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(toolsDir, "..");
const nodeCommand = process.execPath;
const backendEntry = path.join(repoRoot, "server", "competitor-lookup-server.mjs");
const viteEntry = path.join(repoRoot, "node_modules", "vite", "bin", "vite.js");
const children = new Set();
let stopping = false;

function readDotEnv() {
  const values = new Map();
  let source = "";
  try {
    source = fs.readFileSync(path.join(repoRoot, ".env"), "utf8");
  } catch {
    return values;
  }
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values.set(match[1], value);
  }
  return values;
}

function backendSyncEnabled() {
  const explicit = process.env.VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC;
  const configured = explicit !== undefined ? explicit : readDotEnv().get("VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC") ?? "";
  return configured.trim().toLowerCase() === "true";
}

if (!backendSyncEnabled()) {
  console.error("[wingman-dev] Project backend sync is not enabled for the UI.");
  console.error("[wingman-dev] Create .env from the example so projects save through the local API:");
  console.error("[wingman-dev]   cp .env.example .env");
  console.error("[wingman-dev] Or set VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC=true.");
  process.exit(1);
}

function start(label, entry, args = []) {
  const child = spawn(nodeCommand, [entry, ...args], {
    cwd: repoRoot,
    env: process.env,
    stdio: "inherit",
    windowsHide: true,
  });

  children.add(child);
  child.once("exit", (code, signal) => {
    children.delete(child);
    if (stopping) return;

    const reason = signal ? `signal ${signal}` : `exit code ${code ?? 1}`;
    console.error(`[wingman-dev] ${label} stopped with ${reason}. Stopping the remaining service.`);
    stopAll(code ?? 1);
  });

  child.once("error", (error) => {
    console.error(`[wingman-dev] Could not start ${label}: ${error.message}`);
    stopAll(1);
  });
}

function stopAll(exitCode = 0) {
  if (stopping) return;
  stopping = true;

  for (const child of children) {
    child.kill("SIGTERM");
  }

  setTimeout(() => process.exit(exitCode), 250).unref();
}

process.once("SIGINT", () => stopAll(0));
process.once("SIGTERM", () => stopAll(0));

console.log("[wingman-dev] Starting product/compare API on http://127.0.0.1:8787");
start("backend API", backendEntry);

console.log("[wingman-dev] Starting Wingman UI on http://127.0.0.1:3000");
start("frontend UI", viteEntry);
