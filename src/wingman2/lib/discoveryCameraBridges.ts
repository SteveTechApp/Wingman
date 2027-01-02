import { isWyreStormSkuCompareLeadAllowed as available } from "./wyrestormSkuBusinessStatus";

export const CAMERA_BRIDGE = {
  wired: "multi-camera-non-ndi",
  ndiUc: "multi-camera-ndi-uc",
  networkHd: "multi-camera-ndi",
} as const;

export const CAMERA_BRIDGE_VIEWS = "uc-camera-bridge-views";
export const TEAMS_BRIDGE_SETUP = "Confirm tenant approval, supported bridge firmware and the WyreStorm Teams app’s local control service. Verify the requested single-camera and multiview controls on the target Teams client.";
export const WIRED_CAMERA_TYPES = ["fixed-usb-camera", "usb-ptz-camera", "hdmi-ptz-camera"];

export const CAMERA_LABELS: Record<string, string> = {
  "fixed-usb-camera": "Fixed USB",
  "usb-ptz-camera": "USB PTZ",
  "hdmi-ptz-camera": "HDMI PTZ",
  "ndi-network-camera": "NDI PTZ",
};
export const cameraCountKey = (type: string) => `camera-quantity-${type}`;
type CameraInput = "usb-data" | "hdmi" | "ndi";
type CameraGroup = { type: string; input: CameraInput; quantity: number; sku?: string };

function cameraGroup(type: string, quantity: number, longReachHd: boolean): CameraGroup {
  const input = type === "ndi-network-camera" ? "ndi" : type === "hdmi-ptz-camera" ? "hdmi" : "usb-data";
  const model = input === "ndi" ? "CAM-210-NDI-PTZ" : type === "fixed-usb-camera" ? "FOCUS-200-PRO"
    : longReachHd ? "CAM-210-PTZ" : "CAM-420-PTZ";
  return { type, input, quantity, sku: available(model) ? model : undefined };
}

// Only a single type or exactly one unit per type can be inferred from a total.
export function cameraPlan(answers: Record<string, unknown>, cameraTypes: string[], networkExcluded: boolean) {
  const band = String(answers["uc-camera-count"] ?? "");
  const exact = Number(answers["camera-count-exact"]);
  const known = Number.isInteger(exact) && exact > 0 && exact <= 256;
  const mixed = cameraTypes.length > 1;
  const counts = cameraTypes.map(type => Number(answers[cameraCountKey(type)]));
  const hasCounts = mixed && counts.some(count => Number.isFinite(count));
  const total = hasCounts && counts.every(count => Number.isInteger(count) && count > 0)
    ? counts.reduce((a, b) => a + b, 0) : 0;
  const fitsBand = band === "three-four-cameras" ? total >= 3 && total <= 4
    : band === "five-plus-cameras" && total >= 5 && total <= 256;
  const quantity = known ? exact : fitsBand ? total : band === "two-cameras" ? 2
    : band === "three-four-cameras" ? 4 : band === "five-plus-cameras" ? 5 : 1;
  const quantityOpen = !known && !fitsBand && !["one-camera", "two-cameras"].includes(band);
  const validSplit = !mixed || (hasCounts ? total === quantity : quantity === cameraTypes.length && !quantityOpen);
  const longReachHd = String(answers.scale) === "single-large-room" && String(answers["signal-standard"]) === "1080p-standard-hdmi";
  const groups = validSplit && !(networkExcluded && cameraTypes.includes("ndi-network-camera")) &&
    cameraTypes.every(type => Object.hasOwn(CAMERA_LABELS, type))
    ? cameraTypes.map((type, i) => cameraGroup(type, !mixed ? quantity : hasCounts ? counts[i] : 1, longReachHd)) : [];
  const path = String(answers["uc-multi-camera-path"] ?? "");
  const bridge = selectedCameraBridge(path, groups, quantityOpen || quantity < 2, networkExcluded);
  return { quantity, quantityOpen, validSplit, groups, bridge };
}

function selectedCameraBridge(path: string, groups: CameraGroup[], open: boolean, networkExcluded: boolean) {
  if (open || !groups.length) return {};
  const count = (input: CameraInput) => groups.reduce((n, group) => n + (group.input === input ? group.quantity : 0), 0);
  const usb = count("usb-data"), hdmi = count("hdmi"), ndi = count("ndi");
  if (usb > 2 || hdmi > 2) return {};
  if (path === CAMERA_BRIDGE.wired && !ndi && available("CAM-0402-BRG")) {
    return { kind: "wired" as const, sku: "CAM-0402-BRG" };
  }
  if (networkExcluded) return {};
  if (path === CAMERA_BRIDGE.ndiUc && ndi <= 4 && available("CAM-0402-NDI-BRG")) {
    return { kind: "ndiUc" as const, sku: "CAM-0402-NDI-BRG" };
  }
  if (path === CAMERA_BRIDGE.networkHd && !usb && !hdmi && ndi <= 8 && available("NHD-128-NDI-TRX")) {
    return { kind: "networkHd" as const, sku: "NHD-128-NDI-TRX" };
  }
  return {};
}
