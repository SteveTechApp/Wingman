export const CAMERA_BRIDGE = {
  wired: "multi-camera-non-ndi",
  ndiUc: "multi-camera-ndi-uc",
  networkHd: "multi-camera-ndi",
} as const;

export const CAMERA_BRIDGE_VIEWS = "uc-camera-bridge-views";
export const TEAMS_BRIDGE_SETUP = "Confirm tenant approval, supported bridge firmware and the WyreStorm Teams app’s local control service. Verify the requested single-camera and multiview controls on the target Teams client.";
export const WIRED_CAMERA_TYPES = ["fixed-usb-camera", "usb-ptz-camera", "hdmi-ptz-camera"];

export function selectedCameraBridge({ path, cameraTypes, quantity, quantityOpen, networkExcluded }: {
  path: string; cameraTypes: string[]; quantity: number; quantityOpen: boolean; networkExcluded: boolean;
}) {
  const ndi = cameraTypes.includes("ndi-network-camera");
  const usb = cameraTypes.some((type) => type === "fixed-usb-camera" || type === "usb-ptz-camera");
  const hdmi = cameraTypes.includes("hdmi-ptz-camera");
  const wired = usb || hdmi;
  const unsupported = cameraTypes.includes("other-camera");
  const usbOnly = cameraTypes.length > 0 && cameraTypes.every((type) => ["fixed-usb-camera", "usb-ptz-camera"].includes(type));
  const hdmiOnly = cameraTypes.length === 1 && cameraTypes[0] === "hdmi-ptz-camera";
  const input: "ndi" | "usb-data" | "hdmi" | "unknown" = ndi && !wired && !unsupported ? "ndi" : usbOnly ? "usb-data" : hdmiOnly ? "hdmi" : "unknown";
  const interfacesOpen = !cameraTypes.length || cameraTypes.includes("unknown-camera");
  const wiredCapacity = Number(usb) * 2 + Number(hdmi) * 2;
  const ndiCapacity = wiredCapacity + Number(ndi) * 4;
  if (unsupported || quantityOpen || quantity < 2) return { input };
  if (path === CAMERA_BRIDGE.wired && !ndi && quantity <= (interfacesOpen ? 4 : wiredCapacity)) {
    return { input, kind: "wired" as const, sku: "CAM-0402-BRG" };
  }
  if (path === CAMERA_BRIDGE.ndiUc && !networkExcluded && quantity <= (interfacesOpen ? 4 : ndiCapacity)) {
    return { input, kind: "ndiUc" as const, sku: "CAM-0402-NDI-BRG" };
  }
  if (path === CAMERA_BRIDGE.networkHd && !networkExcluded && !wired && quantity <= 8) {
    return { input: "ndi" as const, kind: "networkHd" as const, sku: "NHD-128-NDI-TRX" };
  }
  return { input };
}
