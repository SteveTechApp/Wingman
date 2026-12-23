import { describe, expect, it } from "vitest";
import { PROJECT_STALE_DAYS, projectDaysSinceUpdate } from "./projectFreshness";

const NOW = new Date("2026-12-17T12:00:00.000Z");

describe("projectFreshness", () => {
  it("counts whole days since the last update", () => {
    expect(projectDaysSinceUpdate({ updatedAt: "2026-12-16T11:59:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }, NOW)).toBe(1);
    expect(projectDaysSinceUpdate({ updatedAt: "2026-12-17T13:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" }, NOW)).toBe(0);
    expect(PROJECT_STALE_DAYS).toBe(14);
  });

  it("falls back to createdAt when updatedAt is missing or malformed", () => {
    expect(projectDaysSinceUpdate({ updatedAt: "not-a-date", createdAt: "2026-12-01T12:00:00.000Z" }, NOW)).toBe(16);
    expect(projectDaysSinceUpdate({ updatedAt: "", createdAt: "invalid" }, NOW)).toBe(0);
  });
});
