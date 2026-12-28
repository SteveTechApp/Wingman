/**
 * End-to-end proposal DOCX check: boots the REAL API server (file-mode,
 * throwaway data dir) and the Vite dev UI on distinct ports, drives a browser
 * through the current guided Discovery template flow to Recommendations and
 * Proposal, exports the formatted DOCX, and verifies the download is a real
 * .docx (PK magic bytes) with the captured proposal content and no pricing.
 *
 * Flow:
 *   1. Discovery: choose the sports venue template, capture zoned TVs, menu
 *      boards and four available feeds through the guided questions.
 *   2. Recommendations -> Proposal: build the AV proposal draft from the
 *      resolved recommendations.
 *   3. Fill customer/project details, record the AV-network dependency in the
 *      real export gate, then export the engineering appendix.
 *   4. Read the DOCX archive and confirm the proposal content survived.
 *
 * Run: node tools/e2e-proposal-docx-check.mjs
 * Ports: API 8893 / UI 4183 (distinct from the e2e smoke 8892/4182,
 * contract 8898, agents 8877).
 */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { launchBrowser } from "./lib/browser-launch.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const API_PORT = Number(process.env.PROPOSAL_E2E_API_PORT || 8893);
const UI_PORT = Number(process.env.PROPOSAL_E2E_UI_PORT || 4183);
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const UI_BASE = `http://127.0.0.1:${UI_PORT}`;

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wingman-proposal-e2e-"));
const apiLogFd = fs.openSync(path.join(dataDir, "api.log"), "a");
const uiLogFd = fs.openSync(path.join(dataDir, "ui.log"), "a");

let apiChild = null;
let uiChild = null;

function stopWindowsPortListener(port) {
  if (process.platform !== "win32") return;
  const command = [
    `$ids = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue`,
    "| Select-Object -ExpandProperty OwningProcess -Unique;",
    "foreach ($id in $ids) {",
    "if ($id) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }",
    "}",
  ].join(" ");
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-Command", command], { stdio: "ignore" });
  } catch {
    // Best-effort cleanup for stale local listeners.
  }
}

async function waitForHealth(baseUrl, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
      lastError = `HTTP ${res.status}`;
    } catch (error) {
      lastError = error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`[proposal-e2e] ${label} did not become healthy in time (${lastError}). Logs kept at ${dataDir}/`);
}

async function openSportsRoom(page) {
  await page.addInitScript(() => localStorage.setItem("wingman-ui-mode-v1", "guided"));
  await page.goto(`${UI_BASE}/wingman`, { waitUntil: "networkidle", timeout: 60_000 });
  await page.getByRole("link", { name: /Build a Room/i }).click();
  const startNew = page.getByRole("button", { name: "Start new project", exact: true });
  const startTemplate = page.getByRole("button", { name: "Choose a room template" });
  await startTemplate.or(startNew).first().waitFor({ state: "visible", timeout: 15_000 });
  if (await startNew.isVisible()) await startNew.click();
  await startTemplate.click();
  await page.getByTestId("discovery-market-hospitality").click();
  await page.getByTestId("discovery-environment-sports").click();
  await page.getByRole("button", { name: "Answer room questions", exact: true }).click();

  await page.getByRole("button", { name: /Zoned TVs for matches/ }).click();
  await page.getByRole("button", { name: /Menu boards and digital signage/ }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Number of zoned TVs" }).fill("12");
  await page.getByRole("spinbutton", { name: /Number of menu boards/ }).fill("3");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Choose separately by area or screen" }).click();
  await page.getByRole("spinbutton", { name: "Available feeds" }).fill("4");
  await page.getByRole("button", { name: "Check answers", exact: true }).click();
  console.log("[proposal-e2e] Completed the guided sports-venue Discovery walk (12 TVs, 3 menu boards, 4 feeds).");
}

async function buildProposalDraft(page) {
  await page.getByRole("button", { name: "See recommended products" }).click();
  await page.getByRole("button", { name: "Build AV proposal draft" }).click({ timeout: 30_000 });
  await page.getByRole("heading", { name: "Review and export", exact: true }).waitFor({ state: "visible", timeout: 20_000 });
  const projectId = new URL(page.url()).searchParams.get("projectId");
  if (!projectId) throw new Error("[proposal-e2e] Proposal opened without a project ID.");
  await page.waitForFunction((id) => {
    const store = JSON.parse(localStorage.getItem("wingman-project-store-v1") ?? "{}");
    return store.projects?.find((project) => project.id === id)?.proposal?.approvalStatus === "draft";
  }, projectId, { timeout: 15_000 });
  console.log(`[proposal-e2e] Recommendations built proposal draft ${projectId}.`);
}

function inputByLabel(page, labelText) {
  return page.locator("label.wm-proposal-field").filter({ hasText: labelText }).locator("input").first();
}

async function fillProposalDetails(page) {
  await page.getByRole("button", { name: "Customer and project" }).click();
  await inputByLabel(page, "Customer / organisation").fill("Acme Holdings Ltd");
  await inputByLabel(page, "Project name").fill("Hospitality sports bar AV system");
  await inputByLabel(page, "Proposal reference").fill("WQR-0912");
  await page.waitForTimeout(400);

  await page.getByRole("button", { name: "Review and export" }).click();
  const recordDependency = page.getByRole("button", { name: /Record .* as a documented dependency/ });
  while (await recordDependency.first().isVisible({ timeout: 500 }).catch(() => false)) {
    await recordDependency.first().click();
    await page.waitForTimeout(200);
  }
  await page.getByLabel("Document to export").selectOption("engineering");
  const word = page.getByRole("button", { name: "Export formatted DOCX", exact: true });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline && !(await word.isEnabled())) {
    if (await recordDependency.first().isVisible({ timeout: 300 }).catch(() => false)) {
      await recordDependency.first().click();
    }
    await page.waitForTimeout(300);
  }
  if (!(await word.isEnabled())) {
    const validation = await page.locator(".wm-proposal-validation-gate").innerText().catch(() => "No export validation panel rendered.");
    const finalGrid = await page.locator(".wm-proposal-final-grid").innerText().catch(() => "");
    throw new Error(`[proposal-e2e] DOCX export remains blocked after the real scenario. Validation: ${validation}. Final review: ${finalGrid}`);
  }
  console.log("[proposal-e2e] Proposal details filled and technical release gate cleared.");
}

async function exportAndVerifyDocx(page) {
  const exportButton = page.getByRole("button", { name: "Export formatted DOCX", exact: true });
  await exportButton.waitFor({ state: "visible", timeout: 10_000 });
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    exportButton.click(),
  ]);

  const fileName = download.suggestedFilename();
  if (!fileName.endsWith(".docx")) {
    throw new Error(`[proposal-e2e] DOCX export produced unexpected file name "${fileName}".`);
  }
  const filePath = await download.path();
  const buffer = fs.readFileSync(filePath);
  const magic = buffer.subarray(0, 4);
  const isPkZip =
    buffer.length > 512 &&
    magic[0] === 0x50 && magic[1] === 0x4b &&
    magic[2] >= 0x03 && magic[2] <= 0x08;
  if (!isPkZip) {
    throw new Error(`[proposal-e2e] Exported "${fileName}" is not a valid .docx: first bytes ${[...magic].map((b) => b.toString(16).padStart(2, "0")).join(" ")}, length ${buffer.length}.`);
  }
  const zip = await JSZip.loadAsync(buffer);
  const documentXml = await zip.file("word/document.xml")?.async("string");
  if (!documentXml) throw new Error("[proposal-e2e] Exported DOCX is missing word/document.xml.");
  const documentText = documentXml
    .replace(/<w:tab\b[^>]*\/>/g, " ")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
  const lower = documentText.toLowerCase();
  for (const required of ["Acme Holdings Ltd", "Hospitality sports bar AV system", "Equipment Schedule", "Menu boards", "Source positions: 4"]) {
    if (!lower.includes(required.toLowerCase())) {
      throw new Error(`[proposal-e2e] DOCX is valid but missing expected proposal content: ${required}.`);
    }
  }
  if (/Unit price|Subtotal|Tax total|Grand total|Currency/i.test(documentText)) {
    throw new Error("[proposal-e2e] Exported DOCX contains a pricing field or total.");
  }
  console.log(`[proposal-e2e] Exported ${fileName} (${buffer.length} bytes); DOCX archive, proposal content and no-pricing check passed.`);
}

async function main() {
  console.log(`[proposal-e2e] Booting API on :${API_PORT} and UI on :${UI_PORT} (data dir ${dataDir}).`);
  apiChild = spawn(process.execPath, ["server/competitor-lookup-server.mjs"], {
    cwd: projectRoot,
    env: {
      ...process.env,
      PORT: String(API_PORT),
      WINGMAN_UI_PORT: String(UI_PORT),
      WINGMAN_CORS_ALLOW_ORIGIN: UI_BASE,
      WINGMAN_DATA_DIR: dataDir,
      WINGMAN_STORAGE_MODE: "file",
      WINGMAN_SESSION_COOKIE_SECURE: "false",
    },
    stdio: ["ignore", apiLogFd, apiLogFd],
    windowsHide: true,
  });
  await waitForHealth(API_BASE, "API");

  uiChild = spawn(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "--host", "127.0.0.1", "--port", String(UI_PORT), "--strictPort"], {
    cwd: projectRoot,
    env: {
      ...process.env,
      WINGMAN_UI_PORT: String(UI_PORT),
      VITE_WINGMAN_LOCAL_BACKEND_PORT: String(API_PORT),
      VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC: "true",
    },
    stdio: ["ignore", uiLogFd, uiLogFd],
    windowsHide: true,
  });
  await waitForHealth(UI_BASE, "UI dev server", 90_000);

  const browser = await launchBrowser();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
    await openSportsRoom(page);
    await buildProposalDraft(page);
    await fillProposalDetails(page);
    await exportAndVerifyDocx(page);
  } finally {
    await browser.close().catch(() => {});
  }
  console.log("[proposal-e2e] Real Discovery -> Recommendations -> Proposal -> DOCX export flow passed.");
}

main()
  .then(() => {
    fs.closeSync(apiLogFd);
    fs.closeSync(uiLogFd);
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exitCode = 0;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(`[proposal-e2e] Server logs kept at ${path.join(dataDir, "api.log")} and ${path.join(dataDir, "ui.log")}.`);
    process.exitCode = 1;
  })
  .finally(() => {
    if (uiChild) uiChild.kill("SIGTERM");
    if (apiChild) apiChild.kill("SIGTERM");
    stopWindowsPortListener(API_PORT);
    stopWindowsPortListener(UI_PORT);
  });
