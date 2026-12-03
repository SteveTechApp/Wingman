export type WingmanProductClass =
  | "distribution-amplifier"
  | "signal-extender-kit"
  | "transmitter"
  | "receiver"
  | "avoip-encoder"
  | "avoip-decoder"
  | "avoip-transceiver"
  | "matrix-switch"
  | "presentation-switcher"
  | "hdmi-switcher"
  | "uc-room-core"
  | "wireless-presentation"
  | "camera"
  | "camera-bridge"
  | "video-wall-processor"
  | "multiview-processor"
  | "audio-amplifier"
  | "audio-dsp"
  | "control-interface"
  | "cable"
  | "accessory"
  | "software-service"
  | "unknown";

export type WingmanTransportClass =
  | "hdmi"
  | "hdbaset"
  | "hdbaset-3"
  | "avoip-1g"
  | "avoip-10g"
  | "fibre"
  | "usb"
  | "wireless"
  | "audio"
  | "control"
  | "unknown";

export type WingmanFinderNeedLike = {
  query?: string;
  technologyType?: string;
  technicalRequirement?: string;
  productPath?: string;
  signalType?: string;
  sourceConnector?: string;
  displayConnector?: string;
  inputs?: string;
  outputs?: string;
  distance?: string;
  resolution?: string;
  usb?: string;
  processing?: string;
  network?: string;
  audio?: string;
  control?: string;
  /**
   * Microphone feeds or pickup zones the room has to serve, as a floor count
   * ("2", "5", "9"). Discovery answers this as a band of feeds, and the gate
   * only ever rejects a product that evidences FEWER feeds than the band's
   * floor — a product that evidences no microphone inputs is unknown, not
   * excluded.
   */
  microphones?: string;
};

export type WingmanProductLike = {
  sku?: string;
  title?: string;
  name?: string;
  family?: string;
  category?: string;
  description?: string;
  tags?: string[];
  searchText?: string;
  primarySystemFamily?: string;
  commercialRole?: string;
  finderVisibility?: string;
  dependencyType?: string;
  showWhenRequestedBy?: string[];
  technicalProfile?: unknown;
};

export type WingmanSpecEvidenceSource = "governed" | "inferred";

/**
 * Compact governed-spec facts a rep can read at a glance: the verified I/O
 * count, USB version and signal reach behind a recommendation, plus whether
 * those facts came from the curated technicalProfile (`governed`) or were
 * inferred from catalogue text (`inferred`). Surfaces on the Recommendations
 * and Catalog pages answer "why did this product pass the gates" with the
 * actual spec evidence, not just the pass/fail verdict.
 */
export type WingmanSpecEvidence = {
  io: string | null;
  usb: string | null;
  reach: string | null;
  connectors: string[];
  transport: WingmanTransportClass[];
  source: WingmanSpecEvidenceSource;
};

export type WingmanProductProfile = {
  sku: string;
  productClass: WingmanProductClass;
  productRole: "primary" | "endpoint" | "accessory" | "software" | "unknown";
  salesType: string;
  technologyType: string;
  family: string;
  inputCount: number | null;
  outputCount: number | null;
  connectors: string[];
  transport: WingmanTransportClass[];
  /** Governed-spec summary surfaced next to recommendations (I/O, USB, reach). */
  specEvidence: WingmanSpecEvidence;
  features: {
    mst: boolean;
    wirelessCasting: boolean;
    multiview: boolean;
    videoWall: boolean;
    scaling: boolean;
    seamless: boolean;
    kvm: boolean;
    usb2: boolean;
    usb3: boolean;
    ir: boolean;
    rs232: boolean;
    telnet: boolean;
    ipControl: boolean;
    audioDeEmbed: boolean;
    audioEmbed: boolean;
    dante: boolean;
    dsp: boolean;
    relay: boolean;
    phantomPower: boolean;
    hdbaset: boolean;
    hdbaset3: boolean;
    network1g: boolean;
    network10g: boolean;
  };
  visibility: "default" | "request-only";
  validProductPaths: string[];
  invalidProductPaths: string[];
  searchBlob: string;
  /** Longest verified signal reach in metres (headline figure from the governed technicalProfile), null when not evidenced. */
  distanceMeters: number | null;
  /**
   * Headline signal capacity evidenced by the product's own catalogue text:
   * 1 = HD (1080p), 1.5 = 4K30, 2 = 4K60, 3 = 4K60 4:4:4 / 12G. Null when the text names
   * no ceiling at all, because an unevidenced dimension must never exclude a
   * product — the resolution gate exists to drop the ones that say they cannot
   * do the room's picture quality, which is how a 4K room stops being offered
   * a 1080p extender.
   */
  resolutionRank: SignalRank | null;
  /** Microphone feeds or pickup points the product evidences ("2 x MIC", "4 x Mic Array"), null when unevidenced. */
  micFeeds: number | null;
};

export type SignalRank = 1 | 1.5 | 2 | 3;
