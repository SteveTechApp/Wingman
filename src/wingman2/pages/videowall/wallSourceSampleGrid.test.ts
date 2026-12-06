import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sampleSheetColumns } from "./wallSourceSampleArtwork";

function stylesheets(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) return stylesheets(absolute);
    return entry.name.endsWith(".css") ? [absolute] : [];
  });
}

describe("sample content grid", () => {
  it("holds every stylesheet column count to the sprite sheet", () => {
    // The tiles are cropped from a sheet with sampleSheetColumns columns, so a
    // grid that lays them out on a different count silently mislays the crop.
    // Every stylesheet is read, because a later rule anywhere in the cascade wins.
    const sheets = stylesheets(join(process.cwd(), "src/wingman2/styles"));
    expect(sheets.length, "the stylesheets").toBeGreaterThan(0);

    const declarations = sheets.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/\.vw-layout-sample-grid\s*\{([^}]*)\}/g)].flatMap(([, body]) =>
        [...body.matchAll(/grid-template-columns:\s*([^;]+)/g)].map((match) => match[1].trim()),
      ),
    );
    expect(declarations.length, "a column track for the sample grid").toBeGreaterThan(0);

    for (const declaration of declarations) {
      const track = declaration.match(/^repeat\((\d+),/);
      expect(track, `grid-template-columns: ${declaration}`).not.toBeNull();
      expect(Number(track![1]), `grid-template-columns: ${declaration}`).toBe(sampleSheetColumns);
    }
  });
});
