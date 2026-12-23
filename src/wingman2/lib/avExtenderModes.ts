type FinderFeatureAnswers = Record<string, string[]>;
type FinderFeatureQuestion = { id: string; label: string; options: { value: string; label: string }[]; selection?: "single" | "checkboxes" };

export const EXTENDER_VIDEO_FORMATS = {
  hd: "1080p60",
  uhd30: "4K30 4:4:4",
  uhd60: "4K60 4:2:0",
  uhdFull: "4K60 4:4:4",
  uhd120: "4K120 4:4:4",
  wide5k: "5K30 4:4:4",
  ultra8k: "8K60 4:2:0",
} as const;
const cables = {
  cat5e: "Cat5e", cat6: "Cat6", cat6a: "Cat6A", cat7: "Cat7",
  om3: "OM3 multimode fibre", os2: "Single-mode fibre", ip: "Managed 1Gb Ethernet switch",
} as const;
const services = {
  ethernet: "Ethernet pass-through for another device", "line-audio": "Separate analogue audio pass-through",
  breakout: "Audio breakout at the receiver", spdif: "Separate optical audio (S/PDIF)", arc: "ARC from the display", earc: "eARC from the display",
  serial: "RS-232 pass-through", ir: "IR pass-through", cec: "CEC pass-through", loop: "HDMI loop-out at the transmitter",
} as const;
const inputs = { usbc: "USB-C video", dp: "DisplayPort", sdi: "SDI" } as const;

export type ExtenderVideoFormat = keyof typeof EXTENDER_VIDEO_FORMATS;
export type ExtenderCable = keyof typeof cables;
export type ExtenderService = keyof typeof services;
export type ExtenderInput = keyof typeof inputs;
export type ExtenderUsb = "usb-hid" | "usb-two" | "usb-three" | "usb-ten";
export type ExtenderOperatingMode = {
  metres: number;
  cable: readonly ExtenderCable[];
  video?: readonly ExtenderVideoFormat[];
  usb?: readonly ExtenderUsb[];
  services?: readonly ExtenderService[];
  input?: ExtenderInput;
  note?: string;
  usbMbps?: number;
};
type Video = ExtenderVideoFormat;
type Cable = ExtenderCable;
type Service = ExtenderService;
type Usb = ExtenderUsb;
type Mode = ExtenderOperatingMode;

const HD = ["hd"] as const;
const FOUR_K_30 = [...HD, "uhd30"] as const;
const FOUR_K_420 = [...FOUR_K_30, "uhd60"] as const;
const FOUR_K_444 = [...FOUR_K_420, "uhdFull"] as const;
const CAT = ["cat6", "cat6a", "cat7"] as const;
const CAT_ALL = ["cat5e", ...CAT] as const;
const CAT_HIGH = ["cat6a", "cat7"] as const;
const KVM_5K_SERVICES = ["line-audio", "breakout", "serial", "cec", "loop"] as const;
const EARC_CONTROL = ["ethernet", "serial", "ir", "cec", "loop"] as const;
const HID = ["usb-hid"] as const;
const USB2 = [...HID, "usb-two"] as const;

function mode(metres: number, cable: readonly Cable[], video?: readonly Video[], usb?: readonly Usb[], services?: readonly Service[], note?: string, usbMbps?: number): Mode {
  return { metres, cable, video, usb, services, note, usbMbps };
}

// These rows come from the manufacturer's model-specific transmission tables.
// A row describes one operating mode; headline, patch-lead and accessory lengths are excluded.
const operatingModes: Readonly<Record<string, readonly Mode[]>> = {
  "EX-40-H2-ARC": [
    mode(35, ["cat5e", "cat6"], FOUR_K_444, undefined, ["arc", "breakout", "serial", "ir"]),
    mode(60, ["cat5e", "cat6"], HD, undefined, ["arc", "breakout", "serial", "ir"]),
    mode(40, ["cat6a", "cat7"], FOUR_K_444, undefined, ["arc", "breakout", "serial", "ir"]),
    mode(70, ["cat6a", "cat7"], HD, undefined, ["arc", "breakout", "serial", "ir"]),
  ],
  "EX3-100-EARC": [
    mode(70, ["cat6"], FOUR_K_444, undefined, [...EARC_CONTROL, "arc", "earc"]),
    mode(100, CAT_HIGH, FOUR_K_444, undefined, [...EARC_CONTROL, "arc", "earc"]),
  ],
  "EXA-100-EARC": [
    mode(100, [], undefined, undefined, ["arc", "earc", "serial", "ir", "cec"]),
    mode(100, [], undefined, undefined, ["spdif", "serial", "ir"]),
  ],
  "EX-70-H2C": [
    mode(70, CAT, FOUR_K_444, undefined, ["arc", "breakout", "ir", "loop"]),
    mode(50, ["cat5e"], FOUR_K_444, undefined, ["arc", "breakout", "ir", "loop"]),
  ],
  "EX-100-H2": [mode(100, CAT_HIGH, FOUR_K_420, USB2, ["line-audio", "breakout", "serial", "cec"], undefined, 190)],
  // WyreStorm EX-100-G2 Quickstart Guide, 250716, transmission distance table.
  "EX-100-G2": [
    mode(70, ["cat5e", "cat6"], FOUR_K_420, undefined, ["serial", "ir", "cec"]),
    mode(100, ["cat5e", "cat6"], HD, undefined, ["serial", "ir", "cec"]),
    mode(100, CAT_HIGH, FOUR_K_420, undefined, ["serial", "ir", "cec"]),
  ],
  "EX-70-H2L": [mode(70, ["cat6"], FOUR_K_444, undefined, ["breakout", "serial", "ir", "loop"])],
  "EX-40-G3": [mode(40, ["cat6"], HD, undefined, ["ir"])],
  "EX-70-H2": [
    mode(35, ["cat5e", "cat6"], FOUR_K_444, undefined, ["serial", "ir"], "Confirm the hardware revision for longer runs."),
    mode(70, ["cat5e", "cat6"], HD, undefined, ["serial", "ir"], "Confirm the hardware revision for longer runs."),
  ],
  "EX-70-G2": [
    mode(35, ["cat5e", "cat6"], FOUR_K_30, undefined, ["ir", "cec"]),
    mode(70, ["cat5e", "cat6"], HD, undefined, ["ir", "cec"]),
  ],
  "EX-35-8K": [
    mode(35, ["cat5e", "cat6"], [...FOUR_K_444, "ultra8k"], undefined, ["serial", "ir", "breakout"]),
    mode(40, ["cat6a", "cat7"], [...FOUR_K_444, "ultra8k"], undefined, ["serial", "ir", "breakout"]),
    mode(60, ["cat5e", "cat6"], HD, undefined, ["serial", "ir"]),
    mode(70, ["cat6a", "cat7"], HD, undefined, ["serial", "ir"]),
  ],
  "EX-35-H2": [
    mode(35, ["cat6"], FOUR_K_444, undefined, ["serial", "ir"]),
    mode(70, ["cat6"], HD, undefined, ["serial", "ir"]),
  ],
  "EX-35-H2-ARC": [
    mode(35, ["cat6"], FOUR_K_444, undefined, ["arc", "breakout", "serial", "ir"]),
    mode(70, ["cat6"], HD, undefined, ["arc", "breakout", "serial", "ir"]),
  ],
  // WyreStorm EX-40-KVM-5K Quickstart Guide, 250725, transmission distance table.
  "EX-40-KVM-5K": [
    mode(40, CAT_ALL, FOUR_K_444, USB2, KVM_5K_SERVICES, "Use shielded Cat6A or Cat7 if selecting either grade.", 350),
    mode(60, ["cat5e", "cat6"], FOUR_K_30, USB2, KVM_5K_SERVICES, undefined, 350),
    mode(70, CAT_HIGH, FOUR_K_30, USB2, KVM_5K_SERVICES, "Requires shielded Cat6A or Cat7.", 350),
  ],
  "EX-40-KVM-H2": [mode(40, CAT, FOUR_K_444, USB2, ["breakout", "serial"], undefined, 480)],
  "EX-100-KVM": [mode(100, CAT, FOUR_K_420, USB2, ["line-audio", "breakout", "serial", "cec"], undefined, 190)],
  "EX-100-KVM-H2": [
    mode(100, [], FOUR_K_444, USB2, ["line-audio", "breakout", "serial", "ir", "cec", "loop"], "Standard mode. Confirm the installed cable grade.", 255),
    mode(150, [], FOUR_K_30, HID, ["loop"], "Long-Reach Mode uses USB 1.1. Confirm the installed cable grade and exact 4K60 format."),
  ],
  "EX-100-KVM-8K": [
    mode(100, CAT, [...FOUR_K_444, "uhd120", "ultra8k"], USB2, ["breakout", "serial"], "Uses VESA DSC for high-bandwidth video.", 255),
    mode(90, ["cat5e"], [...FOUR_K_444, "uhd120", "ultra8k"], USB2, ["breakout", "serial"], "Uses VESA DSC for high-bandwidth video.", 255),
  ],
  "EX-80-KVM": [
    mode(80, ["cat5e", "cat6"], HD, HID, undefined, "Keyboard and mouse only at this reach."),
    mode(60, CAT, HD, USB2, undefined, undefined, 480),
  ],
  "EX-60-USB2": [mode(60, CAT_ALL, undefined, USB2, undefined, undefined, 480), mode(80, CAT_ALL, undefined, HID, undefined, "Keyboard and mouse only beyond the USB data limit.")],
  "EX-60D-KVM": [
    mode(60, CAT_ALL, HD, USB2, undefined, "Two independent HDMI feeds.", 480),
    mode(80, CAT_ALL, HD, HID, undefined, "Two independent HDMI feeds. Keyboard and mouse only at this reach."),
  ],
  "EX-100-USB3": [
    mode(100, CAT_HIGH, undefined, ["usb-three"], undefined, "Requires F/FTP or U/FTP cable.", 5000),
    mode(100, CAT_HIGH, undefined, USB2, undefined, "Requires F/FTP or U/FTP cable. Confirm USB 2.0 device bandwidth."),
  ],
  "EX-100-IW-USBC": [
    mode(100, CAT_HIGH, undefined, ["usb-three"], undefined, "USB-C host for USB data. Requires F/FTP or U/FTP cable.", 5000),
    mode(100, CAT_HIGH, undefined, USB2, undefined, "Requires F/FTP or U/FTP cable. Confirm USB 2.0 device bandwidth."),
  ],
  "EX-100-KVM-IP": [mode(100, ["ip"], FOUR_K_30, USB2, undefined, "100 m per copper Ethernet channel. Verify the managed switch topology and uplinks.")],
  "EXF-300-H2": [
    mode(300, ["om3"], FOUR_K_444, undefined, ["serial"], "Set the control mode to RS-232."),
    mode(300, ["om3"], FOUR_K_444, undefined, ["ir"], "Set the control mode to IR."),
  ],
  "EXF-10KM-5K": [mode(10000, ["os2"], [...FOUR_K_444, "wide5k"])],

  "SWX-100-HDBT3": [
    mode(100, ["cat6", "cat6a"], FOUR_K_444, USB2, ["line-audio", "breakout", "serial", "cec"], undefined, 300),
    { ...mode(100, ["cat6", "cat6a"], FOUR_K_444, USB2, ["line-audio", "breakout", "serial", "cec"], undefined, 300), input: "usbc" },
  ],
};

export function isDocumentedExtenderKit(sku: string): boolean {
  return Object.hasOwn(operatingModes, sku.toUpperCase());
}

export function documentedExtenderModes(sku: string): readonly ExtenderOperatingMode[] {
  return operatingModes[sku.trim().toUpperCase()] ?? [];
}

export function documentedExtenderReach(sku: string): { minMetres: number; maxMetres: number } | undefined {
  const rows = operatingModes[sku.trim().toUpperCase()];
  if (!rows?.length) return undefined;
  const metres = rows.map((row) => row.metres).filter((value) => Number.isFinite(value) && value > 0);
  if (!metres.length) return undefined;
  return { minMetres: Math.min(...metres), maxMetres: Math.max(...metres) };
}

function options(labels: Record<string, string>) {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}

export function extenderQualificationQuestions(signal?: string, usb?: string): FinderFeatureQuestion[] {
  const video = signal !== "extend-usb" && signal !== "extend-other";
  return [
    ...(video ? [{ id: "extension-format", label: "What picture quality must arrive?", options: options(EXTENDER_VIDEO_FORMATS), selection: "single" as const }] : []),
    { id: "extension-cable", label: "What cable or network will carry the signal?", options: options(cables), selection: "single" },
    ...(signal === "extend-other-video" ? [{ id: "extension-input", label: "Which plug does the source use?", options: options(inputs), selection: "single" as const }] : []),
    ...(usb === "usb-two" ? [{
      id: "extension-usb-bandwidth", label: "Minimum USB 2.0 data rate, if known", selection: "single" as const,
      options: [190, 255, 300, 350, 480].map(value => ({ value: String(value), label: `${value} Mb/s` })),
    }] : []),
    { id: "extension-services", label: "What else must travel on this link?", options: options(services), selection: "checkboxes" },
  ];
}

export function isExtenderQualification(id: string): boolean {
  return ["extension-format", "extension-cable", "extension-input", "extension-usb-bandwidth", "extension-services"].includes(id);
}

export function matchExtenderMode(
  sku: string,
  answers: Record<string, string>,
  features: FinderFeatureAnswers,
  run?: { metres: number; exclusive?: true },
): { metres: number; description: string } | undefined {
  const signal = answers["extend-signal"];
  const usb = answers["usb-standard"];
  const requiresUsb = signal === "extend-usb" || signal === "extend-av-usb"
    || (signal === "extend-other-video" && Boolean(usb && usb !== "usb-standard-unknown"));
  const selected = (id: string) => features[id] ?? (answers[id] ? [answers[id]] : []);
  const requiredFormats = (signal !== "extend-usb" && signal !== "extend-other") ? selected("extension-format") : [];
  const requiredInputs = signal === "extend-other-video" ? selected("extension-input") : [];
  const minimumUsbRate = requiresUsb && usb === "usb-two" ? Number(selected("extension-usb-bandwidth")[0] ?? 0) : 0;
  const requiresServices = selected("extension-services");
  const compatible = (operatingModes[sku.toUpperCase()] ?? []).filter((mode) => {
    if (run && (run.exclusive ? mode.metres <= run.metres : mode.metres < run.metres)) return false;
    if (requiresUsb && !mode.usb?.length) return false;
    if (requiresUsb && usb && usb !== "usb-standard-unknown" && !mode.usb?.includes(usb as Usb)) return false;
    if (signal === "extend-usb" && mode.video?.length) return false;
    if (["extend-video", "extend-av-usb"].includes(signal) && (!mode.video?.length || (mode.input ?? "hdmi") !== "hdmi")) return false;
    if (signal === "extend-other-video" && (!mode.video?.length || !mode.input)) return false;
    if (signal === "extend-other" && (!mode.services?.length || (!requiresServices.length && mode.video?.length))) return false;
    return requiredFormats.every(value => mode.video?.includes(value as Video))
      && selected("extension-cable").every(value => mode.cable.includes(value as Cable))
      && requiredInputs.every(value => value === (mode.input ?? "hdmi"))
      && (mode.usbMbps ?? 0) >= minimumUsbRate
      && requiresServices.every(value => mode.services?.includes(value as Service));
  }).sort((left, right) => {
    if (requiresUsb && (!usb || usb === "usb-standard-unknown")) {
      const capabilities = (mode: Mode) => mode.usb?.includes("usb-three") ? 3 : mode.usb?.includes("usb-two") ? 2 : 1;
      const difference = capabilities(right) - capabilities(left);
      if (difference) return difference;
    }
    return run ? left.metres - right.metres : right.metres - left.metres;
  });
  const match = compatible[0];
  if (!match) return undefined;
  const medium = match.cable.map(value => cables[value]).join(" / ");
  const usbLimit = match.usbMbps ? `USB data up to ${match.usbMbps >= 1000 ? `${match.usbMbps / 1000} Gb/s` : `${match.usbMbps} Mb/s`}.` : "";
  const reach = match.cable.includes("ip") ? " per copper Ethernet channel" : medium ? ` on ${medium}` : "";
  return {
    metres: match.metres,
    description: [`Documented mode covers up to ${match.metres.toLocaleString("en-GB")} m${reach}.`, usbLimit, match.note].filter(Boolean).join(" "),
  };
}


/** Discovery's display run can be a measured length, an approximate range or a lower bound. */
export function roomExtenderRun(value: unknown): { metres: number; exclusive?: true } | undefined {
  const text = String(value ?? "").trim();
  const range = text.match(/^(\d+(?:\.\d+)?)\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)\s*m/i);
  if (range) return { metres: Number(range[2]) };
  const distance = text.match(/^(more than|over|up to|under|<)?\s*(\d+(?:\.\d+)?)\s*(?:m\b|metres\b|meters\b|$)\s*(\+)?/i);
  if (!distance || Number(distance[2]) <= 0) return undefined;
  const metres = Number(distance[2]);
  return distance[3] || /^(more than|over)$/i.test(distance[1] ?? "") ? { metres, exclusive: true } : { metres };
}

export function matchRoomDisplayExtender(
  sku: string,
  room: Record<string, unknown>,
  resolution: string | undefined,
) {
  const run = roomExtenderRun(room.cableRun) ?? roomExtenderRun(room.longestRun);
  if (!run) return undefined;
  const usb = String(room.usbTransport ?? "");
  const standard = /usb\s*3|superspeed/i.test(usb) ? "usb-three"
    : /usb\s*2/i.test(usb) ? "usb-two"
      : /\bhid\b|keyboard and mouse/i.test(usb) ? "usb-hid" : "";
  const format = resolution === "4K60 4:4:4" ? "uhdFull"
    : resolution === "4K60" ? "uhd60"
      : resolution === "1080p" ? "hd" : "";
  return matchExtenderMode(sku, {
    "extend-signal": standard ? "extend-av-usb" : "extend-video",
    "usb-standard": standard,
  }, { "extension-format": format ? [format] : [] }, run);
}
