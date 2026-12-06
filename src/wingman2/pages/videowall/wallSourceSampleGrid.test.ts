import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sampleSheetColumns } from "./wallSourceSampleArtwork";

describe("sample content grid", () => {
  it("keeps the stylesheet's column count in step with the sprite sheet", () => {
    // The tiles are cropped from a sheet with sampleSheetColumns columns, so a
    // grid that lays them out on a different count silently mislays the crop.
    const css = readFileSync(join(process.cwd(), "src/wingman2/styles/wingman-videowall.css"), "utf8");
    const rule = css.match(/\.vw-layout-sample-grid\s*\{([^}]*)\}/);
    expect(rule, "the .vw-layout-sample-grid rule").not.toBeNull();
    const track = rule![1].match(/grid-template-columns:\s*repeat\((\d+),/);
    expect(track, "the sample grid's column track").not.toBeNull();
    expect(Number(track![1])).toBe(sampleSheetColumns);
  });
});
