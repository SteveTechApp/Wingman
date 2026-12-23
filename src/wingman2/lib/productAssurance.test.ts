import { describe, expect, it } from "vitest";
import { createBlankProjectTopology } from "./projectTopology";
import {
  buildDesignAssuranceLedger,
  getProductAssurance,
  productCanAppearInRecommendation,
} from "./productAssurance";

describe("product assurance", () => {
  it("allows a verified active product to pass the customer-ready product gate", () => {
    const result = getProductAssurance("EX-70-H2");

    expect(result.known).toBe(true);
    expect(result.technicalStatus).toMatch(/^verified/);
    expect(result.customerReady).toBe(true);
  });

  it("blocks a product without a verified governed profile", () => {
    // Every profiled SKU carries a verified governed profile (confirmation
    // pass 3, 2026-09-30), so the gate is exercised with a real catalogue SKU
    // that has no governed profile at all: it must be blocked, not silently
    // quotable.
    const ledger = buildDesignAssuranceLedger({
      products: [{ sku: "APO-100-UC" }],
      discoveryPercent: 100,
    });

    expect(ledger.customerReady).toBe(false);
    expect(
      ledger.blockers.some((item) => item.sku === "APO-100-UC" && /verified governed technical profile/.test(item.message)),
    ).toBe(true);
  });

  it("adds security and resilience overlays for critical environments", () => {
    const ledger = buildDesignAssuranceLedger({
      products: [{ sku: "EX-70-H2" }],
      discoveryPercent: 100,
      requirementText: "Government command and control room for a blue-light service",
    });

    expect(ledger.warnings.some((item) => item.domain === "security")).toBe(true);
    expect(ledger.warnings.some((item) => item.domain === "resilience")).toBe(true);
  });

  it("does not create peripheral or room-audio blockers for negative and by-others answers", () => {
    const ledger = buildDesignAssuranceLedger({
      products: [{ sku: "EX-70-H2" }],
      discoveryPercent: 100,
      requirementText: "No camera or microphone requirements. No USB transport required. Audio system designed by others; confirm only the embedded audio handoff from video switching.",
    });

    expect(ledger.blockers.some((item) => item.id === "usb-path-unproven")).toBe(false);
    expect(ledger.blockers.some((item) => item.id === "audio-path-unproven")).toBe(false);
  });

  it("checks a USB requirement on the route that carries it instead of the whole BOM", () => {
    const textOnly = buildDesignAssuranceLedger({
      products: [{ sku: "EX-70-H2" }],
      discoveryPercent: 100,
      requirementText: "A USB camera and touch display must connect to the room system.",
    });
    expect(textOnly.blockers.some((item) => item.id === "usb-path-unproven")).toBe(false);

    const topology = createBlankProjectTopology();
    topology.locations = [{ id: "room", name: "Room", type: "room-rack" }];
    topology.devices = [
      { id: "from", sku: "MX-0402-MST-V2", name: "Switcher", category: "switcher", quantity: 1, locationId: "room", thirdParty: false, status: "confirmed" },
      { id: "to", sku: "NHD-500-TX-V2", name: "Encoder", category: "encoder", quantity: 1, locationId: "room", thirdParty: false, status: "confirmed" },
    ] as never;
    topology.connections = [{
      id: "usb-route", fromDeviceId: "from", toDeviceId: "to",
      services: ["video", "usb-2"], transport: "hdmi",
      lengthMode: "confirmed", lengthMetres: 5, status: "confirmed",
    }] as never;
    const routed = buildDesignAssuranceLedger({
      products: [{ sku: "MX-0402-MST-V2" }, { sku: "NHD-500-TX-V2" }],
      discoveryPercent: 100,
      topology,
    });

    expect(routed.blockers.some((item) => item.id.startsWith("connection-usb-route-usb-"))).toBe(true);
  });

  it("keeps request-only and do-not-spec records out of recommendations", () => {
    expect(productCanAppearInRecommendation({ sku: "A", catalogVisibility: "request-only" })).toBe(false);
    expect(productCanAppearInRecommendation({ sku: "B", doNotSpec: true })).toBe(false);
    expect(productCanAppearInRecommendation({ sku: "C", lifecycleStatus: "active" })).toBe(true);
  });
});
