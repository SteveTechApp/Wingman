import { AudioLines, Cable, Camera, Check, CircleHelp, Copy, Grid2X2, LayoutGrid, Monitor, Network, Presentation, SlidersHorizontal, Usb, Zap } from "lucide-react";
import { finderConnectionLabels, type FinderConnection, type FinderNeed } from "./productFinderRanking";

export const functions: Array<{ id: FinderNeed; label: string; detail: string; icon: typeof Cable }> = [
  { id: "extend", label: "Extend a signal", detail: "Connect a screen, camera or other device that is too far away for a normal cable.", icon: Cable },
  { id: "duplicate", label: "Duplicate a source", detail: "Send one source to multiple displays.", icon: Copy },
  { id: "matrix", label: "Matrix switching", detail: "Route multiple sources to one or more outputs.", icon: Grid2X2 },
  { id: "network", label: "AV over IP", detail: "Distribute AV across an Ethernet network.", icon: Network },
  { id: "camera", label: "Camera systems", detail: "Connect PTZ, NDI or conferencing cameras.", icon: Camera },
  { id: "present", label: "Presentation / BYOD", detail: "Share laptops over HDMI, USB-C or wirelessly.", icon: Presentation },
  { id: "wall", label: "Video wall / multiview", detail: "Build layouts across several displays.", icon: LayoutGrid },
  { id: "sound", label: "Audio", detail: "Amplify, process or distribute room sound.", icon: AudioLines },
  { id: "usb", label: "USB / KVM", detail: "Extend or switch USB devices and peripherals.", icon: Usb },
  { id: "control", label: "Control", detail: "Operate AV equipment and room systems.", icon: SlidersHorizontal },
  { id: "not-sure", label: "I’m not sure yet", detail: "Start broad and review possible matches.", icon: CircleHelp },
];

export const connectionOptions = Object.keys(finderConnectionLabels) as FinderConnection[];
export const connectionIcons: Record<FinderConnection, typeof Cable> = {
  hdmi: Monitor,
  "usb-c": Cable,
  hdbaset: Cable,
  fibre: Cable,
  "usb-kvm": Usb,
  network: Network,
  dante: AudioLines,
  poe: Zap,
  control: SlidersHorizontal,
};

export type FinderStage = "function" | "workflow" | "qualification" | "narrow" | "results";

export const plainProductQuestions: Record<string, string> = {
  "extension-media": "What cable is already in place?",
  "extension-package": "Which part do you need?",
  "video-mode": "What picture quality is needed?",
  "video-input": "What plug does the source use?",
  "video-output": "What plug does the display use?",
  "usb-ports": "What USB plugs need to connect?",
  "usb-rate": "How fast does the USB connection need to be?",
  "network-power": "Does the device need power through the network cable?",
  "audio-output": "How will sound reach the sound system?",
  hdcp: "Does the source specify a version of HDMI copy protection?",
  hdr: "Does the source need a particular HDR format?",
};

export const avOverIpQualification = {
  "network-endpoint": ["Encoder at the source", "Decoder at the display", "Configurable transceiver"],
  "video-processing": ["Video wall composition", "Multiview", "Seamless switching"],
  "network-series": ["NetworkHD 100", "NetworkHD 500", "NetworkHD 600"],
  "network-media": ["Ethernet RJ45", "Fibre SFP / SFP+"],
} as const;

export function workflowOptionIcon(optionId: string, fallback: typeof Cable): typeof Cable {
  if (/camera|ptz|track/i.test(optionId)) return Camera;
  if (/audio|dante|speaker|sound/i.test(optionId)) return AudioLines;
  if (/network|ip|gigabit|10-gig/i.test(optionId)) return Network;
  if (/usb|kvm/i.test(optionId)) return Usb;
  if (/wall|display|canvas|multiview|screen|led/i.test(optionId)) return LayoutGrid;
  if (/presentation|wireless|presenter|laptop/i.test(optionId)) return Presentation;
  if (/control|serial|ir-|relay/i.test(optionId)) return SlidersHorizontal;
  if (/matrix|route|capacity|output|input/i.test(optionId)) return Grid2X2;
  if (/duplicate|same|mirror|two|four|five/i.test(optionId)) return Copy;
  if (/extend|distance|fibre|fiber|long|short|medium/i.test(optionId)) return Cable;
  return fallback;
}

export function FinderChoice({
  label,
  detail,
  icon: Icon,
  selected,
  onSelect,
}: {
  label: string;
  detail: string;
  icon: typeof Cable;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button type="button" aria-pressed={selected} className="wm-product-finder-choice" onClick={onSelect}>
      <span className="wm-product-finder-choice-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.7} /></span>
      <span className="wm-product-finder-choice-copy"><strong>{label}</strong><small>{detail}</small></span>
      {selected ? <Check className="wm-product-finder-choice-check" size={15} aria-hidden="true" /> : null}
    </button>
  );
}
