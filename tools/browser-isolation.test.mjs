import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  assertThrowawayLaunchOptions,
  browserChannel,
  PERSISTENT_PROFILE_PATTERN,
} from "./lib/browser-launch.mjs";

/**
 * The isolation a live check depends on, held by the tooling rather than by
 * habit: every browser a repo script starts comes from one throwaway launcher,
 * and that launcher refuses a persistent profile or a live session. The
 * Playwright suite has its own throwaway-context launcher, so its config and
 * specs get the same refusal check. Without this, one script or spec attaching
 * to the developer's own browser would write their Discovery brief or project
 * store, and the check would still read as a pass.
 */

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.join(TOOLS, "..");
const LAUNCHER = path.join("lib", "browser-launch.mjs");
const PLAYWRIGHT_CONFIG = path.join(PROJECT_ROOT, "playwright.config.ts");
const PLAYWRIGHT_SPECS = path.join(PROJECT_ROOT, "e2e");

function toolSources(directory = TOOLS) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...toolSources(full));
      continue;
    }
    if (!entry.name.endsWith(".mjs")) continue;
    if (/\.(test|spec)\.mjs$/.test(entry.name)) continue;
    if (path.relative(TOOLS, full) === LAUNCHER) continue;
    files.push(full);
  }
  return files;
}

function playwrightSources(directory = PLAYWRIGHT_SPECS) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...playwrightSources(full));
      continue;
    }
    if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) files.push(full);
  }
  return files;
}

describe("browser checks and drives stay in a throwaway profile", () => {
  it("starts every browser through the one throwaway launcher", () => {
    const direct = toolSources().filter((file) =>
      /chromium\s*\.\s*launch\s*\(/.test(fs.readFileSync(file, "utf8")),
    );
    expect(direct.map((file) => path.relative(TOOLS, file))).toEqual([]);
  });

  it("never names a persistent profile or a live session anywhere in tools", () => {
    const offenders = toolSources().filter((file) =>
      PERSISTENT_PROFILE_PATTERN.test(fs.readFileSync(file, "utf8")),
    );
    expect(offenders.map((file) => path.relative(TOOLS, file))).toEqual([]);
  });

  it("keeps the Playwright config and sources on throwaway contexts", () => {
    const offenders = [PLAYWRIGHT_CONFIG, ...playwrightSources()].flatMap((file) => {
      const source = fs.readFileSync(file, "utf8");
      const patterns = [PERSISTENT_PROFILE_PATTERN, /chromium\s*\.\s*launch\s*\(/]
        .filter((pattern) => pattern.test(source));
      return patterns.length ? [`${path.relative(PROJECT_ROOT, file)}: ${patterns.map(String).join(", ")}`] : [];
    });
    expect(offenders).toEqual([]);
  });

  it("recognises the persistent-context launcher in source", () => {
    expect(PERSISTENT_PROFILE_PATTERN.test("chromium.launchPersistentContext(profileDir)")).toBe(true);
  });

  it("refuses a persistent profile instead of writing it", () => {
    expect(() => assertThrowawayLaunchOptions({ userDataDir: "C:/Users/me/AppData/Local/Edge/User Data" }))
      .toThrow(/throwaway browser cannot take a persistent profile/);
    expect(() => assertThrowawayLaunchOptions({ args: ["--user-data-dir=C:/Users/me/profile"] }))
      .toThrow(/throwaway browser cannot take a persistent profile/);
    expect(() => assertThrowawayLaunchOptions({ args: ["--profile-directory=Default"] }))
      .toThrow(/throwaway browser cannot take a persistent profile/);
    expect(() => assertThrowawayLaunchOptions({ storageState: "state.json" }))
      .toThrow(/throwaway browser cannot take a persistent profile/);
    expect(() => assertThrowawayLaunchOptions({ args: ["--remote-debugging-port=9222"] }))
      .toThrow(/throwaway browser cannot take a persistent profile/);
  });

  it("takes an ordinary launch unchanged, with the platform's channel", () => {
    expect(assertThrowawayLaunchOptions({ channel: "msedge" })).toEqual({ channel: "msedge" });
    expect(browserChannel()).toBe(
      process.env.PLAYWRIGHT_BROWSER_CHANNEL || (process.platform === "win32" ? "msedge" : undefined),
    );
  });
});
