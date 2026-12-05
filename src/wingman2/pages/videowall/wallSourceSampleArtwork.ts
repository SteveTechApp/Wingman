import { wallSourceSamples, type WallSourceSample } from "../../lib/wallSourceSamples";
import generalSamples from "./assets/wall-source-samples.jpg";
import marketSamples from "./assets/wall-market-source-samples.jpg";

export const wallSourceSampleSheets = [generalSamples, marketSamples];
export const sampleTileWidth = 320;
export const sampleTileHeight = 180;
export const sampleSheetColumns = 3;
export const sampleSheetRows = 3;
export const sampleSheetWidth = sampleTileWidth * sampleSheetColumns;
export const sampleSheetHeight = sampleTileHeight * sampleSheetRows;

export function wallSampleTile(sample: WallSourceSample) {
  const index = wallSourceSamples.indexOf(sample);
  const tile = index % (sampleSheetColumns * sampleSheetRows);
  return {
    sheet: Math.floor(index / (sampleSheetColumns * sampleSheetRows)),
    column: tile % sampleSheetColumns,
    row: Math.floor(tile / sampleSheetColumns),
  };
}
