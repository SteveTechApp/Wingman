import type { GovernedProductPort, GovernedProductProfile } from "./governedProductTechnicalData";
import { validateUsbPath } from "../logic/usbPathValidator";
import type {
  ClassifiedTransport,
  ConnectionValidationCheck,
  RecommendedConnectionInput,
} from "./recommendedConnectionValidationTypes";
import { check, profileName } from "./recommendedConnectionValidationChecks";
import {
  describePort,
  isUsbPort,
  portDirection,
  portFamilies,
  portText,
  profileRole,
} from "./recommendedConnectionValidationPorts";
import { list, lower, text, unique } from "./recommendedConnectionValidationValues";

type UsbFacts = {
  ports: GovernedProductPort[];
  evidenceLines: string[];
  hasUsb: boolean;
  usb3: boolean;
  hostRole: boolean;
  deviceRole: boolean;
};

function requiresUsb3(services: readonly string[], transport: string, usbStandard?: string): boolean {
  return services.some((service) => /usb-?3\b|usb\s*3\b/i.test(service))
    || /usb-?3\b|usb\s*3\b/i.test(transport)
    || /usb\s*3\b/i.test(usbStandard ?? "");
}

function usbPorts(profile: GovernedProductProfile | undefined): GovernedProductPort[] {
  if (!profile) return [];
  return profile.ports.filter((port) =>
    isUsbPort(port)
    || /usb.*(?:host|device|data|hid|uvc|webcam|charging)|(?:host|device).*usb/i.test(portText(port)));
}

export function usbFacts(profile: GovernedProductProfile | undefined): UsbFacts {
  if (!profile) {
    return { ports: [], evidenceLines: [], hasUsb: false, usb3: false, hostRole: false, deviceRole: false };
  }
  const ports = usbPorts(profile);
  const portLines = ports.map((port) => `${text(port.connector)} ${text(port.detail)} ${text(port.direction)}`);
  const evidenceLines = unique([
    ...list(profile.usb),
    ...list(profile.transport).filter((line) => /usb|kvm/i.test(line)),
    ...portLines,
  ]);
  const usbEvidenceText = [
    ...list(profile.usb),
    ...list(profile.transport).filter((line) => /usb/i.test(line)),
    ...portLines,
  ].join(" ");
  const hasUsb = ports.length > 0 || list(profile.usb).some((line) => /usb|kvm|type\s*[ab]/i.test(line));
  const usb3 = /\busb\s*3(?:\.[0-9x]+)?\b|usb-3\b|\b5\s*gb(?:ps|\/s)\b|\b10\s*gb(?:ps|\/s)\b|superspeed/i.test(usbEvidenceText);
  const role = profileRole(profile);
  const cameraLike = /camera|microphone|speakerphone|uc\b|capture/.test(role);
  const usbProfileText = list(profile.usb).join(" ");
  const hostFacingRole = !cameraLike
    && /\b(?:switcher|switching|matrix|presentation|encoder|transmitter)\b/.test(role)
    && !/\bdecoder\b|\breceiver\b/.test(role);
  const hostRole = ports.some((port) => {
    const detailAndConnector = lower(`${port.connector ?? ""} ${port.detail ?? ""}`);
    if (/\bhost\b|host-computer|assignable usb hosts?|upstream host/.test(detailAndConnector)) return true;
    if (cameraLike) return false;
    return /type\s*b\b|usb[\s-]?b\b|\busb b\b/.test(detailAndConnector)
      || (lower(port.connector) === "usb" && /tx:.*host|usb host/i.test(lower(port.detail)));
  }) || /\bhost\b|host-computer|assignable usb hosts?/i.test(usbProfileText)
    || (hostFacingRole && ports.some((port) => portFamilies(port).has("usb-c") && portDirection(port) === "input"));
  const deviceRole = ports.some((port) => {
    const detailAndConnector = lower(`${port.connector ?? ""} ${port.detail ?? ""}`);
    return /\bdevice\b|\btype\s*a\b|usb[\s-]?a\b|\busb a\b|\bhid\b|\bperipheral\b|\buvc\b|\bwebcam\b|\bcamera\b|\bspeakerphone\b|\btouch\b/.test(detailAndConnector);
  }) || /\bdevice\b|\bperipheral\b|\bhid\b|\buvc\b/i.test(list(profile.usb).join(" "));
  const effectiveDeviceRole = deviceRole || /\b(?:camera|microphone|speakerphone|uc room product)\b/i.test(role);
  return { ports, evidenceLines, hasUsb, usb3, hostRole, deviceRole: effectiveDeviceRole };
}

export function buildUsbCheck(
  input: RecommendedConnectionInput,
  transport: ClassifiedTransport,
  usbRequired: boolean,
  fromProfile: GovernedProductProfile | undefined,
  toProfile: GovernedProductProfile | undefined,
  mode: "link" | "kit",
): ConnectionValidationCheck {
  const services = input.services ?? [];
  if (!usbRequired) {
    return check("usb", "pass", "usb-not-requested", "No USB service is requested on this connection.");
  }
  const fromSku = input.fromSku;
  const toSku = input.toSku;
  const fromFacts = usbFacts(fromProfile);
  const toFacts = mode === "kit" ? fromFacts : usbFacts(toProfile);
  const evidence = [
    ...(fromProfile ? fromFacts.ports.slice(0, 4).map((port) => `${fromSku}: ${describePort(port)}`) : []),
    ...(mode === "kit" ? [] : (toProfile ? toFacts.ports.slice(0, 4).map((port) => `${toSku}: ${describePort(port)}`) : [])),
  ];
  if (!fromProfile && !toProfile) {
    return check("usb", "warning", "usb-profile-missing", "No governed product profile is available to check the USB path.");
  }
  const usb3Requested = requiresUsb3(services, input.transport ?? "", input.usbStandard)
    || (transport.kind === "usb" && transport.generation3);
  const governedEndpoints = [
    ...(fromProfile ? [{ sku: fromSku, facts: fromFacts }] : []),
    ...(mode === "kit" || !toProfile ? [] : [{ sku: toSku, facts: toFacts }]),
  ];
  const missingUsb = governedEndpoints.filter((endpoint) => !endpoint.facts.hasUsb);
  if (missingUsb.length) {
    return check(
      "usb",
      "blocker",
      "usb-endpoint-missing",
      `USB path is not proven: ${missingUsb.map((endpoint) => profileName(endpoint.sku)).join(" and ")} ${missingUsb.length === 1 ? "has" : "have"} no governed USB port for this connection.`,
      evidence,
      missingUsb[0].sku,
    );
  }
  if (mode === "link" && (!fromProfile || !toProfile)) {
    const missing = !fromProfile ? (fromSku ?? "source") : (toSku ?? "destination");
    return check(
      "usb",
      "warning",
      "usb-endpoint-unverified",
      `USB path includes an ungoverned endpoint (${missing}); confirm its USB host/device role and generation.`,
      evidence,
    );
  }
  const carriesUsb = (() => {
    if (transport.kind === "hdbaset" || transport.kind === "av-over-ip" || transport.kind === "usb" || transport.kind === "usb-c") return true;
    if (transport.kind === "ethernet" || transport.kind === "fibre") {
      return governedEndpoints.every((endpoint) =>
        endpoint.facts.hasUsb && endpoint.facts.evidenceLines.some((line) => /\busb\b|kvm/i.test(line)));
    }
    if (transport.kind === "unknown") return true;
    return false;
  })();
  if (transport.kind !== "unknown" && !carriesUsb) {
    return check(
      "usb",
      "blocker",
      "usb-transport-unsupported",
      `The governed ${transport.raw || transport.kind} connection does not carry USB; use an HDBaseT, USB or AV-over-IP USB path.`,
      evidence,
    );
  }
  if (usb3Requested) {
    const notUsb3 = governedEndpoints.filter((endpoint) => !endpoint.facts.usb3);
    if (notUsb3.length) {
      return check(
        "usb",
        "blocker",
        "usb3-not-proven",
        `USB 3.x is requested, but ${notUsb3.map((endpoint) => profileName(endpoint.sku)).join(" and ")} has no governed USB 3.x evidence.`,
        evidence,
        notUsb3[0].sku,
      );
    }
  }
  const hasHost = governedEndpoints.some((endpoint) => endpoint.facts.hostRole);
  const hasDevice = governedEndpoints.some((endpoint) => endpoint.facts.deviceRole);
  if (mode === "kit") {
    if (!hasHost || !hasDevice) {
      return check(
        "usb",
        "blocker",
        "usb-roles-unproven",
        `The governed kit USB ports do not prove both a host-side connection and device-side outputs${!hasHost ? " (missing host port)" : ""}${!hasDevice ? " (missing device port)" : ""}.`,
        evidence,
        fromSku,
      );
    }
  } else if (governedEndpoints.length >= 2 && (!hasHost || !hasDevice)) {
    return check(
      "usb",
      "blocker",
      "usb-roles-unproven",
      `The USB path does not prove both a host-side connection and device-side endpoints${!hasHost ? " (missing host port)" : ""}${!hasDevice ? " (missing device port)" : ""}.`,
      evidence,
    );
  }
  {
    const path = [
      ...(fromSku ? [{ sku: fromSku }] : []),
      ...(mode === "link" && toSku && toSku !== fromSku ? [{ sku: toSku }] : []),
    ];
    if (path.length) {
      const usbResult = validateUsbPath({
        path,
        requestedUsbStandard: usb3Requested ? "USB 3.0" : "USB 2.0",
        includesHdBaseT: transport.kind === "hdbaset",
        strictWyreStormUsbSupport: false,
      });
      const externalBlockers = usbResult.blockers.filter(Boolean);
      if (externalBlockers.length) {
        return check(
          "usb",
          "blocker",
          "usb-path-rule",
          externalBlockers.join(" "),
          [...evidence, ...usbResult.warnings.slice(0, 2)],
        );
      }
      const ruleWarnings = usbResult.warnings.filter((line) =>
        !/hdbt|hdbaset path detected/i.test(line) && !/not in the USB rules table/i.test(line));
      if (ruleWarnings.length) {
        return check(
          "usb",
          "warning",
          "usb-path-review",
          ruleWarnings.slice(0, 2).join(" "),
          evidence,
        );
      }
    }
  }
  return check(
    "usb",
    "pass",
    "usb-path-verified",
    `Governed USB ports prove a ${usb3Requested ? "USB 3.x" : "USB 2.0"} path with host and device-side connections.`,
    evidence,
  );
}
