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
  basicQuestionIds: BASIC_IDS, progressiveMode, selectedApplication,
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
    const allNotes = Object.values(notes).map((note) => note.trim()).filter(Boolean);
    const marketId = wmDiscoveryAnswerToText(answers.market);
    const roomDecision = roomDecisionFromDiscovery(answers, marketId);
    const environmentId = wmDiscoveryAnswerToText(answers.environment);
    const marketLabel = getDiscoveryMarket(marketId)?.label ?? "";
    const environmentLabel = environmentId === "other"
      ? wmDiscoveryAnswerToText(answers["environment-detail"])
      : getDiscoveryEnvironment(marketId, environmentId)?.label ?? "";
    const networkPath = answerLabel("network-path");
    const summaryText = [
      marketLabel && `Market: ${marketLabel}`,
      environmentLabel && `Environment: ${environmentLabel}`,
      ...capturedSummary
      .map((item) => `${item.label}: ${item.answer}${item.note ? ` - ${item.note}` : ""}`)
    ].filter(Boolean).join("\n");
    const strategy = getQuestionStrategy("opportunity", wmDiscoveryAnswerToText(answers.opportunity));
    const inferredDirection = selectedApplication === "av-over-ip"
      ? getAvoipDirection(avoipProfileValue, strategy.likelyDirection)
      : strategy.likelyDirection;
    const nextBestQuestion = selectedApplication === "av-over-ip"
      ? getAvoipNextQuestion(avoipProfileValue, strategy.askNext)
      : strategy.askNext;
    const displayCountLabel = answerLabel("displays");
    const exactDisplayCount = Number(wmDiscoveryAnswerToText(answers["display-count-exact"]));
    const displayCount = Number.isInteger(exactDisplayCount) && exactDisplayCount > 0 && exactDisplayCount <= 256
      ? String(exactDisplayCount) : displayCountLabel;
    const primaryDisplayArrangement = answerLabel("primary-display");
    const repeaterDisplayCount = answerLabel("repeater-displays");
    const repeaterCountValue = wmDiscoveryNormaliseAnswerList(answers["repeater-displays"])[0] ?? "";
    const repeaterPurposeValues = repeaterCountValue === "no-repeater-displays" ? []
      : wmDiscoveryNormaliseAnswerList(answers["display-behaviour"])
        .filter(value => ["overflow-viewing", "room-wide-visibility"].includes(value));
    const repeaterDisplayPurpose = repeaterPurposeValues.map(value =>
      getFullDiscoveryOptions("display-behaviour").find(option => option.value === value)?.label ?? value,
    );
    const scaleLabel = answerLabel("scale");
    const displayBehaviour = answerLabels("display-behaviour").join(", ") || answerLabel("displays");
    const signalStandard = answerLabel("signal-standard");
    const sourceCount = answerLabel("sources");
    const ucPurpose = answerLabel("uc-purpose");
    const conferencingPlatform = answerLabels("uc-platform");
    const cameraNeeds = answerLabels("uc-camera");
    const cameraRouting = answerLabels("uc-camera-routing");
    const audioByOthers = wmDiscoveryAnswerIncludes(answers.audio, "audio-by-others");
    const microphoneNeeds = audioByOthers ? [] : answerLabels("uc-microphones");
    const microphoneConnections = audioByOthers ? [] : answerLabels("uc-microphone-connection");
    const usb = answerLabel("usb");
    const audio = answerLabel("audio");
    const sourceConnections = answerLabels("source-connection");
    const sourceDeviceWorkflows = answerLabels("source-device-workflows");
    const wirelessPresentationOperation = answerLabels("wireless-presentation-operation");
    const multiviewDestinations = answerLabels("multiview-destination");
    const multiviewOperation = answerLabels("multiview-operation");
    const microphoneCount = audioByOthers ? "" : answerLabel("uc-microphone-count");
    const audioProcessing = audioByOthers ? [] : answerLabels("uc-audio-processing");
    const usbValues = wmDiscoveryNormaliseAnswerList(answers.usb);
    const usbNeeds = answerLabels("usb");
    const usbOwnership = [
      usbValues.includes("byod-byom") ? "User laptop / BYOD / BYOM host" : "",
      usbValues.includes("room-pc-uc") ? "Room PC / UC appliance host" : "",
      usbValues.includes("switchable-host-usb") ? "Switchable room and user-laptop host" : "",
    ].filter(Boolean).join(", ");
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

    const activeTopology = roomTopologyHasDraft(topology)
      ? normaliseProjectTopology(topology)
      : generateProjectTopologyFromDiscovery({ answers, notes, application: selectedApplication });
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
      wmDiscoveryAnswerIncludes(answers["display-behaviour"], "video-wall-or-processor-feed") || wmDiscoveryAnswerIncludes(answers.displays, "video-wall-output") ? "Video wall processing" : "",
      wmDiscoveryAnswerIncludes(answers["display-behaviour"], "multiview-on-one-output") ? "Multiview" : "",
      avoipProfileValue === "multiview-avoip" ? "Multiview" : "",
      ...multiviewDestinations.map((item) => `Multiview destination: ${item}`),
      ...multiviewOperation.map((item) => `Multiview operation: ${item}`),
      ...audioProcessing.map((item) => `Audio processing: ${item}`),
      ...(audioDesign ? [audioDesign.direction, audioDesign.zoning, audioDesign.route, audioDesign.signalPath].filter((line): line is string => Boolean(line)) : []),
    ].filter(Boolean);
    const missingInformationQuestions = progressiveMode === "expert"
      ? discoveryQuestions
      : discoveryQuestions.filter((step) =>
          BASIC_IDS.has(step.id) || wmDiscoveryHasAnswer(answers[step.id]),
        );
    const missingInformation = missingInformationQuestions.flatMap((step) => {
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

    projectTopologyMissingInformation(activeTopology).forEach((item) => {
      if (!missingInformation.includes(item)) missingInformation.push(item);
    });
    missingInformation.push(...(audioDesign?.validation ?? []));

    if (selectedApplication === "av-over-ip" && !networkPath && !activeTopology.connections.some((connection) => ["ip-av-vlan", "shared-ip-network", "point-to-point-network"].includes(connection.transport))) {
      missingInformation.push("Confirm whether NetworkHD uses the customer network or a dedicated AV network design.");
    }

    if (selectedApplication === "av-over-ip" && (!avoipProfileValue || avoipProfileValue === "unknown-avoip-profile")) {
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
        roomDimensions: roomDimensionsSummary(answers),
        siteConditions,
        equipmentSchedule: roomEquipmentSchedule(activeTopology),
        completionScope: supportingRoomScope(answers, activeTopology),
        market: marketLabel,
        environment: environmentLabel,
        networkPath,
        roomType: application,
        application,
        applicationType: application,
        outcome: opportunityDescription || application,
        customerWording: notes.opportunity?.trim() || "",
        scale: scaleLabel || undefined,
        roomSize: scaleLabel || undefined,
        devices: [sourceCount, ...sourceConnections, ...sourceDeviceWorkflows].filter(Boolean),
        sourceTypes: [...sourceConnections, ...sourceDeviceWorkflows],
        sourceConnections,
        sourceDeviceWorkflows,
        sourceLocations: sourceLocationNames,
        sourceControlNeeds: answerLabels("control"),
        wirelessPresentationOperation,
        sourceCount,
        displayCount,
        displays: displayCount,
        primaryDisplayArrangement,
        repeaterDisplayCount,
        repeaterDisplayPurpose,
        displayArrangement: displayBehaviour,
        displayBehaviour,
        signalStandard,
        signalStandardSummary: signalStandard,
        downstreamQualityTags: qualityTags,
        resolutionRequirement: signalStandard,
        topology: activeTopology,
        locations: activeTopology.locations,
        projectDevices: activeTopology.devices,
        projectConnections: activeTopology.connections,
        connectionSummary: topologySummary,
        connectionTypes,
        ucPurpose,
        unifiedCommunicationsRequirement: ucPurpose,
        conferencingPlatform,
        cameraNeeds,
        cameraRouting,
        microphoneNeeds,
        microphoneCount,
        microphoneConnections,
        audioProcessing,
        usbOwnership: usbOwnership || usb,
        usbTransport: usbTransport || usb,
        usbTopologyRisk,
        usbNeeds,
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
        cableRun: longestRunMetres !== undefined ? `${longestRunMetres} m` : "Unknown",
        longestRun: longestRunMetres !== undefined ? `${longestRunMetres} m` : "Unknown",
        distanceInfrastructureNotes,
        network: networkSummary,
        networkAvailability: ["corporate-av-vlan", "dedicated-av-lan"].includes(wmDiscoveryAnswerToText(answers["network-path"])) ? networkPath : networkSummary,
        processingNeeds,
        processingRequirement: processingNeeds[0] ?? "",
        videoWallRequirement:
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
        recommendedProductPath: selectedApplication === "av-over-ip" ? "AVoIP / matrix routing" : strategy.likelyDirection,
        nextBestQuestion,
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
      nextBestQuestion: decisionIntegrity.issues[0]?.followUpQuestion ?? nextBestQuestion,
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
      nextBestQuestion: decisionIntegrity.issues[0]?.followUpQuestion ?? recommendationEvidence.nextBestQuestion ?? strategy.askNext,
      quoteSafetyStatus: decisionIntegrity.canProceedToRecommendation ? recommendationEvidence.quoteSafetyStatus : "do-not-quote-yet",
      recommendationEvidence,
      discoveryConversation: buildDiscoveryConversation(discoveryQuestions.filter(step => modeQuestions.some(question => question.id === step.id) || wmDiscoveryHasAnswer(answers[step.id]) || Boolean(notes[step.id]?.trim())), answers, notes, selectedApplication, confirmedSteps, confidenceByStep, confidenceScoresByStep),
      discoveryAnswers: { ...answers },
      discoveryNotes: { ...notes },
    };

}
