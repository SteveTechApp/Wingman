import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// A fresh port avoids reusing a developer's long-running Vite server, whose
// optimized dependency cache can be stale and serve a blank app. Use
// WINGMAN_E2E_UI_PORT / WINGMAN_UI_PORT to choose the port, or
// PLAYWRIGHT_BASE_URL to target an already-running UI.
const uiPort = process.env.WINGMAN_E2E_UI_PORT || process.env.WINGMAN_UI_PORT || "4310";
const apiPort = process.env.WINGMAN_E2E_API_PORT || "8787";
const baseURL = (process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${uiPort}`).replace(/\/+$/, "");
// The Windows critical runner sets PLAYWRIGHT_BASE_URL because it boots its own
// isolated API/UI pair. With no override, Playwright starts both servers fresh,
// so the managed API's test-only data and auth limits cannot be bypassed.
const managesDevServer = !process.env.PLAYWRIGHT_BASE_URL;
// Keep the managed pair off the developer's runtime store, so a repeated direct
// run starts with a clean account set. The critical runner uses the same isolation.
const managedDataDir = managesDevServer
  ? fs.mkdtempSync(path.join(os.tmpdir(), "wingman-playwright-data-"))
  : "";
if (managedDataDir) {
  process.once("exit", () => fs.rmSync(managedDataDir, { recursive: true, force: true }));
}

/**
 * Wingman end-to-end test configuration.
 *
 * Tests run against the Vite dev server. With no PLAYWRIGHT_BASE_URL this
 * config starts the API and Vite dev servers on loopback (defaults UI 4310,
 * API 8787; override with WINGMAN_E2E_UI_PORT / WINGMAN_UI_PORT and
 * WINGMAN_E2E_API_PORT). Both servers are always started fresh; a runner that
 * owns its servers supplies PLAYWRIGHT_BASE_URL.
 *
 * Run tests: npx playwright test
 * Run specific: npx playwright test e2e/discovery-happy-path.spec.ts
 * Debug: npx playwright test --debug
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false, // Sequential to avoid port conflicts
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: "list",
  timeout: 60_000, // 60s per test — discovery and compare can be slow

  // Visual regression snapshot directory
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{projectName}/{arg}{ext}",

  // Playwright gives every test a fresh context and launches its own browser.
  // Keep this suite on throwaway contexts: do not attach a saved session or a
  // persistent profile here.
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    // Visual regression settings
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01, // Allow 1% pixel difference
      threshold: 0.2, // Color difference threshold
      animations: "disabled", // Disable animations for consistent screenshots
    },
  },

  // Snapshot directories for visual regression
  snapshotDir: "./e2e/__screenshots__",
  updateSnapshots: process.env.UPDATE_SNAPSHOTS ? "missing" : "none",

  webServer: managesDevServer ? [
    {
      command: "node server/competitor-lookup-server.mjs",
      url: `http://127.0.0.1:${apiPort}/api/health`,
      // Always start the API so its isolated data dir and test-only auth limit apply.
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        PORT: apiPort,
        WINGMAN_UI_PORT: uiPort,
        WINGMAN_CORS_ALLOW_ORIGIN: `http://127.0.0.1:${uiPort}`,
        WINGMAN_DATA_DIR: managedDataDir,
        WINGMAN_STORAGE_MODE: "file",
        WINGMAN_SESSION_COOKIE_SECURE: "false",
        // The offline gate signs in repeatedly from loopback; the production
        // 8/min auth bucket trips it. Match the critical runner's test-only limit
        // so the documented direct command stands alone.
        WINGMAN_AUTH_RATE_LIMIT_MAX_REQUESTS: "100",
      },
    },
    {
      command: `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port ${uiPort} --strictPort`,
      url: `${baseURL}/wingman`,
      // A reused Vite can still be serving a stale optimized dependency cache.
      // Always start this one; --strictPort makes an occupied port fail loudly.
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        WINGMAN_UI_PORT: uiPort,
        VITE_WINGMAN_LOCAL_BACKEND_PORT: apiPort,
        VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC: "true",
      },
    },
  ] : undefined,

  projects: [
    {
      name: "chromium",
      // Keep the established desktop baselines; other projects remain isolated.
      snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}{ext}",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "windows-critical-desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1366, height: 900 },
      },
    },
    {
      name: "windows-critical-tablet",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 768, height: 1024 },
        hasTouch: true,
      },
    },
    {
      name: "windows-critical-mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
    // Uncomment for tablet testing (reps use iPads on-site):
    // {
    //   name: "ipad",
    //   use: { ...devices["iPad Pro 11"] },
    // },
  ],
});
