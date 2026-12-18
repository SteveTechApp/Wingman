import { DISPLAY_ROLES_QUESTION, discoveryDisplayRoleLines, readDiscoveryDisplayRoles } from "../../lib/discoveryDisplayRoles";
import { derivedDiscoveryDisplayFeeds, discoveryDisplayFeedLabel, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import { inferredDiscoveryCameraDestination } from "../../lib/discoveryCameraRouting";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import { listedDiscoverySourceCount } from "../../lib/discoverySourceCount";
import { resolveDiscoveryExactCounts } from "../../lib/discoveryExactCounts";
import { hasSeparateAndCombinedModes, isDivisibleRoom } from "../../lib/discoveryDivisibleRooms";
import { HDMI_WITH_USB_HOST, USB_C_MST, guestLaptopsUseRoomUsbFromValues, hasLaptopConnection, usbOwnershipKnownFromValues, withLaptopUsbHost } from "../../lib/discoveryLaptopConnections";
import { byodSourceDeviceTypes, incomingSourceDeviceTypes, readDiscoverySourceInputs, roomAvOutputTypes } from "../../lib/discoverySourceInputs";
import { deskBoxSiteCheck, deskBoxSummary } from "../../lib/discoveryDeskBox";
import { isNetworkDistributionExcluded } from "../../lib/discoveryNetworkScope";
import { roomTopologyHasDraft } from "../../lib/roomTopologyDraft";
import { routeCatalogByKey } from "../../app/routeCatalog";
import type { StoredDiscoveryBrief } from "../../features/projects";
import { buildDiscoveryRecommendationEvidence } from "../../lib/recommendationEvidence";
import { deriveDiscoveryAudioDesign } from "../../lib/discoveryAudioDesign";
import {
  generateProjectTopologyFromDiscovery,
  normaliseProjectTopology,
  type ProjectTopology,
} from "../../lib/projectTopology";
import {
  projectTopologyConnectionTypes,
  projectTopologyEvidenceLines,
  projectTopologyLongestRun,
  projectTopologyMissingInformation,
  projectTopologyNetworkSummary,
  projectTopologySummary,
} from "../../lib/projectTopologyReview";
import {
  buildDiscoveryConversation,
  getAvoipDirection,
  getAvoipNextQuestion,
  getAvoipSeriesHint,
  getOptionLabel,
  isUnknownDiscoveryValue,
  signalQualityTags,
  wmDiscoveryAnswerIncludes,
  wmDiscoveryAnswerToText,
  wmDiscoveryHasAnswer,
  wmDiscoveryIsExclusiveValue,
  wmDiscoveryNormaliseAnswerList,
} from "./discoveryAnswerUtils";
import { getFullDiscoveryOptions, getQuestionStrategy } from "./discoveryQuestions";
import { getDiscoveryEnvironment, getDiscoveryMarket } from "./discoveryMarketContext";
import type { DiscoveryMode } from "./discoveryProgressiveDisclosure";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion, DiscoverySummaryItem } from "./discoveryTypes";
import { roomEquipmentSchedule, supportingRoomScope } from "./operationalDiscovery";
import { roomDimensionsSummary } from "./RoomDimensionsFields";
import { hasExpertSurveySystemEvidence } from "./expertDiscoverySurvey";
import { decisionForCapturedRoom, type RoomDecision } from "../../lib/roomBrief";
import { TEMPLATE_MARKETS } from "../../lib/templateMarkets";

export type DiscoveryBriefBuilderInput = {
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  topology: ProjectTopology;
  discoveryQuestions: DiscoveryQuestion[];
  modeQuestions: DiscoveryQuestion[];
  basicQuestionIds: ReadonlySet<string>;
  progressiveMode: DiscoveryMode;
  expertSurvey?: boolean;
  selectedApplication: string;
  capturedSummary: DiscoverySummaryItem[];
  opportunityDescription: string;
  sourceTemplateId?: string;
  sourceTemplateName?: string;
  clientName: string;
  contactName: string;
  siteName: string;
  budgetLevel: string;
  timeline: string;
  completionPercent: number;
  reviewPosition?: number;
  confirmedSteps: Record<string, boolean>;
  confidenceByStep: Record<string, "high" | "matched" | "low">;
  confidenceScoresByStep: Record<string, number>;
  decisionIntegrity: { canProceedToRecommendation: boolean; issues: Array<{ followUpQuestion: string }> };
};

function roomDecisionFromDiscovery(
  answers: DiscoveryAnswers,
  marketId: string,
): RoomDecision | undefined {
  const marketLabel = getDiscoveryMarket(marketId)?.label ?? "";
  const market = TEMPLATE_MARKETS.find((item) => marketLabel.toLowerCase().includes(item.toLowerCase())) ?? "";
  const decision = decisionForCapturedRoom(answers as Record<string, unknown>, market);
  return decision ?? undefined;
}

/** Build the same shared room decision that the focused brief shows. */
export function deriveDiscoveryRoomDecision(
  answers: DiscoveryAnswers,
): RoomDecision | undefined {
  return roomDecisionFromDiscovery(answers, wmDiscoveryAnswerToText(answers.market));
}

export function compileDiscoveryBrief({
  answers, notes, topology, discoveryQuestions, modeQuestions,
  basicQuestionIds: BASIC_IDS, progressiveMode, expertSurvey, selectedApplication,
  capturedSummary, opportunityDescription, sourceTemplateId, sourceTemplateName,
  clientName, contactName, siteName, budgetLevel, timeline, completionPercent,
  reviewPosition, confirmedSteps, confidenceByStep, confidenceScoresByStep,
  decisionIntegrity,
}: DiscoveryBriefBuilderInput): StoredDiscoveryBrief {
    // Always search the FULL question list so Expert answers captured before
    // switching to Basic mode are not silently dropped from the brief.
    const answerLabel = (stepId: string): string => {
      const step = discoveryQuestions.find((candidate) => candidate.id === stepId);
      return step && wmDiscoveryHasAnswer(answers[stepId]) ? getOptionLabel(step, answers[stepId], selectedApplication) : "";
    };
    const answerLabels = (stepId: string): string[] => {
      const step = discoveryQuestions.find(
        (candidate) => candidate.id === stepId,
      );

      if (!step) {
        return [];
      }

      let selectedValues = wmDiscoveryNormaliseAnswerList(answers[stepId]);

      if (
        step.selectAllValue &&
        selectedValues.includes(step.selectAllValue)
      ) {
        selectedValues = step.options
          .map((option) => option.value)
          .filter((value) => value !== step.selectAllValue)
          .filter((value) => !wmDiscoveryIsExclusiveValue(step, value));
      }

      return selectedValues
        .map((value) => getOptionLabel(step, value, selectedApplication))
        .filter(Boolean);
    };

    const application = answerLabel("opportunity") || wmDiscoveryAnswerToText(answers.opportunity) || "Discovery";
    const avoipProfile = answerLabel("avoip-profile");
    const avoipProfileValue = wmDiscoveryAnswerToText(answers["avoip-profile"]);
    const avoipSeriesHint = getAvoipSeriesHint(avoipProfileValue);
    const customerNote = (id: string) => notes[id]?.split("\n").filter(line => !line.startsWith("Selected: ")).join("\n").trim();
    const allNotes = Object.values(notes).map((note) => note.trim()).filter(Boolean);
    const marketId = wmDiscoveryAnswerToText(answers.market);
    const roomDecision = roomDecisionFromDiscovery(answers, marketId);
    const environmentId = wmDiscoveryAnswerToText(answers.environment);
    const chosenDesignId = wmDiscoveryAnswerToText(answers["room-design"]);
    const referenceTemplate = getDiscoveryRoomGuide(marketId, environmentId, chosenDesignId || undefined)?.template;
    const marketLabel = getDiscoveryMarket(marketId)?.label ?? "";
    const environmentLabel = environmentId === "other"
      ? wmDiscoveryAnswerToText(answers["environment-detail"])
      : getDiscoveryEnvironment(marketId, environmentId)?.label ?? "";
    const roomUse = wmDiscoveryAnswerToText(answers["market-application"]).trim();
    const networkPath = answerLabel("network-path");
    const networkPathSelection = wmDiscoveryAnswerToText(answers["network-path"]);
    const noNetworkDistribution = isNetworkDistributionExcluded(networkPathSelection);
    const summaryText = [
      marketLabel && `Market: ${marketLabel}`,
      environmentLabel && `Environment: ${environmentLabel}`,
      roomUse && `Room use: ${roomUse}`,
      ...capturedSummary
      .map((item) => `${item.label}: ${item.answer}${item.note ? ` - ${item.note}` : ""}`)
    ].filter(Boolean).join("\n");
    const strategy = getQuestionStrategy("opportunity", wmDiscoveryAnswerToText(answers.opportunity));
    const inferredDirection = noNetworkDistribution
      ? "Local video routing and installed cable paths."
      : selectedApplication === "av-over-ip"
        ? getAvoipDirection(avoipProfileValue, strategy.likelyDirection)
        : strategy.likelyDirection;
    const nextBestQuestion = noNetworkDistribution
      ? "Which local cable routes connect the sources and displays?"
      : selectedApplication === "av-over-ip"
        ? getAvoipNextQuestion(avoipProfileValue, strategy.askNext)
        : strategy.askNext;
    const exactCount = (id: string, fallback: string): string => {
      const value = Number(answers[id]);
      return Number.isInteger(value) && value > 0 && value <= 256 ? String(value) : fallback;
    };
    const displayRoles = readDiscoveryDisplayRoles(answers);
    const displayRoleSummary = discoveryDisplayRoleLines(answers);
    const roleWalls = displayRoles.filter(role => role.wall);
    const displayFeeds = derivedDiscoveryDisplayFeeds(answers);
    const displayCount = displayFeeds ? discoveryDisplayFeedLabel(displayFeeds)
      : displayRoles.length ? "" : exactCount("display-count-exact", answerLabel("displays"));
    const primaryRole = displayRoles.find(role => role.value === "main-projector")
      ?? displayRoles.find(role => role.value === "feature-display");
    const primaryDisplayArrangement = displayRoles.length
      ? (primaryRole ?? (displayRoles.length === 1 ? roleWalls[0] : undefined))?.label ?? ""
      : answerLabel("primary-display");
    const repeaterDisplayCount = displayRoles.length ? "" : answerLabel("repeater-displays");
    const repeaterCountValue = wmDiscoveryNormaliseAnswerList(answers["repeater-displays"])[0] ?? "";
    const repeaterPurposeValues = displayRoles.length || repeaterCountValue === "no-repeater-displays" ? []
      : wmDiscoveryNormaliseAnswerList(answers["display-behaviour"])
        .filter(value => ["overflow-viewing", "room-wide-visibility"].includes(value));
    const repeaterDisplayPurpose = repeaterPurposeValues.map(value =>
      getFullDiscoveryOptions("display-behaviour").find(option => option.value === value)?.label ?? value,
    );
    const scaleLabel = answerLabel("scale");
    const primaryWall = /^(lcd|led)-video-wall$/.test(wmDiscoveryAnswerToText(answers["primary-display"]));
    const displayBehaviour = answerLabels("display-behaviour").join(", ") || (displayRoles.length ? "" : answerLabel("displays"));
    const signalStandard = answerLabel("signal-standard");
    const listedSourceCount = listedDiscoverySourceCount(answers);
    const sourceCount = listedSourceCount === undefined ? (answers["source-count-exact"] === "0" ? "0" : exactCount("source-count-exact", answerLabel("sources"))) : String(listedSourceCount);
    const ucPurpose = answerLabel("uc-purpose");
    const conferencingPlatform = answerLabels("uc-platform");
    const cameraNeeds = answerLabels("uc-camera");
    const inferredCameraDestination = inferredDiscoveryCameraDestination(answers);
    const cameraRouting = inferredCameraDestination
      ? getFullDiscoveryOptions("uc-camera-routing").filter(option => option.value === inferredCameraDestination).map(option => option.label)
      : answerLabels("uc-camera-routing");
    const audioByOthers = wmDiscoveryAnswerIncludes(answers.audio, "audio-by-others");
    const microphoneNeeds = audioByOthers ? [] : answerLabels("uc-microphones");
    const microphoneConnections = audioByOthers ? [] : answerLabels("uc-microphone-connection");
    const usb = answerLabel("usb");
    const audio = answerLabel("audio");
    const laptopConnections = answers["byod-connection-points"];
    const laptopUsbHost = hasLaptopConnection(laptopConnections, HDMI_WITH_USB_HOST);
    const sourceConnections = [
      ...answerLabels("source-connection"),
      ...(laptopUsbHost ? ["HDMI and separate USB host for room devices"] : []),
      ...(hasLaptopConnection(laptopConnections, USB_C_MST) ? ["USB-C MST for separate extended desktops"] : []),
    ];
    const sourceDeviceWorkflows = answerLabels("source-device-workflows");
    const wirelessPresentationOperation = answerLabels("wireless-presentation-operation");
    const multiviewDestinations = answerLabels("multiview-destination");
    const multiviewOperation = answerLabels("multiview-operation");
    const microphoneCount = audioByOthers ? "" : exactCount("microphone-feed-count-exact", answerLabel("uc-microphone-count"));
    const exactCountsResult = resolveDiscoveryExactCounts({
      answers: answers as Record<string, unknown>,
      roomModel: {
        sourceCount,
        displayCount,
        microphoneCount,
        roomOccupancy: wmDiscoveryAnswerToText(answers["room-occupancy"]),
      },
    });
    const audioProcessing = audioByOthers ? [] : answerLabels("uc-audio-processing");
    const usbValues = withLaptopUsbHost(wmDiscoveryNormaliseAnswerList(answers.usb), laptopConnections);
    const usbQuestion = discoveryQuestions.find((question) => question.id === "usb");
    const usbNeeds = laptopUsbHost ? usbValues.map((value) => value === "byod-byom"
      ? "Laptop USB host for room devices"
      : usbQuestion ? getOptionLabel(usbQuestion, value, selectedApplication) : "").filter(Boolean) : answerLabels("usb");
    const usbOwnership = [
      usbValues.includes("byod-byom") ? "User laptop / BYOD / BYOM host" : "",
      usbValues.includes("room-pc-uc") ? "Room PC / UC appliance host" : "",
      usbValues.includes("switchable-host-usb") ? "Switchable room and user-laptop host" : "",
    ].filter(Boolean).join(", ");
    const usbOwnershipKnown = usbOwnershipKnownFromValues(usbValues);
    const usbGuestHostShared = guestLaptopsUseRoomUsbFromValues(usbValues);
    const usbTransport = [
      usbValues.includes("room-host-usb2") ? "Standard USB 2.0 path" : "",
      usbValues.includes("usb3-high-bandwidth-path") ? "High-bandwidth USB 3.x path" : "",
    ].filter(Boolean).join(", ");
    const usbTopologyRisk = [
      usbValues.includes("switchable-host-usb") ? "USB host switching required" : "",
      usbValues.includes("usb3-high-bandwidth-path") ? "High-bandwidth USB 3.x transport required" : "",
      usbValues.includes("unknown-usb") ? "USB workflow requires qualification" : "",
    ].filter(Boolean).join(", ");
    const audioNeeds = answerLabels("audio");
    const controlNeeds = answerLabels("control");
    // WINGMAN_DISCOVERY_SOURCE_UC_EVIDENCE_DERIVED
    const wingmanUnifiedCommsValues = wmDiscoveryNormaliseAnswerList(
      answers["uc-purpose"],
    );
    const wingmanUnifiedCommsWorkflows = answerLabels(
      "uc-purpose",
    );
    const wingmanNoUnifiedComms = wingmanUnifiedCommsValues.includes(
      "no-uc",
    );
    const wingmanUnifiedCommsUnknown = wingmanUnifiedCommsValues.includes(
      "unknown-uc",
    );
    const wingmanLegacyCombinedWorkflow = wingmanUnifiedCommsValues.includes(
      "conferencing-recording",
    );
    const wingmanConferencingRequired =
      !wingmanNoUnifiedComms &&
      !wingmanUnifiedCommsUnknown &&
      (
        wingmanUnifiedCommsValues.includes("video-conferencing") ||
        wingmanLegacyCombinedWorkflow
      );
    const wingmanRecordingRequired =
      !wingmanNoUnifiedComms &&
      !wingmanUnifiedCommsUnknown &&
      (
        wingmanUnifiedCommsValues.includes("recording-streaming") ||
        wingmanUnifiedCommsValues.includes("live-stream-out") ||
        wingmanLegacyCombinedWorkflow
      );
    const wingmanCameraDistributionRequired =
      !wingmanNoUnifiedComms &&
      !wingmanUnifiedCommsUnknown &&
      wingmanUnifiedCommsValues.includes("camera-distribution-only");
    const wingmanMicrophonesOnly =
      !wingmanNoUnifiedComms &&
      !wingmanUnifiedCommsUnknown &&
      wingmanUnifiedCommsValues.includes("microphones-only");
    const wingmanUnifiedCommsSummary = wingmanNoUnifiedComms
      ? "No camera or microphone requirements"
      : wingmanUnifiedCommsUnknown
        ? "Not yet confirmed"
        : wingmanConferencingRequired && wingmanRecordingRequired
          ? "Video conferencing and recording / live streaming"
          : wingmanUnifiedCommsWorkflows.join(", ") || "Not yet confirmed";

    const capturedApplication = answers.opportunity && answers.opportunity !== answers["environment-inferred-opportunity"];
    const activeTopology = roomTopologyHasDraft(topology) || (expertSurvey && !hasExpertSurveySystemEvidence(answers) && !capturedApplication)
      ? normaliseProjectTopology(topology)
      : generateProjectTopologyFromDiscovery({ answers, notes, application: selectedApplication, existing: topology });
    const sourceLocationNames = Array.from(new Set(activeTopology.devices
      .filter((device) => ["source", "network-video-source", "camera"].includes(device.category))
      .map((device) => activeTopology.locations.find((location) => location.id === device.locationId)?.name)
      .filter((name): name is string => Boolean(name))));
    const topologySummary = projectTopologySummary(activeTopology);
    const longestRunMetres = projectTopologyLongestRun(activeTopology);
    const connectionTypes = projectTopologyConnectionTypes(activeTopology);
    const networkSummary = projectTopologyNetworkSummary(activeTopology);
    const distanceInfrastructureNotes = topologySummary;
    const qualityTags = signalQualityTags(signalStandard);
    const audioDesign = deriveDiscoveryAudioDesign(answers, notes);
    const processingNeeds = [
      roleWalls.length || primaryWall || wmDiscoveryAnswerIncludes(answers["display-behaviour"], "video-wall-or-processor-feed") || wmDiscoveryAnswerIncludes(answers.displays, "video-wall-output") ? "Video wall processing" : "",
      wmDiscoveryAnswerIncludes(answers["display-behaviour"], "multiview-on-one-output") ? "Multiview" : "",
      avoipProfileValue === "multiview-avoip" ? "Multiview" : "",
      ...multiviewDestinations.map((item) => `Multiview destination: ${item}`),
      ...multiviewOperation.map((item) => `Multiview operation: ${item}`),
      ...audioProcessing.map((item) => `Audio processing: ${item}`),
      ...(audioDesign ? [audioDesign.direction, audioDesign.zoning, audioDesign.route, audioDesign.signalPath].filter((line): line is string => Boolean(line)) : []),
    ].filter(Boolean);
    const missingInformationQuestions = expertSurvey ? modeQuestions : progressiveMode === "expert"
      ? discoveryQuestions
      : discoveryQuestions.filter((step) =>
          BASIC_IDS.has(step.id) || wmDiscoveryHasAnswer(answers[step.id]),
        );
    const missingInformation = missingInformationQuestions.flatMap((step) => {
      // Count conflicts are appended below so the rep is asked to confirm them.
      if (step.id === "sources" && listedSourceCount !== undefined) return [];
      if (step.id === "displays" && (displayFeeds || displayRoles.length)) return [];
      const answer = answers[step.id] ?? "";
      const answerText = answerLabel(step.id);
      const note = notes[step.id]?.trim() ?? "";

      if (!answer && !note && step.required) {
        return [`Confirm ${step.question.replace(/\?$/, "").toLowerCase()}.`];
      }

      if (isUnknownDiscoveryValue(wmDiscoveryAnswerToText(answer)) || isUnknownDiscoveryValue(answerText) || isUnknownDiscoveryValue(note)) {
        return [`Confirm ${step.question.replace(/\?$/, "").toLowerCase()}.`];
      }

      return [];
    });

    if (displayFeeds && displayFeeds.min !== displayFeeds.max) {
      missingInformation.push("Confirm the exact number of repeater screens before finalising equipment quantities.");
    }
    missingInformation.push(...exactCountsResult.conflicts);

    for (const role of displayRoles) {
      if (role.feeds === undefined && role.quantityLabel) missingInformation.push(`Confirm the ${role.quantityLabel.toLowerCase()}.`);
    }
    if (displayRoles.length && minimumDiscoveryDisplayFeeds(answers) > 256) {
      missingInformation.push("Confirm a combined display feed count of 256 or fewer.");
    }

    projectTopologyMissingInformation(activeTopology).forEach((item) => {
      if (!missingInformation.includes(item)) missingInformation.push(item);
    });
    missingInformation.push(...(audioDesign?.validation ?? []));
    const physicalInputs = readDiscoverySourceInputs(answers["physical-source-inputs"]);
    const sourceDeviceLabels = new Map(getFullDiscoveryOptions("source-device-workflows").map(option => [option.value, option.label]));
    const listedSourceTypes = wmDiscoveryNormaliseAnswerList(answers["source-device-workflows"]);
    const sourceRowInputs = physicalInputs.filter(row => row.type && !roomAvOutputTypes.has(row.type));
    const fixedRows = sourceRowInputs.filter(row => !byodSourceDeviceTypes.has(row.type) && !incomingSourceDeviceTypes.has(row.type));
    const byodRows = sourceRowInputs.filter(row => byodSourceDeviceTypes.has(row.type));
    const fixedRowTypes = new Set(fixedRows.map(row => row.type));
    const byodRowTypes = new Set(byodRows.map(row => row.type));
    const fixedRoomDevices = Array.from(new Set([
      ...fixedRows.map(row => row.name.trim() || sourceDeviceLabels.get(row.type) || row.type),
      ...listedSourceTypes.filter(value => !roomAvOutputTypes.has(value) && !incomingSourceDeviceTypes.has(value) && !byodSourceDeviceTypes.has(value) && !fixedRowTypes.has(value)).map(value => sourceDeviceLabels.get(value) ?? value),
    ]));
    const visitorByodDevices = Array.from(new Set([
      ...byodRows.map(row => row.name.trim() || sourceDeviceLabels.get(row.type) || row.type),
      ...listedSourceTypes.filter(value => byodSourceDeviceTypes.has(value) && !byodRowTypes.has(value)).map(value => sourceDeviceLabels.get(value) ?? value),
    ]));
    const divisibleDiscovery = isDivisibleRoom({
      environment: answers.environment,
      roomText: `${roomDecision?.roomType ?? ""} ${roomDecision?.summary ?? ""} ${wmDiscoveryAnswerToText(answers["physical-room-type"])}`,
      operatingModes: activeTopology.operatingModes,
    });
    if (divisibleDiscovery && !hasSeparateAndCombinedModes(activeTopology.operatingModes)) {
      missingInformation.push("Record every operating mode for this divisible room: each separate partition with the partition closed and each combined room with the partition open.");
    }
    if (physicalInputs.some(row => !row.type || !row.name.trim() || row.position === "unknown" || (!row.deskBox && row.connector === "unknown"))) {
      missingInformation.push("Confirm the source type, name, position and connector for each incomplete physical input.");
    }
    const deskBoxRequirements = physicalInputs.flatMap(row => {
      if (!row.deskBox) return [];
      missingInformation.push(deskBoxSiteCheck(row.name.trim(), row.deskBox));
      return [`${row.name.trim() || "Meeting table"} — ${deskBoxSummary(row.deskBox)}`];
    });
    if (wmDiscoveryAnswerIncludes(answers.usb, "remote-kvm") &&
      (!wmDiscoveryAnswerToText(answers["kvm-operator-position"]).trim() || !wmDiscoveryAnswerToText(answers["kvm-computer"]).trim())) {
      missingInformation.push("Confirm the keyboard and mouse position and the computer it controls.");
    }
    if (answerLabels("remote-management").length && !wmDiscoveryAnswerIncludes(answers["remote-management"], "no-remote-management")) {
      missingInformation.push("Confirm support ownership, managed devices, IT-approved access and remote actions with the customer’s IT or AV team.");
    }
    if (wmDiscoveryAnswerIncludes(answers["byod-connection-points"], "byod-usbc-power")) {
      missingInformation.push("Confirm guest laptop USB-C compatibility, required charging wattage and delivered power along the installed path.");
    }
    if (["third-party-control", "custom-touch-panel"].some(value => wmDiscoveryAnswerIncludes(answers.control, value))) {
      missingInformation.push("Verify the named control platform, device interfaces and programming and commissioning ownership.");
    }
    if ((listedSourceCount === undefined && /two-four|five-eight|nine-plus/.test(wmDiscoveryAnswerToText(answers.sources)) && !answers["source-count-exact"]) ||
        (!displayRoles.length && !displayFeeds && /three-eight|nine-plus/.test(wmDiscoveryAnswerToText(answers.displays)) && !answers["display-count-exact"])) {
      missingInformation.push("Confirm exact source and output quantities for switch and endpoint sizing.");
    }

    if (selectedApplication === "av-over-ip" && !networkPath && !activeTopology.connections.some((connection) => ["ip-av-vlan", "shared-ip-network", "point-to-point-network"].includes(connection.transport))) {
      missingInformation.push("Confirm whether NetworkHD uses the customer network or a dedicated AV network design.");
    }

    if (!noNetworkDistribution && selectedApplication === "av-over-ip" && (!avoipProfileValue || avoipProfileValue === "unknown-avoip-profile")) {
      missingInformation.push("Confirm whether the AVoIP path is lower-bandwidth 1Gb, premium 1Gb, or zero-latency 10Gb.");
    }

    if (avoipProfileValue === "multiview-avoip") {
      missingInformation.push("Confirm how many sources must appear on one output and which NetworkHD family should carry the multiview requirement.");
    }

    const siteConditionLabels: Record<string, string> = {
      "site-owner-contacts": "Site, facilities and AV/IT contacts",
      "site-room-use-layout": "Room use, shape and seating layout",
      "site-overall-construction": "Overall building construction",
      "site-room-structure": "Room structure and fixing support",
      "site-floor-type": "Floor type",
      "site-ceiling-type": "Ceiling type",
      "site-wall-construction": "Wall construction and fixing surfaces",
      "site-ceiling-construction": "Ceiling construction and overhead access",
      "site-containment-type": "Containment types",
      "site-cable-route": "Cable routes and route constraints",
      "site-power-rack": "Power and equipment space",
      "site-electrical-capacity": "Electrical capacity and interference",
      "site-existing-av-audio": "Existing AV and sound system",
      "site-lighting-daylight": "Daylight and existing lighting",
      "site-acoustic-noise": "Room acoustics and noise",
      "site-view-obstructions": "Sightline obstructions",
      "site-installation-logistics": "Delivery and installation access",
      "site-access-constraints": "Other site and installation restrictions",
    };
    const siteConditions = Object.fromEntries(Object.keys(siteConditionLabels)
      .filter(id => wmDiscoveryAnswerToText(answers[id]).trim())
      .map(id => [id, wmDiscoveryAnswerToText(answers[id]).trim()]));
    for (const [id, label] of Object.entries(siteConditionLabels)) {
      if (!siteConditions[id] || /to confirm during the site survey/i.test(siteConditions[id])) {
        missingInformation.push(`Confirm ${label.toLowerCase()} during the site survey.`);
      }
    }

    const brief: StoredDiscoveryBrief = {
      savedAt: new Date().toISOString(),
      topology: activeTopology,
      roomModel: {
        decidedRoomType: roomDecision?.roomType,
        roomDecisionSummary: roomDecision?.summary,
        roomOccupancy: wmDiscoveryAnswerToText(answers["room-occupancy"]),
        exactCounts: exactCountsResult.counts,
        countConflicts: exactCountsResult.conflicts,
        roomDimensions: roomDimensionsSummary(answers),
        marketApplication: roomUse,
        physicalRoomType: wmDiscoveryAnswerToText(answers["physical-room-type"]),
        spaceCount: wmDiscoveryAnswerToText(answers["physical-space-count"]),
        spaceFeatures: wmDiscoveryAnswerToText(answers["physical-space-features"]),
        spaceNotes: wmDiscoveryAnswerToText(answers["physical-space-notes"]),
        siteConditions,
        equipmentSchedule: roomEquipmentSchedule(activeTopology),
        completionScope: supportingRoomScope(answers, activeTopology),
        commissioningRequirements: wmDiscoveryNormaliseAnswerList(answers.commissioning).includes("commissioning-unknown")
          ? [] : answerLabels("commissioning"),
        commissioningDetails: customerNote("commissioning"),
        market: marketLabel,
        environment: environmentLabel,
        ...(referenceTemplate?.concept && { referenceLayout: {
          templateId: referenceTemplate.id,
          templateName: referenceTemplate.name,
          sources: referenceTemplate.concept.sources,
          destinations: referenceTemplate.concept.outputs,
        } }),
        networkPath,
        networkPathSelection: networkPathSelection || undefined,
        roomType: application,
        application,
        applicationType: application,
        outcome: opportunityDescription || application,
        customerWording: notes.opportunity?.trim() || roomUse,
        scale: scaleLabel || undefined,
        roomSize: scaleLabel || undefined,
        devices: [sourceCount, ...sourceConnections, ...sourceDeviceWorkflows].filter(Boolean),
        sourceTypes: [...sourceConnections, ...sourceDeviceWorkflows],
        sourceConnections,
        laptopConnectionMethods: wmDiscoveryNormaliseAnswerList(laptopConnections),
        sourceDeviceWorkflows,
        fixedRoomDevices,
        visitorByodDevices,
        sourceLocations: sourceLocationNames,
        deskBoxRequirements,
        sourceControlNeeds: answerLabels("control"),
        wirelessPresentationOperation,
        wirelessPresentationFeatures: wmDiscoveryNormaliseAnswerList(answers["wireless-presentation-operation"]),
        sourceCount,
        displayCount,
        displays: displayCount,
        primaryDisplayArrangement,
        displayRoleSummary,
        displayRoleDetails: customerNote(DISPLAY_ROLES_QUESTION),
        ...(roleWalls.length === 1 ? { wallType: roleWalls[0].wall } : {}),
        repeaterDisplayCount,
        repeaterDisplayPurpose,
        displayArrangement: displayBehaviour,
        displayBehaviour,
        displayBehaviourSelection: answers["display-behaviour"],
        signalStandard,
        signalStandardSummary: signalStandard,
        downstreamQualityTags: qualityTags,
        resolutionRequirement: signalStandard,
        topology: activeTopology,
        locations: activeTopology.locations,
        projectDevices: activeTopology.devices,
        projectConnections: activeTopology.connections,
        connectionSummary: topologySummary,
        cableSchedule: projectTopologyEvidenceLines(activeTopology),
        connectionTypes,
        ucPurpose,
        unifiedCommunicationsRequirement: ucPurpose,
        conferencingPlatform,
        cameraNeeds,
        cameraRouting,
        cameraBridgePath: wmDiscoveryAnswerToText(answers["uc-multi-camera-path"]),
        cameraBridgeViews: wmDiscoveryNormaliseAnswerList(answers["uc-camera-bridge-views"]),
        microphoneNeeds,
        microphoneCount,
        microphoneConnections,
        audioProcessing,
        usbOwnership: usbOwnership || usb,
        usbOwnershipKnown,
        usbGuestHostShared,
        usbTransport: usbTransport || (laptopUsbHost ? "" : usb),
        usbTopologyRisk,
        usbNeeds,
        usbDeviceBehaviour: ["usb-kvm-operation", "usb-touch-operation", "usb-peripheral-operation"]
          .flatMap(id => [...answerLabels(id), customerNote(id)].filter(Boolean))
          .concat(wmDiscoveryAnswerIncludes(answers.usb, "remote-kvm") ? [
            answers["kvm-operator-position"] ? `Keyboard and mouse at ${answers["kvm-operator-position"]}` : "",
            ...[answers["kvm-computer"], ...wmDiscoveryAnswerToText(answers["kvm-other-computers"]).split("\n")]
              .map(value => String(value ?? "").trim()).filter(Boolean).map(name => `Controls ${name}`),
          ].filter(Boolean) : []),
        audioPath: audio,
        audioNeeds,
        audioDesign,
        audioDesignDirection: audioDesign?.direction,
        audioRoute: audioDesign?.route,
        audioSignalPath: audioDesign?.signalPath,
        audioZoning: audioDesign?.zoning,
        audioScope: audioDesign?.requiredScope.map((scope) => `${scope.description} by others: ${scope.notes}`),
        audioZones: audioByOthers ? "" : answerLabel("audio-zones"),
        audioProgramme: audioByOthers ? [] : answerLabels("audio-programme"),
        roomAcoustics: audioByOthers ? [] : answerLabels("room-acoustics"),
        controlNeeds,
        cameraTypes: wmDiscoveryNormaliseAnswerList(answers["uc-camera"]),
        cameraCount: exactCount("camera-count-exact", answerLabel("uc-camera-count")),
        controlOperations: answerLabels("control-operation"),
        controlIntegration: customerNote("control-operation"),
        remoteManagement: answerLabels("remote-management"),
        remoteManagementDetails: customerNote("remote-management"),
        outboundStreamFeed: answerLabel("stream-feed"),
        outboundStreamAudience: answerLabel("stream-audience"),
        outboundStreamDetails: [customerNote("stream-feed"), customerNote("stream-audience")].filter(Boolean).join(" · "),
        cableRun: longestRunMetres !== undefined ? `${longestRunMetres} m` : "Unknown",
        longestRun: longestRunMetres !== undefined ? `${longestRunMetres} m` : "Unknown",
        distanceInfrastructureNotes,
        network: networkSummary,
        networkAvailability: noNetworkDistribution || ["corporate-av-vlan", "dedicated-av-lan"].includes(networkPathSelection) ? networkPath : networkSummary,
        processingNeeds,
        processingRequirement: processingNeeds[0] ?? "",
        videoWallRequirement: roleWalls.length ? roleWalls.map(role => role.label).join(", ") : primaryWall ? primaryDisplayArrangement :
          wmDiscoveryAnswerIncludes(answers["display-behaviour"], "video-wall-or-processor-feed") || wmDiscoveryAnswerIncludes(answers.displays, "video-wall-output")
            ? displayBehaviour
            : "Not indicated",
        avoipProfile,
        avoipSeriesHint,
        multiviewRequirement:
          avoipProfileValue === "multiview-avoip" || wmDiscoveryAnswerIncludes(answers["display-behaviour"], "multiview-on-one-output")
            ? "Multiview required"
            : "Not indicated",
        multiviewDestinations,
        multiviewOperation,
        designDirection: inferredDirection,
        inferredArchitectureDirection: inferredDirection,
        recommendedProductPath: !noNetworkDistribution && selectedApplication === "av-over-ip" ? "AVoIP / matrix routing" : inferredDirection,
        nextBestQuestion: exactCountsResult.conflicts[0] ?? nextBestQuestion,
        notes: allNotes.join(" | "),
        summary: summaryText,
        sourceTemplateId: sourceTemplateId || "",
        sourceTemplateName: sourceTemplateName || "",
        clientName: clientName.trim(),
        contactName: contactName.trim(),
        siteName: siteName.trim(),
        budgetLevel,
        timeline,
      },
      inference: {
        summary: summaryText,
        architecture: inferredDirection,
        roomDecision: roomDecision?.roomType,
        nextBestQuestion,
      },
      capturedPercent: completionPercent,
      returnRoute: routeCatalogByKey.discovery.path,
      missingInformation: Array.from(new Set([
        ...missingInformation,
        ...decisionIntegrity.issues.map((issue) => issue.followUpQuestion),
      ])),
      nextBestQuestion: decisionIntegrity.issues[0]?.followUpQuestion ?? exactCountsResult.conflicts[0] ?? nextBestQuestion,
      reviewPosition,
      roomDecision,
    };
    // WINGMAN_DISCOVERY_SOURCE_UC_EVIDENCE_ROOM_MODEL
    brief.roomModel = {
      ...(brief.roomModel ?? {}),
      sourceProfile: answerLabel("source-connection"),
      sourceProfileValue: wmDiscoveryAnswerToText(
        answers["source-connection"],
      ),
      sourceLocations: sourceLocationNames,
      sourceControlNeeds: answerLabels("control"),
      unifiedCommsWorkflows: wingmanUnifiedCommsWorkflows,
      cameraMicrophoneWorkflows: wingmanUnifiedCommsWorkflows,
      unifiedCommsSummary: wingmanUnifiedCommsSummary,
      conferencingRequired: wingmanConferencingRequired,
      recordingStreamingRequired: wingmanRecordingRequired,
      cameraDistributionRequired: wingmanCameraDistributionRequired,
      microphonesWithoutCameras: wingmanMicrophonesOnly,
    };

    const recommendationEvidence = buildDiscoveryRecommendationEvidence(brief);

    return {
      ...brief,
      missingInformation: recommendationEvidence.missingInformation,
      nextBestQuestion: decisionIntegrity.issues[0]?.followUpQuestion ?? exactCountsResult.conflicts[0] ?? recommendationEvidence.nextBestQuestion ?? strategy.askNext,
      quoteSafetyStatus: decisionIntegrity.canProceedToRecommendation && exactCountsResult.conflicts.length === 0 ? recommendationEvidence.quoteSafetyStatus : "do-not-quote-yet",
      recommendationEvidence,
      discoveryConversation: buildDiscoveryConversation(discoveryQuestions.filter(step => modeQuestions.some(question => question.id === step.id) || wmDiscoveryHasAnswer(answers[step.id]) || Boolean(notes[step.id]?.trim())), answers, notes, selectedApplication, confirmedSteps, confidenceByStep, confidenceScoresByStep),
      discoveryAnswers: { ...answers },
      discoveryNotes: { ...notes },
    };

}
