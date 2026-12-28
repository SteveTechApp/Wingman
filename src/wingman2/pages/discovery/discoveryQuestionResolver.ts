import { derivedDiscoveryDisplayFeeds, isStandalonePrimaryDisplay, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import { DISPLAY_ROLES_QUESTION, discoveryDisplayRoleProfile, displayRoleFitsRoom, readDiscoveryDisplayRoles } from "../../lib/discoveryDisplayRoles";
import { discoveryHasAudio } from "../../lib/discoveryAudioDesign";
import { CAMERA_BRIDGE, CAMERA_BRIDGE_VIEWS, WIRED_CAMERA_TYPES } from "../../lib/discoveryCameraBridges";
import { inferredDiscoveryCameraDestination } from "../../lib/discoveryCameraRouting";
import { isDivisibleRoom } from "../../lib/discoveryDivisibleRooms";
import { discoveryNetworkDistributionRequested, isNetworkDistributionExcluded } from "../../lib/discoveryNetworkScope";
import { listedDiscoverySourceCount } from "../../lib/discoverySourceCount";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion, DiscoveryOption } from "./discoveryTypes";
import { discoveryAudioQuestions } from "./discoveryAudioQuestions";
import { discoveryCompatibleOptions, requiresDiscoveryVideoNetwork } from "./discoveryCompatibleOptions";
import {
  discoveryEnvironmentQuestion,
  isSportsVenue,
  usesDistributedDisplayQuestions,
} from "./discoveryEnvironmentQuestions";
import { discoveryScaleIsInferred, getDiscoveryEnvironment } from "./discoveryMarketContext";
import { readDiscoveryExistingAvFacts } from "./discoverySiteFacts";
import { applyDiscoveryApplicationOptionOrder, orderDiscoveryOptionsByPreference } from "./discoveryOptionPreferences";
import { typicalDiscoveryOptionValues } from "./discoveryOptionPresentation";
import {
  avoipProfileQuestion,
  baseDiscoveryQuestions,
  operationalWorkflowQuestions,
} from "./discoveryQuestionCatalog";
import { isLegacyHiddenQuestion } from "./discoveryQuestions";
import { wmDiscoveryFilterUnifiedCommsQuestions } from "./discoveryUnifiedComms";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";

const OUTDOOR_ENVIRONMENTS = new Set([
  "hospitality/sports", "hospitality/restaurant", "hospitality/hotel", "hospitality/guest",
  "retail/experience", "venues/arena", "venues/event", "residential/living", "residential/whole-home",
]);

const TIERED_ENVIRONMENTS = new Set([
  "education/lecture", "education/school-hall", "corporate/town-hall", "venues/auditorium",
  "venues/arena", "venues/event", "venues/worship", "hospitality/hotel",
]);

const PERFORMANCE_ENVIRONMENTS = new Set([
  "venues/auditorium", "venues/worship", "venues/event", "venues/arena",
  "education/school-hall", "corporate/town-hall", "hospitality/hotel",
]);

const LIGHTING_ENVIRONMENTS = new Set([
  "corporate/meeting", "corporate/divisible", "corporate/training", "corporate/town-hall",
  "education/classroom", "education/lecture", "education/school-hall", "education/simulation",
  "hospitality/sports", "hospitality/restaurant", "hospitality/hotel", "hospitality/cinema",
  "retail/experience", "venues/arena", "venues/auditorium", "venues/worship", "venues/event",
  "broadcast/studio", "broadcast/gallery",
]);

const CINEMA_TEXT = /cinema|screening room|movie|film room|surround sound/i;
const PERFORMANCE_TEXT = /live performance|stage|theatre|theater|worship|sanctuary|concert|band|orchestra|karaoke/i;
const TIERED_TEXT = /tiered|auditorium|lecture theatre|lecture theater|raked seating|balcony/i;
const OUTDOOR_TEXT = /outdoor|terrace|exterior|patio|garden|courtyard|al fresco/i;

export type DiscoveryRoomProfile = {
  application: string;
  market: string;
  environment: string;
  environmentKey: string;
  roomLabel: string;
  namedRoom: boolean;
  coverage: string;
  coverageSource: "answer" | "environment" | "none";
  site: {
    spaces: number;
    multipleSpaces: boolean;
    divisibleRoom: boolean;
    combinableSpaces: boolean;
    outdoorArea: boolean;
    outdoorAcousticsRelevant: boolean;
    lightingControlRelevant: boolean;
    tieredAudience: boolean;
    performanceSpace: boolean;
    cinemaSpace: boolean;
    existingAv: boolean;
    existingAvAudio: boolean;
    existingAvKnownNone: boolean;
    complexRoomType: boolean;
  };
  needs: {
    call: boolean;
    recording: boolean;
    stream: boolean;
    capture: boolean;
    microphones: boolean;
    cameras: boolean;
    separateCameras: boolean;
    camerasMissing: boolean;
    multipleCameras: boolean;
    ucScopeKnown: boolean;
    streamCanUseCamera: boolean;
    streamNeedsCamera: boolean;
    audio: boolean;
    audioByOthers: boolean;
    displayPlaybackOnly: boolean;
    controlActions: boolean;
    networkPath: boolean;
    networkDistribution: boolean;
    videoNetwork: boolean;
    distributedDisplays: boolean;
    wireless: boolean;
    videoWall: boolean;
    multipleScreens: boolean;
    multiviewRequired: boolean;
  };
  displays: {
    roles: ReturnType<typeof readDiscoveryDisplayRoles>;
    roleProfile: ReturnType<typeof discoveryDisplayRoleProfile>;
    primaryWall: boolean;
    wallFeed: boolean;
    hasRoleWall: boolean;
    askWallTechnology: boolean;
    primaryDisplay: string;
    repeaterCount: string;
    feeds: ReturnType<typeof derivedDiscoveryDisplayFeeds>;
    singleDisplayFeed: boolean;
    knownNonWallPrimary: boolean;
  };
};

export type DiscoveryResolutionOptions = {
  application?: string;
  roomGuide?: DiscoveryRoomGuide;
};

export type ResolvedDiscovery = {
  profile: DiscoveryRoomProfile;
  questions: DiscoveryQuestion[];
};

function answerList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  const text = String(value ?? "").trim();
  return text ? [text] : [];
}

function answerText(value: unknown): string {
  return answerList(value)[0] ?? "";
}

function answersText(answers: DiscoveryAnswers): string {
  return [answers["environment-detail"], answers["physical-room-type"], answers["physical-space-notes"], answers["market-application"]]
    .map(answerText)
    .filter(Boolean)
    .join(" ");
}

export function buildDiscoveryRoomProfile(
  answers: DiscoveryAnswers,
  options: Pick<DiscoveryResolutionOptions, "application"> = {},
): DiscoveryRoomProfile {
  const market = answerText(answers.market);
  const environment = answerText(answers.environment);
  const environmentKey = market && environment ? `${market}/${environment}` : "";
  const environmentInfo = getDiscoveryEnvironment(market, environment);
  const recordedCoverage = answerText(answers.scale);
  const startingCoverage = environmentInfo?.startingCoverage ?? "";
  const coverage = recordedCoverage || startingCoverage;
  const coverageSource: DiscoveryRoomProfile["coverageSource"] = recordedCoverage
    ? "answer" : startingCoverage ? "environment" : "none";
  const features = answerList(answers["physical-space-features"]);
  const { existingAv, existingAvAudio, existingAvKnownNone } = readDiscoveryExistingAvFacts(answers["site-existing-av-audio"]);
  const spacesNumber = Number(answers["physical-space-count"]);
  const spaces = Number.isInteger(spacesNumber) && spacesNumber > 0 ? spacesNumber : 0;
  const spansFloors = features.includes("AV spans floors or buildings") || coverage === "building-wide";
  const multipleSpaces = spaces > 1
    || features.includes("Multiple rooms or zones")
    || features.includes("Overflow space")
    || spansFloors
    || ["multi-room", "building-wide"].includes(coverage);
  const roomText = answersText(answers);
  const divisibleRoom = features.includes("Divisible room")
    || isDivisibleRoom({ environment, roomText });
  const combinableSpaces = divisibleRoom || multipleSpaces;
  const outdoorArea = features.includes("Outdoor area") || OUTDOOR_TEXT.test(roomText);
  const occupancyNumber = Number(answers["room-occupancy"]);
  const occupancy = Number.isFinite(occupancyNumber) && occupancyNumber > 0 ? occupancyNumber : 0;
  const cinemaSpace = environmentKey === "hospitality/cinema" || CINEMA_TEXT.test(roomText);
  const performanceSpace = PERFORMANCE_ENVIRONMENTS.has(environmentKey) || PERFORMANCE_TEXT.test(roomText);
  const tieredAudience = TIERED_ENVIRONMENTS.has(environmentKey)
    || occupancy >= 40
    || coverage === "single-large-room"
    || TIERED_TEXT.test(roomText);
  const hasLightingEvidence = ["site-lighting-provision", "site-lighting-daylight", "site-lighting-acoustics"]
    .some(id => answerList(answers[id]).length > 0);
  const lightingControlRelevant = divisibleRoom
    || outdoorArea
    || performanceSpace
    || cinemaSpace
    || hasLightingEvidence
    || LIGHTING_ENVIRONMENTS.has(environmentKey)
    || (!environmentKey && ["single-large-room", "multi-room", "building-wide"].includes(coverage));
  const outdoorAcousticsRelevant = outdoorArea || OUTDOOR_ENVIRONMENTS.has(environmentKey);

  const application = options.application ?? answerText(answers.opportunity);
  const displayRoles = readDiscoveryDisplayRoles(answers);
  const displayRoleProfile = discoveryDisplayRoleProfile(answers);
  const hasRoleWall = displayRoles.some(role => role.wall);
  const primaryPresentation = answerList(answers["primary-display"]);
  const primaryWall = primaryPresentation.some(value => ["lcd-video-wall", "led-video-wall"].includes(value));
  const displayBehaviourValues = answerList(answers["display-behaviour"]);
  const wallFeed = answerList(answers.displays).includes("video-wall-output")
    || displayBehaviourValues.includes("video-wall-or-processor-feed");
  const wallRequested = hasRoleWall || primaryWall || wallFeed;
  const ucPurposeValues = answerList(answers["uc-purpose"]);
  const sourceDeviceValues = answerList(answers["source-device-workflows"]);
  const cameraValues = answerList(answers["uc-camera"]);
  const cameraCount = answerText(answers["uc-camera-count"]);
  const hasCallWorkflow = ucPurposeValues.some(value => ["video-conferencing", "conferencing-recording"].includes(value));
  const hasRecordingWorkflow = ucPurposeValues.some(value => ["recording-streaming", "conferencing-recording"].includes(value));
  const hasStreamWorkflow = ucPurposeValues.includes("live-stream-out");
  const ucScopeKnown = ucPurposeValues.length > 0 && !ucPurposeValues.includes("unknown-uc");
  const hasCaptureWorkflow = hasRecordingWorkflow || hasStreamWorkflow;
  const hasMicrophoneWorkflow = hasCallWorkflow || hasCaptureWorkflow || ucPurposeValues.includes("microphones-only");
  const streamFeed = answerText(answers["stream-feed"]);
  const streamCanUseCamera = hasStreamWorkflow && streamFeed !== "stream-presentation";
  const streamNeedsCamera = streamCanUseCamera && ["stream-camera", "stream-mixed"].includes(streamFeed);
  const hasSeparateCameraWorkflow = hasCallWorkflow || hasRecordingWorkflow
    || ucPurposeValues.includes("camera-distribution-only")
    || (!ucPurposeValues.includes("no-uc") && sourceDeviceValues.includes("cameras-production"));
  const hasCameraWorkflow = hasSeparateCameraWorkflow || streamCanUseCamera;
  const exactCameraCount = Number(answers["camera-count-exact"]);
  const hasMultipleCameras = Number.isInteger(exactCameraCount) && exactCameraCount > 0 && exactCameraCount <= 256
    ? exactCameraCount > 1 : ["two-cameras", "three-four-cameras", "five-plus-cameras"].includes(cameraCount);
  const audioValues = answerList(answers.audio);
  const audioByOthers = audioValues.includes("audio-by-others");
  const displayPlaybackOnly = audioValues.length === 1 && audioValues.includes("display-audio");
  const byodConnectionValues = answerList(answers["byod-connection-points"]);
  const multiviewRequired = answerText(answers["video-wall-purpose"]) === "multi-source-canvas"
    || displayBehaviourValues.includes("multiview-on-one-output")
    || answerText(answers["avoip-profile"]) === "multiview-avoip";
  const wirelessRelevant = byodConnectionValues.includes("byod-wireless-receiver")
    || answerList(answers["source-connection"]).includes("mixed-hdmi-usbc")
    || sourceDeviceValues.includes("wireless-casting-source");
  const displayCount = answerText(answers.displays);
  const primaryDisplay = answerText(answers["primary-display"]);
  const repeaterCount = answerText(answers["repeater-displays"]);
  const multipleScreens = displayRoles.length > 1
    || hasRoleWall
    || primaryWall
    || wallFeed
    || multiviewRequired
    || displayBehaviourValues.some(value => ["independent-routing-per-display", "multiview-on-one-output", "video-wall-or-processor-feed"].includes(value))
    || ["three-eight-displays", "nine-plus-displays", "video-wall-output"].includes(displayCount);
  const controlValues = answerList(answers.control);
  const controlActions = controlValues.some(value => Boolean(value) && !["unknown-control", "no-user-control"].includes(value));
  const videoNetwork = requiresDiscoveryVideoNetwork(answers);
  const networkDistribution = discoveryNetworkDistributionRequested({ networkPathSelection: answers["network-path"] });
  const networkPath = application === "av-over-ip"
    || videoNetwork
    || multipleSpaces
    || divisibleRoom
    || existingAv
    || hasStreamWorkflow
    || isSportsVenue(answers)
    || ["multi-room", "building-wide"].includes(coverage)
    || Boolean(answers["avoip-profile"]);
  const displayFeeds = derivedDiscoveryDisplayFeeds(answers);
  const minimumDisplayFeeds = minimumDiscoveryDisplayFeeds(answers);
  const exactDisplayFeeds = Number(answers["display-count-exact"]);
  const validExactDisplayFeeds = Number.isInteger(exactDisplayFeeds) && exactDisplayFeeds >= minimumDisplayFeeds && exactDisplayFeeds <= 256;
  const singleDisplayFeed = displayFeeds ? displayFeeds.max === 1
    : displayRoles.length ? false
    : validExactDisplayFeeds ? exactDisplayFeeds === 1
    : minimumDisplayFeeds === 1 && ["one-display", "video-wall-output"].includes(displayCount);
  const knownNonWallPrimary = !hasRoleWall && (displayRoles.length > 0 || isStandalonePrimaryDisplay(primaryDisplay));

  return {
    application,
    market,
    environment,
    environmentKey,
    roomLabel: environmentInfo?.label ?? "",
    namedRoom: Boolean(environmentInfo),
    coverage,
    coverageSource,
    site: {
      spaces,
      multipleSpaces,
      divisibleRoom,
      combinableSpaces,
      outdoorArea,
      outdoorAcousticsRelevant,
      lightingControlRelevant,
      tieredAudience,
      performanceSpace,
      cinemaSpace,
      existingAv,
      existingAvAudio,
      existingAvKnownNone,
      complexRoomType: Boolean(environmentInfo?.complexRoomType),
    },
    needs: {
      call: hasCallWorkflow,
      recording: hasRecordingWorkflow,
      stream: hasStreamWorkflow,
      capture: hasCaptureWorkflow,
      microphones: hasMicrophoneWorkflow,
      cameras: hasCameraWorkflow,
      separateCameras: hasSeparateCameraWorkflow,
      camerasMissing: cameraValues.includes("no-camera-source"),
      multipleCameras: hasMultipleCameras,
      ucScopeKnown,
      streamCanUseCamera,
      streamNeedsCamera,
      audio: discoveryHasAudio(answers),
      audioByOthers,
      displayPlaybackOnly,
      controlActions,
      networkPath,
      networkDistribution,
      videoNetwork,
      distributedDisplays: usesDistributedDisplayQuestions(answers),
      wireless: wirelessRelevant,
      videoWall: wallRequested,
      multipleScreens,
      multiviewRequired,
    },
    displays: {
      roles: displayRoles,
      roleProfile: displayRoleProfile,
      primaryWall,
      wallFeed,
      hasRoleWall,
      askWallTechnology: Boolean(answers["video-wall-technology"]) || (wallFeed && !hasRoleWall && !primaryWall),
      primaryDisplay,
      repeaterCount,
      feeds: displayFeeds,
      singleDisplayFeed,
      knownNonWallPrimary,
    },
  };
}

function insertAfter(questions: DiscoveryQuestion[], afterId: string, additions: DiscoveryQuestion[]) {
  const index = questions.findIndex(step => step.id === afterId);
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
  const byId = (id: string) => operationalWorkflowQuestions.find(step => step.id === id)!;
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

  const insertAfterIndex = questions.findIndex(step => step.id === "signal-standard");
  const withProfile = [...questions];
  withProfile.splice(insertAfterIndex + 1, 0, avoipProfileQuestion);
  return withProfile;
}

/**
 * One rule owner for options controlled by a site fact. The resolver keeps a
 * previously recorded option visible for compatibility after a room change;
 * site edits use this same predicate to prune an option that no longer fits.
 */
export function discoverySiteFactOptionFits(
  questionId: string,
  value: string,
  profile: DiscoveryRoomProfile,
): boolean {
  switch (questionId) {
    case "control-operation":
      if (value === "control-camera-presets") return profile.needs.cameras;
      if (value === "control-room-modes") return profile.site.combinableSpaces;
      if (value === "control-lighting") return profile.site.lightingControlRelevant;
      if (value === "control-existing-av") return profile.site.existingAv;
      return true;
    case "source-device-workflows":
      return !(value === "customer-existing-source" && profile.site.existingAvKnownNone);
    case "uc-microphones":
      return !(value === "existing-microphone-system" && profile.site.existingAvKnownNone);
    case "audio-zones":
      return value !== "combinable-audio-zones" || profile.site.combinableSpaces;
    case "room-acoustics":
      if (value === "deep-tiered-room") return profile.site.tieredAudience;
      if (value === "outdoor-exposed") return profile.site.outdoorAcousticsRelevant;
      return true;
    case "audio-programme":
      if (value === "surround-cinema") return profile.site.cinemaSpace;
      if (value === "live-performance") return profile.site.performanceSpace;
      return true;
    default:
      return true;
  }
}

function filterOptionsForRoomProfile(
  step: DiscoveryQuestion,
  profile: DiscoveryRoomProfile,
  answers: DiscoveryAnswers,
): DiscoveryQuestion {
  const selected = answerList(answers[step.id]);
  const keepSelected = (option: DiscoveryOption) => selected.includes(option.value);
  let options = step.options;

  if (step.id === "control-operation") {
    options = options.filter(option => discoverySiteFactOptionFits(step.id, option.value, profile)
      || (option.value !== "control-existing-av" && keepSelected(option)));
  }

  if (step.id === "source-device-workflows" || step.id === "uc-microphones") {
    options = options.filter(option => discoverySiteFactOptionFits(step.id, option.value, profile));
  }

  if (["audio-zones", "room-acoustics", "audio-programme"].includes(step.id)) {
    options = options.filter(option => discoverySiteFactOptionFits(step.id, option.value, profile) || keepSelected(option));
  }

  return options.length === step.options.length ? step : { ...step, options };
}

function applyTypicalOptionOrder(
  step: DiscoveryQuestion,
  profile: DiscoveryRoomProfile,
  roomGuide?: DiscoveryRoomGuide,
): DiscoveryQuestion {
  const typical = typicalDiscoveryOptionValues(step, profile, roomGuide);
  if (!typical.length || step.options.length <= 1) return step;
  return { ...step, options: orderDiscoveryOptionsByPreference(step.options, typical) };
}

export function resolveDiscoveryQuestions(
  profile: DiscoveryRoomProfile,
  answers: DiscoveryAnswers,
  options: Pick<DiscoveryResolutionOptions, "roomGuide"> = {},
): DiscoveryQuestion[] {
  const selectedApplication = profile.application;
  const display = profile.displays;
  const {
    call: hasCallWorkflow, recording: hasRecordingWorkflow, stream: hasStreamWorkflow,
    capture: hasCaptureWorkflow, microphones: hasMicrophoneWorkflow, cameras: hasCameraWorkflow,
    separateCameras: hasSeparateCameraWorkflow, camerasMissing: noCameraSource,
    multipleCameras: hasMultipleCameras, ucScopeKnown, streamCanUseCamera, streamNeedsCamera,
    audioByOthers, displayPlaybackOnly, multiviewRequired, wireless: wirelessRelevant,
  } = profile.needs;
  const withApplicationQuestions = getApplicationDiscoveryQuestions(selectedApplication, {
    requested: profile.needs.videoWall,
    askTechnology: display.askWallTechnology,
  }, profile.needs.networkDistribution);
  const microphoneValues = answerList(answers["uc-microphones"]);
  const ucPurposeValues = answerList(answers["uc-purpose"]);
  const ucPlatformValues = answerList(answers["uc-platform"]);
  const sourceDeviceValues = answerList(answers["source-device-workflows"]);
  const cameraValues = answerList(answers["uc-camera"]);
  const usbValues = answerList(answers.usb);
  const sourceProfileValues = answerList(answers["source-connection"]);

  const cameraDesignSteps = new Set(["uc-camera", "uc-camera-count", "uc-multi-camera-path", CAMERA_BRIDGE_VIEWS, "uc-camera-routing"]);
  const microphoneDetailSteps = new Set(["uc-microphone-connection", "uc-microphone-count", "uc-audio-processing"]);
  const audioValues = answerList(answers.audio);
  const siteAudioRelevant = !audioByOthers && !displayPlaybackOnly && !audioValues.includes("no-room-audio")
    && (profile.site.divisibleRoom || profile.site.outdoorArea || profile.site.multipleSpaces || profile.site.existingAvAudio);
  const siteOpenedAudioQuestion = new Set(["audio-zones", "audio-programme", "room-acoustics"]);

  const resolved = withApplicationQuestions.filter(step => {
    if (step.id === DISPLAY_ROLES_QUESTION) return Boolean(display.roleProfile);
    if (display.roles.length && step.id === "displays") return false;
    if (display.roles.length && ["primary-display", "repeater-displays"].includes(step.id) && !answers[step.id]) return false;
    if (step.id === "usb-kvm-operation" && !usbValues.includes("remote-kvm")) return false;
    if (step.id === "usb-touch-operation" && !usbValues.includes("interactive-usb")) return false;
    if (step.id === "usb-peripheral-operation" && !usbValues.includes("switchable-host-usb")) return false;
    if (["stream-feed", "stream-audience"].includes(step.id) && !hasStreamWorkflow) return false;
    if (step.id === "control-operation" && !profile.needs.controlActions
      && (answerList(answers.control).includes("no-user-control")
        || (!profile.site.divisibleRoom && !profile.site.outdoorArea
          && !profile.site.multipleSpaces && !profile.site.existingAv))) return false;
    if (step.id === "remote-management" && !answers["remote-management"]
      && !profile.needs.controlActions && !profile.needs.networkPath) return false;
    if (step.id === "uc-platform" && !hasCallWorkflow) return false;
    const isAudioQuestion = discoveryAudioQuestions.some(question => question.id === step.id);
    if (step.id !== "audio-route" && isAudioQuestion && displayPlaybackOnly) return false;
    if (isAudioQuestion && !profile.needs.audio && !(siteOpenedAudioQuestion.has(step.id) && siteAudioRelevant)) return false;
    if (audioByOthers && ["audio-zones", "audio-programme", "room-acoustics", "uc-microphones", "uc-microphone-connection", "uc-microphone-count", "uc-audio-processing"].includes(step.id)) return false;
    if (step.id === "network-path" && !answers["network-path"] && !profile.needs.networkPath) return false;
    if (step.id === "avoip-profile" && isNetworkDistributionExcluded(answers["network-path"])) return false;
    if (selectedApplication === "video-wall" && [
      "displays", "uc-purpose", "uc-platform", "mtr-av-integration", "uc-microphones",
      "uc-microphone-connection", "uc-microphone-count", "uc-audio-processing",
    ].includes(step.id)) return false;
    if (selectedApplication === "video-wall" && cameraDesignSteps.has(step.id) && !sourceDeviceValues.includes("cameras-production")) return false;
    if (selectedApplication === "video-wall" && step.id === "display-behaviour") return false;
    if (step.id === "wireless-presentation-operation" && !wirelessRelevant) return false;
    if (step.id === "byod-connection-points" && !sourceProfileValues.includes("laptops-wireless-inputs")
      && !sourceDeviceValues.some(value => ["user-laptops", "mobile-tablet-sources"].includes(value))) return false;
    if (["multiview-destination", "multiview-operation"].includes(step.id) && !multiviewRequired) return false;
    if (step.id === "uc-microphones" && !hasMicrophoneWorkflow) return false;
    if (microphoneDetailSteps.has(step.id) && (!hasMicrophoneWorkflow || microphoneValues.includes("no-microphones"))) return false;

    if (step.id === "mtr-av-integration" && (!hasCallWorkflow || !ucPlatformValues.includes("microsoft-teams-room"))) return false;

    if (step.id === "uc-camera" && !hasCameraWorkflow) return false;
    if (["uc-camera-count", "uc-camera-routing"].includes(step.id) && (!hasCameraWorkflow || noCameraSource)) return false;
    if (step.id === "uc-camera-routing" && inferredDiscoveryCameraDestination(answers)) return false;

    if (step.id === "uc-multi-camera-path" && (!hasCameraWorkflow || noCameraSource || !hasMultipleCameras)) return false;
    if (step.id === CAMERA_BRIDGE_VIEWS) return hasCameraWorkflow && !noCameraSource && hasMultipleCameras
      && answerList(answers["uc-multi-camera-path"]).some(path => path === CAMERA_BRIDGE.wired || path === CAMERA_BRIDGE.ndiUc);

    return true;
  }).map<DiscoveryQuestion>(step => {
    let options = step.options;

    if (step.id === DISPLAY_ROLES_QUESTION) return {
      ...step,
      contextualCopy: true,
      question: display.roleProfile === "venue" ? "What will people watch around the venue?" : "What do operators and the control room need to see?",
      prompt: display.roleProfile === "venue"
        ? "Capture zoned TVs, menus or signage, and the main viewing surface together. Add the projector and any video wall the venue needs."
        : "Capture the individual operator displays, shared dashboards and any wall the room needs.",
      capturePlaceholder: display.roleProfile === "venue" ? step.capturePlaceholder
        : "Example: Each operator has a desk screen. Shared displays show alarms and live dashboards.",
      options: options.filter(option => option.value === "unknown-display-roles" || displayRoleFitsRoom(answers, option.value)),
    };

    if (audioByOthers && step.id === "audio-route") {
      options = step.options.filter(option => option.value.startsWith("switcher-feed-"));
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

    if (step.id === "audio-route") {
      options = step.options.filter(option => !option.value.startsWith("switcher-feed-"));
      if (displayPlaybackOnly) {
        options = options.filter(option => !["route-to-room-amplifier", "route-to-dante"].includes(option.value));
      }
      if (ucScopeKnown && !hasCallWorkflow) options = options.filter(option => option.value !== "route-to-uc-host");
      if (ucScopeKnown && !hasCaptureWorkflow && !ucPurposeValues.includes("microphones-only")) {
        options = options.filter(option => option.value !== "route-to-recorder");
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
      if (!hasCallWorkflow) options = options.filter(option => option.value !== "camera-to-conferencing");
      if (!hasRecordingWorkflow) options = options.filter(option => option.value !== "camera-to-recording");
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
      options = options.filter(option => option.value !== "dsp-aec-automix");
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
      if (display.singleDisplayFeed) options = options.filter(option => option.value !== "independent-routing-per-display");
      if (display.knownNonWallPrimary) options = options.filter(option => option.value !== "video-wall-or-processor-feed");
    }

    if (step.id === "display-behaviour" && (!display.repeaterCount || display.repeaterCount === "no-repeater-displays")) {
      options = options.filter(option => !["overflow-viewing", "room-wide-visibility"].includes(option.value));
    }

    if (step.id === "uc-multi-camera-path") {
      const hasNdi = cameraValues.includes("ndi-network-camera");
      const hasWired = cameraValues.some(value => WIRED_CAMERA_TYPES.includes(value));
      options = options.filter(({ value }) => {
        if (value === "unknown-multi-camera-path") return true;
        if (cameraValues.includes("other-camera")) return false;
        if (value === CAMERA_BRIDGE.networkHd) return !hasWired;
        if (value === CAMERA_BRIDGE.wired) return !hasNdi;
        return true;
      });
    }
    if (step.id === CAMERA_BRIDGE_VIEWS && (!hasCallWorkflow || (ucPlatformValues.length > 0
      && ucPlatformValues.every(value => ["zoom-room", "hardware-codec"].includes(value))))) {
      options = options.filter(({ value }) => value !== "bridge-teams-app");
      return { ...step, options, contextualCopy: true, prompt: "Choose the views the camera bridge should provide." };
    }

    return options === step.options ? step : { ...step, options };
  }).map(step => discoveryCompatibleOptions(discoveryEnvironmentQuestion(step, answers), answers))
    .map(step => filterOptionsForRoomProfile(step, profile, answers))
    .map(step => applyDiscoveryApplicationOptionOrder(step, selectedApplication))
    .map(step => applyTypicalOptionOrder(step, profile, options.roomGuide));

  // Legacy question ids stay in the catalog for saved answers, but the shared
  // applicable set hides them in every view.
  return wmDiscoveryFilterUnifiedCommsQuestions(resolved, answers)
    .filter(question => !isLegacyHiddenQuestion(question.id));
}

export function resolveDiscovery(
  answers: DiscoveryAnswers,
  options: DiscoveryResolutionOptions = {},
): ResolvedDiscovery {
  const profile = buildDiscoveryRoomProfile(answers, options);
  return {
    profile,
    questions: resolveDiscoveryQuestions(profile, answers, options),
  };
}

export type CapturePresentationOptions = {
  /** Leave the inferred coverage row visible, for example during review or while editing it. */
  showInferredScale?: boolean;
};

/**
 * Shared capture presentation rule for an inferred starting coverage. The
 * resolver keeps the governed `scale` question in the applicable set; every
 * capture walk hides that row only while it follows the environment or site
 * assumption and the caller does not need it visible. Simplified, Guided and
 * the full room builder call this helper, so none holds its own inferred-scale
 * filter.
 */
export function resolveCapturePresentationQuestions(
  questions: DiscoveryQuestion[],
  answers: DiscoveryAnswers,
  options: CapturePresentationOptions = {},
): DiscoveryQuestion[] {
  if (!discoveryScaleIsInferred(answers) || options.showInferredScale) return questions;
  return questions.filter((question) => question.id !== "scale");
}

export type ShortCaptureResolutionOptions = {
  notes?: DiscoveryNotes;
  editScale?: boolean;
  editScreenLayout?: boolean;
};

export type ShortCaptureResolution = {
  /** The same resolved applicable questions, minus rows the short walk shows inline instead. */
  questions: DiscoveryQuestion[];
  distributedDisplays: boolean;
  showScreenLayout: boolean;
  displayFeeds: ReturnType<typeof derivedDiscoveryDisplayFeeds>;
  listedSourceCount: ReturnType<typeof listedDiscoverySourceCount>;
};

/**
 * Short-capture presentation over the shared resolved set. A question is removed
 * from the short walk only when it is already recorded or shown inline by
 * another control (room purpose, starting coverage, source inventory, display
 * feed count or the inferred video-network flag). It never changes the
 * applicable set or its options for Expert; both views read the resolver first.
 */
export function resolveShortCapture(
  questions: DiscoveryQuestion[],
  profile: DiscoveryRoomProfile,
  answers: DiscoveryAnswers,
  options: ShortCaptureResolutionOptions = {},
): ShortCaptureResolution {
  const questionsById = new Map(questions.map(question => [question.id, question]));
  const listedSourceCount = listedDiscoverySourceCount(answers);
  const displayFeeds = profile.displays.feeds;
  const distributedDisplays = profile.needs.distributedDisplays;
  const hasKnownSelection = (row: DiscoveryQuestion | undefined) => {
    if (!row) return false;
    return answerList(answers[row.id]).some(value =>
      row.options.some(option => option.value === value)
      && !value.startsWith("unknown-") && value !== "not-sure"
      && value !== "site-visit-needed" && value !== "site-visit-by-others");
  };
  const showScreenLayout = !distributedDisplays
    || Boolean(options.editScreenLayout)
    || ["primary-display", "repeater-displays"].some(id => hasKnownSelection(questionsById.get(id)) || Boolean(options.notes?.[id]?.trim()));
  const purposeRow = questionsById.get("opportunity");
  const roomPurposeAlreadyDefined = profile.namedRoom && hasKnownSelection(purposeRow);
  const videoNetworkInScope = answers["environment-inferred-opportunity"] !== "av-over-ip"
    || profile.needs.videoNetwork
    || ["corporate-av-vlan", "dedicated-av-lan"].includes(String(answers["network-path"]))
    || Boolean(answers["avoip-profile"]);

  const shortQuestions = resolveCapturePresentationQuestions(questions, answers, {
    showInferredScale: options.editScale,
  }).filter(row => {
    const id = row.id;
    if (id === "opportunity" && roomPurposeAlreadyDefined) return false;
    if (id === "sources" && listedSourceCount !== undefined) return false;
    if (!showScreenLayout && ["primary-display", "repeater-displays"].includes(id)) return false;
    if (id === "displays" && displayFeeds) return false;
    if (id === "avoip-profile" && !videoNetworkInScope) return false;
    return true;
  });
  return { questions: shortQuestions, distributedDisplays, showScreenLayout, displayFeeds, listedSourceCount };
}
