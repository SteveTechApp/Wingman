import { describe, expect, it } from "vitest";
import { decodeStoredProject } from "../../features/projects/persistence/projectCodecs";
import {
  createBlankProjectTopology,
  type ProjectConnection,
  type ProjectConnectionService,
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

const reviewedAt = "2026-11-17T00:00:00.000Z";

function port(
  id: string,
  direction: ProjectDevicePort["direction"],
  name: string,
  connector: string,
  services: ProjectConnectionService[],
  status: ProjectDevicePort["status"] = "confirmed",
): ProjectDevicePort {
  return { id, direction, name, connector, services, status };
}

function device(input: Omit<ProjectDevice, "thirdParty" | "status"> & { status?: ProjectDevice["status"] }): ProjectDevice {
  return {
    ...input,
    ownership: input.ownership ?? "third-party",
    thirdParty: input.ownership !== "wyrestorm",
    status: input.status ?? "assumed",
  };
}

function route(input: Omit<ProjectConnection, "lengthMode" | "status">): ProjectConnection {
  return {
    ...input,
    lengthMode: "unknown",
    status: "assumed",
    notes: "Route length and installed path to be confirmed during site survey.",
  };
}

function requirement(
  id: string,
  fromDeviceId: string,
  fromUnit: number,
  toDeviceId: string,
  toUnit: number,
  service: ProjectConnectionService,
  notes: string,
) {
  return { id, fromDeviceId, fromUnit, toDeviceId, toUnit, services: [service], notes };
}

/**
 * A sanctuary with three operator-selectable cameras, two main displays,
 * overflow and creche rooms, a stream output, and a separate mixed-audio path.
 * Camera selections are stated individually; the fixture does not assume that
 * every camera must feed every display. Generic placeholders carry no SKU claims.
 */
function createWorshipVenueProject(): ProjectTopology {
  const base = createBlankProjectTopology();
  const video = ["video"] as ProjectConnectionService[];
  const analogueAudio = ["analogue-audio"] as ProjectConnectionService[];
  const videoNetwork = ["video", "av-over-ip", "ethernet"] as ProjectConnectionService[];
  const danteAudio = ["analogue-audio", "dante-aes67", "ethernet"] as ProjectConnectionService[];
  const networkInterfaceStatus = "assumed" as const;

  const cameras = device({
    id: "ptz-cameras",
    name: "Sanctuary PTZ cameras",
    category: "camera",
    signalRole: "source",
    locationId: "stage",
    quantity: 3,
    status: "assumed",
    ports: [port("camera-video-out", "output", "Camera video output", "HDMI / SDI to confirm", video)],
    notes: "Three physical cameras; exact connector and transport remain a site/equipment check.",
  });
  const productionSwitcher = device({
    id: "production-switcher",
    name: "Production switcher / multiview",
    category: "video processor",
    signalRole: "processor",
    locationId: "booth",
    quantity: 1,
    ports: [
      port("switcher-camera-in", "input", "Camera inputs", "HDMI / SDI to confirm", video),
      port("switcher-local-out", "output", "Local programme output", "HDMI", video),
      port("switcher-ip-out", "output", "Remote room programme feed", "RJ45", videoNetwork, networkInterfaceStatus),
    ],
  });
  const mainDisplays = device({
    id: "main-displays",
    name: "Sanctuary main displays",
    category: "display",
    signalRole: "destination",
    locationId: "sanctuary",
    quantity: 2,
    ports: [port("main-display-in", "input", "Programme input", "HDMI", video)],
  });
  const overflowDecoder = device({
    id: "overflow-video-decoder",
    name: "Overflow room video decoder",
    category: "video processor",
    signalRole: "processor",
    locationId: "overflow",
    quantity: 1,
    ports: [
      port("overflow-network-in", "input", "AV network input", "RJ45", videoNetwork, networkInterfaceStatus),
      port("overflow-video-out", "output", "Display output", "HDMI", video),
    ],
  });
  const crecheDecoder = device({
    id: "creche-video-decoder",
    name: "Creche room video decoder",
    category: "video processor",
    signalRole: "processor",
    locationId: "creche",
    quantity: 1,
    ports: [
      port("creche-network-in", "input", "AV network input", "RJ45", videoNetwork, networkInterfaceStatus),
      port("creche-video-out", "output", "Display output", "HDMI", video),
    ],
  });
  const overflowDisplay = device({
    id: "overflow-display",
    name: "Overflow display",
    category: "display",
    signalRole: "destination",
    locationId: "overflow",
    quantity: 1,
    ports: [port("overflow-display-in", "input", "Display input", "HDMI", video)],
  });
  const crecheDisplay = device({
    id: "creche-display",
    name: "Creche display",
    category: "display",
    signalRole: "destination",
    locationId: "creche",
    quantity: 1,
    ports: [port("creche-display-in", "input", "Display input", "HDMI", video)],
  });
  const streamEncoder = device({
    id: "stream-encoder",
    name: "Streaming encoder",
    category: "streaming encoder",
    signalRole: "destination",
    locationId: "booth",
    quantity: 1,
    ports: [
      port("stream-video-in", "input", "Programme video input", "HDMI", video),
      port("stream-audio-in", "input", "Programme audio input", "Analogue line", analogueAudio),
      port("stream-network-out", "output", "Streaming network uplink", "RJ45", ["ethernet"], networkInterfaceStatus),
    ],
  });
  const audioSources = device({
    id: "wireless-microphones",
    name: "Wireless and lectern microphones",
    category: "microphone",
    signalRole: "source",
    locationId: "stage",
    quantity: 3,
    ports: [port("microphone-audio-out", "output", "Receiver / lectern audio output", "Analogue line", analogueAudio)],
    notes: "Three intended microphone feeds; RF coordination and exact receiver count remain to be confirmed.",
  });
  const audioConsole = device({
    id: "foh-console",
    name: "Front-of-house audio console",
    category: "audio processor",
    signalRole: "processor",
    locationId: "booth",
    quantity: 1,
    ports: [
      port("console-mic-in", "input", "Microphone inputs", "Analogue line", analogueAudio),
      port("console-mix-out", "output", "Main mix output", "Analogue line", analogueAudio),
    ],
  });
  const audioDsp = device({
    id: "audio-dsp",
    name: "Audio DSP / echo and zone processing",
    category: "audio processor",
    signalRole: "processor",
    locationId: "booth",
    quantity: 1,
    ports: [
      port("dsp-audio-in", "input", "Console mix input", "Analogue line", analogueAudio),
      port("dsp-audio-out", "output", "Processed programme output", "Analogue line", analogueAudio),
    ],
    notes: "DSP, echo cancellation and zone processing are planning placeholders pending the audio brief.",
  });
  const programmeAudio = device({
    id: "programme-audio-bus",
    name: "Programme audio mix bus",
    category: "audio bus",
    signalRole: "source",
    locationId: "booth",
    quantity: 1,
    ports: [
      port("programme-audio-in", "input", "Processed mix input", "Analogue line", analogueAudio),
      port("programme-audio-out", "output", "Programme mix output", "Analogue line", analogueAudio),
      port("programme-dante-out", "output", "Distributed zone audio", "RJ45", danteAudio, networkInterfaceStatus),
    ],
  });
  const mainAmplifier = device({
    id: "main-zone-amplifier",
    name: "Sanctuary zone amplifier / DSP outputs",
    category: "audio processor",
    signalRole: "processor",
    locationId: "booth",
    quantity: 1,
    ports: [
      port("amplifier-audio-in", "input", "Programme audio input", "Analogue line", analogueAudio),
      port("amplifier-zone-out", "output", "Sanctuary zone outputs", "Speaker level / line out to confirm", analogueAudio),
    ],
  });
  const mainSpeakerZones = device({
    id: "sanctuary-speaker-zones",
    name: "Sanctuary distributed speaker zones",
    category: "speaker zone",
    signalRole: "destination",
    locationId: "sanctuary",
    quantity: 3,
    ports: [port("sanctuary-zone-in", "input", "Zone audio input", "Speaker level / line in to confirm", analogueAudio)],
    notes: "Three physical zones; loudspeaker layout and acoustic design remain specialist/site checks.",
  });
  const overflowAudioReceiver = device({
    id: "overflow-audio-receiver",
    name: "Overflow room audio receiver",
    category: "audio processor",
    signalRole: "processor",
    locationId: "overflow",
    quantity: 1,
    ports: [
      port("overflow-dante-in", "input", "Networked audio input", "RJ45", danteAudio, networkInterfaceStatus),
      port("overflow-audio-out", "output", "Local audio output", "Analogue line", analogueAudio),
    ],
  });
  const crecheAudioReceiver = device({
    id: "creche-audio-receiver",
    name: "Creche room audio receiver",
    category: "audio processor",
    signalRole: "processor",
    locationId: "creche",
    quantity: 1,
    ports: [
      port("creche-dante-in", "input", "Networked audio input", "RJ45", danteAudio, networkInterfaceStatus),
      port("creche-audio-out", "output", "Local audio output", "Analogue line", analogueAudio),
    ],
  });
  const overflowSpeakers = device({
    id: "overflow-speakers",
    name: "Overflow room speaker zone",
    category: "speaker zone",
    signalRole: "destination",
    locationId: "overflow",
    quantity: 1,
    ports: [port("overflow-speakers-in", "input", "Zone audio input", "Analogue line", analogueAudio)],
  });
  const crecheSpeakers = device({
    id: "creche-speakers",
    name: "Creche room speaker zone",
    category: "speaker zone",
    signalRole: "destination",
    locationId: "creche",
    quantity: 1,
    ports: [port("creche-speakers-in", "input", "Zone audio input", "Analogue line", analogueAudio)],
  });
  const avNetwork = device({
    id: "av-network",
    name: "Customer-managed AV / streaming network",
    category: "network infrastructure",
    signalRole: "infrastructure",
    locationId: "network-room",
    quantity: 1,
    status: "assumed",
    ports: [
      port("av-network-in", "input", "AV-over-IP / Dante ingress", "RJ45", [...videoNetwork, ...danteAudio], networkInterfaceStatus),
      port("av-network-out", "output", "AV-over-IP / Dante egress", "RJ45", [...videoNetwork, ...danteAudio], networkInterfaceStatus),
    ],
    notes: "Switch ownership, VLAN policy, multicast/IGMP, PoE budget and streaming upload capacity are unverified.",
  });

  const devices = [
    cameras, productionSwitcher, mainDisplays, overflowDecoder, crecheDecoder,
    overflowDisplay, crecheDisplay, streamEncoder, audioSources, audioConsole,
    audioDsp, programmeAudio, mainAmplifier, mainSpeakerZones,
    overflowAudioReceiver, crecheAudioReceiver, overflowSpeakers, crecheSpeakers,
    avNetwork,
  ];

  const connections: ProjectConnection[] = [
    ...[1, 2, 3].map((unit) => route({
      id: `camera-${unit}-to-switcher`, fromDeviceId: cameras.id, fromUnit: unit, fromPort: "camera-video-out",
      toDeviceId: productionSwitcher.id, toUnit: 1, toPort: "switcher-camera-in",
      services: video, transport: "hdmi",
    })),
    route({
      id: "switcher-to-main-display-1", fromDeviceId: productionSwitcher.id, fromUnit: 1, fromPort: "switcher-local-out",
      toDeviceId: mainDisplays.id, toUnit: 1, toPort: "main-display-in", services: video, transport: "hdmi",
    }),
    route({
      id: "switcher-to-main-display-2", fromDeviceId: productionSwitcher.id, fromUnit: 1, fromPort: "switcher-local-out",
      toDeviceId: mainDisplays.id, toUnit: 2, toPort: "main-display-in", services: video, transport: "hdmi",
    }),
    route({
      id: "switcher-to-stream-video", fromDeviceId: productionSwitcher.id, fromUnit: 1, fromPort: "switcher-local-out",
      toDeviceId: streamEncoder.id, toUnit: 1, toPort: "stream-video-in", services: video, transport: "hdmi",
    }),
    route({
      id: "switcher-to-av-network-video", fromDeviceId: productionSwitcher.id, fromUnit: 1, fromPort: "switcher-ip-out",
      toDeviceId: avNetwork.id, toUnit: 1, toPort: "av-network-in", services: videoNetwork, transport: "ip-av-vlan",
    }),
    route({
      id: "av-network-to-overflow-decoder", fromDeviceId: avNetwork.id, fromUnit: 1, fromPort: "av-network-out",
      toDeviceId: overflowDecoder.id, toUnit: 1, toPort: "overflow-network-in", services: videoNetwork, transport: "ip-av-vlan",
    }),
    route({
      id: "overflow-decoder-to-display", fromDeviceId: overflowDecoder.id, fromUnit: 1, fromPort: "overflow-video-out",
      toDeviceId: overflowDisplay.id, toUnit: 1, toPort: "overflow-display-in", services: video, transport: "hdmi",
    }),
    route({
      id: "av-network-to-creche-decoder", fromDeviceId: avNetwork.id, fromUnit: 1, fromPort: "av-network-out",
      toDeviceId: crecheDecoder.id, toUnit: 1, toPort: "creche-network-in", services: videoNetwork, transport: "ip-av-vlan",
    }),
    route({
      id: "creche-decoder-to-display", fromDeviceId: crecheDecoder.id, fromUnit: 1, fromPort: "creche-video-out",
      toDeviceId: crecheDisplay.id, toUnit: 1, toPort: "creche-display-in", services: video, transport: "hdmi",
    }),
    ...[1, 2, 3].map((unit) => route({
      id: `microphone-${unit}-to-console`, fromDeviceId: audioSources.id, fromUnit: unit, fromPort: "microphone-audio-out",
      toDeviceId: audioConsole.id, toUnit: 1, toPort: "console-mic-in", services: analogueAudio, transport: "analogue-audio",
    })),
    route({
      id: "console-to-dsp", fromDeviceId: audioConsole.id, fromUnit: 1, fromPort: "console-mix-out",
      toDeviceId: audioDsp.id, toUnit: 1, toPort: "dsp-audio-in", services: analogueAudio, transport: "analogue-audio",
    }),
    route({
      id: "dsp-to-programme-bus", fromDeviceId: audioDsp.id, fromUnit: 1, fromPort: "dsp-audio-out",
      toDeviceId: programmeAudio.id, toUnit: 1, toPort: "programme-audio-in", services: analogueAudio, transport: "analogue-audio",
    }),
    route({
      id: "programme-bus-to-main-amplifier", fromDeviceId: programmeAudio.id, fromUnit: 1, fromPort: "programme-audio-out",
      toDeviceId: mainAmplifier.id, toUnit: 1, toPort: "amplifier-audio-in", services: analogueAudio, transport: "analogue-audio",
    }),
    ...[1, 2, 3].map((unit) => route({
      id: `main-amplifier-to-speaker-zone-${unit}`, fromDeviceId: mainAmplifier.id, fromUnit: 1, fromPort: "amplifier-zone-out",
      toDeviceId: mainSpeakerZones.id, toUnit: unit, toPort: "sanctuary-zone-in", services: analogueAudio, transport: "analogue-audio",
    })),
    route({
      id: "programme-bus-to-stream-audio", fromDeviceId: programmeAudio.id, fromUnit: 1, fromPort: "programme-audio-out",
      toDeviceId: streamEncoder.id, toUnit: 1, toPort: "stream-audio-in", services: analogueAudio, transport: "analogue-audio",
    }),
    route({
      id: "programme-bus-to-av-network-audio", fromDeviceId: programmeAudio.id, fromUnit: 1, fromPort: "programme-dante-out",
      toDeviceId: avNetwork.id, toUnit: 1, toPort: "av-network-in", services: danteAudio, transport: "dante-aes67",
    }),
    route({
      id: "av-network-to-overflow-audio-receiver", fromDeviceId: avNetwork.id, fromUnit: 1, fromPort: "av-network-out",
      toDeviceId: overflowAudioReceiver.id, toUnit: 1, toPort: "overflow-dante-in", services: danteAudio, transport: "dante-aes67",
    }),
    route({
      id: "overflow-audio-receiver-to-speakers", fromDeviceId: overflowAudioReceiver.id, fromUnit: 1, fromPort: "overflow-audio-out",
      toDeviceId: overflowSpeakers.id, toUnit: 1, toPort: "overflow-speakers-in", services: analogueAudio, transport: "analogue-audio",
    }),
    route({
      id: "av-network-to-creche-audio-receiver", fromDeviceId: avNetwork.id, fromUnit: 1, fromPort: "av-network-out",
      toDeviceId: crecheAudioReceiver.id, toUnit: 1, toPort: "creche-dante-in", services: danteAudio, transport: "dante-aes67",
    }),
    route({
      id: "creche-audio-receiver-to-speakers", fromDeviceId: crecheAudioReceiver.id, fromUnit: 1, fromPort: "creche-audio-out",
      toDeviceId: crecheSpeakers.id, toUnit: 1, toPort: "creche-speakers-in", services: analogueAudio, transport: "analogue-audio",
    }),
    route({
      id: "stream-encoder-to-network-uplink", fromDeviceId: streamEncoder.id, fromUnit: 1, fromPort: "stream-network-out",
      toDeviceId: avNetwork.id, toUnit: 1, toPort: "av-network-in", services: ["ethernet"], transport: "shared-ip-network",
      notes: "Confirm streaming platform, firewall policy and sustained upload capacity with IT.",
    }),
  ];

  const signalRequirements = [
    requirement("camera-1-to-main-display-1", cameras.id, 1, mainDisplays.id, 1, "video", "Camera 1 is selectable on main display output 1."),
    requirement("camera-2-to-main-display-2", cameras.id, 2, mainDisplays.id, 2, "video", "Camera 2 is selectable on main display output 2."),
    requirement("camera-3-to-overflow", cameras.id, 3, overflowDisplay.id, 1, "video", "Camera 3 is selectable on the overflow programme feed."),
    requirement("camera-3-to-creche", cameras.id, 3, crecheDisplay.id, 1, "video", "Camera 3 is selectable on the creche programme feed."),
    ...[1, 2, 3].map((unit) => requirement(
      `camera-${unit}-to-stream`, cameras.id, unit, streamEncoder.id, 1, "video", `Camera ${unit} is selectable for the live stream programme.`,
    )),
    ...[1, 2, 3].map((unit) => requirement(
      `microphone-${unit}-to-console`, audioSources.id, unit, audioConsole.id, 1, "analogue-audio",
      `Microphone ${unit} is connected to the front-of-house mix input.`,
    )),
    ...[1, 2, 3].map((unit) => requirement(
      `programme-audio-to-sanctuary-zone-${unit}`, programmeAudio.id, 1, mainSpeakerZones.id, unit, "analogue-audio",
      `The mixed programme output is assigned to sanctuary speaker zone ${unit}.`,
    )),
    requirement("programme-audio-to-stream", programmeAudio.id, 1, streamEncoder.id, 1, "analogue-audio", "The mixed programme feed carries audio to the live stream."),
    requirement("programme-audio-to-overflow", programmeAudio.id, 1, overflowSpeakers.id, 1, "analogue-audio", "The mixed programme feed is distributed to overflow audio."),
    requirement("programme-audio-to-creche", programmeAudio.id, 1, crecheSpeakers.id, 1, "analogue-audio", "The mixed programme feed is distributed to creche audio."),
  ];

  return {
    ...base,
    mode: "advanced",
    locations: [
      { id: "stage", name: "Stage and camera positions", type: "ceiling" },
      { id: "booth", name: "Front-of-house booth / equipment position", type: "room-rack" },
      { id: "sanctuary", name: "Main sanctuary", type: "display-wall" },
      { id: "overflow", name: "Overflow room", type: "other-room" },
      { id: "creche", name: "Creche room", type: "other-room" },
      { id: "network-room", name: "Customer network / AV VLAN", type: "network" },
    ],
    devices,
    connections,
    signalRequirements,
    generatedFromDiscovery: false,
    createdAt: reviewedAt,
    updatedAt: reviewedAt,
  };
}

describe("worship venue test project", () => {
  it("keeps repeated camera, display and audio-zone units explicitly mapped", () => {
    const topology = createWorshipVenueProject();
    const missing = projectTopologyMissingInformation(topology);

    expect(topology.devices.find((item) => item.id === "ptz-cameras")?.quantity).toBe(3);
    expect(topology.devices.find((item) => item.id === "main-displays")?.quantity).toBe(2);
    expect(topology.devices.find((item) => item.id === "sanctuary-speaker-zones")?.quantity).toBe(3);
    expect(topology.devices.every((item) => !item.sku)).toBe(true);
    expect(topology.signalRequirements).toHaveLength(16);
    expect(missing.filter((item) => /No recorded route carries/.test(item))).toHaveLength(0);
    expect(missing.some((item) => /multicast\/IGMP|network ownership/i.test(item))).toBe(true);
    expect(missing.some((item) => /cable-route lengths currently marked unknown/i.test(item))).toBe(true);

    const requirementLines = projectTopologySignalRequirementLines(topology);
    expect(requirementLines).toContain("Sanctuary PTZ cameras · unit 2 → Sanctuary main displays · unit 2 | video");
    expect(requirementLines).not.toContain("Sanctuary PTZ cameras · unit 1 → Overflow display | video");
    const routeLines = projectTopologyEvidenceLines(topology);
    expect(routeLines.some((line) => /Sanctuary PTZ cameras · unit 2/.test(line))).toBe(true);
    expect(routeLines.some((line) => /Sanctuary main displays · unit 2/.test(line))).toBe(true);
  });

  it("flags a lost AV-over-IP feed to the creche rather than implying the path still works", () => {
    const topology = createWorshipVenueProject();
    const missingSegment = {
      ...topology,
      connections: topology.connections.filter((connection) => connection.id !== "av-network-to-creche-decoder"),
    };

    expect(projectTopologyMissingInformation(missingSegment).some((item) =>
      /No recorded route carries video from Sanctuary PTZ cameras unit 3 to Creche display/i.test(item),
    )).toBe(true);
  });

  it("retains the project topology, explicit pairings and open site checks through project decoding", () => {
    const topology = createWorshipVenueProject();
    const decoded = decodeStoredProject({
      id: "worship-venue-test",
      name: "Sanctuary, overflow and creche test project",
      owner: "Test project",
      stage: "Discovery",
      status: "draft",
      updated: "Synced",
      resumeTo: "/wingman/discovery",
      createdAt: reviewedAt,
      updatedAt: reviewedAt,
      discoveryBrief: { savedAt: reviewedAt, topology },
    });
    const restored = decoded?.discoveryBrief?.topology;

    expect(restored?.devices.find((item) => item.id === "ptz-cameras")?.quantity).toBe(3);
    expect(restored?.connections.map((item) => item.id)).toEqual(topology.connections.map((item) => item.id));
    expect(restored?.signalRequirements).toMatchObject(topology.signalRequirements ?? []);
    expect(projectTopologyMissingInformation(restored).some((item) => /multicast\/IGMP|network ownership/i.test(item))).toBe(true);

    const diagram = projectTopologyToMermaid(restored);
    expect(diagram).toContain("Sanctuary main displays");
    expect(diagram).toContain("Overflow display");
    expect(diagram).toContain("Creche display");
    expect(diagram).toContain("unit 2");
  });
});
