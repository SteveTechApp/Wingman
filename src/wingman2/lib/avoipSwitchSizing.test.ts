import { generateNetworkArchitecture } from "./networkArchitecture";
import { createBlankProjectTopology, normaliseProjectTopology, type ProjectDevice } from "./projectTopology";
import { describe, expect, it } from "vitest";
import { planAvoipSwitches } from "./avoipSwitchSizing";

function products(entries: Array<[string, number]>) {
  return entries.map(([sku, quantity]) => ({ sku, quantity }));
}

describe("AV-over-IP switch and PoE sizing", () => {
  it("sizes a single 10GbE PoE switch from NHD-600 transceiver power draw", () => {
    const plan = planAvoipSwitches({ products: products([["NHD-600-TRX", 4]]) });

    expect(plan).not.toBeNull();
    expect(plan?.family).toBe("10GbE");
    expect(plan?.endpointCount).toBe(4);
    expect(plan?.poeEndpointCount).toBe(4);
    expect(plan?.poeLoadWatts).toBeCloseTo(96, 5);
    expect(plan?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4300-XSM4316PA-16X", quantity: 1 }),
    ]);
    expect(plan?.summary).toContain("96 W of PoE");
    expect(plan?.summary).toContain("1 × M4300-XSM4316PA-16X");
    expect(plan?.uplinkGuidance).toContain("no SFP+ ports");
    expect(plan?.uplinkGuidance).toContain("M4300-XSM4324CS-24X");
  });

  it("adds another 10GbE PoE switch and a fibre-capable core when one 199 W switch is not enough", () => {
    const plan = planAvoipSwitches({ products: products([["NHD-600-TRX", 10]]) });

    expect(plan?.poeLoadWatts).toBeCloseTo(240, 5);
    expect(plan?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4300-XSM4316PA-16X", quantity: 2 }),
      expect.objectContaining({ sku: "M4300-XSM4324CS-24X", quantity: 1 }),
    ]);
    expect(plan?.summary).toContain("2 × M4300-XSM4316PA-16X");
    expect(plan?.summary).toContain("1 × M4300-XSM4324CS-24X");
    expect(plan?.uplinkGuidance).toContain("10GBASE-T copper");
    expect(plan?.uplinkGuidance).toContain("shared SFP+ ports");
  });

  it("sizes 1GbE switches from PoE class draw and steps up by port and budget", () => {
    const small = planAvoipSwitches({ products: products([["NHD-500-E-RX", 4]]) });
    expect(small?.poeLoadWatts).toBeCloseTo(61.6, 5);
    expect(small?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4250-GSM4212PX-10P", quantity: 1 }),
    ]);

    const medium = planAvoipSwitches({ products: products([["NHD-500-TX-V2", 10]]) });
    expect(medium?.poeLoadWatts).toBeCloseTo(300, 5);
    expect(medium?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4250-GSM4230PX-26P", quantity: 1 }),
    ]);
  });

  it("recommends several 1GbE switches with a central core and SFP+ fibre uplinks", () => {
    const plan = planAvoipSwitches({ products: products([["NHD-500-E-RX", 45]]) });

    expect(plan?.poeLoadWatts).toBeCloseTo(693, 5);
    expect(plan?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4250-GSM4212PX-10P", quantity: 1 }),
      expect.objectContaining({ sku: "M4250-GSM4248PX-40P", quantity: 1 }),
    ]);
    expect(plan?.summary).toContain("1 × M4250-GSM4212PX-10P + 1 × M4250-GSM4248PX-40P");
    expect(plan?.uplinkGuidance).toContain("central rack as the core switch");
    expect(plan?.uplinkGuidance).toContain("SFP+ fibre uplink");
  });

  it("uses the non-PoE 10G fibre switch for NHD-600-TRXF endpoints and reports no PoE load", () => {
    const plan = planAvoipSwitches({ products: products([["NHD-600-TRXF", 1]]) });

    expect(plan?.poeEndpointCount).toBe(0);
    expect(plan?.poeLoadWatts).toBe(0);
    expect(plan?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4300-XSM4324CS-24X", quantity: 1 }),
    ]);
    expect(plan?.summary).toContain("no PoE load");
    expect(plan?.uplinkGuidance).toContain("shared with four copper ports");
    expect(plan?.uplinkGuidance).toContain("keeps one SFP+ port free");
  });

  it("keeps a shared SFP+ port free for the uplink and splits 4 or 5 fibre endpoints across two 24X switches", () => {
    const four = planAvoipSwitches({ products: products([["NHD-600-TRXF", 4]]) });
    const five = planAvoipSwitches({ products: products([["NHD-600-TRXF", 5]]) });

    expect(four?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4300-XSM4324CS-24X", quantity: 2 }),
    ]);
    expect(five?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4300-XSM4324CS-24X", quantity: 2 }),
    ]);
    expect(four?.uplinkGuidance).toContain("up to 3 NHD-600-TRXF fibre endpoints per switch");
  });

  it("counts extra access ports on a multi-port endpoint instead of assuming one port each", () => {
    const plan = planAvoipSwitches({ products: products([["NHD-500-DNT-TX", 8]]) });

    expect(plan?.endpointCount).toBe(8);
    expect(plan?.totalPortsNeeded).toBe(16);
    expect(plan?.poeLoadWatts).toBeCloseTo(123.2, 5);
    expect(plan?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4250-GSM4230PX-26P", quantity: 1 }),
    ]);
  });

  it("uses the governed copper port count on the 40-port 1GbE switch, not its 48-port networkPorts value", () => {
    const withoutController = planAvoipSwitches({ products: products([["NHD-500-E-RX", 40]]) });
    const withController = planAvoipSwitches({
      products: products([["NHD-500-E-RX", 40], ["NHD-CTL-PRO-V2", 1]]),
    });

    expect(withoutController?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4250-GSM4248PX-40P", quantity: 1 }),
    ]);
    expect(withController?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4250-GSM4212PX-10P", quantity: 1 }),
      expect.objectContaining({ sku: "M4250-GSM4248PX-40P", quantity: 1 }),
    ]);
    expect(withController?.totalPortsNeeded).toBe(41);
  });

  it("pairs local 10G PoE switches with a fibre core for mixed PoE and fibre endpoints", () => {
    const plan = planAvoipSwitches({
      products: products([["NHD-600-TRX", 4], ["NHD-600-TRXF", 1]]),
    });

    expect(plan?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4300-XSM4316PA-16X", quantity: 1 }),
      expect.objectContaining({ sku: "M4300-XSM4324CS-24X", quantity: 1 }),
    ]);
  });

  it("counts controller reservation separately from endpoint consumption", () => {
    const withoutController = planAvoipSwitches({ products: products([["NHD-600-TRX", 4]]) });
    const withController = planAvoipSwitches({
      products: products([["NHD-600-TRX", 4], ["NHD-CTL-PRO-V2", 1]]),
    });

    expect(withController?.controllerPorts).toBe(1);
    expect(withController?.totalPortsNeeded).toBe(5);
    expect(withController?.poeLoadWatts).toBeCloseTo(withoutController?.poeLoadWatts ?? 0, 5);
    expect(withController?.reservedWatts).toBeCloseTo(4 * 30 + 15.4);
    expect(withController?.assumptions.join(" ")).toContain("controller power");
  });

  it("recognises when the selected switches already cover the plan", () => {
    const covered = planAvoipSwitches({
      products: products([["NHD-500-E-RX", 4], ["M4250-GSM4212PX-10P", 1]]),
    });
    expect(covered?.hasSelectedSwitch).toBe(true);
    expect(covered?.selectedSwitchCoversPlan).toBe(true);
    expect(covered?.recommendations).toEqual([]);

    const tenGigCovered = planAvoipSwitches({
      products: products([["NHD-600-TRX", 4], ["M4300-XSM4316PA-16X", 1]]),
    });
    expect(tenGigCovered?.selectedTenGigSwitch).toBe(true);
    expect(tenGigCovered?.selectedSwitchCoversPlan).toBe(true);
    expect(tenGigCovered?.recommendations).toEqual([]);
  });

  it("recommends only the missing switches when the current switch is too small", () => {
    const plan = planAvoipSwitches({
      products: products([["NHD-500-TX-V2", 10], ["M4250-GSM4212PX-10P", 1]]),
    });

    expect(plan?.selectedSwitchCoversPlan).toBe(false);
    expect(plan?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4250-GSM4230PX-26P", quantity: 1 }),
    ]);
    expect(plan?.summary).toContain("Add 1 × M4250-GSM4230PX-26P");
  });

  it("uses Discovery source and display counts when a switch is selected without endpoints", () => {
    const plan = planAvoipSwitches({
      products: products([["M4300-XSM4316PA-16X", 1]]),
      sourceCount: 4,
      displayCount: 6,
    });

    expect(plan?.inputSource).toBe("discovery counts");
    expect(plan?.endpointCount).toBe(10);
    expect(plan?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4300-XSM4316PA-16X", quantity: 1 }),
      expect.objectContaining({ sku: "M4300-XSM4324CS-24X", quantity: 1 }),
    ]);
    expect(plan?.assumptions.join(" ")).toContain("NHD-600-TRX");
  });

  it("matches the plan to Discovery counts when they are larger than the selected endpoint rows", () => {
    const plan = planAvoipSwitches({
      products: products([["NHD-600-TRX", 1]]),
      sourceCount: 4,
      displayCount: 6,
    });

    expect(plan?.endpointCount).toBe(10);
    expect(plan?.poeLoadWatts).toBeCloseTo(240, 5);
    expect(plan?.recommendations).toEqual([
      expect.objectContaining({ sku: "M4300-XSM4316PA-16X", quantity: 2 }),
      expect.objectContaining({ sku: "M4300-XSM4324CS-24X", quantity: 1 }),
    ]);
    expect(plan?.assumptions.join(" ")).toContain("The project inputs ask for 10 endpoints");
  });

  it("returns null when there is no AV-over-IP endpoint or switch to size", () => {
    expect(planAvoipSwitches({ products: products([["EX-70-H2", 1]]) })).toBeNull();
  });
});

describe("multi-room switch capacity", () => {
  it("keeps the sports bar and 10G control room on separately sized networks", () => {
    const rooms = products([["NHD-500-E-RX", 12], ["NHD-500-E-RX", 12], ["NHD-600-TRX", 8], ["M4300-XSM4316PA-16X", 1]]);
    const plan = planAvoipSwitches({ products: rooms })!;
    const bar = planAvoipSwitches({ products: rooms.slice(0, 2) })!;
    expect(plan.endpointCount).toBe(32);
    expect(plan.totalPortsNeeded).toBe(bar.totalPortsNeeded + 8);
    expect(plan.poeLoadWatts).toBeCloseTo(bar.poeLoadWatts + 192);
    expect(plan.selectedSwitchCoversPlan).toBe(false);
    expect(plan.recommendations).toEqual(expect.arrayContaining([...bar.recommendations,
      expect.objectContaining({ sku: "M4300-XSM4316PA-16X", quantity: 1 }),
      expect.objectContaining({ sku: "M4300-XSM4324CS-24X", quantity: 1 }),
    ]));
    expect(planAvoipSwitches({ products: [...rooms, ...plan.recommendations] })?.selectedSwitchCoversPlan).toBe(true);
  });

  it("does not use spare encoders to cover missing display receivers", () => {
    const plan = planAvoipSwitches({
      products: products([["NHD-500-TX-V2", 10], ["NHD-500-E-RX", 2]]),
      sourceCount: 2, displayCount: 10,
    });
    expect(plan?.endpointCount).toBe(20);
  });

  it("counts quad encoders by stream capacity and excludes passive rack hardware", () => {
    const plan = planAvoipSwitches({
      products: products([["NHD-124-TX", 2], ["NHD-120-RX", 12], ["NHD-140-RACK-1U", 2]]),
      sourceCount: 8, displayCount: 12,
    });
    expect(plan?.endpointCount).toBe(14);
    expect(plan?.missingEndpointCount).toBe(0);
  });

  it("sizes a shared controller once across three rooms at the 199 W boundary", () => {
    for (let n = 1; n <= 32; n++) {
      const plan = planAvoipSwitches({ products: products([
        ["NHD-600-TRX", 3], ["NHD-600-TRX", 4], ["NHD-600-TRX", n], ["NHD-CTL-PRO-V2", 1],
      ]) })!;
      expect(plan.totalPortsNeeded).toBe(n + 8);
      expect(plan.poeLoadWatts).toBe(24 * (n + 7));
      expect(plan.reservedWatts).toBeCloseTo(30 * (n + 7) + 15.4);
      expect(plan.recommendations.find(row => row.sku === "M4300-XSM4316PA-16X")?.quantity).toBe(Math.ceil((n + 7) / 6));
    }
  });
});

describe("generated building network architecture", () => {
  function site() {
    const t = createBlankProjectTopology();
    t.locations = [
      { id: "a", name: "Core A", type: "central-rack" },
      { id: "b", name: "Core B", type: "central-rack" },
      { id: "bar", name: "Bar rack", type: "room-rack", roomId: "bar" },
      { id: "wall", name: "TVs", type: "display-wall", roomId: "bar" },
      { id: "suite", name: "Suite", type: "room-rack", roomId: "suite" },
    ];
    return t;
  }
  function device(id: string, sku: string, locationId: string, quantity = 1): ProjectDevice {
    return { id, sku, name: id, locationId, quantity, category: "AV", thirdParty: false, status: "confirmed" };
  }
  it("uses verified switch reservations and controller supply in both the rack and product plans", () => {
    const t = site();
    const sku = "NHD-600-TRX";
    const controller = "NHD-CTL-PRO-V2";
    t.devices = [device("sources", sku, "bar", 8), device("controller", controller, "bar")];
    const rows = products([[sku, 8], [controller, 1], ["M4300-XSM4316PA-16X", 1]]);
    const plan = () => planAvoipSwitches({ products: rows, topology: normaliseProjectTopology(t) })!;
    const rackWatts = () => generateNetworkArchitecture(t)!.access.reduce((n, sw) => n + sw.watts, 0);
    expect(plan()).toMatchObject({ poeLoadWatts: 192, reservedWatts: 255.4, selectedSwitchCoversPlan: false });
    expect(rackWatts()).toBeCloseTo(255.4);
    t.devices[1].networkPower = { sku: controller, source: "local" };
    expect(plan().reservedWatts).toBe(240);
    expect(rackWatts()).toBe(240);
    t.devices[0].networkPower = { sku, source: "poe", allocatedWatts: 24.8 };
    expect(plan()).toMatchObject({ reservedWatts: 198.4, selectedSwitchCoversPlan: true });
    expect(rackWatts()).toBeCloseTo(198.4);
    t.devices[1].networkPower = { sku: controller, source: "poe" };
    expect(plan().selectedSwitchCoversPlan).toBe(false);
    for (const watts of [23, 31]) {
      t.devices[0].networkPower.allocatedWatts = watts;
      expect(plan().powerIssues.join(" ")).toContain("port limit");
      expect(plan().selectedSwitchCoversPlan).toBe(false);
      expect(rackWatts()).toBeCloseTo(255.4);
    }
    t.devices[0].sku = "NHD-500-E-RX";
    expect(normaliseProjectTopology(t).devices[0].networkPower).toBeUndefined();
  });

  it("serves physical units from the right room and reserves a full link to each core", () => {
    const t = site();
    t.devices = [
      device("source", "NHD-500-TX-V2", "a"),
      { ...device("tv", "NHD-500-E-RX", "wall", 24), unitLocationIds: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 13, "suite"])) },
    ];
    t.connections = Array.from({ length: 24 }, (_, i) => ({
      id: "feed-" + i, fromDeviceId: "source", toDeviceId: "tv", toUnit: i + 1, transport: "ip-av-vlan",
      services: ["video"], lengthMode: "unknown", status: "confirmed", bandwidth: { multicastGroup: "sports" },
    }));
    const plan = generateNetworkArchitecture(normaliseProjectTopology(t), products([
      ["NHD-500-E-RX", 24], ["M4300-XSM4324CS-24X", 1],
    ]))!;
    expect(plan.access).toHaveLength(3);
    for (const id of ["bar", "suite"]) {
      expect(plan.access.find(sw => sw.rack.id === id)).toMatchObject({ watts: 184.8, ports: 12, mbps: 850, uplinks: 1 });
    }
    expect(plan.cores.map(core => core.sfp)).toEqual([4, 4]);
    expect(plan.fibreLinks).toBe(6);
    expect(plan.equipment.find(row => row.sku === "M4300-XSM4324CS-24X")).toMatchObject({ quantity: 2, additional: 1 });
  });

  it("packs indivisible 4K streams and reserves access ports for copper uplinks", () => {
    const t = site();
    t.devices = [device("enc", "NHD-600-TRX", "bar", 3), device("dec", "NHD-600-TRX", "suite", 3)];
    t.connections = [1, 2, 3].map(unit => ({
      id: String(unit), fromDeviceId: "enc", fromUnit: unit, toDeviceId: "dec", toUnit: unit,
      videoTiming: "4k30", transport: "ip-av-vlan", services: ["video"], lengthMode: "confirmed", status: "confirmed",
    }));
    const plan = generateNetworkArchitecture(t)!;
    expect(plan.access.map(sw => sw.uplinks)).toEqual([3, 3]);
    expect(plan.cores.every(core => !core.model && core.sfp === 7)).toBe(true);
    expect(plan.converters).toBe(12);
    expect(plan.fibreLinks).toBe(13);
    for (const leg of t.connections) leg.operatingModeIds = [leg.id];
    t.operatingModes = t.connections.map(leg => ({ id: leg.id, name: leg.id, partitionState: "not-applicable" }));
    expect(generateNetworkArchitecture(t)!.access.map(sw => sw.uplinks)).toEqual([1, 1]);
  });

  it("retains all endpoints while respecting every local PoE, socket and optic limit", () => {
    for (const qty of [1, 4, 8, 9, 16, 32, 96]) {
      const t = site();
      t.devices = [device("copper", "NHD-600-TRX", "bar", qty), device("fibre", "NHD-600-TRXF", "suite", qty),
        device("controller", "NHD-CTL-PRO-V2", "bar")];
      const plan = generateNetworkArchitecture(t)!;
      expect(plan.access.flatMap(sw => sw.units)).toHaveLength(2 * qty + 1);
      for (const sw of plan.access) {
        expect(sw.watts).toBeLessThanOrEqual(sw.model.poeBudgetWatts);
        expect(sw.poePorts).toBeLessThanOrEqual(sw.model.poePorts);
        expect(sw.fibrePorts).toBeLessThanOrEqual(sw.model.sfpPlusPorts);
        expect(sw.ports + sw.uplinks * 2).toBeLessThanOrEqual(sw.model.dataPorts);
      }
    }
  });

  it("does not count installed switches in another rack as available or ignore access contention", () => {
    const t = site();
    t.devices = [device("encoder", "NHD-500-TX-V2", "bar"), device("rx", "NHD-500-E-RX", "suite", 2),
      device("installed", "M4250-GSM4212PX-10P", "b", 2)];
    t.connections = [1, 2].map(unit => ({
      id: String(unit), fromDeviceId: "encoder", toDeviceId: "rx", toUnit: unit,
      transport: "ip-av-vlan", services: ["video"], lengthMode: "confirmed", status: "confirmed",
      bandwidth: { multicastGroup: "channel" + unit },
    }));
    const plan = generateNetworkArchitecture(t, products([["M4250-GSM4212PX-10P", 2]]))!;
    expect(plan.checks.join(" ")).toContain("1700 Mbps through a 1000 Mbps access link");
    expect(plan.checks.join(" ")).toContain("relocation");
    expect(plan.equipment.find(row => row.sku === "M4250-GSM4212PX-10P")?.additional).toBe(2);
    t.devices[2].unitLocationIds = { 1: "bar", 2: "suite" };
    expect(generateNetworkArchitecture(t)!.equipment.find(row => row.sku === "M4250-GSM4212PX-10P")?.additional).toBe(0);
  });

  it("preserves unplaced inventory and discloses unresolved locations", () => {
    const t = site();
    t.devices = [device("placed", "NHD-500-E-RX", "wall", 2)];
    const plan = generateNetworkArchitecture(t, products([["NHD-500-E-RX", 5]]))!;
    expect(plan.access.flatMap(sw => sw.units)).toHaveLength(5);
    expect(plan.access.find(sw => !sw.rack.id)?.units).toHaveLength(3);
    expect(plan.checks.join(" ")).toContain("unplaced");
    expect(generateNetworkArchitecture(site())).toBeNull();
  });
});
