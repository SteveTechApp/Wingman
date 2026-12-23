export const HDMI_WITH_USB_HOST = "byod-hdmi-usb-host";
export const USB_C_MST = "byod-usbc-mst";

export function hasLaptopConnection(answer: unknown, value: string): boolean {
  return Array.isArray(answer) ? answer.includes(value) : answer === value;
}

export function withLaptopUsbHost(values: string[], laptopConnections: unknown): string[] {
  if (!hasLaptopConnection(laptopConnections, HDMI_WITH_USB_HOST)) return values;
  return [...new Set([...values.filter((value) => value !== "no-usb" && value !== "no-usb-path-needed"), "byod-byom"])];
}

export function laptopConnectionMethods(room: Record<string, unknown>) {
  const choices = room.laptopConnectionMethods;
  const previous = Array.isArray(room.sourceConnections) ? room.sourceConnections : [];
  return {
    hdmi: hasLaptopConnection(choices, "byod-hdmi-input"),
    hdmiUsbHost: hasLaptopConnection(choices, HDMI_WITH_USB_HOST) || previous.includes("HDMI and separate USB host for room devices"),
    usbC: hasLaptopConnection(choices, "byod-usbc-input"),
    mst: hasLaptopConnection(choices, USB_C_MST) || previous.includes("USB-C MST for separate extended desktops"),
    wireless: hasLaptopConnection(choices, "byod-wireless-receiver"),
  };
}

export function needsLaptopInputStage(methods: ReturnType<typeof laptopConnectionMethods>): boolean {
  return methods.hdmiUsbHost || methods.usbC || methods.mst || methods.wireless;
}

function textList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(item => String(item ?? "").trim()).filter(Boolean);
  const text = String(value ?? "").trim();
  return text ? [text] : [];
}

function usbValueUnknown(value: string): boolean {
  return /unknown|not confirmed|not sure|to confirm/i.test(value);
}

const USB_OWNERSHIP_VALUES = new Set(["no-usb", "byod-byom", "room-pc-uc", "switchable-host-usb"]);

/** True when the USB answers state who owns the room USB devices, or that no USB path is needed. */
export function usbOwnershipKnownFromValues(values: readonly string[]): boolean {
  return values.some(value => USB_OWNERSHIP_VALUES.has(value));
}

/** Works for current briefs and older briefs that predate the boolean flags. */
export function usbOwnershipKnown(room: Record<string, unknown>): boolean {
  if (typeof room.usbOwnershipKnown === "boolean") return room.usbOwnershipKnown;
  const values = [room.usbOwnership, room.usbNeeds, room.usbTransport].flatMap(textList);
  if (!values.length || values.some(usbValueUnknown)) return false;
  return values.some(value =>
    /user laptop|user-laptop|byod|byom|guest laptops use room devices|room pc|switchable|no usb|no-usb|not required/i.test(value));
}

export function guestLaptopsUseRoomUsbFromValues(values: readonly string[]): boolean {
  return values.includes("byod-byom") || values.includes("switchable-host-usb");
}

/** True when Discovery records fixed room USB devices being used by visiting laptops (wired or wireless BYOM). */
export function guestLaptopsUseRoomUsb(room: Record<string, unknown>): boolean {
  if (typeof room.usbGuestHostShared === "boolean") return room.usbGuestHostShared;
  const text = [
    ...textList(room.usbOwnership),
    ...textList(room.usbNeeds),
    ...textList(room.usbTopologyRisk),
  ].join(" ").toLowerCase();
  if (!text.trim()) return false;
  if (/\b(no usb|no-usb|not required)\b/.test(text) && !/byod|byom|guest|share|switchable/.test(text)) return false;
  return /user laptop|user-laptop|byod|byom|guest laptops use room devices|share the same devices|switchable room and user-laptop/.test(text);
}

export type WirelessPresentationWorkflow = "none" | "presentation" | "uc" | "unconfirmed";

/**
 * Separates presentation-only wireless sharing from wireless UC/BYOM, where a
 * visitor laptop also needs the room camera, microphone or speakers. The USB
 * answer decides whether the room devices belong to the guest host.
 */
export function wirelessPresentationWorkflow(room: Record<string, unknown>): WirelessPresentationWorkflow {
  const methods = laptopConnectionMethods(room);
  const features = textList(room.wirelessPresentationFeatures);
  const featureLabels = textList(room.wirelessPresentationOperation);
  const sources = [
    ...textList(room.sourceDeviceWorkflows),
    ...textList(room.sourceConnections),
  ].join(" ").toLowerCase();
  const wireless = methods.wireless
    || features.some(value => value !== "no-wireless-presentation" && value !== "unknown-wireless-operation")
    || featureLabels.some(value => !/^no wireless presentation$/i.test(value) && !/not yet confirmed/i.test(value))
    || /wireless presentation receiver|wireless-casting|wireless casting/.test(sources);
  if (!wireless) return "none";
  if (guestLaptopsUseRoomUsb(room)) return "uc";
  return usbOwnershipKnown(room) ? "presentation" : "unconfirmed";
}

export function wirelessDongleRequested(room: Record<string, unknown>): boolean {
  const values = [...textList(room.wirelessPresentationFeatures), ...textList(room.wirelessPresentationOperation)].join(" ").toLowerCase();
  return /button-dongle-workflow|plug-in sharing button|dongle/.test(values);
}
