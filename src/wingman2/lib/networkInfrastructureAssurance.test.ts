import { governedVideoRate } from "./networkStreamRates";
import { networkBandwidth } from "./networkBandwidth";
import { createBlankProjectTopology, normaliseProjectTopology, type ProjectConnection } from "./projectTopology";
import { validateProposalExport } from "./proposalExportValidation";
import { describe, expect, it } from "vitest";
import { buildDesignAssuranceLedger } from "./productAssurance";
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

it.each(["No 10GbE switching", "10GbE is unavailable", "1GbE only, no 10G", "110GbE", "10GbE required"])("keeps 600 series blocked for %s", requirementText => {
  expect(buildNetworkInfrastructureAssurance({ products: nhd600, requirementText }))
    .toContainEqual(expect.objectContaining({ id: "network-nhd600-ten-gig", severity: "blocker" }));
});

it("keeps a decoder shortage in proposal review even with sufficient switch ports", () => {
  const ledger = buildDesignAssuranceLedger({
    products: [
      { sku: "NHD-500-TX-V2", quantity: 6 },
      { sku: "NHD-500-E-RX", quantity: 2 },
      { sku: "M4250-GSM4248PX-40P", quantity: 1 },
    ],
    sourceCount: 2, displayCount: 6, discoveryPercent: 100,
  });
  expect(ledger.blockers.find(item => item.id === "network-endpoint-shortfall")?.message).toContain("4 unselected endpoints");
});

it("does not accept a denied multicast network", () => {
  expect(buildNetworkInfrastructureAssurance({ products: nhd500, requirementText: "No managed switch or IGMP snooping" }))
    .toContainEqual(expect.objectContaining({ id: "network-igmp-switch-unproven" }));
});

describe("building uplink budgets", () => {
  type Allocation = NonNullable<ProjectConnection["bandwidth"]>;
  function building(...allocations: Allocation[]) {
    const t = createBlankProjectTopology();
    t.devices = ["encoder", "screen"].map(id => ({
      id, name: id, quantity: 120, category: "AV", locationId: "rack", thirdParty: true, status: "confirmed",
    }));
    t.connections = allocations.map((data, i) => ({
      id: "stream-" + i, fromDeviceId: "encoder", toDeviceId: "screen", toUnit: i + 1, services: ["video"],
      transport: "ip-av-vlan", lengthMode: "confirmed", lengthMetres: 5, status: "confirmed",
      bandwidth: { uplink: "north", switchId: "A", capacityMbps: 1000, streamMbps: 500, ...data },
    }));
    return t;
  }
  const blockers = (t: ReturnType<typeof building>) => networkBandwidth(t).issues.filter(i => i.severity === "blocker");
  it("counts native Dante unicast per receiver without imposing a video codec", () => {
    const audio = { capacityMbps: 900, streamMbps: 6, audioProtocol: "dante" as const };
    const t = building(audio, audio);
    for (const route of t.connections) {
      route.services = ["dante-aes67"];
      route.transport = "dante-aes67";
    }
    const saved = normaliseProjectTopology(t);
    expect(saved.connections[0].bandwidth).toMatchObject({ audioProtocol: "dante", delivery: "unicast" });
    expect(blockers(saved)).toEqual([]);
    expect(networkBandwidth(saved).summaries).toContain("Normal · north — 12 / 900 Mbps");
    for (const route of saved.connections) route.bandwidth = {
      ...route.bandwidth, audioProtocol: "aes67", delivery: "multicast", multicastGroup: "stage",
    };
    expect(networkBandwidth(saved).summaries).toContain("Normal · north — 6 / 900 Mbps");
    expect(networkBandwidth(saved).issues.some(issue => issue.message.includes("AES67 support"))).toBe(true);
  });
  it("allows exact fit, blocks one extra Mbps, and separates operating modes", () => {
    const t = building({ multicastGroup: "a" }, { multicastGroup: "b" }, { multicastGroup: "c", streamMbps: 1 });
    expect(blockers(t)[0].message).toContain("1001 / 1000");
    t.operatingModes = ["open", "closed"].map(id => ({ id, name: id, partitionState: "not-applicable" }));
    t.connections[1].operatingModeIds = ["open"];
    t.connections[2].operatingModeIds = ["closed"];
    expect(blockers(t)).toEqual([]);
    expect(networkBandwidth(t).summaries).toContain("open · north — 1000 / 1000 Mbps");
  });
  it("counts 96 subscribers once per multicast source and uplink, but 96 unicasts independently", () => {
    const t = building(...Array.from({ length: 96 }, () => ({ multicastGroup: "live" })));
    expect(networkBandwidth(t).summaries).toContain("Normal · north — 500 / 1000 Mbps");
    t.connections[2].fromUnit = 2;
    t.connections[3].fromUnit = 3;
    expect(blockers(t)[0].message).toContain("1500 / 1000");
    t.connections[3].bandwidth!.uplink = "south";
    expect(blockers(t)).toEqual([]);
    for (const r of t.connections) r.bandwidth = { ...r.bandwidth, multicastGroup: undefined, delivery: "unicast", codec: "h265", uplink: "north" };
    expect(blockers(t)[0].message).toContain("48000 / 1000");
  });
  it("moves all traffic on a failed switch together and retains the surviving switch load", () => {
    const backup = { backupUplink: "west", backupSwitchId: "B", backupCapacityMbps: 1200 };
    const t = building({ ...backup, multicastGroup: "a" }, { ...backup, uplink: "south", multicastGroup: "b" },
      { uplink: "west", switchId: "B", capacityMbps: 1200, multicastGroup: "c" });
    const saved = normaliseProjectTopology(JSON.parse(JSON.stringify(t)));
    expect(blockers(saved)).toEqual([{ severity: "blocker", message: expect.stringContaining("A offline · west — 1500 / 1200") }]);
    expect(validateProposalExport({ products: [], bomRows: [], topology: saved }).blockers.some(b => b.message.includes("1500 / 1200"))).toBe(true);
    expect(buildNetworkInfrastructureAssurance({ products: [], topology: saved }).some(b => b.message.includes("1500 / 1200"))).toBe(true);
    saved.connections.forEach(r => { r.bandwidth!.multicastGroup = "live"; });
    expect(blockers(saved)).toEqual([]);
  });
  it("does not combine independent failures or accept a backup on the failed switch", () => {
    const backup = { backupUplink: "reserve", backupSwitchId: "C", backupCapacityMbps: 500 };
    const t = building(backup, { ...backup, uplink: "south", switchId: "B" });
    expect(blockers(t)).toEqual([]);
    t.connections.forEach(r => { r.bandwidth!.backupSwitchId = "A"; });
    expect(blockers(t).some(i => i.message.includes("failed switch"))).toBe(true);
  });
  it("defaults to multicast and enforces the H.264/H.265 unicast rule on saved and live designs", () => {
    const t = building({}, {}, {});
    expect(networkBandwidth(t).summaries[0]).toContain("500 / 1000");
    const route = t.connections[0];
    route.bandwidth!.delivery = "unicast";
    const check = () => validateProposalExport({ products: [], bomRows: [], topology: normaliseProjectTopology(t) })
      .blockers.some(b => b.message.includes("unicast requires"));
    expect(check()).toBe(true);
    for (const codec of ["h264", "h265"] as const) {
      route.bandwidth!.codec = codec;
      expect(check()).toBe(false);
    }
    t.devices[0].sku = "NHD-500-TX-V2";
    expect(check()).toBe(true);
    t.devices[0].sku = "NHD-600-TRX";
    expect(check()).toBe(true);
    route.bandwidth!.delivery = "multicast";
    expect(check()).toBe(false);
  });

  it.each(["NHD-600-TRX", "NHD-600-TRXF", "NHD-600-E-TX", "NHD-610-TX", "NHD-610-TX-V2"])("recalculates %s at each verified 8-bit timing without persisting estimates", sku => {
    const t = building({ streamMbps: undefined, capacityMbps: 6400, multicastGroup: "stage" });
    t.devices[0].sku = sku;
    const route = t.connections[0];
    for (const [timing, mbps] of [["1080p60", 3400], ["4k30", 6400], ["4k60-444", 8700]] as const) {
      route.videoTiming = timing;
      expect(governedVideoRate(route, sku).mbps).toBe(mbps);
      expect(blockers(t)).toHaveLength(mbps > 6400 ? 1 : 0);
      expect(route.bandwidth?.streamMbps).toBeUndefined();
    }
    route.videoTiming = "4k60-420";
    expect(governedVideoRate(route, sku).mbps).toBeUndefined();
    route.bandwidth!.streamTiming = "4k60-444";
    route.bandwidth!.streamMbps = 300;
    expect(blockers(normaliseProjectTopology(t)).some(item => item.message.includes("8700 / 6400"))).toBe(true);
  });

  it("uses verified ceilings, excluding USB, VBR defaults and unrelated models", () => {
    const route = building({ streamMbps: undefined }).connections[0];
    for (const sku of ["NHD-500-IW-TX-V2", "NHD-500-DNT-TX", "NHD-500-E-TX", "NHD-510-TX", "NHD-500-TX-V2"]) {
      expect(governedVideoRate(route, sku).mbps).toBe(850);
    }
    expect(governedVideoRate(route, "NHD-300-TX").mbps).toBe(12);
    expect(governedVideoRate(route, "NHD-120-IW-TX").mbps).toBe(30);
    for (const sku of ["NHD-120-TX", "NHD-500-TX", "NHD-USB-TRX", "NHD-500-E-RX"]) {
      expect(governedVideoRate(route, sku).mbps).toBeUndefined();
    }
    route.services = ["usb-2"];
    expect(governedVideoRate(route, "NHD-500-DNT-TX").mbps).toBeUndefined();
  });

  it("distinguishes NDI and NetworkHD outputs and rejects unsupported codecs and resolution", () => {
    const t = building({ streamMbps: undefined });
    const route = t.connections[0];
    const sku = "NHD-128-NDI-TRX";
    expect(governedVideoRate(route, sku).mbps).toBeUndefined();
    route.bandwidth!.codec = "ndi";
    expect(governedVideoRate(route, sku).mbps).toBe(20);
    route.bandwidth!.codec = "nhd";
    expect(governedVideoRate(route, sku).mbps).toBe(16);
    t.devices[0].sku = "NHD-300-TX";
    route.bandwidth!.codec = "h265";
    expect(blockers(t)).toHaveLength(1);
    route.bandwidth!.codec = "h264";
    route.videoTiming = "4k30";
    expect(blockers(t)).toHaveLength(1);
  });

  it("sizes 96 multicast listeners by encoder unit and rechecks switch loss on reload", () => {
    const t = building(...Array.from({ length: 96 }, () => ({
      multicastGroup: "stage", streamMbps: undefined, capacityMbps: 2000,
      backupSwitchId: "B", backupUplink: "west", backupCapacityMbps: 1000,
    })));
    t.devices[0].sku = "NHD-500-TX-V2";
    expect(blockers(t)).toEqual([]);
    t.connections[95].fromUnit = 2;
    const saved = normaliseProjectTopology(JSON.parse(JSON.stringify(t)));
    expect(blockers(saved)[0].message).toContain("1700 / 1000");
    expect(validateProposalExport({ products: [], bomRows: [], topology: saved }).blockers.some(b => b.message.includes("1700 / 1000"))).toBe(true);
  });

  it("preserves measured peaks, flags caps below the profile maximum and recalculates after a SKU edit", () => {
    const t = building({ streamMbps: 950, capacityMbps: 900, multicastGroup: "stage" });
    t.devices[0].sku = "NHD-500-TX-V2";
    expect(blockers(t)[0].message).toContain("950 / 900");
    t.connections[0].bandwidth!.streamMbps = 750;
    expect(networkBandwidth(t).issues.some(issue => issue.message.includes("configured encoder limit"))).toBe(true);
    delete t.connections[0].bandwidth!.streamMbps;
    expect(networkBandwidth(t).summaries.some(line => line.includes("850 / 900"))).toBe(true);
    t.devices[0].sku = "NHD-300-TX";
    expect(networkBandwidth(t).summaries.some(line => line.includes("12 / 900"))).toBe(true);
    t.devices[0].sku = "unknown";
    expect(networkBandwidth(t).issues.some(issue => issue.message.includes("incomplete"))).toBe(true);
  });

  it("reports unknown rates and inconsistent link declarations", () => {
    const t = building({ streamMbps: undefined }, { capacityMbps: 10000 });
    expect(blockers(t)[0].message).toContain("conflicting usable capacities");
    expect(networkBandwidth(t).issues.some(i => i.message.includes("incomplete"))).toBe(true);
    expect(networkBandwidth(t).issues.some(i => i.message.includes("no recorded backup"))).toBe(true);
  });
});
