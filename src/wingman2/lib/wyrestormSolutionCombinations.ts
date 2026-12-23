/**
 * Documented WyreStorm product combinations: structured roles, active SKUs and
 * checks. Data only; matching, guidance and BOM audit live in
 * wyrestormSolutionKnowledge.ts.
 *
 * Where published sources conflict, the combination carries a check instead
 * of a promise.
 */
import { NETWORKHD_CONTROLLER_SKU } from "./networkHdAvoipEquivalence";

export type CombinationRequirement = "required" | "optional";

export type SolutionProductSlot = {
  /** Preferred active SKU for this role. */
  sku: string;
  /** Other active SKUs that can fill the same role. */
  alternatives?: readonly string[];
  /**
   * Additional compatibility-chart-listed SKUs that are not active
   * recommendation alternatives (for example discontinued legacy cards).
   * BOM audits recognise them and copy can mention them; ranking never
   * promotes them as active alternatives.
   */
  chartListedOptions?: readonly string[];
  /** Documented requirement terms that make an alternative the better fit. */
  alternativeKeywords?: Readonly<Record<string, readonly string[]>>;
  /** Maps a selected SKU in another slot to the matching alternative SKU in this slot. */
  pairedAlternatives?: Readonly<Record<string, string>>;
  role: string;
  requirement: CombinationRequirement;
  quantity?: string;
  reason: string;
};

export type SolutionCombination = {
  id: string;
  title: string;
  capability: string;
  summary: string;
  keywords: readonly string[];
  products: readonly SolutionProductSlot[];
  checks: readonly string[];
};

const controllerSlot = (reason = "Required for NetworkHD routing, presets and system management, unless this is an add-on to an existing system that already has a controller."): SolutionProductSlot => ({
  sku: NETWORKHD_CONTROLLER_SKU,
  role: "NetworkHD system controller",
  requirement: "required",
  quantity: "1 per system",
  reason,
});

export const WYRESTORM_SOLUTION_COMBINATIONS: readonly SolutionCombination[] = [
  {
    id: "sw-640l-byod-wireless",
    title: "Wired and wireless BYOD presentation with SW-640L-TX-W",
    capability: "byod-wireless-presentation",
    summary:
      "SW-640L-TX-W combines two HDMI and two USB-C inputs, quad-view composition, two HDMI outputs, USB 3.0 device/host switching and AirPlay/Miracast wireless sharing.",
    keywords: ["sw-640l-tx-w", "sw-640l", "byod presentation", "wireless presentation", "wireless byod", "quad view", "four inputs", "airplay", "miracast", "usb-c presentation", "bring your own device"],
    products: [
      { sku: "SW-640L-TX-W", role: "Presentation switcher and wireless receiver", requirement: "required", reason: "Accepts wired HDMI/USB-C and wireless presenters, composes up to four sources and feeds two displays." },
      { sku: "APO-DG2", role: "Wireless casting dongle", requirement: "optional", reason: "Adds button-based USB-C wireless sharing for compatible hosts." },
      { sku: "SYN-TOUCH10-V3", role: "Room touch controller", requirement: "optional", reason: "Add when users need a fixed touch interface for source selection." },
    ],
    checks: [
      "SW-640L-TX-W has 2 HDMI + 2 USB-C inputs and 2 HDMI outputs. Quad view shows up to four sources on one display; output 2 has a lower video limit.",
      "Confirm wired source resolution, USB 3.0 device/host switching and 60 W USB-C charging before quoting.",
      "Confirm AirPlay/Miracast network requirements and whether APO-DG2 dongles are needed for wireless meetings.",
    ],
  },
  {
    id: "sw-620-byod-wireless",
    title: "Wireless presentation and wired USB-C conferencing with SW-620-TX-W",
    capability: "byod-wireless-presentation",
    summary:
      "SW-620-TX-W has one HDMI and one USB-C input, two HDMI outputs, USB-C MST, up to 100 W charging and native AirPlay/Miracast wireless sharing.",
    keywords: ["sw-620-tx-w", "sw-620", "wireless presentation", "wireless conferencing", "mst", "dual display", "airplay", "miracast", "byod", "usb-c charging"],
    products: [
      { sku: "SW-620-TX-W", role: "Presentation switcher and wireless receiver", requirement: "required", reason: "Switches HDMI and USB-C sources to two displays and supports native wireless casting." },
      { sku: "APO-DG2", role: "Wireless casting dongle", requirement: "optional", reason: "Use where guests need wireless meetings with the room camera and microphones through a compatible dongle." },
      { sku: "SYN-TOUCH10-V3", role: "Room touch controller", requirement: "optional", reason: "Add where users need a simple touch interface for source selection." },
    ],
    checks: [
      "SW-620-TX-W has 1 HDMI + 1 USB-C input and 2 HDMI outputs; wired sources and USB-C MST are specified up to 4K30.",
      "Dual-view shows two sources on one display. USB-C charging is rated up to 100 W.",
      "Native AirPlay/Miracast carries presentation content. Wireless meetings use a compatible APO-DG2 dongle; confirm laptop support.",
    ],
  },
  {
    id: "sw-660-byod-wireless",
    title: "Six-input presentation and conferencing with SW-660-TX-W",
    capability: "byod-wireless-presentation",
    summary:
      "SW-660-TX-W accepts four HDMI and two USB-C sources, provides two HDMI outputs, MST, multiview, USB 3.0, AirPlay/Miracast and up to 60 W USB-C charging.",
    keywords: ["sw-660-tx-w", "sw-660", "six inputs", "wireless presentation", "multiview", "mst", "airplay", "miracast", "byod", "quad view"],
    products: [
      { sku: "SW-660-TX-W", role: "Presentation switcher and wireless receiver", requirement: "required", reason: "Handles six wired inputs plus wireless presenters with dual display outputs and multiview." },
      { sku: "APO-DG2", role: "Wireless casting dongle", requirement: "optional", reason: "Use where guests need wireless meetings with the room camera and microphones through a compatible dongle." },
      { sku: "SYN-TOUCH10-V3", role: "Room touch controller", requirement: "optional", reason: "Add where users need a simple touch interface for source selection." },
    ],
    checks: [
      "SW-660-TX-W has 4 HDMI + 2 USB-C inputs, 2 HDMI outputs, MST, multiview and USB 3.0.",
      "Published headline and detailed input-table claims differ on 4K60 and dynamic charging; the detailed source table lists 4K30 and 60 W, so confirm limits before promising 4K60.",
      "Confirm multiview window count and whether wireless meetings need APO-DG2 dongles.",
    ],
  },
  {
    id: "sw-220-wireless-presentation",
    title: "Wireless presentation with SW-220-TX-W",
    capability: "byod-wireless-presentation",
    summary:
      "SW-220-TX-W combines one HDMI and one USB-C input, native AirPlay/Miracast and room USB devices over USB-C for a single display.",
    keywords: ["sw-220-tx-w", "sw-220", "wireless presentation", "airplay", "miracast", "usb-c", "huddle", "single display"],
    products: [
      { sku: "SW-220-TX-W", role: "Presentation switcher and wireless receiver", requirement: "required", reason: "Offers wired HDMI/USB-C inputs, native wireless casting and USB passthrough for a single display." },
      { sku: "SYN-TOUCH10-V3", role: "Room touch controller", requirement: "optional", reason: "Add where users need a fixed touch interface for source selection." },
    ],
    checks: [
      "SW-220-TX-W has 1 HDMI + 1 USB-C input, one display output and wired source support up to 4K30.",
      "Native wireless casting carries presentation content. Room USB devices connect to the laptop over USB-C.",
      "Confirm display count and whether wireless meetings with the room camera and microphones are needed; use a model with wireless USB host support for that workflow.",
    ],
  },
  {
    id: "mx-0402-mst-v2",
    title: "Four-source wired presentation with USB-C MST: MX-0402-MST-V2",
    capability: "wired-presentation-mst",
    summary:
      "MX-0402-MST-V2 has two HDMI and two USB-C inputs, two HDMI outputs, USB-C MST, USB 3.0 and 4K60 support for conference rooms.",
    keywords: ["mx-0402-mst-v2", "mx-0402", "mst", "usb-c mst", "wired presentation", "dual display", "4k60", "conference switcher", "matrix switcher"],
    products: [
      { sku: "MX-0402-MST-V2", role: "Presentation switcher / matrix", requirement: "required", reason: "Switches four wired sources to two HDMI displays with USB-C MST and USB 3.0 peripheral routing." },
      { sku: "SYN-TOUCH10-V3", role: "Room touch controller", requirement: "optional", reason: "Add where users need a touch interface for source selection and room modes." },
    ],
    checks: [
      "MX-0402-MST-V2 has 2 HDMI + 2 USB-C inputs and 2 HDMI outputs, with USB-C MST for extended dual-display laptops.",
      "Published charging ratings differ between 60 W and 100 W; confirm the hardware revision before specifying more than 60 W.",
      "Confirm laptop MST support, 4K60 source capability, USB 3.0 devices and control method.",
    ],
  },
  {
    id: "mx-0403-h3-mst",
    title: "Three-output conference switching with HDBaseT: MX-0403-H3-MST",
    capability: "wired-presentation-hdbaset",
    summary:
      "MX-0403-H3-MST has two HDMI and two USB-C inputs, two HDMI outputs, a built-in HDBaseT 3.0 output for a remote display, MST and USB 3.2.",
    keywords: ["mx-0403-h3-mst", "mx-0403", "hdbaset", "hdbaseT 3.0", "remote display", "mst", "conference switcher", "three outputs", "usb-c charging"],
    products: [
      { sku: "MX-0403-H3-MST", role: "Presentation switcher / matrix", requirement: "required", reason: "Feeds two local HDMI displays and one HDBaseT 3.0 display run up to 100 m." },
      { sku: "RX3-100", role: "Remote display receiver", requirement: "optional", reason: "Required at the far end when the built-in HDBaseT 3.0 output feeds a remote display." },
      { sku: "SYN-TOUCH10-V3", role: "Room touch controller", requirement: "optional", reason: "Add where users need a touch interface for source selection and room modes." },
    ],
    checks: [
      "MX-0403-H3-MST has 2 HDMI + 2 USB-C inputs, 2 HDMI outputs and one HDBaseT 3.0 output specified up to 100 m.",
      "Pair the HDBaseT output with a compatible receiver such as RX3-100 and verify category cable, distance and USB needs.",
      "USB-C charging is documented at 60 W per port; confirm laptop power needs and MST support.",
    ],
  },
  {
    id: "synergy-sw120-hdbaset",
    title: "Synergy HDMI + USB-C to HDBaseT 3.0: SW-120-TX3 with RX3-100",
    capability: "wired-presentation-hdbaset",
    summary:
      "SW-120-TX3 or SW-120-TX3-UK switches HDMI and USB-C and sends 4K60 4:4:4, USB, control and CEC over HDBaseT 3.0 to RX3-100 up to 100 m.",
    keywords: ["sw-120-tx3", "sw-120-tx3-uk", "rx3-100", "hdbaset 3.0", "synergy transmitter", "usb-c charging", "long run", "in-wall transmitter"],
    products: [
      { sku: "SW-120-TX3", alternatives: ["SW-120-TX3-UK"], alternativeKeywords: { "SW-120-TX3-UK": ["in-wall", "in wall", "uk", "uk variant"] }, role: "HDBaseT 3.0 switching transmitter", requirement: "required", reason: "Switches HDMI and USB-C sources and sends them with USB and control over HDBaseT 3.0; SW-120-TX3-UK is the in-wall UK variant." },
      { sku: "RX3-100", alternatives: ["MX-1007-HYB"], alternativeKeywords: { "MX-1007-HYB": ["matrix input", "hybrid matrix"] }, role: "Display-end HDBaseT receiver / matrix input", requirement: "required", reason: "RX3-100 receives the HDBaseT 3.0 link at the display; local product guidance names MX-1007-HYB as a hybrid matrix input." },
    ],
    checks: [
      "SW-120-TX3 and SW-120-TX3-UK have HDMI + USB-C inputs. USB-C charging up to 60 W requires a compatible power supply sold separately.",
      "RX3-100 pairs with HDBaseT 3.0 transmitters, supports 4K60 4:4:4 up to 100 m on Cat6A and provides USB for cameras, whiteboards and storage.",
      "Product guidance names MX-1007-HYB as a matrix input. Confirm which endpoint is used and its USB, control and resolution limits.",
    ],
  },
  {
    id: "synergy-sw130-hdbaset",
    title: "Synergy in-wall switching to a distant display: SW-130-TX-UK with RX-700, RX-500, SW-515-RX, RX-70-4K or TX-H2X-HDBT",
    capability: "wired-presentation-hdbaset",
    summary:
      "SW-130-TX-UK accepts two HDMI and one USB-C input at the wall and sends video, USB, audio and CEC over HDBaseT. RX-500 covers shorter runs; RX-700 covers up to 100 m. The compatibility chart also lists SW-515-RX, RX-70-4K and the legacy TX-H2X-HDBT card option.",
    keywords: ["sw-130-tx-uk", "sw-130", "rx-700", "rx-500", "sw-515-rx", "rx-70-4k", "tx-h2x-hdbt", "hdbaset receiver", "in-wall switcher", "classroom", "long run", "usb over hdbaset"],
    products: [
      { sku: "SW-130-TX-UK", role: "In-wall HDBaseT switching transmitter", requirement: "required", reason: "Selects between two HDMI and one USB-C source at a 2-gang wall plate and sends them down one HDBaseT link." },
      { sku: "RX-700", alternatives: ["RX-500", "SW-515-RX", "RX-70-4K"], chartListedOptions: ["TX-H2X-HDBT"], alternativeKeywords: { "RX-500": ["short run", "shorter run", "35 m", "35m"], "SW-515-RX": ["switching receiver", "3-input", "3 input", "relays"], "RX-70-4K": ["70 m", "70m", "70 m 4k"] }, role: "Display-end HDBaseT receiver", requirement: "required", reason: "RX-700 completes runs up to 100 m; RX-500 is the shorter-run option where its 35 m 4K / 70 m 1080p limits fit. SW-515-RX is the chart-listed 3-input switching receiver with relays and RX-70-4K covers 70 m 4K; the chart also lists the legacy TX-H2X-HDBT card as a 70 m 4K option. Confirm the chosen receiver." },
    ],
    checks: [
      "SW-130-TX-UK has 2 HDMI + USB-C inputs, CEC and USB routing and uses a 2-gang UK back-box.",
      "RX-700 is documented with SW-130-TX for runs up to 100 m. RX-500 covers 35 m at 4K or 70 m at 1080p. The chart also lists SW-515-RX, RX-70-4K and the legacy TX-H2X-HDBT card option; confirm USB pass-through, power direction and 4K distance for the chosen receiver.",
      "Confirm 4:2:0 is acceptable for the content, the cable grade and USB bandwidth.",
    ],
  },
  {
    id: "synergy-sw510-hdbaset",
    title: "Synergy four-input HDBaseT switching: SW-510-TX with SW-515-RX, RX-700 or TX-H2X-HDBT",
    capability: "wired-presentation-hdbaset",
    summary:
      "SW-510-TX switches HDMI, USB-C, DisplayPort and VGA sources and sends 4K60 4:2:0 video and USB 2.0 over HDBaseT. The compatibility chart documents SW-515-RX and RX-700, plus the legacy TX-H2X-HDBT card option; RX-500 is a shorter-run option up to 35 m at 4K.",
    keywords: ["sw-510-tx", "sw-515-rx", "rx-700", "rx-500", "tx-h2x-hdbt", "hdbaset", "legacy inputs", "displayport", "vga", "usb over hdbaset", "synergy"],
    products: [
      { sku: "SW-510-TX", role: "HDBaseT presentation switcher", requirement: "required", reason: "Switches modern and legacy inputs and sends video and USB 2.0 over one HDBaseT run." },
      { sku: "SW-515-RX", alternatives: ["RX-700", "RX-500"], chartListedOptions: ["TX-H2X-HDBT"], alternativeKeywords: { "RX-700": ["100 m", "100m", "long run"], "RX-500": ["35 m", "35m", "short run", "shorter run"] }, role: "Display-end HDBaseT receiver", requirement: "required", reason: "SW-515-RX is the chart-listed switching receiver for SW-510-TX; RX-700 is the 100 m receiver and RX-500 is the shorter 35 m 4K option; the chart also lists the legacy TX-H2X-HDBT card as a 70 m 4K option." },
    ],
    checks: [
      "SW-510-TX has HDMI, USB-C, DisplayPort and VGA inputs for legacy sources; 4K60 is 4:2:0 and HDBaseT carries USB 2.0.",
      "The compatibility chart documents SW-515-RX and RX-700 for SW-510-TX with 100 m 4K support, plus the legacy 70 m TX-H2X-HDBT card option. RX-500 is documented for shorter 35 m 4K runs; confirm receiver choice, USB/control pass-through and distance.",
      "Confirm the required adapters for legacy sources and whether 4:2:0 output and USB 2.0 bandwidth are acceptable.",
    ],
  },
  {
    id: "inwall-tx35-kit",
    title: "In-wall HDBaseT input with TX-35-IW or TX-35-IWC-KVM and RX-35-POH",
    capability: "wired-presentation-hdbaset",
    summary:
      "TX-35-IW or TX-35-IWC-KVM at the wall pairs with RX-35-POH at the display for runs up to 35 m at 4K. The compatibility chart also lists SW-515-RX as a receiver option for TX-35-IW.",
    keywords: ["tx-35-iw", "tx-35-iwc-kvm", "rx-35-poh", "sw-515-rx", "in-wall hdbaset", "hdbaset", "35m", "single gang"],
    products: [
      { sku: "TX-35-IW", alternatives: ["TX-35-IWC-KVM"], alternativeKeywords: { "TX-35-IWC-KVM": ["usb-c", "usb c", "kvm"] }, role: "In-wall HDBaseT transmitter", requirement: "required", reason: "Sends HDMI (or USB-C and USB KVM on the TX-35-IWC-KVM) from a single-gang wall plate to the display." },
      { sku: "RX-35-POH", role: "Display-end HDBaseT receiver", requirement: "required", reason: "RX-35-POH is the matching receiver for the TX-35-IW transmitter family; it is not a standalone extender." },
    ],
    checks: [
      "Quote the in-wall transmitter together with RX-35-POH. The receiver is the display-end half of the link.",
      "Supports 35 m at 4K (70 m at 1080p) with 4K60 4:2:0, PoH and IR/RS232 passthrough.",
      "For TX-35-IW the compatibility chart also lists SW-515-RX; confirm whether a switching receiver is wanted. TX-35-IWC-KVM carries USB-C video and USB control; confirm the single-gang back-box and USB device needs.",
    ],
  },
  {
    id: "inwall-tx35-kvm",
    title: "In-wall HDMI + USB KVM extension: TX-35-IW-KVM with RX-500",
    capability: "wired-presentation-hdbaset",
    summary:
      "TX-35-IW-KVM carries HDMI and USB KVM from a single-gang wall plate over HDBaseT. The compatibility chart lists RX-500 as its receiver; the product story also names RX-35-POH, so confirm the receiver before quoting.",
    keywords: ["tx-35-iw-kvm", "rx-500", "in-wall kvm", "kvm transmitter", "hdbaset kvm", "single gang kvm", "usb kvm"],
    products: [
      { sku: "TX-35-IW-KVM", role: "In-wall HDMI and USB KVM transmitter", requirement: "required", reason: "Sends HDMI, USB KVM and control from a single-gang wall plate to the display end." },
      { sku: "RX-500", alternatives: ["RX-35-POH"], alternativeKeywords: { "RX-35-POH": ["poh"] }, role: "Display-end HDBaseT receiver", requirement: "required", reason: "RX-500 is the receiver listed for TX-35-IW-KVM in the compatibility chart; RX-35-POH is the PoH receiver named in the product story, so verify before quoting." },
    ],
    checks: [
      "TX-35-IW-KVM carries HDMI, USB KVM and RS-232 pass-through over a 35 m HDBaseT link; confirm the single-gang back-box and USB device needs.",
      "The compatibility chart lists RX-500 with TX-35-IW-KVM (USB and RS-232 pass-through), while the product story names RX-35-POH. Confirm the receiver with WyreStorm pre-sales before quoting.",
      "RX-500 is limited to 35 m at 4K (70 m at 1080p); confirm 4:2:0 is acceptable and check the run length.",
    ],
  },
  {
    id: "nhd-0401-mv-multiview",
    title: "Four HDMI sources on one display: NHD-0401-MV multiview",
    capability: "multiview-composition",
    summary:
      "NHD-0401-MV combines up to four HDMI 2.0 sources into one 4K60 multiview output with six preset layouts. It can run standalone or join a NetworkHD 500 system.",
    keywords: ["nhd-0401-mv", "multiview", "multi-view", "quad view", "four hdmi", "4 hdmi", "combine sources", "one display", "one screen", "picture in picture", "compose sources"],
    products: [
      { sku: "NHD-0401-MV", role: "4-input multiview switcher", requirement: "required", reason: "Combines four HDMI sources into one 4K60 multiview output without compression." },
      { sku: "NHD-CTL-PRO-V2", role: "NetworkHD controller (NetworkHD 500 integration only)", requirement: "optional", reason: "Needed only when pairing NHD-0401-MV with NetworkHD 500 encoders and decoders; standalone use needs no controller." },
    ],
    checks: [
      "NHD-0401-MV has 4 HDMI inputs and 1 HDMI output with six preset multiview layouts and zero-compression 4K60 HDR support.",
      "Standalone use does not require a NetworkHD controller. To add multiview to NetworkHD, pair it with NetworkHD 500 and NHD-CTL-PRO-V2; it is not a NetworkHD 100 or 600 endpoint.",
      "Confirm the required layout, audio source selection and output display capability.",
    ],
  },
  {
    id: "nhd-100-distribution",
    title: "NetworkHD 100 AV-over-IP distribution",
    capability: "av-over-ip-1g",
    summary:
      "NetworkHD 100 distributes H.264/H.265 streams from 100-series encoders to NHD-120-RX decoders under one NHD-CTL-PRO-V2 controller on a managed 1GbE network.",
    keywords: ["networkhd 100", "nhd-100", "nhd-120", "nhd-124", "nhd-120-tx", "nhd-120-rx", "h.264", "h.265", "1g av over ip", "av over ip"],
    products: [
      { sku: "NHD-120-TX", alternatives: ["NHD-124-TX", "NHD-120-IW-TX", "NHD-128-NDI-TRX"], alternativeKeywords: { "NHD-124-TX": ["quad", "quad encoder", "four inputs"], "NHD-120-IW-TX": ["in-wall", "in wall", "2-gang", "2 gang"], "NHD-128-NDI-TRX": ["ndi", "ndi gateway"] }, role: "NetworkHD 100 encoder", requirement: "required", reason: "Encodes an HDMI source (or NDI feed) into a NetworkHD 100 stream; NHD-124-TX is the quad encoder for four inputs, NHD-120-IW-TX is the 2-gang in-wall encoder, and NHD-128-NDI-TRX is the NDI gateway." },
      { sku: "NHD-120-RX", role: "NetworkHD 100 decoder", requirement: "required", reason: "Decodes a 100-series stream back to HDMI at the display." },
      controllerSlot(),
    ],
    checks: [
      "Use one NetworkHD series per video path; do not mix 100-series endpoints with NetworkHD 500 or 600 endpoints.",
      "Specify one NHD-CTL-PRO-V2 controller per system unless adding to an existing NetworkHD system that already has one.",
      "Use a managed 1GbE AV network. Confirm resolution, codec, latency and bandwidth for the 100-series endpoints.",
    ],
  },
  {
    id: "nhd-100-multiview",
    title: "NetworkHD 100 multiview with NHD-150-RX",
    capability: "multiview-composition",
    summary:
      "NHD-150-RX is the NetworkHD 100 multiview display decoder. It combines multiple 100-series streams on one display output and requires NHD-120-series encoders and NHD-CTL-PRO-V2.",
    keywords: ["nhd-150-rx", "networkhd 100 multiview", "networkhd multiview", "multiview over ip", "100 series multiview", "combine network sources", "nhd-120-tx"],
    products: [
      { sku: "NHD-120-TX", alternatives: ["NHD-124-TX", "NHD-128-NDI-TRX"], alternativeKeywords: { "NHD-124-TX": ["quad", "quad encoder", "four inputs"], "NHD-128-NDI-TRX": ["ndi", "ndi inputs"] }, role: "NetworkHD 100 encoder", requirement: "required", reason: "Feeds the sources into the NetworkHD 100 system as encoded streams; NHD-124-TX is the quad encoder for four inputs and NHD-128-NDI-TRX accepts NDI inputs." },
      { sku: "NHD-150-RX", role: "NetworkHD 100 multiview display decoder", requirement: "required", reason: "Combines multiple 100-series streams into one multiview display output." },
      controllerSlot(),
    ],
    checks: [
      "NHD-150-RX works with NetworkHD 120-series encoders (or NHD-128-NDI-TRX for NDI inputs) and NHD-CTL-PRO-V2; do not mix it with NetworkHD 500 or 600 endpoints.",
      "Use a managed 1GbE network and confirm the number of simultaneous feeds, layout presets and output resolution.",
      "For a standalone four-input switcher without AV over IP, use NHD-0401-MV instead.",
    ],
  },
  {
    id: "nhd-500-distribution",
    title: "NetworkHD 500 4K60 AV-over-IP over 1GbE",
    capability: "av-over-ip-1g",
    summary:
      "NetworkHD 500 distributes 4K60 4:4:4 visually lossless AV from 500-series encoders to 500-series decoders under NHD-CTL-PRO-V2 on a managed 1GbE network.",
    keywords: ["networkhd 500", "nhd-500", "nhd-510", "nhd-500-tx", "nhd-500-rx", "4k60", "4k60 av over ip", "1gbe av over ip", "visually lossless", "usb over ip"],
    products: [
      { sku: "NHD-500-TX-V2", alternatives: ["NHD-500-TX", "NHD-500-E-TX", "NHD-510-TX", "NHD-500-IW-TX-V2", "NHD-500-DNT-TX"], alternativeKeywords: { "NHD-500-TX": ["poe only", "poe-only"], "NHD-500-E-TX": ["lite", "value", "cost-focused", "cost focused"], "NHD-510-TX": ["usb-c", "usb c"], "NHD-500-IW-TX-V2": ["in-wall", "in wall", "2-gang", "2 gang"], "NHD-500-DNT-TX": ["dante", "dante audio", "aes67", "2-channel dante"] }, role: "NetworkHD 500 encoder", requirement: "required", reason: "Encodes HDMI sources onto the NetworkHD 500 1GbE stream; NHD-500-TX is the PoE-only baseline encoder, NHD-500-E-TX is the Lite value encoder for cost-focused positions, NHD-510-TX adds a USB-C input, NHD-500-IW-TX-V2 is the 2-gang in-wall encoder, and NHD-500-DNT-TX is the dedicated integrated 2-channel Dante audio and AES67 encoder." },
      { sku: "NHD-500-RX-V2", alternatives: ["NHD-500-RX", "NHD-500-E-RX"], alternativeKeywords: { "NHD-500-RX": ["poe only", "poe-only"], "NHD-500-E-RX": ["lite", "value", "cost-focused", "cost focused"] }, role: "NetworkHD 500 decoder", requirement: "required", reason: "Decodes NetworkHD 500 streams to HDMI at each display; NHD-500-RX is the PoE-only baseline decoder (its governed profile records Dante/AES67 2-channel audio on the current v2 specification) and NHD-500-E-RX is the Lite value decoder for cost-focused positions." },
      controllerSlot(),
      { sku: "NHD-USB-TRX", role: "USB 2.0 over IP extender", requirement: "optional", quantity: "2 per USB link", reason: "Quote in pairs where USB devices such as cameras, touch screens or keyboards must extend over the network." },
      { sku: "NHD-0401-MV", role: "Four-input multiview processor", requirement: "optional", reason: "Add where four local HDMI sources must be combined on one output and shown within the NetworkHD system." },
    ],
    checks: [
      "Use NetworkHD 500 endpoints on the 1GbE video path; do not mix them with NetworkHD 100 or 600 endpoints.",
      "Add one NHD-CTL-PRO-V2 controller per system and a managed 1GbE network with IGMP and QoS. Confirm PoE budget and SFP/RJ45 topology.",
      "For USB 2.0 over IP, add NHD-USB-TRX in pairs and confirm device bandwidth. For four HDMI sources on one local output, add NHD-0401-MV.",
      "Confirm source resolution (up to 4K60 4:4:4), Dante/AES67 needs and whether a 510-TX USB-C or Dante endpoint is needed.",
    ],
  },
  {
    id: "nhd-600-sdvoe",
    title: "NetworkHD 600 10GbE SDVoE, multiview and video wall",
    capability: "av-over-ip-10g",
    summary:
      "NetworkHD 600 uses 10GbE SDVoE for uncompressed, zero-latency 4K60 4:4:4 AV, with transceivers, Dante encoder and a decoder that supports multiview and video walls.",
    keywords: ["networkhd 600", "nhd-600", "nhd-610", "sdvoe", "10g sdvoe", "10g av over ip", "10gbe", "uncompressed av over ip", "zero latency", "10g video wall", "video wall", "nhd-600-trx"],
    products: [
      { sku: "NHD-610-TX-V2", alternatives: ["NHD-600-TRX", "NHD-600-TRXF", "NHD-600-E-TX"], alternativeKeywords: { "NHD-600-TRX": ["transceiver", "encoder or decoder"], "NHD-600-TRXF": ["fiber", "fibre", "sfp", "sfp+", "300 m", "300m", "fiber transceiver", "fibre transceiver", "sfp transceiver", "300 m transceiver", "300m transceiver"], "NHD-600-E-TX": ["e-series", "e series", "poe+", "dedicated encoder"] }, pairedAlternatives: { "NHD-600-E-RX": "NHD-600-E-TX" }, role: "NetworkHD 600 encoder / transceiver", requirement: "required", reason: "Encodes a source onto the 10GbE SDVoE network; transceivers can operate as encoder or decoder, NHD-600-TRXF is the fiber or fibre transceiver reaching up to 300 m over SFP+, and NHD-600-E-TX is the dedicated E-series encoder with PoE+." },
      { sku: "NHD-610-RX", alternatives: ["NHD-600-TRX", "NHD-600-TRXF", "NHD-600-E-RX"], alternativeKeywords: { "NHD-600-TRX": ["transceiver", "encoder or decoder"], "NHD-600-TRXF": ["fiber", "fibre", "sfp", "sfp+", "300 m", "300m", "fiber transceiver", "fibre transceiver", "sfp transceiver", "300 m transceiver", "300m transceiver"], "NHD-600-E-RX": ["e-series", "e series", "poe+", "dedicated decoder"] }, pairedAlternatives: { "NHD-600-E-TX": "NHD-600-E-RX" }, role: "NetworkHD 600 decoder / transceiver", requirement: "required", reason: "Decodes a 10G SDVoE stream to a display; NHD-610-RX supports multiview and video walls, transceivers can operate as encoder or decoder, NHD-600-TRXF is the fiber or fibre transceiver reaching up to 300 m over SFP+, and NHD-600-E-RX is the dedicated E-series decoder with PoE+." },
      controllerSlot(),
    ],
    checks: [
      "NetworkHD 600 requires a managed 10GbE network and NHD-CTL-PRO-V2. Never mix 600 endpoints with NetworkHD 100 or 500.",
      "NHD-600-TRX and NHD-600-TRXF are transceivers; NHD-610-TX-V2 adds Dante/AES67 and NHD-610-RX supports multiview and video wall.",
      "NHD-600-TRXF reaches up to 300 m over 10G fiber SFP+; confirm switch, optics and cabling.",
      "Confirm whether the job needs uncompressed zero-latency 10G or whether 1GbE NetworkHD 500 is sufficient.",
    ],
  },
  {
    id: "ndi-to-networkhd-100",
    title: "Bring NDI cameras into NetworkHD 100 with NHD-128-NDI-TRX",
    capability: "ndi-gateway",
    summary:
      "NHD-128-NDI-TRX bridges NDI camera or network-video workflows into NetworkHD 100 for display on NHD-120-RX decoders or an NHD-150-RX multiview decoder.",
    keywords: ["ndi", "nhd-128-ndi-trx", "ndi gateway", "ndi camera", "ndi to networkhd", "ndi multiview", "ndi bridge"],
    products: [
      { sku: "NHD-128-NDI-TRX", role: "NDI to NetworkHD 100 gateway", requirement: "required", reason: "Brings NDI camera or network-video feeds into the NetworkHD 100 system." },
      { sku: "CAM-0402-NDI-BRG", role: "Multi-camera NDI bridge", requirement: "optional", reason: "Use where several cameras must be switched or composed into one NDI feed before the gateway." },
      { sku: "NHD-120-RX", alternatives: ["NHD-150-RX"], alternativeKeywords: { "NHD-150-RX": ["multiview", "multi-view", "combine streams", "combined view"] }, role: "NetworkHD 100 decoder", requirement: "required", reason: "Shows the stream on a display; NHD-150-RX adds multiview composition." },
      controllerSlot(),
    ],
    checks: [
      "NHD-128-NDI-TRX is the NDI-to-NetworkHD 100 gateway; pair it with NHD-120-RX for single-source displays or NHD-150-RX for multiview.",
      "Add NHD-CTL-PRO-V2 and a managed 1GbE network. Do not route this gateway into NetworkHD 500 or 600 endpoints.",
      "CAM-0402-NDI-BRG adds four NDI inputs and a unified NDI output where several cameras need switching or composition; confirm resolution, latency and audio.",
    ],
  },
  {
    id: "multi-camera-bridge",
    title: "Combine several cameras into one feed with CAM-0402-BRG",
    capability: "multi-camera-bridge",
    summary:
      "CAM-0402-BRG and CAM-0402-NDI-BRG combine multiple cameras or AV sources into one unified USB, HDMI or NDI feed for conferencing, recording or streaming.",
    keywords: ["multi-camera", "camera bridge", "cam-0402-brg", "cam-0402-ndi-brg", "multiple cameras", "camera switching", "combine cameras", "camera to usb", "ndi output"],
    products: [
      { sku: "CAM-0402-BRG", alternatives: ["CAM-0402-NDI-BRG"], alternativeKeywords: { "CAM-0402-NDI-BRG": ["ndi"] }, role: "Multi-camera video bridge", requirement: "required", reason: "Accepts 2 HDMI + 2 USB inputs and creates one unified 4K USB or HDMI output; the NDI version adds NDI inputs and output." },
      { sku: "CAM-210-PTZ", alternatives: ["CAM-420-PTZ", "CAM-210-NDI-PTZ"], alternativeKeywords: { "CAM-420-PTZ": ["4k", "dual-lens", "dual lens"], "CAM-210-NDI-PTZ": ["ndi", "ndi camera"] }, role: "Camera source", requirement: "optional", reason: "Connect cameras where the bridge is used to switch or compose multiple camera views; CAM-420-PTZ is the 4K dual-lens camera option and CAM-210-NDI-PTZ is the NDI camera option." },
    ],
    checks: [
      "CAM-0402-BRG accepts 2 HDMI + 2 USB inputs and outputs one USB or HDMI feed. CAM-0402-NDI-BRG adds four network NDI inputs and NDI output.",
      "Confirm the bridge can switch or compose up to four wired inputs into one 4K output, and check multiview, audio and control needs.",
      "Cameras are separate products. Confirm input type (HDMI, USB or NDI), resolution, USB bandwidth and camera mounting.",
    ],
  },
  {
    id: "video-wall-sw-0204",
    title: "Dedicated 2x2 or 1x4 video wall with SW-0204-VW",
    capability: "video-wall",
    summary:
      "SW-0204-VW is a dedicated 4K60 video wall processor with four HDMI outputs for 1x4 or 2x2 walls, scaling and ultra-wide support.",
    keywords: ["sw-0204-vw", "video wall", "videowall", "wall processor", "2x2 video wall", "1x4 video wall", "video wall processor"],
    products: [
      { sku: "SW-0204-VW", role: "Video wall processor", requirement: "required", reason: "Drives a 1x4 or 2x2 video wall from HDMI sources with scaling and ultra-wide support." },
    ],
    checks: [
      "SW-0204-VW has 4 HDMI 2.0 outputs for 1x4 or 2x2 layouts with 4K and ultra-wide support, independent analog audio and scaling.",
      "Confirm the two HDMI inputs' source/select behaviour, display bezel layout and audio routing before quoting.",
      "Control is by Web UI, RS232 or Telnet. For a simple four-source multiview on one screen, use NHD-0401-MV instead.",
    ],
  },
  {
    id: "video-wall-sw-0206",
    title: "Six-output video wall with SW-0206-VW",
    capability: "video-wall",
    summary:
      "SW-0206-VW is a 4K60 video wall processor with two HDMI inputs and six outputs with scaling and ultra-wide support.",
    keywords: ["sw-0206-vw", "video wall", "videowall", "six outputs", "6 output video wall", "wall processor", "video wall processor"],
    products: [
      { sku: "SW-0206-VW", role: "Video wall processor", requirement: "required", reason: "Drives a six-display video wall from two HDMI inputs with scaling and ultra-wide support." },
    ],
    checks: [
      "SW-0206-VW has 2 HDMI inputs and 6 outputs with scaling and ultra-wide support.",
      "Confirm wall layout, display count and control method before quoting.",
      "For AV-over-IP video walls, use NetworkHD 600 on 10GbE; do not mix dedicated wall processors with a live AV-over-IP path without a documented handoff.",
    ],
  },
  {
    id: "matrix-mx0404-kit",
    title: "4x4 HDBaseT matrix with included receivers: MX-0404-KIT",
    capability: "matrix-hdbaset",
    summary:
      "MX-0404-KIT is a 4x4 HDBaseT matrix kit with three HDBaseT zone outputs and one HDMI output. Receivers are included.",
    keywords: ["mx-0404-kit", "4x4 matrix", "matrix switcher", "hdbaset matrix", "matrix kit", "four displays"],
    products: [
      { sku: "MX-0404-KIT", role: "HDBaseT matrix kit", requirement: "required", reason: "Routes four sources to three HDBaseT displays (receivers included) and one HDMI display." },
    ],
    checks: [
      "MX-0404-KIT includes the receivers for its three HDBaseT zone outputs and has one additional HDMI output. Do not add separate receivers for included zones.",
      "4K UHD/HDR over HDBaseT is specified up to 35 m; confirm display resolution, cable and audio needs.",
      "For more than four displays, move to an 8x8 matrix or design a distributed AV-over-IP system.",
    ],
  },
  {
    id: "matrix-mx0808-kit-v2",
    title: "8x8 HDBaseT matrix kit with mirrored outputs: MX-0808-KIT-V2",
    capability: "matrix-hdbaset",
    summary:
      "MX-0808-KIT-V2 is an 8x8 4K HDBaseT matrix kit with included receivers, four mirrored outputs and four balanced analog audio outputs.",
    keywords: ["mx-0808-kit-v2", "8x8 matrix", "matrix switcher", "hdbaset matrix", "matrix kit", "eight displays"],
    products: [
      { sku: "MX-0808-KIT-V2", role: "HDBaseT matrix kit", requirement: "required", reason: "Routes up to eight sources to eight HDBaseT displays with receivers included and four mirrored outputs for extra screens." },
    ],
    checks: [
      "MX-0808-KIT-V2 includes receivers for up to eight HDBaseT outputs; four mirrored outputs can feed additional screens when the kitchen, bar or lobby needs the same picture.",
      "4K UHD over HDBaseT is specified up to 35 m. Four balanced analog audio outputs (2-channel) support audio zones.",
      "Confirm display count, mirrored-output behaviour, resolution and audio zones.",
    ],
  },
  {
    id: "matrix-mxv0808-kit",
    title: "8x8 4K60 HDBaseT matrix kit with scaling receivers: MXV-0808-H2A-KIT",
    capability: "matrix-hdbaset",
    summary:
      "MXV-0808-H2A-KIT is an 8x8 4K60 HDBaseT matrix kit with six standard receivers and two scaling receivers for mixed 4K and 1080p displays.",
    keywords: ["mxv-0808-h2a-kit", "8x8 4k60 matrix", "scaling receivers", "matrix switcher", "hdbaset matrix", "matrix kit"],
    products: [
      { sku: "MXV-0808-H2A-KIT", role: "HDBaseT matrix kit", requirement: "required", reason: "Routes eight 4K60 sources to eight displays with six standard and two scaling receivers included." },
    ],
    checks: [
      "MXV-0808-H2A-KIT includes 6 standard and 2 scaling HDBaseT receivers for a mix of 4K and 1080p displays.",
      "18 Gbps HDMI content is carried up to 35 m using lossless VLC compression; confirm display compatibility.",
      "Confirm source count, display resolutions and audio/control needs.",
    ],
  },
  {
    id: "mx-1007-hyb-matrix",
    title: "Hybrid teaching-room matrix: MX-1007-HYB",
    capability: "matrix-hybrid",
    summary:
      "MX-1007-HYB is a 4K60 4:4:4 ten-in, seven-out seamless hybrid matrix with seven HDMI and one USB-C input, HDBaseT and NetworkHD 500-series inputs and outputs, audio DSP, amplifier, mixing and Dante.",
    keywords: ["mx-1007-hyb", "mx-1007", "hybrid matrix", "hybrid teaching", "seamless matrix", "ten sources", "10x7", "hdbaset 3.0", "networkhd 500"],
    products: [
      { sku: "MX-1007-HYB", role: "Hybrid teaching-room matrix", requirement: "required", reason: "Switches up to ten sources across HDMI, USB-C, HDBaseT and NetworkHD inputs, with audio DSP, amplifier, mixing and Dante." },
      { sku: "RX3-100", role: "HDBaseT 3.0 remote display receiver", requirement: "optional", reason: "Receives the matrix HDBaseT 3.0 output at a distant display up to 100 m on Cat6A." },
    ],
    checks: [
      "MX-1007-HYB is a 4K60 4:4:4 ten-in, seven-out seamless hybrid matrix with seven HDMI inputs, one USB-C input, HDBaseT and NetworkHD 500-series inputs and outputs, audio DSP, amplifier, mixing and Dante.",
      "Pair its HDBaseT 3.0 output with RX3-100 at a remote display and confirm cable grade and distance up to 100 m.",
      "Confirm source count, display outputs, audio scope and whether NetworkHD 500 is part of the wider design.",
    ],
  },
  {
    id: "uc-vx20-all-in-one",
    title: "All-in-one meeting room video bar: APO-VX20-UC-V2",
    capability: "uc-conferencing",
    summary:
      "APO-VX20-UC-V2 is an all-in-one Apollo video bar and switcher with built-in camera, microphones and speakers, wired inputs, dual display outputs and wireless casting.",
    keywords: ["apo-vx20-uc-v2", "apo-vx20", "video bar", "all-in-one", "apollo", "conferencing", "conference room", "byod", "byom", "teams", "zoom"],
    products: [
      { sku: "APO-VX20-UC-V2", role: "UC video bar and room switcher", requirement: "required", reason: "Combines camera, microphones, speakers and source switching in one meeting-room device." },
      { sku: "APO-DG2", role: "Wireless casting dongle", requirement: "optional", reason: "Adds button-based wireless sharing for compatible hosts; confirm dongle support." },
      { sku: "APO-VX20-MNT", role: "Display / wall mount", requirement: "optional", reason: "Use where the video bar needs a mounting bracket instead of sitting on a shelf or table." },
    ],
    checks: [
      "APO-VX20-UC-V2 includes the camera, microphones and speakers. Add APO-SKY-MIC ceiling mics or APO-COM-MIC table mics only where coverage needs more pickup.",
      "Wired inputs and HDMI output 2 are specified up to 4K30; confirm room size, display count and output limits.",
      "Confirm wireless meeting requirements before adding APO-DG2, and confirm mounting location before adding APO-VX20-MNT.",
    ],
  },
  {
    id: "apollo-vx20-mics",
    title: "Apollo microphone coverage: APO-VX20-UC-V2 with APO-SKY-MIC / APO-COM-MIC",
    capability: "uc-room-audio",
    summary:
      "APO-VX20-UC-V2 accepts companion Apollo microphones: APO-SKY-MIC for ceiling pickup or APO-COM-MIC for table pickup, with APO-MIC-EXT for Cat6 extension and cascading up to five APO-SKY-MIC.",
    keywords: ["apo-sky-mic", "apo-com-mic", "apo-mic-ext", "ceiling mic", "ceiling microphone", "extension microphone", "add-on mic", "microphone coverage", "apollo microphone"],
    products: [
      { sku: "APO-VX20-UC-V2", role: "Apollo video bar", requirement: "required", reason: "Hosts the companion microphone path and built-in room audio." },
      { sku: "APO-SKY-MIC", alternatives: ["APO-COM-MIC"], alternativeKeywords: { "APO-COM-MIC": ["table pickup", "table microphone", "table-top", "tabletop"] }, role: "Companion microphone", requirement: "required", quantity: "1–5 ceiling mics", reason: "Adds ceiling or table pickup when the built-in video bar microphones do not cover the room." },
      { sku: "APO-MIC-EXT", role: "Companion mic Cat6 extender", requirement: "optional", reason: "Connects the companion mic to the VX20 over Cat6 and supports cascading up to five APO-SKY-MIC (up to 26 m total reach with APO-VX20-UC-V2)." },
    ],
    checks: [
      "APO-SKY-MIC mounts on the ceiling and connects by RJ45; APO-COM-MIC is the table add-on microphone.",
      "APO-MIC-EXT is the mini-USB-to-Ethernet adapter for Apollo companion mics. On APO-VX20-UC-V2 it supports up to five APO-SKY-MIC and up to 26 m total Cat6 reach; confirm extender quantity.",
      "For a larger multi-mic room with more than five mics or mixed microphone types, check COM-MIC-HUB instead.",
    ],
  },
  {
    id: "uc-apo-210",
    title: "Table-top UC speakerphone and switcher: APO-210-UC",
    capability: "uc-conferencing",
    summary:
      "APO-210-UC combines USB-C/HDMI switching, wireless casting, a 10 W speaker and four-microphone array in one table-top device, with an external camera or HDBaseT receiver added when the room needs them.",
    keywords: ["apo-210-uc", "apo-210", "speakerphone", "table-top", "video-speakerphone", "huddle", "small meeting", "room audio", "microphone array"],
    products: [
      { sku: "APO-210-UC", role: "UC speakerphone and room switcher", requirement: "required", reason: "Provides room switching, speaker and microphones without a built-in camera." },
      { sku: "CAM-210-PTZ", alternatives: ["CAM-420-PTZ", "CAM-210-NDI-PTZ"], alternativeKeywords: { "CAM-420-PTZ": ["4k", "4k camera"], "CAM-210-NDI-PTZ": ["ndi", "ndi camera"] }, role: "External PTZ camera", requirement: "optional", reason: "Add where the room needs a fixed room camera for video calls; APO-210-UC has no built-in camera. CAM-420-PTZ is the 4K camera option and CAM-210-NDI-PTZ is the NDI camera option." },
      { sku: "RX-500", role: "HDBaseT receiver", requirement: "optional", reason: "Use at a distant display when the APO-210-UC HDBaseT output is used; confirm compatibility and run length." },
      { sku: "SYN-TOUCH10-V3", role: "Room touch controller", requirement: "optional", reason: "Add where users need a fixed touch interface for source selection." },
    ],
    checks: [
      "APO-210-UC has USB-C and HDMI inputs, HDMI and HDBaseT outputs, a 10 W speaker, a four-microphone array, dual-view and AirPlay/Miracast. It does not include a camera.",
      "The HDMI path is HDMI 1.4 / 4K30; this is not a 4K60 device and not a certified Teams/Zoom Room appliance.",
      "Add a PTZ camera such as CAM-210-PTZ where a room camera is required; confirm camera port, cable and mount.",
      "If the HDBaseT output feeds a distant display, include a compatible receiver such as RX-500 and confirm reach.",
      "Dongle compatibility varies across Apollo models: catalogue copy for APO-210-UC lists a different Apollo dongle, so verify whether APO-DG2 is supported before adding it.",
    ],
  },
  {
    id: "room-mic-hub",
    title: "Larger-room microphone mixing with COM-MIC-HUB",
    capability: "uc-room-audio",
    summary:
      "COM-MIC-HUB mixes several room microphones into one clean feed with DSP and echo control, using Apollo companion mics and optional APO-MIC-EXT and room amplification.",
    keywords: ["microphone hub", "mic hub", "com-mic-hub", "multiple microphones", "mix microphones", "microphone mixer", "large room audio", "room audio", "microphone coverage"],
    products: [
      { sku: "COM-MIC-HUB", role: "Microphone hub and mixer", requirement: "required", reason: "Combines several microphones into one cleaned room feed with DSP, echo cancellation and web setup." },
      { sku: "APO-COM-MIC", alternatives: ["APO-SKY-MIC"], alternativeKeywords: { "APO-SKY-MIC": ["ceiling", "ceiling mic", "ceiling microphone"] }, role: "Companion microphone", requirement: "optional", reason: "Apollo companion microphones that can feed a wider room audio design; APO-SKY-MIC is the ceiling microphone option." },
      { sku: "APO-MIC-EXT", role: "Companion mic Cat6 extender", requirement: "optional", reason: "Extends an Apollo companion microphone over Cat6 where the mic is far from the host." },
      { sku: "AMP-260-DNT", role: "Dante room amplifier", requirement: "optional", reason: "Use where room speakers need amplification and a Dante audio path is part of the design." },
    ],
    checks: [
      "COM-MIC-HUB mixes several microphones with echo cancellation, automatic gain control and noise reduction and is configured through a web interface.",
      "APO-COM-MIC is a documented companion mic. APO-SKY-MIC is listed with the hub in its catalogue name, while its product story names the Apollo video bar as host; confirm APO-SKY-MIC + COM-MIC-HUB compatibility with WyreStorm. APO-MIC-EXT extends an Apollo companion mic over Cat6 when needed.",
      "Confirm mic compatibility, wiring, host connection and speaker amplification. Add AMP-260-DNT only where room speakers need a Dante amplifier.",
    ],
  },
  {
    id: "apo-dg2-wireless-dongle",
    title: "APO-DG2 wireless casting dongle kit",
    capability: "wireless-accessory",
    summary:
      "APO-DG2 is a USB-C 4K30 wireless casting dongle for compatible hosts such as SW-640L-TX-W and APO-VX20-UC-V2. APO-DG-DOCK and APO-DG-HDMI are support accessories.",
    keywords: ["apo-dg2", "wireless dongle", "casting dongle", "press to share", "dongle", "wireless conferencing", "usb-c dongle", "apo-dg-dock", "apo-dg-hdmi"],
    products: [
      { sku: "SW-640L-TX-W", alternatives: ["APO-VX20-UC-V2"], alternativeKeywords: { "APO-VX20-UC-V2": ["video bar", "all-in-one", "all in one"] }, role: "Compatible presentation host", requirement: "required", reason: "Receives the APO-DG2 wireless presentation stream and sends it to the room display; APO-VX20-UC-V2 is the all-in-one video bar host." },
      { sku: "APO-DG2", role: "USB-C wireless casting dongle", requirement: "required", reason: "Adds button-based wireless sharing from a guest laptop's USB-C port." },
      { sku: "APO-DG-DOCK", role: "Dongle docking cradle", requirement: "optional", reason: "Gives APO-DG2 and APO-DG-HDMI a fixed, charged home on the table." },
      { sku: "APO-DG-HDMI", role: "HDMI to USB-C dongle adapter", requirement: "optional", reason: "Connects HDMI + USB-A sources to an APO-DG2 dongle." },
    ],
    checks: [
      "APO-DG2 is a USB-C 4K30 casting dongle for compatible hosts; confirm the selected host switcher or video bar supports it before quoting.",
      "APO-DG-DOCK is a docking cradle for APO-DG2 and APO-DG-HDMI. APO-DG-HDMI adapts HDMI + USB-A sources to USB-C.",
      "Do not assume universal Apollo dongle support: APO-210-UC catalogue copy lists a different Apollo dongle, and APO-VX20-UC (non-V2) is not the documented DG2 host.",
    ],
  },
  {
    id: "synergy-flow-control",
    title: "Synergy Control Flow room control: SYN-CTL-FL10 with SYN-TP10-B",
    capability: "room-control",
    summary:
      "Synergy Control Flow pairs the SYN-CTL-FL10 central controller with the SYN-TP10-B 10.1-inch Flow touchpad for room control with RS-232, RS-422, RS-485, IR, GPIO, relay, PoE and Node-RED programming.",
    keywords: ["synergy control flow", "control flow", "syn-ctl-fl10", "syn-tp10-b", "flow controller", "room control", "control system", "touch panel", "touchpad"],
    products: [
      { sku: "SYN-CTL-FL10", role: "Synergy Control Flow central controller", requirement: "required", reason: "Provides the control processor, physical control ports, PoE and Node-RED low-code programming." },
      { sku: "SYN-TP10-B", role: "Synergy Flow touchpad", requirement: "required", reason: "The 10.1-inch touchpad for Synergy Control Flow; it requires SYN-CTL-FL10." },
    ],
    checks: [
      "SYN-CTL-FL10 provides 2x RS-232, RS-422, RS-485, 2x IR, 4x GPIO, 2x relay, PoE, Node-RED low-code programming and Sygma Cloud Management.",
      "SYN-TP10-B is the Synergy Flow touchpad and requires SYN-CTL-FL10; do not treat it as a standalone controller.",
      "Do not assume SYN-TP10-B and the standalone SYN-TOUCH10-V3 share one programming platform without confirmation.",
    ],
  },
  {
    id: "synergy-standalone-touch",
    title: "Standalone touch control with SYN-TOUCH10-V3",
    capability: "room-control",
    summary:
      "SYN-TOUCH10-V3 is a standalone 10.1-inch all-in-one touchpad IP controller with PoE and table-top or wall mounting.",
    keywords: ["syn-touch10-v3", "syn-touch10", "standalone touch", "touchpad", "touch panel", "ip controller", "room control", "10.1"],
    products: [
      { sku: "SYN-TOUCH10-V3", role: "All-in-one touchpad IP controller", requirement: "required", reason: "Provides a PoE touch interface for source selection and room control without a separate Flow controller." },
    ],
    checks: [
      "SYN-TOUCH10-V3 is an all-in-one touchpad IP controller with PoE and table-top/wall mounting.",
      "Confirm the devices to be controlled, control protocols and who programs the interface.",
      "SYN-TOUCH10-V3 is standalone. For Synergy Control Flow rooms use SYN-CTL-FL10 with SYN-TP10-B.",
    ],
  },
  {
    id: "synergy-keypad",
    title: "Simple button control with SYN-KEY10 or SYN-KEY12-UK-EU",
    capability: "room-control",
    summary:
      "SYN-KEY10 is a 10-button Synergy keypad controller; SYN-KEY12-UK-EU adds 12 buttons and a knob for source and volume control.",
    keywords: ["syn-key10", "syn-key12", "keypad", "button panel", "keypad controller", "source selection", "room control"],
    products: [
      { sku: "SYN-KEY10", alternatives: ["SYN-KEY12-UK-EU"], alternativeKeywords: { "SYN-KEY12-UK-EU": ["knob"] }, role: "Room control keypad", requirement: "required", reason: "Gives users physical buttons for common room actions; SYN-KEY12-UK-EU adds a knob." },
    ],
    checks: [
      "SYN-KEY10 is a 10-button keypad controller; SYN-KEY12-UK-EU is a 12-button keypad controller with a knob.",
      "Confirm the control system or programming platform that the keypad connects to, and which actions it must trigger.",
    ],
  },
  {
    id: "long-run-hdmi-extender",
    title: "Long-run HDMI extension with EX extender sets",
    capability: "extension",
    summary:
      "EX3-100-EARC is a 4K60 HDBaseT 3.0 extender set with eARC; EXF-300-H2 is a fiber extender set for runs up to 300 m, while EX-70-H2 and EX-35-H2 cover HDBaseT distance needs.",
    keywords: ["extender", "hdmi extender", "long run", "hdbaset extender", "ex3-100-earc", "exf-300-h2", "ex-70-h2", "ex-35-h2", "fiber extender", "earc"],
    products: [
      { sku: "EX3-100-EARC", alternatives: ["EXF-300-H2", "EX-70-H2", "EX-35-H2"], alternativeKeywords: { "EXF-300-H2": ["fiber", "fibre", "300 m", "300m"], "EX-70-H2": ["70 m", "70m", "70 m 4k"], "EX-35-H2": ["35 m", "35m", "short run"] }, role: "HDMI extender set", requirement: "required", reason: "A matched transmitter/receiver set that carries HDMI over HDBaseT 3.0 or fiber; EXF-300-H2 is the fiber or fibre extender for runs up to 300 m, EX-70-H2 is the 70 m 4K HDBaseT set, and EX-35-H2 is the 35 m short-run set. Confirm the exact model for distance, resolution and audio return." },
    ],
    checks: [
      "EX extender products are complete transmitter/receiver sets; do not add a separate receiver for them.",
      "EX3-100-EARC supports 4K60 with eARC; verify the required distance and cable grade (up to 70 m on Cat6 or 100 m on Cat6a for the HDBaseT 3.0 path).",
      "For USB/KVM extension choose EX-100-KVM or EX-100-USB3; for fiber runs up to 300 m consider EXF-300-H2. Confirm resolution, distance and control/audio needs.",
    ],
  },
  {
    id: "sw-0402n-ink-multiview",
    title: "Four sources to two displays with multiview: SW-0402N-INK",
    capability: "multiview-presentation",
    summary:
      "SW-0402N-INK is a 4K60 4:4:4 4x2 multiview presentation switcher with 2 HDMI and 2 USB-C inputs, 2 HDMI outputs, seamless switching, dual annotation, audio de-embedding, USB 3.0, relay, RS-232 and Sygma Cloud Management. Catalogue copy also lists dual NetworkHD outputs.",
    keywords: ["sw-0402n-ink", "sw-0402n", "multiview switcher", "4x2 switcher", "presentation switcher", "dual display", "annotation", "seamless switching", "combine sources"],
    products: [
      { sku: "SW-0402N-INK", role: "Multiview presentation switcher", requirement: "required", reason: "Combines up to four wired sources across two HDMI outputs with multiview and seamless switching." },
    ],
    checks: [
      "SW-0402N-INK has 2 HDMI + 2 USB-C inputs and 2 HDMI outputs with 4K60 4:4:4, multiview, dual annotation, audio de-embed and USB 3.0.",
      "Confirm the required layout: shared multiview content across outputs or independent outputs, plus display resolution, HDCP and control needs.",
      "Catalogue copy lists dual NetworkHD outputs; confirm with WyreStorm whether and how it joins a NetworkHD 500 system (including NHD-CTL-PRO-V2) before designing AV-over-IP around it.",
    ],
  },
  {
    id: "mx-0804-edc-matrix",
    title: "Eight-input room matrix with scaling and Dante: MX-0804-EDC",
    capability: "matrix-presentation",
    summary:
      "MX-0804-EDC is an 8x4 seamless matrix with 7 HDMI and 1 USB-C input, 4 HDMI outputs, 4K60 scaling, USB 3.0, audio DSP, microphone inputs and Dante.",
    keywords: ["mx-0804-edc", "mx-0804", "8x4 matrix", "seamless matrix", "room matrix", "dante matrix", "microphone inputs", "scaling matrix", "lecture hall"],
    products: [
      { sku: "MX-0804-EDC", role: "Seamless presentation matrix", requirement: "required", reason: "Routes eight inputs to four displays with seamless switching, 4K60 scaling, USB 3.0 and Dante audio DSP." },
    ],
    checks: [
      "MX-0804-EDC has 7 HDMI + 1 USB-C inputs and 4 HDMI outputs with seamless switching, 4K60 scaling, USB 3.0, audio DSP, microphone inputs and Dante.",
      "Confirm whether the room needs external amplification (for example AMP-260-DNT) and a speaker design, output routing and control method.",
      "For a display beyond HDMI cable distance, add a compatible extender set such as EX3-100-EARC and confirm cable, distance and audio return needs.",
    ],
  },
  {
    id: "synergy-sw515-receiver",
    title: "Synergy display-end switching receiver: SW-515-RX with a compatible transmitter",
    capability: "wired-presentation-hdbaset",
    summary:
      "SW-515-RX is a 3-input 4K60 4:2:0 HDBaseT switching receiver with USB 2.0, Ethernet passthrough, relays and IR/CEC/RS-232 passthrough up to 100 m. The compatibility chart lists SW-510-TX, SW-130-TX-UK and TX-35-IW as compatible transmitters; product guidance also pairs it with SW-120-TX3.",
    keywords: ["sw-515-rx", "sw-515", "hdbaset switching receiver", "display-end switching", "3-input receiver", "relays", "synergy receiver", "hdbt receiver"],
    products: [
      { sku: "SW-515-RX", role: "HDBaseT switching receiver", requirement: "required", reason: "Receives a long HDBaseT run and adds three-input switching, relays and control at the display." },
      { sku: "SW-510-TX", alternatives: ["SW-130-TX-UK", "TX-35-IW", "SW-120-TX3"], alternativeKeywords: { "SW-130-TX-UK": ["in-wall", "in wall", "uk", "2-gang", "2 gang", "3-input", "3 input"], "TX-35-IW": ["single-gang", "single gang"], "SW-120-TX3": ["hdbaset 3.0", "hdbaset 3", "usb-c", "usb c"] }, role: "Compatible HDBaseT transmitter", requirement: "optional", reason: "Pair with a chart-listed transmitter when the display-end receiver is fed over a long HDBaseT cable; SW-130-TX-UK is the 2-gang UK in-wall 3-input switching transmitter, TX-35-IW is the single-gang in-wall HDMI transmitter, and SW-120-TX3 is the HDBaseT 3.0 USB-C switching transmitter." },
    ],
    checks: [
      "SW-515-RX has 3 inputs, 4K60 4:2:0 HDBaseT, USB 2.0, Ethernet passthrough, relays and IR/CEC/RS-232 passthrough up to 100 m.",
      "Compatibility chart lists SW-510-TX, SW-130-TX-UK and TX-35-IW for SW-515-RX; confirm power direction, USB and control needs. Product guidance also lists SW-120-TX3.",
      "Confirm 4:2:0 is acceptable and whether source switching and relays are needed at the display instead of a plain receiver.",
    ],
  },
  {
    id: "presentation-hdmi-switcher-addon",
    title: "Add HDMI inputs with EXP-SW-0401-H2",
    capability: "presentation-input-expansion",
    summary:
      "EXP-SW-0401-H2 is a 4K60 4:4:4 4x1 HDMI switcher with Dolby Vision and HDR support. It adds shared HDMI inputs where a room switcher or display has too few HDMI ports.",
    keywords: ["exp-sw-0401-h2", "exp-sw-0401", "4x1 hdmi switcher", "hdmi input expander", "add hdmi inputs", "hdmi switcher", "hdr switcher", "dolby vision"],
    products: [
      { sku: "EXP-SW-0401-H2", role: "HDMI input expander", requirement: "required", reason: "Adds four HDMI inputs that share one HDMI output into the main switcher or display." },
    ],
    checks: [
      "EXP-SW-0401-H2 switches four HDMI sources to one HDMI output with 4K60 4:4:4, Dolby Vision and HDR support.",
      "It adds shared HDMI inputs only: one selected source reaches the host. It does not add multiview, independent outputs, USB data or HDBaseT extension.",
      "Confirm host input bandwidth, HDCP and control needs; use a room switcher or matrix when sources must route to different displays.",
    ],
  },
  {
    id: "presentation-hdmi-splitter-addon",
    title: "Send one presentation output to two displays with EXP-SP-0102-H2",
    capability: "presentation-output-split",
    summary:
      "EXP-SP-0102-H2 is a 1:2 scaling HDMI splitter with 18 Gbps bandwidth, 4K60 4:4:4, HDR/Dolby Vision support and a built-in scaler for mixed 4K and 1080p displays.",
    keywords: ["exp-sp-0102-h2", "exp-sp-0102", "1:2 splitter", "hdmi splitter", "scaling splitter", "two displays", "mirror output", "duplicate display"],
    products: [
      { sku: "EXP-SP-0102-H2", role: "Scaling HDMI splitter", requirement: "required", reason: "Sends one HDMI source to two displays and scales 4K content for a 1080p display." },
    ],
    checks: [
      "EXP-SP-0102-H2 sends one HDMI source to two displays with 4K60 4:4:4 and HDR/Dolby Vision support.",
      "Both displays show the same source. The built-in scaler converts 4K to 1080p where the two displays have different resolutions.",
      "This is output duplication, not a multiviewer or matrix. Confirm display resolution mix, HDCP and audio needs.",
    ],
  },
  {
    id: "usb-kvm-extension",
    title: "Extend HDMI and USB KVM over HDBaseT: EX-100-KVM",
    capability: "usb-kvm-extension",
    summary:
      "EX-100-KVM extends 4K HDMI, USB 2.0, audio and control up to 100 m over Cat6. EX-100-KVM-H2 adds 4K60, loop-out, audio de-embed and PoH; EX-100-USB3 extends USB 3.2 Gen 1 up to 100 m, EX-100-IW-USBC is the in-wall transmitter-and-receiver kit for USB 3.2 Gen 1 up to 100 m, and EX-60-USB2 extends USB 2.0 up to 60 m with a 4-port hub.",
    keywords: ["usb extender", "usb extension", "kvm extender", "kvm extension", "ex-100-kvm", "ex-100-usb3", "ex-100-iw-usbc", "ex-60-usb2", "usb over cat6", "usb 3.0 extender", "touch screen over cat6", "camera over cat6"],
    products: [
      { sku: "EX-100-KVM", alternatives: ["EX-100-KVM-H2", "EX-100-USB3", "EX-100-IW-USBC", "EX-60-USB2"], alternativeKeywords: {
        "EX-100-KVM-H2": ["4k60", "4k 60", "loop-out", "audio de-embed", "poh"],
        "EX-100-USB3": ["usb 3.0", "usb3", "usb 3.2", "3.2 gen 1"],
        "EX-100-IW-USBC": ["in-wall", "in wall"],
        "EX-60-USB2": ["usb 2.0", "60 m", "60m", "4-port hub"],
      }, role: "USB extender set", requirement: "required", reason: "Extends HDMI and USB 2.0 for KVM or room peripherals; choose a higher-bandwidth USB or USB-only model when peripherals require USB 3.2 Gen 1." },
    ],
    checks: [
      "EX-100-KVM extends 4K HDMI, USB 2.0, audio and control up to 100 m over Cat6. EX-100-KVM-H2 adds 4K60, loop-out, audio de-embed, RS-232/IR passthrough and PoH up to 100 m.",
      "For USB 3.2 Gen 1 (USB 3.0) use EX-100-USB3 up to 100 m over shielded Cat6A/Cat7 or EX-100-IW-USBC; EX-60-USB2 extends USB 2.0 up to 60 m with a 4-port hub. For dual 1080p HDMI KVM, confirm EX-60D-KVM.",
      "Match USB generation to the camera, whiteboard or touch device, and confirm HDMI resolution, distance, power direction and cable type.",
    ],
  },
  {
    id: "room-dante-amplification",
    title: "Room audio amplification with AMP-2120 or AMP-260-DNT",
    capability: "room-audio-amplification",
    summary:
      "AMP-2120 is a 2 or 4 channel 240 W amplifier with built-in DSP, analog and digital I/O, LAN/RS-232 control and trigger input. AMP-260-DNT adds local line-level and Dante inputs in a 2 or 4 channel network amplifier with DSP.",
    keywords: ["amplifier", "room audio", "dante", "dante amplifier", "amp-2120", "amp-260-dnt", "speaker amplification", "speakers", "loudspeakers", "loudspeaker", "2 channel amplifier", "4 channel amplifier", "dsp amplifier", "paging"],
    products: [
      { sku: "AMP-2120", alternatives: ["AMP-260-DNT"], alternativeKeywords: { "AMP-260-DNT": ["dante", "dante amplifier", "network amplifier", "aes67"] }, role: "Room audio amplifier", requirement: "required", reason: "Amplifies room speakers with built-in DSP; choose AMP-260-DNT where the audio path is Dante networked." },
    ],
    checks: [
      "AMP-2120 delivers 2 or 4 channels with 240 W output, built-in DSP, analog and digital I/O, LAN/RS-232 control and trigger input for paging or automation.",
      "AMP-260-DNT provides 2 or 4 channel amplification with local line-level and Dante inputs, dual power supply and DSP.",
      "Confirm speaker load and impedance, number of zones, required power per channel and whether the room audio source is analog or Dante.",
    ],
  },
];
