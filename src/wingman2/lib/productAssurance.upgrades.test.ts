import { describe, expect, it } from "vitest";
import { buildDesignAssuranceLedger } from "./productAssurance";
import { createBlankProjectTopology } from "./projectTopology";

function topologyWithRoute(
  fromSku: string,
  toSku: string,
  lengthMetres: number,
  transport = "hdbaset-2",
  services: string[] = ["video"],
) {
  const topology = createBlankProjectTopology();
  topology.locations = [{ id: "loc-a", name: "A", type: "table" }, { id: "loc-b", name: "B", type: "display-wall" }];
  topology.devices = [
    { id: "dev-a", sku: fromSku, name: "Source", category: "source", locationId: "loc-a", quantity: 1, thirdParty: false, status: "confirmed" },
    { id: "dev-b", sku: toSku, name: "Display", category: "display", locationId: "loc-b", quantity: 1, thirdParty: false, status: "confirmed" },
  ];
  topology.connections = [{
    id: "conn-1",
    fromDeviceId: "dev-a",
    toDeviceId: "dev-b",
    services: services as never[],
    transport: transport as never,
    lengthMode: "confirmed",
    lengthMetres,
    status: "confirmed",
  }];
  return topology;
}

describe("assurance ledger wiring for the five upgrades", () => {
  it("runs connection, regional, power, network and feedback checks through one ledger", () => {
    const ledger = buildDesignAssuranceLedger({
      products: [
        { sku: "MXV-0808-H2A-70-V3", quantity: 1 },
        { sku: "RX-700", quantity: 1 },
        { sku: "NHD-500-TX", quantity: 1 },
      ],
      requirementText: "A boardroom with 4K60 4:4:4 to one display.",
      discoveryPercent: 100,
      topology: topologyWithRoute("MXV-0808-H2A-70-V3", "RX-700", 90),
      region: "United Kingdom",
      feedback: [
        { id: "f1", createdAt: "2026-01-01", scope: "proposal", rating: "wrong-fit", label: "Wrong fit", sku: "MXV-0808-H2A-70-V3" },
      ],
    });

    // Per-route reach: the 90 m topology run exceeds the matrix's governed
    // 70 m HDBaseT reach, named on the route that uses it.
    expect(ledger.blockers.some((item) => item.id.startsWith("connection-conn-1-reach-"))).toBe(true);
    expect(ledger.blockers.some((item) => item.id.startsWith("chain-distance-exceeds"))).toBe(false);
    // Network: an NHD-500 endpoint with no proven managed network blocks.
    expect(ledger.blockers.some((item) => item.id === "network-igmp-switch-unproven")).toBe(true);
    // Feedback loop: the matrix previously received wrong-fit feedback.
    expect(ledger.warnings.some((item) => item.id === "feedback-MXV-0808-H2A-70-V3-wrong-fit")).toBe(true);
    // Regional: no regional variant family is involved, so no regional item fires.
    expect(ledger.items.some((item) => item.id.startsWith("regional-"))).toBe(false);
  });

  it("surfaces a regional blocker when a family base SKU is quoted directly", () => {
    const ledger = buildDesignAssuranceLedger({
      products: [{ sku: "SW-130-TX", quantity: 1 }],
      discoveryPercent: 100,
      region: "United Kingdom",
    });

    expect(ledger.blockers.some((item) => item.id === "regional-base-sku-SW130TX")).toBe(true);
  });

  it("keeps product-wide power budget warnings out of the proposal assurance ledger", () => {
    const ledger = buildDesignAssuranceLedger({
      products: [
        { sku: "EXP-SW-0401-8K", quantity: 200 },
        { sku: "APO-VX20-UC-V2", quantity: 1 },
      ],
      discoveryPercent: 100,
    });

    expect(ledger.items.some((item) => item.domain === "power")).toBe(false);
  });

  it("checks requested link power on the route that requires it", () => {
    const ledger = buildDesignAssuranceLedger({
      products: [
        { sku: "NHD-120-TX", quantity: 1 },
        { sku: "NHD-120-RX", quantity: 1 },
      ],
      discoveryPercent: 100,
      topology: topologyWithRoute("NHD-120-TX", "NHD-120-RX", 100, "ip-av-vlan", ["video", "power"]),
    });

    expect(ledger.blockers.some((item) => item.id.startsWith("connection-conn-1-power-"))).toBe(true);
  });
});
