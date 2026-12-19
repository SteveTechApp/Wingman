import { matchPresentationProduct } from "./productFinderPresentation";
import type { FinderFeatureAnswers } from "./productFinderFeatures";
import { matchExtenderMode } from "../../lib/avExtenderModes";
import type { ProductSelectorDecision } from "../../lib/productSelectorEngine";
import { getFinderWorkflowQuestions, isFinderStrictWorkflowOption, isSplitterWorkflow, type FinderWorkflowOption } from "./productFinderWorkflows";
import { supportsFinderFeature } from "./productFinderFeatures";
import { matrixTransportFit, readMatrixCount } from "./productFinderMatrix";
import { readSplitterCapabilities, selectedSplitterRequirements, type SplitterAnswers } from "./productFinderSplitter";
import { solutionRankingInfluence, weightedSolutionRankingBoost, type SolutionRankingInfluence } from "../../lib/wyrestormSolutionKnowledge";

export type FinderNeed = "present" | "extend" | "duplicate" | "matrix" | "network" | "camera" | "wall" | "sound" | "usb" | "control" | "not-sure";
export type FinderConnection = "hdmi" | "usb-c" | "hdbaset" | "fibre" | "usb-kvm" | "network" | "dante" | "poe" | "control";

function fitsAvNetwork(product: ProductSelectorDecision["product"], answer: string | undefined): boolean {
  const has = (id: "network-series" | "network-media", value: string) => supportsFinderFeature(product, { id, value });
  if (answer === "network-one-gig") {
    if (has("network-series", "NetworkHD 600")) return false;
    return has("network-series", "NetworkHD 100") || has("network-series", "NetworkHD 500") || has("network-media", "1 Gb AV link");
  }
  if (answer === "network-ten-gig") {
    if (has("network-series", "NetworkHD 100") || has("network-series", "NetworkHD 500")) return false;
    return has("network-series", "NetworkHD 600") || has("network-media", "10 Gb AV link");
  }
  return true;
}

const needTerms: Record<FinderNeed, string[]> = {
  present: ["presentation", "wireless", "usb-c", "usbc", "byod", "switcher", "laptop sharing"],
  extend: ["extender", "hdmi extension", "transmitter", "receiver"],
  duplicate: ["splitter", "duplicator", "distribution amplifier"],
  matrix: ["matrix", "matrix switcher", "matrix routing", "routing matrix", "routed i/o", "multi-input matrix"],
  network: ["networkhd", "av over ip", "avoip", "encoder", "decoder", "network video", "ip video"],
  camera: ["camera", "ptz", "ndi camera", "webcam", "video bar"],
  wall: ["video wall", "videowall", "wall processor", "multiview", "multi-view", "direct-view led", "led processor", "led wall processor"],
  sound: ["audio", "amplifier", "dante", "microphone", "speaker", "audio dsp"],
  // Generic USB connectors are common on switchers and cameras, but do not
  // establish that a product extends or switches USB devices.
  usb: ["kvm", "usb kvm", "usb extender", "usb extension", "usb switching", "usb switch", "usb over hdbaset", "usb over ip"],
  control: ["controller", "control interface", "control system", "protocol converter", "touchscreen", "keypad"],
  "not-sure": [],
};

const connectionTerms: Record<FinderConnection, string[]> = {
  hdmi: ["hdmi"],
  "usb-c": ["usb-c", "usb c", "usbc"],
  hdbaset: ["hdbaset", "hdbase-t", "hdbt"],
  fibre: ["fibre", "fiber", "sfp", "optical"],
  "usb-kvm": ["kvm", "usb kvm", "usb switching", "usb extender", "usb extension", "usb over hdbaset", "usb over ip"],
  network: ["networkhd", "av over ip", "avoip", "ethernet", "ip video"],
  dante: ["dante", "aes67"],
  poe: ["poe", "power over ethernet", "802.3af", "802.3at", "802.3bt"],
  control: ["rs-232", "rs232", "ir control", "relay", "gpio", "control"],
};

export const finderConnectionLabels: Record<FinderConnection, string> = {
  hdmi: "HDMI",
  "usb-c": "USB-C video",
  hdbaset: "HDBaseT",
  fibre: "Fibre / optical",
  "usb-kvm": "USB / KVM",
  network: "AV over IP / network",
  dante: "Dante / AES67",
  poe: "PoE (Ethernet power)",
  control: "RS-232 / control",
};

// Keep the declared hint wording for ranking; display reasons still use the
// full UI labels above.
const finderConnectionHintLabels: Record<FinderConnection, string> = {
  ...finderConnectionLabels,
  fibre: "fibre",
};

export type RankedFinderProduct = ProductSelectorDecision & {
  extensionReach?: number;
  extensionMode?: string;
  presentationEvidence?: string;
  finderScore: number;
  finderReasons: string[];
  splitterCapabilities: string[];
  /** Documented combination that added to this product's Finder score. */
  solutionInfluence?: SolutionRankingInfluence;
};

function values(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(values);
  if (typeof value === "string" || typeof value === "number") return [String(value)];
  if (value && typeof value === "object") return Object.values(value).flatMap(values);
  return [];
}

function normalizedText(...fields: unknown[]): string {
  return fields.flatMap(values).join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function positiveNumber(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

type VideoCounts = { inputs?: number; outputs?: number };

function videoPortCounts(product: Record<string, unknown>, need: FinderNeed): VideoCounts {
  const technicalProfile = record(product.technicalProfile);
  const io = record(technicalProfile.io);
  const videoOutput = record(technicalProfile.videoOutput);
  const routed = need === "matrix";
  const mirrored = need === "duplicate";
  // The browser's summary already has the logical quantities for splitters
  // and many matrices. Mirrored and loop connectors cannot add matrix routes.
  const declaredInputs = positiveNumber(product.routedInputCount ?? product.routedInputs)
    ?? positiveNumber(product.logicalInputs);
  const declaredOutputs = routed
    ? positiveNumber(product.routedOutputCount ?? product.routedOutputs ?? videoOutput.routedQuantity)
    : mirrored
      ? positiveNumber(product.mirroredOutputCount ?? product.mirroredOutputs ?? videoOutput.mirroredHdmiQuantity)
      : undefined;
  const sku = String(product.sku ?? "");
  const matrixSize = routed ? sku.match(/^(?:EXP-)?MXV?-(\d{2})(\d{2})(?:-|$)/i) : null;
  const splitterSize = mirrored ? sku.match(/^(?:EXP-)?SP-01(\d{2})(?:-|$)/i) : null;
  const classification = record(product.productClassification);
  const headline = normalizedText(product.name, product.title, product.summary);
  const wallOutputs = positiveNumber(headline.match(/\b(\d{1,2}) outputs?\b/)?.[1])
    ?? (phraseMatches(normalizedText(classification.applicationRole), "one HDMI output") ? 1 : undefined);
  const entries = [
    ...(Array.isArray(io.video) ? io.video : []),
    ...(Array.isArray(io.ports) ? io.ports : []),
  ].map(record).filter((port) => {
    const connector = String(port.connector ?? "").toLowerCase();
    const logicalFunction = normalizedText(port.logicalFunction);
    if (/\b(?:loop|monitor|cascade)\b/.test(logicalFunction)
      || (!mirrored && logicalFunction === "mirrored output")) return false;
    return String(port.category ?? "").toLowerCase() === "video"
      || /hdmi|displayport|dvi|sdi|video|hdbaset/.test(connector);
  });
  const unique = new Map<string, Record<string, unknown>>();
  entries.forEach((port) => unique.set(`${port.connector}|${port.direction}|${port.count}`, port));
  let inputs = 0;
  let outputs = 0;
  unique.forEach((port) => {
    const count = positiveNumber(port.count);
    const direction = String(port.direction ?? "").toLowerCase();
    if (!count) return;
    if (direction === "input" || direction === "bidirectional") inputs += count;
    if (direction === "output" || direction === "bidirectional") outputs += count;
  });
  return {
    inputs: declaredInputs ?? positiveNumber(matrixSize?.[1]) ?? positiveNumber(inputs) ?? (splitterSize ? 1 : undefined),
    outputs: declaredOutputs ?? positiveNumber(matrixSize?.[2]) ?? positiveNumber(outputs)
      ?? (mirrored ? positiveNumber(product.logicalOutputs) ?? positiveNumber(splitterSize?.[1]) : undefined)
      ?? (need === "wall" ? wallOutputs : undefined),
  };
}

function meetsCapacity(
  counts: VideoCounts,
  capacity: NonNullable<FinderWorkflowOption["capacity"]>,
): boolean {
  const matches = ([key, range]: ["inputs" | "outputs", { min?: number; max?: number } | undefined]) => {
    if (!range) return true;
    const count = counts[key];
    return count !== undefined && (range.min === undefined || count >= range.min) && (range.max === undefined || count <= range.max);
  };
  const checks = (["inputs", "outputs"] as const).map((key) => [key, capacity[key]] as [typeof key, typeof capacity[typeof key]]).filter(([, range]) => Boolean(range));
  if (capacity.mode !== "any") return checks.every(matches);
  return checks.every(([key, range]) => range?.max === undefined || matches([key, { max: range.max }]))
    && checks.some(matches);
}

function phraseMatches(text: string, phrase: string): boolean {
  const normalised = phrase.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return normalised.length > 2 && ` ${text} `.includes(` ${normalised} `);
}

function matchesAny(text: string, phrases: string[]): boolean {
  return phrases.some((phrase) => phraseMatches(text, phrase));
}

function isProductFinderSplitter(product: ProductSelectorDecision["product"]): boolean {
  const row = record(product);
  const role = record(row.productClassification).primaryCategory;
  return role === "Distribution" || (!role && matchesAny(normalizedText(row.name, row.title, row.category), needTerms.duplicate));
}


function legibleCounts(counts: VideoCounts, label: string): string {
  const ports = [
    counts.inputs === undefined ? null : `${counts.inputs} video input${counts.inputs === 1 ? "" : "s"}`,
    counts.outputs === undefined ? null : `${counts.outputs} video output${counts.outputs === 1 ? "" : "s"}`,
  ].filter(Boolean);
  return `The product record lists ${ports.join(" and ")} for ${label}.`;
}

function functionMatch(
  need: Exclude<FinderNeed, "duplicate">,
  options: string[],
  role: string,
  category: string,
  identity: string,
  headline: string,
  usbPath: boolean,
): string | undefined {
  const has = (functionNeed: FinderNeed) => needTerms[functionNeed].find((term) => phraseMatches(headline, term));
  const matrix = role === "Matrix / Routing" || (!role && Boolean(has("matrix")));
  const audioDsp = matchesAny(identity, ["digital audio processor", "audio dsp"]);
  const dedicatedWall = category === "Video wall processor";
  const wallProcessing = matchesAny(headline, ["video wall", "videowall", "wall processor"]);
  const multiview = category === "Multiview processor" || matchesAny(headline, ["multiview", "multi-view"]);

  switch (need) {
    case "matrix": return matrix ? "matrix routing" : undefined;
    case "wall":
      if (options.includes("multiview")) return multiview ? "multiview processing" : undefined;
      if (options.includes("single-canvas")) return dedicatedWall || wallProcessing ? "video wall processing" : undefined;
      if (dedicatedWall || wallProcessing || multiview) return has("wall") ?? "display processing";
      return has("wall");
    case "extend":
      if (role && role !== "Extension") return undefined;
      if (options.includes("extend-usb") && !usbPath) return undefined;
      return role === "Extension" ? "signal extension" : has("extend");
    case "network":
      return role === "NetworkHD AV over IP" && category !== "AVoIP infrastructure" ? "AV over IP" : !role ? has("network") : undefined;
    case "camera":
      if (options.includes("camera-ptz") && !phraseMatches(identity, "ptz")) return undefined;
      return role === "Camera / Capture" || category === "Camera / capture" ? "camera systems" : !role ? has("camera") : undefined;
    case "present":
      return role === "Presentation / Room Core" || category === "Wireless presentation switcher" || category === "UC room core"
        ? "presentation and BYOD" : !role ? has("present") : undefined;
    case "sound":
      if (options.includes("audio-amplify")) return category === "Amplification" || (!role && matchesAny(headline, ["amplifier", "power amp"])) ? "audio amplification" : undefined;
      if (options.includes("audio-process")) return audioDsp ? "audio processing" : undefined;
      if (options.includes("audio-deembed")) return matchesAny(headline, ["audio de-embed", "audio deembed", "audio extractor", "audio breakout"]) ? "audio extraction" : undefined;
      return role === "Audio" || audioDsp ? "audio hardware" : !role ? has("sound") : undefined;
    case "usb":
      if (options.includes("usb-one-host") && role && role !== "Extension") return undefined;
      return usbPath ? "USB extension or KVM" : undefined;
    case "control":
      return category === "Control interface" && !audioDsp ? "AV control" : !role ? has("control") : undefined;
    case "not-sure": return undefined;
  }
}

export function productFinderGroup(need: FinderNeed, answers: Record<string, string>): FinderNeed {
  if (need === "duplicate" && !isSplitterWorkflow(need, answers)) return "matrix";
  if (need === "wall" && answers["wall-layout"] === "independent-displays") return "matrix";
  return need;
}

export function rankProductFinderPool(
  products: ProductSelectorDecision[],
  need: FinderNeed,
  connections: FinderConnection[] = [],
  workflowAnswers: Record<string, string> = {},
  splitterAnswers: SplitterAnswers = {},
  featureAnswers: FinderFeatureAnswers = {},
): RankedFinderProduct[] {
  const selectedWorkflowOptions = getFinderWorkflowQuestions(need, workflowAnswers).flatMap((question) => {
    const selectedId = workflowAnswers[question.id];
    return selectedId ? question.options.filter((option) => option.id === selectedId) : [];
  });
  const optionIds = selectedWorkflowOptions.map((option) => option.id);
  const candidateNeed = productFinderGroup(need, workflowAnswers);
  const matrixInputs = need === "matrix" ? readMatrixCount(workflowAnswers["matrix-source-count"]) : undefined;
  const matrixOutputs = need === "matrix" ? readMatrixCount(workflowAnswers["matrix-display-count"]) : undefined;
  const matrixTransport = selectedWorkflowOptions.find((option) => option.requiredRoutedTransport);
  const splitterRequirements = candidateNeed === "duplicate" ? selectedSplitterRequirements(splitterAnswers) : [];
  const exactRun = need === "extend" ? readMatrixCount(workflowAnswers["extend-run-metres"]) : undefined;
  const cableReach = exactRun === undefined
    ? selectedWorkflowOptions.find((option) => option.cableReach)?.cableReach
    : { metres: exactRun };
  const hintLabels = [
    ...selectedWorkflowOptions.map((option) => option.cableReach && !option.cableReach.exclusive
      ? option.label.replace(/^Up to\s+/i, "").trim()
      : option.label),
    ...connections.map((connection) => finderConnectionHintLabels[connection]),
    ...splitterRequirements.map((requirement) => requirement.label),
    ...Object.values(featureAnswers).flatMap((value) => Array.isArray(value) ? value : [value])
      .map((value) => String(value ?? "").trim()),
  ].filter(Boolean);
  // Keep negative answer wording for conflict detection, but let the shared
  // ranking resolver filter it out of keyword and hint evidence. Upper-bound
  // distance labels use only their range hint; lower bounds keep their words
  // so "More than 100 m" cannot claim a 100 m hint.
  const rawHintText = hintLabels.join(", ");
  const rawRankingText = [need, rawHintText].filter(Boolean).join(", ");
  const solutionInfluence = solutionRankingInfluence(rawRankingText, undefined, {
    hintText: rawHintText,
    hintTexts: hintLabels,
  });
  return products
    .filter((decision) => decision.eligible && !["accessory", "software"].includes(decision.profile.productRole))
    .flatMap((decision) => {
      const product = record(decision.product);
      const classification = record(product.productClassification);
      const role = typeof classification.primaryCategory === "string" ? classification.primaryCategory : "";
      const category = typeof classification.category === "string" ? classification.category : "";
      const evidence = record(product.technicalEvidence);
      const usb = record(evidence.usb);
      const identity = normalizedText(product.name, product.title);
      const headline = normalizedText(identity, product.summary ?? product.description);
      if (candidateNeed === "matrix" && /\bempty (?:custom )?matrix chassis\b/.test(headline)) return [];
      const connectionsText = normalizedText(headline, product.connectors, evidence.ethernetSpeeds);
      const text = normalizedText(connectionsText, product.technologies, product.features);
      const usbPath = (category === "USB / KVM extender" && usb.present === true) || record(evidence.kvm).supported === true
        || matchesAny(headline, needTerms.usb);
      const extension = candidateNeed === "extend" ? matchExtenderMode(decision.sku, workflowAnswers, featureAnswers, cableReach) : undefined;
      if (candidateNeed === "extend" && !extension) return [];
      const presentation = candidateNeed === "present" ? matchPresentationProduct(decision.sku, workflowAnswers) : undefined;
      if (candidateNeed === "present" && !presentation) return [];
      const needMatch = presentation ? "presentation and BYOD" : extension ? "signal extension" : candidateNeed === "duplicate"
        ? isProductFinderSplitter(decision.product) ? "source duplication" : undefined
        : functionMatch(candidateNeed, optionIds, role, category, identity, headline, usbPath);
      if (need !== "not-sure" && !needMatch) return [];
      if (candidateNeed === "network" && !fitsAvNetwork(decision.product, workflowAnswers["network-performance"])) return [];

      const splitter = candidateNeed === "duplicate" ? readSplitterCapabilities(decision.product) : undefined;
      if (splitterRequirements.some((requirement) => !splitter?.matches.has(requirement.value))) return [];

      const counts = matrixInputs || matrixOutputs || matrixTransport || selectedWorkflowOptions.some((option) => option.capacity)
        ? videoPortCounts(product, candidateNeed) : {};
      if ((matrixInputs && (counts.inputs ?? 0) < matrixInputs)
        || (matrixOutputs && (counts.outputs ?? 0) < matrixOutputs)) return [];
      const routedTransport = matrixTransport ? matrixTransportFit(decision.product, workflowAnswers, counts.outputs) : undefined;
      if (routedTransport && !routedTransport.confirmed) return [];
      const videoPath = matchesAny(connectionsText, ["hdmi", "video extender", "displayport", "sdi", "usb-c video"]);
      const workflowHardFailures = selectedWorkflowOptions.some((option) =>
        (option.requiredProductTerms && !matchesAny(headline, option.requiredProductTerms))
        || (option.capacity && !meetsCapacity(counts, option.capacity))
        || (option.requiredFeature && !extension && !supportsFinderFeature(decision.product, option.requiredFeature)),
      );
      if (workflowHardFailures) return [];

      const connectionMatches = connections.filter((connection) =>
        connection === "usb-kvm" ? usbPath : matchesAny(connectionsText, connectionTerms[connection]),
      );
      const workflowMatches = selectedWorkflowOptions.filter((option) => {
        if (option.cableReach) return false;
        switch (option.id) {
          case "extend-usb":
          case "usb-one-host": return usbPath && (role === "Extension" || matchesAny(headline, ["usb extender", "usb extension"]));
          case "extend-video":
          case "extend-other-video":
          case "extend-av-usb": return true;
          case "camera-ndi": return matchesAny(headline, ["ndi", "ndi hx"]);
          case "camera-ptz": return true;
          case "usb-switch-hosts":
          case "usb-many-hosts": return matchesAny(headline, option.matchTerms ?? []);
          default: return matchesAny(text, option.matchTerms ?? []);
        }
      });
      const workflowUnconfirmed = selectedWorkflowOptions.filter((option) =>
        Boolean(option.matchTerms?.length) && !workflowMatches.includes(option),
      );
      const exactTwo = optionIds.includes("duplicate-two") && counts.outputs === 2;
      const dedicated = optionIds.includes("single-canvas") && category === "Video wall processor"
        || optionIds.includes("multiview") && category === "Multiview processor";
      const smallMatrixFit = optionIds.includes("matrix-small") ? (counts.inputs ?? 0) + (counts.outputs ?? 0) : 0;
      const spareMatrixPorts = (matrixInputs ? (counts.inputs ?? 0) - matrixInputs : 0)
        + (matrixOutputs ? (counts.outputs ?? 0) - matrixOutputs : 0);
      const dedicatedUsb = (optionIds.includes("extend-usb") || optionIds.includes("usb-one-host"))
        && !videoPath && usbPath && matchesAny(identity, ["extender", "kit"]);
      const influence = solutionInfluence.get(decision.sku.toUpperCase());
      const finderScore = connectionMatches.length * 8 + workflowMatches.length * 5 + (decision.profile.productRole === "primary" ? 2 : 0)
        + Number(exactTwo || dedicated || dedicatedUsb) * 6 + smallMatrixFit - Math.min(spareMatrixPorts, 20)
        + weightedSolutionRankingBoost(solutionInfluence, decision.sku, "productFinder");
      const finderReasons = Array.from(new Set([
        ...(needMatch ? [`Matches the requested function: ${needMatch}.`] : []),
        ...(influence && (influence.matchedTerms.length || influence.matchedHints.length)
          ? [`Matches documented combination: ${influence.combinationTitle}.`]
          : []),
        ...(extension ? [extension.description] : []),
        ...(presentation ? [presentation.description] : []),
        ...workflowMatches.slice(0, 2).map((option) => `Product information supports: ${option.label}.`),
        ...selectedWorkflowOptions.filter((option) => isFinderStrictWorkflowOption(option)
          && !option.requiredRoutedTransport && !option.cableReach && !(extension && option.requiredFeature)).map((option) => option.capacity
          ? legibleCounts(counts, option.label)
          : `Product-specific evidence confirms: ${option.label}.`),
        ...(matrixInputs || matrixOutputs ? [legibleCounts(counts, "the requested matrix size")] : []),
        ...(routedTransport?.evidence ? [`The matrix provides ${routedTransport.evidence}.`] : []),
        ...splitterRequirements.map(({ label }) => `Product evidence confirms ${label}.`),
        ...connectionMatches.slice(0, 2).map((connection) => `Supports a prioritised connection: ${finderConnectionLabels[connection]}.`),
        ...workflowUnconfirmed.slice(0, 2).map((option) => `The product record does not confirm: ${option.label}; verify before specifying it.`),
        ...connections.filter((connection) => !connectionMatches.includes(connection)).map((connection) =>
          `The product record does not confirm ${finderConnectionLabels[connection]}; verify before specifying it.`,
        ),
      ]));
      return [{ ...decision, finderScore, finderReasons, solutionInfluence: influence, extensionReach: extension?.metres, extensionMode: extension?.description, presentationEvidence: presentation?.description, presentationExcess: presentation?.excess ?? 0, splitterCapabilities: splitter?.labels ?? [] }];
    })
    .sort((left, right) => right.finderScore - left.finderScore || left.presentationExcess - right.presentationExcess || (cableReach ? (left.extensionReach ?? 0) - (right.extensionReach ?? 0) : 0) || right.score - left.score || left.sku.localeCompare(right.sku));
}

export function rankProductFinderCandidates(...args: Parameters<typeof rankProductFinderPool>): RankedFinderProduct[] {
  return rankProductFinderPool(...args).slice(0, 5);
}
