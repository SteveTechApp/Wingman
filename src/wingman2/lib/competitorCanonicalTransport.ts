/** Canonical transport derived from the technology class. Keeping transport a
 * function of domain prevents brand-specific wording (DTP, DXLink, NAV…) from
 * producing false transport-mismatch blockers in the classifier. */
export function canonicalTransport(domain?: string): string | undefined {
  switch ((domain || "").toUpperCase()) {
    case "AVOIP":
      return "AVoIP";
    case "HDBASET":
      return "HDBaseT";
    case "MATRIX":
      return "HDMI matrix";
    case "DISTRIBUTION":
      return "HDMI distribution";
    case "PRESENTATION":
      return "HDMI";
    case "VIDEO_WALL":
      return "HDMI";
    case "MULTIVIEW":
      return "HDMI";
    case "USB_EXTENSION":
      return "USB";
    case "WIRELESS_PRESENTATION":
      return "Wireless";
    case "WIRELESS_CASTING":
      return "Wireless";
    case "AUDIO":
      return "Audio";
    case "AUDIO_EXTENSION":
      return "Audio over cable";
    case "CONTROL":
      return "Control";
    case "NDI_CAMERA":
      return "NDI / HDMI";
    case "PTZ_CAMERA":
      return "HDMI / SDI / IP";
    case "UC_SOUNDBAR":
      return "USB / HDMI";
    default:
      return undefined;
  }
}
