import { discoverySourceQuantity, listedDiscoverySourceCount } from "./discoverySourceCount";
import { discoveryUsbDataService, readDiscoverySourceInputs, roomAvOutputTypes, sourceInputPositions, sourceInputConnectors, sourceInputUsesHdmiUsbHost } from "./discoverySourceInputs";
import { deskBoxSummary } from "./discoveryDeskBox";
import { selectedCameraBridge } from "./discoveryCameraBridges";
import { isNetworkDistributionExcluded } from "./discoveryNetworkScope";
import type { ProjectConnection, ProjectConnectionService, ProjectDevice, ProjectDevicePort, ProjectLocation, ProjectLocationType, ProjectTransport } from "./projectTopology";

type DiscoverySourcePlanContext = {
  answers: Record<string, unknown>;
  notes: Record<string, string>;
  blob: string;
  rack: ProjectLocation;
  table: ProjectLocation;
  front: ProjectLocation;
  ceiling: ProjectLocation | null;
  central: ProjectLocation | null;
  localCupboard: ProjectLocation | null;
  remoteRoom: ProjectLocation | null;
  remoteBuilding: ProjectLocation | null;
  network: ProjectLocation | null;
  addLocation: (id: string, name: string, type: ProjectLocationType) => ProjectLocation;
  addDevice: (input: Omit<ProjectDevice, "id"> & { id?: string }) => ProjectDevice;
};

function list(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item ?? "").trim()).filter(Boolean);
  const output = String(value ?? "").trim();
  return output ? [output] : [];
}

type AddTopologyConnection = (
  from: ProjectDevice,
  to: ProjectDevice,
  services: ProjectConnectionService[],
  preferred?: ProjectTransport,
  note?: string,
) => ProjectConnection;

function usbHostPort(device: ProjectDevice) {
  const port = device.ports?.find(item => item.id === "usb-host");
  const service = port?.services.find(item => item === "usb-2" || item === "usb-3");
  return port && service ? { port, service } : undefined;
}

export function connectSourceUsbHost(context: {
  source: ProjectDevice; core: ProjectDevice; usbSwitch?: ProjectDevice | null; roomHost?: ProjectDevice | null; userLaptop?: ProjectDevice | null; addConnection: AddTopologyConnection;
}) {
  const { source, core, usbSwitch, roomHost, userLaptop, addConnection } = context;
  const host = usbHostPort(source);
  const routedBySwitch = Boolean(usbSwitch && roomHost && userLaptop && [roomHost.id, userLaptop.id].includes(source.id));
  if (!host || routedBySwitch) return;
  const route = addConnection(source, usbSwitch ?? core, [host.service], undefined, "USB host connection from the source. Confirm host ownership, connected room USB devices, switching or extension, bandwidth and cable reach.");
  route.fromPort = host.port.id;
}

export function connectUsbSwitchHosts(context: {
  usbSwitch: ProjectDevice; roomHost: ProjectDevice; userLaptop: ProjectDevice; sharedServices: ProjectConnectionService[]; usbRouteNote: string; addConnection: AddTopologyConnection;
}) {
  const { usbSwitch, roomHost, userLaptop, sharedServices, usbRouteNote, addConnection } = context;
  [roomHost, userLaptop].forEach((hostDevice) => {
    const host = usbHostPort(hostDevice);
    if (host) {
      const route = addConnection(hostDevice, usbSwitch, [host.service], undefined, usbRouteNote);
      route.fromPort = host.port.id;
      return;
    }
    addConnection(usbSwitch, hostDevice, sharedServices, undefined, usbRouteNote);
  });
}

function sourceCountFrom(value: unknown): number {
  const source = list(value).join(" ");
  if (source.includes("nine-plus")) return 9;
  if (source.includes("five-eight")) return 5;
  if (source.includes("two-four")) return 2;
  return 1;
}

export function buildDiscoverySourcePlan(context: DiscoverySourcePlanContext) {
  const {
    answers, notes, blob, rack, table, front, ceiling, central, localCupboard,
    remoteRoom, remoteBuilding, network, addLocation, addDevice,
  } = context;
  const sourceTypes = list(answers["source-connection"]);
  const sourceWorkflowTypes = list(answers["source-device-workflows"]);
  const byodConnectionChoices = list(answers["byod-connection-points"]);
  const wirelessOperationChoices = list(answers["wireless-presentation-operation"]);
  const wirelessConnectionSelected = byodConnectionChoices.includes("byod-wireless-receiver")
    || wirelessOperationChoices.some((value) => !["no-wireless-presentation", "unknown-wireless-operation"].includes(value))
    || sourceWorkflowTypes.includes("wireless-casting-source")
    || sourceTypes.includes("all-source-types");
  const byodConnectionLabels: Record<string, string> = {
    "byod-hdmi-input": "HDMI for picture and sound",
    "byod-hdmi-usb-host": "HDMI plus a separate laptop USB host connection",
    "byod-usbc-mst": "USB-C MST for separate extended desktops",
    "byod-usbc-input": "USB-C connection for picture and room devices",
    "byod-usbc-power": "USB-C laptop charging",
    "byod-in-desk-box": "in-desk connection box (IDB)",
    "byod-table-fly-lead": "table fly-lead",
    "byod-wall-plate": "wall plate",
    "byod-floor-box": "floor box",
    "byod-lectern-panel": "lectern connection panel",
    "byod-wireless-receiver": "room wireless presentation receiver",
  };
  const byodConnectionNote = byodConnectionChoices.includes("unknown-byod-connection")
    ? "Connection point not yet decided; confirm during design or site survey"
    : byodConnectionChoices.map((value) => byodConnectionLabels[value] ?? value).join(", ");
  const sourcePositionNotes = `${list(answers["locations-connections"]).join(" ")} ${notes["source-device-workflows"] ?? ""} ${notes["locations-connections"] ?? ""}`.toLowerCase();
  const sourceRackLocationId = /central|comms|communications room/.test(sourcePositionNotes)
    ? central?.id ?? addLocation("location-central-rack", "Central communications room", "central-rack").id
    : localCupboard?.id ?? rack.id;
  const explicitSourceCount = Number(answers["source-count-exact"]);
  const sourceCount = listedDiscoverySourceCount(answers) ?? (Number.isInteger(explicitSourceCount) && explicitSourceCount > 0 && explicitSourceCount <= 256
    ? explicitSourceCount : sourceCountFrom(answers.sources));
  const sourceDevices: ProjectDevice[] = [];
  const unifiedCommsValues = Array.from(new Set([
    ...list(answers["uc-purpose"]),
    ...list(answers["unified-comms"]),
    ...list(answers["camera-microphone-workflow"]),
    ...list(answers["camera-microphone-workflows"]),
    ...list(answers["camera-microphone-requirements"]),
  ]));
  const noUnifiedComms =
    unifiedCommsValues.includes("no-uc");
  const unifiedCommsUnknown =
    unifiedCommsValues.includes("unknown-uc");
  const unifiedCommsInactive =
    noUnifiedComms || unifiedCommsUnknown;
  const legacyCombinedWorkflow =
    unifiedCommsValues.includes("conferencing-recording");
  const conferencingRequired =
    !unifiedCommsInactive &&
    (
      unifiedCommsValues.includes("video-conferencing") ||
      legacyCombinedWorkflow
    );
  const recordingRequired =
    !unifiedCommsInactive &&
    (
      unifiedCommsValues.includes("recording-streaming") ||
      legacyCombinedWorkflow
    );
  const liveStreamRequired = !unifiedCommsInactive && unifiedCommsValues.includes("live-stream-out");
  const cameraDistributionRequired =
    !unifiedCommsInactive &&
    unifiedCommsValues.includes("camera-distribution-only");
  const microphonesOnlyRequired =
    !unifiedCommsInactive &&
    unifiedCommsValues.includes("microphones-only");
  const streamFeed = list(answers["stream-feed"])[0];
  const streamNeedsCamera = liveStreamRequired && ["stream-camera", "stream-mixed"].includes(streamFeed);
  const cameraRequiredByUnifiedComms =
    conferencingRequired ||
    recordingRequired ||
    cameraDistributionRequired ||
    streamNeedsCamera;
  const presentationOnlyStream = liveStreamRequired && streamFeed === "stream-presentation" &&
    !cameraRequiredByUnifiedComms && !sourceWorkflowTypes.includes("cameras-production");
  const cameraCountValue = list(answers["uc-camera-count"])[0] ?? "";
  const cameraSelections = list(answers["uc-camera"]);
  const explicitNoCamera = cameraSelections.includes("no-camera-source");
  const exactCameraCount = Number(answers["camera-count-exact"]);
  const hasExactCameraCount = Number.isInteger(exactCameraCount) && exactCameraCount > 0 && exactCameraCount <= 256;
  const cameraQuantity = hasExactCameraCount ? exactCameraCount : cameraCountValue === "two-cameras"
    ? 2
    : cameraCountValue === "three-four-cameras"
      ? 4
      : cameraCountValue === "five-plus-cameras"
        ? 5
        : 1;
  const legacyCameraSourceSelected = sourceTypes.some(value =>
    value === "cameras-ndi-network-streams" || value === "all-source-types");
  // A presentation-only stream establishes the video source. Retained notes
  // and stale camera counts from an earlier scope cannot add a camera or bridge.
  const generateRoomCamera = legacyCameraSourceSelected || (
    !unifiedCommsInactive && !presentationOnlyStream && !explicitNoCamera &&
    (cameraRequiredByUnifiedComms || cameraSelections.length > 0 || /ndi|ptz|camera/.test(blob))
  );
  const multiCameraRequired = generateRoomCamera && cameraQuantity > 1;
  const multiCameraPath = list(answers["uc-multi-camera-path"])[0] ?? "";
  const cameraBridge = selectedCameraBridge({
    path: multiCameraPath, cameraTypes: cameraSelections, quantity: cameraQuantity,
    quantityOpen: !multiCameraRequired || (cameraCountValue === "five-plus-cameras" && !hasExactCameraCount),
    networkExcluded: isNetworkDistributionExcluded(answers["network-path"]),
  });
  const ndiMultiCamera = cameraBridge.kind === "networkHd";
  const standardMultiCamera = cameraBridge.kind === "wired";
  const ndiUcCamera = cameraBridge.kind === "ndiUc" && cameraBridge.input === "ndi";
  const ndiCameraSelected = cameraSelections.includes("ndi-network-camera");
  const ndiCamera = ndiMultiCamera || ndiUcCamera || (ndiCameraSelected && cameraBridge.input === "ndi");
  const wiredPtz = standardMultiCamera && !cameraSelections.includes("fixed-usb-camera");
  const cameraSku = ndiCamera ? "CAM-210-NDI-PTZ" : wiredPtz ? "CAM-420-PTZ" : undefined;

  const physicalInputs = readDiscoverySourceInputs(answers["physical-source-inputs"]).filter(row => row.name.trim() || row.type);
  const sourceUsbService: ProjectConnectionService = discoveryUsbDataService([...list(answers.usb), ...list(answers["usb-path"])]);
  if (physicalInputs.length) {
    physicalInputs.forEach((row, index) => {
      const position = sourceInputPositions.find(option => option.value === row.position);
      const positionName = row.positionName?.trim();
      const positionKey = positionName && Array.from(positionName, character => character.codePointAt(0)!.toString(36)).join("-");
      const locationId = `location-source-${row.position}${positionKey ? `-${positionKey}` : ""}`;
      const location = addLocation(locationId, positionName || position?.label || "Position to confirm", position?.value ?? "unknown");
      const connector = sourceInputConnectors.find(option => option.value === row.connector);
      const outbound = roomAvOutputTypes.has(row.type);
      const name = row.name.trim() || `${outbound ? "Output feed" : "Source input"} ${index + 1}`;
      const hdmiUsbHost = sourceInputUsesHdmiUsbHost(row, outbound);
      const ports: ProjectDevicePort[] = [];
      if (hdmiUsbHost) {
        ports.push(
          { id: "output", name: "HDMI", connector: "HDMI", direction: "output", services: ["video", "embedded-audio"], status: "assumed" },
          { id: "usb-host", name: "USB Host", connector: "USB", direction: "output", services: [sourceUsbService], status: "assumed" },
        );
      } else if (!row.deskBox && connector && connector.value !== "unknown") {
        const combined = connector.value === "hdmi-usb-host";
        ports.push({
          id: outbound ? "input" : "output",
          name: combined ? "HDMI" : connector.label,
          connector: combined ? "HDMI" : connector.label,
          direction: outbound ? "input" : "output",
          services: ["video"],
          status: "assumed",
        });
      }
      sourceDevices.push(addDevice({
        id: `device-input-${row.id}`, name, category: outbound ? "feed-output" : "source", signalRole: outbound ? "destination" : "source",
        locationId: location.id, quantity: 1, thirdParty: true, status: "unknown",
        notes: row.deskBox ? deskBoxSummary(row.deskBox) : undefined,
        ports,
      }));
    });
  } else {
    if (
      sourceTypes.some(
        (item) =>
          item === "mixed-hdmi-usbc" ||
          item === "laptops-wireless-inputs" ||
          item === "all-source-types",
      ) ||
      sourceWorkflowTypes.includes("user-laptops") || (!sourceWorkflowTypes.length && /\b(?:laptop|byod|byom|usb-c)\b/.test(blob))
    ) {
      sourceDevices.push(addDevice({
        id: "device-user-laptop",
        name: "User laptop / BYOD source",
        category: "source",
        locationId: byodConnectionChoices.includes("byod-lectern-panel") ? addLocation("location-lectern", "Lectern", "lectern").id : table.id,
        quantity: discoverySourceQuantity(answers, "user-laptops"),
        thirdParty: true,
        status: "assumed",
        ...(byodConnectionNote ? { notes: `Requested BYOD connection point: ${byodConnectionNote}. Confirm interface, reach, containment and installation details during design/site survey.` } : {}),
      }));
    }

    if (wirelessConnectionSelected) {
      sourceDevices.push(addDevice({
        id: "device-wireless-receiver",
        name: "Wireless presentation receiver",
        category: "source",
        locationId: sourceRackLocationId,
        quantity: discoverySourceQuantity(answers, "wireless-casting-source"),
        thirdParty: true,
        status: "assumed",
      }));
    }

    if (sourceTypes.includes("network-video-sources")) {
      sourceDevices.push(addDevice({
        id: "device-local-source-tbc",
        name: "Local fixed or user presentation source TBC",
        category: "source",
        locationId: table.id,
        quantity: 1,
        thirdParty: true,
        status: "unknown",
        notes:
          "Confirm whether the local source is fixed HDMI, user HDMI, USB-C or wireless presentation.",
      }));

      sourceDevices.push(addDevice({
        id: "device-network-video-source",
        name: /ndi/.test(blob)
          ? "NDI / network video source"
          : "AV-over-IP / network video source",
        category: "network-video-source",
        locationId: remoteRoom?.id ?? remoteBuilding?.id ?? network?.id ?? central?.id ?? rack.id,
        quantity: 1,
        thirdParty: true,
        status: "assumed",
        notes:
          "Confirm the network video format, ownership, encoder/decoder or bridge requirement and routing destination.",
      }));
    }

    const workflowSourceDefinitions: Record<string, { name: string; category: string; locationId: string }> = {
      "room-pc-uc-source": { name: "Room PC / UC appliance", category: "source", locationId: sourceRackLocationId },
      "signage-media-players": { name: "Signage / media player", category: "source", locationId: sourceRackLocationId },
      "broadcast-tv-feeds": { name: "Broadcast / TV / live-event feed", category: "source", locationId: sourceRackLocationId },
      "teaching-visualisers": { name: "Lectern / visualiser / teaching source", category: "source", locationId: table.id },
      "operational-workstations": { name: "Operational workstation / dashboard", category: "source", locationId: table.id },
      "cameras-production": { name: "Camera / production feed", category: "camera", locationId: ceiling?.id ?? front.id },
      "specialist-simulation-medical": { name: "Specialist / simulation / clinical source", category: "source", locationId: table.id },
      "network-remote-feeds": { name: "Network / remote-room source feed", category: "network-video-source", locationId: remoteRoom?.id ?? remoteBuilding?.id ?? network?.id ?? central?.id ?? rack.id },
      "mobile-tablet-sources": { name: "Customer phone / tablet source", category: "source", locationId: table.id },
      "customer-existing-source": { name: "Existing customer source — identify model and interface", category: "source", locationId: sourceRackLocationId },
      "other-source": { name: "Other source — identify device and interface", category: "source", locationId: sourceRackLocationId },
    };
    sourceWorkflowTypes.forEach((value) => {
      const definition = workflowSourceDefinitions[value];
      if (!definition || sourceDevices.some((device) => device.name === definition.name)) return;
      sourceDevices.push(addDevice({
        id: `device-workflow-${value}`,
        ...definition,
        quantity: discoverySourceQuantity(answers, value),
        thirdParty: true,
        status: "assumed",
        notes: [
          "Confirm quantity, interfaces, operating role, control and every destination for this application-specific source.",
          notes["source-device-workflows"] ? `Customer source details: ${notes["source-device-workflows"]}` : "",
          (value === "user-laptops" || value === "mobile-tablet-sources") && byodConnectionNote
            ? `Requested BYOD connection point: ${byodConnectionNote}. Confirm interface, reach, containment and installation details during design/site survey.`
            : "",
        ].filter(Boolean).join(" "),
      }));
    });

    const fixedSourcesExpected = sourceTypes.some((item) =>
      ["fixed-hdmi-sources", "mixed-hdmi-usbc", "all-source-types"].includes(item),
    );
    const sourceProfileOpen = sourceTypes.length === 0 || sourceTypes.includes("unknown-source-connectors");
    const capturedSourceQuantity = sourceDevices.reduce((total, device) => total + (device.signalRole === "destination" ? 0 : device.quantity), 0);
    const sourcePositionsToIdentify = Math.max(0, sourceCount - capturedSourceQuantity);
    // Counted sources remain visible as placeholders when the user has named
    // some device families but not the complete quantity. A family selection
    // must not imply that every input has already been identified.
    const addUnspecifiedSourcePositions = sourcePositionsToIdentify > 0;
    if (addUnspecifiedSourcePositions) {
      for (let index = 0; index < sourcePositionsToIdentify; index += 1) {
        // Preserve saved route IDs while numbering physical inputs consecutively.
        const legacyId = sourceDevices.length + index + 1;
        const position = capturedSourceQuantity + index + 1;
        sourceDevices.push(addDevice({
          id: `device-unconfirmed-source-${legacyId}`,
          name: fixedSourcesExpected
            ? `Fixed room source ${position} — model and connector to confirm`
            : `Unspecified source ${position} — type to confirm`,
          category: "source",
          locationId: sourceRackLocationId,
          quantity: 1,
          thirdParty: true,
          status: sourceProfileOpen ? "unknown" : "assumed",
          notes: "Planning placeholder only; confirm the source type, quantity, connector and physical location before product selection.",
        }));
      }
    }

  }

  if (generateRoomCamera) {
    sourceDevices.push(addDevice({
      id: "device-camera",
      name:
        ndiMultiCamera || ndiUcCamera
          ? "CAM-210-NDI-PTZ camera"
          : wiredPtz
            ? "CAM-420-PTZ camera"
            : ndiCamera
              ? "CAM-210-NDI-PTZ NDI camera"
            : ndiCameraSelected && cameraBridge.kind === "ndiUc"
              ? "Mixed cameras — confirm per-unit interfaces"
            : legacyCameraSourceSelected || (!cameraSelections.length && /ndi/.test(blob))
              ? "NDI / network camera"
              : "Room camera",
      category: "camera",
      locationId: ceiling?.id ?? front.id,
      quantity: cameraQuantity,
      manufacturer: cameraSku ? "WyreStorm" : undefined,
      sku: cameraSku,
      thirdParty: !cameraSku,
      status: cameraCountValue === "unknown-camera-count" ? "unknown" : "assumed",
      notes:
        cameraRequiredByUnifiedComms
          ? "Confirm camera count, framing, USB/HDMI/NDI output and whether a camera bridge is required."
          : undefined,
    }));
  }

  if (!sourceDevices.length) {
    sourceDevices.push(addDevice({
      id: "device-source-placeholder",
      name: "Customer source TBC",
      category: "source",
      locationId: table.id,
      quantity: 1,
      thirdParty: true,
      status: "unknown",
    }));
  }

  return {
    sourceDevices,
    unifiedCommsInactive,
    conferencingRequired,
    recordingRequired,
    liveStreamRequired,
    cameraDistributionRequired,
    microphonesOnlyRequired,
    cameraRequiredByUnifiedComms,
    cameraCountValue,
    cameraQuantity,
    multiCameraRequired,
    ndiMultiCamera,
    cameraBridge,
    explicitNoCamera,
  };
}
