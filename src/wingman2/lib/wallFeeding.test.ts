import { describe, expect, it } from "vitest";
import { assessVideowallOptions, defaultWallRequirements } from "./videowallOptions";
import {
  wallFeedPathKeyFor,
  wallFeedPaths,
  wallConnectionSummary,
  wallFeedingAnswer,
  wallFeedingChecks,
  wallFeedingChoices,
  wallFeedingKeyFor,
  wallFeedingModelCheck,
  wallFeedingPanelNote,
  wallFeedingProcessorNote,
} from "./wallFeeding";
import { wallWizardAnswers, wallWizardCompatibleLayouts, wallWizardSteps } from "./videowallWizard";

// A canvas wall is the case most of these read; the per-panel and blended
// answers say so themselves.
const wall = (overrides = {}) => ({ ...defaultWallRequirements, application: "lcd-loop" as const, columns: 2, rows: 2, ...overrides });

describe("wall feeding", () => {
  it("qualifies one routed output per connected LED processor input", () => {
    const three = wall({ application: "led", network: "1g", sourceLocation: "distributed",
      feedPath: "avoip-decoder", ledProcessorInputs: 3, sources: 8, layout: "custom", windows: 3, pictureGoal: "multiple" });
    expect(wallFeedingAnswer(three)).toBe("3 HDMI feeds into the LED processor");
    expect(wallFeedPaths(three).map(path => path.key)).toEqual(["avoip-decoder"]);
    expect(wallWizardCompatibleLayouts(three).map(layout => layout.key)).toEqual(["split", "led-three-windows"]);
    const networkOptions = assessVideowallOptions(three);
    expect(networkOptions.find(option => option.id === "nhd500")).toMatchObject({
      blockers: [],
      equipment: expect.arrayContaining([{ sku: "NHD-500-E-RX", quantity: 3, role: expect.any(String) }]),
    });
    expect(networkOptions.find(option => option.id === "nhd150")?.blockers).not.toHaveLength(0);
    const matrix = assessVideowallOptions({ ...three, feedPath: "scaling-switch", network: "none", sourceLocation: "local" })
      .find(option => option.id === "mx-0812-scl");
    expect(matrix?.blockers).toEqual([]);
    const sixHundred = assessVideowallOptions({ ...three, feedPath: "nhd600", network: "10g" })
      .find(option => option.id === "nhd600");
    expect(sixHundred).toMatchObject({
      blockers: [],
      equipment: expect.arrayContaining([{ sku: "NHD-600-TRX", quantity: 11, role: expect.any(String) }]),
    });
  });

  it("asks wall type first and connection after size, sources and network", () => {
    expect(wallWizardSteps.map((step) => step.key))
      .toEqual(["picture", "size", "sources", "intent", "network", "feeding", "visual", "detail"]);
    // Wall type leads; connection choices follow the wall and its network needs.
    expect(wallWizardAnswers(wall()).map((answer) => answer.key))
      .toEqual(["picture", "size", "sources", "network", "feeding", "layout"]);
  });

  it("offers only the models a wall of that kind can be built to", () => {
    // The HDMI input count belongs to the processor, not the cabinets.
    expect(wallFeedingChoices(wall({ application: "led" })).map((choice) => choice.key)).toEqual(["single-input"]);
    expect(wallFeedingPanelNote(wall({ application: "led" }))).toContain("decoder and a sending card per panel");
    expect(wallFeedingPanelNote(wall({ application: "lcd-loop" }))).toBeNull();
    // New LCD walls use one tiled canvas or one NHD decoder per panel. Grouped
    // feeds remain readable for existing designs but are no longer a new choice.
    expect(wallFeedingChoices(wall({ application: "lcd-loop" })).map((choice) => choice.key))
      .toEqual(["single-input", "per-panel"]);
    expect(wallFeedingChoices(wall({ application: "lcd-grouped" })).map((choice) => choice.key))
      .toContain("group");
    // A single projector has no blend to choose; a pair does.
    expect(wallFeedingChoices(wall({ application: "projection", projectors: 1 })).map((choice) => choice.key))
      .toEqual(["single-input", "blended"]);
    expect(wallFeedingKeyFor(wall({ application: "projection", projectors: 2 }))).toBe("blended");
  });

  it("writes the model into the application and drops a layout it no longer has", () => {
    const perPanel = wallFeedingChoices(wall({ columns: 3, rows: 3 })).find((choice) => choice.key === "per-panel")!;
    expect(perPanel.patch).toEqual({ application: "lcd-direct", layout: "independent", windows: 9 });
    const tiled = wallFeedingChoices(wall({ application: "lcd-direct", layout: "independent", windows: 4 }))
      .find((choice) => choice.key === "single-input")!;
    expect(tiled.patch).toEqual({ application: "lcd-loop", layout: "single", windows: 1 });
    // A wall already built that way has nothing to write.
    expect(wallFeedingChoices(wall({ application: "lcd-loop" })).find((choice) => choice.key === "single-input")!.patch)
      .toBeUndefined();
    const blended = wallFeedingChoices(wall({ application: "projection", projectors: 1 }))
      .find((choice) => choice.key === "blended")!;
    expect(blended.patch).toEqual({ projectors: 2 });
    const single = wallFeedingChoices(wall({ application: "projection", projectors: 3 }))
      .find((choice) => choice.key === "single-input")!;
    expect(single.patch).toEqual({ projectors: 1 });
  });

  it("reads the feed path back from the transport the design holds", () => {
    expect(wallFeedPathKeyFor(wall({ network: "any", sourceLocation: "local" }))).toBe("scaling-switch");
    expect(wallFeedPathKeyFor(wall({ network: "1g", windows: 1 }))).toBe("avoip-decoder");
    // The 1GbE receiver is the multi-window answer; one window is a plain decoder.
    expect(wallFeedPathKeyFor(wall({ network: "1g", sourceResolution: "1080p", windows: 4 }))).toBe("nhd150");
    expect(wallFeedPathKeyFor(wall({ network: "10g", windows: 1 }))).toBe("nhd600");
    expect(wallFeedPathKeyFor(wall({ network: "any", sourceCustom: true }))).toBe("nhd500");
    expect(wallFeedPathKeyFor(wall({ application: "lcd-direct", network: "1g" }))).toBe("avoip-per-panel");
    expect(wallFeedPathKeyFor(wall({ application: "lcd-direct", network: "any" }))).toBe("matrix-per-panel");
    expect(wallFeedPathKeyFor(wall({ sourceLocation: "local", network: "none", multiviewSelected: true }))).toBe("nhd0401");
  });

  it("offers NetworkHD 500 with decoded HDMI composition for 4K60 on 1GbE", () => {
    const design = wall({ network: "1g", sourceResolution: "4k60", sources: 4, windows: 4, layout: "quad" });
    expect(wallFeedPaths(design).some((path) => path.key === "nhd500-multiview")).toBe(true);
    expect(wallFeedPaths({ ...design, sources: 5 }).some((path) => path.key === "nhd500-multiview")).toBe(false);
    expect(wallFeedPaths({ ...design, network: "none" }).some((path) => path.key === "nhd500-multiview")).toBe(false);
  });

  it("offers a per-panel path only to a per-panel wall", () => {
    expect(wallFeedPaths(wall({ application: "lcd-direct" })).map((path) => path.key))
      .toEqual(["matrix-per-panel", "avoip-per-panel"]);
    const tiled = wallFeedPaths(wall({ application: "lcd-loop", sourceResolution: "1080p", sourceCustom: true })).map((path) => path.key);
    expect(tiled).toEqual(["scaling-switch", "scl-multiview", "avoip-decoder", "nhd150", "nhd0401", "nhd600", "nhd500", "nhd500-multiview"]);
    expect(wallFeedPaths(wall({ application: "lcd-direct", network: "10g" })).find((path) => path.key === "avoip-per-panel")?.patch.network).toBe("10g");
    // The model decides the list, so a stale path is not offered back.
    expect(wallFeedPaths(wall({ application: "lcd-direct" }), "per-panel")).toHaveLength(2);
    expect(wallFeedPaths(wall({ application: "lcd-direct" }), "single-input").some((path) => path.key === "nhd600"))
      .toBe(true);
  });

  it("keeps an explicit no-AVoIP answer across every local feed choice", () => {
    const local = wall({ network: "none", sourceCustom: true });
    const paths = wallFeedPaths(local);
    expect(paths.map((path) => path.key)).toEqual(["scaling-switch", "scl-multiview", "nhd0401"]);
    expect(wallFeedPathKeyFor(local)).toBe("scaling-switch");
    expect(wallConnectionSummary(local)).toContain("Scaling matrix switch");
    expect(wallFeedingChecks(local, "single-input", "nhd500")[1]).toContain("scaling matrix switch");
    const perPanel = wallFeedPaths(local, "per-panel");
    expect(perPanel.map((path) => path.key)).toEqual(["matrix-per-panel"]);
    for (const path of [...paths, ...perPanel]) {
      expect(path.patch).toMatchObject({ network: "none", networkProvision: undefined });
    }
    expect(wallFeedingPanelNote(wall({ application: "led", network: "none" }))).toBeNull();
  });

  it("holds layout and equipment to the selected feed instead of inferring a new SKU", () => {
    const tiled = { ...wall(), network: "none", feedPath: "scaling-switch", sources: 4 } as const;
    expect(wallWizardCompatibleLayouts(tiled).map(choice => choice.key)).toEqual(["single"]);
    expect(assessVideowallOptions(tiled).filter(option => !option.blockers.length).map(option => option.id))
      .toEqual(["mx-0404-scl", "mx-0812-scl"]);
    expect(assessVideowallOptions({ ...tiled, layout: "custom", customMode: "floating", windows: 4 })
      .every(option => option.blockers.length)).toBe(true);

    const lowBandwidth = { ...tiled, feedPath: "nhd150", network: "1g", sourceResolution: "1080p", sources: 9 } as const;
    expect(wallWizardCompatibleLayouts(lowBandwidth).map(choice => choice.key)).toEqual(["split", "quad", "eight", "nine", "custom-floating"]);
    expect(wallWizardCompatibleLayouts({ ...lowBandwidth, sourceResolution: "4k30" }).map(choice => choice.key))
      .toEqual(["split", "quad", "eight", "custom-floating"]);
    expect(wallWizardCompatibleLayouts({ ...lowBandwidth, sourceResolution: "4k60" })).toEqual([]);

    const fixed = { ...lowBandwidth, network: "10g", feedPath: "nhd600" } as const;
    expect(wallWizardCompatibleLayouts(fixed).map(choice => choice.key)).toEqual(["single", "split", "quad", "nine", "custom-fixed"]);
    const local = { ...tiled, feedPath: "nhd0401", sources: 2 } as const;
    expect(wallWizardCompatibleLayouts(local).map(choice => choice.key)).toEqual(["split"]);
    expect(assessVideowallOptions({ ...local, layout: "split", windows: 2 }).filter(option => !option.blockers.length).map(option => option.id))
      .toEqual(["hdmi-multiview"]);
  });

  it("puts the blend on the content rather than only on the projectors", () => {
    const blended = wallFeedingModelCheck(wall({ application: "projection", projectors: 2 }));
    expect(blended).toContain("authored at the blended resolution");
    expect(blended).toContain("any single source across a non-standard aspect ratio");
    // One canvas with the panels tiling it is the loop constraint, not the blend.
    expect(wallFeedingModelCheck(wall({ application: "lcd-loop" }))).toContain("tile mode");
    expect(wallFeedingModelCheck(wall({ application: "led" }))).toContain("resamples the canvas");
    expect(wallFeedingModelCheck(wall({ application: "lcd-direct", layout: "independent" }))).toContain("no window can span two panels");
  });

  it("carries the box that produces the canvas, and falls back to a path the model offers", () => {
    const custom = wallFeedingChecks(wall({ sourceCustom: true }))[1];
    expect(custom).toContain("NHD-500 supports specific custom timings");
    // A per-panel wall cannot be fed by the 600 series, so that check is not printed for it.
    const perPanel = wallFeedingChecks(wall({ application: "lcd-direct" }), "per-panel", "nhd600");
    expect(perPanel[1]).toContain("One output per panel");
    expect(wallFeedingChecks(wall({ application: "lcd-direct" }), "per-panel", "avoip-per-panel")[1])
      .toContain("One NHD decoder per LCD display");
    expect(wallFeedingChecks(wall({ sourceResolution: "1080p" }), "single-input", "nhd150")[1]).toContain("6 custom floating windows or 9 preset 1080p windows");
    expect(wallFeedingChecks(wall(), "single-input", "nhd0401")[1]).toContain("up to four local HDMI sources");
    expect(wallFeedingChecks(wall(), "single-input", "nhd600")[1]).toContain("API");
    // Two checks every time: the model's constraint and the box's.
    expect(wallFeedingChecks(wall())).toHaveLength(2);
  });

  it("says the connection in one line for the answer summary", () => {
    expect(wallFeedingAnswer(wall({ application: "lcd-loop" }))).toBe("One canvas, panels tile it");
    expect(wallFeedingAnswer(wall({ application: "led" }))).toBe("One HDMI canvas into the LED processor");
    expect(wallFeedingAnswer(wall({ application: "lcd-grouped" }))).toBe("A feed per looped group");
    expect(wallFeedingAnswer(wall({ application: "lcd-direct", columns: 3, rows: 3 }))).toBe("9 feeds, a panel per feed");
    expect(wallFeedingAnswer(wall({ application: "projection", projectors: 1 }))).toBe("One projector, one input");
    expect(wallFeedingAnswer(wall({ application: "projection", projectors: 2 }))).toBe("2 projectors, one blended canvas");
  });

  it("names the processor's own multiview for an LED wall only", () => {
    expect(wallFeedingProcessorNote(wall({ application: "led" }))).toContain("several HDMI inputs");
    expect(wallFeedingProcessorNote(wall({ application: "lcd-loop" }))).toBeNull();
  });
});
