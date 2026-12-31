import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const outputDir = path.join(root, "docs", "release-evidence", "proposal-output-parity", "latest");
const generate = spawnSync(process.execPath, [path.join(root, "node_modules/vitest/vitest.mjs"), "run", "src/wingman2/lib/proposalDocxExport.test.ts"], {
  cwd: root, encoding: "utf8", stdio: "inherit", env: { ...process.env, WINGMAN_WRITE_PROPOSAL_PARITY: "1" },
});
if (generate.error) throw generate.error;
if (generate.status !== 0) process.exit(generate.status ?? 1);
const run = spawnSync(process.execPath, [path.join(root, "node_modules/@playwright/test/cli.js"), "test", "e2e/proposal-output-parity.spec.ts", "--project=chromium", "--workers=1", "--retries=0"], {
  cwd: root, encoding: "utf8", stdio: "inherit",
  env: { ...process.env, WINGMAN_PARITY_RELEASE: "1", PLAYWRIGHT_HTML_REPORT: "playwright-report/proposal-output-parity" },
});
if (run.error) throw run.error;
if (run.status !== 0) process.exit(run.status ?? 1);

function findSoffice() {
  const candidates = [];
  if (process.env.WINGMAN_SOFFICE_PATH) candidates.push(process.env.WINGMAN_SOFFICE_PATH);
  for (const directory of (process.env.PATH || "").split(path.delimiter).filter(Boolean)) {
    for (const name of process.platform === "win32" ? ["soffice.com", "soffice.exe"] : ["soffice", "libreoffice"]) {
      candidates.push(path.join(directory, name));
    }
  }
  if (process.platform === "win32") {
    candidates.push("C:/Program Files/LibreOffice/program/soffice.com");
    candidates.push("C:/Program Files (x86)/LibreOffice/program/soffice.com");
  }
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
}

async function renderDocxPages(manifest) {
  const docxPath = path.join(outputDir, "proposal.docx");
  const soffice = findSoffice();
  if (!soffice) {
    console.log("DOCX page rendering skipped: LibreOffice (soffice) was not found. Set WINGMAN_SOFFICE_PATH to enable it.");
    return;
  }
  const version = spawnSync(soffice, ["--version"], { encoding: "utf8", timeout: 20_000 });
  const renderer = (version.stdout || version.stderr || "LibreOffice").trim().split(/\r?\n/)[0];
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "wingman-docx-render-"));
  const renderDir = path.join(outputDir, "docx-render");
  const pagesDir = path.join(outputDir, "docx-pages");
  fs.rmSync(renderDir, { recursive: true, force: true });
  fs.rmSync(pagesDir, { recursive: true, force: true });
  fs.mkdirSync(renderDir, { recursive: true });
  fs.mkdirSync(pagesDir, { recursive: true });
  try {
    const convert = spawnSync(soffice, [
      `-env:UserInstallation=${pathToFileURL(profileDir).href}`,
      "--headless", "--convert-to", "pdf", "--outdir", renderDir, docxPath,
    ], { encoding: "utf8", timeout: 120_000 });
    if (convert.error) throw convert.error;
    if (convert.status !== 0) {
      throw new Error(`LibreOffice DOCX-to-PDF conversion failed (${convert.status}): ${(convert.stderr || convert.stdout || "").trim()}`);
    }
    const convertedPdf = path.join(renderDir, "proposal.pdf");
    if (!fs.existsSync(convertedPdf)) {
      throw new Error(`LibreOffice did not write ${path.relative(root, convertedPdf)}: ${(convert.stderr || convert.stdout || "").trim()}`);
    }
    const docxPdf = path.join(outputDir, "proposal-docx.pdf");
    fs.copyFileSync(convertedPdf, docxPdf);
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const { createCanvas } = await import("@napi-rs/canvas");
    const pdf = await getDocument({
      data: new Uint8Array(fs.readFileSync(docxPdf)),
      useWorkerFetch: false,
      isEvalSupported: false,
      verbosity: 0,
    }).promise;
    const pageFiles = [];
    try {
      for (let index = 1; index <= pdf.numPages; index += 1) {
        const page = await pdf.getPage(index);
        const viewport = page.getViewport({ scale: 2 });
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const canvasContext = canvas.getContext("2d");
        await page.render({ canvasContext, viewport }).promise;
        const relative = `docx-pages/page-${index}.png`;
        fs.writeFileSync(path.join(outputDir, relative), canvas.toBuffer("image/png"));
        pageFiles.push(relative);
      }
    } finally {
      await pdf.destroy();
    }
    manifest.artifacts = { ...manifest.artifacts, docxPdf: "proposal-docx.pdf", docxPages: pageFiles };
    manifest.docxRender = { renderer, pages: pageFiles.length, rasterizer: "pdfjs-dist + @napi-rs/canvas", scale: 2 };
    console.log(`DOCX page render PASS: ${renderer} -> ${pageFiles.length} page image(s) in docx-pages/.`);
  } finally {
    fs.rmSync(profileDir, { recursive: true, force: true });
    fs.rmSync(renderDir, { recursive: true, force: true });
  }
}

const manifestPath = path.join(outputDir, "manifest.json");
if (!fs.existsSync(manifestPath)) throw new Error(`Proposal parity manifest was not generated: ${manifestPath}`);
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
await renderDocxPages(manifest);
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
const artifactPaths = Object.values(manifest.artifacts).flat();
const missing = artifactPaths.filter((relativePath) => !fs.existsSync(path.join(outputDir, relativePath)));
if (missing.length) throw new Error(`Proposal parity artifacts are missing: ${missing.join(", ")}`);
for (const [relativePath, minimumBytes] of [["proposal-screen.png", 20_000], ["proposal.docx", 10_000], ["proposal.pdf", 20_000]]) {
  const bytes = fs.statSync(path.join(outputDir, relativePath)).size;
  if (bytes < minimumBytes) throw new Error(`${relativePath} is unexpectedly small (${bytes} bytes)`);
}
console.log(`Proposal output parity PASS: ${manifest.requiredMarkers.length} semantic markers and 3 SKU quantities agree across screen, DOCX and PDF.`);
console.log(`Evidence: ${path.relative(root, outputDir)}`);
