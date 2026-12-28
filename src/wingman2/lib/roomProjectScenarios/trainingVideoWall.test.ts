import { describe, expect, it } from "vitest";
import { decodeStoredProject } from "../../features/projects/persistence/projectCodecs";
import {
  createBlankProjectTopology,
  normaliseProjectTopology,
  type ProjectConnection,
  type ProjectConnectionService,
  type ProjectDevice,
  type ProjectDevicePort,
  type ProjectTopology,
} from "../projectTopology";
import {
  projectTopologyEndToEndPathLines,
  projectTopologyMissingInformation,
  projectTopologySignalRequirementLines,
  projectTopologyTechnicalChecks,
  projectTopologyToMermaid,
} from "../projectTopologyReview";

const status = "assumed" as const;

function port(
  id: string,
  direction: ProjectDevicePort["direction"],
  name: string,
  connector: string,
  services: ProjectConnectionService[],
): ProjectDevicePort {
  return { id, direction, name, connector, services, status };
}

function device(
  id: string,
  name: string,
  category: string,
  signalRole: NonNullable<ProjectDevice["signalRole"]>,
  locationId: string,
  quantity: number,
  ports: ProjectDevicePort[],
  notes?: string,
): ProjectDevice {
  return {
    id,
    name,
    category,
    signalRole,
    locationId,
    quantity,
    thirdParty: true,
    ownership: "third-party",
    status,
    ports,
    notes,
  };
}

function route(
  id: string,
  fromDeviceId: string,
  fromPort: string,
  toDeviceId: string,
  toPort: string,
  services: ProjectConnectionService[],
  transport: ProjectConnection["transport"],
  toUnit = 1,
): ProjectConnection {
  return {
    id,
    fromDeviceId,
    fromUnit: 1,
    fromPort,
    toDeviceId,
    toUnit,
    toPort,
    services,
    transport,
    lengthMode: "unknown",
    status,
  };
}

function createTrainingVideoWallProject(): ProjectTopology {
  const topology = createBlankProjectTopology();
  topology.operatingModes = [
    { id: "partitioned", name: "Partition closed", partitionState: "closed", notes: "Each room operates independently." },
    { id: "combined", name: "Partition open", partitionState: "open", notes: "The operator selects the combined-room programme." },
  ];
  const video = ["video"] as const;
  const audio = ["analogue-audio"] as const;
  const ethernet = ["ethernet"] as const;
  const usb3 = ["usb-3"] as const;
  const locations: ProjectTopology["locations"] = [
    { id: "zone-a", name: "Training zone A", type: "table", roomId: "training-suite" },
    { id: "zone-b", name: "Training zone B", type: "table", roomId: "training-suite" },
    { id: "front-wall", name: "Six-panel LED wall and auxiliary display", type: "display-wall", roomId: "training-suite" },
    { id: "rack", name: "Room rack", type: "room-rack", roomId: "training-suite" },
    { id: "av-network", name: "AV network", type: "network", roomId: "training-suite", notes: "VLAN, multicast, IGMP and switch ownership require IT confirmation." },
  ];

  const devices: ProjectDevice[] = [
    device("byod", "Zone A BYOD laptop", "computer", "source", "zone-a", 1, [port("byod-hdmi", "output", "Video output", "HDMI", [...video])]),
    device("installed-pc", "Installed training PC", "computer", "source", "rack", 1, [port("pc-hdmi", "output", "Video output", "HDMI", [...video])]),
    device("zone-b-pc", "Zone B training PC", "computer", "source", "zone-b", 1, [port("zone-b-pc-hdmi", "output", "Video output", "HDMI", [...video])]),
    device("camera", "USB conferencing camera", "camera", "source", "front-wall", 1, [port("camera-usb", "output", "USB camera output", "USB 3.x", [...usb3])]),
    device("camera-host-input", "UC compute USB input function", "UC input endpoint", "destination", "rack", 1, [port("uc-usb-in", "input", "Camera input", "USB 3.x", [...usb3])], "Logical input function on the room UC compute; represented separately because a device record currently has one signal role."),
    device("wireless-mic", "Wireless microphone receiver", "audio source", "source", "rack", 1, [port("mic-analog-out", "output", "Balanced audio output", "Balanced analogue", [...audio])]),
    device("zone-b-mic", "Zone B wireless microphone receiver", "audio source", "source", "zone-b", 1, [port("zone-b-mic-out", "output", "Balanced audio output", "Balanced analogue", [...audio])]),
    device("touch-panel", "Room touch panel", "control panel", "source", "zone-a", 1, [port("panel-eth-out", "output", "Control network", "Ethernet", [...ethernet])]),
    device("network-switch", "Managed AV network switch", "network switch", "infrastructure", "av-network", 1, [port("switch-eth-in", "input", "Control LAN uplink", "Ethernet", [...ethernet]), port("switch-eth-out", "output", "Control LAN ports", "Ethernet", [...ethernet])]),
    device("control-processor", "Room control processor", "control processor", "destination", "rack", 1, [port("ctrl-eth-in", "input", "Control LAN", "Ethernet", [...ethernet]), port("ctrl-rs232-out", "output", "Matrix control", "RS-232", ["rs232"])]),
    device("av-matrix", "Presentation switcher / matrix", "AV processor", "processor", "rack", 1, [
      port("matrix-video-in", "input", "Source inputs", "HDMI", [...video]),
      port("matrix-video-wall-out", "output", "Video wall processor feed", "HDMI", [...video]),
      port("matrix-aux-out", "output", "Auxiliary display feed", "HDMI", [...video]),
      port("matrix-rs232-in", "input", "Control input", "RS-232", ["rs232"]),
    ], "Exact scaling, EDID and HDCP behavior require product-level verification."),
    device("wall-processor", "LED wall processor", "video wall processor", "processor", "rack", 1, [
      port("wall-video-in", "input", "Program input", "HDMI", [...video]),
      ...Array.from({ length: 6 }, (_, index) => port(`wall-out-${index + 1}`, "output", `Panel output ${index + 1}`, "Video output to confirm", [...video])),
    ], "Processor make/model, output capacity, wall resolution and pixel map are open checks; this scenario does not assert compatibility."),
    device("wall-panels", "Six-panel LED wall", "LED display panels", "destination", "front-wall", 6, [port("panel-video-in", "input", "Panel video input", "Video input to confirm", [...video])], "Six physical panels in one wall. Cabinet mapping, resolution and signal format remain to be surveyed."),
    device("aux-display", "Auxiliary confidence display", "display", "destination", "front-wall", 1, [port("aux-video-in", "input", "Video input", "HDMI", [...video])]),
    device("zone-b-display", "Zone B auxiliary display", "display", "destination", "zone-b", 1, [port("zone-b-display-in", "input", "Video input", "HDMI", [...video])]),
    device("audio-dsp", "Room audio DSP", "audio processor", "processor", "rack", 1, [
      port("dsp-audio-in", "input", "Zone A microphone input", "Balanced analogue", [...audio]),
      port("dsp-audio-out", "output", "Zone A output", "Balanced analogue", [...audio]),
      port("dsp-zone-b-in", "input", "Zone B microphone input", "Balanced analogue", [...audio]),
      port("dsp-zone-b-out", "output", "Zone B output", "Balanced analogue", [...audio]),
    ]),
    device("zone-amp", "Zone A amplifier", "audio amplifier", "processor", "rack", 1, [port("amp-audio-in", "input", "DSP input", "Balanced analogue", [...audio]), port("amp-audio-out", "output", "Speaker output", "Speaker level", [...audio])]),
    device("zone-a-speakers", "Zone A loudspeaker zone", "loudspeaker zone", "destination", "zone-a", 1, [port("speaker-zone-in", "input", "Amplifier feed", "Speaker level", [...audio])]),
    device("zone-b-amp", "Zone B amplifier", "audio amplifier", "processor", "rack", 1, [port("zone-b-amp-in", "input", "DSP input", "Balanced analogue", [...audio]), port("zone-b-amp-out", "output", "Speaker output", "Speaker level", [...audio])]),
    device("zone-b-speakers", "Zone B loudspeaker zone", "loudspeaker zone", "destination", "zone-b", 1, [port("zone-b-speakers-in", "input", "Amplifier feed", "Speaker level", [...audio])]),
  ];

  const connections: ProjectConnection[] = [
    route("byod-to-matrix", "byod", "byod-hdmi", "av-matrix", "matrix-video-in", [...video], "hdmi"),
    route("pc-to-matrix", "installed-pc", "pc-hdmi", "av-matrix", "matrix-video-in", [...video], "hdmi"),
    route("zone-b-pc-to-matrix", "zone-b-pc", "zone-b-pc-hdmi", "av-matrix", "matrix-video-in", [...video], "hdmi"),
    route("matrix-to-wall-processor", "av-matrix", "matrix-video-wall-out", "wall-processor", "wall-video-in", [...video], "hdmi"),
    ...Array.from({ length: 6 }, (_, index) => route(
      `wall-feed-${index + 1}`,
      "wall-processor",
      `wall-out-${index + 1}`,
      "wall-panels",
      "panel-video-in",
      [...video],
      "other",
      index + 1,
    )),
    route("matrix-to-aux-display", "av-matrix", "matrix-aux-out", "aux-display", "aux-video-in", [...video], "hdmi"),
    { ...route("zone-b-pc-to-display", "zone-b-pc", "zone-b-pc-hdmi", "zone-b-display", "zone-b-display-in", [...video], "hdmi"), operatingModeIds: ["partitioned"] },
    route("camera-to-uc-input", "camera", "camera-usb", "camera-host-input", "uc-usb-in", [...usb3], "usb-data"),
    route("mic-to-dsp", "wireless-mic", "mic-analog-out", "audio-dsp", "dsp-audio-in", [...audio], "analogue-audio"),
    route("dsp-to-amplifier", "audio-dsp", "dsp-audio-out", "zone-amp", "amp-audio-in", [...audio], "analogue-audio"),
    route("amplifier-to-zone-a", "zone-amp", "amp-audio-out", "zone-a-speakers", "speaker-zone-in", [...audio], "analogue-audio"),
    route("zone-b-mic-to-dsp", "zone-b-mic", "zone-b-mic-out", "audio-dsp", "dsp-zone-b-in", [...audio], "analogue-audio"),
    route("dsp-to-zone-b-amplifier", "audio-dsp", "dsp-zone-b-out", "zone-b-amp", "zone-b-amp-in", [...audio], "analogue-audio"),
    route("zone-b-amplifier-to-speakers", "zone-b-amp", "zone-b-amp-out", "zone-b-speakers", "zone-b-speakers-in", [...audio], "analogue-audio"),
    route("touch-to-network", "touch-panel", "panel-eth-out", "network-switch", "switch-eth-in", [...ethernet], "shared-ip-network"),
    route("network-to-controller", "network-switch", "switch-eth-out", "control-processor", "ctrl-eth-in", [...ethernet], "shared-ip-network"),
    route("controller-to-matrix", "control-processor", "ctrl-rs232-out", "av-matrix", "matrix-rs232-in", ["rs232"], "rs232"),
  ];

  const signalRequirements: NonNullable<ProjectTopology["signalRequirements"]> = [
    ...Array.from({ length: 6 }, (_, index) => ({
      id: `byod-to-wall-unit-${index + 1}`,
      fromDeviceId: "byod",
      fromUnit: 1,
      toDeviceId: "wall-panels",
      toUnit: index + 1,
      services: [...video],
      notes: "Zone A BYOD is required on every physical wall panel output.",
    })),
    { id: "pc-to-aux", fromDeviceId: "installed-pc", fromUnit: 1, toDeviceId: "aux-display", toUnit: 1, services: [...video] },
    { id: "zone-b-pc-to-display", fromDeviceId: "zone-b-pc", fromUnit: 1, toDeviceId: "zone-b-display", toUnit: 1, services: [...video], operatingModeIds: ["partitioned"], notes: "Independent Zone B presentation path for the partitioned-room state." },
    { id: "camera-to-uc", fromDeviceId: "camera", fromUnit: 1, toDeviceId: "camera-host-input", toUnit: 1, services: [...usb3] },
    { id: "mic-to-zone-a", fromDeviceId: "wireless-mic", fromUnit: 1, toDeviceId: "zone-a-speakers", toUnit: 1, services: [...audio] },
    { id: "zone-b-mic-to-zone-b", fromDeviceId: "zone-b-mic", fromUnit: 1, toDeviceId: "zone-b-speakers", toUnit: 1, services: [...audio], notes: "Independent Zone B audio path for the partitioned-room state." },
    { id: "panel-to-control", fromDeviceId: "touch-panel", fromUnit: 1, toDeviceId: "control-processor", toUnit: 1, services: [...ethernet] },
  ];

  return {
    ...topology,
    locations,
    devices,
    connections,
    signalRequirements,
    signalExclusions: [{ id: "zone-a-isolated-from-zone-b", fromDeviceId: "byod", fromUnit: 1, toDeviceId: "zone-b-display", toUnit: 1, services: [...video], operatingModeIds: ["partitioned"], notes: "The closed partition requires independent source selection." }],
  };
}

describe("divisible training room with LED wall project", () => {
  const project = createTrainingVideoWallProject();

  it("records explicit per-panel video, audio, camera USB, and control paths", () => {
    const missing = projectTopologyMissingInformation(project);
    expect(missing.filter((item) => /No recorded route carries/i.test(item))).toEqual([]);
    const partitionedRequirements = project.signalRequirements?.filter((requirement) =>
      requirement.id === "zone-b-pc-to-display" || requirement.id === "zone-b-mic-to-zone-b",
    );
    expect(partitionedRequirements?.map(({ fromDeviceId, toDeviceId }) => [fromDeviceId, toDeviceId])).toEqual([
      ["zone-b-pc", "zone-b-display"],
      ["zone-b-mic", "zone-b-speakers"],
    ]);
    expect(project.connections.filter((connection) => connection.id.startsWith("zone-b-") || connection.id.startsWith("dsp-to-zone-b"))).toHaveLength(5);
    expect(projectTopologySignalRequirementLines(project)).toContain("Zone A BYOD laptop → Six-panel LED wall · unit 4 | video");
    expect(projectTopologySignalRequirementLines(project)).toContain("Zone B training PC → Zone B auxiliary display | video");
    expect(projectTopologySignalRequirementLines(project)).toContain("Zone B wireless microphone receiver → Zone B loudspeaker zone | analogue-audio");
    expect(projectTopologyMissingInformation(project).filter((item) => item.includes("Signal isolation is not demonstrated"))).toEqual([]);
    expect(projectTopologyEndToEndPathLines(project).some((line) => line.includes("Partition closed") && line.includes("Zone B training PC") && line.includes("Zone B auxiliary display") && line.endsWith("required service: video"))).toBe(true);
    expect(projectTopologyEndToEndPathLines(project).some((line) => line.includes("Zone A BYOD laptop") && line.includes("LED wall processor") && line.includes("Six-panel LED wall"))).toBe(true);

    const mermaid = projectTopologyToMermaid(project);
    expect(mermaid).toContain("Panel output 4 → unit 4 Panel video input");
    expect(mermaid).toContain("Six-panel LED wall");
    expect(mermaid).toContain("USB camera output");
  });

  it("flags a missing feed to one wall panel and keeps unresolved design checks visible", () => {
    const broken = {
      ...project,
      connections: project.connections.filter((connection) => !["wall-feed-4", "zone-b-pc-to-display"].includes(connection.id)),
    };
    const missing = projectTopologyMissingInformation(broken);
    expect(missing.some((item) => /No recorded route carries video from Zone A BYOD laptop to Six-panel LED wall unit 4/i.test(item))).toBe(true);
    expect(missing.some((item) => /Confirm cable-route lengths currently marked unknown/i.test(item))).toBe(true);
    expect(missing.some((item) => /Confirm network ownership.*multicast\/IGMP/i.test(item))).toBe(true);
    expect(missing.some((item) => /Validate assumed interface details/i.test(item))).toBe(true);
    expect(missing.some((item) => /No recorded route carries video from Zone B training PC to Zone B auxiliary display in Partition closed/i.test(item))).toBe(true);
    expect(project.devices.find((item) => item.id === "wall-processor")?.notes).toMatch(/resolution and pixel map are open checks/i);
    expect(projectTopologyTechnicalChecks(project).some((check) => check.category === "processor-capacity" && /canvas resolution and total pixel capacity/.test(check.detail))).toBe(true);
    expect(projectTopologyTechnicalChecks(project).some((check) => check.category === "network" && /multicast\/IGMP/.test(check.detail))).toBe(true);
    expect(projectTopologyTechnicalChecks(project).some((check) => check.category === "installation-length" && /Measure the installed route/.test(check.detail))).toBe(true);
  });

  it("flags a partition-state signal leak and closes technical checks only with recorded evidence", () => {
    const leaking = {
      ...project,
      connections: [...project.connections, route("zone-a-leak-to-zone-b", "av-matrix", "matrix-aux-out", "zone-b-display", "zone-b-display-in", ["video"], "hdmi")],
    };
    expect(projectTopologyMissingInformation(leaking).some((item) => /Signal isolation is not demonstrated: Zone A BYOD laptop can reach Zone B auxiliary display with video in Partition closed/.test(item))).toBe(true);

    const checks = projectTopologyTechnicalChecks(project);
    const verified = {
      ...project,
      technicalCheckRecords: checks.map((check) => ({ checkId: check.id, evidence: `Reviewed evidence for ${check.id}`, evidenceFingerprint: check.evidenceFingerprint, reviewedAt: "2026-11-17T00:00:00.000Z" })),
    };
    expect(projectTopologyTechnicalChecks(verified).every((check) => check.status === "verified")).toBe(true);
    expect(projectTopologyMissingInformation(verified).filter((item) => item.startsWith("Technical evidence required"))).toEqual([]);

    const changedRoute = { ...project.connections[0], lengthMetres: 11 };
    const changedDesign = { ...verified, connections: [changedRoute, ...verified.connections.slice(1)] };
    const reopened = projectTopologyTechnicalChecks(changedDesign).find((check) => check.id === `compatibility-${changedRoute.id}`);
    expect(reopened).toMatchObject({
      status: "open",
      reopened: true,
      evidence: `Reviewed evidence for compatibility-${changedRoute.id}`,
    });
  });

  it("preserves the room topology and technical unknowns through saved project decoding", () => {
    const evidenceFingerprint = projectTopologyTechnicalChecks(project).find((check) => check.id === "compatibility-byod-to-matrix")?.evidenceFingerprint ?? "";
    const reviewedTopology = {
      ...project,
      technicalCheckRecords: [{ checkId: "compatibility-byod-to-matrix", evidence: "Matrix and laptop manuals confirm HDMI timing support.", evidenceFingerprint, reviewedAt: "2026-11-17T00:00:00.000Z" }],
    };
    const decoded = decodeStoredProject({
      id: "training-video-wall-project",
      name: "Divisible training suite with LED wall",
      discoveryBrief: { topology: reviewedTopology },
    });

    expect(decoded?.discoveryBrief?.topology).toBeDefined();
    const restored = normaliseProjectTopology(decoded?.discoveryBrief?.topology);
    expect(restored.signalRequirements).toHaveLength(12);
    expect(restored.operatingModes?.map((mode) => [mode.id, mode.partitionState])).toEqual([["partitioned", "closed"], ["combined", "open"]]);
    expect(restored.signalExclusions).toHaveLength(1);
    expect(restored.technicalCheckRecords).toEqual(reviewedTopology.technicalCheckRecords);
    expect(restored.connections.filter((connection) => connection.toDeviceId === "wall-panels").map((connection) => connection.toUnit)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(restored.devices.find((item) => item.id === "wall-processor")?.notes).toContain("wall resolution and pixel map are open checks");
  });
});
