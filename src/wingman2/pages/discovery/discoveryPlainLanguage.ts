import { HDMI_WITH_USB_HOST, USB_C_MST } from "../../lib/discoveryLaptopConnections";
import type { DiscoveryOption, DiscoveryQuestion } from "./discoveryTypes";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";

/**
 * Plain-language copy for novice-facing Simplified Discovery.
 *
 * The governed question catalog keeps its full wording for the expert survey
 * and saved records. Short questions, the guided interview, summaries and
 * review rows all read from this module so a novice sees the same simple
 * question and option names everywhere.
 */
export const PLAIN_QUESTION_TITLES: Record<string, string> = {
  opportunity: "What will people use this room for?",
  scale: "How much space will the AV cover?",
  "source-device-workflows": "What will send picture or sound into the room?",
  sources: "About how many sources will the room need?",
  "byod-connection-points": "How should people connect their own laptops?",
  "primary-display": "What will people look at?",
  "repeater-displays": "Are there extra screens so everyone can see?",
  displays: "How many separate pictures must the screens show?",
  "display-behaviour": "Will the screens show the same picture or different things?",
  "signal-standard": "What picture quality does the room need?",
  "uc-purpose": "Will people make video calls, record or stream from this room?",
  "uc-platform": "What will start the video call?",
  "mtr-av-integration": "Does the Teams system use the room screens?",
  "uc-camera": "What kinds of camera views do you need?",
  "uc-camera-count": "How many physical cameras will connect?",
  "uc-multi-camera-path": "How should the room connect its cameras?",
  "uc-camera-routing": "Where should the camera pictures appear?",
  "uc-microphones": "Where will people speak from?",
  "uc-microphone-count": "How many places need their own microphone?",
  "uc-microphone-connection": "How will the microphones connect?",
  "stream-feed": "What should viewers see and hear on the live stream?",
  "stream-audience": "Where will people watch the live stream?",
  usb: "What will connect to the room by USB?",
  audio: "How will people hear sound in the room?",
  "audio-route": "Where should the sound go?",
  "audio-zones": "Do different areas need their own sound?",
  "room-acoustics": "What does the room sound like today?",
  control: "How should people operate the room?",
  "network-path": "Will video travel over the building's network?",
  "locations-connections": "Where are the screens, devices and connection points?",
  "site-survey": "Who will check the room and site details?",
  "avoip-profile": "What does video over the network need to do?",
  commissioning: "What should be checked when the room is ready?",
  "remote-management": "Who will support the room after handover?",
  "source-connection": "What will people share in this room?",
  "wireless-presentation-operation": "How should people share a screen without a cable?",
  "uc-camera-bridge-views": "What should the operator do with the shared camera views?",
  "uc-audio-processing": "How should the room mix and route sound?",
  "video-wall-technology": "What kind of video wall is it?",
  "video-wall-purpose": "What will the video wall show?",
  "multiview-destination": "Where should the multi-picture view appear?",
  "multiview-operation": "How should people choose the pictures?",
};

export const PLAIN_SHORT_LABELS: Record<string, string> = {
  opportunity: "Room use",
  scale: "Room size",
  "source-connection": "Room features",
  "source-device-workflows": "Devices and feeds",
  sources: "Number of sources",
  "byod-connection-points": "Laptop connection",
  "primary-display": "Main screen",
  displays: "Pictures on screens",
  "repeater-displays": "Extra screens",
  "display-behaviour": "Screen pictures",
  "signal-standard": "Picture quality",
  "uc-purpose": "Calls, recording and streaming",
  "uc-platform": "Video call system",
  "mtr-av-integration": "Teams system and screens",
  "uc-camera": "Cameras",
  "uc-camera-count": "Number of cameras",
  "uc-multi-camera-path": "Camera connection",
  "uc-camera-bridge-views": "Shared camera views",
  "uc-camera-routing": "Where cameras show",
  "uc-microphones": "Microphones",
  "uc-microphone-count": "Microphone places",
  "uc-microphone-connection": "Microphone connection",
  "uc-audio-processing": "Sound mixing",
  usb: "USB devices",
  audio: "Room sound",
  "audio-route": "Where sound goes",
  "audio-zones": "Sound areas",
  "room-acoustics": "Room sound today",
  control: "Room controls",
  "network-path": "Video network",
  "locations-connections": "Where devices sit",
  "site-survey": "Site check",
  "avoip-profile": "Video over network",
  commissioning: "Checks and handover",
  "remote-management": "Remote support",
  "wireless-presentation-operation": "Wireless sharing",
  "video-wall-technology": "Wall type",
  "video-wall-purpose": "Wall use",
  "multiview-destination": "Multi-picture view",
  "multiview-operation": "Choosing pictures",
};

export const PLAIN_SECTION_TITLES: Record<string, string> = {
  brief: "Room and use",
  routing: "Devices and connections",
  site: "Room details",
  outputs: "Screens and cameras",
  audio: "Sound",
  control: "Room controls",
  lighting: "Lighting",
  commissioning: "Checks and handover",
  equipment: "Equipment",
  review: "Final check",
};

export const EVERYDAY_SOURCES: Record<string, string> = {
  "user-laptops": "Laptops people bring",
  "mobile-tablet-sources": "Phones or tablets people bring",
  "room-pc-uc-source": "Room computer",
  "signage-media-players": "Media or signage player",
  "broadcast-tv-feeds": "TV or satellite box",
  "teaching-visualisers": "Document camera or visualiser",
  "wireless-casting-source": "Wireless sharing receiver",
  "customer-existing-source": "Something else already in the room",
  "unknown-source-devices": "Not sure yet",
};

export const LAPTOP_METHODS: Record<string, Pick<DiscoveryOption, "label" | "help">> = {
  "byod-hdmi-input": { label: "HDMI cable", help: "Share picture and sound." },
  [HDMI_WITH_USB_HOST]: {
    label: "HDMI + USB for camera or microphone",
    help: "Use HDMI for picture and sound. Use a second USB cable for room devices such as a camera or microphone.",
  },
  "byod-usbc-input": {
    label: "USB-C cable for picture and room devices",
    help: "Share the picture and, if supported, use room devices.",
  },
  [USB_C_MST]: {
    label: "USB-C for two screens",
    help: "Use one USB-C cable to show the laptop on two separate screens.",
  },
  "byod-wireless-receiver": { label: "Wireless sharing", help: "Share the screen without a video cable." },
};

export const LAPTOP_DETAILS: Record<string, string> = {
  "byod-usbc-power": "Charge the laptop over USB-C",
  "byod-in-desk-box": "Built-in socket at the table",
  "byod-table-fly-lead": "Cable ready to plug in at the table",
  "byod-wall-plate": "Socket on the wall",
  "byod-floor-box": "Socket in the floor",
  "byod-lectern-panel": "Socket at the lectern",
};

export const EVERYDAY_CONTROL_OPTIONS: Record<string, Pick<DiscoveryOption, "label" | "help">> = {
  "simple-auto": { label: "Start automatically or with one button" },
  "no-user-control": { label: "No controls needed in the room", help: "The picture is fixed or managed elsewhere." },
  "front-panel-remote": { label: "Use a remote or equipment buttons" },
  "wall-keypad": { label: "Use buttons on the wall" },
  "touch-panel": { label: "Use a room touchscreen" },
  "staff-mobile-control": {
    label: "Use a phone or tablet app",
    help: "Confirm which devices people can use, how they sign in and which network they need.",
  },
  "unknown-control": { label: "Not sure yet" },
};

const PLAIN_OPTION_COPY: Record<string, Record<string, Pick<DiscoveryOption, "label" | "help"> | { label?: string; help?: string }>> = {
  opportunity: {
    "meeting-room": { label: "Meeting room or boardroom", help: "Meetings, presentations or teamwork." },
    classroom: { label: "Classroom or teaching room", help: "Teaching, lectures or training." },
    hospitality: { label: "Bar, restaurant or venue", help: "Screens around the venue, menus and events." },
    "video-wall": { label: "Video wall or large LED screen", help: "A large display made of several panels or screens." },
    "av-over-ip": { label: "Video shared between rooms or buildings", help: "Many screens share pictures over the network." },
    "not-sure": { label: "Not sure yet", help: "Choose this if you are not sure yet. Wingman will keep it open." },
  },
  scale: {
    "single-room": { label: "One room", help: "We will ask about the room size later." },
    "single-small-room": { label: "One small room", help: "Up to about six people." },
    "single-large-room": { label: "One large room", help: "A boardroom, classroom or hall." },
    "single-venue-area": { label: "One open area with several screens" },
    "multi-room": { label: "Several rooms or areas" },
    "building-wide": { label: "A whole building or campus" },
    "unknown-scale": { label: "Not sure yet", help: "Wingman will keep this open." },
  },
  sources: {
    "unknown-sources": { label: "Not sure yet" },
  },
  "primary-display": {
    "single-large-flat-panel": { label: "One large screen" },
    "dual-large-flat-panels": { label: "Two large screens" },
    "three-large-flat-panels": { label: "Three large screens" },
    "single-projector": { label: "A projector" },
    "dual-projectors": { label: "Two projectors" },
    "lcd-video-wall": { label: "Video wall made of LCD panels" },
    "led-video-wall": { label: "Video wall made of LED panels" },
    "other-primary-display": { label: "Something else" },
    "unknown-primary-display": { label: "Not sure yet" },
  },
  displays: {
    "one-display": { label: "One picture", help: "One screen or projector shows one picture." },
    "two-displays": { label: "Two separate pictures", help: "Two screens can show the same or different pictures." },
    "three-eight-displays": { label: "3 to 8 separate pictures", help: "Different screens or areas may show different things." },
    "nine-plus-displays": { label: "9 or more separate pictures", help: "Many screens or areas need their own picture." },
    "video-wall-output": { label: "A video wall", help: "A large wall made of several screens." },
  },
  "repeater-displays": {
    "no-repeater-displays": { label: "No extra screens" },
    "one-two-repeater-displays": { label: "1 or 2 extra screens" },
    "three-four-repeater-displays": { label: "3 or 4 extra screens" },
    "five-eight-repeater-displays": { label: "5 to 8 extra screens" },
    "nine-plus-repeater-displays": { label: "9 or more extra screens" },
    "unknown-repeater-displays": { label: "Not sure yet" },
  },
  "display-behaviour": {
    "same-content-all-displays": { label: "Same picture on every screen" },
    "independent-routing-per-display": { label: "Different pictures on different screens or areas" },
    "video-wall-or-processor-feed": { label: "One large picture across a video wall" },
    "multiview-on-one-output": { label: "Several pictures on one screen" },
    "overflow-viewing": { label: "Repeat the picture for people at the back" },
    "room-wide-visibility": { label: "Repeat the picture across the room" },
    "unknown-display-behaviour": { label: "Not sure yet" },
  },
  "signal-standard": {
    "4k60-standard": { label: "Sharp 4K" },
    "1080p-standard-hdmi": { label: "Standard HD (1080p)" },
    "4k-dci-resolution": { label: "4K for cinema or production" },
    "8k-resolution": { label: "8K on very large screens" },
    "4k60-hdr-hdcp": { label: "Premium 4K HDR" },
    "legacy-edid-risk": { label: "A mix of old and new screens" },
  },
  "uc-purpose": {
    "video-conferencing": { label: "Video calls in this room" },
    "recording-streaming": { label: "Record the room" },
    "live-stream-out": { label: "Send a live stream out" },
    "camera-distribution-only": { label: "Show cameras on room screens" },
    "microphones-only": { label: "Microphones only" },
    "no-uc": { label: "No calls, recording or streaming" },
    "unknown-uc": { label: "Not sure yet" },
  },
  "uc-platform": {
    "byom-user-laptop": { label: "A laptop in the room" },
    "microsoft-teams-room": { label: "A dedicated Microsoft Teams system" },
    "zoom-room": { label: "A dedicated Zoom system" },
    "room-pc-conferencing": { label: "A room computer" },
    "unknown-uc-platform": { label: "Not sure yet" },
  },
  audio: {
    "room-audio": { label: "Room speakers" },
    "display-audio": { label: "The screen's own speakers" },
    "dante-network-audio": { label: "The building's sound system" },
    "no-room-audio": { label: "No room sound" },
    "audio-by-others": { label: "Another company supplies the sound" },
    "unknown-audio": { label: "Not sure yet" },
  },
  "network-path": {
    "corporate-av-vlan": { label: "Yes — on the customer's network" },
    "dedicated-av-lan": { label: "Yes — on a separate AV network" },
    "no-network-distribution": { label: "No — local cables only" },
    "unknown-network-path": { label: "Not sure yet" },
  },
  usb: {
    "room-pc-uc": { label: "A room computer uses the room camera and microphone", help: "A room computer or meeting system owns its USB camera, microphone or touchscreen. Visitor laptops do not use them." },
    "byod-byom": { label: "Visitor laptops use the room camera and microphone", help: "A visitor plugs in their laptop and uses the room camera, microphone or speakerphone." },
    "switchable-host-usb": { label: "Switch between a room computer and visitor laptops", help: "The same camera, microphone or touchscreen switches between the room computer and a visitor laptop." },
    "interactive-usb": { label: "Touch the screen to control a computer", help: "Touch the screen or a tablet to control the computer." },
    "remote-kvm": { label: "Control another computer from this room", help: "Use a keyboard and mouse here to control a computer somewhere else." },
    "no-usb": { label: "No USB connection needed" },
    "unknown-usb": { label: "Not sure yet", help: "Choose this if you cannot confirm USB needs yet." },
    "room-host-usb2": { label: "Standard USB is fast enough", help: "The device works over USB 2.0." },
    "usb3-high-bandwidth-path": { label: "A device needs faster USB 3", help: "Choose this if a camera or capture device needs USB 3. Check the switcher ports and cable length." },
    "usb-extension-required": { label: "The USB cable must reach further", help: "Record the cable route and the device's speed and power needs before you pick an extension." },
  },
  "control-operation": {
    "control-existing-av": { label: "Keep control of the existing equipment" },
  },
  "site-survey": {
    "site-details-recorded": { label: "I have added what I know" },
    "site-visit-needed": { label: "A site visit is still needed" },
    "site-visit-by-others": { label: "Facilities or the installer will check the site" },
  },
};

export function plainQuestionTitle(
  question: Pick<DiscoveryQuestion, "id" | "question" | "contextualCopy" | "compatibilityAdvice">,
  guide?: DiscoveryRoomGuide,
): string {
  if (question.contextualCopy && !question.compatibilityAdvice) return question.question;
  return guide?.questions[question.id]?.question ?? PLAIN_QUESTION_TITLES[question.id] ?? question.question;
}

export function plainQuestionPrompt(question: Pick<DiscoveryQuestion, "id" | "prompt" | "contextualCopy" | "compatibilityAdvice">): string {
  if (question.contextualCopy && !question.compatibilityAdvice) return question.prompt;
  const base = plainBasePrompt(question);
  return question.compatibilityAdvice ? `${base} ${question.compatibilityAdvice}` : base;
}

function plainBasePrompt(question: Pick<DiscoveryQuestion, "id" | "prompt">): string {
  switch (question.id) {
    case "opportunity":
      return "Choose the closest match for what people need to do.";
    case "scale":
      return "Choose how much space the AV covers. You can add the room size and number of people under Room and site.";
    case "source-device-workflows":
      return "Include fixed room equipment, devices people bring and video from elsewhere.";
    case "sources":
      return "Count the devices or feeds that can send a picture.";
    case "byod-connection-points":
      return "Choose how people will connect a laptop they bring.";
    case "uc-purpose":
      return "Choose everything the room needs to do. A live stream sends video out to viewers.";
    case "displays":
      return "Count the separate pictures the screens need. Include extra screens and any video wall.";
    case "display-behaviour":
      return "Choose whether every screen shows the same picture or each screen can show something different.";
    case "signal-standard":
      return "Choose the closest match. Pick 'Not sure yet' if you do not know the screen models.";
    case "usb":
      return "Choose who uses the camera, microphone or touchscreen. You can add USB speed and cable details below if you know them.";
    case "locations-connections":
      return "Pick the places you know, such as the table, lectern, screen wall or equipment rack.";
    case "site-survey":
      return "Add what you know now. Leave the rest open and choose who will check it.";
    case "control":
      return "Choose how people will start the room or change the picture.";
    case "audio":
      return "Choose where people will hear sound in the room.";
    case "network-path":
      return "Choose whether the room uses local cables or the building's network.";
    case "commissioning":
      return "Choose what the customer expects to be tested or explained when the room is ready.";
    case "remote-management":
      return "Choose who will look after the room after it is installed.";
    default:
      return question.prompt;
  }
}

type OptionQuestion = Pick<DiscoveryQuestion, "id" | "plainOptions">;

export function plainDiscoveryOption(
  question: OptionQuestion | undefined,
  option: DiscoveryOption,
  guide?: DiscoveryRoomGuide,
): DiscoveryOption {
  const questionId = question?.id;
  const guideDetail = questionId ? guide?.questions[questionId]?.optionDetails?.[option.value] : undefined;
  if (guideDetail?.label) return { ...option, ...guideDetail };
  if (question?.plainOptions) return { ...option };
  let next: DiscoveryOption = { ...option };
  if (questionId === "source-device-workflows" && EVERYDAY_SOURCES[option.value]) {
    next.label = EVERYDAY_SOURCES[option.value];
  }
  if (questionId === "byod-connection-points") {
    const method = LAPTOP_METHODS[option.value];
    if (method) next = { ...next, ...method };
    if (LAPTOP_DETAILS[option.value]) next.label = LAPTOP_DETAILS[option.value];
  }
  if (questionId === "control" && EVERYDAY_CONTROL_OPTIONS[option.value]) {
    next = { ...next, ...EVERYDAY_CONTROL_OPTIONS[option.value] };
  }
  const plain = questionId ? PLAIN_OPTION_COPY[questionId]?.[option.value] : undefined;
  if (plain) next = { ...next, ...plain };
  if ((option.value.startsWith("unknown-") || option.value === "not-sure") && !plain) {
    next.label = "Not sure yet";
  }
  return next;
}

export function plainDiscoveryQuestion(question: DiscoveryQuestion, guide?: DiscoveryRoomGuide): DiscoveryQuestion {
  if (question.contextualCopy && !question.compatibilityAdvice) return question;
  return {
    ...question,
    question: plainQuestionTitle(question, guide),
    prompt: plainQuestionPrompt(question),
    options: question.options.map((option) => plainDiscoveryOption(question, option, guide)),
  };
}

export function plainQuestionShortLabel(question: Pick<DiscoveryQuestion, "id" | "shortLabel">): string {
  return PLAIN_SHORT_LABELS[question.id] ?? question.shortLabel;
}

export function plainSectionTitle(id: string, fallback: string): string {
  return PLAIN_SECTION_TITLES[id] ?? fallback;
}
