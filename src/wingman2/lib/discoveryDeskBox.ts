export const deskBoxQuestions = {
  video: {
    label: "Video connections",
    options: { unknown: "Video to confirm", hdmi: "HDMI", "usb-c": "USB-C video", both: "HDMI and USB-C video" },
  },
  usb: {
    label: "Use room USB devices from the laptop?",
    options: { unknown: "USB needs to confirm", yes: "Yes, connect room USB devices", no: "No room USB devices needed" },
  },
  charging: {
    label: "Charge the laptop over USB-C?",
    options: { unknown: "USB-C charging to confirm", yes: "USB-C laptop charging", no: "No USB-C charging needed" },
  },
  power: {
    label: "Mains power supply",
    options: {
      unknown: "Mains power to confirm",
      uk: "UK socket in the floor box",
      schuko: "Schuko socket in the floor box",
      other: "Other mains supply",
      none: "No mains supply needed",
    },
  },
  cables: {
    label: "Cable management",
    options: {
      unknown: "Cable management to confirm", retractors: "Retractable leads", containment: "Under-table tray or cable spine",
      both: "Retractable leads and under-table cable management", none: "No cable management needed",
    },
  },
} satisfies Record<string, { label: string; options: Record<string, string> }>;

export type DiscoveryDeskBox = { [K in keyof typeof deskBoxQuestions]: string };

export function readDiscoveryDeskBox(value: unknown): DiscoveryDeskBox | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(Object.entries(deskBoxQuestions).map(([field, { options }]) => {
    const choice = record[field];
    return [field, typeof choice === "string" && Object.hasOwn(options, choice) ? choice : "unknown"];
  })) as DiscoveryDeskBox;
}

export function deskBoxSummary(box: DiscoveryDeskBox): string {
  return ["In-desk connection box", ...Object.entries(deskBoxQuestions).map(([field, { options }]) =>
    (options as Record<string, string>)[box[field as keyof DiscoveryDeskBox]],
  )].join(" · ");
}

export function deskBoxSiteCheck(name: string, box: DiscoveryDeskBox): string {
  const checks = [
    "Confirm the box configuration, table cut-out and cable route to the AV equipment.",
    box.video === "unknown" ? "Confirm laptop video connections." : "",
    box.usb !== "no" ? "Confirm which room USB devices the laptop needs, how they switch between computers and the USB speed required." : "",
    box.charging !== "no" ? "Confirm USB-C charging needs and wattage." : "",
    box.power !== "none" ? "Verify the mains outlet location, socket type and matching power lead." : "",
    box.cables !== "none" ? "Confirm cable management and the drop from table to floor." : "",
  ].filter(Boolean);
  return `${name || "Meeting table"} desk box. ${checks.join(" ")}`;
}
