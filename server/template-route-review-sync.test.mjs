import { describe, expect, it } from "vitest";
import { decideTemplateRouteReviewSync } from "./template-route-review-sync.mjs";

const topology = (metres) => ({
  locations: [{ id: "room", name: "Room", type: "table" }],
  connections: [{ id: "video", fromDeviceId: "laptop", toDeviceId: "display", lengthMetres: metres }],
  technicalCheckRecords: [],
});

describe("template route review sync contract", () => {
  it("stores a first revision", () => {
    const result = decideTemplateRouteReviewSync(undefined, { templateId: "t1", topology: topology(2) }, "r1");
    expect(result).toMatchObject({ outcome: "synced", idempotent: false, record: { serverTimestamp: "r1" } });
  });

  it("accepts a lost-response replay idempotently", () => {
    const first = decideTemplateRouteReviewSync(undefined, { templateId: "t1", topology: topology(2) }, "r1");
    const replay = decideTemplateRouteReviewSync(first.record, { templateId: "t1", topology: topology(2) }, "r2");
    expect(replay).toMatchObject({ outcome: "synced", idempotent: true, record: { serverTimestamp: "r1" } });
  });

  it("rejects a stale different edit and returns the current record", () => {
    const current = decideTemplateRouteReviewSync(undefined, { templateId: "t1", topology: topology(2) }, "r2").record;
    const stale = decideTemplateRouteReviewSync(current, { templateId: "t1", topology: topology(8), baseServerTimestamp: "r1" }, "r3");
    expect(stale).toMatchObject({ outcome: "conflict", record: { topology: { connections: [{ lengthMetres: 2 }] }, serverTimestamp: "r2" } });
  });

  it("accepts an explicit retry based on the current server revision", () => {
    const current = decideTemplateRouteReviewSync(undefined, { templateId: "t1", topology: topology(2) }, "r2").record;
    const retry = decideTemplateRouteReviewSync(current, { templateId: "t1", topology: topology(8), baseServerTimestamp: "r2" }, "r3");
    expect(retry).toMatchObject({ outcome: "synced", idempotent: false, record: { topology: { connections: [{ lengthMetres: 8 }] }, serverTimestamp: "r3" } });
  });
});
