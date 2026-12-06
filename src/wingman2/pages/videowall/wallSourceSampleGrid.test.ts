import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sampleSheetColumns } from "./wallSourceSampleArtwork";

describe("sample content grid", () => {
  it("holds every stylesheet column count to the sprite sheet", () => {
    // The tiles are cropped from a sheet with sampleSheetColumns columns, so a
    // grid that lays them out on a different count silently mislays the crop.
    // Every rule for the selector is read, because a later one wins the cascade.
    const css = readFileSync(join(process.cwd(), "src/wingman2/styles/wingman-videowall.css"), "utf8");
    const rules = [...css.matchAll(/\.vw-layout-sample-grid\s*\{([^}]*)\}/g)];
    expect(rules.length, "the .vw-layout-sample-grid rule").toBeGreaterThan(0);

    const declarations = rules.flatMap(([, body]) =>
      [...body.matchAll(/grid-template-columns:\s*([^;]+)/g)].map((match) => match[1].trim()),
    );
    expect(declarations.length, "a column track for the sample grid").toBeGreaterThan(0);

    for (const declaration of declarations) {
      const track = declaration.match(/^repeat\((\d+),/);
      expect(track, `grid-template-columns: ${declaration}`).not.toBeNull();
      expect(Number(track![1]), `grid-template-columns: ${declaration}`).toBe(sampleSheetColumns);
    }
  });
});
