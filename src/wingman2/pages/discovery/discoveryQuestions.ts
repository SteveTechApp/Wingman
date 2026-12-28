import { derivedDiscoveryDisplayFeeds, isStandalonePrimaryDisplay, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import { DISPLAY_ROLES_QUESTION, discoveryDisplayRoleProfile, displayRoleFitsRoom, readDiscoveryDisplayRoles } from "../../lib/discoveryDisplayRoles";
import { discoveryEnvironmentQuestion, isSportsVenue } from "./discoveryEnvironmentQuestions";
import { discoveryCompatibleOptions, requiresDiscoveryVideoNetwork } from "./discoveryCompatibleOptions";
import { discoveryNetworkDistributionRequested, isNetworkDistributionExcluded } from "../../lib/discoveryNetworkScope";
import { isDivisibleRoom } from "../../lib/discoveryDivisibleRooms";
import { CAMERA_BRIDGE, CAMERA_BRIDGE_VIEWS, WIRED_CAMERA_TYPES } from "../../lib/discoveryCameraBridges";
import { inferredDiscoveryCameraDestination } from "../../lib/discoveryCameraRouting";
// Discovery question definitions, application-specific question sets, and the
// per-step guidance/strategy. Extracted verbatim from DiscoveryPage.tsx so the
// question data and selection logic live outside the React component.
//
// Guard note: check-discovery-topology, workflow-integration-check and
// production-readiness-check assert on the question ids and on
// baseQuestionStrategyByStep / getQuestionStrategy, which now live in this file.

import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";
import { discoveryAudioQuestions } from "./discoveryAudioQuestions";
import {
  avoipProfileQuestion,
  baseDiscoveryQuestions,
  canonicalDiscoveryQuestions,
  operationalWorkflowQuestions,
} from "./discoveryQuestionCatalog";
export { baseDiscoveryQuestions, canonicalDiscoveryQuestions } from "./discoveryQuestionCatalog";

/** Legacy room-feature profile hidden from capture views; saved answers stay readable. */
export function isLegacyHiddenQuestion(questionId: string): boolean {
  return questionId === "source-connection";
}
import { discoveryHasAudio } from "../../lib/discoveryAudioDesign";



const fullQuestionOptions = new Map<string, ReadonlyArray<{ value: string; label: string }>>();
const fullQuestionShortLabels = new Map<string, string>();
for (const questionObject of canonicalDiscoveryQuestions) {
  fullQuestionOptions.set(questionObject.id, questionObject.options);
  fullQuestionShortLabels.set(questionObject.id, questionObject.shortLabel);
}

export function getFullDiscoveryOptions(questionId: string): ReadonlyArray<{ value: string; label: string }> {
  return fullQuestionOptions.get(questionId) ?? [];
}

export function getDiscoveryQuestionLabel(questionId: string): string {
  return fullQuestionShortLabels.get(questionId) ?? questionId;
}

// The guided interview follows the order a customer can reason about: what
// needs connecting, camera and call use, what viewers see, then audio, control
// and the site/network details needed to validate the signal paths. The Expert
// builder keeps its governed section order and exposes every technical field.
const focusedQuestionOrder = [
  "opportunity", "scale", "source-device-workflows", "sources", "byod-connection-points", "wireless-presentation-operation",
  "uc-purpose", "stream-feed", "stream-audience", "uc-platform", "mtr-av-integration", "uc-camera", "uc-camera-count",
  "uc-multi-camera-path", CAMERA_BRIDGE_VIEWS, "uc-camera-routing", "usb", "usb-kvm-operation", "usb-touch-operation", "usb-peripheral-operation",
  DISPLAY_ROLES_QUESTION, "primary-display", "repeater-displays", "displays", "display-behaviour", "signal-standard",
  "multiview-destination", "multiview-operation", "audio", "audio-route",
  "audio-zones", "audio-programme", "uc-microphones", "uc-microphone-connection",
  "uc-microphone-count", "uc-audio-processing", "room-acoustics", "control", "control-operation", "remote-management", "network-path",
  "site-survey", "locations-connections", "avoip-profile", "video-wall-technology", "video-wall-purpose",
  "commissioning",
];
const focusedQuestionRank = new Map(focusedQuestionOrder.map((id, index) => [id, index]));

export function orderFocusedDiscoveryQuestions(questions: DiscoveryQuestion[], includeSourceCount = false): DiscoveryQuestion[] {
  return questions
    // Source origin (installed, user-provided or network) is covered by the
    // more concrete device/feed choices in the preceding question. Keep the
    // legacy profile available to existing room records, but avoid asking
    // users to answer the same thing twice.
    .filter((question) => !isLegacyHiddenQuestion(question.id) && (question.id !== "sources" || includeSourceCount))
    .map((question, sourceIndex) => ({ question, sourceIndex }))
    .sort((left, right) =>
      (focusedQuestionRank.get(left.question.id) ?? focusedQuestionOrder.length + left.sourceIndex)
      - (focusedQuestionRank.get(right.question.id) ?? focusedQuestionOrder.length + right.sourceIndex),
    )
    .map(({ question }) => question);
}

function insertAfter(questions: DiscoveryQuestion[], afterId: string, additions: DiscoveryQuestion[]) {
  const index = questions.findIndex((step) => step.id === afterId);
  if (index < 0) return questions;
  questions.splice(index + 1, 0, ...additions);
  return questions;
}

function getApplicationDiscoveryQuestions(
  selectedApplication: string,
  wall: { requested: boolean; askTechnology: boolean },
  videoNetwork: boolean,
): DiscoveryQuestion[] {
  const beside = new Map([
    ["usb", ["usb-kvm-operation", "usb-touch-operation", "usb-peripheral-operation"]],
    ["control", ["control-operation", "remote-management"]],
    ["uc-purpose", ["stream-feed", "stream-audience"]],
  ]);
  const followUps = new Set(Array.from(beside.values()).flat());
  const questions = baseDiscoveryQuestions.filter(question => !followUps.has(question.id)).flatMap(question => [
    question,
    ...baseDiscoveryQuestions.filter(candidate => beside.get(question.id)?.includes(candidate.id)),
  ]);
  const byId = (id: string) => operationalWorkflowQuestions.find((step) => step.id === id)!;
  insertAfter(questions, "source-connection", [byId("source-device-workflows"), byId("wireless-presentation-operation")]);
  insertAfter(questions, "uc-multi-camera-path", [byId("byod-connection-points")]);
  insertAfter(questions, "display-behaviour", [byId("multiview-destination"), byId("multiview-operation")]);
  insertAfter(questions, "uc-microphones", [byId("uc-microphone-count"), byId("uc-audio-processing")]);
  insertAfter(questions, "audio", discoveryAudioQuestions);

  if (selectedApplication === "video-wall") {
    insertAfter(questions, "scale", [byId("video-wall-technology"), byId("video-wall-purpose")]);
  } else if (wall.requested) {
    insertAfter(questions, "display-behaviour", [
      ...(wall.askTechnology ? [byId("video-wall-technology")] : []),
      byId("video-wall-purpose"),
    ]);
  }

  if (selectedApplication !== "av-over-ip" && !videoNetwork) return questions;

  // Insert directly after "signal-standard" so it stays grouped inside the
  // "Sources & displays" phase instead of trailing the whole question set.
  const insertAfterIndex = questions.findIndex((step) => step.id === "signal-standard");
  const withProfile = [...questions];
  withProfile.splice(insertAfterIndex + 1, 0, avoipProfileQuestion);
  return withProfile;
}

export function getVisibleDiscoveryQuestions(
  selectedApplication: string,
  answers: DiscoveryAnswers = {},
  expertSurvey = false,
): DiscoveryQuestion[] {
  const displayProfile = discoveryDisplayRoleProfile(answers);
  const displayRoles = readDiscoveryDisplayRoles(answers);
  const hasRoleWall = displayRoles.some(role => role.wall);
  const primaryWall = [answers["primary-display"]].flat().some(value => ["lcd-video-wall", "led-video-wall"].includes(value));
  const wallFeed = [answers.displays].flat().includes("video-wall-output") ||
    [answers["display-behaviour"]].flat().includes("video-wall-or-processor-feed");
  const withApplicationQuestions = getApplicationDiscoveryQuestions(selectedApplication, {
    requested: hasRoleWall || primaryWall || wallFeed,
    askTechnology: Boolean(answers["video-wall-technology"]) || (wallFeed && !hasRoleWall && !primaryWall),
  }, discoveryNetworkDistributionRequested({ networkPathSelection: answers["network-path"] }));
  const microphoneValues = Array.isArray(answers["uc-microphones"])
    ? answers["uc-microphones"]
    : [String(answers["uc-microphones"] ?? "")].filter(Boolean);
  const ucPurposeValues = Array.isArray(answers["uc-purpose"])
    ? answers["uc-purpose"]
    : [String(answers["uc-purpose"] ?? "")].filter(Boolean);
  const ucPlatformValues = Array.isArray(answers["uc-platform"])
    ? answers["uc-platform"]
    : [String(answers["uc-platform"] ?? "")].filter(Boolean);
  const sourceDeviceValues = Array.isArray(answers["source-device-workflows"])
    ? answers["source-device-workflows"]
    : [String(answers["source-device-workflows"] ?? "")].filter(Boolean);
  const cameraValues = Array.isArray(answers["uc-camera"])
    ? answers["uc-camera"]
    : [String(answers["uc-camera"] ?? "")].filter(Boolean);
  const cameraCount = Array.isArray(answers["uc-camera-count"])
    ? answers["uc-camera-count"][0] ?? ""
    : String(answers["uc-camera-count"] ?? "");
  const displayFeeds = derivedDiscoveryDisplayFeeds(answers);
  const displayCount = Array.isArray(answers.displays)
    ? answers.displays[0] ?? ""
    : String(answers.displays ?? "");
  const primaryDisplay = Array.isArray(answers["primary-display"])
    ? answers["primary-display"][0] ?? ""
    : String(answers["primary-display"] ?? "");
  const repeaterCount = Array.isArray(answers["repeater-displays"])
    ? answers["repeater-displays"][0] ?? ""
    : String(answers["repeater-displays"] ?? "");
  const hasCallWorkflow = ucPurposeValues.some((value) => ["video-conferencing", "conferencing-recording"].includes(value));
  const hasRecordingWorkflow = ucPurposeValues.some((value) => ["recording-streaming", "conferencing-recording"].includes(value));
  const hasStreamWorkflow = ucPurposeValues.includes("live-stream-out");
  const hasCaptureWorkflow = hasRecordingWorkflow || hasStreamWorkflow;
  const hasMicrophoneWorkflow = hasCallWorkflow || hasCaptureWorkflow || ucPurposeValues.includes("microphones-only");
  const ucScopeKnown = ucPurposeValues.length > 0 && !ucPurposeValues.includes("unknown-uc");
  const streamFeed = String(answers["stream-feed"] ?? "");
  const streamCanUseCamera = hasStreamWorkflow && streamFeed !== "stream-presentation";
  const streamNeedsCamera = streamCanUseCamera && ["stream-camera", "stream-mixed"].includes(streamFeed);
  const hasSeparateCameraWorkflow = hasCallWorkflow || hasRecordingWorkflow || ucPurposeValues.includes("camera-distribution-only")
    || (!ucPurposeValues.includes("no-uc") && sourceDeviceValues.includes("cameras-production"));
  const hasCameraWorkflow = hasSeparateCameraWorkflow || streamCanUseCamera;
  const noCameraSource = cameraValues.includes("no-camera-source");
  const exactCameraCount = Number(answers["camera-count-exact"]);
  const hasMultipleCameras = Number.isInteger(exactCameraCount) && exactCameraCount > 0 && exactCameraCount <= 256
    ? exactCameraCount > 1 : ["two-cameras", "three-four-cameras", "five-plus-cameras"].includes(cameraCount);
  const audioValues = [answers.audio].flat().filter(Boolean);
  const audioByOthers = audioValues.includes("audio-by-others");
  const displayPlaybackOnly = audioValues.length === 1 && audioValues.includes("display-audio");

  const cameraDesignSteps = new Set(["uc-camera", "uc-camera-count", "uc-multi-camera-path", CAMERA_BRIDGE_VIEWS, "uc-camera-routing"]);
  const microphoneDetailSteps = new Set(["uc-microphone-connection", "uc-microphone-count", "uc-audio-processing"]);

  const usbValues = [answers.usb].flat();
  const sourceProfileValues = Array.isArray(answers["source-connection"]) ? answers["source-connection"] : [String(answers["source-connection"] ?? "")];
  const displayBehaviourValues = Array.isArray(answers["display-behaviour"]) ? answers["display-behaviour"] : [String(answers["display-behaviour"] ?? "")];
  const wallPurpose = Array.isArray(answers["video-wall-purpose"]) ? answers["video-wall-purpose"][0] : answers["video-wall-purpose"];
  const multiviewRequired = wallPurpose === "multi-source-canvas" || displayBehaviourValues.includes("multiview-on-one-output") || answers["avoip-profile"] === "multiview-avoip";
  const byodConnectionValues = Array.isArray(answers["byod-connection-points"])
    ? answers["byod-connection-points"]
    : [answers["byod-connection-points"]].filter(Boolean);
  const wirelessRelevant = byodConnectionValues.includes("byod-wireless-receiver")
    || sourceProfileValues.includes("mixed-hdmi-usbc")
    || sourceDeviceValues.includes("wireless-casting-source");
  const numberOfSpaces = Number(answers["physical-space-count"]);
  const spansMultipleSpaces = Number.isInteger(numberOfSpaces) && numberOfSpaces > 1;
  const networkPathRelevant = selectedApplication === "av-over-ip"
    || requiresDiscoveryVideoNetwork(answers)
    || spansMultipleSpaces
    || hasStreamWorkflow
    || isDivisibleRoom({ environment: answers.environment })
    || Boolean(answers["avoip-profile"]);
  const minimumDisplayFeeds = minimumDiscoveryDisplayFeeds(answers);
  const exactDisplayFeeds = Number(answers["display-count-exact"]);
  const validExactDisplayFeeds = Number.isInteger(exactDisplayFeeds) && exactDisplayFeeds >= minimumDisplayFeeds && exactDisplayFeeds <= 256;
  const singleDisplayFeed = displayFeeds ? displayFeeds.max === 1
    : displayRoles.length ? false
    : validExactDisplayFeeds ? exactDisplayFeeds === 1
    : minimumDisplayFeeds === 1 && ["one-display", "video-wall-output"].includes(displayCount);

  return withApplicationQuestions.filter((step) => {
    if (step.id === DISPLAY_ROLES_QUESTION) return Boolean(displayProfile);
    if (displayRoles.length && step.id === "displays") return false;
    if (displayRoles.length && ["primary-display", "repeater-displays"].includes(step.id) && !answers[step.id]) return false;
    if (step.id === "usb-kvm-operation" && !usbValues.includes("remote-kvm")) return false;
    if (step.id === "usb-touch-operation" && !usbValues.includes("interactive-usb")) return false;
    if (step.id === "usb-peripheral-operation" && !usbValues.includes("switchable-host-usb")) return false;
    if (["stream-feed", "stream-audience"].includes(step.id) && !hasStreamWorkflow) return false;
    if (step.id === "control-operation" && ![answers.control].flat().some(value => value && !["unknown-control", "no-user-control"].includes(value))) return false;
    if (step.id === "uc-platform" && !hasCallWorkflow) return false;
    if (step.id !== "audio-route" && discoveryAudioQuestions.some((question) => question.id === step.id)
      && displayPlaybackOnly) return false;
    if (discoveryAudioQuestions.some((question) => question.id === step.id) && !discoveryHasAudio(answers)) return false;
    if (audioByOthers && ["audio-zones", "audio-programme", "room-acoustics", "uc-microphones", "uc-microphone-connection", "uc-microphone-count", "uc-audio-processing"].includes(step.id)) return false;
    if (step.id === "network-path" && !expertSurvey && !answers["network-path"] && !isSportsVenue(answers) && !networkPathRelevant && !["multi-room", "building-wide"].includes(String(answers.scale ?? ""))) return false;
    if (step.id === "avoip-profile" && isNetworkDistributionExcluded(answers["network-path"])) return false;
    if (selectedApplication === "video-wall" && [
      "displays", "uc-purpose", "uc-platform", "mtr-av-integration", "uc-microphones",
      "uc-microphone-connection", "uc-microphone-count", "uc-audio-processing",
    ].includes(step.id)) return false;
    if (selectedApplication === "video-wall" && cameraDesignSteps.has(step.id) && !sourceDeviceValues.includes("cameras-production")) return false;
    if (selectedApplication === "video-wall" && step.id === "display-behaviour") return false;
    if (step.id === "wireless-presentation-operation" && !wirelessRelevant) return false;
    if (step.id === "byod-connection-points" && readDiscoverySourceInputs(answers["physical-source-inputs"]).some(row => row.type === "user-laptops")) return false;
    if (step.id === "byod-connection-points" && !sourceProfileValues.includes("laptops-wireless-inputs")
      && !sourceDeviceValues.some((value) => ["user-laptops", "mobile-tablet-sources"].includes(value))) return false;
    if (["multiview-destination", "multiview-operation"].includes(step.id) && !multiviewRequired) return false;
    if (step.id === "uc-microphones" && !hasMicrophoneWorkflow) return false;
    if (microphoneDetailSteps.has(step.id) && (!hasMicrophoneWorkflow || microphoneValues.includes("no-microphones"))) return false;

    if (step.id === "mtr-av-integration" && (!hasCallWorkflow || !ucPlatformValues.includes("microsoft-teams-room"))) return false;

    if (step.id === "uc-camera" && !hasCameraWorkflow) return false;
    if (["uc-camera-count", "uc-camera-routing"].includes(step.id) && (!hasCameraWorkflow || noCameraSource)) return false;
    if (step.id === "uc-camera-routing" && inferredDiscoveryCameraDestination(answers)) return false;

    if (step.id === "uc-multi-camera-path" && (!hasCameraWorkflow || noCameraSource || !hasMultipleCameras)) return false;
    if (step.id === CAMERA_BRIDGE_VIEWS) return hasCameraWorkflow && !noCameraSource && hasMultipleCameras &&
      [answers["uc-multi-camera-path"]].flat().some(path => path === CAMERA_BRIDGE.wired || path === CAMERA_BRIDGE.ndiUc);

    return true;
  }).map<DiscoveryQuestion>((step) => {
    let options = step.options;
    const knownNonWallPrimary = !hasRoleWall && (displayRoles.length > 0 || isStandalonePrimaryDisplay(primaryDisplay));

    if (step.id === DISPLAY_ROLES_QUESTION) return {
      ...step,
      contextualCopy: true,
      question: displayProfile === "venue" ? "What will people watch around the venue?" : "What do operators and the control room need to see?",
      prompt: displayProfile === "venue"
        ? "Capture zoned TVs, menus or signage, and the main viewing surface together. Add the projector and any video wall the venue needs."
        : "Capture the individual operator displays, shared dashboards and any wall the room needs.",
      capturePlaceholder: displayProfile === "venue" ? step.capturePlaceholder
        : "Example: Each operator has a desk screen. Shared displays show alarms and live dashboards.",
      options: options.filter(option => option.value === "unknown-display-roles" || displayRoleFitsRoom(answers, option.value)),
    };

    if (audioByOthers && step.id === "audio-route") {
      options = step.options.filter((option) => option.value.startsWith("switcher-feed-"));
      return {
        ...step,
        question: "What audio feed should the video switching provide to the separate audio system?",
        prompt: "Audio design is by others. Confirm only the feed the video system must hand over; add the receiving location or interface in the optional note if known.",
        why: "This defines the video system's audio output while leaving the separate audio system with its responsible designer.",
        selectionMode: "single",
        exclusiveValues: ["switcher-feed-unknown"],
        options,
      };
    }

    // These four handoff choices belong only to the audio-by-others branch.
    // Mixing them into the normal extraction/destination question makes the
    // in-scope path look like a separate-system handoff and offers duplicate
    // ways to answer the same audio route.
    if (step.id === "audio-route") {
      options = step.options.filter((option) => !option.value.startsWith("switcher-feed-"));
      if (displayPlaybackOnly) {
        options = options.filter((option) => !["route-to-room-amplifier", "route-to-dante"].includes(option.value));
      }
      if (ucScopeKnown && !hasCallWorkflow) options = options.filter((option) => option.value !== "route-to-uc-host");
      if (ucScopeKnown && !hasCaptureWorkflow && !ucPurposeValues.includes("microphones-only")) {
        options = options.filter((option) => option.value !== "route-to-recorder");
      }
      if (displayPlaybackOnly || ucScopeKnown) return {
        ...step,
        question: "Where does the programme sound come from, and where should it go?",
        prompt: displayPlaybackOnly
          ? "You chose the screens’ own speakers for playback. Record where the sound comes from and which of the listed outputs need it."
          : "Choose where the sound leaves the video path and which outputs need it.",
        capturePlaceholder: displayPlaybackOnly ? "Example: Sound from the TV receiver follows the picture to the screens." : "",
        contextualCopy: true,
        options,
      };
    }

    if (step.id === "uc-camera") {
      if (streamNeedsCamera || ucPurposeValues.includes("camera-distribution-only")) {
        options = options.filter(option => option.value !== "no-camera-source");
      } else if (hasSeparateCameraWorkflow) {
        options = options.map(option => option.value === "no-camera-source" ? {
          ...option,
          label: "No room camera required",
          help: "Use this for an audio-only or content-only workflow, or when the camera feed is supplied by a separate system.",
        } : option);
      }
    }

    if (step.id === "uc-camera-routing" && ucScopeKnown) {
      if (!hasCallWorkflow) options = options.filter((option) => option.value !== "camera-to-conferencing");
      if (!hasRecordingWorkflow) options = options.filter(option => option.value !== "camera-to-recording");
      // Older briefs captured recording and live production under one value.
      // An explicit outbound feed now determines whether a camera feeds the stream.
      const cameraCanStream = hasStreamWorkflow ? streamCanUseCamera : ucPurposeValues.includes("recording-streaming");
      if (!cameraCanStream) options = options.filter(option => option.value !== "camera-to-streaming");
      if (!hasCallWorkflow) return {
        ...step,
        question: "Where should the camera pictures appear?",
        prompt: "Choose the screens or equipment that need a camera feed.",
        capturePlaceholder: "Example: Send the presenter camera to a confidence monitor.",
        contextualCopy: true,
        options,
      };
    }

    if (step.id === "uc-audio-processing" && ucScopeKnown && !hasCallWorkflow) {
      options = options.filter((option) => option.value !== "dsp-aec-automix");
      return {
        ...step,
        question: "How should the system handle microphone sound?",
        prompt: "Choose what people need to hear and how the microphones should be mixed or controlled.",
        capturePlaceholder: "Example: Reinforce the presenter’s voice and let the technician mute each microphone.",
        contextualCopy: true,
        options,
      };
    }

    if (step.id === "display-behaviour") {
      if (singleDisplayFeed) options = options.filter((option) => option.value !== "independent-routing-per-display");
      if (knownNonWallPrimary) options = options.filter((option) => option.value !== "video-wall-or-processor-feed");
    }

    if (step.id === "display-behaviour" && (!repeaterCount || repeaterCount === "no-repeater-displays")) {
      options = options.filter((option) => !["overflow-viewing", "room-wide-visibility"].includes(option.value));
    }

    if (step.id === "uc-multi-camera-path") {
      const hasNdi = cameraValues.includes("ndi-network-camera");
      const hasWired = cameraValues.some((value) => WIRED_CAMERA_TYPES.includes(value));
      options = options.filter(({ value }) => {
        if (value === "unknown-multi-camera-path") return true;
        if (cameraValues.includes("other-camera")) return false;
        if (value === CAMERA_BRIDGE.networkHd) return !hasWired;
        if (value === CAMERA_BRIDGE.wired) return !hasNdi;
        return true;
      });
    }
    if (step.id === CAMERA_BRIDGE_VIEWS && (!hasCallWorkflow || (ucPlatformValues.length > 0 &&
      ucPlatformValues.every(value => ["zoom-room", "hardware-codec"].includes(value))))) {
      options = options.filter(({ value }) => value !== "bridge-teams-app");
      return { ...step, options, contextualCopy: true, prompt: "Choose the views the camera bridge should provide." };
    }

    return options === step.options ? step : { ...step, options };
  }).map(step => discoveryCompatibleOptions(discoveryEnvironmentQuestion(step, answers), answers));
}

export type DiscoveryRouteInsight = {
  label: string;
  summary: string;
  decisions: string[];
};

type ApplicationSpecificDiscoveryQuestionGuidance = {
  likelyDirection: string;
  askNext: string;
  checkBeforeProduct: string[];
};

const applicationSpecificDiscoveryQuestionGuidance: Record<string, ApplicationSpecificDiscoveryQuestionGuidance> = {
  "meeting-room": {
    likelyDirection: "Presentation switcher, UC/BYOD workflow, USB ownership and room audio need checking before product selection.",
    askNext: "Will users bring their own laptop for Teams/Zoom, or is there a fixed room PC or UC appliance?",
    checkBeforeProduct: [
      "USB camera and speakerphone ownership",
      "USB-C, HDMI and wireless input needs",
      "Single display, dual display or confidence display behaviour",
    ],
  },
  classroom: {
    likelyDirection: "Lectern switching, display/projector transport, teacher control and audio path should be defined first.",
    askNext: "Where are the teacher inputs located, and does the room need a projector, display, confidence monitor or capture output?",
    checkBeforeProduct: [
      "Lectern source count",
      "Projector or display distance",
      "Room audio, microphone and control needs",
    ],
  },
  hospitality: {
    likelyDirection: "Matrix or NetworkHD direction depends on number of displays, source locations, staff control and expansion need.",
    askNext: "How many TVs/zones need different content, and who needs to control them day-to-day?",
    checkBeforeProduct: [
      "TV/output count",
      "Sky/media/signage source count",
      "Staff control simplicity",
      "Contained matrix vs. an expandable networked system",
    ],
  },
  "video-wall": {
    likelyDirection: "Clarify LCD vs LED, full-canvas vs multiview vs signage before choosing a networked system or a dedicated wall processor.",
    askNext: "Is the wall showing one full image, different content per screen, signage presets, or multiple sources at the same time?",
    checkBeforeProduct: [
      "LCD wall or LED processor feed",
      "Wall layout",
      "Full canvas, per-display routing or multiview",
      "Dedicated processor vs. networked-system trade-off",
    ],
  },
  "av-over-ip": {
    likelyDirection: "Use one extra question to separate the NetworkHD 100, 500, and 600 product families before Finder recommends one.",
    askNext: "Will IT allow this to run on the customer's existing network, or should we plan for a separate dedicated network while we confirm the performance level needed?",
    checkBeforeProduct: [
      "Network ownership",
      "Standard vs. highest-performance network requirement",
      "Cost vs. speed-of-response priority",
      "Multiview requirement",
      "Encoder and decoder count",
      "Device connections, room-to-room sound, and control requirements",
      "Needs one system controller",
    ],
  },
  "not-sure": {
    likelyDirection: "Keep the conversation application-led. Capture customer wording and identify video, USB, audio, control and distance paths.",
    askNext: "What is the customer trying to achieve in plain terms, and what devices need to connect to what displays?",
    checkBeforeProduct: [
      "Application type",
      "Source and display count",
      "USB/conferencing need",
      "Audio and control need",
      "Cable distance or network availability",
    ],
  },
};

// Readiness-required application-specific discovery question guidance.
// production-readiness-check.mjs verifies baseQuestionStrategyByStep and getQuestionStrategy are present.
const baseQuestionStrategyByStep: Record<string, ApplicationSpecificDiscoveryQuestionGuidance> = {
  opportunity: {
    likelyDirection: "Start with the customer application before choosing a product family.",
    askNext: "What is the customer trying to achieve, and what type of space or system is this?",
    checkBeforeProduct: [
      "Application type",
      "Customer wording",
      "Likely room or system category",
    ],
  },
  scale: {
    likelyDirection: "Scale helps decide between a simple local switcher, a bigger matrix switcher, a signal booster/extender, or a networked system.",
    askNext: "Is this one room, several rooms, or a wider building/campus requirement?",
    checkBeforeProduct: [
      "Room count",
      "Approximate distance",
      "Local rack or distributed locations",
    ],
  },
  sources: {
    likelyDirection: "Source quantity and location drive input count, encoder count and switching method.",
    askNext: "What needs to connect: laptops, PCs, signage players, media players, cameras or wireless devices?",
    checkBeforeProduct: [
      "Source count",
      "Source type",
      "Source location",
    ],
  },
  "source-connection": {
    likelyDirection: "The source workflow separates installed equipment, devices people bring and feeds arriving over the network; the next answers capture device type, position and how users select content.",
    askNext: "Which room equipment, customer devices and network feeds must be supported, and where are they located?",
    checkBeforeProduct: [
      "Device family, quantity and customer ownership",
      "Connector or network-video format",
      "Central rack, room rack, lectern, table, display or remote source position",
      "Who chooses sources, where they do so and whether screens route independently",
    ],
  },
  "primary-display": {
    likelyDirection: "Primary display technology and arrangement determine the screen, projection or wall-processing approach.",
    askNext: "Is the main viewing surface a flat panel, projector, LCD video wall or LED video wall?",
    checkBeforeProduct: ["Primary display type and count", "Projection blend or separate-screen behaviour", "Video wall processor feed"],
  },
  displays: {
    likelyDirection: "Total feed endpoint count is one of the main dividers between switcher, matrix and networked-system design.",
    askNext: "How many video feeds are needed across primary displays and repeaters?",
    checkBeforeProduct: [
      "Total output/feed endpoint count",
      "Independent versus mirrored outputs",
      "Video wall or LED processor requirement",
    ],
  },
  "repeater-displays": {
    likelyDirection: "Repeater screens add outputs and routes beyond the room's primary viewing surface.",
    askNext: "How many extra screens serve overflow seating or improve sightlines around the room?",
    checkBeforeProduct: ["Repeater screen quantity", "Overflow and viewing coverage", "Additional signal routes"],
  },
  "display-behaviour": {
    likelyDirection: "Display behaviour separates mirrored distribution, routed outputs, multiview, and wall-processing conversations.",
    askNext: "Do the displays all show the same source, route independently, feed a wall processor, or need several sources on one output?",
    checkBeforeProduct: [
      "Mirrored versus independent routing",
      "Wall processor or video wall behaviour",
      "Multiview requirement",
    ],
  },
  "signal-standard": {
    likelyDirection: "Signal standard makes resolution, HDR, HDCP, and EDID compatibility visible before a product is named.",
    askNext: "Is the project standard 1080p, standard 4K60, HDR/HDCP-sensitive 4K, or a mixed EDID-risk environment?",
    checkBeforeProduct: [
      "Resolution",
      "HDR and HDCP requirement",
      "EDID or mixed-display compatibility risk",
    ],
  },
  usb: {
    likelyDirection: "USB and conferencing requirements define host ownership, peripheral location and whether USB 2.0 or USB 3.x transport is required.",
    askNext: "Which device owns the USB session, which peripherals are required, where are they located, and is USB 2.0 or USB 3.x bandwidth needed?",
    checkBeforeProduct: [
      "USB host ownership",
      "Camera, microphone, speakerphone, touch or other peripherals",
      "Peripheral location",
      "BYOD, BYOM, room PC or UC appliance workflow",
      "USB 2.0 versus USB 3.x bandwidth",
    ],
  },
  audio: {
    likelyDirection: "Audio requirements affect product dependencies, amplifier needs and conferencing design.",
    askNext: "Where should sound be heard, and are microphones or conferencing audio required?",
    checkBeforeProduct: [
      "Display audio versus room audio",
      "Microphone requirement",
      "Amplifier requirement, or whether sound needs to reach other rooms",
    ],
  },
  "locations-connections": {
    likelyDirection: "Device locations and connection paths determine whether native HDMI or USB remains practical, or whether HDBaseT, fibre, USB extension or AV-over-IP is required.",
    askNext: "Where is each primary device, what does it connect to, which services cross that path, and is the route length estimated, confirmed or unknown?",
    checkBeforeProduct: [
      "Known source, switching, network and destination devices",
      "Room, rack, ceiling, wall or building location for each device",
      "HDMI, USB-C, HDBaseT, fibre, IP, USB, audio and control paths",
      "Estimated versus confirmed installed cable lengths",
    ],
  },
  control: {
    likelyDirection: "Control defines whether the system is practical for the people who will operate it.",
    askNext: "Who will operate the system day-to-day, and how simple does that control need to be?",
    checkBeforeProduct: [
      "User control method",
      "Touch panel or third-party control",
      "Staff usability requirement",
    ],
  },
  "avoip-profile": {
    likelyDirection: "This choice shapes whether Wingman steers toward the NetworkHD 100, 500, or 600 family, and whether showing several sources on one screen must be part of the conversation.",
    askNext: "Is the driver cost, better quality and device connections, latency-sensitive operation, or showing several sources on one screen?",
    checkBeforeProduct: [
      "Cost versus speed-of-response priority",
      "Standard versus highest-performance network availability",
      "USB and audio integration need",
      "Multiview requirement",
    ],
  },
};

export function getQuestionStrategy(stepId: string, selectedApplication: string): ApplicationSpecificDiscoveryQuestionGuidance {
  const baseStrategy = baseQuestionStrategyByStep[stepId] ?? baseQuestionStrategyByStep.opportunity;
  const applicationStrategy = applicationSpecificDiscoveryQuestionGuidance[selectedApplication];

  if (!applicationStrategy) {
    return baseStrategy;
  }

  if (stepId === "opportunity") {
    return applicationStrategy;
  }

  if (stepId === "avoip-profile" && selectedApplication === "av-over-ip") {
    return {
      likelyDirection:
        "Use this single step to separate the standard (NetworkHD 100), premium (NetworkHD 500), and highest-performance (NetworkHD 600) conversations, while keeping the several-sources-on-one-screen option visible.",
      askNext:
        "Is the priority cost, premium quality and device connections, or latency-sensitive operation — and does the customer need several sources shown on one screen?",
      checkBeforeProduct: [
        "Standard, most economical path",
        "Premium quality, stronger device connections, or room-to-room sound path",
        "Verify the required end-to-end latency",
        "Multiview or composed-output requirement",
      ],
    };
  }

  return baseStrategy;
}
