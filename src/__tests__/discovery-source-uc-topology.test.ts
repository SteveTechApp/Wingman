import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateProjectTopologyFromDiscovery } from "../wingman2/lib/projectTopology";

const ucQuestionId = "uc-purpose";
const conferencingValue = "video-conferencing";
const recordingValue = "recording-streaming";
const noUnifiedCommsValue = "no-uc";

function deviceIds(topology: ReturnType<typeof generateProjectTopologyFromDiscovery>): string[] {
  return topology.devices.map((device) => device.id);
}

describe("Discovery source and Unified Communications topology", () => {
  it("treats network video as a network source without inventing a camera or wireless receiver", () => {
    const topology = generateProjectTopologyFromDiscovery({
      application: "meeting-room",
      answers: {
        "source-connection": "network-video-sources",
        sources: "two-four-sources",
        displays: "one-display",
      },
    });

    const ids = deviceIds(topology);

    expect(ids).toContain("device-network-video-source");
    expect(ids).toContain("device-local-source-tbc");
    expect(ids).not.toContain("device-camera");
    expect(ids).not.toContain("device-wireless-receiver");
  });

  it("creates a microphone path without a camera for microphones-only", () => {
    const topology = generateProjectTopologyFromDiscovery({
      application: "meeting-room",
      answers: {
        "source-connection": "fixed-hdmi-sources",
        [ucQuestionId]: ["microphones-only"],
        displays: "one-display",
      },
    });

    const ids = deviceIds(topology);

    expect(ids).toContain("device-room-microphone");
    expect(ids).not.toContain("device-camera");
    expect(ids).not.toContain("device-recording-capture");
  });

  it("does not infer a camera or bridge from presentation-only stream notes and stale camera details", () => {
    const topology = generateProjectTopologyFromDiscovery({
      answers: {
        "uc-purpose": ["live-stream-out"],
        "stream-feed": "stream-presentation",
        "uc-camera": ["usb-ptz-camera"],
        "camera-count-exact": "2",
      },
      notes: { opportunity: "Show the presentation on the live stream. No camera feed." },
    });
    expect(deviceIds(topology)).toContain("device-live-stream-encoder");
    expect(deviceIds(topology)).not.toContain("device-camera");
    expect(deviceIds(topology)).not.toContain("device-camera-routing-bridge");
  });

  it("prefers a selected HDMI camera interface over an older NDI note", () => {
    const topology = generateProjectTopologyFromDiscovery({
      answers: {
        "uc-purpose": ["video-conferencing"],
        "uc-camera": ["hdmi-ptz-camera"],
        "network-path": "no-network-distribution",
      },
      notes: { "uc-camera": "NDI was considered before the HDMI interface was confirmed." },
    });
    expect(topology.devices.find(device => device.id === "device-camera")?.name).toBe("Room camera");
    expect(topology.connections.some(route => route.fromDeviceId === "device-camera" &&
      route.services.includes("av-over-ip"))).toBe(false);
  });

  it("keeps a camera for conferencing alongside a presentation-only live stream", () => {
    const topology = generateProjectTopologyFromDiscovery({
      answers: {
        "uc-purpose": ["live-stream-out", "video-conferencing"],
        "stream-feed": "stream-presentation",
        "uc-camera": ["fixed-usb-camera"],
      },
    });
    expect(deviceIds(topology)).toContain("device-camera");
    expect(deviceIds(topology)).toContain("device-live-stream-encoder");
  });

  it("allows conferencing and recording to coexist", () => {
    const topology = generateProjectTopologyFromDiscovery({
      application: "meeting-room",
      answers: {
        "source-connection": "laptops-wireless-inputs",
        [ucQuestionId]: [conferencingValue, recordingValue],
        usb: ["byod-byom", "room-host-usb2"],
        displays: "one-display",
      },
    });

    const ids = deviceIds(topology);

    expect(ids).toContain("device-camera");
    expect(ids).toContain("device-room-microphone");
    expect(ids).toContain("device-recording-capture");
  });

  it("lets the no-requirements value override conflicting UC selections", () => {
    const topology = generateProjectTopologyFromDiscovery({
      application: "meeting-room",
      answers: {
        "source-connection": "fixed-hdmi-sources",
        [ucQuestionId]: [conferencingValue, noUnifiedCommsValue],
        "uc-camera": ["fixed-usb-camera"],
        "camera-count-exact": "2",
        displays: "one-display",
      },
    });

    const ids = deviceIds(topology);

    expect(ids).not.toContain("device-camera");
    expect(ids).not.toContain("device-room-microphone");
    expect(ids).not.toContain("device-recording-capture");
    expect(ids).not.toContain("device-camera-routing-bridge");
  });

  it("preserves legacy all-source-types projects", () => {
    const topology = generateProjectTopologyFromDiscovery({
      application: "meeting-room",
      answers: {
        "source-connection": "all-source-types",
        displays: "one-display",
      },
    });

    const ids = deviceIds(topology);

    expect(ids).toContain("device-wireless-receiver");
    expect(ids).toContain("device-camera");
  });

  it("keeps the UI question mutually exclusive and removes the combined option", () => {
    const discoveryPath = path.resolve(
      process.cwd(),
      "src/wingman2/pages/discovery/discoveryQuestionCatalog.ts",
    );
    const source = fs.readFileSync(discoveryPath, "utf8");
    const start = source.indexOf(
      'question: "What camera, microphone or capture workflows are required?"',
    );
    const end = source.indexOf("\n  {", start + 10);
    const questionBlock = source.slice(
      start,
      end > start ? end : source.length,
    );

    expect(start).toBeGreaterThanOrEqual(0);
    expect(questionBlock).toContain("no-uc");
    expect(questionBlock).toContain("unknown-uc");
    expect(questionBlock).not.toContain("Conferencing and recording");
  });

  it("qualifies both signal directions when conferencing may integrate with a Teams Room", () => {
    const discoveryPath = path.resolve(
      process.cwd(),
      "src/wingman2/pages/discovery/discoveryQuestionCatalog.ts",
    );
    const source = fs.readFileSync(discoveryPath, "utf8");
    const start = source.indexOf('id: "mtr-av-integration"');
    const end = source.indexOf("\n  {", start + 10);
    const questionBlock = source.slice(start, end > start ? end : source.length);

    expect(start).toBeGreaterThanOrEqual(0);
    expect(questionBlock).toContain("mtr-bidirectional-av");
    expect(questionBlock).toContain("av-feed-to-mtr-only");
    expect(questionBlock).toContain("mtr-feed-to-av-only");
    expect(questionBlock).toContain("AV-system feed into the MTR");
    expect(questionBlock).toContain("MTR output back into the AV system");
  });

  it("builds the governed NDI multi-camera bridge and main display decoder path", () => {
    const topology = generateProjectTopologyFromDiscovery({
      application: "meeting-room",
      answers: {
        [ucQuestionId]: [conferencingValue],
        "uc-camera-count": "three-four-cameras", "camera-count-exact": "4",
        "uc-camera": ["ndi-network-camera"],
        "uc-multi-camera-path": "multi-camera-ndi",
        displays: "one-display",
      },
    });

    expect(topology.devices).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "device-camera", name: "CAM-210-NDI-PTZ camera", quantity: 4 }),
      expect.objectContaining({ id: "device-camera-routing-bridge", name: "NHD-128-NDI-TRX NDI / NetworkHD bridge" }),
      expect.objectContaining({ id: "device-ndi-main-display-decoder", name: "NHD-150-RX main display decoder" }),
    ]));
  });

  it("builds the governed non-NDI multi-camera bridge path", () => {
    const topology = generateProjectTopologyFromDiscovery({
      application: "meeting-room",
      answers: {
        [ucQuestionId]: [conferencingValue],
        "uc-camera-count": "two-cameras",
        "uc-camera": ["usb-ptz-camera"],
        "uc-multi-camera-path": "multi-camera-non-ndi",
        displays: "one-display",
      },
    });

    expect(topology.devices).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "device-camera", name: "CAM-420-PTZ camera", quantity: 2 }),
      expect.objectContaining({ id: "device-camera-routing-bridge", name: "CAM-0402-BRG multi-camera bridge" }),
    ]));
  });

  it("feeds a single composed USB camera into Teams from the mixed-input bridge", () => {
    const topology = generateProjectTopologyFromDiscovery({
      application: "meeting-room",
      answers: {
        [ucQuestionId]: [conferencingValue], "uc-platform": ["microsoft-teams-room"],
        "uc-camera-count": "two-cameras", "uc-camera": ["ndi-network-camera", "hdmi-ptz-camera"],
        "uc-multi-camera-path": "multi-camera-ndi-uc", "uc-camera-routing": ["camera-to-conferencing"],
        "uc-camera-bridge-views": ["bridge-single-view", "bridge-multiview", "bridge-teams-app"],
      },
    });
    expect(topology.devices.find(({ id }) => id === "device-camera-routing-bridge")).toEqual(expect.objectContaining({
      sku: "CAM-0402-NDI-BRG", notes: expect.stringContaining("local control service"),
    }));
    expect(topology.devices.filter(d => d.category === "camera").map(d => d.sku)).toEqual(["CAM-210-NDI-PTZ", "CAM-420-PTZ"]);
    expect(topology.connections.filter(route => route.toDeviceId === "device-camera-routing-bridge").map(route => route.toPort))
      .toEqual(["camera-ndi-in-1", "camera-hdmi-in-1"]);
    expect(topology.devices.some(({ sku }) => sku === "NHD-128-NDI-TRX" || sku === "NHD-150-RX")).toBe(false);
    expect(topology.connections).toContainEqual(expect.objectContaining({
      fromDeviceId: "device-camera-routing-bridge", fromPort: "camera-usb-host", transport: "usb-data", services: ["usb-3"],
    }));
  });

  it("keeps an over-capacity NDI bridge open", () => {
    const topology = generateProjectTopologyFromDiscovery({ application: "meeting-room", answers: {
      [ucQuestionId]: [conferencingValue], "uc-camera": ["ndi-network-camera"], "uc-camera-count": "five-plus-cameras",
      "camera-count-exact": "9", "uc-multi-camera-path": "multi-camera-ndi",
    } });
    expect(topology.devices.find(({ id }) => id === "device-camera-routing-bridge")).toMatchObject({ status: "unknown" });
    expect(topology.devices.some(({ sku }) => sku === "NHD-128-NDI-TRX")).toBe(false);
  });
});
