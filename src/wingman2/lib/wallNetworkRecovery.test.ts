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

  it("caps floating windows at six for NHD-150 on 1GbE", () => {
    const result = reconcileWallNetworkChoice(requirements({
      customMode: "floating", windows: 16, sourceResolution: "1080p",
    }), { network: "1g" });

    expect(result.patch).toMatchObject({ network: "1g", windows: 6 });
    expect(result.patch).not.toHaveProperty("customMode");
    expect(result.note).toMatch(/up to 6 live windows.*16 to 6/i);
  });

  it("switches per-display floating windows above six to fixed on 1GbE", () => {
    const result = reconcileWallNetworkChoice(requirements({
      application: "lcd-direct", layout: "independent", customMode: "floating",
      windowsPerDisplay: 16, pictureGoal: "independent", sourceResolution: "1080p",
    }), { network: "1g" });

    expect(result.patch).toMatchObject({ network: "1g", windowsPerDisplay: 9, customMode: "fixed" });
    expect(result.note).toMatch(/up to 9 windows per display.*16 to 9.*live placement changed/i);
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
