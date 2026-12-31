import type { RoomTemplate, TemplateBomRow } from "./roomTemplates";
import type { DisplayRole, SourceFamily } from "./roomRoleVocabulary";
import type { TemplateArchitectureFamily, TemplateCapability } from "./templateApplicationProfiles";
import { audioDesignNotes, roomAudioBom, validRoomAudio, type RoomAudioDesign } from "./roomTemplateAudio";
import { getTemplateMarketStory, readTemplateMarketStory, type TemplateMarketStory } from "./templateMarketStories";
import { completeProjectServiceRows, type ProjectScopeSectionId } from "./projectScope";
import { hdbtUsbDataRequired } from "./hdbtDisplayReceiver";
import { isDivisibleRoom } from "./discoveryDivisibleRooms";

export type RoomTransport = "apollo" | "hdbt" | "matrix4" | "matrix8" | "hybrid" | "nhd100" | "nhd500" | "nhd600" | "wall" | "studio" | "pods";
export type ScheduleItem = readonly [description: string, qty: number, location: string];
/**
 * Optional whole-room guidance beyond signal transport (see
 * docs/AV_COMPLETE_ROOM_DESIGN_REFERENCE.md §6). Every key is optional and an
 * unpopulated block emits nothing, so authored designs adopt layers gradually
 * without regressing the existing catalogue.
 */
export type RoomCompletionDesign = {
  humanFactors?: {
    farthestViewerMetres?: number;
    contentClass?: "bdm" | "adm";
    ambientLight?: "controlled" | "daylight" | "high-ambient" | "outdoor";
    speechPrivacy?: boolean;
    cameraFov?: string;
  };
  controlExperience?: {
    operator: "teacher" | "facilitator" | "volunteer" | "professional" | "public";
    scheduling?: boolean;
    monitoring?: "none" | "basic" | "24-7-noc";
  };
  environment?: {
    rt60Target?: string;
    acousticTreatment?: "none" | "light" | "moderate" | "heavy";
    illuminationControls?: boolean;
    rackThermal?: "passive" | "forced" | "hvac-cooled";
  };
  assurance?: {
    acceptanceTest?: boolean;
    trainingAudience?: string;
    warrantyTier?: "return-to-base" | "advance-replacement" | "on-site-nbd" | "24-7-mission-critical";
    monitoringContract?: boolean;
    sparesHeld?: string;
  };
  compliance?: {
    assistiveListening?: "required" | "recommended" | "not-required";
    lifeSafetyAudioPriority?: boolean;
    recordingConsentPolicy?: string;
    cameraPrivacy?: string;
    informationClassification?: string;
  };
};
export type RoomDeploymentDesign = {
  id: string; name: string; vertical: string; space: string; construction: string; occupancy: string;
  activity: string; transport: RoomTransport; sources: ScheduleItem[]; outputs: ScheduleItem[];
  /** What the displays are for. Declared only where the space check reads it. */
  roles?: DisplayRole[];
  /** What feeds the room. Declared only where the space check reads it. */
  sourceFamilies?: SourceFamily[];
  speakers: number; microphones: number; audio: RoomAudioDesign; uc?: "byod" | "room"; recording?: boolean;
  signage?: boolean; resilience?: boolean; accessibility?: boolean;
  inputExtensions?: number;
  ucHostCount?: number;
  /** Use a local presentation switcher (two HDMI and two USB-C inputs, two HDMI
   * outputs, separate USB host switching and MST) as the matrix4 room core
   * instead of the generic 4x4 HDMI matrix plus display extenders. */
  presentationCore?: boolean;
  /** Authored scope rows. \`scopeSection\` places the row in the room's schedule
   * beside the work it belongs to instead of the catch-all additional section. */
  additionalScope?: Array<{ key: string; description: string; qty: number; notes: string; scopeSection?: ProjectScopeSectionId }>;
  rationale: string; alternative: string; constraints: string[];
  completion?: RoomCompletionDesign;
  /** Authored market story. Published designs resolve theirs by id; custom designs may carry one directly. */
  story?: TemplateMarketStory;
};
export type RoomConcept = {
  statement: string; environment: string; construction: string; occupancy: string;
  sources: ScheduleItem[]; outputs: ScheduleItem[]; sourceCount: number; outputCount: number;
  roles?: DisplayRole[]; sourceFamilies?: SourceFamily[];
  transport: RoomTransport; architectureFamily: TemplateArchitectureFamily;
  rationale: string; alternative: string; signalFlow: string[]; capabilities: TemplateCapability[];
  audio?: RoomAudioDesign;
  /** Authored whole-room completion block, preserved for the checklist surface. */
  completion?: RoomCompletionDesign;
  /** Authored real-world market story: requirement, situation, room-in-use, success and decisions. */
  story?: TemplateMarketStory;
};
export function readRoomConcept(value: unknown): RoomConcept | undefined {
  if (!value || typeof value !== "object") return undefined;
  const c = value as RoomConcept;
  if (![c.statement, c.environment, c.construction, c.occupancy, c.rationale, c.alternative].every((text) => typeof text === "string")) return undefined;
  const validFamily = c.transport in families
    && (c.architectureFamily === families[c.transport] || (c.transport === "matrix4" && c.architectureFamily === "Presentation"));
  if (!validFamily) return undefined;
  const schedule = (items: unknown): items is ScheduleItem[] => Array.isArray(items) && items.every((item) => Array.isArray(item) && typeof item[0] === "string" && Number.isInteger(item[1]) && item[1] > 0 && typeof item[2] === "string");
  if (!schedule(c.sources) || !schedule(c.outputs) || c.sourceCount !== total(c.sources) || c.outputCount !== total(c.outputs)) return undefined;
  if (!Array.isArray(c.signalFlow) || !c.signalFlow.every((line) => typeof line === "string") || !Array.isArray(c.capabilities)) return undefined;
  const allowed = new Set(["video", "audio", "microphones", "uc", "control", "network", "recording", "signage", "resilience", "accessibility"]);
  if (!c.capabilities.every((capability) => allowed.has(capability))) return undefined;
  if (c.audio !== undefined && !validRoomAudio(c.audio)) return undefined;
  // The completion block only drives whole-room guidance display, so it is
  // preserved leniently: a plain object passes through, junk is dropped
  // rather than rejecting an otherwise valid stored concept.
  const completion = c.completion && typeof c.completion === "object" && !Array.isArray(c.completion) ? c.completion : undefined;
  const story = readTemplateMarketStory(c.story);
  const next = { ...c, ...(completion ? { completion } : {}), ...(story ? { story } : {}) };
  return next;
}
const total = (items: ScheduleItem[]) => items.reduce((count, item) => count + item[1], 0);
const families: Record<RoomTransport, TemplateArchitectureFamily> = {
  apollo: "Local UC", hdbt: "HDBaseT", matrix4: "Matrix", matrix8: "Matrix", hybrid: "Hybrid",
  nhd100: "AV over IP", nhd500: "AV over IP", nhd600: "AV over IP", wall: "Video wall", studio: "Local UC", pods: "HDBaseT",
};
/**
 * The SW-130-TX-UK is a transmitter, not half of a fixed pair: it drives any
 * HDBaseT receiver that suits the installed cable run. Only USB data — an
 * interactive surface or USB KVM — needs the matched receiver, because the USB
 * path back to the source lives in that part. Saying otherwise quotes a
 * receiver the room does not need, and leaves the rep unable to value-engineer
 * a long or short run.
 */
const HDBT_RECEIVER_RULE = "Any HDBaseT receiver suited to the cable run will do: the matched receiver is only needed where USB data travels with the picture, for an interactive display or USB KVM.";

const APOLLO_ROOM_SENTENCE = "The Apollo bar supplies the room camera, microphone and loudspeakers, feeds one display over HDMI and works as the USB peripheral of the room computer, which runs the call.";
const APOLLO_GUEST_AT_BAR_SENTENCE = "A guest laptop is a separate presentation input to the bar.";
const APOLLO_GUEST_AT_TABLE_SENTENCE = "A guest laptop at the table reaches the bar's HDMI input through the scheduled source input extension.";
const APOLLO_GUEST_AT_PLATE_SENTENCE = "A guest laptop at the table reaches the bar through the passive table input plate and its short installed HDMI tail.";

function usesPresentationCore(d: RoomDeploymentDesign): boolean {
  return d.transport === "matrix4" && d.presentationCore === true;
}

function presentationCoreDescription(d: RoomDeploymentDesign): string {
  const outputs = total(d.outputs);
  const reach = outputs > 2
    ? "with the scheduled display extension path where a run exceeds HDMI reach"
    : "directly where each display run stays within HDMI reach";
  return `An MX-0402-MST-V2 presentation switcher is the room core: visiting laptops connect to its two HDMI and two USB-C inputs, and it sends the selected picture to ${outputs} HDMI display${outputs === 1 ? "" : "s"} ${reach}. It switches USB host data independently from video, ready for confirmed fixed room USB devices (camera, microphone or touch), and USB-C MST supplies two extended desktops where the laptop and displays support it. Confirm the laptop connector mix, MST and USB-C charging support, installed HDMI reach and whether any fixed room USB peripherals are in scope; USB-C MST is display routing, not USB device switching.`;
}

const descriptions: Record<Exclude<RoomTransport, "hdbt" | "apollo">, string> = {
  matrix4: "An MX-0404-HDMI routes up to four HDMI sources independently to four output ports. Each scheduled display has a complete EX-70-H2 transmitter/receiver set, dedicated category run and short HDMI tails. Design the installed path at 1080p60 with runs at or below 35m; verify the exact resolution and cable limit before approving a higher-format design. USB, microphone and control paths are separate from the video matrix.",
  matrix8: "An MX-0808-KIT-V2 routes up to eight HDMI sources to eight independent HDBaseT zones. Its eight receivers are included in the kit and are not purchased again. Each used zone gets a dedicated category run and HDMI tail, with a 35m maximum design allowance. Mirrored HDMI sockets are not extra independent routes. Confirm the required colour format; 4K60 4:4:4 is not the baseline for this kit.",
  hybrid: "One MX-1007-HYB serves the local room. Up to four display destinations use HDMI outputs with complete EX-70-H2 extender sets; any fifth and sixth destinations use the two native HDBaseT 3.0 outputs with RX3-100 receivers. Source devices present HDMI locally at the rack. The NetworkHD ports are unused in this base design. Audio and USB conferencing are separately scheduled and commissioned.",
  nhd100: "An NHD-120-TX connects each scheduled HDMI source and an NHD-120-RX connects each display. The NHD-CTL-PRO-V2 manages routes over a dedicated 1Gb multicast AV network. Content players and existing video systems supply the scheduled HDMI feeds. The base design shows one source per display. Agreed multi-window layouts require compatible processing.",
  nhd500: "A NetworkHD 500-series encoder connects each scheduled HDMI source. Use NHD-500-E-TX for HDMI-only sources or NHD-500-DNT-TX where the design calls for Dante source audio. An NHD-500-E-RX connects each display over HDMI, and the NHD-CTL-PRO-V2 manages video routing over a 1Gb AV network. Where included, programme audio, USB conferencing and control each follow their own signal path.",
  nhd600: "An NHD-600-TRX in transmit mode connects each HDMI source, and a separate NHD-600-TRX in receive mode connects each display. The NHD-CTL-PRO-V2 manages routes over a 10Gb AV network. The 600-series provides built-in processing for any agreed video wall or multiview layouts. Latency depends on the selected mode and the full display chain.",
  wall: "An SW-0204-VW processes the selected HDMI content into a four-panel LCD canvas. Four short HDMI links feed four matching panels, with one maintained bezel/EDID layout. The panels are outputs of one composition, not four independent routed rooms. A CMS player supplies the correctly proportioned artwork.",
  studio: "Two HDMI cameras feed a production switcher with independent programme and preview outputs. Preview goes to the next-camera display. Programme goes to CAM-0402-NDI-BRG for HDMI confidence monitoring and USB capture on the production computer. Mix microphone audio separately and verify lip sync.",
  pods: `Each pod has its own SW-130-TX-UK transmitter, HDBaseT receiver and display, fed from a local laptop input. Four dedicated HDBaseT links provide four independent spaces without a shared video network. ${HDBT_RECEIVER_RULE} There is no cross-pod source routing or shared conferencing audio in the base scope.`,
};
/** USB data is what makes the transmitter's receiver a matched pair. */
function needsUsbData(d: RoomDeploymentDesign): boolean {
  return hdbtUsbDataRequired(d);
}

/**
 * The HDBaseT link is one switched presentation path, so its sentence has to
 * follow the room it serves: an assembly-hall projector has no touch surface to
 * return, while the interactive teaching panel has its USB host path scheduled.
 * Both facts are read from the design's own schedule, so one shared sentence can
 * no longer describe a projector as a touch display.
 */
function hdbtDescription(d: RoomDeploymentDesign): string {
  const destination = d.outputs.map(([name]) => name.toLowerCase()).join(" ").includes("projector") ? "projector" : "display";
  return `The SW-130-TX-UK selects one HDMI/USB-C presentation source at a time and sends it over a dedicated category cable to the HDBaseT receiver at the far end, then HDMI to the ${destination}.${needsUsbData(d) ? " USB touch return uses the matched USB host/device path, which is why this room takes the matched receiver." : ` ${HDBT_RECEIVER_RULE}`} Design at 1080p60 or 4K30; the receiver's higher rating does not raise the transmitter limit, and USB-C is not a laptop charging supply.`;
}

/**
 * An Apollo room's second sentence says where the guest picture arrives, and
 * that is one fact: the laptop is at the bar, or at the table and reaching the
 * bar by plate and tail, or at the table and reaching it by a scheduled input
 * extension. Writing two of those sentences says it twice, so the table case
 * replaces the bar sentence rather than following it.
 */
function apolloDescription(d: RoomDeploymentDesign): string {
  if (d.uc !== "room") return "The laptop runs the call. A USB-C connection carries DisplayPort video and USB data to the Apollo bar for the camera, microphone and loudspeakers. The bar feeds the display over HDMI. Confirm laptop support for both video and data, cable reach and room coverage.";
  const tableInput = d.sources.some(([name, , location]) => /laptop|guest|present/i.test(name) && /table/i.test(location));
  const guestRoute = !tableInput
    ? APOLLO_GUEST_AT_BAR_SENTENCE
    : d.inputExtensions
      ? APOLLO_GUEST_AT_TABLE_SENTENCE
      : APOLLO_GUEST_AT_PLATE_SENTENCE;
  return `${APOLLO_ROOM_SENTENCE} ${guestRoute}`;
}

/** The architecture sentence for a design; HDBaseT and Apollo are built from their own room. */
function descriptionFor(d: RoomDeploymentDesign): string {
  if (d.transport === "hdbt") return hdbtDescription(d);
  if (d.transport === "apollo") return apolloDescription(d);
  if (d.transport === "studio" && d.uc) return "Two HDMI camera feeds enter CAM-0402-NDI-BRG. The conferencing computer receives the selected camera over USB and feeds the front display over HDMI. Confirm the host ports, camera presets, audio interface and USB reach.";
  if (usesPresentationCore(d)) return presentationCoreDescription(d);
  return descriptions[d.transport];
}

function row(id: string, sku: string, description: string, role: string, qty: number, notes: string): TemplateBomRow {
  return { id, sku, description, role, qty, type: "Required", status: "included", evidence: "Quantity follows the authored room concept and source/output schedule; confirm by site survey.", notes, owner: "wyrestorm" };
}
function optionalProductRow(id: string, sku: string, description: string, role: string, notes: string, qty = 1, scopeSection?: ProjectScopeSectionId): TemplateBomRow {
  return { ...row(id, sku, description, role, qty, notes), type: "Optional", status: "optional", scopeSection, evidence: "Compatible WyreStorm option; include only when confirmed by discovery and the final signal/control design." };
}
function core(d: RoomDeploymentDesign): TemplateBomRow[] {
  const inputCount = total(d.sources), outputCount = total(d.outputs);
  const add = (sku: string, label: string, role: string, qty = 1, notes = descriptionFor(d)) => row(`${d.id}-${role.replace(/\W+/g, "-")}`, sku, label, role, qty, notes);
  if (d.transport === "apollo") return [add("APO-VX20-UC-V2", "Apollo video bar and local presentation core", "Local UC core")];
  // The receiver row names the same choice the sentence describes: the matched
  // part where USB data travels, a receiver chosen for the run where it does not.
  if (d.transport === "hdbt" || d.transport === "pods") return [add("SW-130-TX-UK", "HDMI/USB-C wallplate transmitter", "Presentation input transmitter", outputCount), add("RX-700", needsUsbData(d) ? "Matched display receiver with power supply" : "HDBaseT display receiver with power supply", "Display receiver", outputCount)];
  if (d.transport === "matrix4") {
    if (usesPresentationCore(d)) return [add("MX-0402-MST-V2", "4×2 presentation switcher with USB host switching and MST (2 HDMI + 2 USB-C in, 2 HDMI out)", "Local routing core")];
    return [add("MX-0404-HDMI", "4×4 HDMI matrix", "Local routing core"), add("EX-70-H2", "Complete HDBaseT extender set (TX and RX)", "Display extension set", outputCount)];
  }
  if (d.transport === "matrix8") return [add("MX-0808-KIT-V2", "8×8 HDBaseT matrix kit including eight receivers", "Local routing core")];
  if (d.transport === "hybrid") return [add("MX-1007-HYB", "Local hybrid presentation matrix", "Local routing core"), add("EX-70-H2", "Complete HDMI-output extension set (TX and RX)", "Display extension set", Math.min(4, outputCount)), ...(outputCount > 4 ? [add("RX3-100", "HDBaseT 3.0 receiver", "Display receiver", outputCount - 4)] : [])];
  if (d.transport === "wall") return [add("SW-0204-VW", "Four-output LCD video wall processor", "Video wall core")];
  if (d.transport === "studio") return [add("CAM-0402-NDI-BRG", "Camera bridge with HDMI and USB programme output", "Camera production bridge")];
  const controller = add("NHD-CTL-PRO-V2", "NetworkHD route controller", "AV routing controller");
  if (d.transport === "nhd600") return [controller, add("NHD-600-TRX", "600-series transceiver configured as transmitter", "Source encoder", inputCount), add("NHD-600-TRX", "600-series transceiver configured as receiver", "Display decoder", outputCount)];
  if (d.transport === "nhd100") return [controller, add("NHD-120-TX", "120-series source encoder", "Source encoder", inputCount), add("NHD-120-RX", "120-series display decoder", "Display decoder", outputCount)];
  const encoder = d.audio.dante
    ? add("NHD-500-DNT-TX", "500-series source encoder with Dante/AES67 audio output", "Source encoder", inputCount)
    : add("NHD-500-E-TX", "500-series HDMI source encoder", "Source encoder", inputCount);
  return [controller, encoder, add("NHD-500-E-RX", "500-series HDMI display decoder", "Display decoder", outputCount)];
}

function completeScope(d: RoomDeploymentDesign): TemplateBomRow[] {
  const rows: TemplateBomRow[] = [], inputs = total(d.sources), outputs = total(d.outputs);
  const networked = d.transport.startsWith("nhd"), integrated = d.transport === "apollo";
  const presentationCore = usesPresentationCore(d);
  const divisible = isDivisibleRoom({
    roomText: `${d.name} ${d.space} ${d.activity} ${d.rationale} ${d.constraints.join(" ")}`,
  });
  const modeControlNote = divisible ? " This room has separate and combined operating modes: provide a control preset and partition-state interlock for every mode, and isolate video, USB, audio and control between partitions when separated." : "";
  const add = (key: string, description: string, qty: number, notes: string, owner = "integrator", scopeSection?: ProjectScopeSectionId) => {
    rows.push({
      ...row(`${d.id}-${key}`, `BY-OTHERS-${key.toUpperCase()}`, description, `${description} by others`, qty, notes),
      type: "Validate", status: "validate", evidence: "Scope allowance only. Select and verify a compatible manufacturer and model before design sign-off.",
      owner, manufacturer: "", model: "", scopeSection,
    });
  };
  d.sources.forEach(([description, qty, location], i) => add(`source-${i + 1}`, description, qty, `Source position: ${location}. Supply or confirm the existing device, authorised content/software and the nominated HDMI/USB-C interface. Include power, mounting and any required output adapter. Source HDMI tails are at most 5m unless an input extension is explicitly scheduled.`, "customer"));
  d.outputs.forEach(([description, qty, location], i) => add(`display-${i + 1}`, description, qty, `Output position: ${location}. Select an HDMI-equipped model for viewing distance, brightness and operating hours; prove readability from the furthest seat.`));
  add("mounts", "Display/projector mounts and structural fixings", outputs, `One mounting assembly per output, including a screen where projection is selected. ${d.construction} Confirm load rating, sightlines, ventilation and safe service access.`);
  rows.push(...roomAudioBom(d.id, d.audio, d.microphones));
  if (d.uc) {
    const hostCount = d.ucHostCount ?? 1;
    if (!integrated && d.transport !== "studio") {
      const largeRoom = /lecture|theatre|auditorium|courtroom|large|command|operations/i.test(`${d.name} ${d.space} ${d.occupancy}`);
      const cameraSku = largeRoom ? "CAM-420-PTZ" : "CAM-210-PTZ";
      rows.push(optionalProductRow(`${d.id}-uc-camera-option`, cameraSku, `${cameraSku} · dedicated UC camera`, "UC camera option",
        `Select this WyreStorm USB/HDMI PTZ camera where the room needs a separate camera; verify its field of view, mounting, host USB path, format and platform compatibility against the actual room. ${largeRoom ? "The room scale suggests the 4K dual-lens model; confirm coverage on survey." : "Step up to the 4K dual-lens model only if the room coverage or framing requirement calls for it."}`));
      add("uc-camera", "Camera field-of-view and platform confirmation", hostCount, `The listed WyreStorm camera is an option, not an assumed fit. Confirm framing, host input, platform support and mounting on survey; choose a compatible alternative if required.`);
    }
    add("uc-host", d.uc === "room" ? "Room conferencing console, compute integration and platform licence" : "BYOD conferencing host, software and USB access", hostCount, d.uc === "room" ? "Complete a supported compute/console/licence bundle and verify peripheral compatibility. Where compute is named in the source schedule, fulfil that line rather than buying a second PC. The video bar is a USB peripheral, not a standalone Teams/Zoom Room." : "Use the laptop in the source schedule where present; otherwise supply one approved conferencing laptop. This allowance completes software/licensing and host connectivity without duplicating an existing computer.", "customer");
    if (!integrated) {
      if (d.transport === "nhd500") {
        rows.push(optionalProductRow(`${d.id}-uc-usb`, "NHD-USB-TRX", "NHD-USB-TRX · USB 2.0 over IP extension pair", "USB device management option",
          "Use one host-side and one room-side transceiver when the conferencing host and room camera/microphone peripherals are separated over the NetworkHD 500 fabric. Confirm the peripheral and host work within the supported USB 2.0 mode, including transfer type, simultaneous camera and microphone load, power and hub limits. For a device requiring USB 3.x, plan a separate qualified point-to-point USB path.", 2));
      }
      add("usb-path", "USB host switching/extension and compliant USB cables", hostCount, "Per host: name host and device ends, select tested USB bandwidth/distance, include power/hubs and any required HDMI content capture. HDMI matrix routing does not switch USB. Include the NHD-USB-TRX option only where the NetworkHD 500 USB path is appropriate. Verify which host is active in each operating mode.");
    }
    if (integrated) add("uc-mount", "Video bar bracket and mounting allowance", 1, "Use the included mounting hardware where suitable; select a compatible additional bracket only if needed. Camera, microphone, DSP and speakers are inside the Apollo bar; no separate room audio package is assumed. Acoustic treatment is separately scheduled.");
  }
  if (!d.uc && presentationCore) {
    add("usb-path", "USB host switching, device ports and compliant USB cables", 1, "The MX-0402-MST-V2 switches USB host data independently from video. Confirm whether fixed room USB devices (camera, microphone, capture or touch) are in scope; when none are scheduled, each visiting laptop uses its own camera and microphone. Include switched USB 3.x cabling, power/hubs and bandwidth testing for the selected host, and define what happens to room devices when a laptop disconnects. USB-C MST is display routing, not USB device switching.");
  }
  const sourceBrief = `${d.activity} ${d.sources.map(([name]) => name).join(" ")}`;
  if (!integrated && !presentationCore && (d.uc || /guest laptop|visiting laptop|wireless|casting/i.test(sourceBrief))) {
    const wirelessSku = "SW-640L-TX-W";
    const workflow = d.uc
      ? "Evaluate this option when a wireless laptop also needs the room camera and microphone. Verify the supported dongle and which host owns the USB devices."
      : "Evaluate this option when a guest needs to cast a picture to the room display.";
    rows.push(optionalProductRow(`${d.id}-wireless-presentation`, wirelessSku, `${wirelessSku} · wireless presentation option`, "Wireless casting option",
      `${workflow} Verify the casting protocols, guest network policy, signal format and an available HDMI input on the room system before adding it to the schedule.`));
    rows.push(optionalProductRow(`${d.id}-wireless-dongle-option`, "APO-DG2", "APO-DG2 · wireless casting/conferencing dongle accessory for SW-640L-TX-W", "Wireless casting option",
      "Optional visitor-laptop dongle accessory for the SW-640L-TX-W wireless core when a confirmed plug-in button workflow is required. APO-DG2 is not a standalone receiver and is not compatible with MX-0402-MST-V2. Quote the active APO-DG2 only; the brochure's APO-DG2-PRO variant is not currently spec-ready. Verify laptop USB-C host support, firmware/pairing, network policy and wireless UC/BYOM room-device access before including it.", 1, "control"));
  }
  rows.push(optionalProductRow(`${d.id}-control-keypad-option`, "SYN-KEY10", "SYN-KEY10 · Synergy 10-button keypad controller", "Room control option",
    "Optional simple wall keypad for fixed source and display buttons over RS-232 or IP. SYN-KEY10 includes a 1-gang US backbox/plate; confirm regional backbox and labelling needs (or choose an approved regional keypad such as SYN-KEY12-UK-EU) and confirm who programs and commissions the buttons.", 1, "control"));
  rows.push(optionalProductRow(`${d.id}-control-touch-option`, "SYN-TOUCH10-V3", "SYN-TOUCH10-V3 · Synergy all-in-one touch panel", "Room control option",
    "Optional 10.1-inch PoE room touch panel for source selection and display control over IP/RS-232. Add SYN-CTL-HUB where a controlled device needs RS-232, relay or IR conversion. SYN-TOUCH10-V3 supersedes the discontinued SYN-TOUCH10/V2 and is not a Synergy Flow panel; confirm current availability, drivers and programming owner. Its governed approval currently blocks it from proposal/recommendation selection until commercial review is confirmed, so verify eligibility before quoting it from this optional row.", 1, "control"));
  rows.push(optionalProductRow(`${d.id}-control-touch-bridge-option`, "SYN-CTL-HUB", "SYN-CTL-HUB · IP to RS-232, relay and IR protocol bridge", "Room control option",
    "Optional protocol bridge for SYN-TOUCH10-V3 or another IP controller when a display, projector, lift or other device needs RS-232, relay or IR control. It is not a standalone room controller or touch panel; pair it with the confirmed IP control interface and confirm drivers, programming and power.", 1, "control"));
  rows.push(optionalProductRow(`${d.id}-control-flow-processor-option`, "SYN-CTL-FL10", "SYN-CTL-FL10 · Synergy Flow automation processor", "Room control option",
    "Optional central Synergy Flow automation processor with network, RS-232/422/485, IR, GPIO and relay control for room scenes, multi-device logic and divisible-room presets. Pair it with SYN-TP10-B or another compatible interface; confirm drivers, programming owner, licensing and current availability.", 1, "control"));
  rows.push(optionalProductRow(`${d.id}-control-flow-panel-option`, "SYN-TP10-B", "SYN-TP10-B · Synergy Flow dedicated touch panel", "Room control option",
    "Optional 10.1-inch PoE touch panel for Synergy Flow; it pairs with and requires the matching SYN-CTL-FL10 processor and is not a standalone NetworkHD controller. Choose it instead of SYN-TOUCH10-V3 when Synergy Flow logic, scenes or partition presets are needed. Confirm current availability, programming and whether the free NetworkHD Touch App on a customer tablet is sufficient for simple source routing.", 1, "control"));
  if (integrated && /meeting|huddle|boardroom|conference|training|collaboration/i.test(`${d.name} ${d.space}`)) {
    rows.push(optionalProductRow(`${d.id}-apollo-extension-mic`, "APO-SKY-MIC", "APO-SKY-MIC · Apollo companion ceiling microphone", "UC microphone option",
      "Optional microphone extension for compatible Apollo VX20 rooms when the integrated pickup does not cover the furnished seating plan. Verify the exact VX20 generation, microphone count, extension path and USB host before issue."));
    rows.push(optionalProductRow(`${d.id}-apollo-casting`, "APO-DG2", "APO-DG2 · Apollo wireless casting/conferencing dongle", "Wireless casting option",
      "Optional Apollo wireless casting/conferencing accessory. Confirm APO-VX20-UC-V2 compatibility and required wireless conferencing workflow; the bar also supports its own casting options."));
  }
  if (d.transport === "studio" && !d.uc) add("production-host", "Production computer, USB ingest cable and recording software", 1, "Connect bridge USB video and the audio mixer interface to the same host; include headphones, monitoring and sync test. This computer also fulfils the recording-platform allowance; do not purchase a second recording PC.");
  if (d.recording) add("recording", "Capture/streaming appliance or ingest interface, storage and licences", 1, "One complete platform allowance. Provide a supported camera/programme ingest, separate agreed audio feed, network connectivity, recording consent, retention and access controls. A display decoder alone is not a recorder.");
  if (d.recording) {
    add("capture-feed", "Presentation/programme recording split and ingest interface", 1, "One selected programme feed: include a format-compatible HDMI distribution amplifier or a verified source loop-out, signal cables and capture input. This branch does not consume a scheduled display destination. Multiple isolated recordings need additional ingest channels and storage.", "integrator", "control");
    if (!d.sources.some(([name]) => /camera|vision|programme/i.test(name))) add("capture-camera", "Lecture/training camera with power, mount and capture connection", 1, "One presenter view into the capture platform; provide a second video ingest channel and synchronise it with presentation and audio.");
  }
  if (d.signage) add("cms", "Content management licences, scheduling and monitoring", inputs, "One allowance per scheduled content player/feed; the source devices are counted above. Confirm ownership, network access, recurring subscriptions, permitted content and local playback on WAN loss.", "customer");
  add("room-control", networked ? "Room control choice and integration" : "Room operation, source selection and display/audio control", 1, (networked
    ? "Choose one control route: the free NetworkHD Touch App on a customer/integrator tablet for NetworkHD source routing; WyreStorm Synergy Flow with its dedicated SYN-TP10-B touch panel and matching SYN-CTL-FL10 processor for room scenes and broader automation (confirm current availability); SYN-TOUCH10-V3 touch panel for room control (add SYN-CTL-HUB for RS-232/relay/IR; confirm proposal approval); SYN-KEY10 keypad for fixed buttons; or a named third-party control system. NHD-CTL-PRO-V2 supplies NetworkHD routes, not full room automation. Confirm the selected controller, drivers, USB/audio/display control, programming and owner before issue."
    : "Choose one control route: automatic switching, front-panel buttons or the remote where practical; SYN-KEY10 wall keypad for fixed source/display buttons; SYN-TOUCH10-V3 touch panel for source and display control (add SYN-CTL-HUB for RS-232, relay or IR; confirm proposal approval); SYN-CTL-FL10 Synergy Flow processor with SYN-TP10-B dedicated touch panel for scenes, automation and divisible-room modes; or a named third-party control system. Confirm the selected controller, drivers, USB/audio/display control, programming and owner before issue.") + modeControlNote);
  if (networked) {
    const usbEndpoints = d.uc && d.transport === "nhd500" ? 2 : 0;
    const ports = inputs + outputs + 3 + usbEndpoints;
    const switches = Math.ceil(Math.ceil(ports * 1.2) / 24);
    add("av-switch", `${d.transport === "nhd600" ? "10Gb" : "1Gb"} managed AV switch — 24 usable endpoint ports`, switches, `${inputs} encoder + ${outputs} decoder + 1 controller + 2 management/control connections${usbEndpoints ? ` + ${usbEndpoints} USB-over-IP endpoints` : ""} = ${ports} access ports; ${Math.ceil(ports * 1.2)} ports including 20% expansion. Select supported hardware with separately provisioned non-blocking uplinks, multicast settings and the full endpoint PoE budget. Verify switch placement and expand this quantity if distributed locations require it.`);
    add("network-uplinks", "AV network uplinks, fibre/optics, patching and configuration", 1, "Measured system allowance: engineer inter-switch capacity from concurrent streams, source placement and link oversubscription. Fibre links need matching optics at both ends; do not assume one 1Gb uplink carries every stream.");
  }
  add("power-rack", "Equipment rack/furniture, PDU, ventilation and mains outlets", 1, "One measured system allowance; locate core equipment in the nominated cupboard/rack, allow service access, include local device PSUs and every display/source outlet. Confirm electrical works and earthing ownership.");
  add("signal-cabling", "CCTS: HDMI/USB patch cables, category runs, terminations and labels", 1, `${inputs} source and ${outputs} destination positions. ${networked ? `${inputs + outputs} endpoint network drops plus controller/control links; HDMI tails at every source and screen.` : "One dedicated point-to-point output run per remote display, with HDMI tails at both ends; USB/audio/control runs are additional."} Quantity 1 is a measured cable schedule allowance, not one cable. Include containment, bend radius, fire stopping and test certification.`);
  if (d.resilience) add("ups-recovery", "UPS, recovery procedures and operational spares", 1, "One engineered system allowance: size UPS load/runtime, document single points of failure, select spare endpoints/PSUs and test recovery. A single controller or switch is not a redundant design.");
  if (d.accessibility) add("accessibility", "Assistive listening and accessible controls/captioning", 1, "One site-specific system allowance; select hearing assistance, signage and captioning provision with the venue, and commission it with the room audio system.");
  add("labour", "Installation labour, access equipment and making good", 1, "Measured labour allowance: survey cable routes and access restrictions, quantify engineering days, lifting, furniture/ceiling works and out-of-hours attendance.");
  add("commissioning", "Programming, commissioning, acceptance testing and training", 1, "System allowance: exercise every source/output route, audio/USB path, start/stop sequence and recovery mode; record results and train the operators.");
  add("design", "Survey, project management, CAD/Visio and as-built documentation", 1, "System allowance: issue room elevations, source/output schedule, schematics, rack/power drawings, cable schedule and responsibility matrix before installation.");
  if (d.transport === "studio" && d.roles?.includes("preview")) add("production-switcher", "Production switcher with independent programme and preview", 1,
    "Specify two camera HDMI inputs and separate simultaneous HDMI programme and preview outputs. Confirm input timing, frame synchronisation and the bridge input limit of 4K30. A mirrored output cannot provide next-camera preview.");
  for (const item of d.additionalScope ?? []) add(item.key, item.description, item.qty, item.notes, "integrator", item.scopeSection);
  return rows;
}

const warrantyLabels: Record<NonNullable<NonNullable<RoomCompletionDesign["assurance"]>["warrantyTier"]>, string> = {
  "return-to-base": "return-to-base repair",
  "advance-replacement": "advance replacement",
  "on-site-nbd": "on-site next-business-day",
  "24-7-mission-critical": "24/7 mission-critical response",
};

/**
 * Whole-room guidance rows and notes from the optional completion block
 * (docs/AV_COMPLETE_ROOM_DESIGN_REFERENCE.md §2/§6): experience and human
 * factors, control experience, environment, assurance and compliance. An
 * unpopulated block contributes nothing, so designs adopt layers gradually.
 */
function completionScope(d: RoomDeploymentDesign): { rows: TemplateBomRow[]; notes: Array<{ label: string; description: string }> } {
  const rows: TemplateBomRow[] = [];
  const notes: Array<{ label: string; description: string }> = [];
  const completion = d.completion;
  if (!completion) return { rows, notes };
  const add = (key: string, description: string, qty: number, notes: string, scopeSection?: ProjectScopeSectionId) => {
    rows.push({
      ...row(`${d.id}-${key}`, `BY-OTHERS-${key.toUpperCase()}`, description, `${description} by others`, qty, notes),
      type: "Validate", status: "validate", evidence: "Scope allowance only. Select and verify a compatible manufacturer and model before design sign-off.",
      owner: "integrator", manufacturer: "", model: "", scopeSection,
    });
  };

  const hf = completion.humanFactors;
  if (hf) {
    const viewer = hf.farthestViewerMetres;
    if (viewer !== undefined) {
      const className = hf.contentClass === "adm" ? "analytical decision-making content" : "basic decision-making content";
      notes.push({ label: "Image size and reading distance", description: `The farthest viewer sits about ${viewer} m away. Size the display for ${className} at that distance using AVIXA DISCAS (V202.01) before fixing the model; a larger room or denser content pushes the image size up, not the resolution.` });
    }
    const ambient = hf.ambientLight;
    if (ambient && ambient !== "controlled") {
      const brightness: Record<Exclude<NonNullable<typeof ambient>, "controlled">, string> = {
        daylight: "daylight-controlled spaces typically need 500–700 nit-class panels with strong anti-reflection handling",
        "high-ambient": "high-ambient/shopfront positions typically need 2,000–2,500+ nit panels or shading",
        outdoor: "outdoor positions need high-nit, temperature-rated direct-view LED with service access",
      };
      notes.push({ label: "Brightness versus ambient light", description: `The stated ambient condition (${ambient}) drives panel brightness: ${brightness[ambient]}. Confirm the measured ambient level on survey; a domestic-grade panel will look washed out and reflects the room back at the audience.` });
    }
    if (hf.speechPrivacy) {
      add("sound-masking", "Sound masking / speech-privacy system (emitters, control and tuning)", 1, "One measured allowance: emitters and control tuned to the stated privacy requirement, with comfort and acoustic survey. Isolation (wall/floor construction) is a building scope decision and is separate from masking.", "audio");
      notes.push({ label: "Speech privacy", description: "The design assumes conversations must not be intelligible outside the room. Masking emitters plus partition/isolation scope deliver that; a conferencing bar or DSP does not." });
    }
    if (hf.cameraFov) {
      notes.push({ label: "Camera field of view", description: `${hf.cameraFov}. Verify at the table/room in furnished conditions: a camera that crops the farthest participant defeats the conferencing investment regardless of video quality.` });
    }
  }

  const control = completion.controlExperience;
  if (control) {
    const operatorGuidance: Record<typeof control.operator, string> = {
      teacher: "The daily operator is a teacher with no AV training: input select, volume and one call/presentation action must be reachable in one gesture each, labelled in plain language.",
      facilitator: "The daily operator is a trained facilitator: presets for the named activity modes are expected, with a documented reset-to-default action.",
      volunteer: "The daily operator is an untrained volunteer: everything above mute/volume must run from presets; document a start-up and shut-down card kept in the room.",
      professional: "The daily operator is a professional control-room/operator audience: role-based access, per-operator presets and an operations runbook are part of acceptance.",
      public: "Some interaction is public-facing: self-explanatory interfaces only, with nothing operator-sensitive reachable from the public surface.",
    };
    notes.push({ label: "Who operates this room", description: operatorGuidance[control.operator] });
    if (control.scheduling) {
      add("scheduling-panel", "Room scheduling panel and calendar/licence integration", 1, "One allowance per room: door/outside-panel, PoE, platform integration and licensing. Booking data prevents ghost bookings and is a common omission in first-time room builds.");
      notes.push({ label: "Room scheduling", description: "A scheduling panel tied to the room's calendar is scheduled scope: without it, ad-hoc use collides with booked meetings and the room appears permanently busy or permanently free." });
    }
    if (control.monitoring === "24-7-noc") {
      add("monitoring-noc", "24/7 monitoring and response contract (NOC/SLA)", 1, "One contractual allowance: device health, licence expiry, alert routing, response times and escalation. 24/7 rooms are operated, not just installed; an unmonitored critical room fails silently.");
      notes.push({ label: "Monitoring and response", description: "This room is stated as continuously operated: specify a monitoring/NOC arrangement with defined response times. Remote health dashboards without a contracted response are not monitoring." });
    } else if (control.monitoring === "basic") {
      notes.push({ label: "Basic monitoring", description: "Provide at minimum a documented routine check (display power, source availability, call test) and an owner for fault reporting; record it in the handover documentation." });
    }
  }

  const environment = completion.environment;
  if (environment) {
    if (environment.rt60Target) {
      notes.push({ label: "Reverberation target", description: `The design target is ${environment.rt60Target}. Acoustic treatment scope in this template exists to reach that measured target; verify after fit-out with the space furnished, because AEC and DSP shape the signal path but cannot shorten room reverberation.` });
    }
    if (environment.illuminationControls) {
      add("lighting-interface", "Lighting/blind scene integration with the AV control system", 1, "One integration allowance: contact/driver interfaces, scene programming and commissioning with the lighting contractor. Confirm which trade owns dimming drivers before design sign-off.");
    }
    if (environment.rackThermal && environment.rackThermal !== "passive") {
      notes.push({ label: "Rack thermal design", description: environment.rackThermal === "hvac-cooled"
        ? "The equipment load requires space cooling or a dedicated cooling allowance: calculate rack BTU from the final schedule and agree responsibility with the mechanical contractor."
        : "The equipment load requires forced ventilation in the rack: calculate rack BTU from the final schedule and select fans/venting accordingly; a sealed cupboard will thermally throttle or shorten equipment life." });
    }
  }

  const assurance = completion.assurance;
  if (assurance) {
    if (assurance.warrantyTier) {
      notes.push({ label: "Warranty and support tier", description: `State ${warrantyLabels[assurance.warrantyTier]} for the WyreStorm core and the selected third-party lines. Agree the support tier with the client before handover so responsibilities are clear when a fault occurs.` });
    }
    if (assurance.monitoringContract && !(control?.monitoring === "24-7-noc")) {
      add("monitoring-noc", "Monitoring and response contract (NOC/SLA)", 1, "One contractual allowance: device health, licence expiry, alert routing, response times and escalation.");
    }
    if (assurance.sparesHeld) {
      add("spares", "Operational spares package", 1, `One spares allowance per the stated holding (${assurance.sparesHeld}): select items by failure impact and lead time, and record their storage location and refresh date in the handover pack.`);
    }
    if (assurance.trainingAudience) {
      notes.push({ label: "Training", description: `Commissioning includes operator training for ${assurance.trainingAudience}, with a written quick-start guide kept in the room. Training is part of the delivery, not an optional extra.` });
    }
  }

  const compliance = completion.compliance;
  if (compliance) {
    if (compliance.assistiveListening === "required") {
      add("assistive-listening", "Assistive listening system (induction loop / IR / radio) and signage", 1, "One measured allowance: coverage of the stated seating area, feed from the audio system, user signage and commissioning. Assistive listening is a legal accessibility requirement in many jurisdictions; confirm the governing requirement for this venue.");
      notes.push({ label: "Assistive listening", description: "The stated use requires assistive listening provision. Treat it as a required system (feed from the programme/microphone audio, coverage and signage), not an accessory." });
    } else if (compliance.assistiveListening === "recommended") {
      notes.push({ label: "Assistive listening (recommended)", description: "Assistive listening is not mandated for this application but is commonly expected: confirm with the venue whether to include it, and price it as an option if not required." });
    }
    if (compliance.lifeSafetyAudioPriority) {
      add("va-paging-interface", "Voice-alarm / paging priority interface (life-safety mute and override)", 1, "One engineered interface allowance: emergency/voice-alarm override of programme audio, priority hierarchy and mute contacts, designed with the fire/life-safety contractor. Programme audio must always yield to life-safety announcements.", "audio");
      notes.push({ label: "Life-safety audio priority", description: "Programme audio in this space must yield to life-safety/voice-alarm announcements. That interface is a governed, engineered connection designed with the fire/life-safety authority — it is never a software setting on an amplifier." });
    }
    if (compliance.recordingConsentPolicy) {
      notes.push({ label: "Recording consent and retention", description: compliance.recordingConsentPolicy });
    }
    if (compliance.cameraPrivacy) {
      notes.push({ label: "Camera privacy", description: compliance.cameraPrivacy });
    }
    if (compliance.informationClassification) {
      notes.push({ label: "Information classification", description: compliance.informationClassification });
    }
  }

  return { rows, notes };
}

export function createDeploymentTemplate(d: RoomDeploymentDesign): RoomTemplate {
  const sourceCount = total(d.sources), outputCount = total(d.outputs);
  const completion = completionScope(d);
  const capabilities: TemplateCapability[] = ["video", "control"];
  if (d.audio.approach !== "silent") capabilities.push("audio");
  if (d.microphones || d.transport === "apollo") capabilities.push("microphones");
  if (d.uc) capabilities.push("uc");
  if (d.transport.startsWith("nhd")) capabilities.push("network");
  if (d.recording) capabilities.push("recording");
  if (d.signage) capabilities.push("signage");
  if (d.resilience) capabilities.push("resilience");
  if (d.accessibility) capabilities.push("accessibility");
  const statement = `Assumed setting: ${d.space} ${d.construction} Designed for ${d.occupancy}. ${d.activity}`;
  const story: TemplateMarketStory | undefined = d.story ?? getTemplateMarketStory(d.id);
  const schedule = (items: ScheduleItem[]) => items.map(([name, qty, location]) => `${qty} × ${name} (${location})`).join("; ");
  const concept: RoomConcept = {
    statement, environment: d.space, construction: d.construction, occupancy: d.occupancy,
    sources: d.sources, outputs: d.outputs, sourceCount, outputCount, transport: d.transport,
    roles: d.roles, sourceFamilies: d.sourceFamilies,
    architectureFamily: usesPresentationCore(d) ? "Presentation" : families[d.transport], rationale: d.rationale, alternative: d.alternative, capabilities, audio: d.audio,
    signalFlow: [schedule(d.sources), descriptionFor(d), schedule(d.outputs)],
    completion: d.completion,
    story,
  };
  return {
    id: d.id, name: d.name, vertical: d.vertical, application: d.activity, scale: `${d.occupancy} · ${sourceCount} source positions · ${outputCount} outputs`,
    summary: d.activity, customerNarrative: story ? `${story.requirement} ${story.situation} ${statement}` : statement, architecture: descriptionFor(d), concept, story,
    bom: completeProjectServiceRows([...core(d), ...(d.inputExtensions ? [row(`${d.id}-source-extension`, "EX-70-H2", "Complete source-to-input HDBaseT extender set (TX and RX)", "Remote source input extension", d.inputExtensions, "One transmitter at each remote source and one receiver at the room's HDMI input, in the rack or at the video bar. Use dedicated category cable; baseline 1080p60 and routes at or below 35m, with higher formats confirmed separately. These are additional to the display extension sets.")] : []), ...completeScope(d), ...completion.rows], d.id),
    designNotes: [
      ...(story ? [
        { label: "Customer requirement", description: story.requirement },
        { label: "Situation and project trigger", description: story.situation },
        { label: "The room in use", description: story.roomInUse.join(" ") },
        { label: "Success looks like", description: story.successLooksLike.join(" ") },
        { label: "Customer decisions before order", description: story.customerDecisions.join(" ") },
      ] : []),
      { label: "Concept statement", description: statement }, { label: "Source schedule", description: schedule(d.sources) }, { label: "Output schedule", description: schedule(d.outputs) }, { label: "Audio experience and signal path", description: audioDesignNotes(d.audio) }, { label: "Architecture choice", description: d.rationale }, { label: "Alternative approach", description: d.alternative }, ...completion.notes],
    assumptions: [d.space, d.construction, `Occupancy: ${d.occupancy}.`, `${sourceCount} physical video source positions and ${outputCount} physical outputs; spare product ports are not extra sources or displays.`, ...(outputCount > sourceCount ? [`Shared content is intentional: ${sourceCount} scheduled source feeds repeat across ${outputCount} displays; independent content requires additional sources.`] : []), "Required third-party rows are part of the complete system; supplier/model and measured scope must be completed before design sign-off."],
    validationItems: [...d.constraints, "Confirm dimensions, cable lengths, structure, sightlines, acoustics and mains provision by site survey.", "The suppliers, models, quantities, connections, licences and delivery responsibilities for third-party equipment and services are to be agreed.", "Test the complete signal format, HDCP/EDID, audio, USB and control path before customer acceptance."],
    upgradePaths: [d.alternative, "Re-engineer endpoint, processing, cabling, power and control quantities when the source/output schedule changes."],
  };
}
