import { governedProfileFieldApplicability } from "./governedConfirmationBacklog";

type Capability = "video" | "audio" | "usb" | "network" | "control" | "power" | "physical";
type Field = Capability | "transport" | "maxResolution" | "io" | "length";
type EditableField = Exclude<Field, "io" | "length"> | "ports";
type Values = Partial<Record<Capability | "transport", string[]>>;
type AuditPort = { connector: string; direction: "input" | "output"; category: "video"; count: number; detail: string };
export type AuditableProfile = Values & {
  sku: string;
  productClass?: string;
  productType?: string;
  role?: string;
  maxResolution?: string;
  ports?: Array<{ connector?: string; direction?: string; category?: string; count?: number }>;
  dependencies?: string[];
  inputCount?: number;
  outputCount?: number;
  specs?: Record<string, unknown>;
  status?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  evidence?: Array<{ sourceType?: string; sourceUrl?: string; reviewedOn?: string; reviewer?: string; note?: string; excerpt?: string }>;
};

type AuditState = "Recorded" | "Check source" | "Suggestion" | "Conflict" | "N/A";
export type ProfileAuditRow = {
  key: Field;
  label: string;
  state: AuditState;
  current: string[];
  supported: string[];
  change?: { key: EditableField; value: string | string[] | AuditPort[] };
};

const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim())) : [];
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" ? value as Record<string, unknown> : {};
const tidy = (value: unknown) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const distinct = (items: string[]) => [...new Map(items.map((item) => [tidy(item), item])).values()];

function timing(line: string) {
  const raster = line.match(/(\d{3,4})\s*[x×]\s*(\d{3,4})\s*p?\s*@?\s*(\d{2,3})(?:\.\d+)?\s*hz/i);
  if (raster) return { pixels: Number(raster[1]) * Number(raster[2]), rate: Number(raster[3]) };
  const short = line.match(/\b([458])k\s*[@/ ]?\s*(\d{2,3})(?:\s*hz)?\b/i);
  const pixels = { "4": 3840 * 2160, "5": 5120 * 2880, "8": 7680 * 4320 };
  return short ? { pixels: pixels[short[1] as keyof typeof pixels], rate: Number(short[2]) } : null;
}

function sourceCapture(sku: string, product?: Record<string, unknown> | null) {
  if (String(product?.sku ?? "").trim().toUpperCase() !== sku.toUpperCase()) return null;
  const technical = object(product?.technicalProfile);
  const source = object(technical.sourceQuality);
  const lines = strings(object(technical.evidence).technicalLines);
  if (source.livePageUsed !== true || source.officialPageStatus !== 200 || !lines.length) return null;
  try {
    const url = new URL(String(source.officialProductUrl ?? ""));
    const slug = url.pathname.match(/\/product\/([^/]+)\/?$/i)?.[1];
    if (url.protocol !== "https:" || !["www.wyrestorm.com", "wyrestorm.com"].includes(url.hostname) || tidy(slug) !== tidy(sku)) return null;
    return { url: url.href, lines, technical };
  } catch { return null; }
}

// Hoisted so the minifier cannot print the input test's `i` flag immediately
// before the ternary's colon and the output regex's slash (`i:/\b(?:out…)`),
// which the published-surface gate reads as a Windows drive path.
const INPUT_DIRECTION_IN_LINE = /\b(?:in|inputs?)\b/i;
const OUTPUT_DIRECTION_IN_LINE = /\b(?:out|outputs?)\b/i;

const CLASS_CAPABILITIES: Record<Capability, RegExp> = {
  video: /matrix|multiview|video.wall|presentation|switcher|distribution|av.over.ip|avoip|camera|hdbaset|^uc$|communication/,
  audio: /audio|^uc$|communication/,
  usb: /usb|kvm|^uc$|camera|communication/,
  network: /avoip|av.over.ip|networkhd|^control$|camera/,
  control: /control|matrix|switcher|presentation|hdbaset|avoip|av.over.ip|networkhd/,
  power: /./,
  physical: /./,
};

function capturedVideoPorts(value: unknown, lines: string[]): AuditPort[] {
  if (!Array.isArray(value)) return [];
  const supported = new Map<string, AuditPort>();
  for (const item of value) {
    const { category, connector, count, direction, evidence } = object(item);
    if (category !== "video" || typeof count !== "number" || !Number.isInteger(count) || count < 1
      || typeof connector !== "string" || typeof evidence !== "string" || (direction !== "input" && direction !== "output")) continue;
    const countInLine = evidence.match(/^\s*(\d+)\s*[x×]/i)?.[1];
    const directionInLine = direction === "input" ? INPUT_DIRECTION_IN_LINE : OUTPUT_DIRECTION_IN_LINE;
    if (Number(countInLine) !== count || !directionInLine.test(evidence) || !/hdmi|sdi|displayport/i.test(connector)
      || !tidy(evidence).includes(tidy(connector)) || !lines.some((line) => tidy(line) === tidy(evidence))) continue;
    supported.set(tidy(evidence), { connector, count, direction, category, detail: evidence });
  }
  const ports = [...supported.values()];
  return ports.some(({ direction }) => direction === "input") && ports.some(({ direction }) => direction === "output") ? ports : [];
}

export function isCableProfile(profile: AuditableProfile) {
  return profile.productClass?.trim().toUpperCase() === "CABLE";
}

export function buildGovernedProfileAudit(profile: AuditableProfile, product?: Record<string, unknown> | null) {
  const source = sourceCapture(profile.sku, product);
  const specLines = source?.lines ?? [];
  const evidenceMatches = (items: string[]) => distinct(items.filter((item) => tidy(item).length >= 4 && specLines.some((line) => tidy(line).includes(tidy(item)))));
  const domain = (key: Capability, ...fields: string[]) => evidenceMatches(fields.flatMap((field) => strings(object(source?.technical[key])[field])));
  const video = domain("video", "maxResolutions").filter((item) => timing(item));
  const isKnownTiming = (value: string) => {
    const entry = timing(value);
    return entry && video.some((item) => { const match = timing(item); return match?.pixels === entry.pixels && match.rate === entry.rate; });
  };
  const highest = [...video].sort((a, b) => {
    const x = timing(a)!;
    const y = timing(b)!;
    return y.pixels - x.pixels || y.rate - x.rate;
  }).slice(0, 1);
  const cable = isCableProfile(profile);
  const cableDescription = profile.productType ?? "";
  const cableIdentity = [profile.role, cableDescription, ...(profile.transport ?? [])].join(" ");
  const cableManagement = /cable management|cable tidy/i.test(cableDescription);
  const mainsLead = /schuko|wieland|mains lead|mains cable/i.test(cableDescription);
  const usbC = /usb[ -]?c\b/i.test(cableIdentity) && !cableManagement && !mainsLead;
  const cableUsb = /usb/i.test(cableIdentity) && !mainsLead && !cableManagement;
  const cableVideo = !/charge.only|power.only/i.test(cableIdentity) && !cableManagement && !mainsLead
    && (/hdmi|displayport|alt.mode/i.test(cableIdentity) || usbC || Boolean(video.length || profile.maxResolution));
  const cableNetwork = /ethernet|\bcat\s*[5-8][ae]?\b/i.test(cableIdentity) && !cableManagement;
  const power = governedProfileFieldApplicability(profile).power;
  const passive = !cable && /mount|bracket|blanking plate|rack shelf|cable management/i.test([profile.role, profile.productType].join(" "));
  const belongs = (key: Capability) => !passive && (CLASS_CAPABILITIES[key].test((profile.productClass ?? "").toLowerCase()) || strings(profile[key]).length > 0 || (profile.ports ?? []).some((port) => port.category === key));
  const cableUsbLines = specLines.filter((line) => /\busb\s*\d[\d.]*\b|\bsuperspeed\b/i.test(line) && /\d|\bbps\b/i.test(line));
  const powerLines = specLines.flatMap((line, index) => {
    // The label distinguishes power delivered by the cable from its own draw.
    const previous = specLines[index - 1] ?? "";
    if (!/\d\s*(?:m?w|v|a)\b/i.test(line)) return [];
    if (/^power supply$|power delivery/i.test(previous)) return [`Source power specification: ${line}`];
    if (/^max(?:imum)? power consumption$/i.test(previous)) return [`${cable ? "Cable consumption" : "Device consumption"}: ${line}`];
    return /\bpower delivery\b|\b\d+\s*w\s*pd\b/i.test(line) ? [line] : [];
  });

  function row(key: Field, label: string, applies: boolean, current: string[], supported: string[] = [], conflict = false, replacement = supported): ProfileAuditRow {
    const state = !applies ? "N/A" : conflict ? "Conflict" : current.length ? "Recorded" : supported.length ? "Suggestion" : "Check source";
    const change = (state === "Suggestion" || state === "Conflict") && replacement.length && key !== "length" && key !== "io"
      ? { key, value: key === "maxResolution" ? replacement[0] : replacement } : undefined;
    return { key, label, state, current, supported, change };
  }

  const resolution = profile.maxResolution ? [profile.maxResolution] : [];
  const legacyVideo = strings(profile.video);
  const unsupportedTiming = (item: string) => Boolean(video.length && timing(item) && !isKnownTiming(item));
  const ports = (profile.ports ?? []).flatMap(({ count, connector, direction }) => connector ? [`${count ?? 1} × ${connector}${direction ? ` ${direction}` : ""}`] : []);
  const io = profile.inputCount !== undefined || profile.outputCount !== undefined
    ? [`${profile.inputCount ?? "?"} in / ${profile.outputCount ?? "?"} out`] : ports;
  const proposedPorts = capturedVideoPorts(object(source?.technical.io).ports, specLines);
  const ioAudit = row("io", "Routed inputs and outputs", !cable && !passive && (Boolean(io.length || proposedPorts.length) || governedProfileFieldApplicability(profile)["routed-io"]), io, proposedPorts.map(({ detail }) => detail));
  if (ioAudit.state === "Suggestion") ioAudit.change = { key: "ports", value: proposedPorts };
  const transportEvidence = evidenceMatches(strings(source?.technical.transports));
  const rows = [
    row("transport", cable ? "Connection type" : "Signal transport", !cableManagement && !passive, strings(profile.transport), transportEvidence),
    ...(cable ? [row("length", "Cable length", !cableManagement, [cableDescription.match(/\b\d+(?:\.\d+)?\s*m\b(?:\s*\/\s*\d+(?:\.\d+)?\s*ft\b)?/i)?.[0] ?? ""].filter(Boolean))] : []),
    ioAudit,
    row("maxResolution", "Maximum video timing", cable ? cableVideo : belongs("video") || resolution.length > 0,
      resolution, highest, resolution.some(unsupportedTiming)),
    ...(legacyVideo.some(unsupportedTiming) || !cable ? [row("video", "Video capabilities", cable ? cableVideo : belongs("video"), legacyVideo,
      video, legacyVideo.some(unsupportedTiming), distinct([...legacyVideo.filter((item) => !unsupportedTiming(item)), ...video]))] : []),
    row("usb", cable ? "USB data rate and standard" : "USB data and device support", cable ? cableUsb : belongs("usb"), strings(profile.usb),
      cable ? distinct(cableUsbLines) : domain("usb", "versions", "bandwidth", "roles")),
    row("power", usbC ? "USB-C power and consumption" : "Power", cable ? usbC || mainsLead : power && !passive, strings(profile.power),
      distinct([...powerLines, ...(cable ? [] : domain("power", "input", "consumption", "delivery"))])),
    row("network", "Ethernet and networking", cable ? cableNetwork : belongs("network"), strings(profile.network), domain("network", "interfaces", "protocols", "linkSpeeds")),
    row("control", "Control protocols", !cable && belongs("control"), strings(profile.control), domain("control", "protocols")),
    row("audio", "Audio processing and interfaces", !cable && belongs("audio"), strings(profile.audio), domain("audio", "formats", "processing", "networkAudio")),
    ...(!cable ? [row("physical", "Physical and installation", passive || belongs("physical"), strings(profile.physical), domain("physical", "dimensions", "mounting", "weight"))] : []),
  ];
  return { rows, sourceUrl: source?.url };
}

export type GovernedProfileAudit = ReturnType<typeof buildGovernedProfileAudit>;

/** Apply missing fields in bulk. A replacement always needs a separate choice for that field. */
export function applyProfileAuditSuggestions<T extends AuditableProfile>(profile: T, audit: GovernedProfileAudit, conflict?: Field): T {
  const selected = audit.rows.filter((row) => row.change && (conflict ? row.key === conflict && row.state === "Conflict" : row.state === "Suggestion"));
  if (!audit.sourceUrl || !selected.length) return profile;
  const values = Object.fromEntries(selected.flatMap(({ change }) => change ? [[change.key, change.value]] : []));
  return {
    ...profile,
    ...values,
    status: "review-required",
    verifiedBy: undefined,
    verifiedAt: undefined,
    confirmedFields: [],
    evidence: [...(profile.evidence ?? []), {
      sourceType: "official-product-page-canonical-capture",
      sourceUrl: audit.sourceUrl,
      reviewedOn: new Date().toISOString().slice(0, 10),
      reviewer: "Wingman evidence assistant (draft)",
      excerpt: distinct(selected.flatMap(({ supported }) => supported)).join(" · "),
      note: "Prepared from a saved exact-SKU manufacturer capture. Human review is pending.",
    }],
  };
}
