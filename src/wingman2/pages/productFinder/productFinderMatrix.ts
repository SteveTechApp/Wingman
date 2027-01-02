import type { getFinderWorkflowQuestions } from "./productFinderWorkflows";
import { findKnownWyrestormCompareProfile } from "../../lib/knownWyrestormCompareProfiles";
import type { WingmanProductLike } from "../../lib/productClassification";

type DisplayTransport = "hdmi" | "hdbaset" | "networkhd";
type RoutedOutputs = Partial<Record<DisplayTransport, number>>;

const transportLabels: Record<DisplayTransport, string> = { hdmi: "HDMI", hdbaset: "HDBaseT", networkhd: "NetworkHD" };

export function readMatrixCount(value: unknown): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (!/^\d+$/.test(String(value))) return undefined;
  const count = Number(value);
  return Number.isSafeInteger(count) && count > 0 ? count : undefined;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function connectorTransport(value: unknown): DisplayTransport | undefined {
  const connector = String(value ?? "").trim().toLowerCase();
  if (/^(?:rj-?45\s*\/\s*)?(?:hdbaset|hdbt)\b/.test(connector)) return "hdbaset";
  if (/^hdmi\b/.test(connector)) return "hdmi";
  if (/^networkhd\b/.test(connector)) return "networkhd";
  return undefined;
}

function readRoutedOutputs(product: WingmanProductLike, total: number | undefined): RoutedOutputs {
  const row = object(product);
  const profile = object(row.technicalProfile);
  const io = object(profile.io);
  const video = object(profile.video);
  const headline = [row.name, row.title, row.summary].filter((value): value is string => typeof value === "string");
  // Empty modular chassis and published card ports don't establish an installed mix.
  if (headline.some((line) => /\bempty (?:custom )?matrix chassis\b/i.test(line))) return {};

  const known = findKnownWyrestormCompareProfile(product.sku ?? "");
  const knownTypes = (known?.routedOutputTypes ?? []).map(connectorTransport)
    .filter((type): type is DisplayTransport => Boolean(type));
  if (knownTypes.length === 1 && known?.routedOutputCount) return { [knownTypes[0]]: known.routedOutputCount };

  const outputs: RoutedOutputs = {};
  for (const rawPort of [io.video, io.ports].flatMap((list) => Array.isArray(list) ? list : [])) {
    const port = object(rawPort);
    const transport = connectorTransport(port.connector);
    const count = readMatrixCount(port.count);
    const context = [port.logicalFunction, port.evidence, port.detail].join(" ");
    if (!transport || !count || port.direction !== "output"
      || /\b(?:mirror(?:ed)?|loop|local monitor|receiver|rxv?[-\d])\b/i.test(context)
      || (knownTypes.length && !knownTypes.includes(transport))) continue;
    outputs[transport] = Math.max(outputs[transport] ?? 0, count);
  }

  const lines = [...headline, ...(Array.isArray(video.evidence) ? video.evidence : [])];
  if (lines.some((line) => /\bNetworkHD\b.{0,25}\b(?:inputs?\s*(?:and|&)\s*)?outputs?\b/i.test(String(line)))) {
    outputs.networkhd ??= 1;
  }

  const entries = Object.entries(outputs) as Array<[DisplayTransport, number]>;
  if (total && entries.reduce((sum, [, count]) => sum + count, 0) > total) {
    // A fully accounted routed bank leaves no routes for unlabelled secondary jacks.
    const matchingBank = entries.filter(([, count]) => count === total);
    return matchingBank.length === 1 ? Object.fromEntries(matchingBank) : {};
  }
  if (!entries.length && total) {
    if (headline.some((line) => /\b\d+\s*[x×]\s*\d+\s+HDMI matrix\b/i.test(line))) return { hdmi: total };
    if (headline.some((line) => /\b\d+\s*[x×]\s*\d+\s+HDBaseT(?:\s+TM)?\s+matrix\b/i.test(line))) return { hdbaset: total };
  }
  return outputs;
}

export function matrixTransportFit(
  product: WingmanProductLike,
  answers: Record<string, string>,
  routedCount: number | undefined,
): { confirmed: boolean; evidence: string } {
  const selected = answers["matrix-transport"];
  const displays = readMatrixCount(answers["matrix-display-count"]);
  const routes = readRoutedOutputs(product, routedCount);
  const hdmi = readMatrixCount(answers["matrix-hdmi-count"]) ?? 1;
  const hdbaset = displays && answers["matrix-hdmi-count"] ? displays - hdmi : readMatrixCount(answers["matrix-hdbaset-count"]) ?? 1;
  let confirmed = true;
  if (selected === "matrix-transport-mixed") {
    confirmed = (displays ?? 2) >= 2 && hdbaset > 0 && (routes.hdmi ?? 0) >= hdmi && (routes.hdbaset ?? 0) >= hdbaset
      && (routes.hdmi ?? 0) + (routes.hdbaset ?? 0) >= (displays ?? 2);
  } else {
    const transport = connectorTransport(selected?.replace("matrix-transport-", ""));
    if (transport) confirmed = (routes[transport] ?? 0) >= (displays ?? 1);
  }
  const evidence = (Object.entries(routes) as Array<[DisplayTransport, number]>)
    .map(([type, count]) => `${count} routed ${transportLabels[type]} output${count === 1 ? "" : "s"}`).join(" and ");
  return { confirmed, evidence };
}

export function summarizeWorkflow(workflowQuestions: ReturnType<typeof getFinderWorkflowQuestions>, workflowAnswers: Record<string, string>) {
  return workflowQuestions.flatMap((question) => {
    const answer = workflowAnswers[question.id];
    return [
      ...question.options.filter((option) => option.id === answer).map((option) => option.label),
      ...(question.counts ?? []).flatMap(({ id, label }) => {
        const count = readMatrixCount(workflowAnswers[id]);
        return count ? [`${label} ${count}`] : [];
      }),
    ];
  });
}
