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

  it("counts the controller as a port without adding it to the PoE budget", () => {
    const withoutController = planAvoipSwitches({ products: products([["NHD-600-TRX", 4]]) });
    const withController = planAvoipSwitches({
      products: products([["NHD-600-TRX", 4], ["NHD-CTL-PRO-V2", 1]]),
    });

    expect(withController?.controllerPorts).toBe(1);
    expect(withController?.totalPortsNeeded).toBe(5);
    expect(withController?.poeLoadWatts).toBeCloseTo(withoutController?.poeLoadWatts ?? 0, 5);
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
