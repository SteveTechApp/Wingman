import { describe, expect, it } from "vitest";
import { defaultWallRequirements, type WallRequirements } from "./videowallOptions";
import { reconcileWallNetworkChoice } from "./wallNetworkRecovery";

function requirements(overrides: Partial<WallRequirements> = {}): WallRequirements {
  return {
    ...defaultWallRequirements,
    application: "lcd-loop",
    columns: 4,
    rows: 4,
    sources: 16,
    layout: "custom",
    customMode: "fixed",
    windows: 16,
    pictureGoal: "multiple",
    ...overrides,
  };
}

describe("reconcileWallNetworkChoice", () => {
  it("caps a 10GbE fixed custom layout at the NHD-600 window limit", () => {
    const result = reconcileWallNetworkChoice(requirements({ windows: 20 }), { network: "10g" });

    expect(result.patch).toMatchObject({ network: "10g", windows: 16 });
    expect(result.note).toMatch(/up to 16 windows.*20 to 16/i);
  });

  it("switches floating per-display windows to fixed for 10GbE without changing their count", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-direct", layout: "independent", customMode: "floating",
      windowsPerDisplay: 12, pictureGoal: "independent",
    }), { network: "10g" });

    expect(result.patch).toMatchObject({ network: "10g", customMode: "fixed" });
    expect(result.patch).not.toHaveProperty("windowsPerDisplay");
    expect(result.note).toMatch(/floating placement changed to fixed/i);
  });

  it("drops per-display windows to one local source when AVoIP is refused", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-direct", layout: "independent", windowsPerDisplay: 16,
      pictureGoal: "independent", sourceResolution: "1080p",
    }), { sourceLocation: "local", network: "none" });

    expect(result.patch).toMatchObject({ network: "none", sourceLocation: "local", windowsPerDisplay: 1 });
    expect(result.note).toMatch(/without AVoIP.*one local matrix output.*16-window per-display layout changed to one source per display/i);
  });

  it("leaves a single-window per-display design alone when AVoIP is refused", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-direct", columns: 2, rows: 2, sources: 4,
      layout: "independent", windowsPerDisplay: 1, pictureGoal: "independent",
    }), { sourceLocation: "local", network: "none" });

    expect(result.patch).toMatchObject({ network: "none", sourceLocation: "local" });
    expect(result.patch).not.toHaveProperty("windowsPerDisplay");
    expect(result.note).toBeUndefined();
    expect(result.action).toBeUndefined();
  });

  it("explains the fixed-matrix ceiling and offers AVoIP for a 16-source, 16-panel wall", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-direct", layout: "independent", windowsPerDisplay: 1,
      pictureGoal: "independent", sourceResolution: "1080p",
    }), { sourceLocation: "local", network: "none" });

    expect(result.note).toMatch(
      /fixed local matrix.*8 sources.*12 display feeds.*16 sources.*16 panel feeds.*no fixed-matrix local design fits/i,
    );
    expect(result.action).toMatchObject({
      label: "Allow 1GbE AVoIP with new switches",
      patch: {
        sourceLocation: "distributed",
        network: "1g",
        networkProvision: "new",
        windowsPerDisplay: 1,
        feedPath: undefined,
        multiviewSelected: false,
      },
    });
  });

  it("carries an existing 1GbE provision into the AVoIP recovery", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-direct", layout: "independent", windowsPerDisplay: 1,
      pictureGoal: "independent", sourceResolution: "1080p",
      network: "1g", networkProvision: "existing",
    }), { sourceLocation: "local", network: "none" });

    expect(result.action).toMatchObject({
      label: "Allow 1GbE AVoIP on the existing network",
      patch: { network: "1g", networkProvision: "existing" },
    });
    expect(result.action?.note).toMatch(/existing 1GbE AV network/i);
  });

  it("clears a 10GbE endpoint build when the recovery moves to 1GbE", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-direct", layout: "independent", windowsPerDisplay: 1,
      pictureGoal: "independent", sourceResolution: "1080p",
      network: "10g", networkProvision: "existing", networkHdBuild: "fibre",
    }), { sourceLocation: "local", network: "none" });

    expect(result.action?.patch).toMatchObject({ network: "1g", networkHdBuild: undefined });
  });

  it("keeps a valid 1GbE endpoint build through the recovery", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-direct", layout: "independent", windowsPerDisplay: 1,
      pictureGoal: "independent", sourceResolution: "1080p",
      network: "1g", networkProvision: "existing", networkHdBuild: "lite",
    }), { sourceLocation: "local", network: "none" });

    expect(result.action?.patch).toMatchObject({ network: "1g", networkHdBuild: "lite" });
  });

  it("does not offer AVoIP when another rule still blocks every 1GbE design", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "projection", projectors: 2, columns: 1, rows: 1, sources: 16,
      layout: "single", windows: 1, pictureGoal: "single", sourceResolution: "1080p",
      network: "1g", networkProvision: "existing",
    }), { sourceLocation: "local", network: "none" });

    expect(result.note).toMatch(/fixed local matrix.*16 sources/i);
    expect(result.action).toBeUndefined();
  });

  it("reports display-feed overflow on a grouped wall and offers AVoIP", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-grouped", columns: 4, rows: 4, sources: 4, displayFeeds: 16,
      layout: "single", windows: 1, pictureGoal: "single", sourceResolution: "1080p",
    }), { sourceLocation: "local", network: "none" });

    expect(result.note).toMatch(/16 display feeds.*no fixed-matrix local design fits/i);
    expect(result.action).toMatchObject({
      label: "Allow 1GbE AVoIP with new switches",
      patch: {
        sourceLocation: "distributed",
        network: "1g",
        networkProvision: "new",
        feedPath: undefined,
        multiviewSelected: false,
      },
    });
    expect(result.action?.patch).not.toHaveProperty("windowsPerDisplay");
  });

  it("caps floating windows at six for NHD-150 on 1GbE", () => {
    const result = reconcileWallNetworkChoice(requirements({
      customMode: "floating", windows: 16, sourceResolution: "1080p",
    }), { network: "1g" });

    expect(result.patch).toMatchObject({ network: "1g", windows: 6 });
    expect(result.patch).not.toHaveProperty("customMode");
    expect(result.note).toMatch(/up to 6 live windows.*16 to 6/i);
  });

  it("keeps the per-display requirement open on 1GbE and offers 10GbE explicitly", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-direct", layout: "independent", customMode: "floating",
      windowsPerDisplay: 16, pictureGoal: "independent", sourceResolution: "1080p",
    }), { network: "1g" });

    expect(result.patch).toMatchObject({ network: "1g" });
    expect(result.patch).not.toHaveProperty("windowsPerDisplay");
    expect(result.note).toContain("requires NetworkHD 600 over 10GbE");
    expect(result.action).toMatchObject({ label: "Use 10GbE", patch: { network: "10g", customMode: "fixed" } });
  });

  it("ignores a stale per-display count when the layout is not independent", () => {
    const result = reconcileWallNetworkChoice(requirements({
      layout: "custom", customMode: "fixed", windows: 16, windowsPerDisplay: 16,
      sourceResolution: "1080p",
    }), { network: "1g" });

    expect(result.patch).toMatchObject({ network: "1g", layout: "nine", windows: 9 });
    expect(result.patch).not.toHaveProperty("windowsPerDisplay");
  });

  it("moves a 4K60 NHD-150 preset down to its eight-window 4K30 limit", () => {
    const result = reconcileWallNetworkChoice(requirements({
      layout: "nine", windows: 9, sourceResolution: "4k60",
    }), { network: "1g" });

    expect(result.patch).toMatchObject({ network: "1g", layout: "eight", windows: 8 });
    expect(result.patch).not.toHaveProperty("sourceResolution");
    expect(result.action).toMatchObject({
      label: "Use 4K30",
      patch: { network: "1g", sourceResolution: "4k30", layout: "eight", windows: 8 },
    });
    expect(result.note).toMatch(/cannot carry 4K60.*Use 4K30.*nine-window preset changed to eight/i);
  });
});
