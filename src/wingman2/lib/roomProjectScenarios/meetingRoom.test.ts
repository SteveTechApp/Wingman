import { describe, expect, it } from "vitest";
import { decodeStoredProject } from "../../features/projects/persistence/projectCodecs";
import {
  normaliseProjectTopology,
  type ProjectDevice,
  type ProjectDevicePort,
  type ProjectTopology,
} from "../projectTopology";
import {
  projectTopologyEvidenceLines,
  projectTopologyMissingInformation,
  projectTopologySignalRequirementLines,
  projectTopologyToMermaid,
} from "../projectTopologyReview";

const savedAt = "2026-11-17T09:00:00.000Z";

function port(id: string, direction: "input" | "output", connector: string, services: ProjectDevicePort["services"], status: "confirmed" | "assumed" = "confirmed") {
  return { id, direction, name: connector, connector, services, status };
}

/**
 * A medium meeting room with two displays, user/room-compute presentation,
 * camera and microphone return to a UC call, a DSP-fed speaker pair, and
 * touch-panel control. No manufacturer or SKU is inferred for placeholders.
 */
function buildMeetingRoomTopology(): ProjectTopology {
  const devices: ProjectDevice[] = [
    {
      id: "byod-laptop", name: "BYOD laptop", category: "user device", signalRole: "source",
      locationId: "table", ownership: "third-party", quantity: 1, thirdParty: true, status: "confirmed",
      notes: "Host device supplied by meeting participants.",
      ports: [port("byod-usbc-out", "output", "USB-C", ["video", "embedded-audio", "usb-3"], "assumed")],
    },
    {
      id: "room-pc", name: "Room PC", category: "computer", signalRole: "source",
      locationId: "room-rack", ownership: "third-party", quantity: 1, thirdParty: true, status: "confirmed",
      ports: [port("room-pc-hdmi-out", "output", "HDMI", ["video", "embedded-audio"])],
    },
    {
      id: "av-switcher", name: "Room AV switcher", category: "video processor", signalRole: "processor",
      locationId: "room-rack", ownership: "unassigned", quantity: 1, thirdParty: false, status: "assumed",
      notes: "Role and I/O count are placeholders pending product selection.",
      ports: [
        port("switcher-in-1", "input", "USB-C input", ["video", "embedded-audio"]),
        port("switcher-in-2", "input", "HDMI input", ["video", "embedded-audio"]),
        port("switcher-out-1", "output", "Display output 1", ["video", "embedded-audio"]),
        port("switcher-out-2", "output", "Display output 2", ["video", "embedded-audio"]),
        port("switcher-rs232-in", "input", "RS-232 control", ["rs232"]),
      ],
    },
    {
      id: "display", name: "Room display", category: "display", signalRole: "destination",
      locationId: "display-wall", ownership: "third-party", quantity: 2, thirdParty: true, status: "assumed",
      notes: "Two displays are required; make, resolution and HDCP behavior need confirmation.",
      ports: [port("display-hdmi-in", "input", "HDMI", ["video", "embedded-audio"], "assumed")],
    },
    {
      id: "ceiling-camera", name: "USB PTZ camera", category: "camera", signalRole: "source",
      locationId: "ceiling", ownership: "third-party", quantity: 1, thirdParty: true, status: "assumed",
      notes: "USB camera placeholder; confirm the selected camera's USB mode and host compatibility.",
      ports: [port("camera-usb-out", "output", "USB 3.x", ["usb-3"], "assumed")],
    },
    {
      id: "usb-extender", name: "Camera USB extension", category: "USB processor", signalRole: "processor",
      locationId: "room-rack", ownership: "unassigned", quantity: 1, thirdParty: false, status: "assumed",
      notes: "Extension method is a placeholder pending exact camera, host and route confirmation.",
      ports: [
        port("usb-extender-in", "input", "USB device input", ["usb-3"], "assumed"),
        port("usb-extender-out", "output", "USB host output", ["usb-3"], "assumed"),
      ],
    },
    {
      id: "uc-appliance", name: "Room UC appliance", category: "conferencing endpoint", signalRole: "destination",
      locationId: "room-rack", ownership: "third-party", quantity: 1, thirdParty: true, status: "assumed",
      notes: "Confirm whether calls are hosted by this appliance or a user laptop.",
      ports: [
        port("uc-camera-usb-in", "input", "USB camera input", ["usb-3"], "assumed"),
        port("uc-audio-in", "input", "Analogue audio input", ["analogue-audio"], "assumed"),
      ],
    },
    {
      id: "table-mic", name: "Table microphone", category: "microphone", signalRole: "source",
      locationId: "table", ownership: "third-party", quantity: 1, thirdParty: true, status: "assumed",
      notes: "Microphone type, count and pickup pattern require user confirmation.",
      ports: [port("mic-audio-out", "output", "Balanced analogue audio", ["analogue-audio"], "assumed")],
    },
    {
      id: "audio-dsp", name: "Room audio DSP", category: "audio processor", signalRole: "processor",
      locationId: "room-rack", ownership: "unassigned", quantity: 1, thirdParty: false, status: "assumed",
      notes: "Confirm AEC, loudspeaker processing and the required call/program audio mix.",
      ports: [
        port("dsp-audio-in", "input", "Analogue audio input", ["analogue-audio"], "assumed"),
        port("dsp-speaker-out", "output", "Loudspeaker output", ["analogue-audio"], "assumed"),
        port("dsp-uc-out", "output", "UC send output", ["analogue-audio"], "assumed"),
      ],
    },
    {
      id: "speaker", name: "Room loudspeaker", category: "loudspeaker", signalRole: "destination",
      locationId: "ceiling", ownership: "third-party", quantity: 2, thirdParty: true, status: "assumed",
      notes: "Two loudspeaker positions shown; acoustic coverage and amplification remain to be designed.",
      ports: [port("speaker-audio-in", "input", "Analogue audio input", ["analogue-audio"], "assumed")],
    },
    {
      id: "touch-panel", name: "Room touch panel", category: "control interface", signalRole: "source",
      locationId: "table", ownership: "third-party", quantity: 1, thirdParty: true, status: "assumed",
      ports: [port("touch-ethernet-out", "output", "Ethernet", ["ethernet"], "assumed")],
    },
    {
      id: "control-processor", name: "Room control system", category: "control processor", signalRole: "destination",
      locationId: "room-rack", ownership: "unassigned", quantity: 1, thirdParty: false, status: "assumed",
      notes: "Control platform, programming and endpoint interfaces are unselected.",
      ports: [
        port("control-ethernet-in", "input", "Ethernet", ["ethernet"], "assumed"),
        port("control-rs232-out", "output", "RS-232", ["rs232"], "assumed"),
      ],
    },
  ];

  return normaliseProjectTopology({
    schemaVersion: 1,
    mode: "advanced",
    locations: [
      { id: "table", name: "Meeting table", type: "table" },
      { id: "ceiling", name: "Ceiling", type: "ceiling" },
      { id: "room-rack", name: "Room rack", type: "room-rack" },
      { id: "display-wall", name: "Display wall", type: "display-wall" },
    ],
    devices,
    connections: [
      { id: "byod-to-switcher", fromDeviceId: "byod-laptop", fromPort: "byod-usbc-out", toDeviceId: "av-switcher", toPort: "switcher-in-1", services: ["video", "embedded-audio"], transport: "usb-c", lengthMode: "estimated", lengthMetres: 5, estimateReason: "Estimated table-to-rack route; measure on site.", status: "assumed" },
      { id: "room-pc-to-switcher", fromDeviceId: "room-pc", fromPort: "room-pc-hdmi-out", toDeviceId: "av-switcher", toPort: "switcher-in-2", services: ["video", "embedded-audio"], transport: "hdmi", lengthMode: "unknown", status: "unknown" },
      { id: "switcher-to-display-1", fromDeviceId: "av-switcher", fromPort: "switcher-out-1", toDeviceId: "display", toUnit: 1, toPort: "display-hdmi-in", services: ["video", "embedded-audio"], transport: "hdbaset-3", lengthMode: "estimated", lengthMetres: 18, estimateReason: "Planning route only; survey route length and containment.", status: "assumed" },
      { id: "switcher-to-display-2", fromDeviceId: "av-switcher", fromPort: "switcher-out-2", toDeviceId: "display", toUnit: 2, toPort: "display-hdmi-in", services: ["video", "embedded-audio"], transport: "hdbaset-3", lengthMode: "estimated", lengthMetres: 22, estimateReason: "Planning route only; survey route length and containment.", status: "assumed" },
      { id: "camera-to-usb-extender", fromDeviceId: "ceiling-camera", fromPort: "camera-usb-out", toDeviceId: "usb-extender", toPort: "usb-extender-in", services: ["usb-3"], transport: "usb-data", lengthMode: "estimated", lengthMetres: 2, estimateReason: "Short local patch estimate only.", status: "assumed" },
      { id: "usb-extender-to-uc", fromDeviceId: "usb-extender", fromPort: "usb-extender-out", toDeviceId: "uc-appliance", toPort: "uc-camera-usb-in", services: ["usb-3"], transport: "usb-extender", lengthMode: "unknown", status: "unknown", notes: "Extension capability and host compatibility require confirmation." },
      { id: "mic-to-dsp", fromDeviceId: "table-mic", fromPort: "mic-audio-out", toDeviceId: "audio-dsp", toPort: "dsp-audio-in", services: ["analogue-audio"], transport: "analogue-audio", lengthMode: "unknown", status: "assumed" },
      { id: "dsp-to-speaker-1", fromDeviceId: "audio-dsp", fromPort: "dsp-speaker-out", toDeviceId: "speaker", toUnit: 1, toPort: "speaker-audio-in", services: ["analogue-audio"], transport: "analogue-audio", lengthMode: "unknown", status: "assumed" },
      { id: "dsp-to-speaker-2", fromDeviceId: "audio-dsp", fromPort: "dsp-speaker-out", toDeviceId: "speaker", toUnit: 2, toPort: "speaker-audio-in", services: ["analogue-audio"], transport: "analogue-audio", lengthMode: "unknown", status: "assumed" },
      { id: "dsp-to-uc", fromDeviceId: "audio-dsp", fromPort: "dsp-uc-out", toDeviceId: "uc-appliance", toPort: "uc-audio-in", services: ["analogue-audio"], transport: "analogue-audio", lengthMode: "unknown", status: "assumed" },
      { id: "touch-to-control", fromDeviceId: "touch-panel", fromPort: "touch-ethernet-out", toDeviceId: "control-processor", toPort: "control-ethernet-in", services: ["ethernet"], transport: "shared-ip-network", lengthMode: "unknown", status: "assumed", notes: "Customer IT approval, VLAN and addressing are open checks." },
      { id: "control-to-switcher", fromDeviceId: "control-processor", fromPort: "control-rs232-out", toDeviceId: "av-switcher", toPort: "switcher-rs232-in", services: ["rs232"], transport: "rs232", lengthMode: "unknown", status: "assumed" },
    ],
    signalRequirements: [
      ...([1, 2] as const).flatMap((toUnit) => ["video", "embedded-audio"].map((service) => ({ id: `byod-to-display-${toUnit}-${service}`, fromDeviceId: "byod-laptop", fromUnit: 1, toDeviceId: "display", toUnit, services: [service as "video" | "embedded-audio"] }))),
      ...([1, 2] as const).flatMap((toUnit) => ["video", "embedded-audio"].map((service) => ({ id: `room-pc-to-display-${toUnit}-${service}`, fromDeviceId: "room-pc", fromUnit: 1, toDeviceId: "display", toUnit, services: [service as "video" | "embedded-audio"] }))),
      { id: "camera-to-uc-usb", fromDeviceId: "ceiling-camera", fromUnit: 1, toDeviceId: "uc-appliance", toUnit: 1, services: ["usb-3"] },
      { id: "mic-to-uc-audio", fromDeviceId: "table-mic", fromUnit: 1, toDeviceId: "uc-appliance", toUnit: 1, services: ["analogue-audio"] },
      ...([1, 2] as const).map((toUnit) => ({ id: `mic-to-speaker-${toUnit}`, fromDeviceId: "table-mic", fromUnit: 1, toDeviceId: "speaker", toUnit, services: ["analogue-audio"] })),
      { id: "touch-to-control-ethernet", fromDeviceId: "touch-panel", fromUnit: 1, toDeviceId: "control-processor", toUnit: 1, services: ["ethernet"] },
    ],
    generatedFromDiscovery: false,
    createdAt: savedAt,
    updatedAt: savedAt,
  });
}

const BASE_PROJECT = {
  id: "meeting-room-project",
  name: "Medium Meeting Room — BYOD and UC",
  owner: "Test customer",
  stage: "Discovery",
  status: "ready",
  updated: "Test",
  resumeTo: "/wingman/discovery",
  createdAt: savedAt,
  updatedAt: savedAt,
};

describe("meeting-room project scenario", () => {
  it("keeps explicitly mapped AV, USB, audio and control services connected by physical unit", () => {
    const topology = buildMeetingRoomTopology();
    const missing = projectTopologyMissingInformation(topology);

    expect(missing.some((item) => /No recorded route carries/.test(item))).toBe(false);
    expect(missing.some((item) => /outside the recorded equipment quantity/.test(item))).toBe(false);
    expect(projectTopologySignalRequirementLines(topology)).toContain("BYOD laptop → Room display · unit 2 | video");
    expect(projectTopologySignalRequirementLines(topology)).toContain("Table microphone → Room loudspeaker · unit 2 | analogue-audio");
    expect(projectTopologyEvidenceLines(topology).some((line) => /unit 2/.test(line) && /Room display/.test(line))).toBe(true);
    expect(projectTopologyToMermaid(topology)).toContain("unit 2 HDMI; video + embedded-audio");
  });

  it("keeps site, product and technical checks open rather than treating routes as proof of compatibility", () => {
    const topology = buildMeetingRoomTopology();
    const missing = projectTopologyMissingInformation(topology);

    expect(missing).toContain("Validate assumed interface details against product documentation or the installed equipment.");
    expect(missing).toContain("Validate estimated cable lengths against the installed route before final quoting.");
    expect(missing).toContain("Confirm network ownership, switch suitability, multicast/IGMP, bandwidth and VLAN policy with IT.");
    expect(missing).toContain("Confirm cable-route lengths currently marked unknown.");
  });

  it("flags a missing USB camera extension segment and preserves the incomplete project on reload", () => {
    const topology = buildMeetingRoomTopology();
    const incomplete = {
      ...topology,
      connections: topology.connections.filter((connection) => connection.id !== "usb-extender-to-uc"),
    };
    const missing = projectTopologyMissingInformation(incomplete);
    expect(missing).toContain("No recorded route carries usb-3 from USB PTZ camera to Room UC appliance.");

    const decoded = decodeStoredProject(JSON.parse(JSON.stringify({
      ...BASE_PROJECT,
      discoveryBrief: { savedAt, topology: incomplete },
    })));
    expect(decoded?.discoveryBrief?.topology?.devices).toHaveLength(topology.devices.length);
    expect(decoded?.discoveryBrief?.topology?.connections).not.toContainEqual(expect.objectContaining({ id: "usb-extender-to-uc" }));
    expect(decoded?.discoveryBrief?.topology?.signalRequirements).toContainEqual(expect.objectContaining({
      id: "camera-to-uc-usb", fromUnit: 1, toUnit: 1, services: ["usb-3"],
    }));
  });
});
