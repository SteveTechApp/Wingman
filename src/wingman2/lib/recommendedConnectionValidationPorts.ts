import type { GovernedProductPort, GovernedProductProfile } from "./governedProductTechnicalData";
import type { Side } from "./recommendedConnectionValidationTypes";
import { list, lower, text, unique } from "./recommendedConnectionValidationValues";

export function profileRole(profile: GovernedProductProfile | undefined): string {
  return lower(`${profile?.role ?? ""} ${profile?.productClass ?? ""} ${profile?.productType ?? ""}`);
}

export function profileFields(profile: GovernedProductProfile | undefined): string {
  if (!profile) return "";
  return [
    ...list(profile.transport),
    ...list(profile.video),
    ...list(profile.audio),
    ...list(profile.usb),
    ...list(profile.network),
    ...list(profile.control),
    ...list(profile.power),
    ...list(profile.physical),
    ...profile.ports.flatMap((port) => [port.connector, port.detail, port.category]),
  ].map(lower).join(" ");
}

export function portText(port: GovernedProductPort): string {
  return lower(`${port.connector ?? ""} ${port.detail ?? ""} ${port.category ?? ""} ${port.evidence ?? ""}`);
}

export function describePort(port: GovernedProductPort): string {
  const detail = text(port.detail);
  const connector = text(port.connector) || "connector not named";
  const direction = text(port.direction) || "direction not stated";
  return `${connector} (${direction}${detail ? `: ${detail}` : ""})`;
}

export function portFamilies(port: GovernedProductPort): Set<string> {
  const raw = `${lower(port.connector)} ${lower(port.detail)}`;
  const usbContext = /\busb\b|usb-?[abc]\b/.test(raw) || lower(port.category) === "usb";
  const families = new Set<string>();
  // A Phoenix output can de-embed audio from HDMI without being an HDMI socket.
  if (/hdmi/.test(lower(port.connector))) families.add("hdmi");
  if (usbContext) {
    if (/usb[\s-]?c\b/.test(raw)) families.add("usb-c");
    if (/type\s*a\b|usb[\s-]?a\b|\busb a\b/.test(raw)) families.add("usb-a");
    if (/type\s*b\b|usb[\s-]?b\b|\busb b\b/.test(raw)) families.add("usb-b");
    families.add("usb");
  }
  if (/displayport|display port|\bdp\s*1\.[0-9]/.test(raw)) families.add("displayport");
  if (/hdbaset|\bhdbt\b/.test(raw)) families.add("hdbaset");
  if (/\bsfp\b|fibre|fiber|1000base-[sl]x/.test(raw)) families.add("sfp");
  if (/rj-?45|\b8-pin\b|ethernet|base-t|1gbe|10gbe|100base/.test(raw)) families.add("rj45");
  if (/rs-?232|serial/.test(raw)) families.add("rs232");
  if (lower(port.category) === "audio" || /analog audio|analogue audio|3\.5mm|phoenix|line out|line in|toslink|s\/pdif/.test(raw)) families.add("audio");
  if (/\bir\b/.test(raw)) families.add("ir");
  return families;
}

export function isUsbPort(port: GovernedProductPort): boolean {
  const families = portFamilies(port);
  return ["usb", "usb-a", "usb-b", "usb-c"].some((family) => families.has(family));
}

export function isNetworkPort(port: GovernedProductPort): boolean {
  const families = portFamilies(port);
  return families.has("rj45") || families.has("sfp");
}

export function portDirection(port: GovernedProductPort | undefined): string {
  return lower(port?.direction);
}

export function directionAllows(port: GovernedProductPort | undefined, side: Side): boolean {
  const direction = portDirection(port);
  if (!direction) return false;
  if (direction === "bidirectional") return true;
  return side === "from" ? direction === "output" : direction === "input";
}

export function hasUsbService(services: readonly string[]): boolean {
  return services.some((service) => /usb/i.test(service));
}

export function hasVideoService(services: readonly string[]): boolean {
  return services.some((service) => /video/i.test(service)) || services.length === 0;
}

export function portConnectorLabel(ports: GovernedProductPort[]): string {
  const connectors = unique(ports.map((port) => text(port.connector) || "unnamed connector"));
  return connectors.length ? connectors.join(", ") : "none recorded";
}
