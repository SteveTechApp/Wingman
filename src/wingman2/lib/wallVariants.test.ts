import { describe, expect, it } from "vitest";
import { assessVideowallOptions, defaultWallRequirements } from "./videowallOptions";
import {
  WALL_BASE_VARIANT,
  wallOptionVariants,
  wallOptionWithVariant,
  wallQualifiedBuildId,
  wallVariantFor,
  wallVariantLabel,
} from "./wallVariants";

const options = assessVideowallOptions(defaultWallRequirements);
const option = (id: string) => options.find((entry) => entry.id === id)!;

describe("wall builds", () => {
  it("applies the qualified build to its own family and keeps unknown equipment provisional", () => {
    expect(wallQualifiedBuildId("nhd500", "lite")).toBe("lite");
    expect(wallQualifiedBuildId("nhd600", "fibre")).toBe("fibre");
    expect(wallQualifiedBuildId("nhd500", "fibre")).toBe(WALL_BASE_VARIANT);
    const provisional = wallOptionWithVariant(option("nhd600"), WALL_BASE_VARIANT, true);
    expect(provisional.checks.at(-1)).toContain("Confirm the NetworkHD endpoint interfaces or network medium");
    expect(provisional.equipment).toEqual(option("nhd600").equipment);
  });

  it("offers Lite first on both 500-series designs and copper first on the 600", () => {
    expect(wallOptionVariants("nhd500").map((build) => build.id)).toEqual(["lite", "full"]);
    expect(wallOptionVariants("nhd500-multiview").map((build) => build.id)).toEqual(["lite", "full"]);
    expect(wallOptionVariants("nhd600").map((build) => build.id)).toEqual([WALL_BASE_VARIANT, "fibre", "dante"]);
    // A design that ships one way has no build to choose.
    expect(wallOptionVariants("mx-0404-scl")).toEqual([]);
  });

  it.each(["nhd500", "nhd500-multiview"])("swaps the order lines when the full %s pair is needed", (id) => {
    const base = option(id);
    const full = wallOptionWithVariant(base, "full");

    // A build is a swap on the design, never a second design.
    expect(full.id).toBe(base.id);
    const skus = full.equipment.map((item) => item.sku);
    expect(skus).toContain("NHD-500-TX");
    expect(skus).toContain("NHD-500-RX");
    expect(skus).not.toContain("NHD-500-E-TX");
    expect(full.checks).toHaveLength(base.checks.length + 1);
    expect(full.checks.at(-1)).toContain("USB/KVM");
  });

  it("leaves the catalogue build exactly as it was", () => {
    const base = option("nhd500");

    expect(wallOptionWithVariant(base, WALL_BASE_VARIANT)).toBe(base);
    expect(wallOptionWithVariant(base, null)).toBe(base);
    expect(wallVariantFor(base.id, "")?.id).toBe("lite");
    expect(wallVariantLabel(base.id, "")).toBe("500-E · Lite pair");
  });

  it("ignores a build the design does not offer", () => {
    const base = option("mx-0404-scl");

    // A stale draft or a hand-edited record cannot put another build's parts on
    // this wall.
    expect(wallOptionWithVariant(base, "lite")).toBe(base);
    expect(wallVariantFor("nhd500", "copper")?.id).toBe("lite");
  });

  it("puts the fibre transceiver on the 600's schedule", () => {
    const fibre = wallOptionWithVariant(option("nhd600"), "fibre");

    expect(fibre.equipment.map((item) => item.sku)).toContain("NHD-600-TRXF");
    expect(fibre.equipment.map((item) => item.sku)).not.toContain("NHD-600-TRX");
  });
});

it("schedules the 610 encoder and decoder quantities for a 16-window design", () => {
  const wall = assessVideowallOptions({
    ...defaultWallRequirements, application: "led", network: "10g", sourceLocation: "distributed",
    layout: "custom", customMode: "fixed", sources: 16, windows: 16,
  }).find(entry => entry.id === "nhd600")!;
  const design = wallOptionWithVariant(wall, "dante");

  expect(design.blockers).toEqual([]);
  expect(design.equipment.map(({ sku, quantity }) => [sku, quantity])).toEqual([
    ["NHD-610-TX-V2", 16],
    ["NHD-610-RX", 1],
    ["NHD-CTL-PRO-V2", 1],
  ]);
});
