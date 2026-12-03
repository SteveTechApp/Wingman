import { describe, expect, it } from "vitest";
import type { StoredProject } from "../data/projectStore";
import { compileDesignProposal, designProposalHash } from "./designProposal";
import { createBlankProjectTopology } from "./projectTopology";

function project(): StoredProject {
  const now = "2026-09-07T10:00:00.000Z";
  return { id: "project-1", name: "Boardroom", owner: "Sales", stage: "Proposal Builder", status: "recommended", updated: now, createdAt: now, updatedAt: now, resumeTo: "/wingman/proposal",
    requirements: [
      { id: "sources", label: "Sources", value: "Two HDMI laptops", category: "source", source: "Customer", status: "confirmed", whyItMatters: "Both presenters need access.", updatedAt: now },
      { id: "displays", label: "Displays", value: "Two independent displays", category: "display", source: "Customer", status: "confirmed", whyItMatters: "Each screen must switch independently.", updatedAt: now },
      { id: "distance", label: "Cable route", value: "25m", category: "distance", source: "Site survey", status: "confirmed", whyItMatters: "Local HDMI is unsuitable.", updatedAt: now },
    ],
    productSelections: [{ sku: "MX-0402-MST-V2", title: "4x2 matrix", category: "Matrix switching and transport", quantity: 1, evidence: ["Four inputs and two routed outputs"] }],
  };
}

describe("canonical design proposal", () => {
  it("carries a surveyed cable run into the revision and hashes length changes", () => {
    const input = project();
    const topology = createBlankProjectTopology();
    topology.locations = [{ id: "table", name: "Table", type: "table" }];
    topology.devices = ["Laptop", "Display"].map((name) => ({
      id: name, name, category: name, quantity: 1, thirdParty: true, locationId: "table", status: "assumed",
    }));
    topology.connections = [{
      id: "recorded", fromDeviceId: "Laptop", toDeviceId: "Display", services: ["video"],
      transport: "hdmi", status: "assumed", lengthMode: "confirmed", lengthMetres: 7.5, generatedByDiscovery: false,
    }];
    input.discoveryBrief = { topology };
    const first = compileDesignProposal(input);
    expect(first.recordedCableRoutes).toEqual([expect.stringMatching(/Laptop.*Display.*HDMI.*7\.5 m confirmed/)]);
    topology.connections[0].lengthMetres = 8;
    expect(compileDesignProposal(input).contentHash).not.toBe(first.contentHash);
  });

  it("traces customer requirements into interpretations and product roles", () => {
    const result = compileDesignProposal(project(), "2026-09-07T11:00:00.000Z");
    expect(result.requirements[0]).toMatchObject({ customerStatement: "Sources: Two HDMI laptops", state: "confirmed" });
    expect(result.productOverviews[0].designRole).toContain("Matrix");
    expect(result.productOverviews[0].requirementIds.length).toBeGreaterThan(0);
    expect(result.roleCoverage.find((item) => item.role === "processing")?.covered).toBe(true);
  });

  it("identifies exact missing system roles instead of treating a relevant SKU as complete", () => {
    const result = compileDesignProposal(project());
    expect(result.canIssue).toBe(false);
    expect(result.blockers).toContain("Complete the displays and destinations design role.");
  });

  it("does not demand a peripheral USB design for a USB-C video input", () => {
    const input = project();
    input.requirements = [{ id: "laptop-input", label: "Laptop input", value: "One USB-C connection with HDMI fallback", category: "source", source: "Customer", status: "confirmed", whyItMatters: "Provide a convenient video input.", updatedAt: input.updatedAt }];
    const result = compileDesignProposal(input);
    expect(result.roleCoverage.find((item) => item.role === "usb")?.required).toBe(false);
    expect(result.blockers).not.toContain("Complete the usb and host ownership design role.");
  });

  it("keeps the USB role required for an actual host and camera path", () => {
    const input = project();
    input.requirements = [{ id: "usb-camera", label: "USB host and camera", value: "The room PC owns a USB camera and microphone", category: "usb", source: "Customer", status: "confirmed", whyItMatters: "Define the peripheral path.", updatedAt: input.updatedAt }];
    const result = compileDesignProposal(input);
    expect(result.roleCoverage.find((item) => item.role === "usb")?.required).toBe(true);
    expect(result.blockers).toContain("Complete the usb and host ownership design role.");
  });

  it("holds a local-video proposal with an incompatible manually selected AVoIP product", () => {
    const input = project();
    input.discoveryBrief = { savedAt: input.updatedAt, roomModel: { networkPathSelection: "no-network-distribution" } };
    input.productSelections?.push(
      { sku: "NHD-600-TRX", title: "AV-over-IP transceiver", quantity: 1 },
      { sku: "NHD-0401-MV", title: "Local HDMI multiviewer", quantity: 1 },
    );
    const design = compileDesignProposal(input);
    expect(design.blockers).toContain("Review NHD-600-TRX. This product uses AV-over-IP distribution, which Discovery excludes.");
    expect(design.blockers.some(blocker => blocker.includes("NHD-0401-MV"))).toBe(false);
  });

  it("creates a deterministic hash independent of volatile revision fields", () => {
    const first = compileDesignProposal(project(), "2026-09-07T11:00:00.000Z");
    const second = compileDesignProposal(project(), "2026-09-08T11:00:00.000Z");
    expect(first.contentHash).toBe(second.contentHash);
    expect(designProposalHash(first)).toBe(first.contentHash);
  });
});
