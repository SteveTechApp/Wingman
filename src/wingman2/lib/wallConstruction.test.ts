import { describe, expect, it } from "vitest";
import { wallConstruction, wallConstructionExampleRuns } from "./wallConstruction";
import { assessVideowallOptions, defaultWallRequirements, type WallRequirements } from "./videowallOptions";
import { wallTransportPlan } from "./videowallTransport";

const wall = (patch: Partial<WallRequirements>) => ({ ...defaultWallRequirements, ...patch });

describe("wall construction", () => {
  it("distinguishes a shared loop, physical group loops and receiver presets", () => {
    const tiled = wall({ application: "lcd-loop", columns: 3, rows: 2, sources: 1, feedPath: "lcd-tile-input", network: "none" });
    const direct = wallConstruction(tiled)!;
    expect(direct.variant).toBe("lcd-tiled-direct");
    expect(direct.stages.map(stage => stage.title)).toEqual(["Source", "First LCD panel", "LCD panels"]);
    expect(direct.stages.at(-1)?.detail).toContain("5 panel-to-panel links");

    const grouped = wallConstruction({ ...tiled, application: "lcd-grouped", displayFeeds: 2, feedPath: "scaling-switch" })!;
    expect(grouped.variant).toBe("lcd-physical-groups");
    expect(grouped.stages.find(stage => stage.title === "2 group feeds")?.detail).toContain("panels 1–3 · panels 4–6");
    expect(grouped.stages.at(-1)?.detail).toContain("4 panel-to-panel links");

    const oneGroup = wallConstruction({ ...tiled, application: "lcd-grouped", displayFeeds: 1, feedPath: "scaling-switch" })!;
    expect(oneGroup.stages.find(stage => stage.title === "1 group feed")?.detail).toContain("panels 1–6");
    expect(oneGroup.stages.at(-1)?.title).toBe("LCD panels");

    const perPanel = wallConstruction({ ...tiled, application: "lcd-grouped", displayFeeds: 6, feedPath: "scaling-switch" })!;
    expect(perPanel.stages.map(stage => stage.title)).toEqual(["Source", "Matrix switch", "6 group feeds", "LCD panels"]);
    expect(perPanel.stages.at(-1)?.detail).toContain("3 × 2 array · 6 panels");

    const presets = wallConstruction({ ...tiled, application: "lcd-direct", layout: "independent",
      network: "1g", sourceLocation: "distributed", feedPath: "avoip-per-panel", networkHdDisplayGroups: true })!;
    expect(presets.variant).toBe("lcd-network-presets");
    expect(presets.stages.map(stage => stage.title)).toEqual(["Source", "AVoIP encoders", "Managed AV switch", "AVoIP receivers", "LCD panels"]);
    expect(presets.stages.at(-1)?.via).toBe("HDMI lead per receiver");
  });

  it("distinguishes a dedicated LCD crop processor from a matrix and identifies the selected chassis", () => {
    const using = wall({ application: "lcd-direct", layout: "single", columns: 2, rows: 2, sources: 2, network: "none" });
    const options = assessVideowallOptions(using);
    const processor = options.find(option => option.id === "sw-0204-vw")!;
    const matrix = options.find(option => option.id === "mx-0404-scl")!;
    expect(wallConstruction(using, processor)?.stages[1]).toMatchObject({ title: "LCD wall processor", detail: "SW-0204-VW" });
    expect(wallConstruction(using, matrix)?.stages[1]).toMatchObject({ title: "Matrix switch", detail: "MX-0404-SCL" });
    expect(wallConstruction(using, processor)?.description).toContain("assigned slice");
  });

  it("shows upstream composition and processor-side composition as different LED paths", () => {
    const prepared = wall({ application: "led", ledProcessorInputs: 1, sources: 4, layout: "quad", windows: 4,
      feedPath: "nhd500-multiview", network: "1g", sourceLocation: "distributed" });
    const preparedBuild = wallConstruction(prepared)!;
    expect(preparedBuild.variant).toBe("led-prepared-canvas");
    expect(preparedBuild.stages.slice(-3).map(stage => stage.title)).toEqual(["HDMI multiviewer", "LED processor", "LED cabinets"]);
    expect(preparedBuild.stages.at(-1)?.via).toBe("Supplier cabinet data links");

    const separate = wall({ application: "led", ledProcessorInputs: 3, sources: 8, layout: "custom", windows: 3,
      feedPath: "avoip-decoder", network: "1g", sourceLocation: "distributed", measuredRuns: { "display-1": 39 } });
    const selected = assessVideowallOptions(separate).find(option => option.id === "nhd500")!;
    const separateBuild = wallConstruction(separate, selected)!;
    const plan = wallTransportPlan(separate, selected);
    expect(separateBuild.variant).toBe("led-processor-multiview");
    expect(separateBuild.stages.at(-2)).toMatchObject({ detail: "3 HDMI inputs in use", via: "Separate HDMI feeds" });
    expect(separateBuild.installation[1].detail).toContain("receiving cards and cabinet links");
    expect(wallConstruction({ ...separate, layout: "single", windows: 1 })?.variant).toBe("led-processor-switching");
    expect(wallConstructionExampleRuns(plan).at(-1)).toBe(plan.allLinks.find(link => link.id === "display-1"));
    expect(wallConstructionExampleRuns(plan).at(-1)?.runMetres).toBe(39);
  });
});
