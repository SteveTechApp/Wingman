import { affirmativeRequirementText } from "../../lib/solutionKeywordMatching";
import { preferredSkuForCombination, solutionRankingInfluence, weightedSolutionRankingBoost } from "../../lib/wyrestormSolutionKnowledge";

type PresentationOption = { id: string; label: string; detail: string };
type PresentationQuestion = { id: string; prompt: string; help: string; options: PresentationOption[] };

function option(id: string, label: string, detail = ""): PresentationOption {
  return { id, label, detail };
}

const connection: PresentationQuestion = {
  id: "presentation-connection",
  prompt: "How will people share their screen?",
  help: "Choose the connections the room must offer. USB-C video requires a laptop port that supports video output.",
  options: [
    option("presentation-hdmi", "HDMI cable"),
    option("presentation-usbc", "USB-C cable"),
    option("presentation-both", "HDMI and USB-C cables"),
    option("presentation-wireless", "Wireless screen sharing"),
    option("presentation-mixed", "HDMI, USB-C and wireless sharing"),
    option("presentation-legacy", "VGA or DisplayPort for older devices"),
  ],
};

const meeting: PresentationQuestion = {
  id: "presentation-meeting",
  prompt: "Will guests run video calls from their laptops?",
  help: "Wireless screen sharing sends the picture. Using the room camera and microphones also needs a connection back to the laptop.",
  options: [
    option("share-only", "Screen sharing only"),
    option("meeting-usbc", "Use the room camera and microphones over USB-C"),
    option("meeting-hdmi", "Use HDMI for the picture and a separate USB cable for the room camera and microphones"),
    option("meeting-wireless", "Use the room camera and microphones wirelessly", "The matching systems use a compatible WyreStorm dongle."),
    option("meeting-bar", "Include a camera, microphones and speakers in one unit", "Choose a video bar if the room needs the equipment as well as the switching."),
  ],
};

const layout: PresentationQuestion = {
  id: "presentation-sharing",
  prompt: "What should the room screens show?",
  help: "Think about what people should see at the same time.",
  options: [
    option("presentation-one-at-time", "One source on one screen"),
    option("presentation-mirror", "The same picture on two screens"),
    option("presentation-independent", "Different sources on two screens"),
    option("presentation-independent-four", "Different sources on three or four screens"),
    option("presentation-mst", "One laptop extended across two screens", "Uses USB-C Multi-Stream Transport (MST). Check that the guest laptops support it."),
    option("presentation-multiple", "Two sources side by side on one screen"),
    option("presentation-multiview-four", "Up to four sources together on one screen"),
  ],
};

const wiredSources: PresentationQuestion = {
  id: "presentation-wired-sources",
  prompt: "How many wired sources need to stay plugged in?",
  help: "Count the wired connections of the type you chose. They can take turns on screen.",
  options: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(count => option(String(count), count === 9 ? "More than eight" : String(count))),
};

const usbCSources: PresentationQuestion = {
  id: "presentation-usbc-sources",
  prompt: "How many of those wired sources use USB-C?",
  help: "Wingman counts the remaining wired sources as HDMI. This checks that the switcher has enough of each socket.",
  options: [],
};

const displayLink: PresentationQuestion = {
  id: "presentation-display-link",
  prompt: "How will the picture reach the display?",
  help: "For a longer cable run, HDBaseT carries the signal over category cable to a compatible receiver at the display.",
  options: [
    option("local-hdmi", "Direct HDMI from the switcher"),
    option("remote-hdbaset", "HDBaseT over category cable to a remote display"),
  ],
};

const wiredVideo: PresentationQuestion = {
  id: "presentation-wired-video",
  prompt: "What picture quality do the wired sources need?",
  help: "Choose the format the laptop sends. When using two displays, the requirement applies to both.",
  options: [
    option("1080p60", "Full HD (1080p)"),
    option("4k30", "4K at 30 Hz", "For slides and mostly static content."),
    option("4k60", "4K at 60 Hz", "For smoother motion and cursor movement."),
  ],
};

const charging: PresentationQuestion = {
  id: "presentation-charging",
  prompt: "Should the USB-C cable also charge the laptop?",
  help: "Use the wattage required by the laptop. Confirm the device and power budget before ordering.",
  options: [
    option("no-charging", "Charging is optional"),
    option("60", "At least 60 W"),
    option("100", "At least 100 W"),
  ],
};

const wirelessMethod: PresentationQuestion = {
  id: "presentation-wireless-method",
  prompt: "How will guests share wirelessly?",
  help: "Choose the method guests must be able to use.",
  options: [
    option("airplay", "AirPlay from Apple devices"),
    option("miracast", "Miracast from compatible Windows devices"),
    option("dongle", "A WyreStorm USB-C dongle"),
  ],
};

export function presentationWorkflowQuestions(answers: Record<string, string>): PresentationQuestion[] {
  const input = answers[connection.id];
  const hasWireless = input === "presentation-wireless" || input === "presentation-mixed";
  const hasWired = input !== "presentation-wireless";
  const meetingMode = answers[meeting.id];
  const wiredCount = Number(answers[wiredSources.id]);
  const usesBothCables = input === "presentation-both" || input === "presentation-mixed";
  const needsUsbC = ["presentation-usbc", "presentation-both", "presentation-mixed"].includes(input)
    || meetingMode === "meeting-usbc" || (hasWired && answers[layout.id] === "presentation-mst");
  return [
    connection, meeting,
    hasWired ? layout : { ...layout, options: layout.options.filter(choice => choice.id !== "presentation-mst") },
    ...(hasWired ? [wiredSources] : []),
    ...(usesBothCables && wiredCount >= 2 && wiredCount <= 8 ? [{
      ...usbCSources,
      options: Array.from({ length: wiredCount + 1 }, (_, count) => option(String(count), String(count))),
    }] : []),
    ...(hasWireless ? [wirelessMethod] : []),
    displayLink,
    ...(hasWired ? [wiredVideo] : []),
    ...(needsUsbC ? [charging] : []),
  ];
}

type PresentationProfile = {
  hdmi: number;
  usbC: number;
  otherInputs?: number;
  legacyInputs?: number;
  displays: number;
  wired4k: 30 | 60;
  dual4k60?: true;
  independent?: true;
  mirror?: true;
  mst?: true;
  windows?: number;
  wireless?: readonly string[];
  meetingDongle?: string;
  usbHosts?: readonly ("hdmi" | "usbc")[];
  integratedBar?: true;
  watts?: number;
  remote?: string;
  note?: string;
};

const nativeCasting = ["airplay", "miracast"] as const;
const currentCasting = [...nativeCasting, "dongle"];
const bothHosts = ["hdmi", "usbc"] as const;
const dongle = "Wireless meetings require a compatible WyreStorm APO-DG2 dongle. Confirm the selected model supports it.";
const dualOutputs = { displays: 2, independent: true, mirror: true, mst: true } as const;

// Manufacturer technical I/O tables take priority over the headline resolution.
// A 4K60 output scaler does not establish support for a 4K60 laptop input.
const profiles: Readonly<Record<string, PresentationProfile>> = {
  "EXP-SW-0401-H2": { hdmi: 4, usbC: 0, displays: 1, wired4k: 60 },
  "EXP-MX-0402-H2": { hdmi: 4, usbC: 0, displays: 2, wired4k: 60, dual4k60: true, independent: true, mirror: true },
  "SW-220-TX-W": {
    hdmi: 1, usbC: 1, displays: 1, wired4k: 30, wireless: nativeCasting, usbHosts: ["usbc"], windows: 2,
    note: "Room USB devices connect to the laptop over USB-C. Native wireless casting carries the presentation.",
  },
  "SW-620-TX-W": {
    hdmi: 1, usbC: 1, displays: 2, mst: true, wired4k: 30, windows: 2, wireless: currentCasting,
    meetingDongle: dongle, usbHosts: bothHosts, watts: 100,
    note: "Wired sources and USB-C MST are specified up to 4K30. Dual-view shows two sources on one display. USB-C charging is rated up to 100 W.",
  },
  "SW-640L-TX-W": {
    ...dualOutputs, hdmi: 2, usbC: 2, wired4k: 30, windows: 4, wireless: currentCasting,
    meetingDongle: dongle, usbHosts: bothHosts, watts: 60,
    note: "Wired sources are specified up to 4K30. HDMI output 2 is limited to 4K30.",
  },
  "SW-660-TX-W": {
    ...dualOutputs, hdmi: 4, usbC: 2, wired4k: 30, windows: 4, wireless: currentCasting,
    meetingDongle: dongle, usbHosts: bothHosts, watts: 60,
    note: "The detailed source specification lists 4K30. Verify the conflicting 4K60 input and dynamic charging claims before specifying higher limits.",
  },
  "MX-0402-MST-V2": {
    ...dualOutputs, hdmi: 2, usbC: 2, wired4k: 60, dual4k60: true, usbHosts: bothHosts, watts: 60,
    note: "WyreStorm publishes both 60 W and 100 W charging ratings. Confirm the hardware revision for requirements above 60 W.",
  },
  "MX-0403-H3-MST": {
    ...dualOutputs, hdmi: 2, usbC: 2, wired4k: 60, dual4k60: true, usbHosts: bothHosts, watts: 60,
    remote: "Built-in HDBaseT 3.0 output. Use a compatible receiver such as RX3-100 and verify cable and reach.",
  },
  "MX-0804-EDC": {
    hdmi: 7, usbC: 1, displays: 4, wired4k: 60, dual4k60: true, independent: true, mirror: true,
    usbHosts: bothHosts, watts: 60,
    note: "Rack-mounted presentation matrix with audio DSP, microphone inputs and Dante audio.",
  },
  "MX-1007-HYB": {
    hdmi: 7, usbC: 1, otherInputs: 2, displays: 4, wired4k: 60, dual4k60: true, independent: true, mirror: true,
    usbHosts: bothHosts, watts: 60,
    remote: "Use a compatible HDBaseT 3.0 receiver and verify cable and reach.",
    note: "Hybrid presentation matrix with audio DSP and dedicated HDBaseT 3.0 and NetworkHD 500 connections.",
  },
  "SW-510-TX": {
    hdmi: 1, usbC: 1, otherInputs: 2, legacyInputs: 2, displays: 1, wired4k: 60, usbHosts: bothHosts,
    remote: "Use a compatible HDBaseT receiver and check the run for the selected video and USB format.",
    note: "Direct wired switcher with DisplayPort and VGA for legacy sources. 4K60 is 4:2:0. HDBaseT carries USB 2.0.",
  },
  "SW-120-TX3": {
    hdmi: 1, usbC: 1, displays: 0, wired4k: 60, usbHosts: bothHosts, watts: 60,
    remote: "HDBaseT 3.0 switching transmitter. Use a compatible receiver, verify the category cable run and allow for USB 2.0 on that link.",
    note: "USB-C charging up to 60 W requires a compatible power supply sold separately.",
  },
  "APO-VX20-UC-V2": {
    hdmi: 1, usbC: 1, displays: 2, wired4k: 30, wireless: currentCasting, meetingDongle: dongle,
    usbHosts: bothHosts, watts: 60, integratedBar: true,
    note: "Integrated camera, microphones and speakers. Wired inputs and HDMI output 2 are limited to 4K30.",
  },
};

export function presentationProductLabel(sku: string): string | undefined {
  if (sku === "SW-660-TX-W") return "Six-input wireless presentation and conferencing switcher";
  if (sku === "MX-0402-MST-V2") return "Four-input conference switcher with USB-C MST";
  return undefined;
}

export function matchPresentationProduct(sku: string, answers: Record<string, string>) {
  const p = profiles[sku.toUpperCase()];
  if (!p) return undefined;
  const input = answers[connection.id];
  const use = answers[meeting.id];
  const screen = answers[layout.id];
  const wantsMst = input !== "presentation-wireless" && screen === "presentation-mst";
  const wantsWireless = input === "presentation-wireless" || input === "presentation-mixed";
  const wantsHdmi = ["presentation-hdmi", "presentation-both", "presentation-mixed"].includes(input) || use === "meeting-hdmi";
  const wantsUsbC = ["presentation-usbc", "presentation-both", "presentation-mixed"].includes(input) || use === "meeting-usbc" || wantsMst;
  const remote = answers[displayLink.id] === "remote-hdbaset";

  if ((wantsHdmi && !p.hdmi) || (wantsUsbC && !p.usbC) || (wantsWireless && !p.wireless?.length)) return undefined;
  if (input === "presentation-legacy" && !p.legacyInputs) return undefined;
  if (use === "meeting-usbc" && !p.usbHosts?.includes("usbc")) return undefined;
  if (use === "meeting-hdmi" && !p.usbHosts?.includes("hdmi")) return undefined;
  if (use === "meeting-wireless" && !p.meetingDongle) return undefined;
  if (use === "meeting-bar" && !p.integratedBar) return undefined;
  if ((wantsMst && !p.mst) || (screen === "presentation-mirror" && !p.mirror)
    || (screen === "presentation-independent" && !p.independent)
    || (screen === "presentation-independent-four" && (!p.independent || p.displays < 4))) return undefined;
  const windows = screen === "presentation-multiview-four" ? 4 : screen === "presentation-multiple" ? 2 : 0;
  if ((p.windows ?? 0) < windows) return undefined;

  const count = input === "presentation-wireless" ? 0 : Number(answers[wiredSources.id] ?? 0);
  const ports = input === "presentation-hdmi" ? p.hdmi : input === "presentation-usbc" ? p.usbC
    : input === "presentation-legacy" ? p.legacyInputs ?? 0
    : p.hdmi + p.usbC + (input ? 0 : p.otherInputs ?? 0);
  if (count > ports) return undefined;
  if ((input === "presentation-both" || input === "presentation-mixed") && count >= 2 && count <= 8) {
    const usbCCount = Number(answers[usbCSources.id] ?? NaN);
    if (usbCCount >= 0 && usbCCount <= count && (usbCCount > p.usbC || count - usbCCount > p.hdmi)) return undefined;
  }
  const method = wantsWireless ? answers[wirelessMethod.id] : undefined;
  if (method && !p.wireless?.includes(method)) return undefined;
  // The remote path is verified for one display. Independent HDMI/MST
  // layouts do not automatically establish equivalent HDBaseT routing.
  const displayCount = screen === "presentation-independent-four" ? 4
    : wantsMst || screen === "presentation-mirror" || screen === "presentation-independent" ? 2 : 1;
  if (remote && (!p.remote || displayCount > 1)) return undefined;
  if (!remote && p.displays === 0) return undefined;
  const video = answers[wiredVideo.id];
  if (input === "presentation-legacy" && (video === "4k30" || video === "4k60")) return undefined;
  if (input !== "presentation-wireless" && video === "4k60"
    && (p.wired4k < 60 || wantsMst || (displayCount > 1 && !p.dual4k60))) return undefined;
  if (wantsUsbC && (p.watts ?? 0) < (Number(answers[charging.id]) || 0)) return undefined;

  const description = [
    `${p.hdmi} HDMI and ${p.usbC} USB-C video inputs.`,
    p.displays ? `${p.displays} local HDMI display ${p.displays === 1 ? "output" : "outputs"}.` : undefined,
    p.note,
    use === "meeting-wireless" || (use === "meeting-bar" && input === "presentation-wireless") ? p.meetingDongle : undefined,
    method === "dongle" && use !== "meeting-wireless" && use !== "meeting-bar" ? "Use a compatible WyreStorm wireless casting dongle." : undefined,
    remote ? p.remote : undefined,
  ].filter(Boolean).join(" ");
  const excess = Math.max(0, ports - Math.max(count, Number(wantsHdmi) + Number(wantsUsbC), 1))
    + Math.max(0, p.displays - displayCount)
    + Number(Boolean(p.integratedBar && use !== "meeting-bar")) * 3
    + Number(Boolean(p.remote && !remote))
    + Number(Boolean(p.wireless && !wantsWireless && use !== "meeting-wireless"));
  return { description, excess };
}

// Companion SKUs come from the documented combinations so Product Finder and
// Guru cannot offer different companions for the same requirement.
const hdmiInputSwitcher = preferredSkuForCombination("presentation-hdmi-switcher-addon") ?? "";
const hdmiSplitter = preferredSkuForCombination("presentation-hdmi-splitter-addon") ?? "";
const hdmiExtender = preferredSkuForCombination("long-run-hdmi-extender") ?? "";

type PresentationCompanion = { sku: string; role: string; connection: string };

const countWords = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

function presentationRequirementText(answers: Record<string, string>): string {
  const selected = [connection, meeting, layout, wiredSources, usbCSources, wirelessMethod, displayLink, wiredVideo, charging]
    .flatMap((question) => question.options
      .filter((choice) => choice.id === answers[question.id])
      .map((choice) => choice.label));
  const count = Number(answers[wiredSources.id]);
  const wiredInputs = Number.isFinite(count) && count > 0
    ? `${count} ${countWords[count] ?? ""} wired inputs` : "";
  return affirmativeRequirementText([...selected, wiredInputs]);
}

export function rankPresentationSystems(
  eligibleSkus: ReadonlySet<string>,
  answers: Record<string, string>,
  options: { requirementText?: string } = {},
) {
  const screen = answers[layout.id];
  const input = answers[connection.id];
  const meetingMode = answers[meeting.id];
  const count = Number(answers[wiredSources.id]);
  const usbCount = input === "presentation-hdmi" ? 0 : Number(answers[usbCSources.id] ?? NaN);
  const solutionInfluence = solutionRankingInfluence(options.requirementText ?? presentationRequirementText(answers));
  const canShareHdmiInput = (screen === "presentation-one-at-time" || screen === "presentation-mst" || screen === "presentation-mirror")
    && (meetingMode === "share-only" || meetingMode === "meeting-usbc" || meetingMode === "meeting-wireless")
    && (input === "presentation-hdmi" || input === "presentation-both" || input === "presentation-mixed")
    && count >= 2 && count <= 8 && usbCount >= 0 && usbCount <= count;

  return Object.entries(profiles).flatMap(([sku, profile]) => {
    if (!eligibleSkus.has(sku)) return [];
    const coreAnswers = { ...answers };
    const companions: PresentationCompanion[] = [];
    const hdmiDeficit = count - usbCount - profile.hdmi;

    const expandsHdmi = canShareHdmiInput && hdmiDeficit >= 1 && hdmiDeficit <= 3 && profile.hdmi > 0
      && hdmiInputSwitcher.length > 0 && sku !== hdmiInputSwitcher && eligibleSkus.has(hdmiInputSwitcher);
    if (expandsHdmi) {
      coreAnswers[wiredSources.id] = String(count - hdmiDeficit);
      companions.push({
        sku: hdmiInputSwitcher,
        role: "Connect more HDMI sources",
        connection: `Connect ${hdmiDeficit + 1} HDMI sources to this switcher. Feed its HDMI output into one HDMI input on ${sku}. Only one of those sources can be shown at a time. Switching that group is a separate step.`,
      });
    }

    const remote = answers[displayLink.id] === "remote-hdbaset";
    if (remote && (!screen || screen === "presentation-one-at-time") && !profile.remote
      && hdmiExtender.length > 0 && profile.displays > 0 && eligibleSkus.has(hdmiExtender)) {
      coreAnswers[displayLink.id] = "local-hdmi";
      companions.push({
        sku: hdmiExtender,
        role: "Reach the remote screen",
        connection: `Connect ${sku} by HDMI to the extender transmitter, run category cable to the paired receiver, then connect the receiver to the screen by HDMI. Verify up to 70 m on Cat6 or 100 m on Cat6a. Room USB devices connect separately to the presentation system.`,
      });
    } else if (!remote && screen === "presentation-mirror" && hdmiSplitter.length > 0 && profile.displays > 0
      && eligibleSkus.has(hdmiSplitter) && (!profile.mirror || (!profile.dual4k60 && answers[wiredVideo.id] === "4k60"))) {
      coreAnswers[layout.id] = "presentation-one-at-time";
      companions.push({
        sku: hdmiSplitter,
        role: "Show the same picture on two screens",
        connection: `Connect one HDMI output from ${sku} to the splitter, then run HDMI to each screen. Both screens share the same source. Check their supported resolutions.`,
      });
    }

    if (!companions.length) return [];
    const match = matchPresentationProduct(sku, coreAnswers);
    const weightedRegistryBoost = weightedSolutionRankingBoost(solutionInfluence, sku, "presentation");
    return match ? [{ sku, companions, sharedHdmiInputs: expandsHdmi ? hdmiDeficit : 0, weightedRegistryBoost, ...match }] : [];
  }).sort((left, right) => left.companions.length - right.companions.length
    || left.sharedHdmiInputs - right.sharedHdmiInputs
    || (left.excess * 2 - left.weightedRegistryBoost) - (right.excess * 2 - right.weightedRegistryBoost)
    || left.sku.localeCompare(right.sku))[0];
}

export function recommendPresentationSystem(eligibleSkus: ReadonlySet<string>, answers: Record<string, string>) {
  return rankPresentationSystems(eligibleSkus, answers);
}
