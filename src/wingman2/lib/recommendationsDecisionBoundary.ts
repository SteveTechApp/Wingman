import { matchRoomDisplayExtender } from "./avExtenderModes";
import { laptopConnectionMethods, needsLaptopInputStage } from "./discoveryLaptopConnections";
import { resolveProductTechnicalData } from "./governedProductTechnicalData";
import { wyrestormCapabilityVerdict } from "./wyrestormCapabilityProfiles";
import { recommendationCandidateAllowed } from "./recommendationSafety";
import {
  buildRecommendationSafetyContext,
  filterSafeRecommendationCandidates,
} from "./recommendationSafetyGate";
import type { StoredDiscoveryBrief } from "../data/projectStore";
import { discoveryBriefToFinderNeed, type FinderNeedDraft } from "../data/workflowHandoff";
import { buildSystemDesign, parseCount, productMatchesSlot, ucAllInOneCoverage, type SystemSlot, type SystemSlotKind } from "./discoverySystemDesign";
import { discoveryNetworkDistributionExcluded, isNetworkDistributionProduct } from "./discoveryNetworkScope";
import { marketApplicationReference, type MarketApplicationReference } from "./marketApplicationReference";
import { NETWORKHD_AVOIP_FAMILIES } from "./networkHdAvoipEquivalence";
import { micFeedGateReason, micFeedNeed, processingGateReason, resolutionGateReason } from "./productClassification";
import { loadWingmanProductSelectorDecisions, type ProductSelectorDecision, type ProductSelectorRequest } from "./productSelectorEngine";
import { readClassificationFacts } from "./productStoryEngine";

export type RecommendationDecision = Awaited<ReturnType<typeof loadWingmanProductSelectorDecisions>>[number];
export type RecommendationSystemSlotResult = { slot: SystemSlot; candidates: RecommendationDecision[]; ucCovered?: boolean };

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

function matchesMarketNetwork(
  reference: MarketApplicationReference | undefined,
  slot: SystemSlot,
  sku: string,
): boolean {
  if (!reference?.networkSeries) return true;
  if (slot.kind === "avoip-control" || slot.kind === "multiview") return sku === reference.preferred[slot.kind];
  if (slot.kind !== "avoip-encoder" && slot.kind !== "avoip-decoder") return true;
  if (sku === reference.preferred[slot.kind]) return true;
  if (reference.networkKvm) return false;
  // The sports example is sized as one encoder per separately captured input.
  // A four-HDMI chassis needs the sources to share a location before sizing it.
  if (reference.networkSeries === "100" && sku === "NHD-124-TX") return false;
  return NETWORKHD_AVOIP_FAMILIES[reference.networkSeries].members
    .some(member => member.sku === sku && slot.kind === `avoip-${member.role}`);
}

export function resolveRecommendationSystemSlots(
  brief: StoredDiscoveryBrief | null,
  slotPool: RecommendationDecision[],
) {
  const design = buildSystemDesign(brief);
  const marketReference = marketApplicationReference(brief, design.architecture);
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
  const requiredInputs = parseCount(brief?.roomModel?.sourceCount);
  const requiredOutputs = parseCount(brief?.roomModel?.displayCount);
  const room = brief?.roomModel;
  const cameraTypes = Array.isArray(room?.cameraTypes) ? room.cameraTypes : [];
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
    if (slot.kind !== "camera" || requiredCameraTypes.size === 0) return true;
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
  const eligible: RecommendationSystemSlotResult[] = design.slots.map((slot) => ({
    slot,
    candidates: slot.supply === "external" ? [] : safetyCheckedSlotPool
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
      .filter((decision) => matchesMarketNetwork(marketReference, slot, decision.sku.toUpperCase())),
  }));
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
      const lead = entry.candidates.find(decision => decision.sku.toUpperCase() === preferredSku);
      // When the separate input stage is gone, each matrix alternative also
      // has to take the room's declared laptop connections itself.
      const candidates = integratedMatrix && pairedReceiver && (entry.slot.kind === "matrix" || entry.slot.kind === "extension")
        ? entry.candidates.filter(decision => decision === lead)
        : integratedMatrix && entry.slot.kind === "matrix"
          ? entry.candidates.filter(decision => recommendationLaptopInputFits(decision, laptopMethods))
        : entry.candidates;
      return {
        ...entry,
        slot: lead && marketReference ? {
          ...entry.slot,
          derivedFrom: [...entry.slot.derivedFrom, marketReference.source],
        } : entry.slot,
        candidates: (lead ? [lead, ...candidates.filter(decision => decision !== lead)] : candidates).slice(0, 4),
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
  return {
    design,
    marketReference,
    systemSlots: coveredByUc.size === 0 ? raw : raw.map((entry) => coveredByUc.has(entry.slot.kind)
      ? { ...entry, candidates: [], ucCovered: true }
      : entry),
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
  const cameraSlot = marketReference?.integratedMatrixInput && design.slots.find(slot => slot.kind === "camera");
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
