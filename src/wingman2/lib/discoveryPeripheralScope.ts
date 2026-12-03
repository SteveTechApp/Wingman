function values(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value];
}

/** Only affirmative selections can imply a camera, audio-pickup or USB requirement. */
export function affirmativePeripheralAnswers(value: unknown): string[] {
  return values(value).filter((item): item is string => typeof item === "string" &&
    !/^(?:no(?:-| )(?:uc\b|camera\b|microphones?\b|usb\b|user control\b)|not yet (?:confirmed|selected))/i.test(item.trim()));
}

export function discoveryUsbTransportExcluded(room: Record<string, unknown>): boolean {
  // usbTopologyRisk is where the survey's "No USB path needed" lives, and
  // usbOwnership carries the older "No USB / conferencing" label, so both are
  // read as the same fact a stored brief may state in either place.
  return [room.usbOwnership, room.usbTransport, room.usbTopologyRisk, ...values(room.usbNeeds)].some((value) =>
    typeof value === "string" && [
      "no-usb", "no usb", "no usb / conferencing", "no usb transport required", "no usb path needed", "no usb connection needed",
    ].includes(value.trim().toLowerCase()),
  );
}
