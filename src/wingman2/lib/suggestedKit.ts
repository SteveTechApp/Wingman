/**
 * SuggestedKit — room-aware bundles built from documented WyreStorm
 * combinations and the same completeness audit used by systemBundler.
 *
 * Every SKU returned here is an active WyreStorm product. Project
 * infrastructure (switches, cables, speakers) is never emitted as a fake SKU.
 */
import type { StoredProductSelection, StoredDiscoveryBrief } from "../data/projectStore";
import { parseDiscoveryCount } from "./discoveryExactCounts";
import { discoverySourceDisplayCounts } from "./avoipSwitchSizing";
import {
  auditSolutionCombination,
  parseDistanceMetres,
  registeredSkuForCombination,
  solutionProductName,
  type CombinationAuditCategory,
} from "./wyrestormSolutionKnowledge";

// ─── Types ────────────────────────────────────────────────────────────────────

export type SuggestedKitProduct = {
  sku: string;
  name: string;
  role: string;
  quantity: number;
  reason: string;
};

export type SuggestedKit = {
  id: string;
  name: string;
  description: string;
  products: SuggestedKitProduct[];
  totalProducts: number;
  severity: "essential" | "recommended" | "optional";
  category: "signal-path" | "uc-completeness" | "audio" | "control" | "cable" | "complete-system";
  basedOn: string[];
};

export type MissingAccessory = {
  sku: string;
  name: string;
  reason: string;
  quantity?: number;
  severity: "blocker" | "warning";
  pairedWith?: string;
  category: string;
  /** False for a compatibility check that has no single SKU to add. */
  actionable?: boolean;
};

// ─── Room Model Helpers ───────────────────────────────────────────────────────

function roomRecord(brief: StoredDiscoveryBrief | null): Record<string, unknown> {
  return (brief?.roomModel ?? {}) as Record<string, unknown>;
}

function flattenValues(value: unknown, out: string[]): void {
  if (value == null) return;
  if (Array.isArray(value)) {
    value.forEach((item) => flattenValues(item, out));
    return;
  }
  if (typeof value === "object") {
    Object.values(value as Record<string, unknown>).forEach((item) => flattenValues(item, out));
    return;
  }
  out.push(String(value));
}

function fieldText(brief: StoredDiscoveryBrief | null, keys: string[]): string {
  const room = roomRecord(brief);
  const out: string[] = [];
  for (const key of keys) flattenValues(room[key], out);
  return out.join(" ").toLowerCase();
}

function roomText(brief: StoredDiscoveryBrief | null): string {
  if (!brief) return "";
  const out: string[] = [];
  flattenValues(brief.roomModel ?? {}, out);
  flattenValues(brief.discoveryAnswers ?? {}, out);
  if (Array.isArray(brief.missingInformation)) flattenValues(brief.missingInformation, out);
  return out.join(" ").toLowerCase();
}

function getRoomType(brief: StoredDiscoveryBrief | null): string {
  return fieldText(brief, ["application", "roomType", "spaceType", "outcome"]);
}

function getDisplayCount(brief: StoredDiscoveryBrief | null): number {
  const room = roomRecord(brief);
  return parseDiscoveryCount(room.displayCount) ?? parseDiscoveryCount(room.displays) ?? 0;
}

function getSourceCount(brief: StoredDiscoveryBrief | null): number {
  const room = roomRecord(brief);
  return parseDiscoveryCount(room.sourceCount) ?? parseDiscoveryCount(room.sources) ?? 0;
}

function hasUcRequirement(brief: StoredDiscoveryBrief | null): boolean {
  const explicit = fieldText(brief, ["ucPurpose", "unifiedCommunicationsRequirement", "unifiedCommunicationsSummary", "ucRequirement"]);
  return /teams|zoom|video.?conferenc|unified comm|byom/.test(explicit)
    || (/byod/.test(explicit) && /camera|microphone|meeting/.test(explicit));
}

function hasCameraRequirement(brief: StoredDiscoveryBrief | null): boolean {
  const room = roomRecord(brief);
  if (Array.isArray(room.cameraNeeds) && room.cameraNeeds.length > 0) return true;
  return /\b(?:camera|ptz|webcam|teams|zoom|video call|video conferenc\w*)\b/.test(roomText(brief));
}

function hasWirelessDongleRequirement(brief: StoredDiscoveryBrief | null): boolean {
  return /\b(?:apo-dg2|wireless dongle|casting dongle|dongle|press.to.share|wireless meetings?|wireless conferenc\w*)\b/.test(roomText(brief));
}

function hasMicExpansionRequirement(brief: StoredDiscoveryBrief | null): boolean {
  return /\b(?:ceiling mic\w*|extension mic\w*|add-on mic\w*|microphone coverage|large room|boardroom|multiple mic\w*|more mic\w*)\b/.test(roomText(brief));
}

function hasControlRequirement(brief: StoredDiscoveryBrief | null): boolean {
  const explicit = fieldText(brief, ["controlNeeds", "controlRequirement", "control"]);
  return /\b(?:touch|keypad|room control|control panel|control system|control flow)\b/.test(explicit);
}

function hasFlowControlRequirement(brief: StoredDiscoveryBrief | null): boolean {
  return /\b(?:control flow|synergy flow|flow control|syn-ctl-fl10|syn-tp10-b)\b/.test(`${fieldText(brief, ["controlNeeds", "controlRequirement"])} ${roomText(brief)}`);
}

function hasLongRunRequirement(brief: StoredDiscoveryBrief | null): boolean {
  const context = fieldText(brief, ["cableRun", "distance", "runLength", "displayLink"]);
  const distance = parseDistanceMetres(context) ?? parseDistanceMetres(roomText(brief));
  if (distance !== null && distance > 15) return true;
  return /\b(?:hdbaset|hdbt|remote display|distant display|distant projector|long run)\b/.test(roomText(brief));
}

function hasMultiviewRequirement(brief: StoredDiscoveryBrief | null): boolean {
  return /\b(?:multiview|multi-view|quad view|side by side|combined view)\b/.test(roomText(brief))
    || /\b(?:several|multiple|four|\d+)\s+sources?\b.*\b(?:one|single)\s+(?:output|display|screen)\b/.test(roomText(brief));
}

function addProduct(
  products: SuggestedKitProduct[],
  sku: string,
  quantity: number,
  role: string,
  reason: string,
): void {
  if (products.some((product) => product.sku === sku)) return;
  products.push({ sku, name: solutionProductName(sku), role, quantity, reason });
}

function finishKit(
  products: SuggestedKitProduct[],
  basedOn: string[],
  kit: Omit<SuggestedKit, "products" | "totalProducts" | "basedOn">,
): SuggestedKit | null {
  if (!products.length) return null;
  return {
    ...kit,
    products,
    totalProducts: products.reduce((sum, product) => sum + product.quantity, 0),
    basedOn,
  };
}

function addControlInterface(
  products: SuggestedKitProduct[],
  basedOn: string[],
  brief: StoredDiscoveryBrief | null,
  skus: string[],
): void {
  if (!hasControlRequirement(brief) || skus.some((sku) => /^SYN-/.test(sku))) return;
  if (hasFlowControlRequirement(brief)) {
    const controller = registeredSkuForCombination("synergy-flow-control", "controller");
    const touchpad = registeredSkuForCombination("synergy-flow-control", "touchpad");
    addProduct(products, controller, 1, "Synergy Control Flow central controller", "Provides the control processor for the requested room control workflow.");
    addProduct(products, touchpad, 1, "Synergy Flow touchpad", `Touch interface for Synergy Control Flow; requires ${controller}.`);
    basedOn.push("Room control requirement without a Synergy Control Flow pair");
    return;
  }
  addProduct(products, registeredSkuForCombination("synergy-standalone-touch"), 1, "Room touch controller", "Gives users a touch interface for source selection and room control when touch control is requested.");
  basedOn.push("Room control requirement without a touch controller");
}

function presentationCoreForBrief(brief: StoredDiscoveryBrief | null): { sku: string; role: string; reason: string } {
  if (getSourceCount(brief) >= 5) {
    return {
      sku: registeredSkuForCombination("sw-660-byod-wireless"),
      role: "Six-input presentation switcher",
      reason: "Accepts four HDMI and two USB-C sources for rooms with more than four wired sources, with dual HDMI outputs and multiview.",
    };
  }
  if (hasMultiviewRequirement(brief)) {
    return {
      sku: registeredSkuForCombination("sw-640l-byod-wireless"),
      role: "Presentation switcher with quad view",
      reason: "Combines up to four sources on one display and offers dual HDMI outputs with wired and wireless presentation.",
    };
  }
  return {
    sku: registeredSkuForCombination("sw-620-byod-wireless"),
    role: "Presentation switcher",
    reason: "Handles HDMI and USB-C laptop inputs with dual HDMI outputs, USB-C MST and wireless presentation.",
  };
}

function hasPresentationCore(skus: string[]): boolean {
  return skus.some((sku) => /^(?:SW-|MX-|APO-(?:VX20|210))/.test(sku));
}

function hasExtenderSet(skus: string[]): boolean {
  return skus.some((sku) => /^EX/.test(sku));
}

// ─── Kit Generation ───────────────────────────────────────────────────────────

/**
 * Generate suggested kits based on the room model and existing products.
 */
export function generateSuggestedKits(
  products: StoredProductSelection[],
  brief: StoredDiscoveryBrief | null,
): SuggestedKit[] {
  const kits: SuggestedKit[] = [];
  const selections = products ?? [];
  const skus = selections.map((product) => String(product.sku || "").toUpperCase());
  const roomType = getRoomType(brief);

  if (roomType.includes("meeting-room") || roomType.includes("meeting room") || roomType.includes("boardroom") || roomType.includes("huddle")) {
    const meetingKit = buildMeetingRoomKit(skus, brief);
    if (meetingKit) kits.push(meetingKit);
  }

  if (roomType.includes("classroom") || roomType.includes("teaching") || roomType.includes("lecture")) {
    const classroomKit = buildClassroomKit(skus, brief);
    if (classroomKit) kits.push(classroomKit);
  }

  if (hasUcRequirement(brief)) {
    const ucKit = buildUcKit(skus, brief);
    if (ucKit) kits.push(ucKit);
  }

  // Endpoint-based AVoIP gaps are completed even when the room type was not
  // labelled "distributed".
  const avoipKit = buildAvoipKit(selections, skus, brief);
  if (avoipKit) kits.push(avoipKit);

  if (roomType.includes("hospitality") || roomType.includes("bar") || roomType.includes("venue") || roomType.includes("retail")) {
    const hospitalityKit = buildHospitalityKit(skus, brief);
    if (hospitalityKit) kits.push(hospitalityKit);
  }

  const coveredSkus = new Set(kits.flatMap((kit) => kit.products.map((product) => product.sku)));
  const completeKit = buildCompleteSystemKit(selections, brief, coveredSkus);
  if (completeKit) kits.push(completeKit);

  return kits;
}

// ─── Specific Kit Builders ────────────────────────────────────────────────────

function buildMeetingRoomKit(skus: string[], brief: StoredDiscoveryBrief | null): SuggestedKit | null {
  const products: SuggestedKitProduct[] = [];
  const basedOn: string[] = ["Meeting room application"];

  if (!hasUcRequirement(brief) && !hasPresentationCore(skus)) {
    const core = presentationCoreForBrief(brief);
    addProduct(products, core.sku, 1, core.role, core.reason);
    basedOn.push("No presentation switcher in BOM");
    if (hasLongRunRequirement(brief) && !hasExtenderSet(skus)) {
      addProduct(
        products,
        registeredSkuForCombination("long-run-hdmi-extender"),
        1,
        "HDMI extender set for the distant display",
        "Carries the selected switcher's HDMI output to a remote display over HDBaseT 3.0; confirm cable grade and distance.",
      );
      basedOn.push("Distant display or HDBaseT run");
    }
  }

  if (!hasUcRequirement(brief)) addControlInterface(products, basedOn, brief, skus);

  return finishKit(products, basedOn, {
    id: "meeting-room-kit",
    name: "Meeting Room Essentials",
    description: "Core products for a complete meeting room presentation system.",
    severity: "recommended",
    category: "complete-system",
  });
}

function buildClassroomKit(skus: string[], brief: StoredDiscoveryBrief | null): SuggestedKit | null {
  const products: SuggestedKitProduct[] = [];
  const basedOn: string[] = ["Classroom / teaching application"];

  if (!hasUcRequirement(brief) && !hasPresentationCore(skus)) {
    if (hasLongRunRequirement(brief)) {
      const sources = getSourceCount(brief);
      if (sources >= 5) {
        addProduct(products, registeredSkuForCombination("mx-1007-hyb-matrix", "matrix"), 1, "Hybrid teaching-room matrix", "Switches up to ten sources (7 HDMI, 1 USB-C and 2 further inputs) and feeds local displays plus a remote HDBaseT 3.0 display.");
        addProduct(products, registeredSkuForCombination("mx-1007-hyb-matrix", "receiver"), 1, "HDBaseT 3.0 remote display receiver", "Receives the matrix HDBaseT 3.0 output at the distant display up to 100 m on Cat6A.");
        basedOn.push("Distant projector/display with five or more sources");
      } else if (sources >= 4) {
        addProduct(products, registeredSkuForCombination("mx-0403-h3-mst", "presentation switcher"), 1, "Conference switcher with HDBaseT 3.0 output", "Switches two HDMI and two USB-C sources to two local HDMI displays plus a remote HDBaseT 3.0 display.");
        addProduct(products, registeredSkuForCombination("mx-0403-h3-mst", "receiver"), 1, "HDBaseT 3.0 remote display receiver", "Receives the switcher HDBaseT 3.0 output at the distant display up to 100 m on Cat6A.");
        basedOn.push("Distant projector/display with four sources");
      } else if (sources >= 3) {
        addProduct(products, registeredSkuForCombination("synergy-sw130-hdbaset", "transmitter"), 1, "In-wall HDBaseT switching transmitter", "Selects two HDMI and one USB-C source at the wall and sends them to a distant display.");
        addProduct(products, registeredSkuForCombination("synergy-sw130-hdbaset", "receiver"), 1, "100m HDBaseT display receiver", "Completes the in-wall link up to 100 m with USB 2.0, audio and control.");
        basedOn.push("Distant projector/display with three sources");
      } else {
        addProduct(products, registeredSkuForCombination("synergy-sw120-hdbaset", "transmitter"), 1, "HDBaseT 3.0 switching transmitter", "Switches HDMI and USB-C sources for a distant classroom display.");
        addProduct(products, registeredSkuForCombination("synergy-sw120-hdbaset", "receiver"), 1, "HDBaseT 3.0 receiver", "Receives 4K60 4:4:4 video and USB up to 100 m on Cat6A.");
        basedOn.push("Distant projector/display with HDMI/USB-C sources");
      }
    } else {
      const core = presentationCoreForBrief(brief);
      addProduct(products, core.sku, 1, core.role, core.reason);
      basedOn.push("No presentation switcher in BOM");
    }
  }

  if (!hasUcRequirement(brief)) addControlInterface(products, basedOn, brief, skus);

  return finishKit(products, basedOn, {
    id: "classroom-kit",
    name: "Classroom Essentials",
    description: "Core products for a teaching space presentation system.",
    severity: "recommended",
    category: "complete-system",
  });
}

function buildUcKit(skus: string[], brief: StoredDiscoveryBrief | null): SuggestedKit | null {
  const products: SuggestedKitProduct[] = [];
  const basedOn: string[] = ["UC / conferencing requirement"];
  const hasApoCore = skus.some((sku) => /^APO-(?:VX20|210)/.test(sku));
  const hasVx20 = skus.some((sku) => /^APO-VX20-UC-V2$/.test(sku));
  const hasApo210 = skus.some((sku) => /^APO-210-UC$/.test(sku));

  if (!hasApoCore) {
    addProduct(
      products,
      registeredSkuForCombination("uc-vx20-all-in-one"),
      1,
      "UC video bar and room switcher",
      "Integrated camera, microphones, speakers and source switching for the conferencing room. Confirm room size and display path.",
    );
    basedOn.push("No Apollo UC device in BOM");
    if (hasWirelessDongleRequirement(brief)) {
      addProduct(products, registeredSkuForCombination("apo-dg2-wireless-dongle", "dongle"), 1, "Wireless casting dongle", "Adds button-based wireless sharing for compatible hosts; confirm dongle support for the room workflow.");
      basedOn.push("Wireless dongle or wireless meeting requirement");
    }
  } else {
    if (hasApo210 && hasCameraRequirement(brief) && !skus.some((sku) => /^CAM-/.test(sku))) {
      addProduct(products, registeredSkuForCombination("uc-apo-210", "camera"), 1, "Room PTZ camera", "APO-210-UC has a speaker and microphones but no built-in camera. Add a PTZ camera for the video-call requirement.");
      basedOn.push("APO-210-UC needs an external camera");
    }
    if (hasVx20 && hasMicExpansionRequirement(brief) && !skus.some((sku) => /^APO-(?:SKY|COM)-MIC$/.test(sku))) {
      const companionMic = registeredSkuForCombination("apollo-vx20-mics", "microphone");
      const micExtender = registeredSkuForCombination("apollo-vx20-mics", "extender");
      addProduct(products, companionMic, 1, "Ceiling companion microphone", `Extends Apollo room microphone pickup for rooms beyond the video bar's built-in coverage; up to five can be cascaded with ${micExtender}.`);
      addProduct(products, micExtender, 1, "Companion mic Cat6 extender", `Connects the companion mic to APO-VX20-UC-V2 over Cat6; confirm quantity and reach (up to 26 m total with five ${companionMic}).`);
      basedOn.push("Microphone coverage needs Apollo companion mics");
    }
    const wirelessDongle = registeredSkuForCombination("apo-dg2-wireless-dongle", "dongle");
    if (hasVx20 && hasWirelessDongleRequirement(brief) && !skus.some((sku) => sku === wirelessDongle)) {
      addProduct(products, wirelessDongle, 1, "Wireless casting dongle", "Adds button-based wireless sharing for compatible hosts; confirm dongle support.");
      basedOn.push("Wireless dongle or wireless meeting requirement");
    }
  }

  addControlInterface(products, basedOn, brief, skus);

  return finishKit(products, basedOn, {
    id: "uc-kit",
    name: "UC Conferencing Kit",
    description: "Products for a complete video conferencing setup using documented Apollo pairings.",
    severity: "essential",
    category: "uc-completeness",
  });
}

function isNhdSuggestionSku(sku: string): boolean {
  return /^NHD-/.test(sku.toUpperCase());
}

function buildAvoipKit(
  selections: StoredProductSelection[],
  skus: string[],
  brief: StoredDiscoveryBrief | null,
): SuggestedKit | null {
  if (!skus.some((sku) => /^NHD-(?:120|124|128|150|500|510|600|610)/.test(sku))) return null;
  const products: SuggestedKitProduct[] = [];
  const basedOn: string[] = ["NetworkHD endpoint selection"];
  const { sourceCount, displayCount } = discoverySourceDisplayCounts(brief);
  const issues = auditSolutionCombination(selections, { requirementText: roomText(brief), sourceCount, displayCount });
  for (const issue of issues) {
    if (!issue.suggestion || !isNhdSuggestionSku(issue.suggestion.sku)) continue;
    addProduct(
      products,
      issue.suggestion.sku,
      1,
      issue.category === "control" ? "NetworkHD controller" : "NetworkHD endpoint companion",
      issue.suggestion.reason,
    );
    if (!basedOn.includes(issue.message)) basedOn.push(issue.message);
  }
  return finishKit(products, basedOn, {
    id: "avoip-kit",
    name: "AVoIP Distribution Kit",
    description: "Missing NetworkHD controller or endpoint companions from documented 100, 500 or 600-series combinations. The PoE and port switch plan is shown in the complete system kit and missing accessory checks.",
    severity: "essential",
    category: "signal-path",
  });
}

function buildHospitalityKit(skus: string[], brief: StoredDiscoveryBrief | null): SuggestedKit | null {
  const products: SuggestedKitProduct[] = [];
  const basedOn: string[] = ["Hospitality / bar / venue application"];
  const hasRouting = skus.some((sku) => /^MX[V]?-|^NHD-|^SW-020/.test(sku));

  if (!hasRouting) {
    const displayCount = getDisplayCount(brief);
    if (displayCount >= 3 && displayCount <= 4) {
      addProduct(
        products,
        registeredSkuForCombination("matrix-mx0404-kit"),
        1,
        "4x4 HDBaseT matrix kit",
        "Routes sources to up to four displays (three HDBaseT zones with receivers included plus one HDMI output).",
      );
      basedOn.push("Three or four displays without routing");
    } else if (displayCount >= 5 && displayCount <= 8) {
      addProduct(
        products,
        registeredSkuForCombination("matrix-mx0808-kit-v2"),
        1,
        "8x8 HDBaseT matrix kit",
        "Routes up to eight sources to up to eight HDBaseT displays with receivers included and four mirrored outputs for extra screens.",
      );
      basedOn.push("Five to eight displays without routing");
    }
  }

  if (!hasUcRequirement(brief)) addControlInterface(products, basedOn, brief, skus);

  return finishKit(products, basedOn, {
    id: "hospitality-kit",
    name: "Hospitality Venue Kit",
    description: "Core products for hospitality TV distribution using active WyreStorm matrix kits and control.",
    severity: "recommended",
    category: "complete-system",
  });
}

function roleForCategory(category: CombinationAuditCategory): string {
  if (category === "uc-completeness") return "Required UC companion";
  if (category === "control") return "Required control companion";
  if (category === "network") return "AV-over-IP switch and uplinks";
  if (category === "audio") return "Recommended audio companion";
  return "Required signal-path companion";
}

function buildCompleteSystemKit(
  selections: StoredProductSelection[],
  brief: StoredDiscoveryBrief | null,
  coveredSkus: ReadonlySet<string>,
): SuggestedKit | null {
  const products: SuggestedKitProduct[] = [];
  const basedOn: string[] = ["Documented pairings and completeness checks"];
  const { sourceCount, displayCount } = discoverySourceDisplayCounts(brief);
  const issues = auditSolutionCombination(selections, { requirementText: roomText(brief), sourceCount, displayCount });
  let hasBlocker = false;

  for (const issue of issues) {
    if (!issue.suggestion) continue;
    if (coveredSkus.has(issue.suggestion.sku)) continue;
    if (issue.severity === "blocker") hasBlocker = true;
    addProduct(products, issue.suggestion.sku, issue.suggestion.quantity ?? 1, roleForCategory(issue.category), issue.suggestion.reason);
    if (!basedOn.includes(issue.message)) basedOn.push(issue.message);
  }

  return finishKit(products, basedOn, {
    id: "complete-system-kit",
    name: "Complete this system",
    description: "Missing companions from documented WyreStorm product combinations.",
    severity: hasBlocker ? "essential" : "recommended",
    category: "complete-system",
  });
}

// ─── Missing Accessory Detection ──────────────────────────────────────────────

/**
 * Detect missing accessories that would block a complete quote.
 */
export function detectMissingAccessories(
  products: StoredProductSelection[],
  brief: StoredDiscoveryBrief | null,
): MissingAccessory[] {
  const seen = new Set<string>();
  const accessories: MissingAccessory[] = [];
  const { sourceCount, displayCount } = discoverySourceDisplayCounts(brief);
  for (const issue of auditSolutionCombination(products, { requirementText: roomText(brief), sourceCount, displayCount })) {
    const add = issue.suggestion;
    const sku = add?.sku ?? issue.skus[0] ?? "CHECK";
    const key = `${sku}|${add?.pairedWith ?? ""}|${add ? "add" : issue.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    accessories.push({
      sku,
      name: add?.name ?? "Compatibility check",
      reason: add?.reason ?? issue.message,
      ...(add?.quantity && add.quantity > 1 ? { quantity: add.quantity } : {}),
      severity: issue.severity,
      ...(add?.pairedWith ? { pairedWith: add.pairedWith } : {}),
      category: issue.category,
      actionable: Boolean(add),
    });
  }
  return accessories;
}
