import { getGovernedTechnicalProfile, type GovernedProductPort, type GovernedProductProfile } from "./governedProductTechnicalData";
import { isDocumentedExtenderKit } from "./avExtenderModes";
import type {
  ConnectionCheckStatus,
  ConnectionPortChoice,
  ConnectionValidationCheck,
  ConnectionValidationDimension,
  ConnectionValidationResult,
  ConnectionValidationStatus,
  RecommendedConnectionInput,
} from "./recommendedConnectionValidationTypes";
import { check, profileName, unknownProfileChecks } from "./recommendedConnectionValidationChecks";
import {
  describePort,
  directionAllows,
  hasUsbService,
  hasVideoService,
  isNetworkPort,
  isUsbPort,
  portConnectorLabel,
  portDirection,
  portFamilies,
  portText,
  profileRole,
} from "./recommendedConnectionValidationPorts";
import { list, lower, text, unique } from "./recommendedConnectionValidationValues";
import {
  avoipSeries,
  classifyTransport,
  portSupportsTransport,
  profileHdBaseT3,
  profileSupportsFibreMode,
  profileSupportsKind,
  selectPort,
} from "./recommendedConnectionValidationTransport";
import { buildReachCheck } from "./recommendedConnectionValidationReach";
import { buildPowerCheck } from "./recommendedConnectionValidationPower";
import { buildUsbCheck, usbFacts } from "./recommendedConnectionValidationUsb";

function portFromChoice(choice: ConnectionPortChoice | undefined): GovernedProductPort | undefined {
  if (!choice || choice.missing) return undefined;
  return {
    ...(choice.connector ? { connector: choice.connector } : {}),
    ...(choice.direction ? { direction: choice.direction } : {}),
    ...(choice.name ? { detail: choice.name } : {}),
  };
}

function connectorsCompatible(left: GovernedProductPort, right: GovernedProductPort): boolean {
  const leftFamilies = portFamilies(left);
  const rightFamilies = portFamilies(right);
  if (!leftFamilies.size || !rightFamilies.size) {
    const leftConnector = lower(left.connector);
    return Boolean(leftConnector) && leftConnector === lower(right.connector);
  }
  const shared = [...leftFamilies].filter((family) => rightFamilies.has(family));
  if (!shared.length) return false;
  const usbSubfamilies = ["usb-a", "usb-b", "usb-c"];
  const hasSpecificUsb = (families: Set<string>) => usbSubfamilies.some((family) => families.has(family));
  if (hasSpecificUsb(leftFamilies) || hasSpecificUsb(rightFamilies)) {
    return shared.some((family) => usbSubfamilies.includes(family));
  }
  return true;
}

function validateKitConnection(
  input: RecommendedConnectionInput,
  fromProfile: GovernedProductProfile | undefined,
  toProfile: GovernedProductProfile | undefined,
): ConnectionValidationCheck[] {
  const services = input.services ?? [];
  const usbRequired = hasUsbService(services) || /^usb/.test(lower(input.transport));
  const transport = classifyTransport(input.transport, services);
  const sku = input.fromSku;
  if (!fromProfile) {
    const missing = [sku ?? "kit"];
    return [
      unknownProfileChecks("connector", missing, "connector-profile-missing"),
      unknownProfileChecks("direction", missing, "direction-profile-missing"),
      unknownProfileChecks("transport", missing, "transport-profile-missing"),
      ...["reach", "power", "usb"].map((dimension) => unknownProfileChecks(dimension as ConnectionValidationDimension, missing, `${dimension}-profile-missing`)),
    ];
  }
  const documentedKit = isDocumentedExtenderKit(text(sku).toUpperCase());
  const videoPorts = fromProfile.ports.filter((port) => {
    const families = portFamilies(port);
    const category = lower(port.category);
    // Some kit tables group both ends in one row, e.g. "1x HDMI (TX), 1x HDBaseT (RX)".
    // Count an explicit socket only for the kit, never a passing reference to HDMI.
    const groupedHdmi = category === "video" && /(?:^|,)\s*[1-9]\d*\s*[x×]\s*HDMI\s*\((?:TX|RX)\)/i.test(text(port.detail));
    return (category === "video" || category === "usb") && (groupedHdmi || families.has("hdmi") || families.has("displayport") || families.has("usb-c"));
  });
  const inputPort = videoPorts.find((port) => portDirection(port) === "input");
  const outputPort = videoPorts.find((port) => portDirection(port) === "output");
  const linkMatches = selectPort(fromProfile, "from", transport, services, { allowUndefinedDirection: true });
  const linkPort = linkMatches.best;
  // Explicit topology ports name the connection-facing side of the kit. Keep
  // the profile role ports for end-to-end proof, but reject a chosen port that
  // is missing, flows the wrong way, or does not fit that side of the kit.
  const kitFacesSource = input.kitEndpoint !== "to";
  const kitFacingPorts = fromProfile.ports.filter((port) => {
    const direction = portDirection(port);
    if (direction !== "bidirectional" && direction !== (kitFacesSource ? "output" : "input")) return false;
    if (hasVideoService(services) && videoPorts.includes(port)) return true;
    if (!hasVideoService(services) && usbRequired && isUsbPort(port)) return true;
    return portSupportsTransport(port, fromProfile, transport, services) > 0;
  });
  const kitConnectorPorts = kitFacingPorts.length ? kitFacingPorts : fromProfile.ports;
  const kitFacingConnectorLabel = unique(kitConnectorPorts.map((port) => text(port.connector) || "unnamed connector")).join(", ");
  const sourcePortSubject = kitFacesSource ? `${profileName(sku)} source port` : "Selected source port";
  const receivingPortSubject = kitFacesSource ? "Selected receiving port" : `${profileName(sku)} receiving port`;
  const explicitFrom = Boolean(input.fromPort);
  const explicitTo = Boolean(input.toPort);
  const fromChoice = explicitFrom ? portFromChoice(input.fromPort) : undefined;
  const toChoice = explicitTo ? portFromChoice(input.toPort) : undefined;
  const explicitConnectorProblems: string[] = [];
  if (input.fromPort?.missing) {
    explicitConnectorProblems.push(`${sourcePortSubject} ${input.fromPort.id ?? "unknown"} is not declared on the source device`);
  } else if (fromChoice && kitConnectorPorts.length && !kitConnectorPorts.some((port) => connectorsCompatible(fromChoice, port))) {
    explicitConnectorProblems.push(`${sourcePortSubject} ${describePort(fromChoice)} does not match a governed kit connector (${kitFacingConnectorLabel})`);
  }
  if (input.toPort?.missing) {
    explicitConnectorProblems.push(`${receivingPortSubject} ${input.toPort.id ?? "unknown"} is not declared on the receiving device`);
  } else if (toChoice && kitConnectorPorts.length && !kitConnectorPorts.some((port) => connectorsCompatible(toChoice, port))) {
    explicitConnectorProblems.push(`${receivingPortSubject} ${describePort(toChoice)} does not match a governed kit connector (${kitFacingConnectorLabel})`);
  }
  if (fromChoice && toChoice && !connectorsCompatible(fromChoice, toChoice)) {
    explicitConnectorProblems.push(`connector type mismatch: ${text(fromChoice.connector) || "source connector"} → ${text(toChoice.connector) || "receiving connector"}`);
  }
  const missingConnectorParts: string[] = [];
  if (hasVideoService(services) && !inputPort) missingConnectorParts.push("video input");
  if (hasVideoService(services) && !outputPort) missingConnectorParts.push("video output");
  if (["hdbaset", "fibre", "av-over-ip", "ethernet", "dante"].includes(transport.kind) && !linkPort) {
    missingConnectorParts.push(`${transport.raw || transport.kind} link port`);
  }
  // A documented extender kit can have incomplete port rows in the governed
  // profile. Keep a source input finding as a review warning when only the
  // display-side or link row is absent; a wholly missing video path stays blocked.
  const connectorIncomplete = explicitConnectorProblems.length === 0 && documentedKit && Boolean(inputPort) && missingConnectorParts.length > 0;
  const connectorStatus: ConnectionCheckStatus = explicitConnectorProblems.length || missingConnectorParts.length ? (connectorIncomplete ? "warning" : "blocker") : "pass";
  const connector = check(
    "connector",
    connectorStatus,
    explicitConnectorProblems.length ? "connector-mismatch" : (missingConnectorParts.length ? (connectorIncomplete ? "kit-connector-incomplete" : "kit-connector-missing") : "connector-match"),
    explicitConnectorProblems.length
      ? `Governed kit connector check failed: ${explicitConnectorProblems.join("; ")}.`
      : (missingConnectorParts.length
        ? (connectorIncomplete
          ? `The governed kit profile for ${profileName(sku)} omits ${missingConnectorParts.join(" or ")}; the documented extender mode is used for this kit.`
          : `The governed kit profile for ${profileName(sku)} does not record ${missingConnectorParts.join(" or ")}.`)
        : `Governed kit ports provide ${inputPort ? describePort(inputPort) : "source side"} → ${outputPort ? describePort(outputPort) : "display side"}${linkPort ? ` over ${describePort(linkPort)}` : ""}.`),
    [
      ...(fromChoice ? [`${sku} selected source: ${describePort(fromChoice)}`] : []),
      ...(explicitFrom && !fromChoice ? [`${sku} selected source: ${input.fromPort?.id ?? "unknown"} (not declared)`] : []),
      ...(toChoice ? [`${sku} selected receiving: ${describePort(toChoice)}`] : []),
      ...(explicitTo && !toChoice ? [`${sku} selected receiving: ${input.toPort?.id ?? "unknown"} (not declared)`] : []),
      ...(inputPort ? [`${sku} input: ${describePort(inputPort)}`] : []),
      ...(outputPort ? [`${sku} output: ${describePort(outputPort)}`] : []),
      ...(linkPort ? [`${sku} link: ${describePort(linkPort)}`] : []),
    ],
    (explicitConnectorProblems.length || (missingConnectorParts.length && !connectorIncomplete)) ? sku : undefined,
  );
  const linkDirectionalOk = !linkPort
    || !["hdbaset", "fibre"].includes(transport.kind)
    || portDirection(linkPort) === "bidirectional"
    || fromProfile.ports.some((port) => portSupportsTransport(port, fromProfile, transport, services) >= 7 && portDirection(port) === "output")
    && fromProfile.ports.some((port) => portSupportsTransport(port, fromProfile, transport, services) >= 7 && portDirection(port) === "input");
  const explicitDirectionProblem = explicitFrom && fromChoice && !directionAllows(fromChoice, "from")
    ? {
        code: "direction-source-input",
        message: `${sourcePortSubject} ${describePort(fromChoice)} is recorded as ${text(fromChoice.direction) || "unspecified"}, not an output; the signal cannot flow from the source side.`,
      }
    : explicitTo && toChoice && !directionAllows(toChoice, "to")
      ? {
          code: "direction-destination-output",
          message: `${receivingPortSubject} ${describePort(toChoice)} is recorded as ${text(toChoice.direction) || "unspecified"}, not an input; the signal cannot flow to the receiving side.`,
        }
      : undefined;
  const directionOk = !explicitDirectionProblem
    && (!hasVideoService(services) || (Boolean(inputPort) && Boolean(outputPort)))
    && linkDirectionalOk;
  const directionIncomplete = !explicitDirectionProblem && !directionOk && documentedKit && Boolean(inputPort) && !outputPort;
  const direction = check(
    "direction",
    explicitDirectionProblem ? "blocker" : directionOk ? "pass" : (directionIncomplete ? "warning" : "blocker"),
    explicitDirectionProblem?.code ?? (directionOk ? "direction-match" : (directionIncomplete ? "direction-port-incomplete" : "direction-mismatch")),
    explicitDirectionProblem?.message ?? (directionOk
      ? `The kit routes source input (${inputPort ? describePort(inputPort) : "not required"}) to display output (${outputPort ? describePort(outputPort) : "not required"}).`
      : (directionIncomplete
        ? `The governed kit profile for ${profileName(sku)} records the source input but omits the display output row; the documented extender mode proves the TX-to-RX path.`
        : `The governed kit ports do not prove a source-to-display direction${linkPort ? ` across ${describePort(linkPort)}` : ""}.`)),
    [
      ...(fromChoice ? [`${sku} selected source: ${describePort(fromChoice)}`] : []),
      ...(toChoice ? [`${sku} selected receiving: ${describePort(toChoice)}`] : []),
      ...(inputPort ? [`${sku}: ${describePort(inputPort)}`] : []),
      ...(outputPort ? [`${sku}: ${describePort(outputPort)}`] : []),
      ...(linkPort ? [`${sku}: ${describePort(linkPort)}`] : []),
    ],
    explicitDirectionProblem || (!directionOk && !directionIncomplete) ? sku : undefined,
  );
  const fibreModeOk = !transport.fibreMode || profileSupportsFibreMode(fromProfile, transport.fibreMode);
  const baseTransportSupported = transport.kind === "unknown" ? true : profileSupportsKind(fromProfile, transport.kind);
  const supportsTransport = baseTransportSupported && fibreModeOk;
  const hdbt3Ok = transport.generation3 ? profileHdBaseT3(fromProfile) || Boolean(linkPort && /3(?:\.0)?/.test(portText(linkPort))) : true;
  const transportCheck = check(
    "transport",
    transport.kind === "unknown"
      ? "warning"
      : !supportsTransport || !hdbt3Ok
        ? "blocker"
        : "pass",
    transport.kind === "unknown" ? "transport-unconfirmed" : !supportsTransport || !hdbt3Ok ? "transport-mismatch" : "transport-match",
    transport.kind === "unknown"
      ? "The connection transport is not confirmed, so kit transport compatibility could not be verified."
      : !baseTransportSupported
        ? `${profileName(sku)} does not declare ${transport.raw || transport.kind} transport in its governed profile.`
        : !fibreModeOk
          ? `${profileName(sku)} does not declare ${transport.fibreMode === "sm" ? "single-mode" : "multimode"} fibre transport in its governed profile.`
          : !hdbt3Ok
            ? `${profileName(sku)} does not prove HDBaseT 3.0 transport in its governed profile.`
            : `Governed kit profile supports ${transport.raw || transport.kind} transport.`,
    [list(fromProfile.transport).join("; "), ...(linkPort ? [`${sku}: ${describePort(linkPort)}`] : [])].filter(Boolean),
    !supportsTransport || !hdbt3Ok ? sku : undefined,
  );
  const reach = buildReachCheck(input, transport, usbRequired, fromProfile, toProfile, linkPort, undefined, "kit");
  const power = buildPowerCheck(input, transport, fromProfile, toProfile, "kit");
  const usb = buildUsbCheck(input, transport, usbRequired, fromProfile, toProfile, "kit");
  return [connector, direction, transportCheck, reach, power, usb];
}

function validateLinkConnection(
  input: RecommendedConnectionInput,
  fromProfile: GovernedProductProfile | undefined,
  toProfile: GovernedProductProfile | undefined,
): ConnectionValidationCheck[] {
  const services = input.services ?? [];
  const usbRequired = hasUsbService(services) || /^usb/.test(lower(input.transport));
  const transport = classifyTransport(input.transport, services);
  const fromSku = input.fromSku;
  const toSku = input.toSku;
  const governedFrom = Boolean(fromProfile);
  const governedTo = Boolean(toProfile);
  const explicitFrom = Boolean(input.fromPort);
  const explicitTo = Boolean(input.toPort);
  const fromSelection = explicitFrom ? undefined : selectPort(fromProfile, "from", transport, services, { allowUndefinedDirection: transport.kind === "av-over-ip" || transport.kind === "ethernet" || transport.kind === "dante" });
  const toSelection = explicitTo ? undefined : selectPort(toProfile, "to", transport, services, { allowUndefinedDirection: transport.kind === "av-over-ip" || transport.kind === "ethernet" || transport.kind === "dante" });
  const fromPort = explicitFrom ? portFromChoice(input.fromPort) : fromSelection?.best;
  const toPort = explicitTo ? portFromChoice(input.toPort) : toSelection?.best;
  if (!governedFrom && !governedTo) {
    const checks: ConnectionValidationCheck[] = [
      unknownProfileChecks("connector", unique([fromSku ?? "source", toSku ?? "destination"]), "connector-profile-missing"),
      unknownProfileChecks("direction", unique([fromSku ?? "source", toSku ?? "destination"]), "direction-profile-missing"),
      unknownProfileChecks("transport", unique([fromSku ?? "source", toSku ?? "destination"]), "transport-profile-missing"),
    ];
    return [
      ...checks,
      buildReachCheck(input, transport, usbRequired, fromProfile, toProfile, fromPort, toPort, "link"),
      buildPowerCheck(input, transport, fromProfile, toProfile, "link"),
      buildUsbCheck(input, transport, usbRequired, fromProfile, toProfile, "link"),
    ];
  }
  const connectorEvidence: string[] = [
    ...(fromPort ? [`${profileName(fromSku)}: ${describePort(fromPort)}`] : []),
    ...(toPort ? [`${profileName(toSku)}: ${describePort(toPort)}`] : []),
  ];
  let connector: ConnectionValidationCheck;
  if (transport.kind === "unknown") {
    connector = check(
      "connector",
      "warning",
      "connector-unconfirmed",
      "The connection transport is not confirmed, so connector compatibility could not be verified from governed ports.",
      connectorEvidence,
    );
  } else {
    const problems: string[] = [];
    let offendingSku: string | undefined;
    if (input.fromPort?.missing) {
      problems.push(`${profileName(fromSku)} selected port ${input.fromPort.id ?? "unknown"} is not declared on the source device`);
      offendingSku = fromSku;
    } else if (governedFrom && !fromPort) {
      problems.push(`${profileName(fromSku)} has no governed ${transport.raw || transport.kind} port (recorded: ${portConnectorLabel(fromProfile?.ports ?? [])})`);
      offendingSku = fromSku;
    }
    if (input.toPort?.missing) {
      problems.push(`${profileName(toSku)} selected port ${input.toPort.id ?? "unknown"} is not declared on the receiving device`);
      offendingSku = offendingSku ?? toSku;
    } else if (governedTo && !toPort) {
      problems.push(`${profileName(toSku)} has no governed ${transport.raw || transport.kind} port (recorded: ${portConnectorLabel(toProfile?.ports ?? [])})`);
      offendingSku = offendingSku ?? toSku;
    }
    if (!input.fromPort?.missing && explicitFrom && fromPort && !toPort && portSupportsTransport(fromPort, fromProfile, transport, services) === 0) {
      problems.push(`${profileName(fromSku)} selected port ${describePort(fromPort)} does not support the requested ${transport.raw || transport.kind} connection`);
      offendingSku = offendingSku ?? fromSku;
    }
    if (!input.toPort?.missing && explicitTo && toPort && !fromPort && portSupportsTransport(toPort, toProfile, transport, services) === 0) {
      problems.push(`${profileName(toSku)} selected port ${describePort(toPort)} does not support the requested ${transport.raw || transport.kind} connection`);
      offendingSku = offendingSku ?? toSku;
    }
    if (governedFrom && !governedTo && fromPort && !directionAllows(fromPort, "from")) {
      problems.push(`${profileName(fromSku)} port ${describePort(fromPort)} is not a governed output for this connection`);
      offendingSku = fromSku;
    }
    if (!governedFrom && governedTo && toPort && !directionAllows(toPort, "to")) {
      problems.push(`${profileName(toSku)} port ${describePort(toPort)} is not a governed input for this connection`);
      offendingSku = toSku;
    }
    if (fromPort && toPort) {
      const fromFamilies = portFamilies(fromPort);
      const toFamilies = portFamilies(toPort);
      const familyCompatible = (() => {
        if (transport.kind === "hdmi") return fromFamilies.has("hdmi") && toFamilies.has("hdmi");
        if (transport.kind === "displayport") {
          const fromOk = fromFamilies.has("displayport") || (fromFamilies.has("usb-c") && /\bdp\b|displayport|alt-mode/.test(portText(fromPort)));
          const toOk = toFamilies.has("displayport") || (toFamilies.has("usb-c") && /\bdp\b|displayport|alt-mode/.test(portText(toPort)));
          return fromOk && toOk;
        }
        if (transport.kind === "usb-c") return fromFamilies.has("usb-c") && toFamilies.has("usb-c");
        if (transport.kind === "hdbaset") {
          return (fromFamilies.has("hdbaset") || fromFamilies.has("rj45")) && (toFamilies.has("hdbaset") || toFamilies.has("rj45"));
        }
        if (transport.kind === "fibre") {
          return (fromFamilies.has("sfp") || /fibre|fiber/.test(portText(fromPort)))
            && (toFamilies.has("sfp") || /fibre|fiber/.test(portText(toPort)));
        }
        if (["av-over-ip", "ethernet", "dante"].includes(transport.kind)) return isNetworkPort(fromPort) && isNetworkPort(toPort);
        if (transport.kind === "usb") return isUsbPort(fromPort) && isUsbPort(toPort);
        if (transport.kind === "rs232") return fromFamilies.has("rs232") && toFamilies.has("rs232");
        if (transport.kind === "ir") return fromFamilies.has("ir") && toFamilies.has("ir");
        if (transport.kind === "analog-audio") return fromFamilies.has("audio") && toFamilies.has("audio");
        return false;
      })();
      if (!familyCompatible) {
        problems.push(`connector type mismatch: ${text(fromPort.connector)} → ${text(toPort.connector)}`);
        offendingSku = offendingSku ?? fromSku;
      }
      if (["av-over-ip", "ethernet", "dante"].includes(transport.kind)
        && fromFamilies.has("rj45") !== toFamilies.has("rj45")) {
        connector = check(
          "connector",
          problems.length ? "blocker" : "warning",
          problems.length ? "connector-mismatch" : "connector-media-review",
          problems.length
            ? `Governed connector check failed: ${problems.join("; ")}.`
            : `Governed network connectors differ (${text(fromPort.connector)} → ${text(toPort.connector)}); confirm the switch/media conversion between copper and fibre.`,
          connectorEvidence,
          problems.length ? offendingSku : undefined,
        );
      } else {
        connector = check(
          "connector",
          problems.length ? "blocker" : "pass",
          problems.length ? "connector-mismatch" : "connector-match",
          problems.length
            ? `Governed connector check failed: ${problems.join("; ")}.`
            : `Governed connectors match: ${describePort(fromPort)} → ${describePort(toPort)}.`,
          connectorEvidence,
          problems.length ? offendingSku : undefined,
        );
      }
    } else {
      connector = check(
        "connector",
        problems.length ? "blocker" : "pass",
        problems.length ? "connector-missing" : "connector-match",
        problems.length
          ? `Governed connector check failed: ${problems.join("; ")}.`
          : `The governed endpoint records a compatible ${transport.raw || transport.kind} port.`,
        connectorEvidence,
        problems.length ? offendingSku : undefined,
      );
    }
  }
  // Direction: direct signal ports must flow output → input. AV-over-IP and
  // network links are link interfaces, so direction is proven by producer and
  // consumer roles. USB paths are checked by host/device roles in the USB check.
  let direction: ConnectionValidationCheck;
  if (transport.kind === "unknown") {
    direction = check("direction", "warning", "direction-unconfirmed", "The connection transport is not confirmed, so signal direction could not be verified.", connectorEvidence);
  } else if (explicitFrom && fromPort && !directionAllows(fromPort, "from")) {
    direction = check(
      "direction",
      "blocker",
      "direction-source-input",
      `${profileName(fromSku)} port ${describePort(fromPort)} is recorded as ${text(fromPort.direction) || "unspecified"}, not an output; the signal cannot flow into ${profileName(toSku)}.`,
      connectorEvidence,
      fromSku,
    );
  } else if (explicitTo && toPort && !directionAllows(toPort, "to")) {
    direction = check(
      "direction",
      "blocker",
      "direction-destination-output",
      `${profileName(toSku)} port ${describePort(toPort)} is recorded as ${text(toPort.direction) || "unspecified"}, not an input; the signal cannot flow from ${profileName(fromSku)}.`,
      connectorEvidence,
      toSku,
    );
  } else if (transport.kind === "av-over-ip" || transport.kind === "ethernet" || transport.kind === "dante") {
    const fromRole = profileRole(fromProfile);
    const toRole = profileRole(toProfile);
    const fromProducer = /encoder|transmitter|transceiver|matrix|switcher|processor|splitter|source|presentation|wireless/.test(fromRole) && !/\bdecoder\b|\breceiver\b/.test(fromRole);
    const toConsumer = /decoder|receiver|multiview|processor|display|destination/.test(toRole) && !/\bencoder\b|\btransmitter\b/.test(toRole);
    const fromConsumerOnly = /\bdecoder\b|\breceiver\b/.test(fromRole) && !fromProducer;
    const toProducerOnly = /\bencoder\b|\btransmitter\b/.test(toRole) && !toConsumer;
    const roleEvidence = [
      fromProfile ? `${profileName(fromSku)} governed role: ${text(fromProfile.role) || "not stated"}` : "",
      toProfile ? `${profileName(toSku)} governed role: ${text(toProfile.role) || "not stated"}` : "",
    ].filter(Boolean);
    if (governedFrom && governedTo && (fromConsumerOnly || toProducerOnly)) {
      direction = check(
        "direction",
        "blocker",
        "direction-role-reversed",
        `Governed direction is reversed: ${fromConsumerOnly ? `${profileName(fromSku)} is a receive-side product` : `${profileName(toSku)} is a transmit-side product`}.`,
        roleEvidence,
        fromConsumerOnly ? fromSku : toSku,
      );
    } else if (governedFrom && governedTo && fromProducer && toConsumer) {
      direction = check(
        "direction",
        "pass",
        "direction-match",
        `Governed roles prove producer → consumer direction (${text(fromProfile?.role) || "source"} → ${text(toProfile?.role) || "destination"}).`,
        roleEvidence,
      );
    } else if (governedFrom && !governedTo) {
      direction = check("direction", fromPort && directionAllows(fromPort, "from") ? "pass" : "warning", "direction-unconfirmed", `The governed source port is recorded as ${text(fromPort?.direction) || "direction unknown"}; the receiving endpoint is not governed.`, roleEvidence);
    } else if (!governedFrom && governedTo) {
      direction = check("direction", toPort && directionAllows(toPort, "to") ? "pass" : "warning", "direction-unconfirmed", `The governed receiving port is recorded as ${text(toPort?.direction) || "direction unknown"}; the source endpoint is not governed.`, roleEvidence);
    } else {
      direction = check(
        "direction",
        "warning",
        "direction-unconfirmed",
        "Governed roles do not clearly prove producer → consumer direction for this network link; confirm the source and display endpoints.",
        roleEvidence,
      );
    }
  } else if (transport.kind === "usb") {
    const fromUsb = usbFacts(fromProfile);
    const toUsb = usbFacts(toProfile);
    const hostOk = fromUsb.hostRole || toUsb.hostRole || (!governedFrom || !governedTo);
    const deviceOk = toUsb.deviceRole || fromUsb.deviceRole || (!governedFrom || !governedTo);
    direction = check(
      "direction",
      hostOk && deviceOk ? "pass" : "blocker",
      hostOk && deviceOk ? "direction-match" : "direction-usb-roles",
      hostOk && deviceOk
        ? "Governed USB host and device roles allow the requested connection direction."
        : `The governed USB ports do not prove a host → device connection direction${!hostOk ? " (missing host port)" : ""}${!deviceOk ? " (missing device port)" : ""}.`,
      connectorEvidence,
    );
  } else if (governedFrom && fromPort && !directionAllows(fromPort, "from")) {
    direction = check(
      "direction",
      "blocker",
      "direction-source-input",
      `${profileName(fromSku)} port ${describePort(fromPort)} is governed as ${text(fromPort.direction) || "unspecified"}, not an output; the signal cannot flow into ${profileName(toSku)}.`,
      connectorEvidence,
      fromSku,
    );
  } else if (governedTo && toPort && !directionAllows(toPort, "to")) {
    direction = check(
      "direction",
      "blocker",
      "direction-destination-output",
      `${profileName(toSku)} port ${describePort(toPort)} is governed as ${text(toPort.direction) || "unspecified"}, not an input; the signal cannot flow from ${profileName(fromSku)}.`,
      connectorEvidence,
      toSku,
    );
  } else if (governedFrom && !fromPort && governedTo && !toPort) {
    direction = check("direction", "blocker", "direction-ports-missing", "Neither endpoint has the governed port required to establish signal direction.", connectorEvidence);
  } else if (governedTo && !toPort) {
    direction = check("direction", "warning", "direction-port-missing", `${profileName(toSku)} has no governed port to receive this connection; confirm the interface and signal direction.`, connectorEvidence, toSku);
  } else if (governedFrom && !fromPort) {
    direction = check("direction", "warning", "direction-port-missing", `${profileName(fromSku)} has no governed port to send this connection; confirm the interface and signal direction.`, connectorEvidence, fromSku);
  } else {
    direction = check(
      "direction",
      "pass",
      "direction-match",
      "Governed port directions allow the signal to flow from source to destination.",
      connectorEvidence,
    );
  }
  const fromSupport = !governedFrom || transport.kind === "unknown" || profileSupportsKind(fromProfile, transport.kind);
  const toSupport = !governedTo || transport.kind === "unknown" || profileSupportsKind(toProfile, transport.kind);
  const fibreFromOk = !transport.fibreMode || !governedFrom || profileSupportsFibreMode(fromProfile, transport.fibreMode);
  const fibreToOk = !transport.fibreMode || !governedTo || profileSupportsFibreMode(toProfile, transport.fibreMode);
  const hdbt3From = !transport.generation3 || !governedFrom || profileHdBaseT3(fromProfile);
  const hdbt3To = !transport.generation3 || !governedTo || profileHdBaseT3(toProfile);
  const usbTransportCarriesUsb = !usbRequired || (() => {
    if (["hdbaset", "av-over-ip", "usb", "usb-c", "unknown"].includes(transport.kind)) return true;
    if (["ethernet", "fibre"].includes(transport.kind)) {
      return (!governedFrom || /\busb\b|kvm/i.test(list(fromProfile?.transport).join(" ") + " " + list(fromProfile?.usb).join(" ")))
        && (!governedTo || /\busb\b|kvm/i.test(list(toProfile?.transport).join(" ") + " " + list(toProfile?.usb).join(" ")));
    }
    return false;
  })();
  const transportProblems: string[] = [];
  if (transport.kind === "unknown") {
    // reported below as a warning
  } else {
    if (!fromSupport) transportProblems.push(`${profileName(fromSku)} does not declare ${transport.raw || transport.kind}`);
    if (!toSupport) transportProblems.push(`${profileName(toSku)} does not declare ${transport.raw || transport.kind}`);
    const fibreLabel = transport.fibreMode === "sm" ? "single-mode" : "multimode";
    if (!fibreFromOk) transportProblems.push(`${profileName(fromSku)} does not declare ${fibreLabel} fibre transport`);
    if (!fibreToOk) transportProblems.push(`${profileName(toSku)} does not declare ${fibreLabel} fibre transport`);
    if (transport.kind === "av-over-ip" && governedFrom && governedTo) {
      const fromSeries = avoipSeries(fromProfile);
      const toSeries = avoipSeries(toProfile);
      if (fromSeries && toSeries && fromSeries !== toSeries) {
        transportProblems.push(`AV-over-IP families differ: ${profileName(fromSku)} is NetworkHD ${fromSeries} and ${profileName(toSku)} is NetworkHD ${toSeries}; pair an encoder and decoder in the same family`);
      }
    }
    if (!hdbt3From || !hdbt3To) transportProblems.push(`HDBaseT 3.0 is requested but ${!hdbt3From ? profileName(fromSku) : profileName(toSku)} does not prove HDBaseT 3.0 transport`);
    if (!usbTransportCarriesUsb) transportProblems.push(`${transport.raw || transport.kind} does not carry the requested USB service`);
  }
  const transportEvidence = [
    fromProfile ? `${profileName(fromSku)} transport: ${list(fromProfile.transport).join("; ") || "not stated"}` : "",
    toProfile ? `${profileName(toSku)} transport: ${list(toProfile.transport).join("; ") || "not stated"}` : "",
  ].filter(Boolean);
  const transportCheck = check(
    "transport",
    transport.kind === "unknown" ? "warning" : transportProblems.length ? "blocker" : "pass",
    transport.kind === "unknown" ? "transport-unconfirmed" : transportProblems.length ? "transport-mismatch" : "transport-match",
    transport.kind === "unknown"
      ? "The connection transport is not confirmed; governed transport compatibility could not be verified."
      : transportProblems.length
        ? `Governed transport check failed: ${transportProblems.join("; ")}.`
        : `Governed profiles support ${transport.raw || transport.kind} transport for this connection.`,
    transportEvidence,
    transportProblems.length ? (!fromSupport || !fibreFromOk ? fromSku : (toSku ?? fromSku)) : undefined,
  );
  const reach = buildReachCheck(input, transport, usbRequired, fromProfile, toProfile, fromPort, toPort, "link");
  const power = buildPowerCheck(input, transport, fromProfile, toProfile, "link");
  const usb = buildUsbCheck(input, transport, usbRequired, fromProfile, toProfile, "link");
  return [connector, direction, transportCheck, reach, power, usb];
}

function finalize(
  input: RecommendedConnectionInput,
  checks: ConnectionValidationCheck[],
  fromSku?: string,
  toSku?: string,
): ConnectionValidationResult {
  const orderedDimensions: ConnectionValidationDimension[] = ["connector", "direction", "transport", "reach", "power", "usb"];
  const byDimension = new Map(checks.map((item) => [item.dimension, item]));
  const complete = orderedDimensions.map((dimension) =>
    byDimension.get(dimension) ?? check(dimension, "pass", "not-applicable", "No additional check was needed."));
  const blockers = complete.filter((item) => item.status === "blocker");
  const warnings = complete.filter((item) => item.status === "warning");
  const status: ConnectionValidationStatus = blockers.length ? "blocked" : warnings.length ? "review" : "pass";
  const route = fromSku && toSku && fromSku !== toSku ? `${fromSku} → ${toSku}` : (input.mode === "kit" ? `${fromSku ?? "kit"} kit` : `${fromSku ?? "source"} → ${toSku ?? "destination"}`);
  const summary = `${route}: ${status === "blocked" ? "blocked" : status === "review" ? "review" : "valid"}`
    + `${blockers.length ? ` — ${blockers.length} blocker${blockers.length === 1 ? "" : "s"}` : ""}`
    + `${warnings.length ? `${blockers.length ? "," : " —"} ${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : ""}`;
  return {
    ...(input.id ? { id: input.id } : {}),
    ...(input.label ? { label: input.label } : {}),
    ...(fromSku ? { fromSku } : {}),
    ...(toSku ? { toSku } : {}),
    status,
    allowed: blockers.length === 0,
    checks: complete,
    blockers,
    warnings,
    summary,
  };
}

export function validateRecommendedConnection(input: RecommendedConnectionInput): ConnectionValidationResult {
  const mode = input.mode ?? "link";
  const fromSku = text(input.fromSku).toUpperCase() || undefined;
  const toSku = mode === "kit" ? fromSku : (text(input.toSku).toUpperCase() || undefined);
  const fromProfile = fromSku ? getGovernedTechnicalProfile(fromSku) : undefined;
  const toProfile = mode === "kit" ? fromProfile : (toSku ? getGovernedTechnicalProfile(toSku) : undefined);
  const normalizedInput: RecommendedConnectionInput = { ...input, fromSku, toSku };
  const checks = mode === "kit"
    ? validateKitConnection(normalizedInput, fromProfile, toProfile)
    : validateLinkConnection(normalizedInput, fromProfile, toProfile);
  return finalize(normalizedInput, checks, fromSku, toSku);
}
