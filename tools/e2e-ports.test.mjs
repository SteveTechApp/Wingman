import { describe, expect, it } from "vitest";
import { assertPortsFree, busyPorts } from "./lib/e2e-ports.mjs";

const ports = [
  { label: "API", port: 8903 },
  { label: "UI", port: 4193 },
];

describe("critical E2E port guard", () => {
  it("refuses a stale API or UI listener", () => {
    expect(() => assertPortsFree(ports, (port) => (port === 8903 ? [11] : []))).toThrow("API 8903");
    expect(() => assertPortsFree(ports, (port) => (port === 4193 ? [12] : []))).toThrow("UI 4193");
  });

  it("names every busy port, not only the first", () => {
    expect(() => assertPortsFree(ports, () => [13])).toThrow("API 8903, UI 4193");
  });

  it("passes when both ports are free", () => {
    expect(busyPorts(ports, () => [])).toEqual([]);
    expect(() => assertPortsFree(ports, () => [])).not.toThrow();
  });
});
