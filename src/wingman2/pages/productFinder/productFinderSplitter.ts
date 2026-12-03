import type { WingmanProductLike } from "../../lib/productClassification";

export const splitterRequirementFields = [
  {
    id: "scaling",
    label: "Output scaling",
    options: [
      { value: "downscaling", label: "Downscaling on at least one output" },
      { value: "all-output-downscaling", label: "Downscaling on every output" },
    ],
  },
  {
    id: "edid",
    label: "EDID management",
    options: [{ value: "edid-management", label: "EDID management" }],
  },
  {
    id: "hdcp",
    label: "Required HDCP version",
    options: [
      { value: "hdcp-1.4", label: "HDCP 1.4" },
      { value: "hdcp-2.2", label: "HDCP 2.2" },
      { value: "hdcp-2.3", label: "HDCP 2.3" },
    ],
  },
  {
    id: "resolution",
    label: "Required resolution and refresh rate",
    options: [
      { value: "1080p60", label: "1080p at 60 Hz" },
      { value: "4k30", label: "4K at 30 Hz" },
      { value: "4k60", label: "4K at 60 Hz" },
      { value: "4k120", label: "4K at 120 Hz" },
      { value: "8k60", label: "8K at 60 Hz" },
    ],
  },
] as const;

export type SplitterAnswers = Partial<Record<(typeof splitterRequirementFields)[number]["id"], string>>;

export function selectedSplitterRequirements(answers: SplitterAnswers) {
  return splitterRequirementFields.flatMap(({ id, options }) => options.filter(({ value }) => value === answers[id]));
}

type SplitterEvidenceRecord = {
  summary?: string;
  technicalProfile?: {
    processing?: string[];
    video?: {
      processing?: string[];
      evidence?: string[];
      standards?: string[];
      maxResolutions?: string[];
    };
  };
};

const displayModes: Record<string, RegExp> = {
  "1080p60": /\b(?:1080p|1920\s*[x×]\s*1080p?)\s*(?:@\s*)?60\s*hz\b/i,
  "4k30": /\b(?:4k|(?:3840|4096)\s*[x×]\s*2160p?)\s*(?:@\s*)?30\s*hz\b/i,
  "4k60": /\b(?:4k|(?:3840|4096)\s*[x×]\s*2160p?)\s*(?:@\s*)?60\s*hz\b/i,
  "4k120": /\b(?:4k|(?:3840|4096)\s*[x×]\s*2160p?)\s*(?:@\s*)?120\s*hz\b/i,
  "8k60": /\b(?:8k|7680\s*[x×]\s*4320p?)\s*(?:@\s*)?60\s*hz\b/i,
};

export function confirmedVideoModes(lines: string[]) {
  return splitterRequirementFields[3].options.filter(({ value }) => lines.some((line) => displayModes[value].test(line)));
}

export function confirmedHdcpVersions(lines: string[]) {
  const versions = new Set(lines.flatMap((line) => Array.from(line.matchAll(/\bHDCP\s*(1\.4|2\.[23])\b/gi), ([, version]) => `hdcp-${version}`)));
  return splitterRequirementFields[2].options.filter(({ value }) => versions.has(value));
}

export function readSplitterCapabilities(product: WingmanProductLike) {
  const { summary, technicalProfile } = product as SplitterEvidenceRecord;
  const video = technicalProfile?.video;
  const headline = [product.name, product.title, summary].filter(Boolean).join(" ");
  const lines = [headline, ...(video?.evidence ?? [])];
  const matches = new Set<string>();

  const downscaling = /\bdown[-\s]?scal|\bscal(?:es?|ing)\s+down\b/i;
  if (lines.some((line) => downscaling.test(line))) matches.add("downscaling");
  // Only explicit output-level evidence establishes downscaling on every port.
  if (video?.evidence?.some((line) =>
    downscaling.test(line) && /\b(?:each|every|all)(?:\s+\w+){0,3}\s+outputs?\b/i.test(line),
  )) matches.add("all-output-downscaling");

  const processing = [...(video?.processing ?? []), ...(technicalProfile?.processing ?? [])];
  if ([...processing, headline].some((line) => /\bedid management\b/i.test(line))) matches.add("edid-management");

  for (const { value } of [
    ...confirmedHdcpVersions([...lines, ...(video?.standards ?? [])]),
    ...confirmedVideoModes([headline, ...(video?.maxResolutions ?? [])]),
  ]) {
    matches.add(value);
  }

  const labels = splitterRequirementFields.flatMap(({ label, options }) => {
    const confirmed = options.filter(({ value }) => matches.has(value));
    if (!confirmed.length) return [`${label} unconfirmed`];
    return confirmed.filter(({ value }) => value !== "downscaling" || !matches.has("all-output-downscaling"))
      .map((option) => option.label);
  });
  return { matches, labels };
}
