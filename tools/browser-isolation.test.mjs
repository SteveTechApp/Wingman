import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { assertThrowawayLaunchOptions, browserChannel } from "./lib/browser-launch.mjs";

/**
 * The isolation a live check depends on, held by the tooling rather than by
 * habit: every browser a repo script starts comes from one throwaway launcher,
 * and that launcher refuses a persistent profile or a live session. Without
 * this, one script attaching to the developer's own browser would write their
 * Discovery brief or project store, and the check would still read as a pass.
 */

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const LAUNCHER = path.join("lib", "browser-launch.mjs");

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

describe("browser checks and drives stay in a throwaway profile", () => {
  it("starts every browser through the one throwaway launcher", () => {
    const direct = toolSources().filter((file) =>
      /chromium\s*\.\s*launch\s*\(/.test(fs.readFileSync(file, "utf8")),
    );
    expect(direct.map((file) => path.relative(TOOLS, file))).toEqual([]);
  });

  it("never names a persistent profile or a live session anywhere in tools", () => {
    const offenders = toolSources().flatMap((file) => {
      const source = fs.readFileSync(file, "utf8");
      const patterns = [
        /launchPersistentContext/,
        /userDataDir/,
        /--user-data-dir/,
        /--profile-directory/,
        /storageState\s*:/,
        /connectOverCDP/,
      ].filter((pattern) => pattern.test(source));
      return patterns.length ? [`${path.relative(TOOLS, file)}: ${patterns.map(String).join(", ")}`] : [];
    });
    expect(offenders).toEqual([]);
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
  });

  it("takes an ordinary launch unchanged, with the platform's channel", () => {
    expect(assertThrowawayLaunchOptions({ channel: "msedge" })).toEqual({ channel: "msedge" });
    expect(browserChannel()).toBe(
      process.env.PLAYWRIGHT_BROWSER_CHANNEL || (process.platform === "win32" ? "msedge" : undefined),
    );
  });
});
