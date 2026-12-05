import type { WallRequirements } from "./videowallOptions";

export const wallSourceSampleLabels = {
  football: "Football broadcast", whiteboard: "Lesson whiteboard", revenue: "Business presentation",
  traffic: "Traffic camera", news: "News graphic", concert: "Concert feed", weather: "Weather radar",
  departures: "Rail departures", retail: "Retail promotion", menu: "Restaurant menu",
  scores: "Sports scores", queue: "Patient call display", production: "Production dashboard",
  operations: "Transport operations", call: "Video call", campus: "Campus events",
  event: "Event schedule", arrivals: "Flight arrivals",
} as const;

export type WallSourceSample = keyof typeof wallSourceSampleLabels;
export const wallSourceSamples = Object.keys(wallSourceSampleLabels) as WallSourceSample[];

export const wallSourceSampleSets = {
  mixed: { label: "Mixed sources", samples: wallSourceSamples },
  sports: { label: "Sports bar or stadium", samples: ["football", "scores", "menu", "news", "retail", "event"] },
  hospitality: { label: "Hospitality", samples: ["menu", "retail", "football", "news", "event", "scores"] },
  education: { label: "Education", samples: ["whiteboard", "campus", "call", "event", "revenue", "weather"] },
  corporate: { label: "Corporate and meeting rooms", samples: ["revenue", "call", "news", "event", "production", "whiteboard"] },
  traffic: { label: "Transport and traffic", samples: ["traffic", "operations", "departures", "arrivals", "weather", "news"] },
  operations: { label: "Operations and control rooms", samples: ["operations", "production", "traffic", "weather", "news", "call"] },
  healthcare: { label: "Healthcare", samples: ["queue", "call", "whiteboard", "weather", "news", "campus"] },
  retail: { label: "Retail and signage", samples: ["retail", "menu", "event", "news", "revenue", "scores"] },
  events: { label: "Events and broadcast", samples: ["concert", "event", "news", "scores", "weather", "call"] },
} satisfies Record<string, { label: string; samples: WallSourceSample[] }>;

export type WallSourceSampleSet = keyof typeof wallSourceSampleSets;

export function wallSourceSampleSet(value: unknown): WallSourceSampleSet {
  return typeof value === "string" && Object.hasOwn(wallSourceSampleSets, value) ? value as WallSourceSampleSet : "mixed";
}

export function wallSourceSample(value: unknown): value is WallSourceSample {
  return typeof value === "string" && Object.hasOwn(wallSourceSampleLabels, value);
}

export function wallSampleForSource(source: number, r: WallRequirements): WallSourceSample {
  const chosen = r.sourceSamples?.[source];
  if (wallSourceSample(chosen)) return chosen;
  const { samples } = wallSourceSampleSets[wallSourceSampleSet(r.sourceSampleSet)];
  return samples[(source - 1) % samples.length] ?? samples[0];
}

export function wallSourceSamplePlan(r: WallRequirements): Pick<WallRequirements, "sourceSampleSet" | "sourceSamples"> {
  const set = wallSourceSampleSet(r.sourceSampleSet);
  const sourceSamples = Object.fromEntries(Object.entries(r.sourceSamples ?? {}).filter(([key, sample]) => {
    const source = Number(key);
    return Number.isInteger(source) && source >= 1 && source <= r.sources && String(source) === key && wallSourceSample(sample);
  }));
  return { sourceSampleSet: set === "mixed" ? undefined : set,
    sourceSamples: Object.keys(sourceSamples).length ? sourceSamples : undefined };
}

const marketSamples: Readonly<Record<string, WallSourceSampleSet>> = {
  corporate: "corporate", education: "education", healthcare: "healthcare", hospitality: "hospitality",
  transport: "traffic", transportation: "traffic", retail: "retail", venues: "events", venue: "events",
  "sports & leisure": "sports", "house of worship": "events", broadcast: "events", "broadcast / media": "events",
  manufacturing: "operations", "manufacturing / logistics": "operations", "control rooms": "operations",
  energy: "operations", "energy / oil & gas": "operations", emergency: "operations", "emergency services": "operations",
  // Civic and public-sector rooms default to meeting content; rooms named for
  // control, situation or incident work take the operations set through the
  // room match.
  government: "corporate",
  // Home entertainment is closest to the events and broadcast set; a named
  // home office still takes the corporate set through the room match.
  residential: "events",
};

/** Preview defaults use known room context and never change signal or equipment requirements. */
export function wallSamplesForRoom(market: string, room: string): WallSourceSampleSet | undefined {
  // Discovery supplies environment IDs such as "control", while template
  // names supply the full room title. Both count as operational context, and
  // that context must beat a generic "training" or "meeting" label.
  const operationalRoom = /\b(operations|dispatch|control|situation|security command|incident)\b/i;
  if (/\b(sports?|stadium|arena)\b/i.test(room)) return "sports";
  if (/\b(classroom|lecture|teaching|classroom-education)\b/i.test(room)) return "education";
  if (!operationalRoom.test(room) && /\b(boardroom|meetings?|training|home office)\b/i.test(room)) return "corporate";
  if (/\b(waiting|clinic|patient|consultation)\b/i.test(room)) return "healthcare";
  if (/\b(restaurant|dining|menu)\b/i.test(room)) return "hospitality";
  if (/\b(traffic|passenger|airport)\b/i.test(room)) return "traffic";
  if (operationalRoom.test(room)) return "operations";
  if (/\b(auditorium|worship|stage|ballroom|media room|multiroom|multi-room|whole-home|home entertainment|home cinema|home theater|home theatre|living room)\b/i.test(room)) return "events";
  const key = market.trim().toLowerCase();
  return Object.hasOwn(marketSamples, key) ? marketSamples[key] : undefined;
}
