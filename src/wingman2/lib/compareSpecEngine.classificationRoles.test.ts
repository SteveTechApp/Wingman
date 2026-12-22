import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { isPresentationRoomCoreMatrix } from "./compareRoleClassification";
import {
  findCompetitorCatalogEntry,
  loadWyrestormIndex,
  normalizeCompetitor,
  normalizeWyrestorm,
  runSpecShowdown,
} from "./compareSpecEngine";

const PUBLIC_DIR = resolve(__dirname, "../../../public");

beforeAll(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = resolve(PUBLIC_DIR, `.${String(url)}`);
      const body = readFileSync(path, "utf8");
      return {
        ok: true,
        json: async () => JSON.parse(body),
      } as Response;
    }),
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

async function topMatch(brand: string, sku: string) {
  const result = await runSpecShowdown(brand, sku);
  expect(result.coverage).toBe("found");
  if (result.coverage !== "found") throw new Error(`missing ${brand} ${sku}`);
  expect(result.matches.length).toBeGreaterThan(0);
  return { result, top: result.matches[0] };
}

describe("compare classification and role regressions", () => {
  it("classifies Datapath video-wall processors and counts processed outputs, not loop-through", () => {
    for (const sku of ["Fx4", "Fx4-HDR", "IQS4"]) {
      const entry = findCompetitorCatalogEntry("Datapath", sku);
      expect(entry).not.toBeNull();
      const sheet = normalizeCompetitor(entry!);
      expect(sheet.specClass).toBe("VIDEO_WALL");
      expect(sheet.role).toBe("processor");
      expect(sheet.hdmiOut).toBe(4);
    }
  });

  it("classifies WyreStorm camera, controller, switcher and video-wall roles", async () => {
    const entries = await loadWyrestormIndex();
    const sheetFor = (sku: string) => normalizeWyrestorm(entries.find((entry) => entry.sku === sku)!);

    const atOmni = normalizeCompetitor(findCompetitorCatalogEntry("Atlona", "AT-OMNI-324")!);
    expect(atOmni.role).toBe("unknown");
    expect(sheetFor("CAM-210-NDI-PTZ")).toMatchObject({ specClass: "CAMERA", role: "ptz-camera" });
    expect(sheetFor("CAM-420-PTZ")).toMatchObject({ specClass: "CAMERA", role: "ptz-camera" });
    expect(sheetFor("CAM-0402-NDI-BRG")).toMatchObject({ specClass: "CAMERA", role: "camera-bridge" });
    expect(sheetFor("CAM-0402-BRG")).toMatchObject({ specClass: "CAMERA", role: "camera-bridge" });
    expect(sheetFor("FOCUS-200-PRO")).toMatchObject({ specClass: "CAMERA", role: "webcam" });
    expect(sheetFor("HALO-VX10-V2")).toMatchObject({ specClass: "CAMERA", role: "video-bar" });
    expect(sheetFor("NHD-CTL-PRO-V2")).toMatchObject({ specClass: "CONTROL", role: "controller" });
    expect(sheetFor("NHD-0401-MV")).toMatchObject({ specClass: "AVOIP", role: "switcher" });
    expect(sheetFor("NHD-150-RX")).toMatchObject({ specClass: "AVOIP", role: "receiver" });
    expect(sheetFor("SW-0206-VW")).toMatchObject({ specClass: "VIDEO_WALL", role: "processor" });
    expect(sheetFor("SW-0204-VW")).toMatchObject({ specClass: "VIDEO_WALL", role: "processor" });
  });

  it.each([
    ["Fx4", "SW-0204-VW", "closest-technical-match", 100, 0],
    ["Fx4-HDR", "SW-0204-VW", "closest-technical-match", 83, 1],
    ["IQS4", "SW-0204-VW", "closest-technical-match", 100, 0],
  ])("resolves Datapath %s to video-wall processor %s", async (sku, target, decision, rating, gapFields) => {
    const { top } = await topMatch("Datapath", sku);
    expect(top.sheet.sku).toBe(target);
    expect(top.decision).toBe(decision);
    expect(top.rating).toBe(rating);
    expect(top.gapFields).toBe(gapFields);
  });

  it.each([
    ["BRC-X1000", "CAM-420-PTZ"],
    ["BRC-X400", "CAM-420-PTZ"],
    ["EVI-H100V", "CAM-210-PTZ"],
    ["SRG-300H", "CAM-210-PTZ"],
    ["SRG-300SE", "CAM-210-PTZ"],
    ["SRG-A12", "CAM-420-PTZ"],
    ["SRG-A40", "CAM-420-PTZ"],
    ["SRG-X120", "CAM-420-PTZ"],
    ["SRG-XP1", "CAM-420-PTZ"],
  ])("leads Sony %s with PTZ camera %s and rejects bridge/webcam/video-bar roles", async (sku, target) => {
    const { result, top } = await topMatch("Sony", sku);
    expect(top.sheet.sku).toBe(target);
    expect(top.decision).toBe("closest-technical-match");
    expect(result.matches.every((match) => match.sheet.role === "ptz-camera" || match.sheet.role === "camera")).toBe(true);
    const rejectedSkus = result.rejected.map((reject) => reject.sku);
    for (const nonCamera of ["CAM-0402-BRG", "CAM-0402-NDI-BRG", "FOCUS-200-PRO", "HALO-VX10-V2"]) {
      if (!result.matches.some((match) => match.sheet.sku === nonCamera)) {
        expect(rejectedSkus).toContain(nonCamera);
      }
    }
  });

  it("ranks a 4K broadcast camera string such as P4K at 4K, not 1080p", async () => {
    const { top } = await topMatch("BirdDog", "P4K");
    expect(top.sheet.sku).toBe("CAM-420-PTZ");
  });

  it.each([
    ["EL-42M-PIP", "MX-0804-EDC"],
    ["EL-44M-VW", "MX-0404-SCL"],
  ])("resolves matrix-capable multiviewer %s as a technical matrix match with lead %s", async (sku, target) => {
    const { result, top } = await topMatch("CYP", sku);
    expect(result.competitor.specClass).toBe("MATRIX");
    expect(result.competitor.role).toBe("matrix");
    expect(top.decision).toBe("closest-technical-match");
    expect(top.sheet.sku).toBe(target);
    expect(top.sheet.specClass).toBe("MATRIX");
    expect(result.matches.every((match) => match.sheet.specClass === "MATRIX")).toBe(true);
  });

  it("resolves CYP OR-32USBC-4K22 to presentation room-core matrix MX-0402-MST-V2", async () => {
    expect(isPresentationRoomCoreMatrix({ specClass: "MATRIX", role: "matrix", family: "Presentation / Room Core" })).toBe(true);
    expect(isPresentationRoomCoreMatrix({ specClass: "MATRIX", role: "matrix", family: "HDMI Matrix" })).toBe(false);

    const { result, top } = await topMatch("CYP", "OR-32USBC-4K22");
    expect(top.sheet.sku).toBe("MX-0402-MST-V2");
    expect(top.sheet.family).toMatch(/Presentation \/ Room Core/i);
    expect(top.decision).toBe("closest-technical-match");
    expect(result.matches.map((match) => match.sheet.sku)).toEqual(["MX-0402-MST-V2"]);
  });

  it("treats Dante AV-A as a network AV transport for a Dante multiviewer", () => {
    const sheet = normalizeCompetitor(findCompetitorCatalogEntry("Turtle AV", "CHAZY 4K MULTIVIEW")!);
    expect(sheet.transport).toBe("avoip-1g");
  });

  it.each([
    ["ZP1", "NHD-CTL-PRO-V2", "closest-technical-match", 100, 0],
    ["ZP5", "NHD-CTL-PRO-V2", "closest-technical-match", 100, 0],
    ["MC-QX", "SW-0206-VW", "architecture-alternative", 83, 1],
    ["CHAZY 4K MULTIVIEW", "SW-0206-VW", "architecture-alternative", 67, 2],
  ])("resolves %s to %s", async (sku, target, decision, rating, gapFields) => {
    const brand = sku === "MC-QX" ? "Just Add Power" : sku === "CHAZY 4K MULTIVIEW" ? "Turtle AV" : "HDANYWHERE";
    const { top } = await topMatch(brand, sku);
    expect(top.sheet.sku).toBe(target);
    expect(top.decision).toBe(decision);
    expect(top.rating).toBe(rating);
    expect(top.gapFields).toBe(gapFields);
  });

  it("does not match broad control accessories against a NetworkHD system controller", async () => {
    for (const [brand, sku] of [["Atlona", "AT-VKP-8E"], ["Atlona", "AT-OCS-900N"], ["Binary", "B-260-HDMI-CTRL"]]) {
      const result = await runSpecShowdown(brand, sku);
      expect(result.coverage).toBe("found");
      if (result.coverage !== "found") continue;
      expect(result.matches).toEqual([]);
    }
  });
});
