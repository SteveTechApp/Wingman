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
