import type { ProductTechnologyProfile } from "../types/technologyProfile";
import type { CompareDecisionTargetOverride } from "../lib/competitorMatchDecisionLedger";

export type NormalizedIoPortGroup = {
  type?: string;
  count?: number | null;
  label?: string;
  confidence?: string;
};

export type NormalizedIoProfile = {
  version?: number;
  headline?: {
    inputs?: number | null;
    outputs?: number | null;
    label?: string;
    confidence?: string;
  };
  videoInputs?: NormalizedIoPortGroup[];
  videoOutputs?: NormalizedIoPortGroup[];
  usb?: NormalizedIoPortGroup[];
  audio?: NormalizedIoPortGroup[];
  networkControl?: NormalizedIoPortGroup[];
  notes?: string[];
  rawPorts?: Record<string, unknown>;
};
export type CompetitorLookupRecord = {
  brand?: string;
  sku?: string;
  name?: string;
  sourceUrl?: string;
  summary?: string;
  description?: string;
  category?: string;
};

export type CompetitorLookupResponse = {
  ok: boolean;
  mode?: string;
  query?: string;
  record?: CompetitorLookupRecord;
  warnings?: string[];
  fetchedAt?: string;
};

export type CompetitorMatchCandidate = {
  sku?: string;
  name?: string;
  match_score?: number;
  match_type?: string;
  confidence?: string;
  confidence_score?: number;
  io_coverage?: number;
  feature_coverage?: number;
  resolvedUrl?: string;
  summary?: string;
  profile?: {
    technologyProfile?: ProductTechnologyProfile;
    transport?: string;
    subtype?: string;
    role?: string;
    [key: string]: unknown;
  };
  ioProfile?: NormalizedIoProfile;
  comparison_rows?: Array<{
    label?: string;
    competitor?: string;
    wyrestorm?: string;
    verdict?: string;
  }>;
  readiness?: {
    status?: string;
    summary?: string;
    blockers?: string[];
    warnings?: string[];
    strengths?: string[];
    nextActions?: string[];
    reviewRequired?: boolean;
  };
  breakdown?: Record<string, number>;
};

export type CompetitorMatchResponse = {
  ok: boolean;
  fetchedAt?: string;
  competitor_lookup_mode?: string;
  competitor_product?: {
    manufacturer?: string;
    model?: string;
    title?: string;
    category?: string;
    comparisonDomain?: string;
    comparisonUseCase?: string;
    transport?: string;
    role?: string;
    subtype?: string;
    hdbtGeneration?: string;
    summary?: string;
    resolvedUrl?: string;
    ports?: Record<string, number | undefined>;
    ioProfile?: NormalizedIoProfile;
    sourceUrls?: string[];
    video?: {
      maxResolution?: string;
      chroma?: string;
      bandwidth?: string;
      [key: string]: unknown;
    };
    features?: Record<string, boolean | undefined>;
    technologyProfile?: ProductTechnologyProfile;
  };
  best_match?: CompetitorMatchCandidate | null;
  alternatives?: CompetitorMatchCandidate[];
  resolved_competitor_url?: string;
  compare_quality?: unknown;
  compare_readiness?: CompetitorMatchCandidate["readiness"] | null;
  confidence_source?: {
    mode?: string;
    approvedBy?: string | null;
    approvedAt?: string | null;
    decisionType?: string | null;
    note?: string;
  };
};

export type WingmanWorkspaceSession = {
  mode?: string;
  issuedAt?: string;
  user?: {
    id?: string;
    name?: string;
    email?: string;
    company?: string;
    role?: string;
  };
  workspace?: {
    id?: string;
    name?: string;
    slug?: string;
    tier?: string;
    memberCount?: number;
  };
  workspaceRole?: string;
  permissions?: Record<string, boolean>;
};

export type WingmanSessionResponse = {
  ok: boolean;
  session?: WingmanWorkspaceSession;
};

export class WingmanApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "WingmanApiError";
    this.status = status;
  }
}

async function parseJsonResponse(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function getWingmanJson<T>(path: string): Promise<T> {
  const response = await fetch(path, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  const payload = await parseJsonResponse(response);

  if (!response.ok) {
    const message = typeof payload?.error === "string" ? payload.error : `Request failed with status ${response.status}.`;
    throw new WingmanApiError(message, response.status);
  }

  return payload as T;
}

export async function putWingmanJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await parseJsonResponse(response);

  if (!response.ok) {
    const message = typeof payload?.error === "string" ? payload.error : `Request failed with status ${response.status}.`;
    throw new WingmanApiError(message, response.status);
  }

  return payload as T;
}

export async function postWingmanJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await parseJsonResponse(response);

  if (!response.ok) {
    const message = typeof payload?.error === "string" ? payload.error : `Request failed with status ${response.status}.`;
    throw new WingmanApiError(message, response.status);
  }

  return payload as T;
}

export type ProfileConfirmationResponse = {
  ok: boolean;
  sku?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  confirmedFields?: string[];
  file?: string;
  error?: string;
};

export function confirmGovernedProfile(input: {
  sku: string;
  verifiedBy: string;
  confirmedFields: string[];
  evidenceUrl: string;
}) {
  return postWingmanJson<ProfileConfirmationResponse>("/api/governance/profiles/confirm", input);
}

export type CompetitorDecisionQueueItem = {
  id: string;
  competitorManufacturer: string;
  competitorSku: string;
  decisionType: string;
  wyrestormSku: string | null;
  productClass: string;
  endpointRole: string;
  transportClass: string;
  maxResolution: string | null;
  inputCount: number | null;
  routedOutputCount: number | null;
  reviewedOverride?: CompareDecisionTargetOverride | null;
  canConfirmEquivalent?: boolean;
  lead: boolean;
};

export type CompetitorDecisionQueueResponse = {
  ok: boolean;
  total?: number;
  pending?: number;
  approved?: number;
  queue?: CompetitorDecisionQueueItem[];
  error?: string;
};

export type CompetitorDecisionApprovedResponse = {
  ok: boolean;
  total?: number;
  approved?: number;
  decisions?: import("../lib/competitorMatchDecisionLedger").CompetitorMatchDecision[];
  error?: string;
};

export type CompetitorDecisionApprovalResponse = {
  ok: boolean;
  competitorManufacturer?: string;
  competitorSku?: string;
  decisionType?: string;
  wyrestormSku?: string | null;
  reviewer?: string;
  reviewedAt?: string;
  approved?: number;
  total?: number;
  error?: string;
};

export type CompetitorDecisionOverrideResponse = CompetitorDecisionApprovalResponse & {
  reviewedOverride?: CompareDecisionTargetOverride | null;
  file?: string;
};

/** The governed ledger's approved decisions as full records (runtime promotion). */
export function fetchApprovedCompetitorDecisions() {
  return getWingmanJson<CompetitorDecisionApprovedResponse>(
    "/api/governance/competitor-decisions/approved",
  );
}

/** The governed ledger's pending decisions, sorted by what reps face first. */
export function fetchCompetitorDecisionQueue(limit = 100) {
  return getWingmanJson<CompetitorDecisionQueueResponse>(
    `/api/governance/competitor-decisions/queue?limit=${encodeURIComponent(limit)}`,
  );
}

/** Approve a pending ledger decision: records reviewer + evidence, flips reviewStatus. */
export function approveCompetitorDecision(input: {
  competitorManufacturer: string;
  competitorSku: string;
  reviewer: string;
  evidenceUrl: string;
  reviewedOverride?: CompareDecisionTargetOverride;
  note?: string;
}) {
  return postWingmanJson<CompetitorDecisionApprovalResponse>(
    "/api/governance/competitor-decisions/approve",
    input,
  );
}

export type CompetitorDecisionOverrideInput = {
  competitorManufacturer: string;
  competitorSku: string;
  reviewer: string;
  evidenceUrl: string;
  note?: string;
} & (
  | { reviewedOverride: CompareDecisionTargetOverride; clearReviewedOverride?: false }
  | { clearReviewedOverride: true; reviewedOverride?: null }
);

/** Amend or clear the structured reviewed override on an approved ledger decision. */
export function overrideCompetitorDecision(input: CompetitorDecisionOverrideInput) {
  return postWingmanJson<CompetitorDecisionOverrideResponse>(
    "/api/governance/competitor-decisions/override",
    input,
  );
}

export function runCompetitorLookup(input: { brand: string; sku: string; query?: string }) {
  const query = input.query || [input.brand, input.sku].filter(Boolean).join(" ");

  return postWingmanJson<CompetitorLookupResponse>("/api/wingman/competitor-lookup", {
    brand: input.brand,
    sku: input.sku,
    query,
  });
}

export function runCompetitorMatch(input: { manufacturer: string; model: string; productUrl?: string; preferLive?: boolean }) {
  return postWingmanJson<CompetitorMatchResponse>("/api/competitor/resolveMatch", {
    manufacturer: input.manufacturer,
    model: input.model,
    productUrl: input.productUrl || "",
    ...(input.preferLive ? { preferLive: true } : {}),
  });
}

export type LiveResearchReviewStatus = "pending" | "approved" | "rejected";

export type LiveResearchReviewRecord = {
  id: string;
  manufacturer: string;
  sku: string;
  title: string;
  category: string;
  comparisonDomain: string;
  comparisonUseCase: string;
  role: string;
  transport: string;
  subtype: string;
  hdbtGeneration?: string;
  summary: string;
  sourceUrl: string;
  sourceUrls: string[];
  technologyProfile?: ProductTechnologyProfile;
  ioProfile?: NormalizedIoProfile;
  ports?: Record<string, number | undefined>;
  video?: Record<string, unknown>;
  features?: Record<string, boolean | undefined>;
  bestMatch?: {
    sku?: string;
    name?: string;
    matchType?: string;
    confidenceScore?: number;
    summary?: string;
    readiness?: CompetitorMatchCandidate["readiness"];
  } | null;
  reviewStatus: LiveResearchReviewStatus;
  discoveredAt?: string;
  firstSeenAt?: string;
  lastSeenAt?: string;
  seenCount?: number;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  reviewNotes?: string;
  promotedRecordId?: string | null;
};

export type LiveResearchReviewQueueResponse = {
  ok: boolean;
  count?: number;
  records?: LiveResearchReviewRecord[];
  updatedAt?: string;
  error?: string;
};

export type LiveResearchReviewActionResponse = {
  ok: boolean;
  record?: LiveResearchReviewRecord;
  productRecord?: Record<string, unknown>;
  error?: string;
};

export function submitLiveResearchReview(result: CompetitorMatchResponse) {
  return postWingmanJson<LiveResearchReviewActionResponse & { staged?: boolean }>(
    "/api/governance/live-research/submit",
    { result },
  );
}

export function fetchLiveResearchReviewQueue(status = "") {
  const query = status
    ? `?status=${encodeURIComponent(status)}`
    : "";
  return getWingmanJson<LiveResearchReviewQueueResponse>(
    `/api/governance/live-research/queue${query}`,
  );
}

export function approveLiveResearchReview(input: {
  id: string;
  reviewer: string;
  sourceUrl?: string;
  notes?: string;
}) {
  return postWingmanJson<LiveResearchReviewActionResponse>(
    "/api/governance/live-research/approve",
    input,
  );
}

export function rejectLiveResearchReview(input: {
  id: string;
  reviewer: string;
  notes?: string;
}) {
  return postWingmanJson<LiveResearchReviewActionResponse>(
    "/api/governance/live-research/reject",
    input,
  );
}
export type VisionContextAttachmentKind = "room_photo" | "schematic_diagram" | "unclear";

export type VisionContextResult = {
  visionVersion?: string;
  attachmentKind?: VisionContextAttachmentKind;
  summary?: string;
  roomObservations?: string[];
  visibleEquipment?: string[];
  layoutNotes?: string[];
  confidence?: number;
};

export type VisionContextResponse = {
  ok: boolean;
  phase?: string;
  data?: VisionContextResult;
};

export function runVisionContextAnalysis(input: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  hint?: string;
  /**
   * The survey page's development switch: ask a development server for its
   * sample reading instead of a model analysis. A deployed server refuses it,
   * so a photo is only ever analysed for real where that means something.
   */
  mock?: boolean;
}) {
  return postWingmanJson<VisionContextResponse>("/api/wingman/agents/vision-context", input);
}

export type WallSurveyScanLink = {
  id: string;
  label: string;
  group?: string;
  allowanceMetres: number;
  limitMetres: number;
};

export type WallSurveyScanRow = {
  linkId?: string;
  metres?: number | string;
  confidence?: number;
  note?: string;
  /**
   * Install line under the row: the display housing, its mount, the termination
   * at that end and the point the run enters.
   */
  enclosure?: string;
  mount?: string;
  termination?: string;
  entry?: string;
};

export type WallSurveyScanResult = {
  scanVersion?: string;
  summary?: string;
  rows?: WallSurveyScanRow[];
  unread?: string[];
  confidence?: number;
};

export type WallSurveyScanResponse = {
  ok: boolean;
  phase?: string;
  data?: WallSurveyScanResult;
  error?: string;
};

export function runWallSurveyScan(input: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  links: WallSurveyScanLink[];
  hint?: string;
  /** Development switch: ask a development server for its sample reading. */
  mock?: boolean;
}) {
  return postWingmanJson<WallSurveyScanResponse>("/api/wingman/agents/wall-survey-scan", input);
}

export function getWingmanSession() {
  return getWingmanJson<WingmanSessionResponse>("/api/wingman/auth/session");
}

export function signUpWingmanWorkspace(input: { name: string; company: string; email: string; password: string }) {
  return postWingmanJson<WingmanSessionResponse>("/api/wingman/auth/signup", input);
}

export function loginWingmanWorkspace(input: { email: string; password: string }) {
  return postWingmanJson<WingmanSessionResponse>("/api/wingman/auth/login", input);
}

export function logoutWingmanWorkspace() {
  return postWingmanJson<{ ok: boolean }>("/api/wingman/auth/logout", {});
}

/**
 * Sign this browser into the local development workspace: a user and workspace
 * in the API's own store, with a real session cookie, so project sync in dev
 * reaches the server. A production process and a process writing a shared
 * database both refuse it, so this is a development convenience only.
 */
export function openDevelopmentWorkspace() {
  return postWingmanJson<WingmanSessionResponse>("/api/wingman/auth/dev-session", {});
}

export type TeamMember = {
  id: string;
  name: string;
  role: string;
  lastSeenAt: string | null;
};

export type TeamResponse = {
  ok: boolean;
  team?: TeamMember[];
  currentUserId?: string;
};

export function getWorkspaceTeam() {
  return getWingmanJson<TeamResponse>("/api/wingman/workspace/team");
}
