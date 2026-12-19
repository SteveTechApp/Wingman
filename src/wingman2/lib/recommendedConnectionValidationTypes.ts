export type ConnectionValidationDimension =
  | "connector"
  | "direction"
  | "transport"
  | "reach"
  | "power"
  | "usb";

export type ConnectionCheckStatus = "pass" | "warning" | "blocker";

export type ConnectionValidationCheck = {
  dimension: ConnectionValidationDimension;
  status: ConnectionCheckStatus;
  code: string;
  message: string;
  evidence: string[];
  offendingSku?: string;
};

export type ConnectionValidationStatus = "pass" | "review" | "blocked";

export type ConnectionPortChoice = {
  id?: string;
  name?: string;
  connector?: string;
  direction?: string;
  /** True when the topology names a port that the device does not declare. */
  missing?: boolean;
};

export type RecommendedConnectionInput = {
  id?: string;
  label?: string;
  /** Source product. Omit only for a third-party topology endpoint. */
  fromSku?: string;
  /** Destination product. Omit only for a third-party topology endpoint. */
  toSku?: string;
  /** For an end-to-end extender kit, validate the single kit profile through its TX and RX ports. */
  mode?: "link" | "kit";
  /** Which topology endpoint carries the kit in kit mode. Defaults to "from". */
  kitEndpoint?: "from" | "to";
  /** Explicit source port chosen on a topology connection. */
  fromPort?: ConnectionPortChoice;
  /** Explicit receiving port chosen on a topology connection. */
  toPort?: ConnectionPortChoice;
  services?: readonly string[];
  transport?: string;
  lengthMetres?: number;
  lengthMode?: "estimated" | "confirmed" | "unknown";
  powerRequired?: boolean;
  powerDirection?: "from-to" | "to-from";
  usbStandard?: string;
};

export type ConnectionValidationResult = {
  id?: string;
  label?: string;
  fromSku?: string;
  toSku?: string;
  status: ConnectionValidationStatus;
  allowed: boolean;
  checks: ConnectionValidationCheck[];
  blockers: ConnectionValidationCheck[];
  warnings: ConnectionValidationCheck[];
  summary: string;
};

export type TransportKind =
  | "hdmi"
  | "displayport"
  | "usb-c"
  | "hdbaset"
  | "fibre"
  | "av-over-ip"
  | "ethernet"
  | "usb"
  | "rs232"
  | "ir"
  | "analog-audio"
  | "dante"
  | "unknown";

export type Side = "from" | "to";

export type ClassifiedTransport = {
  raw: string;
  kind: TransportKind;
  generation3: boolean;
  fibreMode?: "mm" | "sm";
};
