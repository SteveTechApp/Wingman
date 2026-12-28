import { normaliseProjectTopology } from "./projectTopology";
import { projectTopologyMissingInformation, projectTopologyTechnicalChecks } from "./projectTopologyReview";
import { decisionForCapturedRoom } from "./roomBrief";

export type RoomRouteReview = "small-meeting" | "divisible-boardroom";

export function roomRouteReviewFor(templateId: unknown, answers?: Record<string, unknown>): RoomRouteReview | undefined {
  const decision = answers ? decisionForCapturedRoom(answers) : null;
  if (templateId === "corporate-boardroom-networkhd500" || decision?.archetype === "divisible-boardroom"
    || answers?.environment === "divisible" || [answers?.scale].flat().includes("divisible-room")) return "divisible-boardroom";
  if (templateId === "corporate-huddle-apollo" || decision?.archetype === "huddle-byod"
    || answers?.environment === "huddle") return "small-meeting";
  return undefined;
}

export function roomRouteReviewIssues(value: unknown, room: RoomRouteReview, conferencing = false): string[] {
  const topology = normaliseProjectTopology(value);
  const requirements = topology.signalRequirements ?? [];
  const carriesUsb = (path: (typeof requirements)[number]) => {
    if (!path.services.includes("usb-2") && !path.services.includes("usb-3")) return false;
    const peripheral = topology.devices.find(d => d.id === path.fromDeviceId);
    const host = topology.devices.find(d => d.id === path.toDeviceId);
    if (!peripheral || !host) return false;
    const usbPorts = (device: typeof host, source: boolean) => device.ports?.filter(p =>
      topology.connections.some(c => (source
        ? c.fromDeviceId === device.id && (c.fromUnit ?? 1) === path.fromUnit && c.fromPort === p.id
        : c.toDeviceId === device.id && (c.toUnit ?? 1) === path.toUnit && c.toPort === p.id)
        && c.services.some(s => s === "usb-2" || s === "usb-3"))).map(p => p.name).join(" ") ?? "";
    const names = usbPorts(peripheral, true);
    if (/touch|kvm/i.test(names) && !/camera|mic|conferenc/i.test(names)) return false;
    return /camera|video.?bar|webcam|microphone|speakerphone|conferenc|call peripheral/i
      .test([peripheral.category, peripheral.name, names].join(" "))
      && /host|laptop|computer|room pc|codec|desktop|macbook|notebook|byod/i
        .test([host.category, host.name, usbPorts(host, false)].join(" "));
  };
  const issues = projectTopologyMissingInformation(topology, { routesOnly: true });
  if (!requirements.some((requirement) => requirement.services.includes("video"))) {
    issues.push("Record the required video path from each presentation source to its intended display.");
  }
  if (conferencing && room === "small-meeting" && !requirements.some(carriesUsb)) {
    issues.push("Record the required USB path from the room conferencing peripherals to the active call host.");
  }
  if (room === "divisible-boardroom") {
    for (const state of ["open", "closed"] as const) {
      const modes = (topology.operatingModes ?? []).filter((mode) => mode.partitionState === state);
      if (!modes.length) issues.push(`Add an operating mode for the partition ${state}.`);
      for (const mode of modes) {
        const modePaths = requirements.filter(requirement =>
          !requirement.operatingModeIds?.length || requirement.operatingModeIds.includes(mode.id));
        const video = modePaths.filter(requirement => requirement.services.includes("video"));
        const destinations = new Set(video.map(path => JSON.stringify([path.toDeviceId, path.toUnit])));
        if (destinations.size < 2) {
          issues.push(`Record required presentation routes to displays in both halves in ${mode.name}.`);
        }
        const hosts = new Set(modePaths.filter(carriesUsb).map(path => JSON.stringify([path.toDeviceId, path.toUnit])));
        if (conferencing && hosts.size < (state === "closed" ? 2 : 1)) {
          issues.push(state === "closed"
            ? `Record a USB conferencing path to each half’s call host in ${mode.name}.`
            : `Record the USB conferencing path to the active call host in ${mode.name}.`);
        }
        if (state === "closed") {
          const isolated = new Set((topology.signalExclusions ?? []).filter(exclusion =>
            exclusion.operatingModeIds.includes(mode.id) && exclusion.services.includes("video"))
            .map(path => JSON.stringify([path.toDeviceId, path.toUnit])));
          if ([...destinations].filter(destination => isolated.has(destination)).length < 2) {
            issues.push(`Record cross-partition video paths that must remain isolated in both directions in ${mode.name}.`);
          }
        } else if (destinations.size >= 2 && !video.some(path => video.some(other =>
          path.fromDeviceId === other.fromDeviceId && path.fromUnit === other.fromUnit
          && (path.toDeviceId !== other.toDeviceId || path.toUnit !== other.toUnit)))) {
          issues.push(`Record which approved source can feed both halves in ${mode.name}.`);
        }
      }
    }
  }
  for (const check of projectTopologyTechnicalChecks(topology)) {
    if (check.status === "open") issues.push(check.title);
  }
  return issues;
}
