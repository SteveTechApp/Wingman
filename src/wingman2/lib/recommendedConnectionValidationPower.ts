import type { GovernedProductProfile } from "./governedProductTechnicalData";
import type {
  ClassifiedTransport,
  ConnectionValidationCheck,
  RecommendedConnectionInput,
} from "./recommendedConnectionValidationTypes";
import { check, profileName, unknownProfileChecks } from "./recommendedConnectionValidationChecks";
import { list, lower, text, unique } from "./recommendedConnectionValidationValues";

type PowerFacts = {
  lines: string[];
  hasPowerRecord: boolean;
  poePoh: boolean;
  eitherDirection: boolean;
  suppliesForward: boolean;
  suppliesReverse: boolean;
  acceptsPower: boolean;
  ambiguousPoh: boolean;
};

function requiresPower(services: readonly string[], input: RecommendedConnectionInput): boolean {
  return input.powerRequired === true || services.some((service) => /^power$/i.test(service));
}

function powerFacts(profile: GovernedProductProfile | undefined): PowerFacts {
  if (!profile) {
    return {
      lines: [],
      hasPowerRecord: false,
      poePoh: false,
      eitherDirection: false,
      suppliesForward: false,
      suppliesReverse: false,
      acceptsPower: false,
      ambiguousPoh: false,
    };
  }
  const power = list(profile.power);
  const portDetails = profile.ports.flatMap((port) => [port.detail, port.connector]);
  const allLines = [...power, ...list(profile.network), ...portDetails].map(text).filter(Boolean);
  const combined = allLines.join(" ");
  const poePoh = /\bpoh\b|\bpoe\b|802\.3|power over/i.test(combined);
  const eitherDirection = /2-way\s*poh|two-way\s*poh|bidirectional\s*poh|poh.*bidirectional/i.test(combined);
  const explicitForward = /powers the (?:receiver|rx|display|downstream|sink)|1-way\s*poh\s*(?:on|:)?.*(?:outputs?|receiver|display|tx supplies)|poe\s*(?:pse|source|out)|power source/i.test(combined);
  const explicitReverse = /powers the (?:transmitter|tx|source|upstream)|1-way\s*poh\s*:\s*(?:the\s+)?(?:rx|receiver)\s+powers\s+(?:the\s+)?(?:tx|transmitter)/i.test(combined);
  const acceptsPower = poePoh || /powered by|powered through|poe compliant|802\.3af|802\.3at/i.test(combined);
  const ambiguousPoh = /\bpoh\b/i.test(combined) && poePoh && !eitherDirection && !explicitForward && !explicitReverse;
  return {
    lines: unique(allLines),
    hasPowerRecord: power.length > 0 || profile.ports.some((port) => lower(port.category) === "power"),
    poePoh,
    eitherDirection,
    suppliesForward: eitherDirection || explicitForward,
    suppliesReverse: eitherDirection || explicitReverse,
    acceptsPower,
    ambiguousPoh,
  };
}

export function buildPowerCheck(
  input: RecommendedConnectionInput,
  transport: ClassifiedTransport,
  fromProfile: GovernedProductProfile | undefined,
  toProfile: GovernedProductProfile | undefined,
  mode: "link" | "kit",
): ConnectionValidationCheck {
  const services = input.services ?? [];
  const needsPower = requiresPower(services, input);
  const powerDirection = input.powerDirection ?? "from-to";
  const fromFacts = powerFacts(fromProfile);
  const toFacts = powerFacts(toProfile);
  const fromSku = input.fromSku;
  const toSku = input.toSku;
  const evidence = [
    ...(fromProfile ? fromFacts.lines.slice(0, 3).map((line) => `${fromSku}: ${line}`) : []),
    ...(mode === "kit" ? [] : (toProfile ? toFacts.lines.slice(0, 3).map((line) => `${toSku}: ${line}`) : [])),
  ];
  if (!fromProfile && !toProfile) {
    return check("power", "warning", "power-profile-missing", "No governed product profile is available to check power.");
  }
  const powerTransportOk = ["hdbaset", "av-over-ip", "ethernet", "usb-c", "usb", "unknown"].includes(transport.kind);
  if (!needsPower) {
    if (mode === "kit" || !toProfile) {
      if (fromProfile && (fromFacts.hasPowerRecord || fromFacts.poePoh)) {
        return check("power", "pass", "power-not-requested", "No link power delivery is requested; the governed profile records power capability.", evidence);
      }
      return check("power", "warning", "power-source-unconfirmed", "Power source is not recorded in the governed profile; confirm the local supply or link power.", evidence);
    }
    if (toFacts.hasPowerRecord || toFacts.acceptsPower) {
      return check(
        "power",
        "pass",
        "power-not-requested",
        "No link power delivery is requested; the receiving product has a governed power record or local supply.",
        evidence,
      );
    }
    if (!toProfile) {
      return check("power", "warning", "power-source-unconfirmed", `${profileName(toSku)} has no governed power record; confirm its power source.`, evidence);
    }
    return check(
      "power",
      "warning",
      "power-source-unconfirmed",
      `${profileName(toSku)} has no governed power record; confirm whether it uses a local supply or PoE/PoH.`,
      evidence,
      toSku,
    );
  }
  if (!powerTransportOk) {
    return check(
      "power",
      "blocker",
      "power-transport-unsupported",
      `The governed ${transport.raw || transport.kind} connection does not carry link power; a separate power path is required.`,
      evidence,
    );
  }
  if (mode === "kit") {
    if (!fromProfile) return unknownProfileChecks("power", [fromSku ?? "kit"], "power-profile-missing");
    const explicitLinkPower = fromFacts.lines.some((line) => /\bpoh\b|poe\s*(?:pse|source|out)|802\.3at\s*poh/i.test(line));
    const kitCanCarryPower = transport.kind === "hdbaset" || transport.kind === "unknown";
    if (fromFacts.suppliesForward || fromFacts.suppliesReverse || fromFacts.eitherDirection || (fromFacts.poePoh && kitCanCarryPower && explicitLinkPower)) {
      return check("power", "pass", "power-kit-supported", `The governed kit records PoH/PoE power capability for the link.`, evidence);
    }
    return check(
      "power",
      "blocker",
      "power-kit-unproven",
      `${profileName(fromSku)} does not record PoH/PoE power delivery in its governed profile.`,
      evidence,
      fromSku,
    );
  }
  if (!fromProfile || !toProfile) {
    const missing = !fromProfile ? (fromSku ?? "source") : (toSku ?? "destination");
    return check(
      "power",
      "warning",
      "power-endpoint-unverified",
      `Link power includes an ungoverned endpoint (${missing}); confirm power standard, direction and budget.`,
      evidence,
    );
  }
  const sourceIsFrom = powerDirection === "from-to";
  const sourceFacts = sourceIsFrom ? fromFacts : toFacts;
  const destFacts = sourceIsFrom ? toFacts : fromFacts;
  const sourceSku = sourceIsFrom ? fromSku : toSku;
  const destSku = sourceIsFrom ? toSku : fromSku;
  const sourceSupplies = sourceFacts.suppliesForward || sourceFacts.suppliesReverse || sourceFacts.eitherDirection;
  if (!sourceSupplies) {
    if (destFacts.suppliesForward || destFacts.suppliesReverse) {
      return check(
        "power",
        "blocker",
        "power-direction-reversed",
        `Governed power direction is reversed: ${profileName(destSku)} is recorded as powering the other endpoint, not ${profileName(sourceSku)}.`,
        evidence,
        destSku,
      );
    }
    if (sourceFacts.ambiguousPoh) {
      return check(
        "power",
        "warning",
        "power-direction-unconfirmed",
        `${profileName(sourceSku)} lists PoH/PoE but does not state that it supplies power over this link; confirm the power source and direction.`,
        evidence,
      );
    }
    return check(
      "power",
      "blocker",
      "power-supply-unproven",
      `${profileName(sourceSku)} does not have governed PoH/PoE power-source evidence for this connection.`,
      evidence,
      sourceSku,
    );
  }
  if (!destFacts.acceptsPower) {
    return check(
      "power",
      "blocker",
      "power-sink-unproven",
      `${profileName(destSku)} does not record PoE/PoH acceptance in its governed profile.`,
      evidence,
      destSku,
    );
  }
  return check(
    "power",
    "pass",
    "power-path-verified",
    `Governed power evidence supports ${profileName(sourceSku)} supplying link power to ${profileName(destSku)}.`,
    evidence,
  );
}
