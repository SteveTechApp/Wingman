import { describe, expect, it, vi } from "vitest";
import { generateProjectTopologyFromDiscovery } from "./projectTopology";
import { CAMERA_BRIDGE, cameraCountKey } from "./discoveryCameraBridges";
import * as lifecycle from "./wyrestormSkuBusinessStatus";

const usb = "usb-ptz-camera", hdmi = "hdmi-ptz-camera", fixed = "fixed-usb-camera", ndi = "ndi-network-camera";
function design(types: string[], count: number, path: string = CAMERA_BRIDGE.wired, fields: Record<string, string> = {}) {
  return generateProjectTopologyFromDiscovery({ answers: {
    "uc-purpose": ["video-conferencing"], "uc-camera": types,
    "uc-camera-count": count === 1 ? "one-camera" : count === 2 ? "two-cameras"
      : count > 4 ? "five-plus-cameras" : "three-four-cameras",
    "camera-count-exact": String(count), "uc-multi-camera-path": count > 1 ? path : "", ...fields,
  } });
}

describe("Discovery camera selection and input allocation", () => {
  it.each([[usb, "CAM-420-PTZ"], [hdmi, "CAM-420-PTZ"], [fixed, "FOCUS-200-PRO"], [ndi, "CAM-210-NDI-PTZ"]])(
    "offers a provisional WyreStorm camera for a single %s", (type, sku) => {
      const { devices } = design([type], 1);
      expect(devices.find(d => d.category === "camera")).toMatchObject({ sku, status: "assumed", thirdParty: false });
      expect(devices.some(d => d.category === "camera-bridge")).toBe(false);
    });

  it("prefers the HD PTZ in a large HD room", () => {
    const { devices } = design([hdmi], 1, "", { scale: "single-large-room", "signal-standard": "1080p-standard-hdmi" });
    expect(devices.find(d => d.category === "camera")?.sku).toBe("CAM-210-PTZ");
  });

  it("holds an unallocated mix, a range and missing interfaces open", () => {
    for (const topology of [
      design([], 8, CAMERA_BRIDGE.networkHd), design(["unknown-camera"], 2),
      design([ndi], 4, CAMERA_BRIDGE.ndiUc, { "camera-count-exact": "" }),
      design([usb, hdmi], 4), design([usb, hdmi], 4, CAMERA_BRIDGE.wired, { [cameraCountKey(usb)]: "2" }),
    ]) {
      expect(topology.devices.find(d => d.category === "camera-bridge")?.status).toBe("unknown");
      expect(topology.devices.some(d => d.category === "camera" && d.sku)).toBe(false);
    }
  });

  it("rejects a three USB, one HDMI allocation even at four total inputs", () => {
    const { devices } = design([usb, hdmi], 4, CAMERA_BRIDGE.wired, { [cameraCountKey(usb)]: "3", [cameraCountKey(hdmi)]: "1" });
    expect(devices.find(d => d.category === "camera-bridge")?.sku).toBeUndefined();
  });

  it("allocates each physical port once across fixed, PTZ, HDMI and network cameras", () => {
    const { devices, connections } = design([fixed, usb, hdmi, ndi], 8, CAMERA_BRIDGE.ndiUc, {
      [cameraCountKey(fixed)]: "1", [cameraCountKey(usb)]: "1", [cameraCountKey(hdmi)]: "2", [cameraCountKey(ndi)]: "4",
    });
    const bridge = devices.find(d => d.category === "camera-bridge");
    expect(bridge?.sku).toBe("CAM-0402-NDI-BRG");
    const ports = connections.filter(c => c.toDeviceId === bridge?.id).map(c => c.toPort);
    expect(ports).toHaveLength(8);
    expect(new Set(ports)).toEqual(new Set(bridge?.ports?.filter(p => p.direction === "input").map(p => p.id)));
  });

  it("keeps excluded network paths and blocked product models out of the plan", () => {
    const offline = design([ndi], 2, CAMERA_BRIDGE.networkHd, { "network-path": "no-network-distribution" });
    expect(offline.devices.some(d => d.sku?.includes("NDI"))).toBe(false);
    const check = vi.spyOn(lifecycle, "isWyreStormSkuCompareLeadAllowed").mockReturnValue(false);
    try {
      const { devices } = design([usb], 2);
      expect(devices.some(d => d.sku?.startsWith("CAM-"))).toBe(false);
    } finally {
      check.mockRestore();
    }
  });
});
