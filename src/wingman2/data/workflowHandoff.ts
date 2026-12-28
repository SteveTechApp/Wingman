import { routeCatalogByKey } from "../app/routeCatalog";
import {
  getCurrentWorkflowProject,
  readProjectStore,
  type ProjectStoreSnapshot,
  type StoredProject,
  type StoredQuoteSafetyStatus,
  type StoredDiscoveryBrief,
} from "../features/projects";
import { buildDiscoveryRecommendationEvidence } from "../lib/recommendationEvidence";
import { discoveryNetworkDistributionExcluded, discoveryNetworkDistributionRequested } from "../lib/discoveryNetworkScope";
import { affirmativePeripheralAnswers, discoveryUsbTransportExcluded } from "../lib/discoveryPeripheralScope";
import { evaluateDiscoveryDecisionIntegrity } from "../lib/discoveryDecisionIntegrity";
import { resolveDiscoveryExactCounts, type DiscoveryCount } from "../lib/discoveryExactCounts";
import { affirmativeRequirementText } from "../lib/solutionKeywordMatching";
import { baseDiscoveryQuestions } from "../pages/discovery/discoveryQuestions";
import { resolveDiscovery } from "../pages/discovery/discoveryQuestionResolver";
import type { DiscoveryAnswers, DiscoveryNotes } from "../pages/discovery/discoveryTypes";
import {
  normaliseProjectTopology,
  projectTopologyHasContent,
} from "../lib/projectTopology";
import { projectTopologyDistanceSummary } from "../lib/projectTopologyReview";

export const DISCOVERY_BRIEF_KEY = "wingman-discovery-brief";
export const DISCOVERY_SNAPSHOT_KEY = "wingman-discovery-snapshot-v3";

export type DiscoverySnapshot = {
  projectId?: string;
  projectName?: string;
  activeStepIndex: number;
  state: Record<string, unknown>;
  brief: StoredDiscoveryBrief;
  savedAt: string;
};

export type DiscoveryEvidenceState = "confirmed" | "inferred" | "unknown" | "conflict";

export type DiscoveryDecisionEvidence = {
  field: string;
  value: string;
  state: DiscoveryEvidenceState;
  source: "customer" | "topology" | "workflow-inference" | "system";
  confidence: "high" | "medium" | "low";
  reason?: string;
};

export type FinderNeedDraft = {
  query: string;
  technicalRequirement: string;
  productPath: string;
  technologyType: string;
  signalType: string;
  sourceConnector: string;
  displayConnector: string;
  inputs: string;
  outputs: string;
  distance: string;
  resolution: string;
  usb: string;
  audio: string;
  network: string;
  processing: string;
  control: string;
  /** Microphone feeds or pickup zones the room must serve, as a floor count. */
  microphones?: string;
  avoipProfile?: string;
  avoipSeriesHint?: string;
};

// Vocabulary of the canonical `displays` question (option values AND their
// human labels). The discovery forward-writer stores the display-behaviour
// LABEL into the legacy roomModel.displayBehaviour field, but falls back to
// the DISPLAYS label when behaviour was never answered (DiscoveryPage) — so a
// legacy displayBehaviour value can actually hold a displays-count token. The
// import guard below keeps such a token from ever overwriting the
// display-behaviour answer with the displays vocabulary, where it would
// render as raw text and trip the displays/display-behaviour gate on
// re-import.
const DISPLAYS_STEP = baseDiscoveryQuestions.find((question) => question.id === "displays");
const DISPLAYS_TOKENS = new Set<string>(
  (DISPLAYS_STEP?.options ?? []).flatMap((option) => [option.value, option.label]),
);

function nowIso() {
  return new Date().toISOString();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown, fallback = "") {
  const valueText = String(value ?? "").trim();
  return valueText || fallback;
}

function lower(value: unknown) {
  return text(value).toLowerCase();
}

function list(value: unknown) {
  return Array.isArray(value) ? value.map((item) => text(item)).filter(Boolean) : [];
}

function countBand(count: number) {
  if (!Number.isFinite(count) || count <= 0) return "Unknown";
  if (count === 1) return "1";
  if (count === 2) return "2";
  if (count <= 4) return "3-4";
  if (count <= 8) return "5-8";
  return "9+";
}

function includesAny(value: string, terms: string[]) {
  const haystack = value.toLowerCase();
  return terms.some((term) => haystack.includes(term.toLowerCase()));
}

function mapDistance(value: unknown) {
  const run = lower(value);
  if (includesAny(run, ["under 5m"])) return "Local <5m";
  if (includesAny(run, ["5-10m"])) return "Short 5-10m";
  if (includesAny(run, ["10-35m"])) return "Medium 10-35m";
  if (includesAny(run, ["35-70m"])) return "Long 35-70m";
  if (includesAny(run, ["70-100m", "100m+"])) return "Very long 70-100m";

  const metres = Number.parseFloat(run.replace(/[^0-9.]/g, ""));
  if (Number.isFinite(metres) && metres > 0) {
    if (metres < 5) return "Local <5m";
    if (metres <= 10) return "Short 5-10m";
    if (metres <= 35) return "Medium 10-35m";
    if (metres <= 70) return "Long 35-70m";
    return "Very long 70-100m";
  }

  return "Unknown";
}

function ucBlobFromBrief(roomModel: Record<string, unknown>) {
  return [
    roomModel.ucPurpose,
    roomModel.unifiedCommunicationsRequirement,
    list(roomModel.conferencingPlatform).join(" "),
    list(roomModel.cameraNeeds).join(" "),
    list(roomModel.cameraRouting).join(" "),
    list(roomModel.microphoneNeeds).join(" "),
    list(roomModel.microphoneConnections).join(" "),
  ].flatMap(affirmativePeripheralAnswers).map(lower).join(" ");
}

function answerValues(answers: Record<string, unknown> | undefined, id: string): string[] {
  const value = answers?.[id];
  if (Array.isArray(value)) return value.map((item) => text(item)).filter(Boolean);
  const single = text(value);
  return single ? [single] : [];
}

function answerIncludes(answers: Record<string, unknown> | undefined, id: string, value: string): boolean {
  return answerValues(answers, id).includes(value);
}

/** Structured video-wall intent from question IDs/options, with prose only as a negation-safe fallback. */
function structuredVideoWall(roomModel: Record<string, unknown>, answers?: Record<string, unknown>): boolean {
  if (answerValues(answers, "primary-display").some((value) => value === "lcd-video-wall" || value === "led-video-wall")) return true;
  if (answerIncludes(answers, "display-behaviour", "video-wall-or-processor-feed")) return true;
  if (answerIncludes(answers, "displays", "video-wall-output")) return true;
  if (answerValues(answers, "video-wall-technology").some((value) => value && !/^unknown/.test(value))) return true;
  const affirmative = affirmativeRequirementText([
    roomModel.outcome,
    roomModel.displayBehaviour,
    roomModel.videoWallRequirement,
    roomModel.primaryDisplayArrangement,
  ]).toLowerCase();
  return /\bvideo[ -]?wall\b|\bwall processor\b|\bsignage\b|\bled wall\b|\blcd wall\b/.test(affirmative);
}

/** Structured AV-over-IP intent; an explicit local/no-network answer always wins. */
function structuredAvOverIp(roomModel: Record<string, unknown>, answers?: Record<string, unknown>): boolean {
  if (discoveryNetworkDistributionExcluded(roomModel)) return false;
  const path = answerValues(answers, "network-path");
  if (path.some((value) => ["corporate-av-vlan", "dedicated-av-lan", "unknown-network-path"].includes(value))) return true;
  if (answerValues(answers, "avoip-profile").some((value) => value && !/^unknown/.test(value))) return true;
  return discoveryNetworkDistributionRequested(roomModel);
}

function structuredMultiview(roomModel: Record<string, unknown>, answers?: Record<string, unknown>): boolean {
  if (answerIncludes(answers, "display-behaviour", "multiview-on-one-output")) return true;
  if (answerIncludes(answers, "avoip-profile", "multiview-avoip")) return true;
  if (answerValues(answers, "multiview-destination").some((value) => value && !/^unknown|not yet confirmed/i.test(value))) return true;
  if (answerValues(answers, "multiview-operation").some((value) => value && !/^unknown|not yet confirmed/i.test(value))) return true;
  const requirement = affirmativeRequirementText([roomModel.multiviewRequirement]).toLowerCase();
  return /\brequired\b/.test(requirement);
}

function technicalRequirementFromBrief(roomModel: Record<string, unknown>, answers?: Record<string, unknown>) {
  const outcome = affirmativeRequirementText([roomModel.outcome]).toLowerCase();
  const devices = affirmativeRequirementText([roomModel.devices, roomModel.sourceTypes, roomModel.fixedRoomDevices, roomModel.visitorByodDevices]).toLowerCase();
  const displays = affirmativeRequirementText([roomModel.displayBehaviour, roomModel.primaryDisplayArrangement, roomModel.displayArrangement]).toLowerCase();
  const roomType = affirmativeRequirementText([roomModel.roomType, roomModel.application, roomModel.applicationType]).toLowerCase();
  const avoipProfile = affirmativeRequirementText([roomModel.avoipProfile, roomModel.avoipSeriesHint]).toLowerCase();
  const uc = ucBlobFromBrief(roomModel);

  if (!discoveryNetworkDistributionExcluded(roomModel) && (structuredAvOverIp(roomModel, answers) || includesAny(avoipProfile + roomType, ["av-over-ip", "av over ip", "networkhd"]))) return "Distribute AV over network";
  if (structuredMultiview(roomModel, answers) || includesAny(displays, ["multiview", "several sources on one output"])) return "Create multiview layout";
  if (structuredVideoWall(roomModel, answers)) return "Build LCD video wall";
  if (includesAny(outcome + devices + uc, ["capture", "stream", "record", "ndi camera", "ndi / network"])) return "Bring NDI camera into AV system";
  if (includesAny(outcome + roomType, ["route", "several displays", "multi-zone", "sports bar", "hospitality"])) return "Route sources to multiple displays";
  if (includesAny(displays, ["different content", "independent routing"])) return "Route sources to multiple displays";
  if (includesAny(devices, ["wireless presentation", "wireless inputs"])) return "Wireless presentation";
  if (includesAny(outcome + devices + uc, ["meeting", "teams", "zoom", "uc", "mtr", "camera", "microphone", "speakerphone", "byod", "byom", "video conferencing", "conferencing"])) return "BYOD / UC conferencing";
  if (includesAny(devices, ["usb-c", "usb c"])) return "Connect USB-C laptop";
  return "";
}

function productPathFromRequirement(requirement: string, roomModel: Record<string, unknown>, answers?: Record<string, unknown>) {
  const uc = ucBlobFromBrief(roomModel);
  const blob = affirmativeRequirementText([
    requirement,
    roomModel.roomType,
    roomModel.application,
    roomModel.displayBehaviour,
    roomModel.usbOwnership,
    roomModel.audioPath,
    roomModel.avoipProfile,
    roomModel.avoipSeriesHint,
    roomModel.devices,
    uc,
  ]).toLowerCase();

  if (structuredVideoWall(roomModel, answers) || includesAny(blob, ["video wall", "signage", "wall processor"])) return "Video wall";
  if (includesAny(blob, ["ndi", "camera", "capture", "stream"])) return "NDI / camera";
  if (!discoveryNetworkDistributionExcluded(roomModel) && (structuredAvOverIp(roomModel, answers) || includesAny(blob, ["distribute av over network", "av-over-ip", "av over ip", "avoip", "networkhd"]))) return "AVoIP";
  if (includesAny(blob, ["multi-zone", "several displays", "route", "distributed"])) return "Matrix / routing";
  if (includesAny(blob, ["wireless", "casting", "airplay", "miracast"])) return "Wireless presentation";
  if (includesAny(blob, ["uc", "meeting", "teams", "zoom", "mtr", "byod", "byom", "microphone", "speakerphone"])) return "UC / conferencing";
  if (includesAny(blob, ["long", "hdbaset", "extension"])) return "HDBaseT extender";
  return "Presentation switcher";
}

function technologyTypeFromPath(path: string) {
  const normalisedPath = path.toLowerCase();
  if (normalisedPath.includes("avoip")) return "AVoIP";
  if (normalisedPath.includes("matrix")) return "Matrix";
  if (normalisedPath.includes("uc")) return "Unified Comms";
  if (normalisedPath.includes("extender")) return "Extender / HDBaseT";
  if (normalisedPath.includes("camera")) return "Camera / Capture";
  if (normalisedPath.includes("video wall")) return "Video Wall / Multiview";
  return "Core hardware first";
}


function resolutionFromBrief(roomModel: Record<string, unknown>) {
  const signal = lower(roomModel.signalStandard ?? roomModel.signalStandardSummary);
  const tags = list(roomModel.downstreamQualityTags).join(" ").toLowerCase();
  const quality = `${signal} ${tags}`;

  // Only an explicit full-chroma answer asks for 4:4:4. The premium answer is
  // an HDR / HDCP demand on top of 4K60 — 10-bit HDR fits an 18Gbps path, so
  // mapping it to 4:4:4 would hide every 4K60 switcher that does not spell
  // chroma out, which is most of the catalogue.
  if (includesAny(quality, ["4:4:4", "4 4 4", "12g"])) return "4K60 4:4:4";
  if (signal.includes("4k60") || signal.includes("standard 4k")) return "4K60";
  if (signal.includes("1080p")) return "1080p";
  return "Unknown";
}

/**
 * Multiview is asked for in its own question (where the composed picture must
 * appear, and how it operates) as well as in the display-behaviour answer. The
 * dedicated answers are the ones the selector used to ignore: a rep who said
 * "multiview on the LCD wall and the confidence monitor" got the same shortlist
 * as a room that never mentioned composition.
 */
function multiviewRequested(roomModel: Record<string, unknown>) {
  if (/\brequired\b/.test(lower(roomModel.multiviewRequirement))) return true;
  const answers = [...list(roomModel.multiviewDestinations), ...list(roomModel.multiviewOperation)];
  return answers.some((answer) => !/not yet confirmed|^unknown\b/i.test(answer));
}

/**
 * Microphone feeds the room has to serve, as the floor of the band the rep
 * answered. The question counts "feeds or pickup zones" and the bands are
 * ceilings, so a 5–8 answer is five feeds until a survey says otherwise.
 */
function microphoneFeedsFromBrief(roomModel: Record<string, unknown>, count?: DiscoveryCount) {
  if (count) {
    if (count.source === "conflict" || count.source === "missing") return "";
    if (count.count !== null) return String(count.count);
  }
  const raw = lower(roomModel.microphoneCount);
  if (!raw || /not yet confirmed|unknown/.test(raw)) return "";
  if (/^one\b/.test(raw)) return "1";
  const plus = raw.match(/(\d+)\s*\+/);
  if (plus) return plus[1];
  const band = raw.match(/(\d+)\s*(?:[-–—]|to)\s*\d+/);
  if (band) return band[1];
  const single = raw.match(/\d+/);
  return single ? single[0] : "";
}

function signalStandardAssumptions(roomModel: Record<string, unknown>) {
  const signal = lower(roomModel.signalStandard ?? roomModel.signalStandardSummary);
  const tags = list(roomModel.downstreamQualityTags);

  // The question's premium answer reads "4K60 HDR / HDCP-sensitive", so the
  // bandwidth and protection checks hang off HDR/HDCP rather than off a
  // "hdr10" spelling no option prints — that branch never fired.
  if (includesAny(signal, ["hdr", "hdcp"])) {
    return [
      ...tags,
      "Validate HDMI bandwidth / 18Gbps-class or better",
      "Validate HDCP 2.2/2.3",
      "Validate EDID management",
      "Validate display HDR capability",
    ];
  }

  return tags;
}

function buildDecisionEvidence(
  state: Record<string, unknown>,
  meta: { missingItems: string[] },
  roomModel: Record<string, unknown>,
  answers?: Record<string, unknown>,
): DiscoveryDecisionEvidence[] {
  const entries: DiscoveryDecisionEvidence[] = [];
  const add = (field: string, value: unknown, source: DiscoveryDecisionEvidence["source"], reason?: string) => {
    const cleanValue = text(value);
    const unknownValue = !cleanValue || /^(unknown|not confirmed|not yet confirmed|not selected)$/i.test(cleanValue);
    entries.push({
      field,
      value: cleanValue || "Unknown",
      state: unknownValue ? "unknown" : source === "workflow-inference" ? "inferred" : "confirmed",
      source,
      confidence: unknownValue ? "low" : source === "customer" ? "high" : source === "topology" ? "medium" : "low",
      ...(reason ? { reason } : {}),
    });
  };

  add("application", roomModel.applicationType, "customer");
  add("source-count", roomModel.sourceCount, "customer");
  add("display-count", roomModel.displayCount, "customer");
  const counts = resolveDiscoveryExactCounts({ answers, roomModel });
  for (const key of ["sources", "displays", "microphones", "seats"] as const) {
    const count = counts.counts[key];
    const isExact = count.source === "exact";
    entries.push({
      field: `${key}-count-exact`,
      value: count.count !== null ? String(count.count) : count.label,
      state: isExact ? "confirmed" : count.count === null ? "unknown" : "inferred",
      source: "customer",
      confidence: isExact ? "high" : "low",
      ...(isExact ? {} : { reason: "Derived from the captured band or legacy value; confirm before treating as exact." }),
    });
  }
  for (const conflict of counts.conflicts) {
    entries.push({
      field: "count-conflict",
      value: conflict,
      state: "conflict",
      source: "customer",
      confidence: "low",
      reason: "Extracted counts disagree; ask the rep to confirm before sizing or quoting.",
    });
  }
  add("cable-run", roomModel.longestRun, "topology");
  add("resolution", roomModel.resolutionRequirement, "customer");
  add("usb", roomModel.usbTransport, "customer");
  add("audio", roomModel.audioPath, "customer");
  add("network", roomModel.networkAvailability, "customer");
  add("architecture", roomModel.inferredArchitectureDirection, "workflow-inference", "Derived from captured requirements; validate before quoting.");

  if (meta.missingItems.length) {
    entries.push({
      field: "missing-information",
      value: meta.missingItems.join("; "),
      state: "unknown",
      source: "system",
      confidence: "low",
      reason: "Unresolved or explicitly unknown inputs prevent a confirmed design decision.",
    });
  }

  return entries;
}

function summarizeDecisionIntegrity(evidence: DiscoveryDecisionEvidence[]) {
  const conflicts = evidence.filter((item) => item.state === "conflict").length;
  const unknowns = evidence.filter((item) => item.state === "unknown").length;
  const inferred = evidence.filter((item) => item.state === "inferred").length;
  return {
    status: conflicts ? "conflict" : unknowns ? "review" : inferred ? "inferred" : "confirmed",
    unknownCount: unknowns,
    inferredCount: inferred,
    conflictCount: conflicts,
    canQuote: conflicts === 0 && unknowns === 0,
  };
}

function quoteSafetyStatus(missingItems: string[]): StoredQuoteSafetyStatus {
  if (missingItems.length >= 3) return "do-not-quote-yet";
  if (missingItems.length > 0) return "validate-before-quote";
  return "quote-ready";
}

function nextQuestionFromMissingItems(missingItems: string[]) {
  const firstMissing = missingItems[0];
  if (!firstMissing) return "Can we confirm final product quantities, accessories and install constraints before quote?";
  return `Can we confirm ${firstMissing.toLowerCase()}?`;
}

function sourceConnectorFromDevices(devices: string[], roomModel: Record<string, unknown>) {
  const blob = devices.join(" ").toLowerCase();
  if (!discoveryNetworkDistributionExcluded(roomModel) && (blob.includes("ndi") || blob.includes("network"))) return "RJ45 / network";
  if (blob.includes("hdmi")) return "HDMI";
  if (blob.includes("usb-c")) return "USB-C";

  const cameraNeeds = list(roomModel.cameraNeeds).join(" ").toLowerCase();
  if (includesAny(cameraNeeds, ["ndi", "network"])) return "RJ45 / network";
  if (includesAny(cameraNeeds, ["usb"])) return "USB-A";
  if (includesAny(cameraNeeds, ["hdmi"])) return "HDMI";

  return "Unknown";
}

function usbFromBrief(roomModel: Record<string, unknown>) {
  if (discoveryUsbTransportExcluded(roomModel)) return "No USB";
  const blob = [
    roomModel.usbOwnership,
    roomModel.usbTopologyRisk,
    list(roomModel.usbNeeds).join(" "),
    list(roomModel.devices).join(" "),
    ucBlobFromBrief(roomModel),
  ].join(" ").toLowerCase();

  if (includesAny(blob, ["usb 3", "high bandwidth", "high-bandwidth"])) return "USB 3.x required";
  if (includesAny(blob, ["touch or interactive usb", "touch return"])) return "Touch return";
  if (includesAny(blob, ["camera", "speakerphone", "microphone", "byod", "byom", "user laptop", "switchable"])) return "USB camera";
  if (includesAny(blob, ["room host", "room pc", "usb 2"])) return "USB 2.0 enough";
  return "Unknown";
}

function audioFromBrief(roomModel: Record<string, unknown>) {
  const scope = list(roomModel.audioNeeds).map(lower);
  if (!scope.length && roomModel.audioPath) scope.push(lower(roomModel.audioPath));
  if (scope.some((value) => ["no-room-audio", "no separate room sound"].includes(value)) ||
      (scope.length > 0 && scope.every((value) => ["display-audio", "display audio", "the screens' own speakers", "from the screens' own speakers"].includes(value.replace(/[’‘]/g, "'"))))) {
    return "No audio requirement";
  }
  const blob = [
    roomModel.audioPath,
    list(roomModel.audioNeeds).join(" "),
    list(roomModel.microphoneConnections).join(" "),
    list(roomModel.devices).join(" "),
  ].join(" ").toLowerCase();
  if (includesAny(blob, ["dante", "aes67", "reach other rooms", "network audio", "networked audio"])) return "Dante / AES67";
  if (includesAny(blob, ["pull sound out", "de-embed", "deembed"])) return "Audio de-embed";
  if (includesAny(blob, ["amp-2210", "100v", "speaker"])) return "Amplifier / speakers";
  if (includesAny(blob, ["soundbar", "apo-vx20", "apo-210", "microphone", "conferencing"])) return "Mic / speakerphone";
  if (includesAny(blob, ["dsp"])) return "DSP integration";
  if (includesAny(blob, ["display audio"])) return "No audio requirement";
  return "Unknown";
}

function processingFromBrief(roomModel: Record<string, unknown>, answers?: Record<string, unknown>) {
  const blob = affirmativeRequirementText([roomModel.outcome, roomModel.displayBehaviour, roomModel.processingRequirement]).toLowerCase();
  const avoip = affirmativeRequirementText([roomModel.roomType, roomModel.avoipProfile, roomModel.avoipSeriesHint]).toLowerCase();
  if (structuredVideoWall(roomModel, answers) || includesAny(blob, ["video wall", "wall processor"])) return "Video wall processing";
  if (includesAny(blob, ["multiview"]) || structuredMultiview(roomModel, answers) || multiviewRequested(roomModel)) return "Multiview";
  if (!discoveryNetworkDistributionExcluded(roomModel) && (structuredAvOverIp(roomModel, answers) || includesAny(avoip, ["av-over-ip", "av over ip", "networkhd"]))) return "AVoIP routing";
  if (includesAny(blob, ["same content"])) return "No processing";
  if (includesAny(blob, ["different content", "source per display"])) return "Matrix / routing";
  return "No processing";
}

function inputCountFromBrief(value: unknown, count?: DiscoveryCount) {
  if (count) {
    if (count.source === "conflict" || count.source === "missing") return "Unknown";
    if ((count.source === "exact" || count.source === "derived") && count.exact !== undefined) return String(count.exact);
  }
  const sourceCount = lower(count?.label ?? value);
  if (includesAny(sourceCount, ["9+"])) return "9+";
  if (includesAny(sourceCount, ["5-8", "5–8"])) return "5-8";
  if (includesAny(sourceCount, ["2-4", "2–4", "3-4", "3–4"])) return "3-4";
  if (includesAny(sourceCount, ["2 source", "2 sources"])) return "2";
  if (includesAny(sourceCount, ["1 source"])) return "1";
  return "Unknown";
}

function outputCountFromBrief(value: unknown, count?: DiscoveryCount) {
  if (count) {
    if (count.source === "conflict" || count.source === "missing") return "Unknown";
    if ((count.source === "exact" || count.source === "derived") && count.exact !== undefined) return String(count.exact);
  }
  const displayCount = lower(count?.label ?? value);
  if (includesAny(displayCount, ["9+"])) return "9+";
  if (includesAny(displayCount, ["3-8", "3–8", "3-4", "3–4"])) return "3-4";
  if (includesAny(displayCount, ["2 display", "2 displays"])) return "2";
  if (includesAny(displayCount, ["1 display"])) return "1";
  return "Unknown";
}

function networkFromBrief(roomModel: Record<string, unknown>) {
  if (discoveryNetworkDistributionExcluded(roomModel)) return "No AV network";
  if (roomModel.networkPathSelection === "dedicated-av-lan") return "Dedicated AV network";
  if (roomModel.networkPathSelection === "corporate-av-vlan") return "Existing LAN";
  const blob = [roomModel.network, roomModel.avoipProfile, roomModel.avoipSeriesHint].map(lower).join(" ");
  if (includesAny(blob, ["10gb", "10g", "networkhd 600", "sdvoe"])) return "10G network";
  if (includesAny(blob, ["dedicated av", "dedicated-av", "assume dedicated"])) return "Dedicated AV network";
  if (includesAny(blob, ["managed", "customer network", "existing network", "network available"])) return "Existing LAN";
  return "Unknown";
}

function controlFromBrief(roomModel: Record<string, unknown>) {
  const control = list(roomModel.controlNeeds).join(" ").toLowerCase();
  if (includesAny(control, ["no-user-control", "no user control needed"])) return "No control";
  if (includesAny(control, ["third-party", "third party"])) return "Third-party control";
  if (includesAny(control, ["software", "app control", "browser", "desktop application", "mobile app"])) return "Web UI";
  if (includesAny(control, ["touch panel", "room control"])) return "Touch panel";
  if (includesAny(control, ["remote", "front panel"])) return "IR";
  if (includesAny(control, ["simple", "automatic"])) return "No control";
  return "Unknown";
}

export function legacyStateToDiscoveryAnswers(state: Record<string, unknown>): DiscoveryAnswers {
  const answers: DiscoveryAnswers = {};
  const outcome = text(state.outcome);
  if (outcome) answers.opportunity = outcome;
  const roomType = text(state.roomType);
  if (roomType) answers.scale = roomType;
  const devices = list(state.devices);
  if (devices.length) {
    answers.sources = countBand(devices.filter((item) => !/microphone|speaker|camera/i.test(item) || /ndi|ptz/i.test(item)).length);
    answers["source-device-workflows"] = devices.map(String);
  }
  const tags = list(state.technicalTags);
  if (tags.length) answers["source-connection"] = tags.map(String);
  const displayCount = text(state.displayCount);
  if (displayCount) answers.displays = displayCount;
  const displayBehaviour = text(state.displayBehaviour);
  if (displayBehaviour) {
    if (DISPLAYS_TOKENS.has(displayBehaviour)) {
      // The value is a displays-side token (count value or label), not a
      // behaviour description — the forward-writer only stored it here when
      // the behaviour question was never answered. Divert it to the displays
      // answer if still empty instead of corrupting display-behaviour.
      if (!answers.displays) answers.displays = displayBehaviour;
    } else {
      answers["display-behaviour"] = displayBehaviour;
    }
  }
  const cableRun = text(state.cableRun);
  if (cableRun) answers["locations-connections"] = cableRun;
  const controlNeeds = list(state.controlNeeds);
  if (controlNeeds.length) answers.control = controlNeeds.map(String);
  const network = text(state.network);
  if (network && !answers["locations-connections"]) answers["locations-connections"] = network;
  return answers;
}

export function legacyStateToDiscoveryNotes(state: Record<string, unknown>): DiscoveryNotes {
  const notes: DiscoveryNotes = {};
  const customerNotes = text(state.notes);
  if (customerNotes) notes.opportunity = customerNotes;
  return notes;
}

export function applicationFromLegacyState(state: Record<string, unknown>): string {
  const blob = affirmativeRequirementText([state.outcome, state.roomType]).toLowerCase();
  if (includesAny(blob, ["video wall", "signage", "led wall", "wall processor"])) return "video-wall";
  if (includesAny(blob, ["distributed", "many rooms", "campus", "networkhd"])) return "av-over-ip";
  if (includesAny(blob, ["classroom", "teaching", "lecture"])) return "classroom";
  if (includesAny(blob, ["bar", "hospitality", "venue", "sports"])) return "hospitality";
  if (includesAny(blob, ["meeting", "boardroom", "teams", "zoom"])) return "meeting-room";
  return "not-sure";
}

export function buildDiscoveryBriefFromState(
  state: Record<string, unknown>,
  meta: {
    designDirection: string;
    confidence: string;
    missingItems: string[];
    capturedPercent: number;
    returnRoute?: string;
  },
): StoredDiscoveryBrief {
  const devices = list(state.devices);
  const technicalTags = list(state.technicalTags);
  const timestamp = nowIso();
  const resolutionRequirement = resolutionFromBrief(state);
  const usbTransport = usbFromBrief(state);
  const audioPath = audioFromBrief(state);
  const discoveryAnswers = legacyStateToDiscoveryAnswers(state);
  const discoveryAnswersRecord = discoveryAnswers as Record<string, unknown>;
  const processing = processingFromBrief(state, discoveryAnswersRecord);
  const status = quoteSafetyStatus(meta.missingItems);
  const nextBestQuestion = nextQuestionFromMissingItems(meta.missingItems);
  const discoveryNotes = legacyStateToDiscoveryNotes(state);
  const selectedApplication = applicationFromLegacyState(state);
  const questions = resolveDiscovery(discoveryAnswers, { application: selectedApplication }).questions;
  const integrity = evaluateDiscoveryDecisionIntegrity(questions, discoveryAnswers, discoveryNotes);
  const topologyCandidate = state.topology ?? state.projectTopology;
  const structuredTopology = projectTopologyHasContent(topologyCandidate)
    ? normaliseProjectTopology(topologyCandidate)
    : undefined;
  const distanceSummary = structuredTopology ? projectTopologyDistanceSummary(structuredTopology) : undefined;
  const pointToPointDistance = Math.max(
    distanceSummary?.localPatchMaxMetres ?? 0,
    distanceSummary?.endpointRouteMaxMetres ?? 0,
  ) || undefined;

  const legacyAffirmative = affirmativeRequirementText([state.outcome, state.displayBehaviour]).toLowerCase();
  const legacyWall = structuredVideoWall({ outcome: state.outcome, displayBehaviour: state.displayBehaviour }, discoveryAnswersRecord)
    || /\bmultiview\b/.test(legacyAffirmative);
  const roomModel = {
    ...state,
    customerWording: text(state.notes, text(state.outcome, "Customer outcome not captured yet")),
    applicationType: text(state.outcome, "Not confirmed"),
    sourceTypes: devices,
    sourceLocations: list(state.locations),
    sourceConnections: technicalTags,
    sourceCount: countBand(devices.filter((item) => !/microphone|speaker|camera/i.test(item) || /ndi|ptz/i.test(item)).length),
    displayCount: text(state.displayCount, "Unknown"),
    displays: text(state.displayBehaviour, "Not confirmed"),
    longestRun: structuredTopology
      ? pointToPointDistance === undefined ? "Unknown" : `${pointToPointDistance} metres`
      : text(state.cableRun, "Unknown"),
    distanceInfrastructureNotes: structuredTopology
      ? distanceSummary?.infrastructureMaxMetres === undefined ? "Unknown" : `${distanceSummary.infrastructureMaxMetres} metres`
      : text(state.cableRun, "Unknown"),
    distanceBasis: structuredTopology ? "structured topology" : "inferred from legacy cableRun",
    resolutionRequirement,
    usbNeeds: [usbTransport].filter(Boolean),
    usbTransport,
    audioNeeds: [audioPath].filter(Boolean),
    audioPath,
    processingNeeds: [processing].filter(Boolean),
    processingRequirement: processing,
    controlNeeds: list(state.controlNeeds),
    networkAvailability: text(state.network, "Unknown"),
    videoWallRequirement: legacyWall
      ? text(state.displayBehaviour, text(state.outcome, "Video wall or multiview requirement detected"))
      : "Not indicated",
    budgetStyle: "Not confirmed",
    designDirection: meta.designDirection,
    inferredArchitectureDirection: meta.designDirection,
    nextBestQuestion,
    quoteSafetyStatus: integrity.canProceedToRecommendation ? status : "do-not-quote-yet",
    missingInformation: Array.from(new Set([
      ...meta.missingItems,
      // Each item names the question it is about before asking for the answer:
      // a follow-up sentence alone leaves a rep unable to tell which captured
      // answer is the one still missing.
      ...integrity.issues.map((issue) => `${issue.title} — ${issue.followUpQuestion}`),
    ])),
  };

  const exactCountsResult = resolveDiscoveryExactCounts({
    answers: discoveryAnswersRecord,
    roomModel,
  });
  const countConflicts = exactCountsResult.conflicts;
  const roomModelWithCounts = {
    ...roomModel,
    exactCounts: exactCountsResult.counts,
    countConflicts,
    missingInformation: Array.from(new Set([...(roomModel.missingInformation ?? []), ...countConflicts])),
    nextBestQuestion: countConflicts[0] ?? roomModel.nextBestQuestion,
    quoteSafetyStatus: countConflicts.length ? "do-not-quote-yet" as const : roomModel.quoteSafetyStatus,
  };

  const brief: StoredDiscoveryBrief = {
    savedAt: timestamp,
    topology: structuredTopology,
    roomModel: roomModelWithCounts,
    inference: {
      architecture: meta.designDirection,
      summary: `${text(state.roomType, "Room")} / ${text(state.outcome, "Customer outcome")}. ${meta.designDirection}.`,
      confidence: meta.confidence,
      missing: meta.missingItems,
      risks: meta.missingItems,
      evidence: signalStandardAssumptions(roomModelWithCounts),
      quoteSafetyStatus: roomModelWithCounts.quoteSafetyStatus,
      nextBestQuestion: countConflicts[0] ?? nextBestQuestion,
      productDirection: [],
      avoid: [],
    },
    capturedPercent: meta.capturedPercent,
    returnRoute: meta.returnRoute ?? routeCatalogByKey.discovery.path,
    missingInformation: roomModelWithCounts.missingInformation,
    nextBestQuestion: roomModelWithCounts.nextBestQuestion,
    quoteSafetyStatus: roomModelWithCounts.quoteSafetyStatus,
  };

  const evidence = buildDecisionEvidence(state, meta, roomModelWithCounts, discoveryAnswersRecord);
  return {
    ...brief,
    roomModel: {
      ...roomModelWithCounts,
      decisionEvidence: evidence,
      decisionIntegrity: summarizeDecisionIntegrity(evidence),
    },
    recommendationEvidence: buildDiscoveryRecommendationEvidence(brief),
  };
}

export function writeLatestDiscoverySnapshot(snapshot: DiscoverySnapshot) {
  if (typeof window === "undefined") return;

  const project = getCurrentWorkflowProject(readProjectStore());
  const hasExplicitProjectIdentity =
    Object.prototype.hasOwnProperty.call(snapshot, "projectId") ||
    Object.prototype.hasOwnProperty.call(snapshot, "projectName");

  const payload = {
    ...snapshot,
    projectId: hasExplicitProjectIdentity ? snapshot.projectId : project?.id,
    projectName: hasExplicitProjectIdentity ? snapshot.projectName : project?.name,
    savedAt: nowIso(),
  };

  window.localStorage.setItem(DISCOVERY_SNAPSHOT_KEY, JSON.stringify(payload));
  window.localStorage.setItem(DISCOVERY_BRIEF_KEY, JSON.stringify(payload.brief));
  window.dispatchEvent(new CustomEvent("wingman:discovery-handoff-updated"));
}

function normalizedIdentity(value: unknown) {
  return String(value ?? "").trim().toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function discoveryIdentity(snapshot: DiscoverySnapshot) {
  const state = asRecord(snapshot.state);
  const roomModel = asRecord(snapshot.brief?.roomModel);
  return [
    snapshot.projectName,
    state.clientName,
    state.siteName,
    roomModel.customer,
    roomModel.customerName,
    roomModel.companyName,
    roomModel.site,
    roomModel.siteName,
  ].map(normalizedIdentity).filter(Boolean);
}

/** Resolve only a project with evidence that it owns this exact Discovery. */
export function resolveDiscoverySnapshotProject(
  snapshot: DiscoverySnapshot | null,
  store: ProjectStoreSnapshot = readProjectStore(),
): StoredProject | null {
  if (!snapshot) return null;
  if (snapshot.projectId) {
    return store.projects.find((project) => project.id === snapshot.projectId) ?? null;
  }

  const identities = discoveryIdentity(snapshot);
  if (!identities.length) return null;

  const matches = store.projects.filter((project) => {
    const projectSnapshot: DiscoverySnapshot = {
      activeStepIndex: 0,
      state: {},
      brief: project.discoveryBrief ?? {},
      projectName: project.name,
      savedAt: "",
    };
    const projectIdentities = discoveryIdentity(projectSnapshot);
    return identities.some((identity) => projectIdentities.includes(identity));
  });

  return matches.length === 1 ? matches[0] : null;
}

export function clearLatestDiscoverySnapshot() {
  if (typeof window === "undefined") return;

  window.localStorage.removeItem(DISCOVERY_SNAPSHOT_KEY);
  window.localStorage.removeItem(DISCOVERY_BRIEF_KEY);
  window.dispatchEvent(new CustomEvent("wingman:discovery-handoff-updated"));
}

export function readLatestDiscoverySnapshot(): DiscoverySnapshot | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(DISCOVERY_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DiscoverySnapshot;
    if (!parsed || typeof parsed !== "object" || !parsed.brief) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readLatestDiscoveryBrief(): StoredDiscoveryBrief | null {
  if (typeof window === "undefined") return null;

  const snapshot = readLatestDiscoverySnapshot();
  const snapshotBrief = snapshot?.brief;
  const currentProject = getCurrentWorkflowProject(readProjectStore());
  const projectBrief = currentProject?.discoveryBrief;

  if (currentProject) {
    // A snapshot belongs to the active project only when it names that exact
    // project. An unattached draft or a snapshot naming another project must
    // never replace — or stand in for — the capture stored on this project.
    const snapshotNamesCurrentProject = Boolean(snapshot?.projectId) && snapshot?.projectId === currentProject.id;
    if (snapshotBrief && snapshotNamesCurrentProject) {
      const snapshotTime = Date.parse(snapshotBrief.savedAt ?? snapshot?.savedAt ?? "");
      const projectTime = Date.parse(projectBrief?.savedAt ?? "");
      if (!projectBrief || !Number.isFinite(projectTime) || (Number.isFinite(snapshotTime) && snapshotTime >= projectTime)) {
        return snapshotBrief;
      }
    }
    return projectBrief ?? null;
  }

  // With no saved project open, only an unattached draft can supply a brief.
  // A snapshot naming a project that is not here belongs to that missing
  // project, not to whatever page is now asking.
  if (snapshot) {
    return snapshot.projectId ? null : snapshotBrief ?? null;
  }

  try {
    const raw = window.localStorage.getItem(DISCOVERY_BRIEF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDiscoveryBrief;
    return parsed?.roomModel ? parsed : null;
  } catch {
    return null;
  }
}

export function discoveryBriefToFinderNeed(brief: StoredDiscoveryBrief | null): Partial<FinderNeedDraft> | null {
  if (!brief?.roomModel) return null;

  const roomModel = asRecord(brief.roomModel);
  const answers = brief.discoveryAnswers as Record<string, unknown> | undefined;
  const counts = resolveDiscoveryExactCounts({ answers, roomModel });
  const devices = list(roomModel.devices).length ? list(roomModel.devices) : list(roomModel.sourceTypes);
  const requirement = technicalRequirementFromBrief(roomModel, answers);
  const evidence = Array.isArray(roomModel.decisionEvidence) ? roomModel.decisionEvidence as DiscoveryDecisionEvidence[] : [];
  const hasUnresolvedEvidence =
    evidence.some((item) => item.state === "unknown" || item.state === "conflict") ||
    counts.conflicts.length > 0 ||
    brief.quoteSafetyStatus === "do-not-quote-yet";
  const productPath = hasUnresolvedEvidence ? "Needs confirmation before product path" : productPathFromRequirement(requirement, roomModel, answers);
  const usbRequirement = usbFromBrief(roomModel);
  const requiresUsb = usbRequirement !== "No USB" && usbRequirement !== "Unknown";

  return {
    // The Finder query box is an explicit product-text search. A customer brief is
    // deliberately not placed here: making every narrative word a filter is what
    // previously reduced a complete Discovery to zero results.
    query: "",
    technicalRequirement: hasUnresolvedEvidence ? "Requirements remain unresolved" : requirement,
    productPath,
    technologyType: technologyTypeFromPath(productPath),
    signalType: requiresUsb ? "HDMI + USB" : "HDMI video",
    sourceConnector: sourceConnectorFromDevices(devices, roomModel),
    displayConnector: "",
    inputs: inputCountFromBrief(roomModel.sourceCount, counts.counts.sources),
    outputs: outputCountFromBrief(roomModel.displayCount, counts.counts.displays),
    distance: mapDistance(roomModel.cableRun ?? roomModel.longestRun),
    resolution: resolutionFromBrief(roomModel),
    usb: usbRequirement,
    audio: audioFromBrief(roomModel),
    network: networkFromBrief(roomModel),
    processing: processingFromBrief(roomModel, answers),
    control: controlFromBrief(roomModel),
    microphones: microphoneFeedsFromBrief(roomModel, counts.counts.microphones),
    avoipProfile: discoveryNetworkDistributionExcluded(roomModel) ? "" : text(roomModel.avoipProfile),
    avoipSeriesHint: discoveryNetworkDistributionExcluded(roomModel) ? "" : text(roomModel.avoipSeriesHint),
  };
}
