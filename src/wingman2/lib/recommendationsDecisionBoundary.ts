import { isDocumentedExtenderKit, matchRoomDisplayExtender } from "./avExtenderModes";
import { laptopConnectionMethods, needsLaptopInputStage } from "./discoveryLaptopConnections";
import { resolveProductTechnicalData } from "./governedProductTechnicalData";
import { wyrestormCapabilityVerdict } from "./wyrestormCapabilityProfiles";
import { recommendationCandidateAllowed } from "./recommendationSafety";
import { validateRecommendedConnection, type ConnectionValidationResult } from "./recommendedConnectionValidation";
import {
  buildRecommendationSafetyContext,
  filterSafeRecommendationCandidates,
} from "./recommendationSafetyGate";
import type { StoredDiscoveryBrief } from "../data/projectStore";
import { discoveryBriefToFinderNeed, type FinderNeedDraft } from "../data/workflowHandoff";
import { buildSystemDesign, productMatchesSlot, ucAllInOneCoverage, type SystemSlot, type SystemSlotKind } from "./discoverySystemDesign";
import { resolveDiscoveryExactCounts, discoveryCountForSizing } from "./discoveryExactCounts";
import { discoveryNetworkDistributionExcluded, isNetworkDistributionProduct } from "./discoveryNetworkScope";
import { marketApplicationReference, type MarketApplicationReference } from "./marketApplicationReference";
import type { NetworkHdAvoipSeries } from "./networkHdAvoipEquivalence";
import { networkHdFamily } from "./productChainValidation";
import { micFeedGateReason, micFeedNeed, processingGateReason, resolutionGateReason } from "./productClassification";
import { loadWingmanProductSelectorDecisions, type ProductSelectorDecision, type ProductSelectorRequest } from "./productSelectorEngine";
import { readClassificationFacts } from "./productStoryEngine";
import { explainLeadRanking, type LeadRankingExplanation } from "./leadRankingExplanation";
import { affirmativeRequirementLabels, affirmativeRequirementText, keywordMatches } from "./solutionKeywordMatching";
import {
  SOLUTION_RANKING_POLICY,
  registryRoleFitsSlot,
  solutionRankingInfluence,
  weightedSolutionRankingBoost,
  type SolutionRankingInfluence,
} from "./wyrestormSolutionKnowledge";

export type RecommendationDecision = Awaited<ReturnType<typeof loadWingmanProductSelectorDecisions>>[number];
export type RecommendationRankingEntry = {
  sku: string;
  selectorScore: number;
  registryBoost: number;
  totalScore: number;
  combinationId?: string;
  combinationTitle?: string;
  matchedTerms: string[];
  matchedHints: string[];
};
export type RecommendationSystemSlotResult = {
  slot: SystemSlot;
  candidates: RecommendationDecision[];
  ranking?: RecommendationRankingEntry[];
  ucCovered?: boolean;
  leadExplanation?: LeadRankingExplanation;
};

export function recommendationRequest(need: Partial<FinderNeedDraft>): ProductSelectorRequest {
  return {
    mode: "recommendations",
    query: need.query ?? "",
    technicalRequirement: need.technicalRequirement ?? "",
    productPath: need.productPath ?? "",
    technologyType: need.technologyType ?? "",
    signalType: need.signalType ?? "",
    sourceConnector: need.sourceConnector ?? "",
    displayConnector: need.displayConnector ?? "",
    inputs: need.inputs ?? "",
    outputs: need.outputs ?? "",
    distance: need.distance ?? "",
    resolution: need.resolution ?? "",
    usb: need.usb ?? "",
    audio: need.audio ?? "",
    network: need.network ?? "",
    processing: need.processing ?? "",
    control: need.control ?? "",
    microphones: need.microphones ?? "",
    includeArchitectureAlternatives: true,
    includeDependencies: true,
  };
}

/**
 * Roles that can be filled by something which does NOT compose the picture, and
 * so have to answer the room's processing demand. The `multiview` and
 * `wall-processor` roles are deliberately absent: their own taxonomy tokens
 * (a multiview processor, a video-wall processor) already are the composition
 * evidence, and re-checking the keyword behind that token rejected the very
 * products the role is named for.
 */
const PROCESSING_SLOTS = new Set<SystemSlotKind>(["matrix", "avoip-decoder"]);

/**
 * Roles whose job IS the room's voices. An amplifier's mic inputs are for
 * paging, not for the room's pickup, so the feed count has no business
 * narrowing the room-audio role — only the microphone role answers to it.
 */
const MICROPHONE_SLOTS = new Set<SystemSlotKind>(["microphone"]);

/**
 * An integrated UC bar is one pickup device. A room asking for more feeds than
 * a single bar is built around can only cover the microphone role with a real
 * pickup line, so the bar's all-in-one coverage stops short of it.
 */
const UC_ALL_IN_ONE_MIC_CEILING = 4;

/**
 * The room-wide answers that belong to every role, applied where each one is
 * the role's own business.
 *
 * The slot pool is deliberately requested without a Finder need: a camera is
 * not filtered by the room's USB path and an amplifier is not filtered by its
 * display count, because those are other roles' facts. Picture quality and
 * microphone feeds are the exceptions the other way round — they size the ROOM,
 * not one role — so they narrow every slot; the processing answer only belongs
 * to the roles that compose or route the picture. Without this the pool was
 * chosen on taxonomy alone and three Discovery answers changed nothing a rep
 * could see.
 */
function slotMeetsDiscoveryNeed(slot: SystemSlot, decision: ProductSelectorDecision, need: Partial<FinderNeedDraft>) {
  if (resolutionGateReason(decision.profile, need.resolution)) return false;
  if (slot.cableRoute) {
    const profile = decision.profile;
    const correctTransport = slot.cableRoute.transport === "hdbaset-3"
      ? profile.specEvidence.transport.includes("hdbaset-3") : profile.specEvidence.transport.includes("hdbaset");
    if (profile.specEvidence.source !== "governed" || !correctTransport ||
      profile.distanceMeters === null || profile.distanceMeters < slot.cableRoute.reach) return false;
  }
  if (PROCESSING_SLOTS.has(slot.kind) && processingGateReason(decision.profile, need.processing)) return false;
  if (MICROPHONE_SLOTS.has(slot.kind) && micFeedGateReason(decision.profile, need.microphones)) return false;
  return true;
}

export function recommendationSlotRequest(): ProductSelectorRequest {
  return {
    mode: "recommendations",
    includeDependencies: true,
    includeAccessories: true,
    includeArchitectureAlternatives: true,
  };
}

function classification(decision: ProductSelectorDecision) {
  return readClassificationFacts(decision.product as Record<string, unknown>);
}

/** Structured room fields used for requirement matching; customer notes stay out. */
const RECOMMENDATION_STRUCTURED_FIELDS = [
  "application",
  "applicationType",
  "outcome",
  "sourceCount",
  "displayCount",
  "displayBehaviour",
  "displayBehaviourSelection",
  "signalStandard",
  "resolutionRequirement",
  "cableRun",
  "longestRun",
  "distanceInfrastructureNotes",
  "usbTransport",
  "usbOwnership",
  "usbTopologyRisk",
  "laptopConnectionMethods",
  "audioPath",
  "audioNeeds",
  "audioRoute",
  "controlNeeds",
  "networkAvailability",
  "network",
  "networkPathSelection",
  "devices",
  "unifiedCommunicationsRequirement",
  "processingNeeds",
  "microphoneNeeds",
  "microphoneCount",
  "cameraNeeds",
  "cameraCount",
  "wallType",
  "primaryDisplayArrangement",
  "sourceLocation",
  "avoipProfile",
  "avoipSeriesHint",
  "roomType",
  "roomTypeSelection",
  "scale",
] as const;

/** Affirmative structured Discovery answers, never customer notes or the whole room object. */
function recommendationStructuredAnswerValues(brief: StoredDiscoveryBrief | null): unknown[] {
  const answers = brief?.discoveryAnswers;
  return answers && typeof answers === "object" && !Array.isArray(answers)
    ? Object.values(answers as Record<string, unknown>)
    : [];
}

function recommendationStructuredRoomValues(brief: StoredDiscoveryBrief | null): unknown[] {
  const room = (brief?.roomModel ?? {}) as Record<string, unknown>;
  return RECOMMENDATION_STRUCTURED_FIELDS.map((field) => room[field]).filter((value) => value !== undefined && value !== null);
}

function recommendationBaseRankingText(brief: StoredDiscoveryBrief | null): string {
  // Ranking hints come only from affirmative captured answers. Derived slot
  // purpose and architecture prose must not raise a documented combination.
  return affirmativeRequirementText([
    ...recommendationRoomAnswers(brief),
    ...recommendationStructuredRoomValues(brief),
    ...recommendationStructuredAnswerValues(brief),
  ]);
}

function recommendationSlotRankingText(slot: SystemSlot): string {
  // Role purpose narrows a combination to the slot's own job. Any term kept
  // for hints must still be supported by the captured answers.
  return [slot.purpose, ...slot.derivedFrom].join(" ");
}

/** Short, readable room answers for the lead explanation. */
function recommendationRoomAnswers(brief: StoredDiscoveryBrief | null): string[] {
  const room = brief?.roomModel ?? {};
  const answers: string[] = [];
  const add = (value: unknown) => {
    const label = (Array.isArray(value) ? value : [value])
      .map((entry) => String(entry ?? "").replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join(", ");
    if (label && !answers.some((entry) => entry.toLowerCase() === label.toLowerCase())) answers.push(label);
  };
  const addCount = (value: unknown, noun: string) => {
    const raw = String(value ?? "").replace(/\s+/g, " ").trim();
    if (!raw) return;
    add(/[a-z]/i.test(raw) ? raw : `${raw} ${noun}${raw === "1" ? "" : "s"}`);
  };
  add(room.outcome);
  addCount(room.sourceCount, "source");
  addCount(room.displayCount, "display");
  add(room.avoipSeriesHint);
  add(room.avoipProfile);
  add(room.displayBehaviour);
  add(room.resolutionRequirement ?? room.signalStandard);
  add(room.application ?? room.applicationType);
  add(room.roomType ?? room.physicalRoomType);
  add(room.network ?? room.networkAvailability);
  add(room.devices);
  add(room.controlNeeds);
  add(room.audioPath);
  add(room.cableRun ?? room.longestRun);
  add(room.usbOwnership);
  add(room.usbTopologyRisk);
  add(room.unifiedCommunicationsRequirement);
  add(room.ucPurpose);
  add(room.conferencingPlatform);
  add(room.cameraNeeds);
  add(room.microphoneNeeds);
  add(room.scale);
  return affirmativeRequirementLabels(answers);
}

function recommendationCandidateEvidence(decision: RecommendationDecision): string | undefined {
  const spec = decision.profile.specEvidence;
  const usb = spec.usb ? (/^usb\b/i.test(spec.usb) ? spec.usb : `USB ${spec.usb}`) : null;
  const parts = [spec.io, usb, spec.reach].filter(Boolean);
  return parts.length ? parts.join(". ") : undefined;
}

export function filterRecommendationNetworkScope(
  brief: StoredDiscoveryBrief | null,
  decisions: RecommendationDecision[],
): RecommendationDecision[] {
  if (!discoveryNetworkDistributionExcluded(brief?.roomModel ?? {})) return decisions;
  return decisions.filter(({ sku, profile }) => !isNetworkDistributionProduct(sku, profile.productClass));
}

function proposalBomAllowed(decision: ProductSelectorDecision): boolean {
  const maintenance = (decision.product as Record<string, unknown>).dataMaintenance;
  if (!maintenance || typeof maintenance !== "object") return true;
  const approvals = (maintenance as Record<string, unknown>).approvedFor;
  if (!approvals || typeof approvals !== "object") return true;
  return (approvals as Record<string, unknown>).proposal !== false;
}

const HDMI_DOWNSTREAM_SLOTS = new Set<SystemSlotKind>(["matrix", "avoip-encoder"]);
const HDMI_FEED_METHODS = laptopConnectionMethods({ laptopConnectionMethods: ["byod-hdmi-input"] });

const laptopInputProductClasses = new Set([
  "matrix-switch", "presentation-switcher", "hdmi-switcher", "uc-room-core", "wireless-presentation",
  "avoip-encoder", "avoip-transceiver", "signal-extender-kit", "transmitter",
]);

export function recommendationLaptopInputFits(
  decision: RecommendationDecision,
  methods: ReturnType<typeof laptopConnectionMethods>,
  feedsDownstream = false,
): boolean {
  if (!methods.hdmi && !needsLaptopInputStage(methods)) return true;
  if (methods.mst && wyrestormCapabilityVerdict(decision.sku, "mst") !== true) return false;
  if (methods.wireless && wyrestormCapabilityVerdict(decision.sku, "wirelessCasting") !== true
    && !(decision.profile.specEvidence.source === "governed" && decision.profile.features.wirelessCasting)) return false;

  const technical = resolveProductTechnicalData(decision.product);
  const governed = technical.sourceTier === "verified-profile" || technical.sourceTier === "official-structured";
  const { specs } = technical.compare;
  const declaresPort = (lines: string[], pattern: RegExp) => lines.some((line) =>
    !/\b(?:no|not|without|unsupported)\b/i.test(line) && pattern.test(line));
  const hasHdmiInput = governed && ((specs.hdmiInputs ?? 0) > 0 ||
    declaresPort(technical.video, /\bHDMI\b[^.;]{0,28}\binputs?\b/i));
  const hasHdmiOutput = governed && ((specs.hdmiOutputs ?? 0) > 0 ||
    declaresPort(technical.video.filter((line) => !/\bloop\b/i.test(line)), /\bHDMI\b[^.;]{0,28}\boutputs?\b/i));
  const usbHost = governed && ((specs.usbHostPorts ?? 0) > 0 ||
    declaresPort(technical.usb, /\bUSB\b[^.;]{0,42}\b(?:assignable USB hosts?|host-computer|Type.?B host|USB-B (?:input.{0,18})?host)\b/i));
  const usbCVideo = governed && ((specs.usbCInputs ?? 0) > 0 ||
    declaresPort(technical.video, /\bUSB.?C\b[^.;]{0,20}\b(?:video input|inputs?)\b/i));
  return (!feedsDownstream || hasHdmiOutput) &&
    (!(methods.hdmi || methods.hdmiUsbHost) || hasHdmiInput) &&
    (!methods.hdmiUsbHost || usbHost) &&
    (!methods.usbC || methods.mst || usbCVideo);
}

/** Infer the NetworkHD family from the room's own AV-over-IP answers when no named market reference was matched. */
function requestedNetworkHdSeries(
  brief: StoredDiscoveryBrief | null,
  architecture: ReturnType<typeof buildSystemDesign>["architecture"],
  reference: MarketApplicationReference | undefined,
): NetworkHdAvoipSeries | undefined {
  if (reference?.networkSeries) return reference.networkSeries;
  if (architecture !== "avoip") return undefined;
  const room = (brief?.roomModel ?? {}) as Record<string, unknown>;
  const answers = brief?.discoveryAnswers ?? {};
  const profileValues = [answers["avoip-profile"]].flat().map((value) => String(value ?? "")).join(" ");
  const text = [
    room.avoipProfile,
    room.avoipSeriesHint,
    room.network,
    room.networkAvailability,
    room.networkPathSelection,
    room.application,
    room.outcome,
    room.primaryDisplayArrangement,
    room.displayBehaviour,
    profileValues,
  ].flat().map((value) => String(value ?? "")).join(" ").toLowerCase();
  // Explicit series choices always win.
  if (/\bnetworkhd[\s-]*600\b|\b600[\s-]*series\b/.test(text)) return "600";
  if (/\bnetworkhd[\s-]*500\b|\b500[\s-]*series\b/.test(text)) return "500";
  if (/\bnetworkhd[\s-]*100\b|\b100[\s-]*series\b/.test(text)) return "100";
  if (/\b(?:10\s*g(?:b|be|ig)?|10gbe|sdvoe)\b|zero[\s-]*latency|\buncompressed\b/.test(text)) return "600";
  if (/\b(?:h\.?264|h\.?265|hevc)\b/.test(text)) return "100";
  if (/\bvisually[\s-]*lossless\b|\bjpeg[\s-]*2000\b/.test(text)) return "500";
  // AV-over-IP with no proven codec/network class defaults to the safe 1GbE
  // visually-lossless family, as the equivalence truth table does.
  return "500";
}

function matchesMarketNetwork(
  reference: MarketApplicationReference | undefined,
  slot: SystemSlot,
  sku: string,
  networkSeries: NetworkHdAvoipSeries | undefined,
): boolean {
  if (!networkSeries) return true;
  if (slot.kind === "avoip-control" || slot.kind === "multiview") {
    return !reference?.preferred[slot.kind] || sku === reference.preferred[slot.kind];
  }
  if (slot.kind !== "avoip-encoder" && slot.kind !== "avoip-decoder") return true;
  if (reference?.preferred[slot.kind] && sku === reference.preferred[slot.kind]) return true;
  if (reference?.networkKvm) return false;
  // The sports example is sized as one encoder per separately captured input.
  // A four-HDMI chassis needs the sources to share a location before sizing it.
  if (networkSeries === "100" && sku === "NHD-124-TX") return false;
  return networkHdFamily(sku) === networkSeries;
}

type RecommendationConnectionPlan = {
  id: string;
  fromSlot?: SystemSlotKind;
  toSlot?: SystemSlotKind;
  kitSlot?: SystemSlotKind;
  transport: string;
  services: string[];
  lengthMetres?: number;
  powerRequired?: boolean;
  onlyNonKit?: boolean;
};

function recommendationUsbService(brief: StoredDiscoveryBrief | null): "usb-2" | "usb-3" | "usb-kvm" | null {
  const room = (brief?.roomModel ?? {}) as Record<string, unknown>;
  const values = [
    room.usb,
    room.usbNeeds,
    room.usbOwnership,
    room.usbTopologyRisk,
    room.devices,
    room.ucPurpose,
    room.cameraNeeds,
    room.microphoneNeeds,
    room.audioPath,
  ];
  const combined = values
    .flatMap((value) => Array.isArray(value) ? value : [value])
    .map((value) => String(value ?? ""))
    .filter(Boolean)
    .join(" ");
  if (!combined.trim()) return null;
  if (/\bno usb (?:transport|path|requirement) (?:is )?required\b|\bno usb devices? required\b|\bwithout (?:a )?usb (?:transport|peripheral) path\b/i.test(combined)) return null;
  if (/\bkvm\b/i.test(combined)) return "usb-kvm";
  if (/\busb\s*3(?:\.\d|x)?\b|\busb-?3\b/i.test(combined)) return "usb-3";
  if (/\busb\s*2(?:\.\d)?\b/i.test(combined)) return "usb-2";
  if (/\busb (?:camera|microphone|devices?|peripherals?|extension|host|transport|path)\b|\bbyom\b|\btouch(?:screen)?\b|\bwebcam\b|room pc owns usb|usb-c[^.;]{0,20}host|guest laptops?[^.;]{0,20}usb/i.test(combined)) return "usb-2";
  if (/\busb\b/i.test(combined) && /\b(?:extension|extend|transport|path|camera|microphone|devices?|peripherals?|host|touch(?:screen)?|webcam|kvm|byod|byom)\b/i.test(combined)) return "usb-2";
  return null;
}

function recommendationNeedsLinkPower(brief: StoredDiscoveryBrief | null): boolean {
  const room = (brief?.roomModel ?? {}) as Record<string, unknown>;
  const combined = [
    room.powerNeeds,
    room.power,
    room.remotePower,
    room.electrical,
    room.requirementText,
    room.outcome,
    room.summary,
    (brief as Record<string, unknown> | null)?.summary,
    (brief as Record<string, unknown> | null)?.title,
  ].map((value) => String(value ?? "")).join(" ");
  if (/\bno (?:poh|poe|remote power)\b/i.test(combined)) return false;
  return /\b(?:poh|poe|remote power|power over)\b/i.test(combined);
}

function recommendationNetworkTransport(brief: StoredDiscoveryBrief | null): string {
  const room = (brief?.roomModel ?? {}) as Record<string, unknown>;
  const text = [room.network, room.networkPathSelection, room.avoipProfile].map((value) => String(value ?? "")).join(" ").toLowerCase();
  if (/shared|corporate|existing|client network|not dedicated/.test(text) && !/dedicated/.test(text)) return "shared-ip-network";
  return "ip-av-vlan";
}

function buildRecommendationConnectionPlans(
  design: ReturnType<typeof buildSystemDesign>,
  brief: StoredDiscoveryBrief | null,
): RecommendationConnectionPlan[] {
  const kinds = new Set(design.slots.map((slot) => slot.kind));
  const plans: RecommendationConnectionPlan[] = [];
  const usbService = recommendationUsbService(brief);
  // USB 3.x peripherals need a separate qualified path, not a USB 3 service on
  // the NetworkHD video stream; USB 2 and KVM still validate on the endpoints.
  const avoipServices = ["video", "av-over-ip", ...(usbService && usbService !== "usb-3" ? [usbService] : [])];
  const switchingKind: SystemSlotKind | undefined = kinds.has("matrix")
    ? "matrix"
    : kinds.has("presentation-core")
      ? "presentation-core"
      : undefined;
  const encoderKind = kinds.has("avoip-encoder") ? "avoip-encoder" : undefined;
  const decoderKind: SystemSlotKind | undefined = kinds.has("avoip-decoder")
    ? "avoip-decoder"
    : kinds.has("multiview") && (design.architecture === "avoip" || kinds.has("avoip-control"))
      ? "multiview"
      : undefined;
  if (encoderKind && decoderKind) {
    plans.push({
      id: "recommended-connection-avoip-stream",
      fromSlot: encoderKind,
      toSlot: decoderKind,
      transport: recommendationNetworkTransport(brief),
      services: avoipServices,
    });
  }
  if (encoderKind && switchingKind) {
    plans.push({
      id: "recommended-connection-hdmi-to-encoder",
      fromSlot: switchingKind,
      toSlot: encoderKind,
      transport: "hdmi",
      services: ["video"],
    });
  }
  if (kinds.has("presentation-core") && kinds.has("matrix")) {
    plans.push({
      id: "recommended-connection-presentation-to-matrix",
      fromSlot: "presentation-core",
      toSlot: "matrix",
      transport: "hdmi",
      services: ["video"],
    });
  }
  if (kinds.has("presentation-core") && kinds.has("splitter")) {
    plans.push({
      id: "recommended-connection-presentation-to-splitter",
      fromSlot: "presentation-core",
      toSlot: "splitter",
      transport: "hdmi",
      services: ["video"],
    });
  }
  const extensionSlot = design.slots.find((slot) => slot.kind === "extension");
  const extensionRoute = extensionSlot?.cableRoute;
  if (extensionSlot && extensionRoute?.transport) {
    const services = ["video", ...(usbService ? [usbService] : [])];
    const lengthMetres = extensionRoute.reach > 0 ? extensionRoute.reach : undefined;
    const powerRequired = recommendationNeedsLinkPower(brief);
    plans.push({
      id: "recommended-connection-extension-kit",
      kitSlot: "extension",
      transport: extensionRoute.transport,
      services,
      ...(lengthMetres !== undefined ? { lengthMetres } : {}),
      ...(powerRequired ? { powerRequired: true } : {}),
    });
    if (switchingKind) {
      plans.push({
        id: "recommended-connection-extension-link",
        fromSlot: switchingKind,
        toSlot: "extension",
        transport: extensionRoute.transport,
        services,
        ...(lengthMetres !== undefined ? { lengthMetres } : {}),
        ...(powerRequired ? { powerRequired: true } : {}),
        onlyNonKit: true,
      });
    }
  } else if (extensionSlot) {
    // Legacy room answers carry a cable run but no topology transport. Still
    // validate each extender kit's own governed ports, power and USB path.
    const room = (brief?.roomModel ?? {}) as Record<string, unknown>;
    const runText = [room.cableRun, room.longestRun, room.requirementText].map((value) => String(value ?? "")).join(" ");
    const run = runText.match(/(\d+(?:\.\d+)?)\s*m\b/i);
    const lengthMetres = run ? Number.parseFloat(run[1]) : undefined;
    const powerRequired = recommendationNeedsLinkPower(brief);
    plans.push({
      id: "recommended-connection-extension-kit",
      kitSlot: "extension",
      transport: "unknown",
      services: ["video", ...(usbService ? [usbService] : [])],
      ...(lengthMetres !== undefined && Number.isFinite(lengthMetres) ? { lengthMetres } : {}),
      ...(powerRequired ? { powerRequired: true } : {}),
    });
  }
  return plans;
}

export function resolveRecommendationSystemSlots(
  brief: StoredDiscoveryBrief | null,
  slotPool: RecommendationDecision[],
) {
  const design = buildSystemDesign(brief);
  const marketReference = marketApplicationReference(brief, design.architecture);
  const networkSeries = requestedNetworkHdSeries(brief, design.architecture, marketReference);
  const pairedReceiver = marketReference?.preferred.extension;
  const pairedMatrix = pairedReceiver ? marketReference?.preferred.matrix : undefined;
  const safetyContext = buildRecommendationSafetyContext(brief);
  const safetyCheckedSlotPool = filterSafeRecommendationCandidates(
    filterRecommendationNetworkScope(brief, slotPool),
    pairedMatrix ? {
      ...safetyContext,
      pairingSkus: [...(safetyContext.pairingSkus ?? []), pairedMatrix],
      hdBaseTGeneration: "HDBaseT-3.0",
      resolutionCompatible: true,
      usbCompatible: true,
      distanceCompatible: true,
    } : safetyContext,
  );
  if (marketReference?.displayMultiview) {
    design.slots = design.slots.map(slot => slot.kind === "avoip-decoder" ? {
      ...slot,
      kind: "multiview",
      label: "Multiview display receiver",
      purpose: "Combines multiple NetworkHD source feeds into one image for the selected screen.",
      derivedFrom: ["One flat-panel output with 2–4 simultaneous sources"],
      match: { tokens: ["decoder", "multiview-processor"] },
    } : slot);
  }
  if (marketReference?.coversMirroredOutputs) {
    design.slots = design.slots.filter(slot => slot.kind !== "splitter");
  }
  const laptopMethods = laptopConnectionMethods(brief?.roomModel ?? {});
  const laptopStage = needsLaptopInputStage(laptopMethods);
  const laptopFeedsDownstream = laptopStage && design.architecture !== "presentation";
  const laptopFit = (slot: SystemSlot, decision: RecommendationDecision) => {
    if (slot.kind === "presentation-core") return recommendationLaptopInputFits(decision, laptopMethods, laptopFeedsDownstream);
    if (laptopFeedsDownstream && HDMI_DOWNSTREAM_SLOTS.has(slot.kind)) {
      return recommendationLaptopInputFits(decision, HDMI_FEED_METHODS);
    }
    if (!laptopStage && laptopMethods.hdmi && ["matrix", "avoip-encoder", "extension"].includes(slot.kind)) {
      return recommendationLaptopInputFits(decision, laptopMethods);
    }
    return true;
  };
  const need = discoveryBriefToFinderNeed(brief) ?? {};
  const exactCounts = resolveDiscoveryExactCounts({
    answers: brief?.discoveryAnswers as Record<string, unknown> | undefined,
    roomModel: brief?.roomModel,
  });
  const requiredInputs = discoveryCountForSizing(exactCounts.counts.sources);
  const requiredOutputs = discoveryCountForSizing(exactCounts.counts.displays);
  const room = brief?.roomModel;
  const cameraTypes = Array.isArray(room?.cameraTypes) ? room.cameraTypes : [];
  const cameras = brief?.topology?.devices?.filter(d => d.category === "camera" && d.generatedByDiscovery) ?? [];
  const requiredCameraTypes = new Set(cameraTypes.flatMap(value => {
    if (value === "ndi-network-camera") return ["ndi"];
    if (value === "hdmi-ptz-camera") return ["hdmi"];
    if (value === "usb-ptz-camera" || value === "fixed-usb-camera") return ["usb"];
    return [];
  }));
  const wirelessFeatures = Array.isArray(room?.wirelessPresentationFeatures) ? room.wirelessPresentationFeatures : [];
  const wirelessNeeded = wirelessFeatures.some(value => value !== "no-wireless-presentation" && value !== "unknown-wireless-operation");
  const matchesBespokeInterfaces = (slot: SystemSlot, decision: RecommendationDecision): boolean => {
    if (wirelessNeeded && slot.kind === "presentation-core" && !decision.profile.features.wirelessCasting) return false;
    if (slot.kind !== "camera") return true;
    if (cameraTypes.includes("unknown-camera") || cameraTypes.includes("other-camera") ||
        cameras.some(d => !d.sku && d.status === "unknown") || cameras.length > 1) return false;
    if (requiredCameraTypes.size === 0) return true;
    if (requiredCameraTypes.size > 1 || decision.profile.specEvidence.source !== "governed") return false;
    if (requiredCameraTypes.has("ndi")) return /\bNDI\b/i.test(decision.profile.specEvidence.connectors.join(" ")) ||
      decision.sku.toUpperCase() === "CAM-210-NDI-PTZ";
    return decision.profile.specEvidence.transport.some(transport => requiredCameraTypes.has(transport));
  };
  const microphoneFeeds = micFeedNeed(need.microphones);
  const moreFeedsThanOneBar = microphoneFeeds != null && microphoneFeeds > UC_ALL_IN_ONE_MIC_CEILING;
  // Above the ceiling one all-in-one is one pickup device, so it is not the
  // microphone role's product at all. It has to leave BEFORE the shortlist is
  // capped: a bar that fills one of the four places and is then removed leaves
  // the role empty while the dedicated pickup devices sit just below the cut.
  const allInOneCannotCoverMicrophone = (slot: SystemSlot, decision: RecommendationDecision) =>
    MICROPHONE_SLOTS.has(slot.kind)
    && moreFeedsThanOneBar
    && Boolean(ucAllInOneCoverage(classification(decision)));
  const capturedRankingText = recommendationBaseRankingText(brief);
  const capturedLower = capturedRankingText.toLowerCase();
  const capturedCompact = capturedLower.replace(/[^a-z0-9]/g, "");
  const baseInfluence = solutionRankingInfluence(
    capturedRankingText,
    SOLUTION_RANKING_POLICY.defaultInfluenceLimit,
  );
  const roomAnswers = recommendationRoomAnswers(brief);
  type RecommendationScoreBreakdown = {
    selectorScore: number;
    registryBoost: number;
    totalScore: number;
  };
  type EligibleRecommendationSlot = {
    slot: SystemSlot;
    candidates: RecommendationDecision[];
    influence: Map<string, SolutionRankingInfluence>;
    scoreBreakdown: Map<string, RecommendationScoreBreakdown>;
  };
  const eligible: EligibleRecommendationSlot[] = design.slots.map((slot) => {
    const influence = new Map<string, SolutionRankingInfluence>(
      [...baseInfluence].filter(([, entry]) => registryRoleFitsSlot(entry.role, slot.kind)),
    );
    for (const [sku, entry] of solutionRankingInfluence(
      recommendationSlotRankingText(slot),
      SOLUTION_RANKING_POLICY.recommendationSlotInfluenceLimit,
    )) {
      if (!registryRoleFitsSlot(entry.role, slot.kind)) continue;
      const matchedTerms = entry.matchedTerms.filter((term) =>
        keywordMatches(term.toLowerCase(), capturedLower, capturedCompact) !== "none",
      );
      const matchedHints = entry.matchedHints.filter((term) =>
        keywordMatches(term.toLowerCase(), capturedLower, capturedCompact) !== "none",
      );
      if (!matchedTerms.length && !matchedHints.length) continue;
      const supported = { ...entry, matchedTerms, matchedHints };
      const existing = influence.get(sku);
      if (!existing || supported.boost > existing.boost) influence.set(sku, supported);
    }
    const ranked = slot.supply === "external" ? [] : safetyCheckedSlotPool
      .filter((decision) => decision.eligible)
      // A product kept out of proposal BOMs by its governed readiness gate
      // cannot become a BOM candidate through Recommendations either.
      .filter(proposalBomAllowed)
      .filter((decision) => {
        if (slot.kind === "splitter") return decision.profile.productClass === "distribution-amplifier";
        // The classroom's dual-display presentation core is documented as a 4x2
        // matrix for this workflow and still passes the slot's I/O gates below.
        const documentedMatrix = slot.kind === "matrix" && marketReference?.integratedMatrixInput
          && decision.sku.toUpperCase() === marketReference.preferred.matrix;
        return slot.kind === "extension" || documentedMatrix || productMatchesSlot(classification(decision), slot);
      })
      .filter((decision) => slot.kind === "extension"
        ? (decision.sku.toUpperCase() === pairedReceiver && slot.cableRoute?.transport === "hdbaset-3"
          // The named TX/RX pair and installed mode were checked by the application reference.
          ? !resolutionGateReason(decision.profile, need.resolution)
          : Boolean(matchRoomDisplayExtender(decision.sku, brief?.roomModel ?? {}, need.resolution)))
        : slotMeetsDiscoveryNeed(slot, decision, need))
      .filter((decision) => slot.kind !== "matrix" ||
        ((requiredInputs == null || (decision.profile.inputCount ?? 0) >= requiredInputs) &&
         (requiredOutputs == null || (decision.profile.outputCount ?? 0) >= requiredOutputs)))
      .filter((decision) => slot.kind !== "splitter" ||
        (requiredOutputs == null || (decision.profile.outputCount ?? 0) >= requiredOutputs))
      .filter((decision) => slot.minimumInputs === undefined ||
        (decision.profile.inputCount ?? 0) >= slot.minimumInputs)
      .filter((decision) => laptopFit(slot, decision))
      .filter((decision) => matchesBespokeInterfaces(slot, decision))
      .filter((decision) => !allInOneCannotCoverMicrophone(slot, decision))
      .filter((decision) => recommendationCandidateAllowed(
        decision,
        slot.kind,
        [design.architecture, brief?.roomModel, brief, pairedMatrix],
      ))
      .filter((decision) => matchesMarketNetwork(marketReference, slot, decision.sku.toUpperCase(), networkSeries))
      .map((decision, order) => {
        const registryBoost = weightedSolutionRankingBoost(influence, decision.sku, "recommendations");
        return {
          decision,
          order,
          selectorScore: decision.score,
          registryBoost,
          totalScore: decision.score + registryBoost,
        };
      })
      .sort((left, right) => right.totalScore - left.totalScore || left.order - right.order);
    const candidates = ranked.map((entry) => entry.decision);
    const scoreBreakdown = new Map<string, RecommendationScoreBreakdown>(ranked.map((entry) => [
      entry.decision.sku,
      { selectorScore: entry.selectorScore, registryBoost: entry.registryBoost, totalScore: entry.totalScore },
    ]));
    return { slot, candidates, influence, scoreBreakdown };
  });

  const connectionPlans = buildRecommendationConnectionPlans(design, brief);
  const pairValidationCache = new Map<string, ConnectionValidationResult>();
  const validatePair = (plan: RecommendationConnectionPlan, fromSku: string, toSku: string, kit = false) => {
    const key = `${plan.id}|${kit ? "kit" : "link"}|${fromSku}|${toSku}`;
    const cached = pairValidationCache.get(key);
    if (cached) return cached;
    const result = validateRecommendedConnection({
      id: plan.id,
      fromSku,
      toSku,
      ...(kit ? { mode: "kit" as const } : {}),
      services: plan.services,
      transport: plan.transport,
      ...(plan.lengthMetres !== undefined ? { lengthMetres: plan.lengthMetres } : {}),
      ...(plan.powerRequired ? { powerRequired: true } : {}),
    });
    pairValidationCache.set(key, result);
    return result;
  };
  for (const plan of connectionPlans) {
    if (plan.kitSlot) {
      const entry = eligible.find((candidate) => candidate.slot.kind === plan.kitSlot);
      if (!entry) continue;
      entry.candidates = entry.candidates.filter((decision) => {
        if (!isDocumentedExtenderKit(decision.sku)) return true;
        return validatePair(plan, decision.sku, decision.sku, true).allowed;
      });
      continue;
    }
    const fromEntry = eligible.find((candidate) => candidate.slot.kind === plan.fromSlot);
    const toEntry = eligible.find((candidate) => candidate.slot.kind === plan.toSlot);
    if (!fromEntry || !toEntry || !fromEntry.candidates.length || !toEntry.candidates.length) continue;
    const toCandidates = plan.onlyNonKit && plan.toSlot === "extension"
      ? toEntry.candidates.filter((decision) => !isDocumentedExtenderKit(decision.sku))
      : toEntry.candidates;
    if (!toCandidates.length) continue;
    const validFrom = new Set<string>();
    const validTo = new Set<string>();
    for (const fromCandidate of fromEntry.candidates) {
      for (const toCandidate of toCandidates) {
        if (!validatePair(plan, fromCandidate.sku, toCandidate.sku).allowed) continue;
        validFrom.add(fromCandidate.sku);
        validTo.add(toCandidate.sku);
      }
    }
    if (plan.onlyNonKit && plan.toSlot === "extension") {
      // A downstream receiver mismatch removes only the unproven receiver.
      // The switching core can still serve local displays on its own.
      toEntry.candidates = toEntry.candidates.filter((decision) => isDocumentedExtenderKit(decision.sku) || validTo.has(decision.sku));
    } else {
      fromEntry.candidates = fromEntry.candidates.filter((decision) => validFrom.has(decision.sku));
      toEntry.candidates = toEntry.candidates.filter((decision) => validTo.has(decision.sku));
    }
  }
  const preferred = Object.entries(marketReference?.preferred ?? {});
  const availableTogether = preferred.length > 0 && preferred.every(([kind, sku]) =>
    eligible.some(entry => entry.slot.kind === kind &&
      entry.candidates.some(decision => decision.sku.toUpperCase() === sku)));
  const integratedMatrix = availableTogether && marketReference?.integratedMatrixInput &&
    eligible.some(entry => entry.slot.kind === "matrix" && entry.candidates.some(decision =>
      decision.sku.toUpperCase() === marketReference.preferred.matrix &&
      // The three-output wiring guide specifies the two HDMI and two USB-C inputs.
      (pairedReceiver || recommendationLaptopInputFits(decision, laptopMethods))));
  const raw = eligible
    .filter(entry => !integratedMatrix || entry.slot.kind !== "presentation-core")
    .map(entry => {
      const preferredSku = availableTogether && (!marketReference?.integratedMatrixInput || integratedMatrix)
        ? marketReference?.preferred[entry.slot.kind] : undefined;
      const camera = !marketReference && entry.slot.kind === "camera" && cameras.length === 1 ? cameras[0].sku : undefined;
      const lead = entry.candidates.find(decision => decision.sku.toUpperCase() === camera)
        ?? entry.candidates.find(decision => decision.sku.toUpperCase() === preferredSku);
      // When the separate input stage is gone, each matrix alternative also
      // has to take the room's declared laptop connections itself.
      const candidates = integratedMatrix && pairedReceiver && (entry.slot.kind === "matrix" || entry.slot.kind === "extension")
        ? entry.candidates.filter(decision => decision === lead)
        : integratedMatrix && entry.slot.kind === "matrix"
          ? entry.candidates.filter(decision => recommendationLaptopInputFits(decision, laptopMethods))
        : entry.candidates;
      const orderedCandidates = (lead ? [lead, ...candidates.filter(decision => decision !== lead)] : candidates).slice(0, 4);
      const ranking = orderedCandidates.map((decision) => {
        const influence = entry.influence.get(decision.sku.trim().toUpperCase());
        const breakdown = entry.scoreBreakdown.get(decision.sku) ?? {
          selectorScore: decision.score,
          registryBoost: 0,
          totalScore: decision.score,
        };
        return {
          sku: decision.sku,
          ...breakdown,
          ...(influence ? {
            combinationId: influence.combinationId,
            combinationTitle: influence.combinationTitle,
          } : {}),
          matchedTerms: influence?.matchedTerms ?? [],
          matchedHints: influence?.matchedHints ?? [],
        };
      });
      const explanationLead = orderedCandidates[0];
      const explanationNext = orderedCandidates[1];
      const leadInfluence = explanationLead
        ? entry.influence.get(explanationLead.sku.trim().toUpperCase())
        : undefined;
      const nextInfluence = explanationNext
        ? entry.influence.get(explanationNext.sku.trim().toUpperCase())
        : undefined;
      const leadExplanation = explanationLead ? explainLeadRanking({
        lead: {
          sku: explanationLead.sku,
          profile: explanationLead.profile,
          warningReasons: explanationLead.warningReasons,
          evidence: recommendationCandidateEvidence(explanationLead),
          combination: leadInfluence,
        },
        next: explanationNext ? {
          sku: explanationNext.sku,
          profile: explanationNext.profile,
          warningReasons: explanationNext.warningReasons,
          evidence: recommendationCandidateEvidence(explanationNext),
          combination: nextInfluence,
        } : undefined,
        answerLabels: roomAnswers,
      }) : undefined;
      return {
        ...entry,
        slot: lead && marketReference ? {
          ...entry.slot,
          derivedFrom: [...entry.slot.derivedFrom, marketReference.source],
        } : entry.slot,
        candidates: orderedCandidates,
        ranking,
        leadExplanation,
      };
    });
  if (integratedMatrix) design.slots = raw.map(entry => entry.slot);
  const coveredByUc = new Set<string>();
  for (const entry of raw) {
    if (marketReference && coveredByUc.has(entry.slot.kind)) continue;
    const coverage = entry.candidates[0] ? ucAllInOneCoverage(classification(entry.candidates[0])) : null;
    if (!coverage) continue;
    if (marketReference) {
      coverage.delete(entry.slot.kind);
      const microphoneChoices = [brief?.discoveryAnswers?.["uc-microphones"]].flat();
      if (microphoneChoices.some(choice => choice && choice !== "unknown-microphones")) coverage.delete("microphone");
      if (raw.some(candidate => candidate.slot.kind === "room-audio")) coverage.delete("room-audio");
    }
    if (moreFeedsThanOneBar) coverage.delete("microphone");
    if (requiredCameraTypes.size > 0) coverage.delete("camera");
    coverage.forEach((kind) => coveredByUc.add(kind));
  }
  const systemSlots: RecommendationSystemSlotResult[] = raw.map(({ slot, candidates, ranking, leadExplanation }) =>
    coveredByUc.has(slot.kind)
      ? { slot, candidates: [], ucCovered: true }
      : { slot, candidates, ...(ranking.length ? { ranking } : {}), ...(leadExplanation ? { leadExplanation } : {}) },
  );
  const connections: ConnectionValidationResult[] = [];
  for (const plan of connectionPlans) {
    if (plan.kitSlot) {
      const lead = raw.find((entry) => entry.slot.kind === plan.kitSlot)?.candidates[0];
      if (!lead || !isDocumentedExtenderKit(lead.sku)) continue;
      connections.push(validatePair(plan, lead.sku, lead.sku, true));
      continue;
    }
    const fromEntry = raw.find((entry) => entry.slot.kind === plan.fromSlot);
    const toEntry = raw.find((entry) => entry.slot.kind === plan.toSlot);
    const fromLead = fromEntry?.candidates[0];
    const toLead = plan.onlyNonKit && plan.toSlot === "extension"
      ? toEntry?.candidates.find((decision) => !isDocumentedExtenderKit(decision.sku))
      : toEntry?.candidates[0];
    if (!fromLead || !toLead) continue;
    connections.push(validatePair(plan, fromLead.sku, toLead.sku));
  }
  // A single generic camera slot cannot represent a mixed USB/HDMI/NDI
  // installation. Keep the per-interface quantities and the bridge separate.
  const cameraEquipment = (brief?.topology?.devices ?? []).flatMap(device => {
    if (!device.generatedByDiscovery || !device.sku || device.thirdParty || device.substitution ||
        device.ownership === "third-party" || device.status === "unknown" ||
        !(device.category === "camera-bridge" || (device.category === "camera" && cameras.length > 1))) return [];
    const decision = safetyCheckedSlotPool.find(d => d.sku === device.sku && d.eligible && proposalBomAllowed(d));
    return decision ? [{ decision, device }] : [];
  });
  return {
    design,
    marketReference,
    systemSlots,
    cameraEquipment,
    connections,
  };
}

export async function loadRecommendationsDecisionBoundary(
  brief: StoredDiscoveryBrief | null,
  need: Partial<FinderNeedDraft>,
) {
  const [decisions, summarySlotPool] = await Promise.all([
    loadWingmanProductSelectorDecisions(recommendationRequest(need)),
    loadWingmanProductSelectorDecisions(recommendationSlotRequest()),
  ]);
  const design = buildSystemDesign(brief);
  const marketReference = marketApplicationReference(brief, design.architecture);
  const cameraSlot = (marketReference?.integratedMatrixInput || brief?.topology?.devices.some(d => d.category === "camera" && d.sku))
    && design.slots.find(slot => slot.kind === "camera");
  const cameraSkus = cameraSlot ? summarySlotPool.filter(decision => decision.eligible &&
    productMatchesSlot(classification(decision), cameraSlot)).map(decision => decision.sku) : [];
  const specificSkus = [...new Set([...Object.values(marketReference?.preferred ?? {}), ...cameraSkus])];
  const slotPool = specificSkus.length
    ? await loadWingmanProductSelectorDecisions(recommendationSlotRequest(), specificSkus)
    : summarySlotPool;
  const methods = laptopConnectionMethods(brief?.roomModel ?? {});
  const filtered = filterRecommendationNetworkScope(brief, decisions).filter((decision) =>
    !laptopInputProductClasses.has(decision.profile.productClass) || recommendationLaptopInputFits(decision, methods),
  );
  return { decisions: filtered, slotPool, ...resolveRecommendationSystemSlots(brief, slotPool) };
}
