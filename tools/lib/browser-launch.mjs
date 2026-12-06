import { chromium } from "@playwright/test";

/**
 * The one place a repo script starts a browser.
 *
 * Every check and drive lands in a browser Playwright starts for it, with a
 * fresh temporary profile per launch: no installed browser is attached to, no
 * persistent `user-data-dir` is opened, and no signed-in session is loaded. That
 * is what keeps a live run from writing the developer's own Discovery brief or
 * project store — the isolation is the default rather than something each script
 * remembers to ask for.
 *
 * A caller that passes a persistent-profile option is refused instead of
 * quietly writing wherever the profile points, so the mistake fails where it is
 * made instead of showing up as a rep's saved room that changed on its own.
 * `tools/browser-isolation.test.mjs` holds both halves: this file is the only
 * one allowed to call `chromium.launch`, and this guard refuses a profile.
 */

export const PERSISTENT_PROFILE_PATTERN = /userDataDir|user-data-dir|profile-directory|storageState|connectOverCDP|launchPersistentContext|remote-debugging/i;

export function assertThrowawayLaunchOptions(options = {}) {
  const text = JSON.stringify(options);
  if (PERSISTENT_PROFILE_PATTERN.test(text)) {
    throw new Error(
      "[browser-launch] A throwaway browser cannot take a persistent profile or a live session " +
        "(userDataDir, --user-data-dir, --profile-directory, storageState, connectOverCDP, launchPersistentContext, remote-debugging). " +
        "Drop the option: the launch already gets a temporary profile of its own.",
    );
  }
  return options;
}

/** The channel the checks run on: Edge on Windows, the bundled Chromium elsewhere. */
export function browserChannel() {
  return process.env.PLAYWRIGHT_BROWSER_CHANNEL || (process.platform === "win32" ? "msedge" : undefined);
}

export async function launchBrowser({ headless = true, channel = browserChannel(), args } = {}) {
  assertThrowawayLaunchOptions({ channel, args });
  return chromium.launch({ headless, channel, ...(args ? { args } : {}) });
}

/** A page in its own fresh context, never one shared with a previous run. */
export async function newThrowawayPage(browser, { viewport = { width: 1366, height: 900 } } = {}) {
  assertThrowawayLaunchOptions({ viewport });
  const context = await browser.newContext({ viewport });
  return { context, page: await context.newPage() };
}
