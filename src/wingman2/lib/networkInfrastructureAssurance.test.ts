import { describe, expect, it } from "vitest";
import { buildNetworkInfrastructureAssurance } from "./networkInfrastructureAssurance";

const nhd500 = [{ sku: "NHD-500-TX", quantity: 1 }, { sku: "NHD-500-RX", quantity: 1 }];
const nhd600 = [{ sku: "NHD-600-TRX", quantity: 2 }];
const nonAvoip = [{ sku: "EX-70-H2", quantity: 1 }];

describe("network infrastructure assurance", () => {
  it("blocks AV-over-IP designs without proven network infrastructure", () => {
    const items = buildNetworkInfrastructureAssurance({ products: nhd500 });

    expect(items.some((item) => item.id === "network-igmp-switch-unproven" && item.severity === "blocker")).toBe(true);
  });

  it("passes AV-over-IP designs when the network is evidenced in the requirements", () => {
    const items = buildNetworkInfrastructureAssurance({
      products: nhd500,
      requirementText: "The customer has a managed switch with IGMP snooping and a dedicated AV VLAN.",
    });

    expect(items.some((item) => item.id === "network-igmp-switch-unproven")).toBe(false);
  });

  it("blocks NetworkHD 600 without a 10GbE plan", () => {
    const items = buildNetworkInfrastructureAssurance({ products: nhd600 });

    expect(items.some((item) => item.id === "network-nhd600-ten-gig" && item.severity === "blocker")).toBe(true);
  });

  it("passes NetworkHD 600 when 10GbE is proven", () => {
    const items = buildNetworkInfrastructureAssurance({
      products: nhd600,
      requirementText: "10GbE switching to the transceivers.",
    });

    expect(items.some((item) => item.id === "network-nhd600-ten-gig")).toBe(false);
  });

  it("warns on high endpoint counts without proven backbone capacity", () => {
    const items = buildNetworkInfrastructureAssurance({
      products: Array.from({ length: 9 }, (_, index) => ({ sku: "NHD-500-TX", quantity: 1, title: `tx-${index}` })),
    });

    expect(items.some((item) => item.id === "network-bandwidth-endpoint-count" && item.severity === "warning")).toBe(true);
  });

  it("does not fire for non-AVoIP products", () => {
    const items = buildNetworkInfrastructureAssurance({ products: nonAvoip });

    expect(items.some((item) => item.id.startsWith("network-"))).toBe(false);
  });

  it("checks a switch-only project against the Discovery endpoint counts", () => {
    const switchOnly = [{ sku: "M4300-XSM4316PA-16X", quantity: 1 }];
    const tooSmall = buildNetworkInfrastructureAssurance({
      products: switchOnly,
      sourceCount: 4,
      displayCount: 6,
    });
    expect(tooSmall.some((item) => item.id === "network-avoip-switch-capacity" && item.severity === "blocker")).toBe(true);
    expect(tooSmall.find((item) => item.id === "network-avoip-switch-capacity")?.message).toContain("Add 1 × M4300-XSM4316PA-16X + 1 × M4300-XSM4324CS-24X");

    const covered = buildNetworkInfrastructureAssurance({
      products: switchOnly,
      sourceCount: 2,
      displayCount: 2,
    });
    expect(covered.some((item) => item.id === "network-avoip-switch-capacity")).toBe(false);
  });
});
